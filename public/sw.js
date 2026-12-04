// NOTE: at build time, vite.config.js's sw-cache-version plugin rewrites this
// with the entry-bundle hash so each deploy ships a fresh sw.js (triggers the
// update prompt + purges old caches). This literal is only the dev fallback.
const CACHE_NAME = 'poker-sync-v3';
// The page a tapped push asks for, left for the app (src/utils/pushNav.js)
const PUSH_NAV_CACHE = 'poker-push-nav';
const PUSH_NAV_KEY = '__push_pending';
// How long an open app gets to take a tapped push's page before sw.js loads it
const PUSH_TAKE_WAIT_MS = 4000;
// Each tap's timeline, for the app to upload (src/utils/pushTapLog.js): which
// windows there were, what was sent, whether the app took the page in time.
// One entry per tap (…__push_log/<tap time>): the app clearing a settled tap
// never touches one the sw is still writing
const PUSH_LOG_KEY = '__push_log';
const PUSH_LOG_KEEP = 5;
const PUSH_LOG_MAX_EVENTS = 40;
let logChain = Promise.resolve();
// The last tap's time. Each tap's time is its id (the page's copy, its log,
// which tap the app already moved for), so two taps never share one, even
// with a coarse clock
let lastTapAt = 0;

// One step of a tap: {t: ms since the tap, e: what, d?: details}. Never in the
// way: a failure only loses the line.
function logTap(at, path, e, d) {
  logChain = logChain.then(async () => {
    try {
      const cache = await caches.open(PUSH_NAV_CACHE);
      const prefix = `${self.registration.scope}${PUSH_LOG_KEY}/`;
      const res = await cache.match(prefix + at);
      const tap = res ? await res.json() : { at, path, events: [] };
      if (!res) {
        // A new tap: keep only the newest few the app has not uploaded yet
        const older = (await cache.keys()).map((r) => r.url).filter((u) => u.startsWith(prefix))
          .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)));
        await Promise.all(older.slice(0, Math.max(0, older.length - (PUSH_LOG_KEEP - 1)))
          .map((u) => cache.delete(u)));
      }
      if (tap.events.length < PUSH_LOG_MAX_EVENTS) {
        tap.events.push({ t: Date.now() - at, e, ...(d ? { d } : {}) });
      }
      await cache.put(prefix + at, new Response(JSON.stringify(tap),
        { headers: { 'Content-Type': 'application/json' } }));
    } catch {
      // the line is lost; the tap goes on
    }
  });
  return logChain;
}

// Whether the app took this tap's page (or a newer tap replaced it) in time.
// A read that fails confirms nothing: keep looking, and load the page in the
// end if it never confirms.
async function takenWithin(key, at, ms) {
  const until = Date.now() + ms;
  for (;;) {
    try {
      const res = await (await caches.open(PUSH_NAV_CACHE)).match(key);
      if (!res || (await res.json()).at !== at) return true;
    } catch {
      // unconfirmed
    }
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
}

// Install event — do NOT skipWaiting here. Auto-activating meant every deploy
// immediately took over open pages and main.js's controllerchange handler
// force-reloaded them (visible screen flash mid-session). The new worker now
// waits until the user accepts the in-app update prompt, which posts
// SKIP_WAITING (see the message listener below).

// Fetch event - Network-first strategy
// Always try network first, only fall back to cache when offline
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip cross-origin requests (CDN fonts, analytics, etc.)
  if (!request.url.startsWith(self.location.origin)) return;

  // For navigation requests (HTML) - always network-first, no cache
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(request))
    );
    return;
  }

  // For assets with hash in filename (e.g. app-abc123.js) - cache-first is safe
  const url = new URL(request.url);
  const hasHash = /\.[a-f0-9]{8,}\.(js|css|woff2?|png|jpg|svg)$/i.test(url.pathname);

  if (hasHash) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Everything else - network-first with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

// Activate event - clean up ALL old caches and take control immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME && cacheName !== PUSH_NAV_CACHE) {
            console.log('[SW] Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Listen for skip-waiting message from the app
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ── 推播 (Web Push through FCM) ───────────────────────────────────────
// The Cloud Functions send data-only messages (functions/src/handlers/push.js):
// { data: { title, body, url, tag } }. `url` is a hash route ('/session/abc');
// a tap focuses an open app window on it, or opens one.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { data: { body: event.data ? event.data.text() : '' } };
  }
  const data = payload.data || {};
  const shown = payload.notification || {};
  const title = data.title || shown.title || 'Poker Sync Pro';
  const options = {
    body: data.body || shown.body || '',
    icon: `${self.registration.scope}icon-192.png`,
    badge: `${self.registration.scope}badge-96.png`,
    data: { url: data.url || '/' },
  };
  if (data.tag) {
    options.tag = data.tag;
    options.renotify = true;
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = String(event.notification.data?.url || '/');
  const path = raw.startsWith('/') ? raw : `/${raw}`;
  // ?__path= (main.js turns it into the hash route before the router starts),
  // not #/…: an opened window's hash is the part most easily lost
  const target = `${self.registration.scope}?__path=${encodeURIComponent(path.slice(1))}`;
  const key = `${self.registration.scope}${PUSH_NAV_KEY}`;
  const at = Math.max(Date.now(), lastTapAt + 1);
  lastTapAt = at;
  const log = (e, d) => logTap(at, path, e, d);
  event.waitUntil((async () => {
    // Left for the app too, which takes it on start and whenever it comes back
    // to the front: iOS can bring back a window that never got the message
    // below, or open the home-screen app at its start page, not at `target`
    let kept = false;
    try {
      const cache = await caches.open(PUSH_NAV_CACHE);
      await cache.put(key,
        new Response(JSON.stringify({ path, at }), { headers: { 'Content-Type': 'application/json' } }));
      kept = true;
    } catch (error) {
      console.warn('[SW] push page not kept:', error);
    }
    const windows = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .filter((c) => c.url.startsWith(self.registration.scope));
    const open = windows.find((c) => c.focused)
      || windows.find((c) => c.visibilityState === 'visible') || windows[0];
    log('click', {
      kept,
      windows: windows.map((c) => ({ focused: !!c.focused, visibility: c.visibilityState || '' })),
    });
    if (!open) {
      log('openWindow');
      await self.clients.openWindow(target).catch((err) => log('openWindow-failed', { error: String(err) }));
      return logChain;
    }
    // The app moves itself (main.js, PUSH_NAVIGATE): no reload of a table
    // that is already open
    open.postMessage({ type: 'PUSH_NAVIGATE', path, at });
    log('message');
    await open.focus().then(() => log('focus'), (err) => log('focus-failed', { error: String(err) }));
    // Taken (main.js clears it on either hand-off) = the app moved. Still there
    // after a while = neither landed (iOS often drops the message to an app it
    // brings back): load the push's page in that window, the way a cold start
    // does, or failing that open one. Not saved at all: nothing can confirm
    // the app moved (and it has nothing to look for), so load it right away.
    if (!kept) {
      log('unsaved');
    } else if (await takenWithin(key, at, PUSH_TAKE_WAIT_MS)) {
      log('taken');
      return logChain;
    } else {
      log('not-taken');
    }
    try {
      await open.navigate(target);
      log('navigate');
    } catch (err) {
      log('navigate-failed', { error: String(err) });
      await self.clients.openWindow(target).then(() => log('openWindow'),
        (e2) => log('openWindow-failed', { error: String(e2) }));
    }
    return logChain;
  })());
});
