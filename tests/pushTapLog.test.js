/**
 * 推播點擊紀錄: the page's notes, and one upload per settled tap that joins
 * what public/sw.js kept with what the page saw.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { PUSH_NAV_CACHE } from '../src/utils/pushNav.js';
import {
  PUSH_LOG_KEY, PUSH_LOG_SETTLE_MS, notePushEvent, notesAround, flushPushTapLogs,
} from '../src/utils/pushTapLog.js';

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
        async match(k) { return m.get(norm(k.url || k))?.clone(); },
        async delete(k) { return m.delete(norm(k.url || k)); },
        async keys() { return [...m.keys()].map((url) => ({ url })); },
      };
    },
  };
}

// What public/sw.js keeps: one entry per tap, <base>__push_log/<tap time>
const KEY = (at) => `https://host.example/${PUSH_LOG_KEY}/${at}`;
const swKept = async (cs, taps) => {
  const cache = await cs.open(PUSH_NAV_CACHE);
  for (const tap of taps) await cache.put(KEY(tap.at), new Response(JSON.stringify(tap)));
};
const swLeft = async (cs) => {
  const left = [...(cs.stores.get(PUSH_NAV_CACHE)?.values() || [])];
  return left.length ? Promise.all(left.map((res) => res.clone().json())) : null;
};
const env = { ua: 'test-ua', standalone: true };

beforeEach(() => sessionStorage.clear());

describe('page notes', () => {
  it('kept with their time, and picked around a tap', () => {
    notePushEvent('hide', undefined, 1000);
    notePushEvent('return', { via: 'visibilitychange' }, 10_000);
    notePushEvent('look', { found: '/mystery-draw/g1' }, 10_300);
    notePushEvent('go', { path: '/mystery-draw/g1', via: 'look' }, 10_310);
    expect(notesAround(9_800)).toEqual([
      { t: 200, e: 'return', d: { via: 'visibilitychange' } },
      { t: 500, e: 'look', d: { found: '/mystery-draw/g1' } },
      { t: 510, e: 'go', d: { path: '/mystery-draw/g1', via: 'look' } },
    ]);
  });
});

describe('flushPushTapLogs', () => {
  it('uploads a settled tap with both sides, and drops it from the cache', async () => {
    const cs = fakeCaches();
    const tapAt = 100_000;
    await swKept(cs, [
      { at: tapAt, path: '/mystery-draw/g1', events: [{ t: 0, e: 'click' }, { t: 4100, e: 'not-taken' }] },
      { at: tapAt + 5000, path: '/session/s1', events: [{ t: 0, e: 'click' }] },
    ]);
    const notes = [{ at: tapAt + 50, e: 'return', d: { via: 'focus' } }];
    const save = vi.fn(async () => {});
    const n = await flushPushTapLogs({ uid: 'me', save, now: tapAt + PUSH_LOG_SETTLE_MS, cacheStorage: cs, notes, env });
    expect(n).toBe(1);
    expect(save).toHaveBeenCalledWith({
      uid: 'me',
      tapAt,
      path: '/mystery-draw/g1',
      ua: 'test-ua',
      standalone: true,
      sw: [{ t: 0, e: 'click' }, { t: 4100, e: 'not-taken' }],
      page: [{ t: 50, e: 'return', d: { via: 'focus' } }],
    });
    // the tap still settling stays for the next flush
    expect((await swLeft(cs)).map((x) => x.path)).toEqual(['/session/s1']);
  });

  it('a tap sw.js writes while the page uploads is kept for the next flush', async () => {
    const cs = fakeCaches();
    await swKept(cs, [{ at: 1, path: '/a', events: [{ t: 0, e: 'click' }] }]);
    const newer = { at: 2e9, path: '/b', events: [{ t: 0, e: 'click' }] };
    const save = vi.fn(async () => swKept(cs, [newer]));
    expect(await flushPushTapLogs({ uid: 'me', save, now: 1e9, cacheStorage: cs, notes: [], env })).toBe(1);
    expect(await swLeft(cs)).toEqual([newer]);
  });

  it('signed out: nothing goes up and the taps stay', async () => {
    const cs = fakeCaches();
    await swKept(cs, [{ at: 1, path: '/x', events: [] }]);
    const save = vi.fn();
    expect(await flushPushTapLogs({ uid: null, save, now: 1e9, cacheStorage: cs, env })).toBe(0);
    expect(save).not.toHaveBeenCalled();
    expect(await swLeft(cs)).toHaveLength(1);
  });

  it('a failed upload loses only that tap', async () => {
    const cs = fakeCaches();
    await swKept(cs, [{ at: 1, path: '/a', events: [] }, { at: 2, path: '/b', events: [] }]);
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce();
    expect(await flushPushTapLogs({ uid: 'me', save, now: 1e9, cacheStorage: cs, notes: [], env })).toBe(1);
    expect(await swLeft(cs)).toBe(null);
  });

  it('what is uploaded fits the rules (fields, sizes)', () => {
    const rules = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
    const block = rules.slice(rules.indexOf('match /pushTapLogs/'));
    expect(block).toContain("['uid', 'at', 'expireAt', 'tapAt', 'path', 'ua', 'standalone', 'sw', 'page']");
    expect(block).toContain('request.resource.data.sw.size() <= 40');
    expect(block).toContain('request.resource.data.page.size() <= 60');
    const sw = readFileSync(resolve(__dirname, '../public/sw.js'), 'utf8');
    expect(sw).toContain(`const PUSH_LOG_KEY = '${PUSH_LOG_KEY}'`);
    expect(sw).toContain('const PUSH_LOG_MAX_EVENTS = 40');
    const indexes = JSON.parse(readFileSync(resolve(__dirname, '../firestore.indexes.json'), 'utf8'));
    expect(indexes.fieldOverrides).toContainEqual(
      { collectionGroup: 'pushTapLogs', fieldPath: 'expireAt', ttl: true, indexes: [] });
  });
});
