/* eslint-disable valid-jsdoc */
// 代墊分帳: who owes what for one expense. Shared by the app
// (src/utils/eventExpenses.js re-exports it) and the Cloud Functions (the
// 代墊 push: who was just tagged and for how much).
//
// NO firebase imports here on purpose.
//
// An expense is a list of lines; only lines ticked as `charged` are
// collected. An item is split evenly between its `assignees` (uids). A fee
// or discount line (kind 'fee') says how in `split`:
//   'ratio'  by what each person's items come to in this expense
//            (delivery / service fees, an order-wide discount)
//   'items'  onto the items in `itemIds`, so to whoever had them, by what
//            each had of them (buy one get one, a discount on one item)
//   'people' evenly between its `assignees` (a personal coupon or points);
//            also every fee saved before there was a choice

export const SPLIT = { RATIO: 'ratio', ITEMS: 'items', PEOPLE: 'people' };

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

const isFee = (l) => l?.kind === 'fee';

/** How a line is split ('people' for items and for fees saved before `split`). */
export function lineSplit(line) {
  if (!isFee(line)) return SPLIT.PEOPLE;
  return line.split === SPLIT.RATIO || line.split === SPLIT.ITEMS ? line.split : SPLIT.PEOPLE;
}

const people = (l) => [...new Set(l?.assignees || [])].filter(Boolean);

/**
 * Each charged item's exact shares.
 *
 * @param {Array} lines
 * @return {Map<string, Record<string, number>>} line id → uid → amount
 */
function itemShares(lines) {
  const out = new Map();
  chargedLines(lines).forEach((l, i) => {
    if (isFee(l)) return;
    const who = people(l);
    if (!who.length) return;
    const each = lineAmount(l) / who.length;
    const shares = {};
    for (const uid of who) shares[uid] = (shares[uid] || 0) + each;
    // lines saved without an id still count (they just can't be named)
    out.set(l.id || `#${i}`, shares);
  });
  return out;
}

const addInto = (into, from) => {
  for (const [uid, n] of Object.entries(from)) into[uid] = (into[uid] || 0) + n;
  return into;
};

/**
 * Who a fee / discount line falls on, as weights (uid → weight): its
 * assignees ('people'), or what each person's items come to, all of them
 * ('ratio') or the ones it names ('items'). Empty when it falls on nobody.
 */
function feeWeights(line, items) {
  const split = lineSplit(line);
  if (split === SPLIT.PEOPLE) return Object.fromEntries(people(line).map((uid) => [uid, 1]));
  const ids = split === SPLIT.ITEMS ? new Set(line.itemIds || []) : null;
  const weights = {};
  for (const [id, shares] of items) {
    if (!ids || ids.has(id)) addInto(weights, shares);
  }
  return weights;
}

/**
 * Each person's exact share of an expense (not rounded): what they owe for
 * their items and their part of the fees / discounts. Includes the payer.
 *
 * @param {{ lines: Array }} expense
 * @return {Record<string, number>} uid → amount
 */
export function exactShares(expense) {
  const lines = expense?.lines || [];
  const items = itemShares(lines);
  const exact = {};
  for (const shares of items.values()) addInto(exact, shares);
  for (const l of chargedLines(lines)) {
    if (!isFee(l)) continue;
    const weights = Object.entries(feeWeights(l, items)).filter(([, w]) => w > 0);
    const total = weights.reduce((s, [, w]) => s + w, 0);
    if (!total) continue;
    for (const [uid, w] of weights) exact[uid] = (exact[uid] || 0) + (lineAmount(l) * w) / total;
  }
  return exact;
}

/**
 * Who a charged line falls on (uids), for checking it before saving: its
 * assignees, or for a 'ratio' / 'items' fee the people with those items.
 *
 * @param {object} line
 * @param {Array} lines Every line of the expense.
 * @return {Array<string>}
 */
export function lineCovers(line, lines = []) {
  if (!isFee(line) || lineSplit(line) === SPLIT.PEOPLE) return people(line);
  const weights = feeWeights(line, itemShares(lines));
  return Object.keys(weights).filter((uid) => weights[uid] > 0);
}

/**
 * What each person's charged items come to, before any fee or discount
 * (not rounded). The editor shows it next to what they end up paying.
 *
 * @param {{ lines: Array }} expense
 * @return {Record<string, number>} uid → amount
 */
export function itemTotals(expense) {
  const out = {};
  for (const shares of itemShares(expense?.lines || []).values()) addInto(out, shares);
  return out;
}

/**
 * Each person's share of an expense's charged lines, whole dollars. Includes
 * the payer's own share. Each person is rounded on their own, so the payer
 * absorbs the odd dollar rather than someone being charged one they didn't
 * spend.
 *
 * @param {{ lines: Array }} expense
 * @return {Record<string, number>} uid → amount
 */
export function expenseShares(expense) {
  const shares = {};
  for (const [uid, amount] of Object.entries(exactShares(expense))) {
    shares[uid] = Math.round(amount);
  }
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
