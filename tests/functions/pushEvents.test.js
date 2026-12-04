import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  drawHolders, drawStageOpened, editorOf, envelopesLeft, invitePals, inviterName, knockoutEvents, newlyInvited,
  newlyTagged, openedTables, tableRecipients,
} from '../../functions/src/utils/pushEvents.js';
import {
  drawOpenMessage, eventWhen, expenseMessage, inviteMessage, knockoutMessage, money, pushLocale, tableOpenMessage,
} from '../../functions/src/utils/pushCopy.js';

// 推播: who hears about what (pushEvents) and the words they get (pushCopy).

const first = () => 0;
const last = () => 0.999;

describe('活動轉房間', () => {
  const period = (over = {}) => ({
    id: 'p1', type: 'cash', status: 'queued', gameId: null, rosterUids: ['host', 'amy', 'bob'], ...over,
  });
  // activeSlot: what the host's activateIndex writes with the periods
  const session = (periods, over = {}) => {
    const live = periods.find((p) => p.status === 'active');
    return {
      hostUid: 'host',
      participantUids: ['host', 'amy', 'bob'],
      periods,
      activeSlot: live ? { id: live.id, type: live.type, gameId: live.gameId || null } : null,
      ...over,
    };
  };

  it('a period that becomes active with its table is reported once', () => {
    const before = session([period(), period({ id: 'p2', type: 'tournament' })]);
    const after = session([period({ status: 'active', gameId: 'g1' }), period({ id: 'p2', type: 'tournament' })]);
    expect(openedTables(before, after).map((o) => [o.period.id, o.index])).toEqual([['p1', 0]]);
    // the same state again (any other write to the event): nothing
    expect(openedTables(after, after)).toEqual([]);
    // the next table: p1 done, p2 opens
    const next = session([period({ status: 'done', gameId: 'g1' }), period({ id: 'p2', type: 'tournament', status: 'active', gameId: 'g2' })]);
    expect(openedTables(after, next).map((o) => o.period.id)).toEqual(['p2']);
    // active without a game yet, or a custom period: no table to join
    expect(openedTables(before, session([period({ status: 'active' })]))).toEqual([]);
    expect(openedTables(before, session([period({ type: 'custom', status: 'active', gameId: 'x' })]))).toEqual([]);
  });

  it('a player rewriting `periods` (an RSVP write) opens nothing: only the host moves activeSlot', () => {
    const before = session([period()]);
    // the periods say a table opened, but activeSlot didn't move
    const forged = { ...session([period({ status: 'active', gameId: 'x1', label: 'spam' })]), activeSlot: null };
    expect(openedTables(before, forged)).toEqual([]);
    // activeSlot unchanged while a period's game is swapped: nothing either
    const open = session([period({ status: 'active', gameId: 'g1' })]);
    const swapped = { ...open, periods: [period({ status: 'active', gameId: 'x2' })] };
    expect(openedTables(open, swapped)).toEqual([]);
  });

  it('only people who joined themselves, never whoever opened it', () => {
    const s = session([], { participantUids: ['host', 'amy'] });
    // bob is on the roster but never joined (participantUids is self-only)
    expect(tableRecipients(s, period(), 'host')).toEqual(['amy']);
    expect(tableRecipients(s, period({ rosterUids: ['amy', 'amy', null] }), 'host')).toEqual(['amy']);
  });

  it('copy: the event and table as title, a line picked at random', () => {
    const cash = tableOpenMessage({ eventName: '週五德州夜', label: '第一場', random: first });
    expect(cash).toEqual({ title: '週五德州夜 · 第一場', body: '🃏 牌洗好了，就差你一個' });
    const t = tableOpenMessage({ eventName: '週五德州夜', tournament: true, random: last });
    expect(t.title).toBe('週五德州夜 · 錦標賽');
    expect(t.body).toBe('⏳ 計時器開始跑了，快來報到領籌碼');
    expect(tableOpenMessage({ locale: 'en', random: first }).title).toBe('Cash game');
  });
});

describe('代墊', () => {
  const expense = (lines, over = {}) => ({ payerUid: 'pay', title: '宵夜', lines, ...over });
  const line = (amount, assignees, charged = true) => ({ amount, assignees, charged });

  it('a new expense: everyone owing the payer, with their share; not the payer or the writer', () => {
    const e = expense([line(300, ['pay', 'amy', 'bob']), line(90, ['amy'])]);
    expect(newlyTagged(null, e, 'pay')).toEqual([{ uid: 'amy', amount: 190 }, { uid: 'bob', amount: 100 }]);
    // the host recorded it for someone else: the host isn't told
    expect(newlyTagged(null, e, 'amy')).toEqual([{ uid: 'bob', amount: 100 }]);
  });

  it('an edit tells only the people newly owing; a delete tells no one', () => {
    const before = expense([line(200, ['pay', 'amy'])]);
    const after = expense([line(300, ['pay', 'amy', 'bob'])]);
    expect(newlyTagged(before, after, 'pay')).toEqual([{ uid: 'bob', amount: 100 }]);
    // an unticked line owes nothing until it's ticked
    expect(newlyTagged(null, expense([line(80, ['cy'], false)]), 'pay')).toEqual([]);
    expect(newlyTagged(before, null, 'pay')).toEqual([]);
  });

  it('copy: payer, item and my share', () => {
    expect(expenseMessage({ payer: '小華', item: '宵夜 鹹酥雞', amount: 120 })).toEqual({
      title: '💸 有人幫你墊錢了', body: '小華 付了〈宵夜 鹹酥雞〉，你的份 $120',
    });
    expect(expenseMessage({ payer: '小華', amount: 1200 }).body).toBe('小華 幫你墊了 $1,200');
  });
});

describe('賞金賽', () => {
  const p = (id, over = {}) => ({ id, uid: `u_${id}`, name: id.toUpperCase(), buyIn: 1000, ...over });
  const game = (players, bounty, over = {}) => ({ type: 'tournament', baseBuyIn: 1000, bounty, players, ...over });
  const KO = { type: 'ko', share: { mode: 'amount', value: 500 } };
  const PKO = { type: 'pko', share: { mode: 'amount', value: 500 }, cashShare: 0.5 };
  const MYSTERY = {
    type: 'mystery', share: { mode: 'amount', value: 500 }, drawMode: 'system',
    envelopes: [{ share: 40, count: 1 }, { share: 20, count: 3 }],
  };

  it('KO: the eliminator hears what they won and their count; the player out hears nothing', () => {
    const before = game([p('a', { knockouts: 1, bountyWon: 500 }), p('b')], KO);
    const after = game([p('a', { knockouts: 2, bountyWon: 1000 }), p('b', { eliminated: true })], KO);
    expect(knockoutEvents(before, after)).toEqual([expect.objectContaining({
      uid: 'u_a', kind: 'ko', victim: 'B', amount: 500, count: 2,
    })]);
    // undo: the count goes down
    expect(knockoutEvents(after, before)).toEqual([]);
    // a seat with no account can't be told
    const noUid = game([p('a', { uid: null, knockouts: 1 }), p('b', { eliminated: true })], KO);
    expect(knockoutEvents(game([p('a', { uid: null }), p('b')], KO), noUid)).toEqual([]);
  });

  it('PKO: cash now and the new head; a shared knockout tells both', () => {
    const before = game([p('a'), p('b'), p('c')], PKO);
    const after = game([
      p('a', { knockouts: 1, bountyWon: 125, bountyHead: 625 }),
      p('b', { knockouts: 1, bountyWon: 125, bountyHead: 625 }),
      p('c', { eliminated: true, bountyHead: 0 }),
    ], PKO);
    expect(knockoutEvents(before, after).map((e) => [e.uid, e.kind, e.victim, e.amount, e.head])).toEqual([
      ['u_a', 'pko', 'C', 125, 625],
      ['u_b', 'pko', 'C', 125, 625],
    ]);
  });

  it('mystery: a new ticket gives its eliminators a draw, with the envelopes left', () => {
    const ticket = { id: 't1', by: ['a'], envelope: null, at: 1 };
    const before = game([p('a'), p('b'), p('c'), p('d')], MYSTERY);
    const after = game([p('a'), p('b', { eliminated: true, mysteryTickets: [ticket] }), p('c'), p('d')], MYSTERY);
    // pool 4 × 500 = 2000: one 800 envelope, three 400
    expect(knockoutEvents(before, after)).toEqual([expect.objectContaining({
      uid: 'u_a', kind: 'mystery', victim: 'B', max: 800, left: 4, topLeft: true,
    })]);
    // the 800 drawn already: the biggest left is 400, and no top prize
    const drawn = { id: 't0', by: ['c'], envelope: 0, at: 0 };
    const later = game([p('a'), p('b', { eliminated: true, mysteryTickets: [ticket] }), p('c'), p('d', { eliminated: true, mysteryTickets: [drawn] })], MYSTERY);
    const laterBefore = game([p('a'), p('b'), p('c'), p('d', { eliminated: true, mysteryTickets: [drawn] })], MYSTERY);
    expect(knockoutEvents(laterBefore, later)[0]).toMatchObject({ max: 400, left: 3, topLeft: false });
    // a final draw is the drawer's own
    const fin = { id: 'f1', by: ['a'], envelope: null, final: true, at: 2 };
    const end = game([p('a', { mysteryTickets: [fin] }), p('b', { eliminated: true, mysteryTickets: [ticket] }), p('c'), p('d')], MYSTERY);
    expect(knockoutEvents(after, end)).toEqual([expect.objectContaining({ uid: 'u_a', kind: 'final', victim: '' })]);
    // drawing a ticket isn't a new one
    const drew = game([p('a'), p('b', { eliminated: true, mysteryTickets: [{ ...ticket, envelope: 2 }] }), p('c'), p('d')], MYSTERY);
    expect(knockoutEvents(after, drew)).toEqual([]);
  });

  it('envelopes all the same: never called the top prize', () => {
    const even = { ...MYSTERY, envelopes: [{ share: 25, count: 4 }] };
    expect(envelopesLeft(game([p('a'), p('b'), p('c'), p('d')], even))).toEqual({ left: 4, max: 500, topLeft: false });
  });

  it('the draw stage opening: who holds draws, not with physical envelopes', () => {
    expect(drawStageOpened({ state: {} }, { state: { mysteryStage: { open: true } } })).toBe(true);
    expect(drawStageOpened({ state: { mysteryStage: { open: true } } }, { state: { mysteryStage: { open: true } } })).toBe(false);
    expect(drawStageOpened(null, { state: { mysteryStage: { open: false } } })).toBe(false);
    const players = [
      p('a'), p('b'),
      p('c', { eliminated: true, mysteryTickets: [{ id: 't1', by: ['a', 'b'], envelope: null }] }),
      p('d', { eliminated: true, mysteryTickets: [{ id: 't2', by: ['a'], envelope: null }, { id: 't3', by: ['b'], envelope: 1 }] }),
    ];
    expect(drawHolders(game(players, MYSTERY))).toEqual([{ uid: 'u_a', n: 2 }, { uid: 'u_b', n: 1 }]);
    expect(drawHolders(game(players, { ...MYSTERY, drawMode: 'manual' }))).toEqual([]);
  });

  it('copy: KO / PKO / mystery / final / draw open', () => {
    expect(knockoutMessage({
      kind: 'ko', tournamentName: '週五賞金賽', victim: '小明', amount: 500, count: 3, random: first,
    })).toEqual({ title: '週五賞金賽', body: '🎯 命中！你淘汰了 小明，賞金 $500 入袋' });
    expect(knockoutMessage({ kind: 'ko', victim: '小明', amount: 500, count: 3, random: last }).body)
      .toBe('🏹 獵殺成功：淘汰 小明，+$500，今晚第 3 顆人頭');
    expect(knockoutMessage({ kind: 'pko', victim: '小明', amount: 250, head: 750, random: first }).body)
      .toBe('🎯 你淘汰了 小明：現拿 $250，你的身價漲到 $750 📈');
    const m = knockoutMessage({ kind: 'mystery', victim: '小明', max: 5000, left: 8, topLeft: true, random: first });
    expect(m).toEqual({ title: '🎁 你淘汰了 小明，獲得一次抽獎機會！', body: '最大獎 $5,000 還躺在信封裡，會是你的嗎？👀' });
    // the top prize gone: never says it's still there
    for (const r of [first, () => 0.6]) {
      expect(knockoutMessage({ kind: 'mystery', victim: '小明', max: 400, left: 3, random: r }).body).not.toContain('頭獎');
    }
    expect(knockoutMessage({ kind: 'final', max: 400, left: 3 }).title).toBe('🏆 最後加碼！你多一次抽獎機會');
    expect(drawOpenMessage({ n: 2, max: 5000 })).toEqual({ title: '🎰 抽獎開始！', body: '你手上有 2 次機會，最大獎 $5,000 還在' });
  });
});

describe('push copy', () => {
  it('a device language falls back to 繁中', () => {
    expect(pushLocale('ja')).toBe('ja');
    expect(pushLocale('en-US')).toBe('en');
    expect(pushLocale('zh-CN')).toBe('zh-CN');
    expect(pushLocale('fr')).toBe('zh-TW');
    expect(pushLocale(undefined)).toBe('zh-TW');
    expect(money(1234.4)).toBe('$1,234');
  });

  it('every language has every line, and no placeholder is left unfilled', () => {
    for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
      for (const r of [first, () => 0.5, last]) {
        const all = [
          tableOpenMessage({ locale, eventName: 'E', random: r }),
          tableOpenMessage({ locale, eventName: 'E', tournament: true, random: r }),
          expenseMessage({ locale, payer: 'P', item: 'I', amount: 1 }),
          expenseMessage({ locale, payer: 'P', amount: 1 }),
          knockoutMessage({ locale, kind: 'ko', victim: 'V', amount: 1, count: 1, random: r }),
          knockoutMessage({ locale, kind: 'pko', victim: 'V', amount: 1, head: 2, random: r }),
          knockoutMessage({ locale, kind: 'mystery', victim: 'V', max: 1, left: 1, topLeft: true, random: r }),
          knockoutMessage({ locale, kind: 'mystery', victim: 'V', max: 1, left: 1, random: r }),
          knockoutMessage({ locale, kind: 'final', max: 1, left: 1 }),
          drawOpenMessage({ locale, n: 1, max: 1 }),
        ];
        for (const { title, body } of all) {
          expect(title, locale).toBeTruthy();
          expect(body, locale).toBeTruthy();
          expect(`${title} ${body}`, locale).not.toMatch(/\{\w+\}|undefined/);
        }
      }
    }
  });
});

describe('who made the change (Firestore triggers never say)', () => {
  it('read from updatedBy, which the app writes', () => {
    expect(editorOf({ updatedBy: 'amy' })).toBe('amy');
    expect(editorOf({ updatedBy: '' })).toBeNull();
    expect(editorOf({ updatedBy: 7 })).toBeNull();
    expect(editorOf(null)).toBeNull();
  });

  it('the app writes it where a push skips the editor: opening a table, saving an expense', () => {
    const read = (f) => readFileSync(resolve(__dirname, '../../src/composables', f), 'utf-8');
    expect(read('useSessions.js')).toContain('updatedBy: authStore.user?.uid || null,');
    expect(read('useEventExpenses.js').split('updatedBy: uid,')).toHaveLength(3);
    const index = readFileSync(resolve(__dirname, '../../functions/src/index.js'), 'utf-8');
    expect(index.split('actorUid: editorOf(data(event.data?.after)),')).toHaveLength(3);
    expect(index).not.toContain('app_user');
  });
});

describe('活動邀請', () => {
  const session = (over = {}) => ({
    hostUid: 'host',
    hostName: '小華',
    status: 'scheduling',
    participantUids: ['host', 'amy'],
    periods: [{ id: 'p1', roster: [{ uid: 'host', name: '小華' }, { uid: 'amy', name: 'Amy' }] }],
    ...over,
  });

  it('the people a write adds to invitedUids, from whoever wrote it', () => {
    const before = session({ invitedUids: ['bob'] });
    const after = session({ invitedUids: ['bob', 'cat', 'dan', 'cat'], updatedBy: 'amy' });
    expect(newlyInvited(before, after)).toEqual({ inviterUid: 'amy', uids: ['cat', 'dan'] });
    // the same list again (any other write to the event): nobody
    expect(newlyInvited(after, after).uids).toEqual([]);
    // the first invites of an event (no list before); no updatedBy: the host
    expect(newlyInvited(session(), session({ invitedUids: ['bob'] }))).toEqual({ inviterUid: 'host', uids: ['bob'] });
  });

  it('not the inviter, the host, or anyone already signed up', () => {
    const after = session({ invitedUids: ['host', 'amy', 'bob'], updatedBy: 'amy' });
    expect(newlyInvited(session(), after).uids).toEqual(['bob']);
  });

  it('an inviter who is neither the host nor signed up invites nobody', () => {
    const after = session({ invitedUids: ['bob'], updatedBy: 'stranger' });
    expect(newlyInvited(session(), after)).toEqual({ inviterUid: null, uids: [] });
  });

  it('nothing for a new document, a deleted one, or an event that is over', () => {
    expect(newlyInvited(null, session({ invitedUids: ['bob'] })).uids).toEqual([]);
    expect(newlyInvited(session(), null).uids).toEqual([]);
    expect(newlyInvited(session(), session({ status: 'completed', invitedUids: ['bob'] })).uids).toEqual([]);
    expect(newlyInvited(session(), session({ invitedUids: 'bob' })).uids).toEqual([]);
  });

  it('only the inviter\'s own 牌友 are told', () => {
    expect(invitePals(['bob', 'cat', 'dan'], ['dan', 'bob', 'zed'])).toEqual(['bob', 'dan']);
    expect(invitePals(['bob'], null)).toEqual([]);
    expect(invitePals(['bob'], [])).toEqual([]);
  });

  it('the inviter is named as the event names them', () => {
    expect(inviterName(session(), 'host')).toBe('小華');
    expect(inviterName(session(), 'amy')).toBe('Amy');
    expect(inviterName(session({ hostName: '' }), 'host')).toBe('小華');
    expect(inviterName(session(), 'nobody')).toBe('');
  });

  it('the words: who invited, the event and when (Taipei time)', () => {
    // 2026-12-05 19:30 in Taipei
    const dateTimeMs = Date.UTC(2026, 11, 5, 11, 30);
    expect(eventWhen(dateTimeMs)).toBe('12/5 19:30');
    expect(eventWhen(Date.UTC(2026, 11, 31, 16, 5))).toBe('1/1 00:05');
    expect(eventWhen(0)).toBe('');
    expect(inviteMessage({ locale: 'zh-TW', inviter: '小華', eventName: '週六德州夜', dateTimeMs, random: first })).toEqual({
      title: '🎟️ 小華 邀請你來打牌',
      body: '週六德州夜 · 12/5 19:30，進來看看要不要報名',
    });
    expect(inviteMessage({ locale: 'en', inviter: 'Amy', eventName: 'Friday', dateTimeMs, random: last }).body)
      .toBe('Friday · 12/5 19:30. There\'s a seat with your name on it 👀');
    // no inviter name, no event name, no time
    expect(inviteMessage({ locale: 'zh-TW', random: first })).toEqual({
      title: '🎟️ 你收到一場牌局邀請',
      body: '牌桌，進來看看要不要報名',
    });
    for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
      const m = inviteMessage({ locale, inviter: 'A', eventName: 'E', dateTimeMs, random: last });
      expect(m.title).toContain('A');
      expect(m.body).toContain('E · 12/5 19:30');
      expect(m.title + m.body).not.toMatch(/[{}]/);
    }
  });
});
