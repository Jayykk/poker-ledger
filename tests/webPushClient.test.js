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
  function loadWorker({ windows = [], failReads = false, failSave = false } = {}) {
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
        put: async (key, res) => {
          if (failSave && String(key).endsWith('__push_pending')) throw new Error('quota');
          kept[`${name} ${key}`] = await res.json();
        },
        match: async (key) => {
          if (failReads) throw new Error('Cache Storage unavailable');
          const body = kept[`${name} ${key}`];
          return body ? new Response(JSON.stringify(body)) : undefined;
        },
        keys: async () => Object.keys(kept).filter((k) => k.startsWith(`${name} `))
          .map((k) => ({ url: k.slice(name.length + 1) })),
        delete: async (key) => delete kept[`${name} ${key}`],
      }),
    };
    // The app taking the page (pushNav.js deletes it)
    const PENDING = 'poker-push-nav https://example.test/poker-ledger/__push_pending';
    const take = () => { delete kept[PENDING]; };
    // The taps' timelines sw.js leaves for the app to upload (pushTapLog.js),
    // one entry per tap
    const taps = () => Object.keys(kept).sort()
      .filter((k) => k.startsWith('poker-push-nav https://example.test/poker-ledger/__push_log/'))
      .map((k) => kept[k]);
    const steps = () => taps().flatMap((tap) => tap.events.map((x) => x.e));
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
    const advance = (ms) => { clock += ms; };
    return { fire, shown, opened, kept, take, taps, steps, advance, PENDING };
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
    expect(w.kept[w.PENDING]).toEqual({ path: '/mystery-draw/g1', at: expect.any(Number) });
    expect(w.steps()).toEqual(['click', 'openWindow']);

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
    expect(win.postMessage).toHaveBeenCalledWith({ type: 'PUSH_NAVIGATE', path: '/session/s1?expense=e1', at: expect.any(Number) });
    expect(win.focus).toHaveBeenCalled();
    expect(win.navigate).not.toHaveBeenCalled();
    expect(w2.opened).toEqual([]);
    expect(w2.steps()).toEqual(['click', 'message', 'focus', 'taken']);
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
    expect(w.steps()).toEqual(['click', 'message', 'focus', 'not-taken', 'navigate']);
    const [tap] = w.taps();
    expect(tap.path).toBe('/mystery-draw/g1');
    expect(tap.events[0].d).toEqual({ kept: true, windows: [{ focused: false, visibility: '' }] });
    expect(tap.events.find((x) => x.e === 'not-taken').t).toBeGreaterThanOrEqual(4000);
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
    expect(w.steps()).toEqual(['click', 'message', 'focus-failed', 'not-taken', 'navigate-failed', 'openWindow']);
  });

  it('each tap keeps its own timeline, and only the newest few are kept', async () => {
    const w = loadWorker();
    for (let i = 0; i < 7; i += 1) {
      await w.fire('notificationclick', { notification: { close: () => {}, data: { url: `/session/s${i}` } } });
      w.advance(1000);
    }
    expect(w.taps().map((x) => x.path)).toEqual(['/session/s2', '/session/s3', '/session/s4', '/session/s5', '/session/s6']);
    expect(w.taps().every((x) => x.events.map((e) => e.e).join() === 'click,openWindow')).toBe(true);
  });

  it('two taps in the same millisecond still get different times (each tap’s id)', async () => {
    const w = loadWorker();
    const at = [];
    for (const url of ['/session/a', '/session/b']) {
      await w.fire('notificationclick', { notification: { close: () => {}, data: { url } } });
      at.push(w.kept[w.PENDING].at);
    }
    expect(at[1]).toBeGreaterThan(at[0]);
    expect(w.taps().map((x) => x.path)).toEqual(['/session/a', '/session/b']);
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

  it('when the page could not be saved, an open app is sent to it right away', async () => {
    const win = appWindow();
    const w = loadWorker({ windows: [win], failSave: true });
    await w.fire('notificationclick', { notification: { close: () => {}, data: { url: '/mystery-draw/g1' } } });
    expect(win.postMessage).toHaveBeenCalled();
    expect(win.navigate).toHaveBeenCalledWith('https://example.test/poker-ledger/?__path=mystery-draw%2Fg1');
    expect(w.steps()).toEqual(['click', 'message', 'focus', 'unsaved', 'navigate']);
  });

  it('the app follows PUSH_NAVIGATE with its router, and takes a left page on start and on coming back', () => {
    const main = readFileSync(resolve(__dirname, '../src/main.js'), 'utf-8');
    expect(main).toContain("event.data?.type === 'PUSH_NAVIGATE'");
    expect(main).toMatch(/const goToPushPage = [\s\S]*router\.push\(path\)\.then\(/);
    expect(main).toContain("goToPushPage(path, 'message')");
    // only this tap's copy is cleared (a newer tap's stays for its hand-off)
    expect(main).toContain("clearPendingPushTap(event.data.at)");
    expect(main).not.toContain("takePendingPushPath().catch");
    expect(main).toContain("lookForPushPath((path) => goToPushPage(path, 'look')");
    expect(main).toContain('navigator.serviceWorker.startMessages()');
    expect(main).toContain('bootPushTap = await takePendingPushTap()');
    expect(main).toMatch(/const lookOnReturn = [\s\S]*lookForPushPath\(/);
    expect(main).toContain("document.addEventListener('visibilitychange', lookOnReturn)");
    expect(main).toContain("window.addEventListener('pageshow', lookOnReturn)");
  });
});
