/**
 * LINE Auth handler for Cloud Functions
 * Verifies LINE access token and issues Firebase Custom Token
 *
 * A LINE account signs in to `line_<LINE userId>` — unless it was bound to an
 * existing account (email, passkey, guest) from the profile page: then
 * `lineLinks/{LINE userId}` names that account and LINE login opens it.
 */
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { getFirestore } from '../utils/db.js';

const LINE_PROFILE_URL = 'https://api.line.me/v2/profile';
const LINE_VERIFY_URL = 'https://api.line.me/oauth2/v2.1/verify';

export const LINE_LINKS = 'lineLinks';

// Waits before trying LINE again when the connection itself failed
const RETRY_DELAYS_MS = [300, 900];

/**
 * GET from LINE, tried again when no answer came ("fetch failed": the
 * connection dropped). An answer, even an error status, is returned as is.
 * @param {Function} fetchImpl fetch
 * @param {string} url
 * @param {object} [options] fetch options
 * @return {Promise<Response>}
 */
async function fetchLine(fetchImpl, url, options) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchImpl(url, options);
    } catch (err) {
      if (attempt >= RETRY_DELAYS_MS.length) throw err;
      console.warn('LINE API unreachable, retrying:', err.cause?.code || err.message);
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
}

/**
 * The account a LINE user gets when nothing is bound to it.
 * @param {string} lineUserId LINE userId
 * @return {string} Firebase uid
 */
export const lineUidOf = (lineUserId) => `line_${lineUserId}`;

/**
 * Verify a LINE access token (issued for our channel when LINE_CHANNEL_ID is
 * set) and fetch the LINE profile it belongs to.
 * @param {string} accessToken LINE access token
 * @param {object} [opts] { env, fetchImpl }
 * @return {Promise<{ userId: string, displayName: string, pictureUrl: string }>}
 *   pictureUrl is the small CDN size, as stored on the account.
 */
export async function fetchLineProfile(accessToken, { env = process.env, fetchImpl = fetch } = {}) {
  if (!accessToken || typeof accessToken !== 'string') {
    throw new Error('Missing or invalid LINE access token');
  }

  const channelId = env.LINE_CHANNEL_ID;
  if (channelId) {
    const verifyRes = await fetchLine(fetchImpl, `${LINE_VERIFY_URL}?access_token=${encodeURIComponent(accessToken)}`);
    if (!verifyRes.ok) {
      throw new Error(`LINE token verify failed (${verifyRes.status})`);
    }
    const verifyData = await verifyRes.json();
    if (String(verifyData.client_id) !== String(channelId)) {
      throw new Error('LINE token was not issued for this channel');
    }
  }

  const res = await fetchLine(fetchImpl, LINE_PROFILE_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LINE token verification failed (${res.status}): ${body}`);
  }

  const { userId, displayName, pictureUrl } = await res.json();
  if (!userId) throw new Error('LINE profile missing userId');

  // Use the small-size CDN image for avatar to reduce bandwidth
  return { userId, displayName: displayName || '', pictureUrl: pictureUrl ? `${pictureUrl}/small` : '' };
}

/**
 * Which account a LINE account opens, decided once in `lineLinks`: the
 * account it was bound to from a profile page, or — claimed here on its first
 * login — its own `line_` account. A first LINE login and a binding both
 * decide through this doc in a transaction, so they can't race into opening
 * different accounts (a binding then sees the claim and is refused).
 * @param {object} db Firestore
 * @param {string} lineUserId LINE userId
 * @return {Promise<string>} Firebase uid
 */
async function claimLineAccount(db, lineUserId) {
  const linkRef = db.collection(LINE_LINKS).doc(lineUserId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(linkRef);
    const bound = snap.exists ? snap.data()?.uid : null;
    if (bound) return bound;
    const own = lineUidOf(lineUserId);
    tx.set(linkRef, { uid: own, createdAt: FieldValue.serverTimestamp() });
    return own;
  });
}

/**
 * Verify a LINE access token by calling the LINE Profile API,
 * then create or update the Firebase user and return a custom token.
 *
 * @param {string} accessToken - LINE access token from LIFF
 * @param {object} [deps] { db, auth, fetchProfile } (tests)
 * @return {{ customToken: string, profile: object }}
 */
export async function lineLogin(accessToken, {
  db = getFirestore(), auth = getAuth(), fetchProfile = fetchLineProfile,
} = {}) {
  const profile = await fetchProfile(accessToken);
  const { userId, displayName, pictureUrl } = profile;

  // Bound to another account: open that one. Its own name and photo stay;
  // LINE only fills what it doesn't have yet.
  const uid = await claimLineAccount(db, userId);
  const firebaseUid = lineUidOf(userId);
  if (uid !== firebaseUid) {
    await fillMissingProfile({ db, auth, uid, profile });
    const customToken = await auth.createCustomToken(uid);
    return { customToken, profile };
  }

  try {
    await auth.updateUser(firebaseUid, {
      displayName,
      photoURL: pictureUrl || undefined,
    });
  } catch (err) {
    if (err.code === 'auth/user-not-found') {
      await auth.createUser({
        uid: firebaseUid,
        displayName,
        photoURL: pictureUrl || undefined,
      });
    } else {
      throw err;
    }
  }

  const userRef = db.collection('users').doc(firebaseUid);
  await userRef.set(
    {
      name: displayName,
      avatarUrl: pictureUrl,
      lineUserId: userId,
      authProvider: 'line',
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  // Ensure createdAt and lineNotifyEnabled only on first write
  const snap = await userRef.get();
  if (!snap.data()?.createdAt) {
    await userRef.update({
      createdAt: FieldValue.serverTimestamp(),
      lineNotifyEnabled: true,
    });
  }

  const customToken = await auth.createCustomToken(firebaseUid);
  return { customToken, profile };
}

/**
 * Give an account LINE's photo / name where it has none (a guest has neither).
 * @param {object} params { db, auth, uid, profile }
 */
async function fillMissingProfile({ db, auth, uid, profile }) {
  const [authUser, userSnap] = await Promise.all([
    auth.getUser(uid),
    db.collection('users').doc(uid).get(),
  ]);
  const userDoc = userSnap.exists ? userSnap.data() : {};

  const authPatch = {};
  if (!authUser.photoURL && profile.pictureUrl) authPatch.photoURL = profile.pictureUrl;
  if (!authUser.displayName && profile.displayName) authPatch.displayName = profile.displayName;
  if (Object.keys(authPatch).length) await auth.updateUser(uid, authPatch);

  await db.collection('users').doc(uid).set({
    lineUserId: profile.userId,
    ...(userDoc.avatarUrl || !profile.pictureUrl ? {} : { avatarUrl: profile.pictureUrl }),
    ...(userDoc.name ? {} : { name: authUser.displayName || profile.displayName }),
    ...(userDoc.createdAt ? {} : { createdAt: FieldValue.serverTimestamp() }),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

/**
 * Bind a LINE account to the signed-in account, so LINE login opens it.
 *
 * Only a LINE account that has never signed in here can be bound: one with an
 * account of its own (`line_…`) would need its games merged, so the user is
 * told to sign in with LINE instead and add a passkey there.
 *
 * @param {object} params { uid, accessToken }
 * @param {object} [deps] { db, auth, fetchProfile }
 * @return {Promise<{ customToken: string, profile: object }>} A token for the
 *   same account: a guest signs in again with it and is no longer a guest.
 */
export async function linkLineAccount({ uid, accessToken }, {
  db = getFirestore(), auth = getAuth(), fetchProfile = fetchLineProfile,
} = {}) {
  if (!uid) throw new HttpsError('unauthenticated', 'Authentication required');
  if (uid.startsWith('line_')) throw new HttpsError('failed-precondition', 'LINE_ALREADY_LINE_ACCOUNT');

  let profile;
  try {
    profile = await fetchProfile(accessToken);
  } catch (err) {
    console.warn('LINE link: token rejected:', err.message);
    throw new HttpsError('permission-denied', 'LINE_TOKEN_INVALID');
  }

  // A LINE account that already has its own account here can't be bound.
  // (Accounts from before lineLinks existed have no claim in it yet.)
  try {
    await auth.getUser(lineUidOf(profile.userId));
    throw new HttpsError('already-exists', 'LINE_HAS_ACCOUNT');
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    if (err.code !== 'auth/user-not-found') throw err;
  }

  const linkRef = db.collection(LINE_LINKS).doc(profile.userId);
  const userRef = db.collection('users').doc(uid);
  await db.runTransaction(async (tx) => {
    const [linkSnap, userSnap] = await Promise.all([tx.get(linkRef), tx.get(userRef)]);
    const boundTo = linkSnap.exists ? linkSnap.data()?.uid : null;
    if (boundTo === lineUidOf(profile.userId)) {
      throw new HttpsError('already-exists', 'LINE_HAS_ACCOUNT');
    }
    if (boundTo && boundTo !== uid) throw new HttpsError('already-exists', 'LINE_IN_USE');
    const current = userSnap.exists ? userSnap.data()?.lineUserId : null;
    if (current && current !== profile.userId) {
      throw new HttpsError('failed-precondition', 'LINE_ALREADY_LINKED');
    }
    if (!boundTo) tx.set(linkRef, { uid, createdAt: FieldValue.serverTimestamp() });
    const userDoc = userSnap.exists ? userSnap.data() : {};
    tx.set(userRef, {
      lineUserId: profile.userId,
      ...(userDoc.lineNotifyEnabled === undefined ? { lineNotifyEnabled: true } : {}),
      ...(userDoc.authProvider ? {} : { authProvider: 'line-linked' }),
    }, { merge: true });
  });

  await fillMissingProfile({ db, auth, uid, profile });
  const customToken = await auth.createCustomToken(uid);
  return { customToken, profile };
}
