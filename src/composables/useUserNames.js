// Names of other players by uid (users/{uid}.name), for lists that only hold
// uids: the 邀請牌友 picker and an event's 已邀請 list. Fetched once each and
// kept for the page session.
import { reactive } from 'vue';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase-init.js';

const names = reactive({});
const asked = new Set();

async function fetchOne(uid) {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    const data = snap.exists() ? snap.data() : null;
    names[uid] = String(data?.name || data?.displayName || '').trim();
  } catch (error) {
    // asked again next time
    asked.delete(uid);
    console.warn('[names] read failed', uid, error?.code || error);
  }
}

/**
 * Make sure these users' names are loaded (no-op for ones already asked).
 * @param {Array<string>} uids
 * @return {Promise<void>}
 */
export function ensureUserNames(uids) {
  const fresh = [...new Set(uids || [])].filter((uid) => typeof uid === 'string' && uid && !asked.has(uid));
  fresh.forEach((uid) => asked.add(uid));
  return Promise.all(fresh.map(fetchOne)).then(() => {});
}

/**
 * A user's name, '' until loaded (or when they have none).
 * @param {string} uid
 * @return {string}
 */
export function userNameOf(uid) {
  return (uid && names[uid]) || '';
}
