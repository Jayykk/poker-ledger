// 稱號 (titles): the catalog and the pure rules around it.
//
// NO firebase imports here on purpose: this module is shared by
//   - functions/src/handlers/userTitles.js   (recompute after each game, setTitlePrefs)
//   - functions/scripts/backfill_leaderboard_stats.js (through the handler)
//   - src/utils/titles.js                     (badge names, 稱號圖鑑 progress)
//   - tests/titleRules.test.js
//
// A title family is one achievement with ten steps, tier 1 → 10, each its own
// name. The rarity comes from the tier in bands of two (src/utils/titles.js
// titleRarity): 1–2 common, 3–4 rare, 5–6 epic, 7–8 legendary (crown icon),
// 9–10 mythic.
//
// Families read the user's all-time leaderboardStats doc ({ total, cash,
// tournament } buckets, see leaderboardStatsMath.js). The thresholds are
// TITLE_LADDERS below, one line per family; tune them there.
//
// Stored per user in userTitles/{uid} (server-written only):
//   unlocked  { [familyId]: { tier, at } }  only ever goes up; `at` = when the
//             current tier was first reached (millis)
//   prefs     { mode: 'off'|'auto'|'pick', titleId, titleTier, showRoomTitles,
//               frame: 'auto'|'none'|frameId, nameSet: 'classic'|'chuuni' }
//               titleTier: which reached step of the picked family to show
//               (null = its highest; shown at most at the reached tier, so a
//               rebuild that lowers it clamps). nameSet: which set of names
//               the player's own title shows in (TITLE_NAME_SETS)
//   display   { familyId, tier, frame, nameSet? } | null   what other players
//             see. familyId / tier are null when the title is off (or none is
//             unlocked) but a frame is still shown; the whole display is
//             null only when there is neither a title nor a frame. nameSet
//             is there only for a title in another set than classic (none =
//             classic, so docs from before name sets read the same); crowns
//             and live room titles have one set of names and never carry it.
//   ladder    TITLE_LADDER_VERSION: the tiers are on the ten-step ladders.
//             Docs without it use the old 1..4 numbering; upgradeTitlesDoc
//             reads them on the new ladders until the backfill rewrites them.
//
// 頭像框 (avatar frames): every step of a family is its own named title, so
// the titles held = the steps reached across all families (titleCount);
// FRAME_TIERS says how many earn each frame. `unlocked` only grows, so a frame
// never drops. prefs.frame 'auto' shows the highest earned; a lower earned one
// can be picked.
// 主題框 (THEME_FRAMES): a frame with its own look per title family, earned
// while that family is at THEME_FRAME_MIN_TIER or above. Shown only when
// picked ('auto' stays the highest tier frame); a pick that is no longer
// earned (a rebuild lowered the family) falls back like 'auto'. A client
// that doesn't know a frame id shows no frame.
//
// 十階框 (APEX_FRAMES): a second, grander frame per title family, earned at
// the family's last step (APEX_FRAME_MIN_TIER). Everything else is like a
// themed frame: kept once earned, shown only when picked.
//
// 王座框 (CROWN_FRAMES): a frame per 本月王座, worn through the month after
// its crown was won. Picked like a themed frame; at the month change it falls
// back like 'auto' (display.month marks a display that hangs on the month,
// whether through its title or its frame).
//
// 本月王座 (source 'crown', CROWN_FAMILIES): monthly #1 inside the user's
// 牌友圈, judged in crownRules.js and stored apart from `unlocked`:
//   crowns        { [crownId]: monthKey }   leading monthKey's race, or its
//                                           final holder once it is over
//   crownHistory  { [crownId]: [monthKey] } months won
//   display.month the month the crown is worn in when the display hangs on a
//                 crown, so a reader can tell it went stale at the month
//                 change (effectiveDisplay)
// A crown is worn the month after it is won (wornCrowns: in November the
// crowns of October), never while its race is still running. crownCtx =
// { crowns, crownHistory, month } (the current month) everywhere below.
// Crowns never count toward frames (nor does anything with an expiresAt), so
// a frame can't drop when a crown goes. In auto a worn crown beats any other
// title (CROWN_IDS order when several); pick may choose a worn crown and
// falls back to auto once it is gone.
//
// frames    { [frameId]: at }  when each tier / themed frame was first earned
//           (millis; 0 = earned before this was recorded). Crown frames are
//           not in it: their months are the crown's (wonCrownMonths).
// 手牌 (and 復仇者 under 獵頭) are plain stats families too: the projection
// stores each game's hand events on history_sub (utils/handEvents.js) and the
// stats sum them into the total bucket. Sources 'hand' / 'event' stay unused.
// Live in-room titles (獵人 / 本場金主 …) are computed on the client from the
// room itself and never stored: src/utils/roomTitles.js. Each player's
// prefs.showRoomTitles decides whether they can be given one. In a room the
// live title wins over a crown, a crown over a normal title.
// evaluateTitles() only evaluates source 'stats'; resolveDisplay() accepts any
// unlocked family so later sources can plug into the same doc.

import { groupsStdDev } from './leaderboardStatsMath.js';
import {
  CROWN_DEFS, applyCrownMonth, crownMonthOf, crownStateFromScratch, isCrownId,
  sameCrownHistory, sameCrowns, wornCrowns,
} from './crownRules.js';

export const TITLE_GROUPS = Object.freeze(['wallet', 'hunter', 'tournament', 'hands', 'attendance']);

export const TITLE_SOURCES = Object.freeze({
  STATS: 'stats',
  CROWN: 'crown',
  ROOM: 'room',
  HAND: 'hand',
  EVENT: 'event',
});

export const TITLE_MODES = Object.freeze(['off', 'auto', 'pick']);

// Name sets: the same titles under other names (titles.families.* is classic,
// titles.familiesChuuni.* the 中二 one). Each player picks the set their own
// title shows in; the display carries it to everyone who sees the badge.
export const NAME_SET_CLASSIC = 'classic';
export const NAME_SET_CHUUNI = 'chuuni';
export const TITLE_NAME_SETS = Object.freeze([NAME_SET_CLASSIC, NAME_SET_CHUUNI]);

// Opt-in: nothing shows (title, frame, room titles) until the player turns
// it on in 我的
export const DEFAULT_TITLE_PREFS = Object.freeze({
  mode: 'off',
  titleId: null,
  // The step of the picked family to show: 1..10, null = the highest reached
  titleTier: null,
  showRoomTitles: false,
  frame: 'none',
  nameSet: NAME_SET_CLASSIC,
});

/**
 * Stored prefs that are just the defaults from before opt-in (auto title,
 * auto frame, room titles on, nothing picked) — written by the backfill, not
 * chosen by the player. migrate_title_prefs_opt_in.js resets these.
 *
 * @param {?object} prefs Stored (raw) prefs.
 * @return {boolean}
 */
export function isLegacyDefaultPrefs(prefs) {
  const p = prefs || {};
  return (p.mode === undefined || p.mode === 'auto')
    && !p.titleId
    && (p.showRoomTitles === undefined || p.showRoomTitles === true)
    && (p.frame === undefined || p.frame === 'auto')
    // Fields that came after opt-in: a value here is the player's own choice
    && (p.nameSet === undefined || p.nameSet === 'classic')
    && (p.titleTier === undefined || p.titleTier === null);
}

// 頭像框: titles held (see titleCount; a family at tier n holds n) needed for
// each frame. Set from functions/scripts/simulate_title_tiers.js on
// production (2026-10); run it again before moving them.
export const FRAME_MIN_BRONZE = 10;
export const FRAME_MIN_SILVER = 25;
export const FRAME_MIN_GOLD = 50;
export const FRAME_MIN_PLATINUM = 80;
export const FRAME_MIN_DIAMOND = 100;

// 頭像框, lowest first: `min` titles held earn the frame
export const FRAME_TIERS = Object.freeze([
  Object.freeze({ id: 'bronze', min: FRAME_MIN_BRONZE }),
  Object.freeze({ id: 'silver', min: FRAME_MIN_SILVER }),
  Object.freeze({ id: 'gold', min: FRAME_MIN_GOLD }),
  Object.freeze({ id: 'platinum', min: FRAME_MIN_PLATINUM }),
  Object.freeze({ id: 'diamond', min: FRAME_MIN_DIAMOND }),
]);
export const FRAME_IDS = Object.freeze(FRAME_TIERS.map((f) => f.id));
// prefs.frame: the highest earned frame
export const FRAME_AUTO = 'auto';
// prefs.frame: no frame shown
export const FRAME_NONE = 'none';

// 主題框: reaching `minTier` of `family` earns the frame `id`. Every title
// family has one. Adding one is
// an entry here, its draw function in src/utils/frameFx.js and its name
// (titles.frames.*).
export const THEME_FRAME_MIN_TIER = 5;
export const THEME_FRAMES = Object.freeze([
  Object.freeze({ id: 'fire', family: 'hotStreak', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'thunder', family: 'volatile', minTier: THEME_FRAME_MIN_TIER }),
  // 黃金律 ('gold' is the tier frame)
  Object.freeze({ id: 'coin', family: 'netWin', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'king', family: 'champion', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'frost', family: 'coldStreak', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'abyss', family: 'badBeat', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'tide', family: 'hunter', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'petal', family: 'netLoss', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'firework', family: 'bigWin', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'meteor', family: 'bigLoss', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'zen', family: 'steady', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'ghost', family: 'hunted', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'mystery', family: 'mysteryTop', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'blade', family: 'avenger', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'laurel', family: 'itm', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'firebird', family: 'phoenix', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'reload', family: 'rebuyer', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'silverwing', family: 'runnerUp', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'foam', family: 'bubble', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'gale', family: 'firstOut', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'clash', family: 'cooler', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'thorn', family: 'tragicHero', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'quad', family: 'quads', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'rainbow', family: 'straightFlush', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'royal', family: 'royalFlush', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'clock', family: 'regular', minTier: THEME_FRAME_MIN_TIER }),
  Object.freeze({ id: 'carnival', family: 'host', minTier: THEME_FRAME_MIN_TIER }),
]);
export const THEME_FRAME_IDS = Object.freeze(THEME_FRAMES.map((f) => f.id));
// 十階框: the last step of `family` earns the frame `id`, the family's themed
// frame grown up (frameFx draws the themed one whole, with more around it).
// Drawn in batches: a family without an entry has none yet.
export const APEX_FRAME_MIN_TIER = 10;
export const APEX_FRAMES = Object.freeze([
  Object.freeze({ id: 'eldorado', family: 'netWin', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'sakura', family: 'netLoss', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'hanabi', family: 'bigWin', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'starfall', family: 'bigLoss', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'raijin', family: 'volatile', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'mirror', family: 'steady', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'poseidon', family: 'hunter', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'hyakki', family: 'hunted', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'fortune', family: 'mysteryTop', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'shura', family: 'avenger', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'emperor', family: 'champion', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'triumph', family: 'itm', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'immortal', family: 'phoenix', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'overload', family: 'rebuyer', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'seraph', family: 'runnerUp', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'mirage', family: 'bubble', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'cyclone', family: 'firstOut', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'voideye', family: 'badBeat', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'taiji', family: 'cooler', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'bloodcrown', family: 'tragicHero', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'fourgods', family: 'quads', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'bifrost', family: 'straightFlush', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'palace', family: 'royalFlush', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'eternity', family: 'regular', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'nightcity', family: 'host', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'hellfire', family: 'hotStreak', minTier: APEX_FRAME_MIN_TIER }),
  Object.freeze({ id: 'icethrone', family: 'coldStreak', minTier: APEX_FRAME_MIN_TIER }),
]);
export const APEX_FRAME_IDS = Object.freeze(APEX_FRAMES.map((f) => f.id));
// 王座框: winning `crown` in a month earns the frame `id` for the month after
export const CROWN_FRAMES = Object.freeze([
  Object.freeze({ id: 'mint', crown: 'crownProfit' }),
  Object.freeze({ id: 'grace', crown: 'crownLoss' }),
  Object.freeze({ id: 'tycoon', crown: 'crownBoss' }),
  Object.freeze({ id: 'reticle', crown: 'crownHunter' }),
  Object.freeze({ id: 'sunrise', crown: 'crownRegular' }),
]);
export const CROWN_FRAME_IDS = Object.freeze(CROWN_FRAMES.map((f) => f.id));
// Every frame an avatar can wear: the tier frames, the themed ones, the
// last-step ones, the crown ones
export const ALL_FRAME_IDS = Object.freeze([
  ...FRAME_IDS, ...THEME_FRAME_IDS, ...APEX_FRAME_IDS, ...CROWN_FRAME_IDS,
]);
const FRAME_PREFS = Object.freeze([FRAME_AUTO, FRAME_NONE, ...ALL_FRAME_IDS]);

// σ (volatility / steadiness) needs this many games with a known 組 size
export const TITLE_MIN_GROUP_GAMES = 10;
// 穩健: σ of the per-game result (組) below this (where 老闆's ladder starts)
// 2.6: at 1.5 nobody qualified (Nov 2026: of 11 players with 10+ games one
// was under 1.5, and not in profit)
export const STEADY_MAX_STDDEV = 2.6;

// Steps per family
export const TITLE_TIER_COUNT = 10;
// userTitles.ladder of docs on the ten-step ladders (old docs have none)
export const TITLE_LADDER_VERSION = 2;

// The thresholds of tier 1 → 10, one line per family. Set after about a year
// of play (the production high in each comment): tier 1 is a first taste,
// today's leaders sit around tier 5–7, tier 9–10 take years. Money is in the
// leaderboard's unit (cash), 組 / σ as the stats store them.
export const TITLE_LADDERS = Object.freeze({
  // ── 錢包
  // Σ of the games won / given (grossWon / grossGiven), not the net
  netWin: [1000, 2000, 4000, 7000, 12000, 20000, 30000, 45000, 70000, 100000], // top 38K → 7
  netLoss: [1000, 2000, 4000, 7000, 12000, 20000, 30000, 45000, 70000, 100000], // top 47K → 8
  bigWin: [2, 3, 4, 6, 8, 10, 14, 18, 22, 30], // 組, top 12.95 → 6
  bigLoss: [2, 3, 4, 5, 6, 8, 10, 13, 16, 20], // 組, top 9.1 → 6
  volatile: [1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 5], // σ (組), top 3.31 → 7
  steady: [10, 15, 20, 30, 40, 55, 70, 90, 120, 160], // games (most played 105)
  // ── 獵頭
  hunter: [1, 2, 3, 4, 5, 7, 10, 15, 25, 40], // top 5 → 5
  hunted: [1, 2, 3, 5, 7, 10, 15, 20, 30, 50], // top 3 → 3
  mysteryTop: [1, 2, 3, 4, 5, 6, 8, 10, 15, 20], // top 1 → 1
  avenger: [1, 2, 3, 4, 5, 7, 10, 15, 20, 30],
  // ── 錦標賽
  champion: [1, 2, 3, 5, 7, 10, 15, 20, 30, 50], // top 7 → 5
  itm: [1, 3, 5, 7, 10, 14, 20, 30, 45, 70], // top 12 → 5
  phoenix: [1, 2, 3, 4, 5, 6, 7, 8, 9, 12], // rebuys in a game that still cashed
  rebuyer: [1, 3, 5, 8, 12, 16, 22, 30, 50, 80], // top 14 → 5
  runnerUp: [1, 2, 3, 4, 6, 8, 10, 15, 20, 30], // top 6 → 5
  bubble: [1, 2, 3, 4, 5, 7, 10, 13, 17, 25], // top 5 → 5
  firstOut: [1, 2, 3, 4, 5, 7, 10, 13, 17, 25], // top 5 → 5
  // ── 手牌 (single digits so far)
  badBeat: [1, 2, 3, 4, 5, 6, 8, 10, 15, 20],
  cooler: [1, 2, 3, 4, 5, 7, 10, 13, 17, 25],
  tragicHero: [1, 2, 3, 4, 5, 6, 8, 10, 15, 20],
  quads: [1, 2, 3, 4, 5, 7, 10, 13, 17, 25],
  straightFlush: [1, 2, 3, 4, 5, 6, 7, 8, 10, 12],
  royalFlush: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  // ── 出席
  regular: [5, 10, 20, 30, 50, 80, 120, 160, 220, 300], // top 105 → 6
  host: [3, 5, 10, 20, 35, 50, 75, 100, 150, 250], // top 72 → 6
  hotStreak: [2, 3, 4, 5, 6, 8, 10, 12, 15, 20], // top 8 → 6
  coldStreak: [2, 3, 4, 6, 8, 10, 13, 16, 20, 25], // top 12 → 6
});

// The 1..4 ladders before ten steps: { oldTier: threshold } per family, only
// to read docs written before TITLE_LADDER_VERSION (upgradeTitlesDoc). The
// old netWin / netLoss steps were nets; read on today's gross ladders they
// are still a floor (the games won add up to at least the net).
const LEGACY_LADDERS = Object.freeze({
  netWin: { 1: 2000, 2: 5000, 3: 10000, 4: 30000 },
  netLoss: { 1: 2000, 2: 5000, 3: 15000, 4: 40000 },
  bigWin: { 1: 4, 2: 7, 3: 10, 4: 15 },
  bigLoss: { 1: 3, 2: 5, 3: 8, 4: 12 },
  volatile: { 1: 2, 2: 3, 3: 3.5, 4: 5 },
  steady: { 1: 10, 2: 20, 3: 40, 4: 80 },
  hunter: { 1: 5, 2: 20, 3: 50, 4: 120 },
  hunted: { 1: 5, 2: 20, 3: 50, 4: 120 },
  mysteryTop: { 2: 1, 3: 3, 4: 10 },
  avenger: { 3: 1 },
  champion: { 1: 1, 2: 3, 3: 6, 4: 12 },
  itm: { 1: 3, 2: 10, 3: 25, 4: 50 },
  phoenix: { 2: 2, 3: 4, 4: 6 },
  rebuyer: { 1: 10, 2: 30, 3: 100 },
  runnerUp: { 3: 5 },
  bubble: { 3: 5 },
  firstOut: { 3: 5 },
  badBeat: { 2: 1, 3: 3, 4: 10 },
  cooler: { 2: 1, 3: 3, 4: 5 },
  tragicHero: { 3: 1 },
  quads: { 2: 1, 3: 5 },
  straightFlush: { 3: 1 },
  royalFlush: { 4: 1 },
  regular: { 1: 10, 2: 40, 3: 100, 4: 200 },
  host: { 1: 5, 2: 15, 3: 40, 4: 100 },
  hotStreak: { 2: 4, 3: 7, 4: 10 },
  coldStreak: { 2: 4, 3: 7, 4: 10 },
});

const num = (value) => Number(value) || 0;
const total = (stats) => stats?.total || {};
const tour = (stats) => stats?.tournament || {};
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Money of the games won (`grossWon`) or given (`grossGiven`) in the total
 * bucket. A stats doc from before those fields (LEADERBOARD_STATS_VERSION < 6)
 * falls back to the net it does have, until the backfill rewrites it.
 *
 * @param {?object} stats All-time stats.
 * @param {string} field 'grossWon' | 'grossGiven'.
 * @param {number} net The net-based value for an old doc.
 * @return {number}
 */
function grossOr(stats, field, net) {
  const value = total(stats)[field];
  return Number.isFinite(value) ? value : net;
}

/**
 * σ of the per-game result in 組, or null below TITLE_MIN_GROUP_GAMES.
 *
 * @param {?object} stats All-time stats.
 * @return {?number}
 */
function stdDevOf(stats) {
  const bucket = total(stats);
  if (num(bucket.groupGames) < TITLE_MIN_GROUP_GAMES) return null;
  return groupsStdDev(bucket);
}

/**
 * Build a family on its TITLE_LADDERS line: threshold i unlocks tier i + 1.
 *
 * @param {string} id Family id (stable: stored in userTitles docs).
 * @param {string} group One of TITLE_GROUPS.
 * @param {function(object): number} metric all-time stats → value.
 * @param {object} [options] `{ hidden }`: ??? + a riddle until tier 1.
 * @return {object} Family definition.
 */
function family(id, group, metric, { hidden = false } = {}) {
  const thresholds = TITLE_LADDERS[id];
  const ascending = thresholds?.every((t, i) => i === 0 || t > thresholds[i - 1]);
  if (thresholds?.length !== TITLE_TIER_COUNT || !ascending) {
    throw new Error(`titleRules: ${id} needs ${TITLE_TIER_COUNT} ascending thresholds`);
  }
  return Object.freeze({
    id,
    group,
    hidden,
    source: TITLE_SOURCES.STATS,
    metric,
    descKey: `titles.families.${id}.desc`,
    hintKey: hidden ? `titles.families.${id}.hint` : null,
    tiers: Object.freeze(thresholds.map((threshold, i) => Object.freeze({
      tier: i + 1,
      threshold,
      nameKey: `titles.families.${id}.t${i + 1}`,
    }))),
  });
}

export const TITLE_FAMILIES = Object.freeze([
  // ── 錢包 ────────────────────────────────────────────────────────
  // Money in the leaderboard's unit (cash: profitCash, or chips / rate). The
  // games won and the games given add up apart, so one never cancels the
  // other (本月印鈔機 / 大善人 crowns still judge the month's net)
  family('netWin', 'wallet', (s) => grossOr(s, 'grossWon', Math.max(0, num(total(s).profit)))),
  family('netLoss', 'wallet', (s) => grossOr(s, 'grossGiven', Math.max(0, -num(total(s).profit)))),
  family('bigWin', 'wallet', (s) => num(total(s).maxWinGroups)),
  family('bigLoss', 'wallet', (s) => num(total(s).maxLossGroups)),
  family('volatile', 'wallet', (s) => {
    const sd = stdDevOf(s);
    return sd == null ? 0 : round2(sd);
  }),
  family('steady', 'wallet', (s) => {
    const sd = stdDevOf(s);
    const ok = sd != null && sd < STEADY_MAX_STDDEV && num(total(s).profit) > 0;
    return ok ? num(total(s).games) : 0;
  }),

  // ── 獵頭 ────────────────────────────────────────────────────────
  family('hunter', 'hunter', (s) => num(tour(s).knockouts)),
  family('hunted', 'hunter', (s) => num(tour(s).knockedOut)),
  family('mysteryTop', 'hunter', (s) => num(tour(s).topDraws)),
  // Paid back in the same game (knockoutLog.js revengeCounts)
  family('avenger', 'hunter', (s) => num(total(s).revenge), { hidden: true }),

  // ── 錦標賽 ──────────────────────────────────────────────────────
  family('champion', 'tournament', (s) => num(tour(s).champion)),
  family('itm', 'tournament', (s) => num(tour(s).itm)),
  family('phoenix', 'tournament', (s) => num(tour(s).maxRebuyItm)),
  family('rebuyer', 'tournament', (s) => num(tour(s).rebuyCount)),
  family('runnerUp', 'tournament', (s) => num(tour(s).runnerUp), { hidden: true }),
  family('bubble', 'tournament', (s) => num(tour(s).bubble), { hidden: true }),
  family('firstOut', 'tournament', (s) => num(tour(s).firstOut), { hidden: true }),

  // ── 手牌 ────────────────────────────────────────────────────────
  // From the recorded hands (games/{id}/hands, utils/handEvents.js), summed
  // into the total bucket. Only hands someone recorded count.
  family('badBeat', 'hands', (s) => num(total(s).badBeatWins), { hidden: true }),
  family('cooler', 'hands', (s) => num(total(s).coolers)),
  family('tragicHero', 'hands', (s) => num(total(s).tragicHero), { hidden: true }),
  family('quads', 'hands', (s) => num(total(s).quads)),
  family('straightFlush', 'hands', (s) => num(total(s).straightFlush), { hidden: true }),
  family('royalFlush', 'hands', (s) => num(total(s).royalFlush), { hidden: true }),

  // ── 出席 ────────────────────────────────────────────────────────
  family('regular', 'attendance', (s) => num(total(s).games)),
  family('host', 'attendance', (s) => num(total(s).hostedGames)),
  family('hotStreak', 'attendance', (s) => num(total(s).winStreakBest)),
  family('coldStreak', 'attendance', (s) => num(total(s).lossStreakBest)),
]);

// Families taken out of the catalog (nightOwl 夜貓子, 2026-12: games ending
// 01:00–06:00, nobody got past its first step). What a player had stays in
// `unlocked` and still counts toward the frames, so no frame drops; it is no
// longer shown, picked or listed, and its themed frame is gone with it.
export const RETIRED_TITLE_FAMILIES = Object.freeze(['nightOwl']);
const isRetiredFamily = (id) => RETIRED_TITLE_FAMILIES.includes(id);
// A retired family's old 1..4 steps on the ten-step ladder it left with
// ({ oldTier: tier }), so a doc from before the ladders still counts what it
// did while the family was in the catalog (nightOwl's old step 3 = 10 games
// = tier 4 of 1, 3, 5, 10, …)
const RETIRED_LEGACY_TIERS = Object.freeze({ nightOwl: Object.freeze({ 3: 4 }) });

// A crown's one step. Stored in displays as is, so it stays 4 from the old
// ladders; the badge styles crowns by family (red-gold + crown icon), not by
// this number.
export const CROWN_TIER = 4;

// 本月王座: one step each (crown icon), judged monthly in the 牌友圈
// (crownRules.js), never in `unlocked` and never toward frames. Kept out of
// TITLE_FAMILIES so the 圖鑑 counts and evaluateTitles only see stats titles;
// getTitleFamily / titleTierOf know them.
export const CROWN_FAMILIES = Object.freeze(CROWN_DEFS.map((crown) => Object.freeze({
  id: crown.id,
  group: 'crown',
  hidden: false,
  source: TITLE_SOURCES.CROWN,
  metric: crown.metric,
  descKey: `titles.families.${crown.id}.desc`,
  hintKey: null,
  tiers: Object.freeze([Object.freeze({
    tier: CROWN_TIER,
    threshold: crown.min,
    nameKey: `titles.families.${crown.id}.t${CROWN_TIER}`,
  })]),
})));

const FAMILY_BY_ID = new Map([...TITLE_FAMILIES, ...CROWN_FAMILIES].map((f) => [f.id, f]));

/**
 * @param {string} id Family id.
 * @return {?object} Family definition.
 */
export function getTitleFamily(id) {
  return FAMILY_BY_ID.get(id) || null;
}

/**
 * Tier step of a family by tier number.
 *
 * @param {object|string} familyOrId Family or its id.
 * @param {number} tier Tier.
 * @return {?object} `{ tier, threshold, nameKey }`.
 */
export function titleTierOf(familyOrId, tier) {
  const fam = typeof familyOrId === 'string' ? getTitleFamily(familyOrId) : familyOrId;
  return fam?.tiers.find((step) => step.tier === tier) || null;
}

/**
 * Highest tier a value reaches in a family (0 = none).
 *
 * @param {object} fam Family.
 * @param {number} value Metric value.
 * @return {number}
 */
function tierForValue(fam, value) {
  let reached = 0;
  for (const step of fam.tiers) {
    if (value >= step.threshold) reached = step.tier;
  }
  return reached;
}

/**
 * Every stats-based title the all-time stats reach right now.
 *
 * @param {?object} allTimeStats leaderboardStats `all` doc ({ total, cash, tournament }).
 * @return {Object<string, number>} familyId → tier (families with no tier left out).
 */
export function evaluateTitles(allTimeStats) {
  const result = {};
  if (!allTimeStats) return result;
  for (const fam of TITLE_FAMILIES) {
    if (fam.source !== TITLE_SOURCES.STATS) continue;
    const tier = tierForValue(fam, num(fam.metric(allTimeStats)));
    if (tier > 0) result[fam.id] = tier;
  }
  return result;
}

/**
 * A tier stored with the old 1..4 numbering, on the ten-step ladder: the tier
 * the old step's threshold reaches now (at least 1: it was unlocked). This is
 * a floor (the value was at least that), so the backfill can only move it up.
 *
 * @param {string} id Family id.
 * @param {number} oldTier Stored tier.
 * @return {number}
 */
export function legacyTier(id, oldTier) {
  const fam = getTitleFamily(id);
  const threshold = LEGACY_LADDERS[id]?.[oldTier];
  if (!fam || threshold == null) return Math.min(TITLE_TIER_COUNT, oldTier);
  return Math.max(1, tierForValue(fam, threshold));
}

/**
 * A userTitles doc with its tiers on the ten-step ladders. Docs written
 * before them (no `ladder`) get each stats family's tier mapped (legacyTier)
 * and their stored display dropped, so it is resolved again from the mapped
 * tiers (effectiveDisplay) instead of showing an old tier number under the
 * new rarity. A retired family's tier is mapped the way it was when it left
 * (RETIRED_LEGACY_TIERS). Crowns, families this build doesn't know and
 * everything else on the doc stay as they are. Docs already on the ladders
 * come back as is.
 *
 * @param {?object} doc userTitles doc.
 * @return {?object}
 */
export function upgradeTitlesDoc(doc) {
  if (!doc || doc.ladder === TITLE_LADDER_VERSION) return doc;
  const unlocked = {};
  for (const [id, entry] of Object.entries(doc.unlocked || {})) {
    const stats = getTitleFamily(id)?.source === TITLE_SOURCES.STATS;
    const valid = entry && Number.isInteger(entry.tier) && entry.tier > 0;
    const retiredTier = valid ? RETIRED_LEGACY_TIERS[id]?.[entry.tier] : undefined;
    if (stats && valid) unlocked[id] = { ...entry, tier: legacyTier(id, entry.tier) };
    else unlocked[id] = retiredTier ? { ...entry, tier: retiredTier } : entry;
  }
  return { ...doc, unlocked, display: null, ladder: TITLE_LADDER_VERSION };
}

/**
 * Progress towards a family's next tier.
 *
 * @param {object|string} familyOrId Family or its id.
 * @param {?object} allTimeStats leaderboardStats `all` doc.
 * @param {number} [unlockedTier=0] Tier already unlocked (titles never go
 *   down, so the next goal starts above it even if the value dropped).
 * @return {?{familyId: string, value: number, tier: number,
 *   next: ?{tier: number, threshold: number, nameKey: string},
 *   from: number, ratio: number, maxed: boolean}}
 */
export function nextTierProgress(familyOrId, allTimeStats, unlockedTier = 0) {
  const fam = typeof familyOrId === 'string' ? getTitleFamily(familyOrId) : familyOrId;
  if (!fam) return null;
  const value = allTimeStats ? num(fam.metric(allTimeStats)) : 0;
  const tier = Math.max(num(unlockedTier), tierForValue(fam, value));
  const next = fam.tiers.find((step) => step.tier > tier) || null;
  if (!next) {
    return { familyId: fam.id, value, tier, next: null, from: 0, ratio: 1, maxed: true };
  }
  const prev = fam.tiers.filter((step) => step.tier <= tier).pop();
  const from = prev ? prev.threshold : 0;
  const span = next.threshold - from;
  const ratio = span > 0 ? Math.min(1, Math.max(0, (value - from) / span)) : 0;
  return { familyId: fam.id, value, tier, next, from, ratio, maxed: false };
}

/**
 * Merge freshly evaluated tiers into the stored unlocked map. Tiers only go
 * up; `at` changes only when a family reaches a higher tier.
 *
 * @param {?Object<string, {tier: number, at: number}>} previous Stored map.
 * @param {Object<string, number>} evaluated evaluateTitles() result.
 * @param {number} now Unix millis for new unlocks.
 * @return {{unlocked: object, upgraded: Array<{familyId: string, tier: number}>}}
 */
export function mergeUnlocked(previous, evaluated, now) {
  const unlocked = {};
  for (const [id, entry] of Object.entries(previous || {})) {
    if (entry && Number.isInteger(entry.tier) && entry.tier > 0) {
      unlocked[id] = { tier: entry.tier, at: num(entry.at) };
    }
  }
  const upgraded = [];
  for (const [id, tier] of Object.entries(evaluated || {})) {
    if (!unlocked[id] || tier > unlocked[id].tier) {
      unlocked[id] = { tier, at: now };
      upgraded.push({ familyId: id, tier });
    }
  }
  return { unlocked, upgraded };
}

/**
 * Rebuild the unlocked map from fresh tiers only, for a backfill after the
 * thresholds moved (mergeUnlocked never lowers a tier, so a raised threshold
 * would otherwise keep what the old one gave). A family at or below the tier
 * it had keeps its `at`; one that is now higher gets `now`. Entries this
 * can't judge (crowns, anything expiring, families this build doesn't know)
 * stay as they are. `previous` must already be on the ten-step ladders
 * (upgradeTitlesDoc; buildUserTitles does that).
 *
 * @param {?Object<string, {tier: number, at: number}>} previous Stored map.
 * @param {Object<string, number>} evaluated evaluateTitles() result.
 * @param {number} now Unix millis for new unlocks.
 * @return {{unlocked: object, upgraded: Array<{familyId: string, tier: number}>}}
 */
export function rebuildUnlocked(previous, evaluated, now) {
  const unlocked = {};
  for (const [id, entry] of Object.entries(previous || {})) {
    const fam = getTitleFamily(id);
    const unjudged = !fam || entry?.expiresAt != null || fam.source === TITLE_SOURCES.CROWN;
    if (unjudged) unlocked[id] = entry;
  }
  const upgraded = [];
  for (const [id, tier] of Object.entries(evaluated || {})) {
    const prev = previous?.[id];
    if (prev && Number.isInteger(prev.tier) && prev.tier >= tier) {
      unlocked[id] = { tier, at: num(prev.at) };
    } else {
      unlocked[id] = { tier, at: now };
      upgraded.push({ familyId: id, tier });
    }
  }
  return { unlocked, upgraded };
}

/**
 * Same families at the same tiers?
 *
 * @param {?object} a Unlocked map.
 * @param {?object} b Unlocked map.
 * @return {boolean}
 */
function sameUnlocked(a, b) {
  const ka = Object.keys(a || {});
  const kb = Object.keys(b || {});
  return ka.length === kb.length && ka.every((id) => (a[id]?.tier || 0) === (b?.[id]?.tier || 0));
}

/**
 * Does this unlocked entry count toward frames? Crowns (time-limited, phase 3)
 * and anything carrying an expiry don't, so frames never drop.
 *
 * @param {string} id Family id.
 * @param {?object} entry Unlocked entry.
 * @return {boolean}
 */
function countsTowardFrames(id, entry) {
  if (!entry || !Number.isInteger(entry.tier) || entry.tier <= 0) return false;
  if (entry.expiresAt != null) return false;
  return getTitleFamily(id)?.source !== TITLE_SOURCES.CROWN;
}

/**
 * Titles held: every step of a family is its own named title, so a family at
 * tier 3 holds three (the steps reached; with ten steps 1..10 that is the
 * tier). A family this build doesn't know (newer catalog) counts its tier.
 *
 * @param {?Object<string, {tier: number}>} unlocked Stored unlocked map.
 * @return {number}
 */
export function titleCount(unlocked) {
  let count = 0;
  for (const [id, entry] of Object.entries(unlocked || {})) {
    if (!countsTowardFrames(id, entry)) continue;
    const fam = getTitleFamily(id);
    count += fam ? fam.tiers.filter((step) => step.tier <= entry.tier).length : entry.tier;
  }
  return count;
}

/**
 * Rank of a frame id in FRAME_TIERS (-1 = not a frame).
 *
 * @param {?string} frameId Frame id.
 * @return {number}
 */
export function frameRank(frameId) {
  return FRAME_IDS.indexOf(frameId);
}

/**
 * Highest frame the unlocked titles earn.
 *
 * @param {?object} unlocked Stored unlocked map.
 * @return {?string} Frame id, null below the first one.
 */
export function earnedFrame(unlocked) {
  const count = titleCount(unlocked);
  let earned = null;
  for (const frame of FRAME_TIERS) {
    if (count >= frame.min) earned = frame.id;
  }
  return earned;
}

/**
 * Frames up to the earned one (lowest first).
 *
 * @param {?object} unlocked Stored unlocked map.
 * @return {Array<string>}
 */
export function earnedFrames(unlocked) {
  return FRAME_IDS.slice(0, frameRank(earnedFrame(unlocked)) + 1);
}

/**
 * The catalog entry of a frame earned through a title family: a themed frame
 * or a 十階框 (the two differ only in the tier they need).
 *
 * @param {?string} frameId Frame id.
 * @return {?{id: string, family: string, minTier: number}} null when it is
 *   neither.
 */
export function getThemeFrame(frameId) {
  return THEME_FRAMES.find((f) => f.id === frameId) || getApexFrame(frameId);
}

/**
 * A 十階框's catalog entry.
 *
 * @param {?string} frameId Frame id.
 * @return {?{id: string, family: string, minTier: number}} null when it is
 *   not one.
 */
export function getApexFrame(frameId) {
  return APEX_FRAMES.find((f) => f.id === frameId) || null;
}

/**
 * The frames of a list whose family is at their minTier or above. Like the
 * tier frames, an entry with an expiry never earns one.
 *
 * @param {Array<object>} frames THEME_FRAMES or APEX_FRAMES.
 * @param {?object} unlocked Stored unlocked map.
 * @return {Array<string>} Frame ids, catalog order.
 */
function earnedFamilyFrames(frames, unlocked) {
  return frames
    .filter((f) => {
      const entry = unlocked?.[f.family];
      return countsTowardFrames(f.family, entry) && entry.tier >= f.minTier;
    })
    .map((f) => f.id);
}

/**
 * Themed frames the unlocked titles earn (catalog order): the frame's family
 * is at its minTier or above. Like the tier frames, an entry with an expiry
 * never earns one.
 *
 * @param {?object} unlocked Stored unlocked map.
 * @return {Array<string>} Frame ids.
 */
export function earnedThemeFrames(unlocked) {
  return earnedFamilyFrames(THEME_FRAMES, unlocked);
}

/**
 * 十階框 the unlocked titles earn (catalog order): the frame's family is at
 * its last step.
 *
 * @param {?object} unlocked Stored unlocked map.
 * @return {Array<string>} Frame ids.
 */
export function earnedApexFrames(unlocked) {
  return earnedFamilyFrames(APEX_FRAMES, unlocked);
}

/**
 * A crown frame's catalog entry.
 *
 * @param {?string} frameId Frame id.
 * @return {?{id: string, crown: string}} null when it is not a crown frame.
 */
export function getCrownFrame(frameId) {
  return CROWN_FRAMES.find((f) => f.id === frameId) || null;
}

/**
 * Crown frames that can be worn now (catalog order): their crown was won
 * last month (wornCrowns).
 *
 * @param {?object} crownCtx crownCtxOf(doc, month): stored crowns, history and the
 *   current month key.
 * @return {Array<string>} Frame ids.
 */
export function earnedCrownFrames(crownCtx) {
  const held = new Set(wornCrowns(crownCtx));
  return CROWN_FRAMES.filter((f) => held.has(f.crown)).map((f) => f.id);
}

/**
 * Can this frame be worn: a tier frame up to the earned one, an earned
 * themed frame, or the frame of a crown held won last month.
 *
 * @param {?string} frameId Frame id.
 * @param {?object} unlocked Stored unlocked map.
 * @param {?object} [crownCtx] crownCtxOf(doc, month): stored crowns, history and
 *   the current month key (none: no crown frames).
 * @return {boolean}
 */
export function isFrameEarned(frameId, unlocked, crownCtx = null) {
  if (getCrownFrame(frameId)) return earnedCrownFrames(crownCtx).includes(frameId);
  if (getApexFrame(frameId)) return earnedApexFrames(unlocked).includes(frameId);
  if (getThemeFrame(frameId)) return earnedThemeFrames(unlocked).includes(frameId);
  return FRAME_IDS.includes(frameId) && frameRank(frameId) <= frameRank(earnedFrame(unlocked));
}

/**
 * The frame shown: the picked one while earned (a tier frame, a themed one or
 * a crown one), else the highest earned tier frame. 'auto' never gives a
 * themed or a crown one; a crown frame whose crown is gone falls back the
 * same way (the pick stays, so winning the crown again brings it back).
 *
 * @param {?object} unlocked Stored unlocked map.
 * @param {?object} prefs Stored prefs.
 * @param {?object} [crownCtx] crownCtxOf(doc, month): stored crowns, history and
 *   the current month key (none: no crown frames).
 * @return {?string} Frame id or null.
 */
export function resolveFrame(unlocked, prefs, crownCtx = null) {
  const picked = normalizeTitlePrefs(prefs).frame;
  if (picked === FRAME_NONE) return null;
  const special = getThemeFrame(picked) || getCrownFrame(picked);
  if (special && isFrameEarned(picked, unlocked, crownCtx)) return picked;
  const earned = earnedFrame(unlocked);
  if (!earned) return null;
  if (FRAME_IDS.includes(picked) && frameRank(picked) <= frameRank(earned)) return picked;
  return earned;
}

/**
 * A valid prefs.titleTier (an integer 1..TITLE_TIER_COUNT)?
 *
 * @param {*} value Anything.
 * @return {boolean}
 */
function isTitleTier(value) {
  return Number.isInteger(value) && value >= 1 && value <= TITLE_TIER_COUNT;
}

/**
 * The step of a picked family that shows: the picked one (prefs.titleTier),
 * never above the tier reached (a rebuild can lower that), and the highest
 * reached when none is picked. resolveTitle and the 指定 picker both use it.
 *
 * @param {number} reached Tier reached in the family.
 * @param {?number} titleTier prefs.titleTier (null: the highest).
 * @return {number}
 */
export function pickedTitleTier(reached, titleTier) {
  return isTitleTier(titleTier) ? Math.min(titleTier, reached) : reached;
}

/**
 * Normalize stored prefs (missing / bad fields → defaults).
 *
 * @param {?object} prefs Stored prefs.
 * @return {{mode: string, titleId: ?string, titleTier: ?number,
 *   showRoomTitles: boolean, frame: string, nameSet: string}}
 */
export function normalizeTitlePrefs(prefs) {
  const p = prefs || {};
  return {
    mode: TITLE_MODES.includes(p.mode) ? p.mode : DEFAULT_TITLE_PREFS.mode,
    titleId: typeof p.titleId === 'string' && p.titleId ? p.titleId : null,
    titleTier: isTitleTier(p.titleTier) ? p.titleTier : DEFAULT_TITLE_PREFS.titleTier,
    showRoomTitles: typeof p.showRoomTitles === 'boolean'
      ? p.showRoomTitles
      : DEFAULT_TITLE_PREFS.showRoomTitles,
    frame: FRAME_PREFS.includes(p.frame) ? p.frame : DEFAULT_TITLE_PREFS.frame,
    nameSet: TITLE_NAME_SETS.includes(p.nameSet) ? p.nameSet : DEFAULT_TITLE_PREFS.nameSet,
  };
}

/**
 * The name set a display's title shows in: classic unless the display says
 * otherwise (docs from before name sets have none), and always classic for a
 * crown, which has one set of names.
 *
 * @param {?object} display Display ({ familyId, nameSet }).
 * @return {string} One of TITLE_NAME_SETS.
 */
export function displayNameSet(display) {
  if (!display?.familyId || isCrownId(display.familyId)) return NAME_SET_CLASSIC;
  return TITLE_NAME_SETS.includes(display.nameSet) ? display.nameSet : NAME_SET_CLASSIC;
}

/**
 * Validate a setTitlePrefs request against the unlocked titles. Fields left
 * out keep their current value.
 *
 * A crown can be picked while it is worn (won last month, `crownCtx`); once it is
 * gone the stored pick shows as auto, and other prefs stay changeable.
 *
 * `titleTier` picks a reached step of the picked family (null: its highest).
 * A different `titleId` without one resets it to null; crowns have one step
 * and ignore it.
 *
 * @param {?object} input `{ mode?, titleId?, titleTier?, showRoomTitles?, frame?,
 *   nameSet? }`.
 * @param {?object} current Stored prefs.
 * @param {?object} unlocked Stored unlocked map.
 * @param {?object} [crownCtx] crownCtxOf(doc, month): stored crowns, history and the
 *   current month key.
 * @return {object} { prefs } or { error }, error: 'bad-mode' | 'bad-title' |
 *   'not-unlocked' | 'bad-tier' | 'tier-locked' | 'bad-toggle' | 'bad-frame' |
 *   'frame-locked' | 'bad-name-set'
 */
export function validateTitlePrefs(input, current, unlocked, crownCtx = null) {
  const base = normalizeTitlePrefs(current);
  const data = input || {};
  const next = { ...base };
  const held = new Set(wornCrowns(crownCtx));
  const pickable = (id) => (isCrownId(id) ? held.has(id) : !!unlocked?.[id] && !isRetiredFamily(id));

  if (data.mode !== undefined) {
    if (!TITLE_MODES.includes(data.mode)) return { error: 'bad-mode' };
    next.mode = data.mode;
  }
  if (data.titleId !== undefined) {
    if (data.titleId !== null && (typeof data.titleId !== 'string' || !data.titleId)) {
      return { error: 'bad-title' };
    }
    if (data.titleId !== null && !pickable(data.titleId)) return { error: 'not-unlocked' };
    // Another family: its highest step unless a step comes with it
    if (data.titleId !== base.titleId) next.titleTier = null;
    next.titleId = data.titleId;
  }
  if (data.titleTier !== undefined) {
    if (data.titleTier !== null && !isTitleTier(data.titleTier)) return { error: 'bad-tier' };
    next.titleTier = data.titleTier;
  }
  if (isCrownId(next.titleId)) {
    next.titleTier = null;
  } else if (data.titleTier != null) {
    // Only a step of the picked family it has reached
    const reached = next.titleId ? num(unlocked?.[next.titleId]?.tier) : 0;
    if (data.titleTier > reached) return { error: 'tier-locked' };
  }
  if (data.showRoomTitles !== undefined) {
    if (typeof data.showRoomTitles !== 'boolean') return { error: 'bad-toggle' };
    next.showRoomTitles = data.showRoomTitles;
  }
  if (data.frame !== undefined) {
    if (!FRAME_PREFS.includes(data.frame)) return { error: 'bad-frame' };
    if (ALL_FRAME_IDS.includes(data.frame) && !isFrameEarned(data.frame, unlocked, crownCtx)) {
      return { error: 'frame-locked' };
    }
    next.frame = data.frame;
  }
  if (data.nameSet !== undefined) {
    if (!TITLE_NAME_SETS.includes(data.nameSet)) return { error: 'bad-name-set' };
    next.nameSet = data.nameSet;
  }
  // Only a request that sets the pick checks it: a picked crown that has since
  // gone must not block changing the frame or the room-title toggle
  const picking = data.mode !== undefined || data.titleId !== undefined;
  if (picking && next.mode === 'pick' && (!next.titleId || !pickable(next.titleId))) {
    return { error: 'not-unlocked' };
  }
  return { prefs: next };
}

/**
 * The title shown. off → null; pick → the chosen title at the chosen step
 * (pickedTitleTier: at most the tier reached; falls back to auto if it is no
 * longer unlocked, or a crown no longer worn); auto → a worn crown
 * (CROWN_IDS order), else the highest tier, ties to the most recently
 * reached, then catalog order.
 *
 * @param {?object} unlocked Stored unlocked map.
 * @param {?object} prefs Stored prefs.
 * @param {?object} [crownCtx] crownCtxOf(doc, month): stored crowns, history and the
 *   current month key (none: no crowns).
 * @return {?{familyId: string, tier: number, month: (string|undefined)}}
 */
export function resolveTitle(unlocked, prefs, crownCtx = null) {
  const p = normalizeTitlePrefs(prefs);
  if (p.mode === 'off') return null;
  const map = unlocked || {};
  const crowns = wornCrowns(crownCtx);
  const crownTitle = (id) => ({ familyId: id, tier: CROWN_TIER, month: crownCtx.month });
  if (p.mode === 'pick' && p.titleId) {
    if (crowns.includes(p.titleId)) return crownTitle(p.titleId);
    if (!isCrownId(p.titleId) && !isRetiredFamily(p.titleId) && map[p.titleId]?.tier > 0) {
      return { familyId: p.titleId, tier: pickedTitleTier(map[p.titleId].tier, p.titleTier) };
    }
  }
  if (crowns.length) return crownTitle(crowns[0]);
  const order = (id) => {
    const i = TITLE_FAMILIES.findIndex((f) => f.id === id);
    return i === -1 ? TITLE_FAMILIES.length : i;
  };
  const best = Object.entries(map)
    .filter(([id, entry]) => entry && entry.tier > 0 && !isCrownId(id) && !isRetiredFamily(id))
    .sort(([idA, a], [idB, b]) =>
      (b.tier - a.tier) || (num(b.at) - num(a.at)) || (order(idA) - order(idB)))[0];
  return best ? { familyId: best[0], tier: best[1].tier } : null;
}

/**
 * What other players see: the title (resolveTitle) and the frame
 * (resolveFrame). The title fields are null when the title is off or none is
 * unlocked; null overall when there is neither a title nor a frame. A display
 * with a crown title or a crown frame also carries its `month`, so readers
 * can spot it going stale. A
 * title shown in another name set than classic carries `nameSet` (the
 * owner's prefs.nameSet), so a viewer needs nothing but the display; crowns
 * have one set of names and never do.
 *
 * @param {?object} unlocked Stored unlocked map.
 * @param {?object} prefs Stored prefs.
 * @param {?object} [crownCtx] See resolveTitle.
 * @return {?{familyId: ?string, tier: ?number, frame: ?string,
 *   month: (string|undefined), nameSet: (string|undefined)}}
 */
export function resolveDisplay(unlocked, prefs, crownCtx = null) {
  const title = resolveTitle(unlocked, prefs, crownCtx);
  const frame = resolveFrame(unlocked, prefs, crownCtx);
  if (!title && !frame) return null;
  const display = { familyId: title?.familyId || null, tier: title?.tier || null, frame };
  // A crown title or a crown frame only holds for this month
  if (title?.month) display.month = title.month;
  else if (getCrownFrame(frame)) display.month = crownCtx.month;
  const nameSet = displayNameSet({ ...display, nameSet: normalizeTitlePrefs(prefs).nameSet });
  if (nameSet !== NAME_SET_CLASSIC) display.nameSet = nameSet;
  return display;
}

/**
 * The display to show now. The stored one is written by Cloud Functions after
 * games and prefs changes, so anything that hangs on the crowns can be out of
 * date by the time it is read (the month changed, or it predates the
 * worn-the-month-after rule), and docs from before frames lack `frame`, docs
 * from before the ten-step ladders hold old tier numbers: those are resolved
 * again here with the same rules. Used by the client for every badge.
 *
 * @param {?object} doc userTitles doc ({ unlocked, prefs, display, crowns,
 *   crownHistory }).
 * @param {string} month Current month key (crownMonthOf(Date.now())).
 * @return {?object} Display.
 */
export function effectiveDisplay(doc, month) {
  const current = upgradeTitlesDoc(doc);
  const stored = current?.display || null;
  const crownCtx = crownCtxOf(current, month);
  // Hangs on the crowns: a crown title / frame shown, or crowns worn this
  // month (a display written last month can't know about them). Resolved
  // from the doc every time (pure and cheap) rather than trusted by its
  // month: a stored display can show a crown that isn't worn at all (written
  // for a race leader under the rules before crowns were worn the month
  // after), and a viewer must not show a crown that wearsCrown denies.
  const crownBound = isCrownId(stored?.familyId) || !!getCrownFrame(stored?.frame)
    || wornCrowns(crownCtx).length > 0;
  // A display written while its title was still in the catalog
  const retired = isRetiredFamily(stored?.familyId);
  if (stored && stored.frame !== undefined && !crownBound && !retired) return stored;
  return resolveDisplay(current?.unlocked, current?.prefs, crownCtx);
}

/**
 * The crownCtx of a userTitles doc for a month.
 *
 * @param {?object} doc userTitles doc ({ crowns, crownHistory }).
 * @param {string} month Current month key.
 * @return {{crowns: ?object, crownHistory: ?object, month: string}}
 */
export function crownCtxOf(doc, month) {
  return { crowns: doc?.crowns || null, crownHistory: doc?.crownHistory || null, month };
}

/**
 * Frames that stay once earned: tier frames up to the earned one, then the
 * themed ones, then the 十階框 (crown frames come and go with the month).
 *
 * @param {?object} unlocked Stored unlocked map.
 * @return {Array<string>} Frame ids.
 */
export function lastingFrames(unlocked) {
  return [...earnedFrames(unlocked), ...earnedThemeFrames(unlocked), ...earnedApexFrames(unlocked)];
}

/**
 * The `frames` map (frameId → when first earned) after an unlock update.
 * Kept: a time already stored. New since `before`: `now`. Earned before this
 * was recorded: a themed frame whose family still sits on its minTier takes
 * that step's `at`; anything else 0 (earned, time unknown). A frame no longer
 * earned (a rebuild lowered a tier) drops out.
 *
 * @param {?Object<string, number>} stored Stored frames map.
 * @param {?object} before Unlocked map before the update.
 * @param {?object} after Unlocked map after it.
 * @param {number} now Unix millis.
 * @return {Object<string, number>}
 */
export function trackFrames(stored, before, after, now) {
  const had = new Set(lastingFrames(before));
  const frames = {};
  for (const id of lastingFrames(after)) {
    const at = stored?.[id];
    if (Number.isFinite(at)) {
      frames[id] = at;
    } else if (!had.has(id)) {
      frames[id] = now;
    } else {
      const theme = getThemeFrame(id);
      const entry = theme ? before?.[theme.family] : null;
      frames[id] = theme && entry?.tier === theme.minTier ? num(entry.at) : 0;
    }
  }
  return frames;
}

/**
 * Same frames map? (missing = empty)
 *
 * @param {?object} a Frames map.
 * @param {?object} b Frames map.
 * @return {boolean}
 */
export function sameFrames(a, b) {
  const ka = Object.keys(a || {});
  return ka.length === Object.keys(b || {}).length && ka.every((id) => a[id] === b?.[id]);
}

/**
 * Same display? (null-safe; a stored display without `frame` predates frames,
 * one without `nameSet` is in the classic names)
 *
 * @param {?object} a Display.
 * @param {?object} b Display.
 * @return {boolean}
 */
export function sameDisplay(a, b) {
  return (a?.familyId || null) === (b?.familyId || null)
    && (a?.tier || 0) === (b?.tier || 0)
    && (a?.frame || null) === (b?.frame || null)
    && (a?.month || null) === (b?.month || null)
    && displayNameSet(a) === displayNameSet(b);
}

/**
 * Next userTitles payload from the stored doc and fresh all-time stats.
 *
 * A stored doc from before the ten-step ladders is read through
 * upgradeTitlesDoc first (always a change, so it gets written with `ladder`).
 *
 * @param {?object} previous Stored userTitles doc (or null).
 * @param {?object} allTimeStats leaderboardStats `all` doc.
 * @param {number} now Unix millis.
 * @param {object} [options] `{ rebuild }`: rebuildUnlocked instead of merging,
 *   so tiers can also go down (backfill after a threshold change).
 * @return {object} { unlocked, prefs, display (title + frame), frames (when
 *   each was earned, trackFrames), ladder, upgraded, changed }.
 */
export function buildUserTitles(previous, allTimeStats, now, { rebuild = false } = {}) {
  const legacy = !!previous && previous.ladder !== TITLE_LADDER_VERSION;
  const current = upgradeTitlesDoc(previous);
  const { unlocked, upgraded } = (rebuild ? rebuildUnlocked : mergeUnlocked)(
    current?.unlocked, evaluateTitles(allTimeStats), now,
  );
  const prefs = normalizeTitlePrefs(current?.prefs);
  // Display = title + frame (+ a worn crown, + the name set), so a new
  // frame, a crown that went stale at the month change, a doc written before
  // frames existed, or a title now in another name set is a change too
  const display = resolveDisplay(unlocked, prefs, crownCtxOf(current, crownMonthOf(now)));
  const frames = trackFrames(current?.frames, current?.unlocked, unlocked, now);
  // No doc yet and nothing unlocked: nothing worth writing
  const changed = current
    ? legacy || upgraded.length > 0 || !sameDisplay(current.display, display)
      || !sameFrames(current.frames, frames)
      || (rebuild && !sameUnlocked(current.unlocked, unlocked))
    : Object.keys(unlocked).length > 0;
  return { unlocked, prefs, display, frames, ladder: TITLE_LADDER_VERSION, upgraded, changed };
}

/**
 * Next crowns / crownHistory / display of a userTitles doc from crown
 * verdicts (handlers/monthlyCrowns.js).
 *
 * @param {?object} stored Stored userTitles doc.
 * @param {Array<[string, Array<string>]>} verdicts [monthKey, heldCrowns()]
 *   pairs; applied oldest first (applyCrownMonth).
 * @param {string} currentMonth Current month key.
 * @param {object} [options] `{ fromScratch }`: rebuild crowns and history from
 *   the verdicts alone (backfill --crown-history) instead of moving the stored
 *   ones along.
 * @return {{crowns: object, crownHistory: object, display: ?object,
 *   changed: boolean, gained: Array<string>, lost: Array<string>}}
 */
export function buildCrownUpdate(stored, verdicts, currentMonth, { fromScratch = false } = {}) {
  const ordered = [...(verdicts || [])].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  let state = { crowns: stored?.crowns || {}, crownHistory: stored?.crownHistory || {} };
  const gained = [];
  const lost = [];
  if (fromScratch) {
    state = crownStateFromScratch(Object.fromEntries(ordered), currentMonth);
  } else {
    for (const [month, held] of ordered) {
      const step = applyCrownMonth(state, month, currentMonth, held);
      state = { crowns: step.crowns, crownHistory: step.crownHistory };
      gained.push(...step.gained);
      lost.push(...step.lost);
    }
  }
  const crownCtx = crownCtxOf(state, currentMonth);
  // Tiers of an old doc read on the ten-step ladders (only `display` is
  // written here; readers resolve an old doc's display again anyway)
  const current = upgradeTitlesDoc(stored);
  const display = resolveDisplay(current?.unlocked, current?.prefs, crownCtx);
  const changed = !sameCrowns(stored?.crowns, state.crowns)
    || !sameCrownHistory(stored?.crownHistory, state.crownHistory)
    || !sameDisplay(stored?.display, display);
  return { ...state, display, changed, gained, lost };
}
