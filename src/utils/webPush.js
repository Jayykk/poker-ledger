// 推播通知 on this device (Web Push through FCM).
//
// Turning it on asks the browser for permission, gets this device's FCM
// token and stores it at users/{uid}/pushTokens/{id} (id: a hash of the
// token) with the app's language, so the Cloud Functions
// (functions/src/handlers/push.js) can reach this device in its language.
// Turning it off, or logging out, deletes that doc.
//
// Which account this device was turned on for is kept in localStorage
// (STORAGE_KEYS.PUSH_DEVICE = { uid, id }): the toggle reads it, and a token
// that rotated is replaced on the next app start (refreshPushDevice).
//
// iPhone / iPad: Safari delivers web pushes only to a home-screen app (iOS
// 16.4+), never to a Safari tab.

import {
  deleteDoc, doc, serverTimestamp, setDoc, updateDoc,
} from 'firebase/firestore';
import { app, auth, db } from '../firebase-init.js';
import { i18n } from '../i18n/index.js';
import { STORAGE_KEYS } from './constants.js';

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY || '';
export const PUSH_TOKENS = 'pushTokens';

const isIos = () => typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isStandalone = () => typeof window !== 'undefined'
  && (window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true);

/** This device's stored registration, or null. */
export function readPushDevice() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.PUSH_DEVICE) || 'null');
    return raw && typeof raw.uid === 'string' && typeof raw.id === 'string' ? raw : null;
  } catch {
    return null;
  }
}

function writePushDevice(device) {
  try {
    if (device) localStorage.setItem(STORAGE_KEYS.PUSH_DEVICE, JSON.stringify(device));
    else localStorage.removeItem(STORAGE_KEYS.PUSH_DEVICE);
  } catch {
    // storage blocked: the toggle just won't remember
  }
}

/**
 * Can this device take pushes, and if not, why.
 *
 * @return {'ok'|'needs-home-screen'|'unsupported'|'blocked'|'unconfigured'}
 */
export function pushSupport() {
  if (!VAPID_KEY) return 'unconfigured';
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)
    || !('PushManager' in window) || typeof Notification === 'undefined') {
    return isIos() && !isStandalone() ? 'needs-home-screen' : 'unsupported';
  }
  if (isIos() && !isStandalone()) return 'needs-home-screen';
  if (Notification.permission === 'denied') return 'blocked';
  return 'ok';
}

/**
 * Is 推播通知 on on this device for this account?
 *
 * @param {?string} uid Signed-in user.
 * @return {boolean}
 */
export function isPushOn(uid) {
  const device = readPushDevice();
  return !!uid && device?.uid === uid && typeof Notification !== 'undefined' && Notification.permission === 'granted';
}

async function tokenId(token) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return [...bytes].slice(0, 20).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The app's service worker (public/sw.js shows the pushes); main.js registers it
async function workerRegistration() {
  const existing = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  if (existing) return existing;
  return navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
}

// A newer sw.js waiting (or just found) means the worker running this page
// may be an older one, without the push handler: pushes to it would show
// nothing (and iOS may then revoke the permission). The update prompt
// (main.js) shows on its own; push is turned on after it. A first install
// has nothing older running.
async function updatePending(registration) {
  if (!navigator.serviceWorker.controller) return false;
  await Promise.race([
    Promise.resolve(registration.update?.()).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  return !!(registration.waiting || registration.installing);
}

async function messagingApi() {
  const api = await import('firebase/messaging');
  if (!(await api.isSupported())) return null;
  return { api, messaging: api.getMessaging(app) };
}

async function currentToken() {
  const fcm = await messagingApi();
  if (!fcm) return null;
  const registration = await workerRegistration();
  return fcm.api.getToken(fcm.messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
}

// Bumped whenever this device's registration is turned off (toggle, logout,
// another account), in every tab at once (localStorage; a tab-local counter
// too, in case storage is blocked): a write that started before must not
// bring it back.
let tabTurnsOff = 0;
function generation() {
  let shared = '';
  try {
    shared = localStorage.getItem(STORAGE_KEYS.PUSH_OFF) || '';
  } catch {
    // storage blocked: this tab's counter only
  }
  return `${tabTurnsOff}:${shared}`;
}
function bumpGeneration() {
  tabTurnsOff += 1;
  try {
    localStorage.setItem(STORAGE_KEYS.PUSH_OFF, `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  } catch {
    // storage blocked: this tab's counter only
  }
}

// Still worth writing: not turned off since (in any tab) and the same account
// is still signed in.
function stillCurrent(uid, started, needsDevice) {
  if (started !== generation() || auth.currentUser?.uid !== uid) return false;
  return !needsDevice || readPushDevice()?.uid === uid;
}

// No await before the setDoc: a check made just before it still holds when
// the write is queued (a later delete is queued after it, so it wins)
function writeToken(uid, id, token) {
  return setDoc(doc(db, 'users', uid, PUSH_TOKENS, id), {
    token,
    locale: String(i18n.global.locale.value || ''),
    standalone: !!isStandalone(),
    userAgent: String(navigator.userAgent || '').slice(0, 200),
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

async function saveToken(uid, token) {
  const id = await tokenId(token);
  await writeToken(uid, id, token);
  return id;
}

/**
 * The app language changed: pushes to this device follow it (the Cloud
 * Functions write each push in the device's stored language). Quiet.
 *
 * @param {?string} uid Signed-in user.
 * @param {string} locale The new app language.
 * @return {Promise<void>}
 */
export async function updatePushLocale(uid, locale) {
  const device = readPushDevice();
  if (!uid || !device || device.uid !== uid || !locale) return;
  try {
    // update, not set: never brings back a device doc that was removed
    await updateDoc(doc(db, 'users', uid, PUSH_TOKENS, device.id), {
      locale: String(locale),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('[push] language update failed', error?.code || error);
  }
}

/**
 * Turn 推播通知 on for this device (call it from a tap: the browser only
 * asks for permission on a user gesture).
 *
 * @param {string} uid Signed-in user.
 * @return {Promise<{ok: boolean, reason?: string}>} reason: one of
 *   pushSupport()'s, 'needs-update' (a newer sw.js is waiting: update first),
 *   'dismissed' (the prompt was closed) or 'failed'.
 */
export async function enablePush(uid) {
  if (!uid) return { ok: false, reason: 'failed' };
  const started = generation();
  const support = pushSupport();
  if (support !== 'ok') return { ok: false, reason: support };
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return { ok: false, reason: permission === 'denied' ? 'blocked' : 'dismissed' };
    if (await updatePending(await workerRegistration())) return { ok: false, reason: 'needs-update' };
    const token = await currentToken();
    if (!token) return { ok: false, reason: 'unsupported' };
    const id = await tokenId(token);
    // logged out (or turned off) while waiting: stay off
    if (!stillCurrent(uid, started, false)) return { ok: false, reason: 'failed' };
    await writeToken(uid, id, token);
    if (!stillCurrent(uid, started, false)) {
      await undoWrite(uid, id);
      return { ok: false, reason: 'failed' };
    }
    const old = readPushDevice();
    if (old && old.uid === uid && old.id !== id) {
      await deleteDoc(doc(db, 'users', uid, PUSH_TOKENS, old.id)).catch(() => {});
    }
    writePushDevice({ uid, id });
    return { ok: true };
  } catch (error) {
    console.warn('[push] enable failed', error?.code || error);
    return { ok: false, reason: 'failed' };
  }
}

// ── Turning off, and cleaning up when that fails ─────────────────────
// Offline, a Firestore delete never settles (it waits for the server), so
// each cleanup step gives up after a while and is retried on a later app
// start (STORAGE_KEYS.PUSH_CLEANUP = [{ uid, id, unregistered }]):
//   - the device doc, by its owner (the rules let no one else), next time
//     they're signed in here
//   - the FCM token itself (deleteToken, no account needed): once it's gone
//     FCM rejects it, and the next push to it deletes the doc server-side
//     (handlers/push.js), so another account's leftover needs only that.
export const CLEANUP_TIMEOUT_MS = 5000;

const withTimeout = (promise, ms) => Promise.race([
  promise,
  new Promise((resolve, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
]);

function readCleanup() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEYS.PUSH_CLEANUP) || '[]');
    return Array.isArray(list) ? list.filter((j) => j && typeof j.uid === 'string' && typeof j.id === 'string') : [];
  } catch {
    return [];
  }
}

function writeCleanup(list) {
  try {
    if (list.length) localStorage.setItem(STORAGE_KEYS.PUSH_CLEANUP, JSON.stringify(list));
    else localStorage.removeItem(STORAGE_KEYS.PUSH_CLEANUP);
  } catch {
    // storage blocked: nothing to retry from
  }
}

async function removeDeviceDoc(uid, id) {
  try {
    await withTimeout(deleteDoc(doc(db, 'users', uid, PUSH_TOKENS, id)), CLEANUP_TIMEOUT_MS);
    return true;
  } catch (error) {
    console.warn('[push] device delete failed', error?.code || error?.message || error);
    return false;
  }
}

async function unregisterToken() {
  try {
    const fcm = await messagingApi();
    if (!fcm) return true;
    // deleteToken works through the messaging's service worker. After a
    // reload it has none (only getToken sets it) and would register
    // Firebase's default /firebase-messaging-sw.js, which isn't there (404 on
    // Pages): hand it ours, as getToken does.
    if (!fcm.messaging.swRegistration) {
      fcm.messaging.swRegistration = await withTimeout(workerRegistration(), CLEANUP_TIMEOUT_MS);
    }
    await withTimeout(fcm.api.deleteToken(fcm.messaging), CLEANUP_TIMEOUT_MS);
    return true;
  } catch (error) {
    console.warn('[push] token delete failed', error?.code || error?.message || error);
    return false;
  }
}

/**
 * Turn 推播通知 off for this device (also on logout, while still signed in:
 * the rules only let the owner delete the doc). What can't be cleaned up now
 * is kept to retry (retryPushCleanup).
 *
 * @param {?string} uid Signed-in user.
 * @return {Promise<void>}
 */
export async function disablePush(uid) {
  bumpGeneration();
  const device = readPushDevice();
  writePushDevice(null);
  if (!device) {
    // No record (storage blocked or cleared), yet a token may be registered:
    // unregister it, and FCM then rejects it (the next push deletes its doc)
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted'
      && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      await unregisterToken();
    }
    return;
  }
  // A device left on for another account (its logout never ran) can only
  // be unregistered from here
  // Side by side: an offline logout waits CLEANUP_TIMEOUT_MS at most
  const [removed, unregistered] = await Promise.all([
    !!uid && device.uid === uid ? removeDeviceDoc(uid, device.id) : false,
    unregisterToken(),
  ]);
  if (!removed) writeCleanup([...readCleanup(), { uid: device.uid, id: device.id, unregistered }]);
}

// Turned off (or logged out) while a write was in flight: the turn-off only
// knew the doc it had, so undo this one the same way (unless the device was
// turned back on for this very token since)
async function undoWrite(uid, id) {
  const now = readPushDevice();
  if (now && now.uid === uid && now.id === id) return;
  const [removed, unregistered] = await Promise.all([removeDeviceDoc(uid, id), unregisterToken()]);
  if (!removed) writeCleanup([...readCleanup(), { uid, id, unregistered }]);
}

/**
 * Retry the cleanups that failed (see above). Quiet.
 *
 * @param {?string} uid Signed-in user.
 * @return {Promise<void>}
 */
export async function retryPushCleanup(uid) {
  const pending = readCleanup();
  if (!pending.length) return;
  const left = [];
  for (const job of pending) {
    if (uid && job.uid === uid && await removeDeviceDoc(uid, job.id)) continue;
    const unregistered = job.unregistered || await unregisterToken();
    // Another account's doc: unregistering is all this device can do
    if (unregistered && job.uid !== uid) continue;
    left.push({ ...job, unregistered });
  }
  writeCleanup(left);
}

/**
 * On app start: finish any cleanup left over, then keep this device's
 * registration current (FCM rotates tokens; the language may have changed).
 * Quiet; never prompts.
 *
 * @param {?string} uid Signed-in user.
 * @return {Promise<void>}
 */
export async function refreshPushDevice(uid) {
  if (!uid) return;
  const started = generation();
  await retryPushCleanup(uid);
  const device = readPushDevice();
  if (!device || started !== generation()) return;
  if (device.uid !== uid) {
    // another account on this device now, and the old one never turned it off
    await disablePush(uid);
    return;
  }
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  try {
    const token = await currentToken();
    if (!token) return;
    const id = await tokenId(token);
    // turned off or logged out meanwhile (getToken may even have made a new
    // token after the old one was deleted): leave it off
    if (!stillCurrent(uid, started, true)) return;
    await writeToken(uid, id, token);
    if (!stillCurrent(uid, started, true)) {
      await undoWrite(uid, id);
      return;
    }
    if (id !== device.id) {
      await deleteDoc(doc(db, 'users', uid, PUSH_TOKENS, device.id)).catch(() => {});
      writePushDevice({ uid, id });
    }
  } catch (error) {
    console.warn('[push] refresh failed', error?.code || error);
  }
}
