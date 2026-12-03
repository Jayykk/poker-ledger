// 推播 tap → the push's page, even when the tap's own hand-off doesn't land.
//
// public/sw.js (notificationclick) leaves the page a tapped push asks for in
// Cache Storage before it focuses or opens the app; main.js takes it when the
// app starts and whenever it comes back to the front. Without it a tap could
// land on the lobby: iOS can bring back a home-screen app that never got the
// sw's message, or open it at its start page instead of the push's URL.
//
// Keep PUSH_NAV_CACHE / the key's name in step with public/sw.js.

export const PUSH_NAV_CACHE = 'poker-push-nav';
export const PUSH_NAV_KEY = '__push_pending';
// A tap older than this is stale (the app was opened some other way later)
export const PUSH_NAV_MAX_AGE_MS = 2 * 60 * 1000;

const keyUrl = () => `${import.meta.env.BASE_URL || '/'}${PUSH_NAV_KEY}`;

/**
 * The page a push tap asked for, once: read and cleared. Null when there is
 * none, it is stale, or Cache Storage is out of reach.
 *
 * @param {{now?: number, cacheStorage?: CacheStorage}} [o] For tests.
 * @return {Promise<?string>} A hash route ('/session/abc').
 */
export async function takePendingPushPath({ now = Date.now(), cacheStorage = globalThis.caches } = {}) {
  if (!cacheStorage) return null;
  try {
    const cache = await cacheStorage.open(PUSH_NAV_CACHE);
    const res = await cache.match(keyUrl());
    if (!res) return null;
    await cache.delete(keyUrl());
    const { path, at } = await res.json();
    const age = now - Number(at);
    if (typeof path !== 'string' || !path.startsWith('/') || !(age >= 0 && age <= PUSH_NAV_MAX_AGE_MS)) return null;
    return path;
  } catch {
    return null;
  }
}

// When the app comes back to the front: sw.js may still be saving the tap
// (the app is brought forward while its notificationclick runs), so look a
// few times, within the time sw.js waits before loading the page itself.
export const PUSH_NAV_RETRY_MS = [0, 300, 800, 1500, 2500, 3500];

/**
 * Takes a tapped push's page now and a few more times shortly after, and
 * hands it to `go` once. A newer call cancels the one still looking — but a
 * page already taken (and so cleared) is always handed over, even by a call
 * replaced meanwhile: nothing else could still find it.
 *
 * @param {(path: string) => void} go
 * @param {{delays?: number[], take?: () => Promise<?string>, wait?: (ms: number) => Promise<void>}} [o] For tests.
 * @return {() => void} Stops looking.
 */
let current = 0;
export function lookForPushPath(go, {
  delays = PUSH_NAV_RETRY_MS,
  take = () => takePendingPushPath(),
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  const run = ++current;
  (async () => {
    let waited = 0;
    for (const at of delays) {
      if (at > waited) await wait(at - waited);
      waited = at;
      if (run !== current) return;
      const path = await take();
      if (path) {
        if (run === current) current += 1; // the page is found: stop looking
        go(path);
        return;
      }
    }
  })();
  return () => { if (run === current) current += 1; };
}
