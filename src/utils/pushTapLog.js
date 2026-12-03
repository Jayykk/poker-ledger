// 推播點擊紀錄: how each tapped push actually travelled, to compare the cases
// (app closed / in the background / in front, iPhone / Android) before
// designing more around them.
//
// public/sw.js keeps each tap's own timeline in Cache Storage, one entry per
// tap (PUSH_LOG_KEY/<tap time>, so neither side overwrites the other's writes);
// the page notes its side here (message received, coming back to the front,
// each look for the saved page, where it went). Once a tap has settled, the
// two are uploaded together as one pushTapLogs doc (only the admin SDK reads
// them; a TTL policy on expireAt deletes them).
//
// Keep PUSH_LOG_KEY in step with public/sw.js.

import { PUSH_NAV_CACHE } from './pushNav.js';

export const PUSH_LOG_KEY = '__push_log';
export const PUSH_LOG_COLLECTION = 'pushTapLogs';
// A tap is uploaded once this old: sw.js is done with it (4 s wait + navigate)
export const PUSH_LOG_SETTLE_MS = 8000;
export const PUSH_LOG_TTL_DAYS = 30;
// The page's notes kept around a tap: from shortly before it to well after
const BEFORE_MS = 3000;
const AFTER_MS = 15000;
const NOTES_MAX = 60;
// Survives the reload sw.js may cause (it loads the page in the same tab)
const NOTES_STORAGE = 'poker.pushTapNotes';

// Pathname prefix of the taps' entries: <base>__push_log/<tap time>
const tapPrefix = () => `${import.meta.env.BASE_URL || '/'}${PUSH_LOG_KEY}/`;

function readNotes() {
  try {
    return JSON.parse(sessionStorage.getItem(NOTES_STORAGE) || '[]');
  } catch {
    return [];
  }
}

/**
 * Notes one step on the page side.
 * @param {string} e What happened ('message', 'return', 'look', 'go', …).
 * @param {object} [d] Details.
 * @param {number} [now] For tests.
 */
export function notePushEvent(e, d, now = Date.now()) {
  try {
    const notes = readNotes().filter((n) => now - n.at < AFTER_MS + PUSH_LOG_SETTLE_MS);
    notes.push({ at: now, e, ...(d ? { d } : {}) });
    sessionStorage.setItem(NOTES_STORAGE, JSON.stringify(notes.slice(-NOTES_MAX)));
  } catch {
    // no storage: the note is lost
  }
}

/** The page's notes around a tap, as {t: ms since the tap, e, d?}. */
export function notesAround(tapAt, notes = readNotes()) {
  return notes
    .filter((n) => n.at >= tapAt - BEFORE_MS && n.at <= tapAt + AFTER_MS)
    .map((n) => ({ t: n.at - tapAt, e: n.e, ...(n.d ? { d: n.d } : {}) }));
}

async function saveToFirestore(data) {
  const [{ db }, fs] = await Promise.all([import('../firebase-init.js'), import('firebase/firestore')]);
  await fs.addDoc(fs.collection(db, PUSH_LOG_COLLECTION), {
    ...data,
    at: fs.serverTimestamp(),
    expireAt: fs.Timestamp.fromMillis(Date.now() + PUSH_LOG_TTL_DAYS * 24 * 3600 * 1000),
  });
}

/**
 * Uploads the taps that have settled (and drops them from Cache Storage).
 * Without a signed-in user nothing is uploaded and the taps stay for later.
 *
 * @param {{uid: ?string, save?: Function, now?: number, cacheStorage?: CacheStorage,
 *   notes?: object[], env?: object}} o
 * @return {Promise<number>} How many were uploaded.
 */
export async function flushPushTapLogs({
  uid,
  save = saveToFirestore,
  now = Date.now(),
  cacheStorage = globalThis.caches,
  notes,
  env = pageEnv(),
} = {}) {
  if (!uid || !cacheStorage) return 0;
  try {
    const cache = await cacheStorage.open(PUSH_NAV_CACHE);
    const prefix = tapPrefix();
    let sent = 0;
    for (const req of await cache.keys()) {
      const { pathname } = new URL(req.url);
      if (!pathname.startsWith(prefix)) continue;
      // still settling (sw.js may still be writing it): the next flush
      if (!(now - Number(pathname.slice(prefix.length)) >= PUSH_LOG_SETTLE_MS)) continue;
      try {
        const res = await cache.match(req);
        if (!res) continue;
        const tap = await res.json();
        await cache.delete(req);
        await save({
          uid,
          tapAt: tap.at,
          path: String(tap.path || '').slice(0, 300),
          ...env,
          sw: (tap.events || []).slice(0, 40),
          page: notesAround(tap.at, notes).slice(0, NOTES_MAX),
        });
        sent += 1;
      } catch {
        // this tap's log is lost; the next one still goes
      }
    }
    return sent;
  } catch {
    return 0;
  }
}

/** The device, as far as the tap's path depends on it. */
export function pageEnv() {
  let standalone = false;
  try {
    standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  } catch {
    // unknown: not standalone
  }
  return { ua: String(globalThis.navigator?.userAgent || '').slice(0, 300), standalone: !!standalone };
}
