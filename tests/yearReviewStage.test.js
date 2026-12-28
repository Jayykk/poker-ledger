import { describe, expect, it } from 'vitest';
import {
  SCENES, at, chipDrops, chipPiles, crownStart, gameKinds,
} from '../src/utils/yearReviewScenes.js';
import { buildYearReview } from '../src/utils/yearReview.js';
import { gestureOf } from '../src/utils/yearReviewStage.js';

const review = (over = {}) => ({
  titles: { count: 0, featured: [] }, crownCount: 0, crowns: [], pals: [], ...over,
});

describe('gestureOf', () => {
  const tap = { dx: 0, dy: 0, ms: 80, x: 0.8 };
  it('turns forward on the right, back on the left', () => {
    expect(gestureOf(tap)).toBe('next');
    expect(gestureOf({ ...tap, x: 0.1 })).toBe('prev');
  });
  it('is only a pause after a long press', () => {
    expect(gestureOf({ ...tap, ms: 900 })).toBeNull();
  });
  it('follows a sideways swipe, however slow, and ignores one up or down', () => {
    expect(gestureOf({ dx: -90, dy: 10, ms: 700, x: 0.3 })).toBe('next');
    expect(gestureOf({ dx: 90, dy: 10, ms: 120, x: 0.9 })).toBe('prev');
    expect(gestureOf({ dx: 5, dy: 120, ms: 120, x: 0.9 })).toBeNull();
  });
});

describe('chips', () => {
  it('keeps the piles in proportion, at most 12 high', () => {
    const piles = (cashGames, tournamentGames, games = cashGames + tournamentGames) => (
      chipPiles(gameKinds({ games, cashGames, tournamentGames })));
    expect(piles(40, 20)).toEqual({ cash: 12, tournament: 6 });
    expect(piles(3, 1)).toEqual({ cash: 3, tournament: 1 });
    expect(piles(200, 1)).toEqual({ cash: 12, tournament: 1 });
    expect(piles(0, 5)).toEqual({ tournament: 5 });
    expect(piles(6, 3, 12)).toEqual({ cash: 6, tournament: 3, online: 3 });
  });
  it('has chips to drop in a year of old online rooms only', () => {
    const ms = Date.UTC(2026, 4, 3);
    const r = buildYearReview({
      uid: 'me', year: 2026, records: [{ type: 'online', createdAt: ms, completedAt: ms, profit: 5, settlement: [] }],
    });
    expect(gameKinds(r)).toEqual([{ key: 'online', games: 1 }]);
    expect(SCENES.games.prepare(r).drops).toHaveLength(1);
  });
  it('drops every chip once, each pile from the bottom up, before the page is read', () => {
    const drops = chipDrops({ cash: 12, tournament: 6 });
    expect(drops).toHaveLength(18);
    for (const pile of ['cash', 'tournament']) {
      const own = drops.filter((d) => d.pile === pile).map((d) => d.k);
      expect(own).toEqual([...own.keys()]);
    }
    const starts = drops.map((d) => d.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(starts.at(-1)).toBeLessThan(SCENES.games.anim() - 500);
  });
});

describe('how long a page stays', () => {
  it('waits for every title before the crown falls', () => {
    const titles = (n) => ({ count: n, featured: Array(n).fill({}) });
    expect(crownStart(review({ titles: titles(6) }))).toBeGreaterThan(crownStart(review({ titles: titles(1) })));
    expect(crownStart(review())).toBe(500);
    const r = review({ titles: titles(6), crownCount: 3 });
    expect(SCENES.honors.anim({ r })).toBeGreaterThan(crownStart(r) + 1000);
  });
  it('is shorter with fewer pals', () => {
    const anim = (n) => SCENES.pals.anim({ r: review({ pals: Array(n).fill({}) }) });
    expect(anim(1)).toBeLessThan(anim(2));
    expect(anim(2)).toBeLessThan(anim(3));
  });
  it('ends only on the last page', () => {
    const endless = Object.keys(SCENES).filter((key) => SCENES[key].hold === Infinity);
    expect(endless).toEqual(['summary']);
  });
});

it('at() runs from 0 to 1 and stays there', () => {
  expect(at(0, 100, 200)).toBe(0);
  expect(at(300, 100, 200)).toBe(1);
  expect(at(1e6, 100, 200)).toBe(1);
});
