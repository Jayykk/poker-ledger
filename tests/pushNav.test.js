/**
 * 推播 tap → page: what public/sw.js leaves in Cache Storage is taken once,
 * and only while fresh.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  PUSH_NAV_CACHE, PUSH_NAV_KEY, PUSH_NAV_MAX_AGE_MS, takePendingPushPath,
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
