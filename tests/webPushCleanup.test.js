import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { STORAGE_KEYS } from '../src/utils/constants.js';

// 推播通知 off / logout: the device doc and the FCM token are removed; what
// fails (offline: a Firestore delete never settles) is kept and retried.

const fake = vi.hoisted(() => ({
  deleteDoc: vi.fn(),
  deleteToken: vi.fn(),
  updateDoc: vi.fn(),
}));
vi.mock('../src/firebase-init.js', () => ({ app: {}, auth: { currentUser: null }, db: {} }));
vi.mock('../src/i18n/index.js', () => ({ i18n: { global: { locale: { value: 'zh-TW' } } } }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  deleteDoc: fake.deleteDoc,
  setDoc: vi.fn(async () => {}),
  updateDoc: fake.updateDoc,
  serverTimestamp: () => 'ts',
}));
vi.mock('firebase/messaging', () => ({
  isSupported: async () => true,
  getMessaging: () => ({}),
  getToken: vi.fn(),
  deleteToken: fake.deleteToken,
}));

// deleteToken goes through the app's service worker
Object.defineProperty(navigator, 'serviceWorker', {
  configurable: true,
  value: { getRegistration: async () => ({}), register: async () => ({}) },
});

const {
  CLEANUP_TIMEOUT_MS, disablePush, retryPushCleanup, updatePushLocale,
} = await import('../src/utils/webPush.js');

const device = (uid, id) => localStorage.setItem(STORAGE_KEYS.PUSH_DEVICE, JSON.stringify({ uid, id }));
const cleanup = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.PUSH_CLEANUP) || '[]');
const ok = () => Promise.resolve();
const offline = () => new Promise(() => {});

beforeEach(() => {
  localStorage.clear();
  fake.deleteDoc.mockReset();
  fake.deleteToken.mockReset();
  fake.updateDoc.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('turning off / logging out', () => {
  it('online: the doc and the token go, nothing left to retry', async () => {
    device('me', 'd1');
    fake.deleteDoc.mockImplementation(ok);
    fake.deleteToken.mockImplementation(ok);
    await disablePush('me');
    expect(fake.deleteDoc).toHaveBeenCalledWith('users/me/pushTokens/d1');
    expect(fake.deleteToken).toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEYS.PUSH_DEVICE)).toBeNull();
    expect(cleanup()).toEqual([]);
  });

  it('offline: gives up after the timeout and keeps the cleanup to retry', async () => {
    vi.useFakeTimers();
    device('me', 'd1');
    fake.deleteDoc.mockImplementation(offline);
    fake.deleteToken.mockImplementation(offline);
    const done = disablePush('me');
    await vi.advanceTimersByTimeAsync(CLEANUP_TIMEOUT_MS + 10);
    await done;
    // the toggle reads off at once; the cleanup waits
    expect(localStorage.getItem(STORAGE_KEYS.PUSH_DEVICE)).toBeNull();
    expect(cleanup()).toEqual([{ uid: 'me', id: 'd1', unregistered: false }]);
  });

  it('a device left on for another account: unregistered, its doc left to the server', async () => {
    device('old', 'd9');
    fake.deleteToken.mockImplementation(ok);
    await disablePush('me');
    expect(fake.deleteDoc).not.toHaveBeenCalled();
    expect(cleanup()).toEqual([{ uid: 'old', id: 'd9', unregistered: true }]);
    // the next retry drops it: FCM rejects the token, and the next push deletes the doc
    await retryPushCleanup('me');
    expect(cleanup()).toEqual([]);
  });
});

describe('retrying on a later app start', () => {
  it('the owner back online: the doc goes', async () => {
    localStorage.setItem(STORAGE_KEYS.PUSH_CLEANUP, JSON.stringify([{ uid: 'me', id: 'd1', unregistered: false }]));
    fake.deleteDoc.mockImplementation(ok);
    await retryPushCleanup('me');
    expect(fake.deleteDoc).toHaveBeenCalledWith('users/me/pushTokens/d1');
    expect(cleanup()).toEqual([]);
  });

  it('someone else signed in: the token is unregistered (no account needed), then it is done', async () => {
    localStorage.setItem(STORAGE_KEYS.PUSH_CLEANUP, JSON.stringify([{ uid: 'old', id: 'd1', unregistered: false }]));
    fake.deleteToken.mockRejectedValueOnce(new Error('offline'));
    await retryPushCleanup('me');
    expect(fake.deleteDoc).not.toHaveBeenCalled();
    expect(cleanup()).toEqual([{ uid: 'old', id: 'd1', unregistered: false }]);
    fake.deleteToken.mockImplementation(ok);
    await retryPushCleanup('me');
    expect(cleanup()).toEqual([]);
  });

  it('the owner, still offline: kept (unregistered once it could be)', async () => {
    localStorage.setItem(STORAGE_KEYS.PUSH_CLEANUP, JSON.stringify([{ uid: 'me', id: 'd1', unregistered: false }]));
    fake.deleteDoc.mockRejectedValue(new Error('unavailable'));
    fake.deleteToken.mockImplementation(ok);
    await retryPushCleanup('me');
    expect(cleanup()).toEqual([{ uid: 'me', id: 'd1', unregistered: true }]);
  });
});

describe('switching the app language', () => {
  it("this account's device: its stored language follows", async () => {
    device('me', 'd1');
    fake.updateDoc.mockImplementation(ok);
    await updatePushLocale('me', 'ja');
    expect(fake.updateDoc).toHaveBeenCalledWith('users/me/pushTokens/d1', { locale: 'ja', updatedAt: 'ts' });
  });

  it("push off, signed out, or another account's device: nothing written", async () => {
    await updatePushLocale('me', 'ja');
    device('old', 'd9');
    await updatePushLocale('me', 'ja');
    await updatePushLocale(null, 'ja');
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('a failed write stays quiet', async () => {
    device('me', 'd1');
    fake.updateDoc.mockRejectedValue(new Error('not-found'));
    await expect(updatePushLocale('me', 'en')).resolves.toBeUndefined();
  });
});
