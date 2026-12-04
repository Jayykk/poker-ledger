import { describe, it, expect } from 'vitest';
import {
  notifyDrawOpen, notifyExpenseTagged, notifyInvited, notifyKnockouts, notifyTablesOpened, sendPush,
} from '../../functions/src/handlers/push.js';

// 推播 sending: each person's devices from users/{uid}/pushTokens, in the
// device's language; a token FCM has forgotten is deleted.

function fakeDb(initial = {}) {
  const docs = new Map(Object.entries(initial));
  const deleted = [];
  const ref = (path) => ({
    path,
    delete: async () => {
      deleted.push(path);
      docs.delete(path);
    },
  });
  const snap = (path) => ({ id: path.split('/').pop(), ref: ref(path), exists: docs.has(path), data: () => docs.get(path) });
  const collection = (path) => ({
    doc: (id) => ({
      ...ref(`${path}/${id}`),
      get: async () => snap(`${path}/${id}`),
      create: async (value) => {
        const at = `${path}/${id}`;
        if (docs.has(at)) throw Object.assign(new Error('exists'), { code: 6 });
        docs.set(at, value);
      },
      collection: (name) => collection(`${path}/${id}/${name}`),
    }),
    get: async () => ({
      docs: [...docs.keys()]
        .filter((p) => p.startsWith(`${path}/`) && p.split('/').length === path.split('/').length + 1)
        .map(snap),
    }),
  });
  return { docs, deleted, collection };
}

function fakeMessaging(fail = {}) {
  const sent = [];
  return {
    sent,
    sendEach: async (messages) => {
      sent.push(...messages);
      return {
        responses: messages.map((m) => (fail[m.token]
          ? { success: false, error: { code: fail[m.token] } }
          : { success: true })),
      };
    },
  };
}

const tokens = {
  'users/amy/pushTokens/d1': { token: 'tok-amy-phone', locale: 'zh-TW' },
  'users/amy/pushTokens/d2': { token: 'tok-amy-ipad', locale: 'en' },
  'users/bob/pushTokens/d1': { token: 'tok-bob', locale: 'ja' },
};

describe('sendPush', () => {
  it('every device of each person, in its own language, as a data message', async () => {
    const db = fakeDb(tokens);
    const messaging = fakeMessaging();
    const build = (locale) => ({ title: `T-${locale}`, body: `B-${locale}` });
    const result = await sendPush(db, [
      { uid: 'amy', build, url: '/session/s1?enter=1', tag: 'table-g1', ttl: 60 },
      { uid: 'bob', build, url: '/x' },
      { uid: 'nobody', build },
    ], { messaging });
    expect(result).toEqual({ sent: 3, failed: 0, removed: 0 });
    expect(messaging.sent.map((m) => [m.token, m.data.title])).toEqual([
      ['tok-amy-phone', 'T-zh-TW'], ['tok-amy-ipad', 'T-en'], ['tok-bob', 'T-ja'],
    ]);
    expect(messaging.sent[0]).toMatchObject({
      data: { title: 'T-zh-TW', body: 'B-zh-TW', url: '/session/s1?enter=1', tag: 'table-g1' },
      webpush: { headers: { Urgency: 'high', TTL: '60' } },
    });
    // no notification block: the service worker shows it
    expect(messaging.sent[0].notification).toBeUndefined();
  });

  it('a redelivered trigger event (same event id) sends nothing twice', async () => {
    const db = fakeDb(tokens);
    const messaging = fakeMessaging();
    const build = () => ({ title: 'T', body: 'B' });
    const first = await sendPush(db, [{ uid: 'bob', build }], { messaging, eventId: 'ev-1' });
    expect(first).toEqual({ sent: 1, failed: 0, removed: 0 });
    expect(db.docs.get('pushEvents/ev-1').expireAt).toBeTruthy();
    const again = await sendPush(db, [{ uid: 'bob', build }], { messaging, eventId: 'ev-1' });
    expect(again).toMatchObject({ sent: 0, duplicate: true });
    expect(messaging.sent).toHaveLength(1);
    // another event is pushed as usual
    await sendPush(db, [{ uid: 'bob', build }], { messaging, eventId: 'ev-2' });
    expect(messaging.sent).toHaveLength(2);
  });

  it('the event claim failing for another reason: sent anyway', async () => {
    const db = fakeDb(tokens);
    const collection = db.collection;
    db.collection = (path) => (path === 'pushEvents'
      ? { doc: () => ({ create: async () => { throw Object.assign(new Error('unavailable'), { code: 14 }); } }) }
      : collection(path));
    const messaging = fakeMessaging();
    const result = await sendPush(db, [{ uid: 'bob', build: () => ({ title: 'T', body: 'B' }) }], { messaging, eventId: 'ev-9' });
    expect(result).toEqual({ sent: 1, failed: 0, removed: 0 });
  });

  it('nothing to send: no event claimed', async () => {
    const db = fakeDb(tokens);
    await sendPush(db, [{ uid: 'nobody', build: () => ({}) }], { messaging: fakeMessaging(), eventId: 'ev-3' });
    expect(db.docs.has('pushEvents/ev-3')).toBe(false);
  });

  it('a token FCM no longer knows is deleted; other failures keep it', async () => {
    const db = fakeDb(tokens);
    const messaging = fakeMessaging({
      'tok-amy-ipad': 'messaging/registration-token-not-registered',
      'tok-bob': 'messaging/internal-error',
    });
    const build = () => ({ title: 't', body: 'b' });
    const result = await sendPush(db, [{ uid: 'amy', build }, { uid: 'bob', build }], { messaging });
    expect(result).toEqual({ sent: 1, failed: 2, removed: 1 });
    expect(db.deleted).toEqual(['users/amy/pushTokens/d2']);
  });

  it('nobody to send to: FCM is never called', async () => {
    const messaging = fakeMessaging();
    expect(await sendPush(fakeDb(), [{ uid: 'amy', build: () => ({}) }], { messaging })).toEqual({ sent: 0, failed: 0, removed: 0 });
    expect(messaging.sent).toEqual([]);
  });
});

describe('the four pushes, end to end', () => {
  it('活動轉房間: the roster of the opened table, linked into it', async () => {
    const db = fakeDb(tokens);
    const messaging = fakeMessaging();
    const period = (over) => ({ id: 'p1', type: 'cash', label: '', rosterUids: ['host', 'amy', 'bob'], ...over });
    const session = (p) => ({
      name: '週五德州夜',
      hostUid: 'host',
      participantUids: ['host', 'amy', 'bob'],
      periods: [p],
      activeSlot: p.status === 'active' ? { id: p.id, type: p.type, gameId: p.gameId } : null,
    });
    await notifyTablesOpened(db, {
      sessionId: 's1',
      before: session(period({ status: 'queued' })),
      after: session(period({ status: 'active', gameId: 'g1' })),
      actorUid: 'host',
    }, { messaging });
    expect(messaging.sent.map((m) => m.token)).toEqual(['tok-amy-phone', 'tok-amy-ipad', 'tok-bob']);
    expect(messaging.sent[0].data).toMatchObject({ title: '週五德州夜 · 現金桌', url: '/session/s1?enter=1', tag: 'table-g1' });
  });

  it('代墊: the newly tagged, with their share', async () => {
    const db = fakeDb(tokens);
    const messaging = fakeMessaging();
    const after = {
      payerUid: 'host', payerName: '小華', title: '鹹酥雞', createdBy: 'host',
      lines: [{ amount: 240, charged: true, assignees: ['host', 'amy'] }],
    };
    await notifyExpenseTagged(db, { sessionId: 's1', expenseId: 'e1', before: null, after, actorUid: 'host' }, { messaging });
    expect(messaging.sent.map((m) => [m.token, m.data.body])).toEqual([
      ['tok-amy-phone', '小華 付了〈鹹酥雞〉，你的份 $120'],
      ['tok-amy-ipad', '小華 paid for "鹹酥雞". Your share: $120'],
    ]);
    expect(messaging.sent[0].data.url).toBe('/session/s1?expense=e1');
  });

  it('賞金賽: the eliminator, linked to the table (KO) or the draw (mystery)', async () => {
    const db = fakeDb(tokens);
    const messaging = fakeMessaging();
    const KO = { type: 'ko', share: { mode: 'amount', value: 500 } };
    const game = (players) => ({ type: 'tournament', name: '週五賞金賽', baseBuyIn: 1000, bounty: KO, players });
    await notifyKnockouts(db, {
      gameId: 'g1',
      before: game([{ id: 'a', uid: 'bob', knockouts: 0 }, { id: 'b', uid: 'amy', name: '小明' }]),
      after: game([{ id: 'a', uid: 'bob', knockouts: 1, bountyWon: 500 }, { id: 'b', uid: 'amy', name: '小明', eliminated: true }]),
    }, { messaging });
    // only bob (the eliminator); amy, knocked out, hears nothing
    expect(messaging.sent.map((m) => m.token)).toEqual(['tok-bob']);
    expect(messaging.sent[0].data).toMatchObject({ title: '週五賞金賽', url: '/tournament-game/g1' });
    expect(messaging.sent[0].data.body).toContain('小明');
    expect(messaging.sent[0].data.body).toContain('$500');
  });

  it('抽獎開放: everyone holding draws, from the game behind the clock', async () => {
    const MYSTERY = { type: 'mystery', share: { mode: 'amount', value: 500 }, envelopes: [{ share: 50, count: 2 }] };
    const db = fakeDb({
      ...tokens,
      'games/g1': {
        type: 'tournament', baseBuyIn: 1000, bounty: MYSTERY,
        players: [
          { id: 'a', uid: 'bob', buyIn: 1000 },
          { id: 'b', uid: 'amy', buyIn: 1000, eliminated: true, mysteryTickets: [{ id: 't', by: ['a'], envelope: null }] },
        ],
      },
    });
    const messaging = fakeMessaging();
    const result = await notifyDrawOpen(db, {
      before: { gameId: 'g1', state: { mysteryStage: { open: false } } },
      after: { gameId: 'g1', state: { mysteryStage: { open: true } } },
    }, { messaging });
    expect(result.sent).toBe(1);
    expect(messaging.sent[0]).toMatchObject({
      token: 'tok-bob', data: { url: '/mystery-draw/g1', tag: 'draw-g1' },
    });
    expect(messaging.sent[0].data.body).toContain('$500');
    // already open: nothing again
    const again = await notifyDrawOpen(db, {
      before: { gameId: 'g1', state: { mysteryStage: { open: true } } },
      after: { gameId: 'g1', state: { mysteryStage: { open: true } } },
    }, { messaging });
    expect(again.sent).toBe(0);
  });
});

describe('活動邀請, end to end', () => {
  const session = (over = {}) => ({
    name: '週六德州夜',
    hostUid: 'host',
    hostName: '小華',
    status: 'scheduling',
    dateTimeMs: Date.UTC(2026, 11, 5, 11, 30),
    participantUids: ['host'],
    periods: [],
    ...over,
  });

  it('the inviter\'s 牌友 among the newly invited, linked to the event page', async () => {
    // amy and bob are the host's 牌友; cat is invited too but is not
    const db = fakeDb({
      ...tokens,
      'users/cat/pushTokens/d1': { token: 'tok-cat', locale: 'zh-TW' },
      'userTitles/host': { pals: ['amy', 'bob'] },
    });
    const messaging = fakeMessaging();
    const result = await notifyInvited(db, {
      sessionId: 's1',
      before: session(),
      after: session({ invitedUids: ['amy', 'bob', 'cat'], updatedBy: 'host' }),
    }, { messaging, eventId: 'evt-9-invite' });
    expect(result.sent).toBe(3);
    expect(messaging.sent.map((m) => m.token)).toEqual(['tok-amy-phone', 'tok-amy-ipad', 'tok-bob']);
    expect(messaging.sent[0].data).toMatchObject({
      title: '🎟️ 小華 邀請你來打牌', url: '/session/s1', tag: 'invite-s1',
    });
    expect(messaging.sent[0].data.body).toContain('週六德州夜 · 12/5 19:30');
  });

  it('nobody when the inviter has no 牌友 doc, or the write invited nobody new', async () => {
    const db = fakeDb(tokens);
    const messaging = fakeMessaging();
    const before = session();
    const after = session({ invitedUids: ['amy'], updatedBy: 'host' });
    expect((await notifyInvited(db, { sessionId: 's1', before, after }, { messaging })).sent).toBe(0);
    expect((await notifyInvited(db, { sessionId: 's1', before: after, after }, { messaging })).sent).toBe(0);
    expect(messaging.sent).toEqual([]);
  });

  it('a redelivered trigger event invites nobody twice', async () => {
    const db = fakeDb({ ...tokens, 'userTitles/host': { pals: ['bob'] } });
    const messaging = fakeMessaging();
    const change = { sessionId: 's1', before: session(), after: session({ invitedUids: ['bob'], updatedBy: 'host' }) };
    await notifyInvited(db, change, { messaging, eventId: 'evt-1-invite' });
    const again = await notifyInvited(db, change, { messaging, eventId: 'evt-1-invite' });
    expect(again.duplicate).toBe(true);
    expect(messaging.sent).toHaveLength(1);
  });
});
