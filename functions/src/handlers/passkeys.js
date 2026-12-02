/**
 * Passkey (WebAuthn) sign-in.
 *
 * A passkey is an extra way into an existing Firebase account — LINE, email,
 * a guest, or a guest created just to hold the passkey ("sign up with a
 * passkey"). The server checks the WebAuthn ceremony and hands back a custom
 * token for the account the passkey belongs to, the same way lineLogin does.
 *
 *   register: passkeyRegisterOptions → navigator.credentials.create() →
 *             passkeyRegisterVerify (stores the public key)
 *   sign in:  passkeyLoginOptions → navigator.credentials.get() →
 *             passkeyLoginVerify (checks the signature, returns a custom token)
 *
 * Sign-in uses discoverable credentials, so the user never types a name: the
 * device lists the passkeys it holds for this site.
 *
 * `passkeys/{credentialId}` holds each public key and its owner;
 * `passkeyChallenges/{id}` holds one ceremony's challenge, single-use and
 * expiring after CHALLENGE_TTL_MS. Both are server-only (firestore.rules).
 */
import { randomBytes } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import * as simpleWebAuthn from '@simplewebauthn/server';

export const PASSKEYS = 'passkeys';
export const CHALLENGES = 'passkeyChallenges';
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const RP_NAME = 'Poker Sync Pro';

// Where the app is served from. A passkey is bound to the host (rpID), so
// moving the app to another domain leaves existing passkeys behind.
const DEFAULT_ORIGINS = 'https://jayykk.github.io';

const MAX_PASSKEYS_PER_USER = 10;
const MAX_NAME_LENGTH = 40;

/**
 * The origin the call came from, if it is one the app is served from, and
 * the relying party id (its host) passkeys are bound to.
 * @param {string|undefined} origin Origin header of the call
 * @param {object} [env] Environment (PASSKEY_ORIGINS: comma-separated origins)
 * @return {{ origin: string, rpID: string }}
 */
export function resolveRelyingParty(origin, env = process.env) {
  const allowed = String(env.PASSKEY_ORIGINS || DEFAULT_ORIGINS)
    .split(',').map((o) => o.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) {
    throw new HttpsError('permission-denied', 'PASSKEY_ORIGIN_NOT_ALLOWED');
  }
  return { origin, rpID: new URL(origin).hostname };
}

/**
 * Doc ids come from the client (challenge id, credential id): only accept
 * url-safe base64 of a sane length.
 * @param {*} id Candidate id
 * @param {number} [max] Max length
 * @return {boolean} Whether it is well-formed
 */
export function isValidId(id, max = 1400) {
  return typeof id === 'string' && id.length <= max && /^[A-Za-z0-9_-]+$/.test(id);
}

/**
 * A label for the passkey list ("iPhone · 2026/12/02"), trimmed and capped.
 * @param {*} name Name the client suggested
 * @return {string} Stored name
 */
export function cleanPasskeyName(name) {
  const text = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  return text.slice(0, MAX_NAME_LENGTH) || 'Passkey';
}

/**
 * Whether the account can still get in without passkeys: an email, a LINE
 * account of its own, or a LINE account bound to it.
 * @param {object} authUser Firebase Auth user record
 * @param {object|undefined} userDoc users/{uid} data
 * @return {boolean}
 */
export function hasOtherSignIn(authUser, userDoc) {
  if (authUser?.email) return true;
  if (String(authUser?.uid || '').startsWith('line_')) return true;
  return !!userDoc?.lineUserId;
}

/**
 * Store a challenge for one ceremony and return its id.
 * @param {object} db Firestore
 * @param {object} data { kind, uid, origin, rpID, challenge }
 * @param {number} nowMs Current time
 * @return {Promise<string>} Challenge id
 */
async function saveChallenge(db, data, nowMs) {
  const challengeId = randomBytes(24).toString('base64url');
  await db.collection(CHALLENGES).doc(challengeId).set({
    ...data,
    createdAt: FieldValue.serverTimestamp(),
    expireAt: Timestamp.fromMillis(nowMs + CHALLENGE_TTL_MS),
  });
  return challengeId;
}

/**
 * Take a challenge (single use) and check it belongs to this ceremony.
 * @param {object} db Firestore
 * @param {object} expected { challengeId, kind, uid, origin }
 * @param {number} nowMs Current time
 * @return {Promise<object>} Challenge data
 */
export async function consumeChallenge(db, { challengeId, kind, uid = null, origin }, nowMs) {
  if (!isValidId(challengeId, 64)) {
    throw new HttpsError('invalid-argument', 'PASSKEY_CHALLENGE_INVALID');
  }
  const ref = db.collection(CHALLENGES).doc(challengeId);
  const data = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    tx.delete(ref);
    return snap.data();
  });
  const expireAtMs = data?.expireAt?.toMillis ? data.expireAt.toMillis() : 0;
  if (!data || nowMs > expireAtMs || data.kind !== kind ||
      (data.uid || null) !== uid || data.origin !== origin) {
    throw new HttpsError('failed-precondition', 'PASSKEY_CHALLENGE_EXPIRED');
  }
  return data;
}

/**
 * Options for adding a passkey to the signed-in account.
 * @param {object} params { uid, origin }
 * @param {object} deps { db, auth, env?, nowMs?, webauthn? }
 * @return {Promise<{ challengeId: string, options: object }>}
 */
export async function startPasskeyRegistration(
  { uid, origin },
  { db, auth, env = process.env, nowMs = Date.now(), webauthn = simpleWebAuthn },
) {
  const rp = resolveRelyingParty(origin, env);
  const [authUser, existing] = await Promise.all([
    auth.getUser(uid),
    db.collection(PASSKEYS).where('uid', '==', uid).get(),
  ]);
  if (existing.size >= MAX_PASSKEYS_PER_USER) {
    throw new HttpsError('resource-exhausted', 'PASSKEY_LIMIT');
  }
  const displayName = authUser.displayName || '';
  const options = await webauthn.generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rp.rpID,
    // Shown in the device's passkey picker.
    userName: authUser.email || displayName || uid,
    userDisplayName: displayName,
    userID: new TextEncoder().encode(uid),
    attestationType: 'none',
    excludeCredentials: existing.docs.map((d) => ({
      id: d.id, transports: d.data().transports || undefined,
    })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  });
  const challengeId = await saveChallenge(db, {
    kind: 'register', uid, origin: rp.origin, rpID: rp.rpID, challenge: options.challenge,
  }, nowMs);
  return { challengeId, options };
}

/**
 * Check the new passkey and store it. A guest who adds one keeps the account
 * for good: the user doc is created if missing and a custom token comes back
 * so the app can sign in again as a non-guest.
 * @param {object} params { uid, origin, challengeId, response, name }
 * @param {object} deps { db, auth, nowMs?, webauthn? }
 * @return {Promise<{ passkey: object, customToken: string }>}
 */
export async function finishPasskeyRegistration(
  { uid, origin, challengeId, response, name },
  { db, auth, nowMs = Date.now(), webauthn = simpleWebAuthn },
) {
  if (!response || typeof response !== 'object') {
    throw new HttpsError('invalid-argument', 'PASSKEY_RESPONSE_MISSING');
  }
  const challenge = await consumeChallenge(db, { challengeId, kind: 'register', uid, origin }, nowMs);

  let verification;
  try {
    verification = await webauthn.verifyRegistrationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: challenge.origin,
      expectedRPID: challenge.rpID,
      requireUserVerification: false,
    });
  } catch (err) {
    console.warn('Passkey registration not verified:', err.message);
    throw new HttpsError('permission-denied', 'PASSKEY_NOT_VERIFIED');
  }
  if (!verification.verified) throw new HttpsError('permission-denied', 'PASSKEY_NOT_VERIFIED');

  const info = verification.registrationInfo;
  const { credential } = info;
  const passkey = {
    uid,
    publicKey: Buffer.from(credential.publicKey).toString('base64url'),
    counter: credential.counter || 0,
    transports: credential.transports || [],
    deviceType: info.credentialDeviceType || '',
    backedUp: !!info.credentialBackedUp,
    aaguid: info.aaguid || '',
    rpID: challenge.rpID,
    name: cleanPasskeyName(name),
    createdAt: FieldValue.serverTimestamp(),
    lastUsedAt: null,
  };

  const authUser = await auth.getUser(uid);
  const userRef = db.collection('users').doc(uid);
  await db.runTransaction(async (tx) => {
    const keyRef = db.collection(PASSKEYS).doc(credential.id);
    const [keySnap, userSnap] = await Promise.all([tx.get(keyRef), tx.get(userRef)]);
    if (keySnap.exists) throw new HttpsError('already-exists', 'PASSKEY_EXISTS');
    tx.set(keyRef, passkey);
    const userDoc = userSnap.exists ? userSnap.data() : {};
    tx.set(userRef, {
      hasPasskey: true,
      ...(userDoc.name ? {} : { name: authUser.displayName || '' }),
      ...(userDoc.createdAt ? {} : { createdAt: FieldValue.serverTimestamp() }),
      ...(userDoc.authProvider ? {} : { authProvider: 'passkey' }),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });

  const customToken = await auth.createCustomToken(uid);
  return {
    passkey: {
      id: credential.id, name: passkey.name, backedUp: passkey.backedUp, createdAt: nowMs,
    },
    customToken,
  };
}

/**
 * Options for signing in with any passkey this device holds for the site.
 * @param {object} params { origin }
 * @param {object} deps { db, env?, nowMs?, webauthn? }
 * @return {Promise<{ challengeId: string, options: object }>}
 */
export async function startPasskeyLogin(
  { origin },
  { db, env = process.env, nowMs = Date.now(), webauthn = simpleWebAuthn },
) {
  const rp = resolveRelyingParty(origin, env);
  const options = await webauthn.generateAuthenticationOptions({
    rpID: rp.rpID,
    userVerification: 'preferred',
  });
  const challengeId = await saveChallenge(db, {
    kind: 'login', uid: null, origin: rp.origin, rpID: rp.rpID, challenge: options.challenge,
  }, nowMs);
  return { challengeId, options };
}

/**
 * Check a passkey signature and return a custom token for its account.
 * @param {object} params { origin, challengeId, response }
 * @param {object} deps { db, auth, nowMs?, webauthn? }
 * @return {Promise<{ customToken: string }>}
 */
export async function finishPasskeyLogin(
  { origin, challengeId, response },
  { db, auth, nowMs = Date.now(), webauthn = simpleWebAuthn },
) {
  if (!response || !isValidId(response.id)) {
    throw new HttpsError('invalid-argument', 'PASSKEY_RESPONSE_MISSING');
  }
  const challenge = await consumeChallenge(db, { challengeId, kind: 'login', origin }, nowMs);

  const keyRef = db.collection(PASSKEYS).doc(response.id);
  const keySnap = await keyRef.get();
  if (!keySnap.exists) throw new HttpsError('not-found', 'PASSKEY_UNKNOWN');
  const stored = keySnap.data();
  if (stored.rpID && stored.rpID !== challenge.rpID) {
    throw new HttpsError('not-found', 'PASSKEY_UNKNOWN');
  }

  let verification;
  try {
    verification = await webauthn.verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: challenge.origin,
      expectedRPID: challenge.rpID,
      requireUserVerification: false,
      credential: {
        id: keySnap.id,
        publicKey: new Uint8Array(Buffer.from(stored.publicKey, 'base64url')),
        counter: stored.counter || 0,
        transports: stored.transports || undefined,
      },
    });
  } catch (err) {
    console.warn('Passkey sign-in not verified:', err.message);
    throw new HttpsError('permission-denied', 'PASSKEY_NOT_VERIFIED');
  }
  if (!verification.verified) throw new HttpsError('permission-denied', 'PASSKEY_NOT_VERIFIED');

  await keyRef.update({
    counter: verification.authenticationInfo.newCounter,
    backedUp: !!verification.authenticationInfo.credentialBackedUp,
    lastUsedAt: FieldValue.serverTimestamp(),
  });
  const customToken = await auth.createCustomToken(stored.uid);
  return { customToken };
}

const toMillis = (value) => (value?.toMillis ? value.toMillis() : null);

/**
 * The signed-in account's passkeys, newest first.
 * @param {object} params { uid }
 * @param {object} deps { db }
 * @return {Promise<{ passkeys: object[] }>}
 */
export async function listPasskeys({ uid }, { db }) {
  const snap = await db.collection(PASSKEYS).where('uid', '==', uid).get();
  const passkeys = snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: data.name || 'Passkey',
      backedUp: !!data.backedUp,
      createdAt: toMillis(data.createdAt),
      lastUsedAt: toMillis(data.lastUsedAt),
    };
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return { passkeys };
}

/**
 * Remove one of the account's passkeys. The last one stays when the account
 * has no other way in (no email, no LINE), or it would be locked out.
 * @param {object} params { uid, id }
 * @param {object} deps { db, auth }
 * @return {Promise<{ ok: true }>}
 */
export async function deletePasskey({ uid, id }, { db, auth }) {
  if (!isValidId(id)) throw new HttpsError('invalid-argument', 'PASSKEY_ID_INVALID');
  const keyRef = db.collection(PASSKEYS).doc(id);
  const userRef = db.collection('users').doc(uid);
  const authUser = await auth.getUser(uid);
  // The count and the delete in one transaction: two deletes at once can't
  // both see a second passkey and leave the account with none.
  await db.runTransaction(async (tx) => {
    const [keySnap, owned, userSnap] = await Promise.all([
      tx.get(keyRef),
      tx.get(db.collection(PASSKEYS).where('uid', '==', uid)),
      tx.get(userRef),
    ]);
    if (!keySnap.exists || keySnap.data().uid !== uid) {
      throw new HttpsError('not-found', 'PASSKEY_UNKNOWN');
    }
    const userDoc = userSnap.exists ? userSnap.data() : undefined;
    if (owned.size <= 1 && !hasOtherSignIn(authUser, userDoc)) {
      throw new HttpsError('failed-precondition', 'PASSKEY_LAST_SIGN_IN');
    }
    tx.delete(keyRef);
    if (owned.size <= 1) tx.set(userRef, { hasPasskey: false }, { merge: true });
  });
  return { ok: true };
}
