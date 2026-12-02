/* eslint-disable valid-jsdoc */
// 代墊分帳: who owes what for one expense. Shared by the app
// (src/utils/eventExpenses.js re-exports it) and the Cloud Functions (the
// 代墊 push: who was just tagged and for how much).
//
// NO firebase imports here on purpose.
//
// An expense is a list of lines; only lines ticked as `charged` are
// collected, split evenly between the line's `assignees` (uids).

/** A number typed or read off a receipt ('1,200' → 1200), null when unusable. */
export const toNumber = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const n = Number(v.replace(/[^\d.-]/g, ''));
  return v.trim() !== '' && Number.isFinite(n) ? n : null;
};

/** A line's amount, 0 when it has none. */
export const lineAmount = (line) => {
  const n = toNumber(line?.amount);
  return n === null ? 0 : n;
};

/** Lines that are collected: ticked, with a non-zero amount. */
export function chargedLines(lines = []) {
  return lines.filter((l) => l && l.charged && lineAmount(l) !== 0);
}

/**
 * Each person's share of an expense's charged lines, whole dollars. A line is
 * split evenly between its assignees. Includes the payer's own share. Each
 * person is rounded on their own, so the payer absorbs the odd dollar rather
 * than someone being charged one they didn't spend.
 *
 * @param {{ lines: Array }} expense
 * @return {Record<string, number>} uid → amount
 */
export function expenseShares(expense) {
  const exact = {};
  for (const l of chargedLines(expense?.lines)) {
    const who = [...new Set(l.assignees || [])].filter(Boolean);
    if (!who.length) continue;
    const each = lineAmount(l) / who.length;
    for (const uid of who) exact[uid] = (exact[uid] || 0) + each;
  }
  const shares = {};
  for (const [uid, amount] of Object.entries(exact)) shares[uid] = Math.round(amount);
  return shares;
}

/**
 * Who owes the payer what for one expense (the payer's own share is left out).
 *
 * @param {{ payerUid: string, lines: Array }} expense
 * @return {Array<{ uid: string, amount: number }>} largest first
 */
export function expenseDebts(expense) {
  const shares = expenseShares(expense);
  return Object.entries(shares)
    .filter(([uid, amount]) => uid !== expense?.payerUid && amount !== 0)
    .map(([uid, amount]) => ({ uid, amount }))
    .sort((a, b) => b.amount - a.amount);
}
