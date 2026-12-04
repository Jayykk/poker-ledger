// 推播 (Web Push through FCM): send to a user's devices, and what the
// Firestore triggers in index.js send.
//
// Devices: users/{uid}/pushTokens/{id} = { token, locale, ... }, written by
// the app when 推播通知 is turned on (src/composables/usePushNotification.js),
// one per browser / home-screen app. A token FCM no longer knows is deleted
// on the first failed send.
//
// Messages are data-only ({ title, body, url, tag }): public/sw.js shows them
// and opens `url` (a hash route) when tapped.
//
// Every notify* function returns what it sent and never throws on a send
// failure (a push is a nicety: a trigger must not retry over it).

import { Timestamp } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import {
  pushLocale, drawOpenMessage, expenseMessage, inviteMessage, knockoutMessage, tableOpenMessage,
} from '../utils/pushCopy.js';
import {
  drawHolders, drawStageOpened, envelopesLeft, invitePals, inviterName, knockoutEvents, newlyInvited, newlyTagged,
  openedTables, tableRecipients,
} from '../utils/pushEvents.js';

export const PUSH_TOKENS = 'pushTokens';
const DEAD_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);
const HOUR = 3600;
// FCM sendEach takes up to 500 messages per call
const BATCH = 500;
// pushEvents/{eventId}: which trigger deliveries already pushed (a TTL policy
// on expireAt may clear them; a week is far past any redelivery)
const PUSH_EVENTS = 'pushEvents';
const EVENT_KEEP_MS = 7 * 24 * HOUR * 1000;
const ALREADY_EXISTS = 6;

/**
 * Firestore triggers are delivered at least once: claim this delivery's
 * event id, so a redelivery of the same change pushes nothing.
 *
 * @param {FirebaseFirestore.Firestore} db Firestore.
 * @param {string} eventId The trigger's event.id.
 * @return {Promise<boolean>} true the first time (or when it can't tell:
 *   a rare double push beats a lost one).
 */
async function firstDelivery(db, eventId) {
  try {
    await db.collection(PUSH_EVENTS).doc(String(eventId)).create({
      at: Timestamp.now(),
      expireAt: Timestamp.fromMillis(Date.now() + EVENT_KEEP_MS),
    });
    return true;
  } catch (error) {
    if (error?.code === ALREADY_EXISTS || error?.code === 'already-exists') return false;
    console.warn('[push] event claim failed, sending anyway', eventId, error?.code || error);
    return true;
  }
}

/**
 * Send pushes to users' devices, each in the device's own language.
 *
 * @param {FirebaseFirestore.Firestore} db Firestore.
 * @param {Array<object>} items One per person: { uid, build, url, tag, ttl };
 *   build(locale) returns { title, body } in the device's language.
 * @param {object} [deps] { messaging, eventId }: FCM (tests pass a fake);
 *   the trigger's event.id, so a redelivery sends nothing twice.
 * @return {Promise<{sent: number, failed: number, removed: number}>}
 */
export async function sendPush(db, items, { messaging, eventId } = {}) {
  const result = { sent: 0, failed: 0, removed: 0 };
  const list = (items || []).filter((it) => it && it.uid);
  if (!list.length) return result;
  const uids = [...new Set(list.map((it) => it.uid))];
  const devices = new Map();
  await Promise.all(uids.map(async (uid) => {
    try {
      const snap = await db.collection('users').doc(uid).collection(PUSH_TOKENS).get();
      devices.set(uid, snap.docs.filter((d) => typeof d.data()?.token === 'string' && d.data().token));
    } catch (error) {
      console.warn('[push] devices read failed', uid, error?.code || error);
      devices.set(uid, []);
    }
  }));

  const out = [];
  for (const it of list) {
    for (const device of devices.get(it.uid) || []) {
      const { token, locale } = device.data();
      const { title, body } = it.build(pushLocale(locale));
      out.push({
        ref: device.ref,
        message: {
          token,
          data: { title, body, url: it.url || '/', tag: it.tag || '' },
          webpush: { headers: { Urgency: 'high', TTL: String(it.ttl || 6 * HOUR) } },
        },
      });
    }
  }
  if (!out.length) return result;
  if (eventId && !(await firstDelivery(db, eventId))) return { ...result, duplicate: true };

  const fcm = messaging || getMessaging();
  for (let i = 0; i < out.length; i += BATCH) {
    const chunk = out.slice(i, i + BATCH);
    let res;
    try {
      res = await fcm.sendEach(chunk.map((c) => c.message));
    } catch (error) {
      console.error('[push] send failed', error?.code || error);
      result.failed += chunk.length;
      continue;
    }
    await Promise.all(res.responses.map(async (r, j) => {
      if (r.success) {
        result.sent += 1;
        return;
      }
      result.failed += 1;
      if (DEAD_TOKEN.has(r.error?.code)) {
        try {
          await chunk[j].ref.delete();
          result.removed += 1;
        } catch (error) {
          console.warn('[push] dead token delete failed', error?.code || error);
        }
      }
    }));
  }
  return result;
}

/**
 * 活動轉房間: tell each opened table's players it's open.
 *
 * @param {FirebaseFirestore.Firestore} db Firestore.
 * @param {{sessionId: string, before: ?object, after: ?object, actorUid: ?string}} change
 * @param {object} [deps] Passed to sendPush.
 * @return {Promise<object>} sendPush result.
 */
export async function notifyTablesOpened(db, { sessionId, before, after, actorUid }, deps) {
  const opened = openedTables(before, after);
  // Only the host can open a table (rules), so they're who to leave out
  const actor = actorUid || after?.hostUid || null;
  const items = opened.flatMap(({ period }) => tableRecipients(after, period, actor).map((uid) => ({
    uid,
    url: `/session/${sessionId}?enter=1`,
    tag: `table-${period.gameId}`,
    ttl: 3 * HOUR,
    build: (locale) => tableOpenMessage({
      locale, eventName: after?.name, label: period.label, tournament: period.type === 'tournament',
    }),
  })));
  return sendPush(db, items, deps);
}

/**
 * 活動邀請: tell the 牌友 someone just invited to an event. Only the inviter's
 * own 牌友 (userTitles/{inviter}.pals, written by Cloud Functions) hear it.
 *
 * @param {FirebaseFirestore.Firestore} db Firestore.
 * @param {{sessionId: string, before: ?object, after: ?object}} change
 * @param {object} [deps] Passed to sendPush.
 * @return {Promise<object>} sendPush result.
 */
export async function notifyInvited(db, { sessionId, before, after }, deps) {
  const { inviterUid, uids } = newlyInvited(before, after);
  if (!uids.length) return { sent: 0, failed: 0, removed: 0 };
  const snap = await db.collection('userTitles').doc(inviterUid).get();
  const pals = snap.exists ? snap.data()?.pals : [];
  const inviter = inviterName(after, inviterUid);
  const items = invitePals(uids, pals).map((uid) => ({
    uid,
    url: `/session/${sessionId}`,
    tag: `invite-${sessionId}`,
    ttl: 24 * HOUR,
    build: (locale) => inviteMessage({
      locale, inviter, eventName: after?.name, dateTimeMs: after?.dateTimeMs,
    }),
  }));
  return sendPush(db, items, deps);
}

/**
 * 代墊: tell the people an expense newly has owing the payer.
 *
 * @param {FirebaseFirestore.Firestore} db Firestore.
 * @param {{sessionId: string, expenseId: string, before: ?object, after: ?object,
 *   actorUid: ?string}} change
 * @param {object} [deps] Passed to sendPush.
 * @return {Promise<object>} sendPush result.
 */
export async function notifyExpenseTagged(db, { sessionId, expenseId, before, after, actorUid }, deps) {
  const actor = actorUid || (!before ? after?.createdBy : null) || null;
  const tagged = newlyTagged(before, after, actor);
  const payer = after?.payerName || after?.names?.[after?.payerUid] || '';
  const items = tagged.map(({ uid, amount }) => ({
    uid,
    // The event page with that expense open (EventExpenses, ?expense=)
    url: `/session/${sessionId}?expense=${encodeURIComponent(expenseId)}`,
    tag: `expense-${expenseId}`,
    ttl: 24 * HOUR,
    build: (locale) => expenseMessage({ locale, payer, item: after?.title, amount }),
  }));
  return sendPush(db, items, deps);
}

/**
 * 賞金賽: tell each eliminator what a knockout earned them.
 *
 * @param {FirebaseFirestore.Firestore} db Firestore.
 * @param {{gameId: string, before: ?object, after: ?object}} change
 * @param {object} [deps] Passed to sendPush.
 * @return {Promise<object>} sendPush result.
 */
export async function notifyKnockouts(db, { gameId, before, after }, deps) {
  const items = knockoutEvents(before, after).map((e) => {
    const draw = e.kind === 'mystery' || e.kind === 'final';
    return {
      uid: e.uid,
      url: draw ? `/mystery-draw/${gameId}` : `/tournament-game/${gameId}`,
      ttl: 6 * HOUR,
      build: (locale) => knockoutMessage({ locale, ...e, tournamentName: after?.name }),
    };
  });
  return sendPush(db, items, deps);
}

/**
 * 神秘賞金: the draw stage opened; tell everyone holding draws.
 *
 * @param {FirebaseFirestore.Firestore} db Firestore.
 * @param {{before: ?object, after: ?object}} change tournamentSessions/{id}.
 * @param {object} [deps] Passed to sendPush.
 * @return {Promise<object>} sendPush result.
 */
export async function notifyDrawOpen(db, { before, after }, deps) {
  if (!drawStageOpened(before, after) || !after?.gameId) return { sent: 0, failed: 0, removed: 0 };
  const snap = await db.collection('games').doc(after.gameId).get();
  const game = snap.exists ? snap.data() : null;
  if (!game) return { sent: 0, failed: 0, removed: 0 };
  const { max } = envelopesLeft(game);
  const items = drawHolders(game).map(({ uid, n }) => ({
    uid,
    url: `/mystery-draw/${after.gameId}`,
    tag: `draw-${after.gameId}`,
    ttl: HOUR,
    build: (locale) => drawOpenMessage({ locale, n, max }),
  }));
  return sendPush(db, items, deps);
}
