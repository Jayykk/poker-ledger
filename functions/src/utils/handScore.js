// 牌力: reading recorded cards and ranking 5–7 cards as one number.
//
// NO imports here on purpose: used by the Cloud Functions (handEvents.js: the
// 手牌 titles' equities) and the app (src/utils/handRecordFlow.js: the
// winner picked by default when a hand is recorded).

const SUIT_OF = Object.freeze({
  '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c', 's': 's', 'h': 'h', 'd': 'd', 'c': 'c',
});
export const RANK_CHARS = 'AKQJT98765432';

/**
 * A recorded card in pokersolver notation ('A♠' → 'As', '10♥' → 'Th').
 *
 * @param {*} card Recorded card.
 * @return {?string} Card, or null when it can't be read.
 */
export function toSolverCard(card) {
  if (typeof card !== 'string') return null;
  const text = card.trim();
  if (text.length < 2) return null;
  const suit = SUIT_OF[text.slice(-1).toLowerCase()] || SUIT_OF[text.slice(-1)];
  let rank = text.slice(0, -1).toUpperCase();
  if (rank === '10') rank = 'T';
  if (!suit || rank.length !== 1 || !RANK_CHARS.includes(rank)) return null;
  return rank + suit;
}

// handScore: a plain 7-card ranking that orders hands exactly like
// handEvaluator.js (pokersolver; checked against it in
// tests/functions/handEvents.test.js), fast enough for the equities' tens of
// thousands of showdowns per pair.
const SCORE_RANKS = '23456789TJQKA';
const SCORE_SUITS = 'shdc';
const B = 13;
const B5 = B ** 5;

/**
 * Solver card → 0..51 (rank · 4 + suit, rank 0 = deuce).
 *
 * @param {string} card Card ('Th').
 * @return {number}
 */
export function cardInt(card) {
  return SCORE_RANKS.indexOf(card[0]) * 4 + SCORE_SUITS.indexOf(card[1]);
}

/**
 * Highest straight in a rank bitmask (bit r = rank r).
 *
 * @param {number} mask Rank bitmask.
 * @return {number} Top rank of the straight, -1 when none.
 */
function straightTop(mask) {
  // bit 0 = the ace played low, bit r + 1 = rank r
  const ext = (mask << 1) | ((mask >> 12) & 1);
  for (let hi = 13; hi >= 4; hi--) {
    const need = 0x1F << (hi - 4);
    if ((ext & need) === need) return hi - 1;
  }
  return -1;
}

/**
 * Score of a category plus up to five ranks, highest first.
 *
 * @param {number} category 0 high card … 8 straight flush.
 * @param {Array<number>} ranks Tie-breaking ranks, most significant first.
 * @return {number}
 */
function packScore(category, ranks) {
  let score = category * B5;
  for (let i = 0; i < 5; i++) score += (ranks[i] ?? 0) * B ** (4 - i);
  return score;
}

/**
 * Strength of the best 5 of 5–7 cards as one number (higher is better, equal
 * is a split): category 0 high card … 8 straight flush, then the ranks that
 * break ties.
 *
 * @param {Array<number>} cards cardInt() cards.
 * @return {number}
 */
export function handScore(cards) {
  const counts = new Array(13).fill(0);
  const suitMask = [0, 0, 0, 0];
  const suitCount = [0, 0, 0, 0];
  let mask = 0;
  for (const c of cards) {
    const r = c >> 2;
    const s = c & 3;
    counts[r] += 1;
    suitMask[s] |= 1 << r;
    suitCount[s] += 1;
    mask |= 1 << r;
  }
  let flushMask = 0;
  for (let s = 0; s < 4; s++) {
    if (suitCount[s] >= 5) flushMask = suitMask[s];
  }
  if (flushMask) {
    const top = straightTop(flushMask);
    if (top >= 0) return packScore(8, [top]);
  }
  const quads = [];
  const trips = [];
  const pairs = [];
  const singles = [];
  for (let r = 12; r >= 0; r--) {
    if (counts[r] === 4) quads.push(r);
    else if (counts[r] === 3) trips.push(r);
    else if (counts[r] === 2) pairs.push(r);
    else if (counts[r] === 1) singles.push(r);
  }
  const highest = (exclude) => {
    for (let r = 12; r >= 0; r--) if (counts[r] && !exclude.includes(r)) return r;
    return 0;
  };
  if (quads.length) return packScore(7, [quads[0], highest([quads[0]])]);
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const pair = Math.max(trips[1] ?? -1, pairs[0] ?? -1);
    return packScore(6, [trips[0], pair]);
  }
  if (flushMask) {
    const ranks = [];
    for (let r = 12; r >= 0 && ranks.length < 5; r--) if (flushMask & (1 << r)) ranks.push(r);
    return packScore(5, ranks);
  }
  const straight = straightTop(mask);
  if (straight >= 0) return packScore(4, [straight]);
  if (trips.length) return packScore(3, [trips[0], ...singles.slice(0, 2)]);
  if (pairs.length >= 2) return packScore(2, [pairs[0], pairs[1], highest([pairs[0], pairs[1]])]);
  if (pairs.length) return packScore(1, [pairs[0], ...singles.slice(0, 3)]);
  return packScore(0, singles.slice(0, 5));
}
