import { describe, expect, it } from 'vitest';
import {
  buildYearReview, defaultReviewYear, isReviewFinal, isReviewOpen, isTrialTournament, nightKeyOf, openReviewYear,
} from '../src/utils/yearReview.js';
import { buildYearReviewBubble, yearReviewRows, yearReviewText } from '../src/utils/yearReviewCard.js';

// Taipei wall clock → millis
const at = (y, m, d, h = 21) => Date.UTC(y, m - 1, d, h - 8);
let n = 0;
const cash = (ms, profit, others = ['a'], extra = {}) => ({
  gameId: `g${n += 1}`, type: 'live', createdAt: ms, completedAt: ms, gameName: '週五局', profit, rate: 10, baseBuyIn: 1000,
  settlement: [{ odId: 'me', name: '我', profit }, ...others.map((id) => ({ odId: id, name: `n-${id}` }))], ...extra,
});
const tour = (ms, placement, own = {}, others = ['a', 'b']) => ({
  gameId: `g${n += 1}`, type: 'tournament', createdAt: ms, completedAt: ms, gameName: '週賽', profit: own.profit ?? 0, rate: 1,
  baseBuyIn: 600, placement,
  settlement: [{ odId: 'me', name: '我', placement, buyIn: 600, prize: 0, ...own }, ...others.map((id) => ({ odId: id, name: `n-${id}` }))],
});
const build = (records, more = {}) => buildYearReview({ uid: 'me', records, year: 2026, now: at(2027, 1, 2), ...more });

describe('when a review opens', () => {
  it('is open from 15 December to the end of 15 January in Taipei', () => {
    expect(openReviewYear(at(2026, 12, 15, 0) - 1)).toBeNull();
    expect(openReviewYear(at(2026, 12, 15, 0))).toBe(2026);
    expect(openReviewYear(at(2027, 1, 1, 0))).toBe(2026);
    expect(openReviewYear(at(2027, 1, 16, 0) - 1)).toBe(2026);
    expect(openReviewYear(at(2027, 1, 16, 0))).toBeNull();
    expect(openReviewYear(at(2027, 12, 20))).toBe(2027);
    expect(isReviewOpen(2026, at(2027, 12, 20))).toBe(false);
  });
  it('has none before the first year', () => {
    expect(openReviewYear(at(2026, 1, 5))).toBeNull();
    expect(defaultReviewYear(at(2026, 1, 5))).toBe(2026);
  });
  it('falls back to the next one to open', () => {
    expect(defaultReviewYear(at(2027, 1, 10))).toBe(2026);
    expect(defaultReviewYear(at(2027, 3, 1))).toBe(2027);
  });
  it('is final once the calendar year is over', () => {
    expect(isReviewFinal(2026, at(2027, 1, 1, 0) - 1)).toBe(false);
    expect(isReviewFinal(2026, at(2027, 1, 1, 0))).toBe(true);
  });
});

describe('buildYearReview', () => {
  it('is null without games that year', () => {
    expect(build([])).toBeNull();
    expect(build([cash(at(2025, 12, 31, 23), 100)])).toBeNull();
  });

  it('counts only the year, on the Taipei calendar', () => {
    const r = build([
      cash(at(2025, 12, 31, 23), 100), cash(at(2026, 1, 1, 0), 100),
      tour(at(2026, 12, 31, 23), 3), cash(at(2027, 1, 1, 1), 100),
    ]);
    expect(r).toMatchObject({ games: 2, cashGames: 1, tournamentGames: 1 });
  });

  it('adds a night up across midnight and picks the best one', () => {
    expect(nightKeyOf(at(2026, 3, 7, 2))).toBe('2026-03-06');
    const r = build([
      cash(at(2026, 3, 6, 22), 3000), cash(at(2026, 3, 7, 2), 2000),
      cash(at(2026, 3, 8), 4000), cash(at(2026, 3, 9), -9500),
    ]);
    expect(r.bestNight).toMatchObject({ date: '2026-03-06', cash: 500, games: 2 });
    expect(r.nights).toBe(3);
  });

  it('gives no amount for a year or nights that did not end above zero', () => {
    const r = build([cash(at(2026, 3, 6), -3000), cash(at(2026, 4, 6), 0)]);
    expect(r.net).toBeNull();
    expect(r.bestNight).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/-\d*[1-9]00/);
    expect(build([cash(at(2026, 3, 6), 3000)]).net).toBe(300);
  });

  it('keeps the decimals games settled with, and whole units without', () => {
    const cents = cash(at(2026, 3, 6), 15, ['a'], { profitCash: 1.5, cashDecimals: 1 });
    expect(build([cents])).toMatchObject({ net: 1.5, bestNight: { cash: 1.5 } });
    expect(build([cash(at(2026, 3, 6), 15)]).net).toBe(2);
  });

  it('sums up tournaments, also with unknown lower places', () => {
    const r = build([
      tour(at(2026, 5, 1), 1, { prize: 3000, bounty: 200, knockouts: 2, profit: 2600 }),
      tour(at(2026, 5, 8), 2, { prize: 1500, profit: 900 }),
      tour(at(2026, 5, 15), null, { profit: -600 }),
    ]);
    expect(r).toMatchObject({ champion: 1, runnerUp: 1, itm: 2, knockouts: 2, tournamentGames: 3 });
  });

  it('leaves out trial tournaments but not small real ones or cash games', () => {
    const solo = tour(at(2026, 4, 21), 1, { prize: 100 }, [null, null]);
    expect(isTrialTournament('me', solo)).toBe(true);
    expect(isTrialTournament('me', tour(at(2026, 4, 21), 1, {}, ['a', null]))).toBe(false);
    expect(isTrialTournament('me', tour(at(2026, 4, 21), 1, {}, [null, null, null, null]))).toBe(false);
    expect(isTrialTournament('me', cash(at(2026, 4, 21), 1, [null]))).toBe(false);
    expect(build([solo])).toBeNull();
  });

  it('ranks the three most frequent accounts over the whole year', () => {
    const r = build([
      cash(at(2026, 1, 5), 0, ['a', 'b', null]), cash(at(2026, 1, 6), 0, ['a', 'b', 'c']),
      cash(at(2026, 11, 6), 0, ['a', 'd', 'd']), cash(at(2026, 12, 6), 0, ['d']),
    ]);
    expect(r.pals.map((p) => [p.uid, p.games])).toEqual([['a', 3], ['d', 2], ['b', 2]]);
    expect(r.pals[0].name).toBe('n-a');
  });

  it('takes the titles and crowns of the year', () => {
    const titles = {
      unlocked: {
        champion: { tier: 3, at: at(2026, 6, 1) }, netWin: { tier: 5, at: at(2026, 7, 1) },
        firstOut: { tier: 6, at: at(2026, 7, 1) }, host: { tier: 2, at: at(2027, 1, 1, 9) },
        regular: { tier: 4, at: 0 }, nope: { tier: 1, at: at(2026, 7, 1) },
      },
      crownHistory: { crownHunter: ['2025-12', '2026-10', '2026-11'] },
      crowns: { crownHunter: '2026-12', crownRegular: '2027-01' },
    };
    const games = [cash(at(2026, 3, 6), 0)];
    const r = build(games, { titles });
    expect(r.titles.count).toBe(3);
    expect(r.titles.featured.map((x) => x.familyId)).toEqual(['netWin', 'champion']);
    expect(r.crowns).toEqual([{ id: 'crownHunter', months: [10, 11, 12] }]);
    // December's is only won once December is over
    expect(build(games, { titles, now: at(2026, 12, 28) }).crowns[0].months).toEqual([10, 11]);
  });
});

describe('the shared card', () => {
  const review = build([
    cash(at(2026, 3, 6), 98760), cash(at(2026, 3, 7), -54320), tour(at(2026, 5, 1), 1, { prize: 77777, profit: 77177 }),
  ]);

  it('never carries an amount or the word 輸', () => {
    const shared = yearReviewText(review, { name: '小明' }) + JSON.stringify(buildYearReviewBubble(review, { name: '小明' }));
    expect(shared).not.toMatch(/輸|\$|9876|5432|77777|77177|12162/);
    expect(shared).toContain('小明的 2026');
  });

  it('skips what did not happen', () => {
    const labels = yearReviewRows(review).map(([, label]) => label);
    expect(labels).toContain('錦標賽冠軍');
    expect(labels).not.toContain('坐上王座');
    expect(labels).not.toContain('淘汰對手');
  });

  it('links to the page when there is a link', () => {
    expect(yearReviewText(review, { url: 'https://x/y' })).toContain('https://x/y');
    expect(buildYearReviewBubble(review, { uri: 'https://x/y' }).footer.contents[0].action.uri).toBe('https://x/y');
    expect(buildYearReviewBubble(review).footer).toBeUndefined();
  });
});
