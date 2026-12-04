/* eslint-disable valid-jsdoc */
// 推播: what changed in a document that someone should hear about, and who.
// The triggers in handlers/push.js read before / after and ask these.
//
// NO firebase imports here on purpose (unit tested on its own).

import { expenseDebts } from './expenseShares.js';
import {
  allTickets, envelopeAmounts, envelopeSlots, isMysteryBounty, pendingTickets, remainingSlots,
} from './mysteryBounty.js';
import {
  bountyPool, gameBountyPerEntry, headValue, isKnockoutBounty, isProgressiveBounty,
} from './bountyMath.js';

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// ── 活動轉房間 ───────────────────────────────────────────────────────

/**
 * The period of an event whose table just opened: the event's activeSlot
 * moved to a new table. Read from activeSlot, not from `periods`: any player
 * may rewrite `periods` (an RSVP; the rules can't check each period), but
 * only the host writes activeSlot. Custom periods have no table.
 *
 * @param {?object} before sessions/{id} before.
 * @param {?object} after sessions/{id} after.
 * @return {Array<{period: object, index: number}>} none or one.
 */
export function openedTables(before, after) {
  const slot = after?.activeSlot;
  if (!slot?.gameId || slot.type === 'custom' || before?.activeSlot?.gameId === slot.gameId) return [];
  const periods = after?.periods || [];
  const index = periods.findIndex((p) => p && p.id === slot.id);
  const period = periods[index];
  if (!period || period.type === 'custom' || period.status !== 'active' || period.gameId !== slot.gameId) return [];
  return [{ period, index }];
}

/**
 * Who hears that a period's table opened: its roster, but only people who
 * joined the event themselves (participantUids, which the rules let each
 * person change only for themselves; a roster entry alone could be anyone),
 * and not whoever opened it.
 *
 * @param {object} session sessions/{id}.
 * @param {object} period One of its periods.
 * @param {?string} actorUid Who made the change.
 * @return {Array<string>} uids.
 */
export function tableRecipients(session, period, actorUid) {
  const joined = new Set(session?.participantUids || []);
  return [...new Set(period?.rosterUids || [])].filter((uid) => uid && joined.has(uid) && uid !== actorUid);
}

/**
 * Who made a change. Firestore triggers never name the signed-in user (their
 * auth types are service_account / api_key / system / unauthenticated /
 * unknown), so the app writes updatedBy on the changes that push. Unverified,
 * but a false one can only keep one person from a push.
 *
 * @param {?object} doc The document after the change.
 * @return {?string} uid.
 */
export function editorOf(doc) {
  return (typeof doc?.updatedBy === 'string' && doc.updatedBy) || null;
}

// ── 代墊 ────────────────────────────────────────────────────────────

/**
 * People an expense now has owing the payer who didn't before (a new
 * expense: everyone tagged), with what they owe. Not the payer, not whoever
 * saved it.
 *
 * @param {?object} before The expense before (null: just created).
 * @param {?object} after The expense after (null: deleted).
 * @param {?string} actorUid Who saved it.
 * @return {Array<{uid: string, amount: number}>}
 */
export function newlyTagged(before, after, actorUid) {
  if (!after) return [];
  const owed = new Set(before ? expenseDebts(before).filter((d) => d.amount > 0).map((d) => d.uid) : []);
  return expenseDebts(after).filter((d) => d.amount > 0 && !owed.has(d.uid) && d.uid !== actorUid);
}

// ── 賞金賽 ──────────────────────────────────────────────────────────

/**
 * The envelopes nobody has drawn yet: how many, the biggest amount, and
 * whether the biggest kind of the game is still among them (only when there
 * are smaller kinds too: equal envelopes have no top prize).
 *
 * @param {object} game games/{id}.
 * @return {{left: number, max: number, topLeft: boolean}}
 */
export function envelopesLeft(game) {
  const players = game?.players || [];
  const pool = bountyPool(players, game?.baseBuyIn, gameBountyPerEntry(game || {}));
  const amounts = envelopeAmounts(game?.bounty, pool);
  const left = remainingSlots(game?.bounty, players);
  const max = left.reduce((m, s) => Math.max(m, amounts[s.slot] || 0), 0);
  const shares = envelopeSlots(game?.bounty).map((s) => s.share);
  const topShare = Math.max(0, ...shares);
  const topLeft = shares.some((s) => s < topShare) && left.some((s) => s.share === topShare);
  return { left: left.length, max, topLeft };
}

/**
 * Knockouts a game update just recorded, one entry per eliminator with an
 * account (the player knocked out is never told).
 *   KO / PKO: the eliminator's knockout count went up by one: what they won
 *     (and their new head, PKO).
 *   Mystery: a new knockout ticket (the eliminators get a draw), or a final
 *     draw (champion / deal).
 * Undoing a knockout (counts going down, a ticket removed) tells no one.
 *
 * @param {?object} before games/{id} before.
 * @param {?object} after games/{id} after.
 * @return {Array<{uid: string, kind: string, victim: string, amount: number,
 *   head: number, count: number, max: number, left: number, topLeft: boolean}>}
 */
export function knockoutEvents(before, after) {
  if (!before || !after || after.type !== 'tournament') return [];
  const prev = new Map((before.players || []).map((p) => [p.id, p]));
  const players = after.players || [];
  const byId = new Map(players.map((p) => [p.id, p]));
  const out = [];

  if (isKnockoutBounty(after.bounty)) {
    const victims = players.filter((p) => p.eliminated && prev.has(p.id) && !prev.get(p.id).eliminated);
    const victim = victims.length === 1 ? victims[0].name || '' : '';
    const progressive = isProgressiveBounty(after.bounty);
    const perEntry = gameBountyPerEntry(after);
    for (const p of players) {
      const was = prev.get(p.id);
      if (!was || !p.uid || num(p.knockouts) - num(was.knockouts) !== 1) continue;
      out.push({
        uid: p.uid,
        kind: progressive ? 'pko' : 'ko',
        victim,
        amount: Math.max(0, num(p.bountyWon) - num(was.bountyWon)),
        head: progressive ? headValue(p, perEntry) : 0,
        count: num(p.knockouts),
        max: 0,
        left: 0,
        topLeft: false,
      });
    }
  }

  if (isMysteryBounty(after.bounty)) {
    const old = new Set(allTickets(before.players || []).map((t) => t.id));
    const fresh = allTickets(players).filter((t) => !old.has(t.id) && (t.envelope === null || t.envelope === undefined));
    if (fresh.length) {
      const env = envelopesLeft(after);
      for (const t of fresh) {
        const victim = t.final ? '' : byId.get(t.holderId)?.name || '';
        for (const id of [...new Set(t.by || [])]) {
          const uid = byId.get(id)?.uid;
          if (!uid) continue;
          out.push({
            uid, kind: t.final ? 'final' : 'mystery', victim, amount: 0, head: 0, count: 0, ...env,
          });
        }
      }
    }
  }
  return out;
}

/**
 * Did the 抽獎舞台 just open (players may draw from their phones now)?
 *
 * @param {?object} before tournamentSessions/{id} before.
 * @param {?object} after tournamentSessions/{id} after.
 * @return {boolean}
 */
export function drawStageOpened(before, after) {
  return after?.state?.mysteryStage?.open === true && before?.state?.mysteryStage?.open !== true;
}

/**
 * Who holds draws they can make themselves, and how many: the eliminators
 * on each waiting ticket (a shared knockout: each of them). None with
 * physical envelopes (the host records those).
 *
 * @param {object} game games/{id}.
 * @return {Array<{uid: string, n: number}>}
 */
export function drawHolders(game) {
  if (!isMysteryBounty(game?.bounty) || game.bounty.drawMode === 'manual') return [];
  const players = game.players || [];
  const byId = new Map(players.map((p) => [p.id, p]));
  const counts = new Map();
  for (const t of pendingTickets(players)) {
    for (const id of new Set(t.by || [])) {
      const uid = byId.get(id)?.uid;
      if (uid) counts.set(uid, (counts.get(uid) || 0) + 1);
    }
  }
  return [...counts].map(([uid, n]) => ({ uid, n }));
}

// ── 活動邀請 ─────────────────────────────────────────────────────────

/**
 * Who a session update newly invited, and who invited them. invitedUids only
 * grows (the rules; declining goes to declinedUids), so nobody is told twice
 * about one event. Nothing once the event is over.
 *   inviter: updatedBy (the rules make a player's invite carry their own
 *     uid), else the host; they must be the host or signed up.
 *   uids: not the inviter, not the host, not anyone already signed up.
 * The caller still keeps only the inviter's 牌友 (invitePals).
 *
 * @param {?object} before sessions/{id} before.
 * @param {?object} after sessions/{id} after.
 * @return {{inviterUid: ?string, uids: Array<string>}}
 */
export function newlyInvited(before, after) {
  const none = { inviterUid: null, uids: [] };
  if (!before || !after || after.status === 'completed') return none;
  const had = new Set(Array.isArray(before.invitedUids) ? before.invitedUids : []);
  const added = (Array.isArray(after.invitedUids) ? after.invitedUids : [])
    .filter((uid) => typeof uid === 'string' && uid && !had.has(uid));
  if (!added.length) return none;
  const inviterUid = editorOf(after) || after.hostUid || null;
  const joined = new Set(after.participantUids || []);
  if (!inviterUid || (inviterUid !== after.hostUid && !joined.has(inviterUid))) return none;
  const uids = [...new Set(added)].filter((uid) => uid !== inviterUid && uid !== after.hostUid && !joined.has(uid));
  return { inviterUid, uids };
}

/**
 * The invited people who are the inviter's 牌友: an invite pushes to nobody
 * else. The rules hold invitedUids to the writer's 牌友 too; this is checked
 * again against updatedBy, which a host's write could name anyone in.
 *
 * @param {Array<string>} uids Newly invited.
 * @param {?Array<string>} pals The inviter's userTitles pals.
 * @return {Array<string>}
 */
export function invitePals(uids, pals) {
  const circle = new Set(Array.isArray(pals) ? pals : []);
  return (uids || []).filter((uid) => circle.has(uid));
}

/**
 * The inviter's name as the event knows it: the host's, else their roster
 * entry ('' when neither).
 *
 * @param {?object} session sessions/{id}.
 * @param {?string} uid The inviter.
 * @return {string}
 */
export function inviterName(session, uid) {
  if (!session || !uid) return '';
  if (uid === session.hostUid && session.hostName) return String(session.hostName);
  for (const p of session.periods || []) {
    const entry = (p?.roster || []).find((r) => r && r.uid === uid);
    if (entry?.name) return String(entry.name);
  }
  return '';
}
