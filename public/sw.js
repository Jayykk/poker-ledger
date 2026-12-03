// NOTE: at build time, vite.config.js's sw-cache-version plugin rewrites this
// with the entry-bundle hash so each deploy ships a fresh sw.js (triggers the
// update prompt + purges old caches). This literal is only the dev fallback.
const CACHE_NAME = 'poker-sync-v3';
// The page a tapped push asks for, left for the app (src/utils/pushNav.js)
const PUSH_NAV_CACHE = 'poker-push-nav';
const PUSH_NAV_KEY = '__push_pending';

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
  event.waitUntil((async () => {
    // Left for the app too, which takes it on start and whenever it comes back
    // to the front: iOS can bring back a window that never got the message
    // below, or open the home-screen app at its start page, not at `target`
    try {
      const cache = await caches.open(PUSH_NAV_CACHE);
      await cache.put(`${self.registration.scope}${PUSH_NAV_KEY}`,
        new Response(JSON.stringify({ path, at: Date.now() }), { headers: { 'Content-Type': 'application/json' } }));
    } catch (error) {
      console.warn('[SW] push page not kept:', error);
    }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((c) => c.url.startsWith(self.registration.scope));
    if (open) {
      // The app moves itself (main.js, PUSH_NAVIGATE): no reload of a table
      // that is already open
      open.postMessage({ type: 'PUSH_NAVIGATE', path });
      return open.focus().catch(() => {});
    }
    return self.clients.openWindow(target);
  })());
});
