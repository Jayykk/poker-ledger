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

import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { app, db } from '../firebase-init.js';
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

async function saveToken(uid, token) {
  const id = await tokenId(token);
  await setDoc(doc(db, 'users', uid, PUSH_TOKENS, id), {
    token,
    locale: String(i18n.global.locale.value || ''),
    standalone: !!isStandalone(),
    userAgent: String(navigator.userAgent || '').slice(0, 200),
    updatedAt: serverTimestamp(),
  }, { merge: true });
  return id;
}

/**
 * Turn 推播通知 on for this device (call it from a tap: the browser only
 * asks for permission on a user gesture).
 *
 * @param {string} uid Signed-in user.
 * @return {Promise<{ok: boolean, reason?: string}>} reason: one of
 *   pushSupport()'s, 'dismissed' (the prompt was closed) or 'failed'.
 */
export async function enablePush(uid) {
  if (!uid) return { ok: false, reason: 'failed' };
  const support = pushSupport();
  if (support !== 'ok') return { ok: false, reason: support };
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return { ok: false, reason: permission === 'denied' ? 'blocked' : 'dismissed' };
    const token = await currentToken();
    if (!token) return { ok: false, reason: 'unsupported' };
    const id = await saveToken(uid, token);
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

/**
 * Turn 推播通知 off for this device (also on logout, while still signed in:
 * the rules only let the owner delete the doc).
 *
 * @param {?string} uid Signed-in user.
 * @return {Promise<void>}
 */
export async function disablePush(uid) {
  const device = readPushDevice();
  writePushDevice(null);
  if (!device || !uid || device.uid !== uid) return;
  try {
    await deleteDoc(doc(db, 'users', uid, PUSH_TOKENS, device.id));
  } catch (error) {
    console.warn('[push] device delete failed', error?.code || error);
  }
  try {
    const fcm = await messagingApi();
    if (fcm) await fcm.api.deleteToken(fcm.messaging);
  } catch {
    // the doc is gone, which is what stops the pushes
  }
}

/**
 * On app start: keep this device's registration current (FCM rotates
 * tokens; the language may have changed). Quiet; never prompts.
 *
 * @param {?string} uid Signed-in user.
 * @return {Promise<void>}
 */
export async function refreshPushDevice(uid) {
  const device = readPushDevice();
  if (!device || !uid) return;
  if (device.uid !== uid) {
    // another account on this device now: the old one cleaned up on logout
    writePushDevice(null);
    return;
  }
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  try {
    const token = await currentToken();
    if (!token) return;
    const id = await saveToken(uid, token);
    if (id !== device.id) {
      await deleteDoc(doc(db, 'users', uid, PUSH_TOKENS, device.id)).catch(() => {});
      writePushDevice({ uid, id });
    }
  } catch (error) {
    console.warn('[push] refresh failed', error?.code || error);
  }
}
