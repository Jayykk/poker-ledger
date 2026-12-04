/**
 * Session flow helpers
 * Pure decision & aggregation logic for the live-event (Session) layer, now
 * organised around ordered "periods" (時段): routing a visitor to the right
 * view, per-period RSVP capacity checks, building the redirect target for the
 * active period's table, and rolling a session's tables into one summary.
 *
 * Kept free of Vue/Firebase (mirrors src/utils/pokerEntry.js) so the rules can
 * be unit-tested directly; the components/composables just act on what these
 * return.
 */
import { rowCash, totalCashDecimals } from './cashRounding.js';

// ── Role ─────────────────────────────────────────────────────────────

/** Is this uid the host (organiser) of the session? */
export function isHost(session, uid) {
  return !!session && !!uid && session.hostUid === uid;
}

// ── Periods ──────────────────────────────────────────────────────────

/** Find a period by id, or null. */
export function periodById(session, periodId) {
  if (!session || !periodId) return null;
  return (session.periods || []).find((p) => p && p.id === periodId) || null;
}

/** The uids signed up for a period (prefers the denormalised rosterUids). */
export function periodRosterUids(period) {
  if (!period) return [];
  if (Array.isArray(period.rosterUids)) return period.rosterUids;
  return (period.roster || []).map((r) => r && r.uid).filter(Boolean);
}

/** Number signed up for a period. */
export function periodCount(period) {
  if (!period) return 0;
  if (Array.isArray(period.roster)) return period.roster.length;
  return periodRosterUids(period).length;
}

/** Has a period hit its own maxPlayers? (<= 0 means uncapped.) */
export function periodFull(period) {
  const max = Number(period?.maxPlayers) || 0;
  if (max <= 0) return false;
  return periodCount(period) >= max;
}

/** A period is locked for sign-up changes once it is active or done. */
export function isPeriodLocked(period) {
  return !!period && !!period.status && period.status !== 'queued';
}

/**
 * Can this uid still toggle their sign-up for a period? Only while the period is
 * queued, and either they're already in it (so they can leave) or it isn't full.
 */
export function canJoinPeriod(period, uid) {
  if (!period || !uid) return false;
  if (isPeriodLocked(period)) return false;
  if (periodRosterUids(period).includes(uid)) return true;
  return !periodFull(period);
}

/** Is this uid signed up for a specific period? */
export function isSignedUpForPeriod(session, uid, periodId) {
  if (!uid) return false;
  return periodRosterUids(periodById(session, periodId)).includes(uid);
}

/** Is this uid signed up for ANY period (i.e. a participant of the event)? */
export function isParticipant(session, uid) {
  if (!session || !uid) return false;
  if (Array.isArray(session.participantUids)) return session.participantUids.includes(uid);
  return (session.periods || []).some((p) => periodRosterUids(p).includes(uid));
}

// ── 邀請牌友 ─────────────────────────────────────────────────────────
// sessions.invitedUids: everyone ever invited (it only grows);
// sessions.declinedUids: the ones who said no. Signing up needs no invite.

const uidList = (v) => (Array.isArray(v) ? v.filter((uid) => typeof uid === 'string' && uid) : []);

/** May this uid invite people? The host and anyone signed up, until it ends. */
export function canInvite(session, uid) {
  if (!session || !uid || session.status === 'completed') return false;
  return isHost(session, uid) || isParticipant(session, uid);
}

/**
 * Invited people who haven't answered: not signed up, not declined (and
 * never the host).
 * @return {Array<string>} uids
 */
export function pendingInvitees(session) {
  if (!session) return [];
  const declined = new Set(uidList(session.declinedUids));
  return [...new Set(uidList(session.invitedUids))]
    .filter((uid) => uid !== session.hostUid && !declined.has(uid) && !isParticipant(session, uid));
}

/** Is this uid holding an open invite to an event that is still on? */
export function isInvited(session, uid) {
  if (!session || !uid || session.status === 'completed') return false;
  return pendingInvitees(session).includes(uid);
}

/**
 * My 牌友 as the invite picker lists them: 'joined' (signed up, or the
 * host), 'invited' (already on the list, whatever they answered) or 'free'.
 * @param {Object} session
 * @param {Array<string>} pals uids
 * @return {Array<{uid: string, state: string}>}
 */
export function inviteCandidates(session, pals) {
  const invited = new Set(uidList(session?.invitedUids));
  return [...new Set(uidList(pals))].map((uid) => {
    if (isHost(session, uid) || isParticipant(session, uid)) return { uid, state: 'joined' };
    return { uid, state: invited.has(uid) ? 'invited' : 'free' };
  });
}

/**
 * Who signed up for the latest other event in a list (the picker's 上一場的人).
 * @param {Array<Object>} sessions Events I host or joined.
 * @param {string} exceptId The event being invited to.
 * @return {Array<string>} uids
 */
export function lastEventParticipants(sessions, exceptId) {
  const others = (sessions || []).filter((s) => s && s.id !== exceptId && uidList(s.participantUids).length);
  if (!others.length) return [];
  const latest = others.reduce((a, b) => ((b.dateTimeMs || 0) > (a.dateTimeMs || 0) ? b : a));
  return uidList(latest.participantUids);
}

// ── Active period → route ────────────────────────────────────────────

/**
 * Build the redirect path for the active period's table. Linked periods route
 * to their player-facing table by gameId — cash to the ledger (/game/:id),
 * tournaments to the table manager (/tournament-game/:id), NOT the clock.
 * Returns null for custom periods (no gameId) or when nothing is active.
 */
export function buildActiveRoute(activeSlot) {
  if (!activeSlot || !activeSlot.gameId) return null;
  const t = activeSlot.type || activeSlot.kind;
  if (t === 'tournament') return `/tournament-game/${activeSlot.gameId}`;
  return `/game/${activeSlot.gameId}`;
}

// ── View routing decision ────────────────────────────────────────────

/**
 * Decide what the SessionView should show for this visitor.
 *   mode 'completed'    → finished → show the session summary
 *   mode 'host-console' → host (any non-completed status) → management console
 *   mode 'rsvp'         → everyone else → the period sign-up board. A member
 *                         signed up for the active linked period also gets
 *                         `route`: their table, which the page offers as a
 *                         button. (It used to jump them straight in, which kept
 *                         them off this page and its 代墊分帳 while a table ran.)
 *
 * @param {Object} session - sessions/{id} document
 * @param {string} uid - the local user's uid
 * @return {{mode: string, route?: string}}
 */
export function resolveSessionView(session, uid) {
  if (!session) return { mode: 'completed' };
  if (session.status === 'completed') return { mode: 'completed' };

  if (isHost(session, uid)) {
    return { mode: 'host-console', route: buildActiveRoute(session.activeSlot) };
  }

  if (session.status === 'active') {
    const route = buildActiveRoute(session.activeSlot);
    const activeId = session.activeSlot?.id;
    if (route && activeId && isSignedUpForPeriod(session, uid, activeId)) {
      return { mode: 'rsvp', route };
    }
  }
  // Scheduling, or active-but-not-in-the-running-table: the sign-up board.
  return { mode: 'rsvp' };
}

// ── Location ─────────────────────────────────────────────────────────

/** Is there a venue name to show? (Location is always public.) */
export function canViewLocation(session) {
  return !!session?.location?.name;
}

// ── Defaults ─────────────────────────────────────────────────────────

/**
 * Default session name: "YYYYMMDD 德州撲克活動", derived from the given time so
 * the function stays pure/testable (caller passes Date.now()).
 */
export function defaultSessionName(dateMs) {
  const d = new Date(typeof dateMs === 'number' ? dateMs : Date.parse(dateMs));
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day} 德州撲克活動`;
}

/**
 * Keep a date-stamped event name in step with the event's date. A name that
 * still starts with the previous date's YYYYMMDD stamp — the default
 * "20260929 德州撲克活動" or a tweaked "20260929 週五局" — gets the new stamp
 * with the rest kept; any other name was chosen by hand and is left alone
 * (as is an empty one: the placeholder / save fallback already follow the
 * date).
 *
 * @param {string} name - current name field
 * @param {number} prevDateMs - date before the change
 * @param {number} nextDateMs - date after the change
 * @returns {string} the name to show
 */
export function renameForDate(name, prevDateMs, nextDateMs) {
  const current = name || '';
  const prevStamp = defaultSessionName(prevDateMs).slice(0, 8);
  const nextStamp = defaultSessionName(nextDateMs).slice(0, 8);
  if (!prevStamp || !nextStamp || prevStamp === nextStamp) return current;
  const trimmed = current.trimStart();
  if (!trimmed.startsWith(prevStamp)) return current;
  return nextStamp + trimmed.slice(prevStamp.length);
}

// ── Session summary aggregation ──────────────────────────────────────

/**
 * Roll a session's finished tables into one summary, mirroring the cash-value
 * aggregation in useDailyReport (profit/buy-in divided by each table's rate,
 * player ranking keyed by odId with a name fallback).
 *
 * @param {Array<{name?, kind?, rate?, settlement?, settlementSnapshot?}>} tableGames
 *   Each table's game doc; settlement rows are { odId, name, buyIn, stack, profit }.
 * @return {{tables, ranking, tableCount, totalBuyIn, topWinners, topLosers}}
 */
export function aggregateSessionSummary(tableGames = []) {
  const map = new Map(); // key: odId|name → aggregated player row
  let totalBuyIn = 0;
  let tableCount = 0;
  const tables = [];

  for (const g of tableGames) {
    if (!g) continue;
    const rows = g.settlement || g.settlementSnapshot;
    if (!Array.isArray(rows)) continue;
    tableCount += 1;
    const rate = Number(g.rate) || 1;
    let tableBuyIn = 0;

    for (const p of rows) {
      const key = p.odId || p.name;
      if (!key) continue;
      const cashProfit = rowCash(p, rate);
      const cashBuyIn = (Number(p.buyIn) || 0) / rate;
      tableBuyIn += cashBuyIn;

      const existing = map.get(key);
      if (existing) {
        existing.profitCash += cashProfit;
        existing.buyInCash += cashBuyIn;
        existing.tables += 1;
        if (p.odId && !existing.odId) existing.odId = p.odId;
      } else {
        map.set(key, {
          odId: p.odId || null,
          name: p.name,
          profitCash: cashProfit,
          buyInCash: cashBuyIn,
          tables: 1,
        });
      }
    }

    totalBuyIn += tableBuyIn;
    tables.push({
      name: g.name || '',
      kind: g.kind || 'cash',
      buyInCash: tableBuyIn,
      players: rows.length,
    });
  }

  const ranking = [...map.values()].sort((a, b) => b.profitCash - a.profitCash);
  return {
    tables,
    ranking,
    tableCount,
    totalBuyIn,
    // Display precision for ranking totals (see totalCashDecimals)
    cashDecimals: totalCashDecimals(tableGames),
    topWinners: ranking.filter((p) => p.profitCash > 0).slice(0, 3),
    topLosers: ranking.filter((p) => p.profitCash < 0).slice(-3).reverse(),
  };
}
