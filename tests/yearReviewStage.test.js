import { describe, expect, it } from 'vitest';
import {
  SCENES, at, chipDrops, chipPiles, crownStart,
} from '../src/utils/yearReviewScenes.js';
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
    expect(chipPiles(40, 20)).toEqual({ cash: 12, tournament: 6 });
    expect(chipPiles(3, 1)).toEqual({ cash: 3, tournament: 1 });
    expect(chipPiles(200, 1)).toEqual({ cash: 12, tournament: 1 });
    expect(chipPiles(0, 5)).toEqual({ cash: 0, tournament: 5 });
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
