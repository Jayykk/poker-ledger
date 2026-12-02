import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';
import { STORAGE_KEYS } from '../src/utils/constants.js';

// 推播通知 refresh on app start: keeps the registration current, but a logout
// (or turning it off) that lands while it runs must not be undone by it.

const fake = vi.hoisted(() => ({
  setDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  getToken: vi.fn(),
  deleteToken: vi.fn(async () => {}),
}));
const fakeAuth = vi.hoisted(() => ({ currentUser: { uid: 'me' } }));
vi.mock('../src/firebase-init.js', () => ({ app: {}, auth: fakeAuth, db: {} }));
vi.mock('../src/i18n/index.js', () => ({ i18n: { global: { locale: { value: 'zh-TW' } } } }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  deleteDoc: fake.deleteDoc,
  setDoc: fake.setDoc,
  updateDoc: vi.fn(async () => {}),
  serverTimestamp: () => 'ts',
}));
vi.mock('firebase/messaging', () => ({
  isSupported: async () => true,
  getMessaging: () => ({}),
  getToken: fake.getToken,
  deleteToken: fake.deleteToken,
}));

vi.stubEnv('VITE_FIREBASE_VAPID_KEY', 'test-vapid');
vi.stubGlobal('Notification', { permission: 'granted', requestPermission: async () => 'granted' });
vi.stubGlobal('PushManager', function PushManager() {});
// The app's worker: `controller` / `registration` are set per test
const sw = vi.hoisted(() => ({ controller: null, registration: {} }));
Object.defineProperty(navigator, 'serviceWorker', {
  configurable: true,
  value: {
    get controller() { return sw.controller; },
    getRegistration: async () => sw.registration,
    register: async () => sw.registration,
  },
});

const {
  disablePush, enablePush, refreshPushDevice, readPushDevice,
} = await import('../src/utils/webPush.js');

const device = (uid, id) => localStorage.setItem(STORAGE_KEYS.PUSH_DEVICE, JSON.stringify({ uid, id }));

beforeEach(() => {
  localStorage.clear();
  fake.setDoc.mockClear();
  fake.deleteDoc.mockClear();
  fake.getToken.mockReset();
  fake.deleteToken.mockClear();
  fake.setDoc.mockImplementation(async () => {});
  fakeAuth.currentUser = { uid: 'me' };
});

// Another tab logged out: it cleared the shared device record, and Firebase
// Auth signed this tab out too (this tab's counter never moved)
const otherTabLogsOut = () => {
  localStorage.removeItem(STORAGE_KEYS.PUSH_DEVICE);
  fakeAuth.currentUser = null;
};
// …the first half of it: push turned off there (logout signs out after), so
// this tab still looks signed in; only the shared marker moved
const otherTabTurnsOff = () => {
  localStorage.removeItem(STORAGE_KEYS.PUSH_DEVICE);
  localStorage.setItem(STORAGE_KEYS.PUSH_OFF, 'other-tab');
};

const pendingWrite = () => {
  const gate = {};
  fake.setDoc.mockImplementationOnce(() => new Promise((r) => { gate.release = r; }));
  return gate;
};

describe('refresh on app start', () => {
  it('saves the current token for the signed-in account', async () => {
    device('me', 'old-id');
    fake.getToken.mockResolvedValue('tok-1');
    await refreshPushDevice('me');
    expect(fake.setDoc).toHaveBeenCalledTimes(1);
    expect(fake.setDoc.mock.calls[0][0]).toMatch(/^users\/me\/pushTokens\//);
    // the token's id replaced the old one
    expect(readPushDevice().id).not.toBe('old-id');
  });

  it('a logout while it waits for the token: nothing written back', async () => {
    device('me', 'd1');
    let release;
    fake.getToken.mockImplementation(() => new Promise((r) => { release = r; }));
    const refresh = refreshPushDevice('me');
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await disablePush('me');
    release('tok-new');
    await refresh;
    expect(fake.setDoc).not.toHaveBeenCalled();
    expect(readPushDevice()).toBeNull();
  });

  it('a logout while a rotated token is being written: that new doc is undone too', async () => {
    device('me', 'old-id');
    fake.getToken.mockResolvedValue('tok-rotated');
    const gate = pendingWrite();
    const refresh = refreshPushDevice('me');
    await vi.waitFor(() => expect(gate.release).toBeTypeOf('function'));
    const newDoc = fake.setDoc.mock.calls[0][0];
    expect(newDoc).not.toBe('users/me/pushTokens/old-id');
    await disablePush('me');
    gate.release();
    await refresh;
    const deleted = fake.deleteDoc.mock.calls.map((c) => c[0]);
    expect(deleted).toContain('users/me/pushTokens/old-id');
    expect(deleted).toContain(newDoc);
    expect(readPushDevice()).toBeNull();
  });
});

describe('unregistering the token', () => {
  it('hands messaging our service worker (after a reload it has none)', async () => {
    device('me', 'd1');
    await disablePush('me');
    expect(fake.deleteToken).toHaveBeenCalledTimes(1);
    expect(fake.deleteToken.mock.calls[0][0].swRegistration).toBeTruthy();
  });

  it('logout with no device record (storage cleared): the token is still unregistered', async () => {
    await disablePush('me');
    expect(fake.deleteToken).toHaveBeenCalledTimes(1);
    expect(fake.deleteDoc).not.toHaveBeenCalled();
  });
});

describe('another tab logs out meanwhile', () => {
  it('turning on, before that tab has signed out: nothing written', async () => {
    let release;
    fake.getToken.mockImplementation(() => new Promise((r) => { release = r; }));
    const enabling = enablePush('me');
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    otherTabTurnsOff();
    release('tok-1');
    expect(await enabling).toEqual({ ok: false, reason: 'failed' });
    expect(fake.setDoc).not.toHaveBeenCalled();
    expect(readPushDevice()).toBeNull();
  });

  it('turning on, mid-write, before that tab has signed out: undone', async () => {
    fake.getToken.mockResolvedValue('tok-1');
    const gate = pendingWrite();
    const enabling = enablePush('me');
    await vi.waitFor(() => expect(gate.release).toBeTypeOf('function'));
    otherTabTurnsOff();
    gate.release();
    expect(await enabling).toEqual({ ok: false, reason: 'failed' });
    expect(fake.deleteToken).toHaveBeenCalled();
    expect(readPushDevice()).toBeNull();
  });

  it('the refresh writes nothing', async () => {
    device('me', 'd1');
    let release;
    fake.getToken.mockImplementation(() => new Promise((r) => { release = r; }));
    const refresh = refreshPushDevice('me');
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    otherTabLogsOut();
    release('tok-1');
    await refresh;
    expect(fake.setDoc).not.toHaveBeenCalled();
  });

  it('turning on, mid-write: undone (the token unregistered)', async () => {
    fake.getToken.mockResolvedValue('tok-1');
    const gate = pendingWrite();
    const enabling = enablePush('me');
    await vi.waitFor(() => expect(gate.release).toBeTypeOf('function'));
    otherTabLogsOut();
    gate.release();
    expect(await enabling).toEqual({ ok: false, reason: 'failed' });
    expect(fake.deleteToken).toHaveBeenCalled();
    expect(readPushDevice()).toBeNull();
  });
});

describe('turning on', () => {
  it('a logout while the token is being written: undone, stays off', async () => {
    fake.getToken.mockResolvedValue('tok-1');
    const gate = pendingWrite();
    const enabling = enablePush('me');
    await vi.waitFor(() => expect(gate.release).toBeTypeOf('function'));
    const written = fake.setDoc.mock.calls[0][0];
    await disablePush('me');
    gate.release();
    expect(await enabling).toEqual({ ok: false, reason: 'failed' });
    expect(fake.deleteDoc.mock.calls.map((c) => c[0])).toContain(written);
    expect(fake.deleteToken).toHaveBeenCalled();
    expect(readPushDevice()).toBeNull();
  });

  it('a logout while it waits for the token: nothing written', async () => {
    let release;
    fake.getToken.mockImplementation(() => new Promise((r) => { release = r; }));
    const enabling = enablePush('me');
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await disablePush('me');
    release('tok-1');
    expect(await enabling).toEqual({ ok: false, reason: 'failed' });
    expect(fake.setDoc).not.toHaveBeenCalled();
    expect(readPushDevice()).toBeNull();
  });

  it('no logout: recorded for this account', async () => {
    fake.getToken.mockResolvedValue('tok-1');
    expect(await enablePush('me')).toEqual({ ok: true });
    expect(readPushDevice().uid).toBe('me');
  });

  describe('an older sw.js still running (an update not accepted yet)', () => {
    afterEach(() => {
      sw.controller = null;
      sw.registration = {};
    });

    it('an update waiting: update first (the old worker has no push handler)', async () => {
      sw.controller = {};
      sw.registration = { waiting: {}, update: async () => {} };
      fake.getToken.mockResolvedValue('tok-1');
      expect(await enablePush('me')).toEqual({ ok: false, reason: 'needs-update' });
      expect(fake.setDoc).not.toHaveBeenCalled();
    });

    it('an update found by the check: update first too', async () => {
      sw.controller = {};
      const registration = { update: async () => { registration.installing = {}; } };
      sw.registration = registration;
      expect(await enablePush('me')).toEqual({ ok: false, reason: 'needs-update' });
    });

    it('up to date: turned on', async () => {
      sw.controller = {};
      sw.registration = { update: async () => {} };
      fake.getToken.mockResolvedValue('tok-1');
      expect(await enablePush('me')).toEqual({ ok: true });
    });
  });
});
