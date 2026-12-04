/**
 * 推播 tap → page: what public/sw.js leaves in Cache Storage is taken once,
 * and only while fresh.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  PUSH_NAV_CACHE, PUSH_NAV_KEY, PUSH_NAV_MAX_AGE_MS, PUSH_NAV_RETRY_MS, takePendingPushPath, lookForPushPath,
  claimPushTap, clearPendingPushTap,
} from '../src/utils/pushNav.js';

// Cache Storage as the page sees it: keys resolved against the page's origin
function fakeCaches() {
  const stores = new Map();
  const norm = (k) => new URL(k, 'https://host.example/').href;
  return {
    stores,
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name);
      return {
        async put(k, res) { m.set(norm(k), res); },
        async match(k) { return m.get(norm(k))?.clone(); },
        async delete(k) { return m.delete(norm(k)); },
      };
    },
  };
}

const KEY = `https://host.example/${PUSH_NAV_KEY}`;
const leave = async (cs, body) => (await cs.open(PUSH_NAV_CACHE)).put(KEY, new Response(JSON.stringify(body)));

describe('takePendingPushPath', () => {
  it('takes the page a tap left, once', async () => {
    const cs = fakeCaches();
    await leave(cs, { path: '/mystery-draw/g1', at: 1000 });
    expect(await takePendingPushPath({ now: 2000, cacheStorage: cs })).toBe('/mystery-draw/g1');
    expect(await takePendingPushPath({ now: 2000, cacheStorage: cs })).toBe(null);
  });

  it('a message clears only its own tap copy, never a newer tap copy', async () => {
    const cs = fakeCaches();
    await leave(cs, { path: '/session/s2', at: 2000 });
    // the older tap's message arrives late: tap 2 stays, and this one is stale
    expect(await clearPendingPushTap(1000, { cacheStorage: cs })).toBe(true);
    expect(await takePendingPushPath({ now: 3000, cacheStorage: cs })).toBe('/session/s2');
    // its own message clears it
    await leave(cs, { path: '/session/s2', at: 2000 });
    expect(await clearPendingPushTap(2000, { cacheStorage: cs })).toBe(false);
    expect(await takePendingPushPath({ now: 3000, cacheStorage: cs })).toBe(null);
    // nothing left, or no Cache Storage: not stale
    expect(await clearPendingPushTap(2000, { cacheStorage: cs })).toBe(false);
    expect(await clearPendingPushTap(2000, { cacheStorage: undefined })).toBe(false);
  });

  it('a stale tap, a bad path or no Cache Storage moves nothing', async () => {
    const cs = fakeCaches();
    await leave(cs, { path: '/session/s1', at: 0 });
    expect(await takePendingPushPath({ now: PUSH_NAV_MAX_AGE_MS + 1, cacheStorage: cs })).toBe(null);
    await leave(cs, { path: 'https://evil.example/', at: 0 });
    expect(await takePendingPushPath({ now: 0, cacheStorage: cs })).toBe(null);
    expect(await takePendingPushPath({ now: 0, cacheStorage: undefined })).toBe(null);
  });

  it('sw.js writes the same cache and key the app reads, and keeps them through an update', () => {
    const sw = readFileSync(resolve(__dirname, '../public/sw.js'), 'utf8');
    expect(sw).toContain(`const PUSH_NAV_CACHE = '${PUSH_NAV_CACHE}'`);
    expect(sw).toContain(`const PUSH_NAV_KEY = '${PUSH_NAV_KEY}'`);
    expect(sw).toMatch(/cacheName !== CACHE_NAME && cacheName !== PUSH_NAV_CACHE/);
  });
});

describe('lookForPushPath (the app coming back to the front)', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const noWait = async () => {};

  it('keeps looking until sw.js has saved the tap, then moves once', async () => {
    const answers = [null, null, '/mystery-draw/g1', '/should-not-be-asked'];
    const take = vi.fn(async () => answers.shift());
    const go = vi.fn();
    lookForPushPath(go, { delays: [0, 1, 2, 3], take, wait: noWait });
    await flush();
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith('/mystery-draw/g1');
    expect(take).toHaveBeenCalledTimes(3);
  });

  it('gives up quietly when no tap was saved', async () => {
    const take = vi.fn(async () => null);
    const go = vi.fn();
    lookForPushPath(go, { delays: [0, 1, 2], take, wait: noWait });
    await flush();
    expect(take).toHaveBeenCalledTimes(3);
    expect(go).not.toHaveBeenCalled();
  });

  it('a newer look (visibilitychange + focus together) replaces the older one', async () => {
    const goOld = vi.fn();
    const goNew = vi.fn();
    const take = async () => '/session/s1';
    lookForPushPath(goOld, { delays: [5], take, wait: (ms) => new Promise((r) => setTimeout(r, ms)) });
    lookForPushPath(goNew, { delays: [0], take, wait: noWait });
    await new Promise((r) => setTimeout(r, 20));
    expect(goNew).toHaveBeenCalledWith('/session/s1');
    expect(goOld).not.toHaveBeenCalled();
  });

  it('a page taken by a look that was replaced mid-read still moves the app', async () => {
    // The old look's read is in flight (it will take, i.e. clear, the page)
    // when a newer one starts and finds nothing left
    let finishRead;
    const slowTake = () => new Promise((r) => { finishRead = r; });
    const go = vi.fn();
    lookForPushPath(go, { delays: [0], take: slowTake, wait: noWait });
    await flush();
    const goNew = vi.fn();
    lookForPushPath(goNew, { delays: [0, 1], take: async () => null, wait: noWait });
    finishRead('/mystery-draw/g1');
    await flush();
    expect(go).toHaveBeenCalledWith('/mystery-draw/g1');
    expect(goNew).not.toHaveBeenCalled();
  });

  it('an older tap a slow look turns up does not take the app back from a newer one', async () => {
    // Tap 1's read is in flight when tap 2 arrives by message and moves the app
    let finishRead;
    const slowTake = () => new Promise((r) => { finishRead = r; });
    const go = vi.fn();
    lookForPushPath(go, { delays: [0], take: slowTake, wait: noWait });
    await flush();
    expect(claimPushTap(5_000_002)).toBe(true); // main.js: the message for tap 2
    finishRead({ path: '/mystery-draw/g1', at: 5_000_001 });
    await flush();
    expect(go).not.toHaveBeenCalled();
    // …while the same tap again, or a newer one, still moves it
    const go2 = vi.fn();
    lookForPushPath(go2, { delays: [0], take: async () => ({ path: '/session/s1', at: 5_000_003 }), wait: noWait });
    await flush();
    expect(go2).toHaveBeenCalledWith('/session/s1');
    expect(claimPushTap(5_000_001)).toBe(false);
  });

  it('one tap found both by the message and by a look moves the app once', async () => {
    // main.js: the message for this tap moved the app…
    expect(claimPushTap(6_000_001)).toBe(true);
    // …and a look that read the same copy before it was cleared turns it up too
    const go = vi.fn();
    const skipped = vi.fn();
    lookForPushPath(go, {
      delays: [0], take: async () => ({ path: '/mystery-draw/g1', at: 6_000_001 }), skipped, wait: noWait,
    });
    await flush();
    expect(go).not.toHaveBeenCalled();
    expect(skipped).toHaveBeenCalledWith('/mystery-draw/g1');
    // the reverse order: a look moved it, the message is skipped
    expect(claimPushTap(6_000_001)).toBe(false);
  });

  it('the app stops looking before sw.js gives up waiting and loads the page itself', () => {
    const sw = readFileSync(resolve(__dirname, '../public/sw.js'), 'utf8');
    const swWait = Number(sw.match(/const PUSH_TAKE_WAIT_MS = (\d+)/)[1]);
    expect(Math.max(...PUSH_NAV_RETRY_MS)).toBeLessThan(swWait);
  });
});
