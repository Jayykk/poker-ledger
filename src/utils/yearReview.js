// 年度回顧 (「你的 2026」): one player's year from their own history and
// titles. Highlights only — nothing here says who lost or by how much, and an
// amount only comes back when it is above zero.
//
// Counts go through the leaderboard's own math (aggregateHistoryRecords), so
// the year means the same thing here as on the leaderboard.
import { recordCash, roundCashTotal, totalCashDecimals } from './cashRounding.js';
import {
  CROWN_IDS, crownMonthOf, getTitleFamily, titleTierOf, wonCrownMonths,
} from './titles.js';
import {
  aggregateHistoryRecords, periodKeysForMillis, recordMillis,
} from '../../functions/src/utils/leaderboardStatsMath.js';

/** The first year with a review (the app's first full one). */
export const FIRST_REVIEW_YEAR = 2026;

const HOUR_MS = 60 * 60 * 1000;
const TAIPEI_OFFSET_MS = 8 * HOUR_MS;
// A game that ends before 06:00 still belongs to the night before
const NIGHT_ENDS_MS = 6 * HOUR_MS;
const TOP_PALS = 3;
const TOP_TITLES = 6;

// Families about giving, going out or running cold: counted, not featured
const NOT_FEATURED = new Set([
  'netLoss', 'bigLoss', 'hunted', 'rebuyer', 'bubble', 'firstOut', 'tragicHero', 'coldStreak',
]);

// A year's review is open from 15 December to the end of 15 January, Asia/Taipei.
// It counts the calendar year, so games up to 31 December still come in.
export const reviewOpensAt = (year) => Date.UTC(Number(year), 11, 15) - TAIPEI_OFFSET_MS;
export const reviewClosesAt = (year) => Date.UTC(Number(year) + 1, 0, 16) - TAIPEI_OFFSET_MS;
export const isReviewOpen = (year, now = Date.now()) => now >= reviewOpensAt(year) && now < reviewClosesAt(year);

/** The calendar year is over: nothing more will be added to its review. */
export const isReviewFinal = (year, now = Date.now()) => Number(periodKeysForMillis(now).year) > Number(year);

/** The year whose review is open now, or null outside the season. */
export function openReviewYear(now = Date.now()) {
  const thisYear = Number(periodKeysForMillis(now).year);
  return [thisYear, thisYear - 1].find((year) => year >= FIRST_REVIEW_YEAR && isReviewOpen(year, now)) ?? null;
}

/** The year to show when none is asked for: the open one, else the next to open. */
export const defaultReviewYear = (now = Date.now()) => openReviewYear(now)
  ?? Math.max(FIRST_REVIEW_YEAR, Number(periodKeysForMillis(now).year));

/** The night a game belongs to, 'YYYY-MM-DD'. */
export const nightKeyOf = (ms) => new Date(ms + TAIPEI_OFFSET_MS - NIGHT_ENDS_MS).toISOString().slice(0, 10);

/**
 * A tournament set up to try things out: four seats or fewer and nobody else
 * with an account at the table.
 */
export function isTrialTournament(uid, record) {
  if (record?.type !== 'tournament') return false;
  const rows = Array.isArray(record.settlement) ? record.settlement.filter(Boolean) : [];
  return rows.length > 0 && rows.length <= 4 && !rows.some((row) => row.odId && row.odId !== uid);
}

/** The year's games that count. */
export const yearRecords = (uid, records, year) => (records || []).filter((record) => {
  const ms = recordMillis(record);
  return ms > 0 && periodKeysForMillis(ms).year === String(year) && !isTrialTournament(uid, record);
});

const cashTotal = (records) => roundCashTotal(
  records.reduce((sum, record) => sum + recordCash(record), 0), totalCashDecimals(records),
);

function nightsOf(records) {
  const nights = new Map();
  for (const record of records) {
    const key = nightKeyOf(recordMillis(record));
    if (!nights.has(key)) nights.set(key, []);
    nights.get(key).push(record);
  }
  return nights;
}

/** The night that ended highest; null when none ended above zero. */
function bestNightOf(nights) {
  let best = null;
  for (const [date, records] of nights) {
    const cash = cashTotal(records);
    if (cash > 0 && (!best || cash > best.cash)) {
      best = {
        date,
        cash,
        games: records.length,
        names: [...new Set(records.map((r) => r.gameName).filter(Boolean))],
        champion: records.some((r) => r.type === 'tournament' && r.placement === 1),
      };
    }
  }
  return best;
}

function busiestMonthOf(records) {
  const counts = new Map();
  for (const record of records) {
    const { month } = periodKeysForMillis(recordMillis(record));
    counts.set(month, (counts.get(month) || 0) + 1);
  }
  const [top] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return top ? { month: Number(top[0].slice(5)), games: top[1] } : null;
}

/** Accounts at the same table most often: [{ uid, name, games }]. */
function topPalsOf(uid, records) {
  const pals = new Map();
  for (const record of records) {
    const rows = Array.isArray(record.settlement) ? record.settlement : [];
    const seen = new Set();
    for (const row of rows) {
      const other = row?.odId;
      if (!other || other === uid || seen.has(other)) continue;
      seen.add(other);
      const pal = pals.get(other) || { uid: other, name: '', games: 0, last: 0 };
      const ms = recordMillis(record);
      pal.games += 1;
      if (row.name && ms >= pal.last) Object.assign(pal, { name: row.name, last: ms });
      pals.set(other, pal);
    }
  }
  return [...pals.values()]
    .sort((a, b) => b.games - a.games || b.last - a.last)
    .slice(0, TOP_PALS)
    .map(({ uid: palUid, name, games }) => ({ uid: palUid, name, games }));
}

/** Titles reached in the year, best first. */
function titlesOf(titles, year) {
  const reached = Object.entries(titles?.unlocked || {})
    .filter(([id, entry]) => entry?.at > 0
      && periodKeysForMillis(entry.at).year === String(year)
      && getTitleFamily(id) && titleTierOf(id, entry.tier))
    .map(([familyId, entry]) => ({ familyId, tier: entry.tier }));
  return {
    count: reached.length,
    featured: reached
      .filter(({ familyId }) => !NOT_FEATURED.has(familyId))
      .sort((a, b) => b.tier - a.tier)
      .slice(0, TOP_TITLES),
  };
}

/** Crowns kept to the end of a month of the year: [{ id, months: [1..12] }]. */
function crownsOf(titles, year, now) {
  return CROWN_IDS
    .map((id) => ({
      id,
      months: wonCrownMonths(titles, id, crownMonthOf(now))
        .filter((month) => month.startsWith(`${year}-`))
        .map((month) => Number(month.slice(5))),
    }))
    .filter((crown) => crown.months.length)
    .sort((a, b) => b.months.length - a.months.length);
}

/**
 * @param {{uid: string, records: Array<object>, titles: ?object, year: number, now?: number}} input
 *   records: history_sub records; titles: the userTitles doc (useUserTitles cache entry)
 * @returns {?object} null when there were no games that year
 */
export function buildYearReview({ uid, records, titles = null, year, now = Date.now() }) {
  const mine = yearRecords(uid, records, year);
  if (!mine.length) return null;

  const stats = aggregateHistoryRecords(uid, mine).get(String(year));
  const { total, cash, tournament } = stats;
  const nights = nightsOf(mine);
  const net = cashTotal(mine);
  const crowns = crownsOf(titles, year, now);

  return {
    year: Number(year),
    games: total.games,
    cashGames: cash.games,
    tournamentGames: tournament.games,
    nights: nights.size,
    hosted: total.hostedGames,
    winStreak: total.winStreakBest,
    net: net > 0 ? net : null,
    bestNight: bestNightOf(nights),
    busiestMonth: busiestMonthOf(mine),
    champion: tournament.champion,
    runnerUp: tournament.runnerUp,
    itm: tournament.itm,
    knockouts: tournament.knockouts,
    pals: topPalsOf(uid, mine),
    titles: titlesOf(titles, year),
    crowns,
    crownCount: crowns.reduce((sum, crown) => sum + crown.months.length, 0),
  };
}
