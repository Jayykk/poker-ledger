import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { runInNewContext } from 'vm';

// 推播通知 on the device: the toggle (usePushNotification over utils/webPush)
// and the service worker that shows a push and opens its page.

const webPush = vi.hoisted(() => ({
  on: false,
  enable: vi.fn(),
  disable: vi.fn(async () => {}),
}));
vi.mock('../src/utils/webPush.js', () => ({
  isPushOn: () => webPush.on,
  enablePush: webPush.enable,
  disablePush: webPush.disable,
}));

const { usePushNotification } = await import('../src/composables/usePushNotification.js');

beforeEach(() => {
  webPush.on = false;
  webPush.enable.mockReset();
  webPush.disable.mockClear();
});

describe('推播通知 toggle', () => {
  it('shows this device\'s state for the signed-in account', () => {
    const { notificationsEnabled, syncNotifications } = usePushNotification();
    webPush.on = true;
    syncNotifications('me');
    expect(notificationsEnabled.value).toBe(true);
    webPush.on = false;
    syncNotifications('someone-else');
    expect(notificationsEnabled.value).toBe(false);
  });

  it('on: registers the device; a refusal says why and stays off', async () => {
    const { notificationsEnabled, toggleNotifications } = usePushNotification();
    webPush.enable.mockResolvedValueOnce({ ok: false, reason: 'needs-home-screen' });
    expect(await toggleNotifications('me')).toEqual({ success: false, error: 'needs-home-screen' });
    expect(notificationsEnabled.value).toBe(false);
    webPush.enable.mockResolvedValueOnce({ ok: true });
    expect(await toggleNotifications('me')).toEqual({ success: true });
    expect(webPush.enable).toHaveBeenLastCalledWith('me');
    expect(notificationsEnabled.value).toBe(true);
    // off again: the device is removed
    expect(await toggleNotifications('me')).toEqual({ success: true });
    expect(webPush.disable).toHaveBeenCalledWith('me');
    expect(notificationsEnabled.value).toBe(false);
  });

  it('logging out removes the device first (only the owner may delete it)', () => {
    const auth = readFileSync(resolve(__dirname, '../src/store/modules/auth.js'), 'utf-8');
    expect(auth).toMatch(/await disablePush\(user\.value\?\.uid\)\.catch\(\(\) => \{\}\);\s*\/?\/?[^\n]*\n?\s*await signOut\(auth\);/);
    const app = readFileSync(resolve(__dirname, '../src/App.vue'), 'utf-8');
    expect(app).toContain('if (uid) refreshPushDevice(uid);');
  });
});

describe('service worker', () => {
  // Run public/sw.js against a fake worker scope and collect its listeners
  function loadWorker({ windows = [], failReads = false } = {}) {
    const listeners = {};
    const shown = [];
    const opened = [];
    const self = {
      location: { origin: 'https://example.test' },
      registration: {
        scope: 'https://example.test/poker-ledger/',
        showNotification: async (title, options) => shown.push({ title, options }),
      },
      clients: {
        matchAll: async () => windows,
        openWindow: async (url) => opened.push(url),
        claim: () => {},
      },
      addEventListener: (type, fn) => { listeners[type] = fn; },
      skipWaiting: () => {},
    };
    // Cache Storage: only what the tap leaves for the app (sw.js → pushNav.js)
    const kept = {};
    const caches = {
      open: async (name) => ({
        put: async (key, res) => { kept[`${name} ${key}`] = await res.json(); },
        match: async (key) => {
          if (failReads) throw new Error('Cache Storage unavailable');
          const body = kept[`${name} ${key}`];
          return body ? new Response(JSON.stringify(body)) : undefined;
        },
      }),
    };
    // The app taking the page (pushNav.js deletes it)
    const take = () => { for (const k of Object.keys(kept)) delete kept[k]; };
    // A clock the worker's waits move on, so 4 s of waiting takes no real time
    let clock = 1_000_000;
    const FakeDate = { now: () => clock };
    const fakeSetTimeout = (fn, ms) => { clock += ms; Promise.resolve().then(fn); };
    const src = readFileSync(resolve(__dirname, '../public/sw.js'), 'utf-8');
    runInNewContext(src, { self, caches, fetch: () => {}, console, URL, Response, Date: FakeDate, setTimeout: fakeSetTimeout });
    const fire = async (type, event) => {
      const waits = [];
      listeners[type]({ ...event, waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    };
    return { fire, shown, opened, kept, take };
  }

  it('a push shows its title and body, tagged, with its page', async () => {
    const w = loadWorker();
    const payload = { data: { title: '週五德州夜 · 現金桌', body: '🃏 牌洗好了，就差你一個', url: '/session/s1?enter=1', tag: 'table-g1' } };
    await w.fire('push', { data: { json: () => payload, text: () => '' } });
    expect(w.shown).toEqual([{
      title: '週五德州夜 · 現金桌',
      options: expect.objectContaining({
        body: '🃏 牌洗好了，就差你一個', tag: 'table-g1', renotify: true, data: { url: '/session/s1?enter=1' },
      }),
    }]);
  });

  it('a tap opens the app on the page, or tells an open window to go there', async () => {
    const closed = { close: vi.fn(), data: { url: '/mystery-draw/g1' } };
    let w = loadWorker();
    await w.fire('notificationclick', { notification: closed });
    expect(closed.close).toHaveBeenCalled();
    // ?__path= (main.js's LIFF-link form), not a hash that can get lost
    expect(w.opened).toEqual(['https://example.test/poker-ledger/?__path=mystery-draw%2Fg1']);
    // …and the page is left for the app to take when it starts / comes back
    expect(w.kept).toEqual({
      'poker-push-nav https://example.test/poker-ledger/__push_pending': { path: '/mystery-draw/g1', at: expect.any(Number) },
    });

    // An open app that moves itself (takes the page): no reload
    let w2;
    const win = {
      url: 'https://example.test/poker-ledger/#/lobby',
      postMessage: vi.fn(() => w2.take()),
      focus: vi.fn(async () => {}),
      navigate: vi.fn(async () => {}),
    };
    w2 = loadWorker({ windows: [win] });
    await w2.fire('notificationclick', { notification: { close: () => {}, data: { url: '/session/s1?expense=e1' } } });
    expect(win.postMessage).toHaveBeenCalledWith({ type: 'PUSH_NAVIGATE', path: '/session/s1?expense=e1' });
    expect(win.focus).toHaveBeenCalled();
    expect(win.navigate).not.toHaveBeenCalled();
    expect(w2.opened).toEqual([]);
  });

  const appWindow = (extra = {}) => ({
    url: 'https://example.test/poker-ledger/#/lobby',
    postMessage: vi.fn(),
    focus: vi.fn(async () => {}),
    navigate: vi.fn(async () => {}),
    ...extra,
  });

  it('an open app that never takes the page (iOS dropped the message) is sent to it', async () => {
    const win = appWindow();
    const w = loadWorker({ windows: [win] });
    await w.fire('notificationclick', { notification: { close: () => {}, data: { url: '/mystery-draw/g1' } } });
    expect(win.postMessage).toHaveBeenCalled();
    expect(win.navigate).toHaveBeenCalledWith('https://example.test/poker-ledger/?__path=mystery-draw%2Fg1');
    expect(w.opened).toEqual([]);
  });

  it('a window that cannot be sent there gets a new one; a focus failure throws nothing', async () => {
    const win = appWindow({
      focus: vi.fn(async () => { throw new Error('no'); }),
      navigate: vi.fn(async () => { throw new TypeError('not controlled'); }),
    });
    const w = loadWorker({ windows: [win] });
    await w.fire('notificationclick', { notification: { close: () => {}, data: { url: '/session/s1' } } });
    expect(win.postMessage).toHaveBeenCalled();
    expect(w.opened).toEqual(['https://example.test/poker-ledger/?__path=session%2Fs1']);
  });

  it('the window in front gets the tap, not another of the app\'s windows', async () => {
    const back = appWindow({ visibilityState: 'hidden' });
    const front = appWindow({ visibilityState: 'visible', focused: true });
    const w = loadWorker({ windows: [back, front] });
    front.postMessage.mockImplementation(() => w.take());
    await w.fire('notificationclick', { notification: { close: () => {}, data: { url: '/session/s1' } } });
    expect(front.postMessage).toHaveBeenCalled();
    expect(back.postMessage).not.toHaveBeenCalled();
  });

  it('when the saved page can no longer be read, the tap is not taken as handled', async () => {
    const win = appWindow();
    const w = loadWorker({ windows: [win], failReads: true });
    await w.fire('notificationclick', { notification: { close: () => {}, data: { url: '/mystery-draw/g1' } } });
    expect(win.navigate).toHaveBeenCalledWith('https://example.test/poker-ledger/?__path=mystery-draw%2Fg1');
  });

  it('the app follows PUSH_NAVIGATE with its router, and takes a left page on start and on coming back', () => {
    const main = readFileSync(resolve(__dirname, '../src/main.js'), 'utf-8');
    expect(main).toContain("event.data?.type === 'PUSH_NAVIGATE'");
    expect(main).toContain('router.push(path).catch');
    expect(main).toContain('navigator.serviceWorker.startMessages()');
    expect(main).toMatch(/const pushPath = await takePendingPushPath\(\)/);
    expect(main).toMatch(/const lookOnReturn = [\s\S]*lookForPushPath\(/);
    expect(main).toContain("document.addEventListener('visibilitychange', lookOnReturn)");
    expect(main).toContain("window.addEventListener('pageshow', lookOnReturn)");
  });
});
