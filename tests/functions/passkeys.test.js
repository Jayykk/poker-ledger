/**
 * Tests for passkey (WebAuthn) registration / sign-in / management.
 * In-memory Firestore and Auth stand-ins; the WebAuthn library is injected,
 * so these cover what the backend does around the ceremony, not the crypto.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  CHALLENGE_TTL_MS,
  resolveRelyingParty,
  isValidId,
  cleanPasskeyName,
  hasOtherSignIn,
  startPasskeyRegistration,
  finishPasskeyRegistration,
  startPasskeyLogin,
  finishPasskeyLogin,
  listPasskeys,
  deletePasskey,
} from '../../functions/src/handlers/passkeys.js';

const NOW = 1_700_000_000_000;
const ORIGIN = 'https://jayykk.github.io';

/** Minimal in-memory Firestore: "collection/id" → data, with where('uid', '==', x). */
function fakeDb(initial = {}) {
  const store = new Map(Object.entries(initial));
  // Snapshots hold the data as read, like Firestore's.
  const snapOf = (key) => {
    const data = store.get(key);
    return { id: key.split('/')[1], exists: store.has(key), data: () => data };
  };
  const refOf = (col, id) => {
    const key = `${col}/${id}`;
    return {
      key,
      id,
      async get() { return snapOf(key); },
      async set(data, opts) {
        store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...data } : data);
      },
      async update(patch) { store.set(key, { ...store.get(key), ...patch }); },
      async delete() { store.delete(key); },
    };
  };
  return {
    store,
    collection: (col) => ({
      doc: (id) => refOf(col, id),
      where: (field, op, value) => ({
        async get() {
          const docs = [...store.keys()]
            .filter((k) => k.startsWith(`${col}/`) && store.get(k)[field] === value)
            .map(snapOf);
          return { size: docs.length, docs };
        },
      }),
    }),
    async runTransaction(fn) {
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, data, opts) => ref.set(data, opts),
        delete: (ref) => ref.delete(),
      };
      return fn(tx);
    },
  };
}

function fakeAuth(users = {}) {
  return {
    getUser: vi.fn(async (uid) => {
      if (!users[uid]) throw Object.assign(new Error('no user'), { code: 'auth/user-not-found' });
      return { uid, ...users[uid] };
    }),
    createCustomToken: vi.fn(async (uid) => `token:${uid}`),
  };
}

function fakeWebAuthn({ verified = true } = {}) {
  return {
    generateRegistrationOptions: vi.fn(async (opts) => ({ challenge: 'REG-CH', rp: { id: opts.rpID } })),
    generateAuthenticationOptions: vi.fn(async (opts) => ({ challenge: 'LOGIN-CH', rpId: opts.rpID })),
    verifyRegistrationResponse: vi.fn(async () => ({
      verified,
      registrationInfo: verified ? {
        credential: { id: 'CRED1', publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ['internal'] },
        credentialDeviceType: 'multiDevice',
        credentialBackedUp: true,
        aaguid: 'aa',
      } : undefined,
    })),
    verifyAuthenticationResponse: vi.fn(async () => ({
      verified,
      authenticationInfo: { newCounter: 5, credentialBackedUp: true },
    })),
  };
}

const challengeKeys = (db) => [...db.store.keys()].filter((k) => k.startsWith('passkeyChallenges/'));
const challengeIdOf = (db) => challengeKeys(db)[0].split('/')[1];

describe('helpers', () => {
  it('only allows the origins the app is served from', () => {
    expect(resolveRelyingParty(ORIGIN, {})).toEqual({ origin: ORIGIN, rpID: 'jayykk.github.io' });
    expect(() => resolveRelyingParty('https://evil.example', {})).toThrow(/ORIGIN_NOT_ALLOWED/);
    expect(() => resolveRelyingParty(undefined, {})).toThrow(/ORIGIN_NOT_ALLOWED/);
    expect(resolveRelyingParty('http://localhost:5173', { PASSKEY_ORIGINS: `${ORIGIN}, http://localhost:5173` }))
      .toEqual({ origin: 'http://localhost:5173', rpID: 'localhost' });
  });

  it('accepts url-safe ids only', () => {
    expect(isValidId('abc_DEF-123')).toBe(true);
    expect(isValidId('a/b')).toBe(false);
    expect(isValidId('')).toBe(false);
    expect(isValidId('a'.repeat(65), 64)).toBe(false);
  });

  it('trims passkey names', () => {
    expect(cleanPasskeyName('  iPhone   ·  2026/12/02 ')).toBe('iPhone · 2026/12/02');
    expect(cleanPasskeyName('')).toBe('Passkey');
    expect(cleanPasskeyName('x'.repeat(60))).toHaveLength(40);
  });

  it('knows when an account has another way in', () => {
    expect(hasOtherSignIn({ uid: 'u', email: 'a@b.c' }, {})).toBe(true);
    expect(hasOtherSignIn({ uid: 'line_U1' }, {})).toBe(true);
    expect(hasOtherSignIn({ uid: 'u' }, { lineUserId: 'U1' })).toBe(true);
    expect(hasOtherSignIn({ uid: 'u' }, undefined)).toBe(false);
  });
});

describe('registration', () => {
  it('stores a challenge for the caller and excludes passkeys it already has', async () => {
    const db = fakeDb({ 'passkeys/OLD': { uid: 'me', transports: ['internal'] } });
    const webauthn = fakeWebAuthn();
    const result = await startPasskeyRegistration(
      { uid: 'me', origin: ORIGIN },
      { db, auth: fakeAuth({ me: { displayName: 'Jay' } }), env: {}, nowMs: NOW, webauthn },
    );
    expect(result.options.challenge).toBe('REG-CH');
    const opts = webauthn.generateRegistrationOptions.mock.calls[0][0];
    expect(opts.rpID).toBe('jayykk.github.io');
    expect(opts.userName).toBe('Jay');
    expect(opts.excludeCredentials).toEqual([{ id: 'OLD', transports: ['internal'] }]);
    expect(opts.authenticatorSelection.residentKey).toBe('required');
    const stored = db.store.get(`passkeyChallenges/${result.challengeId}`);
    expect(stored).toMatchObject({ kind: 'register', uid: 'me', origin: ORIGIN, challenge: 'REG-CH' });
    expect(stored.expireAt.toMillis()).toBe(NOW + CHALLENGE_TTL_MS);
  });

  it('stores the passkey, keeps a guest for good and returns a token', async () => {
    const db = fakeDb();
    const auth = fakeAuth({ guest: { displayName: 'Ann' } });
    const webauthn = fakeWebAuthn();
    await startPasskeyRegistration({ uid: 'guest', origin: ORIGIN }, { db, auth, env: {}, nowMs: NOW, webauthn });
    const challengeId = challengeIdOf(db);

    const result = await finishPasskeyRegistration(
      { uid: 'guest', origin: ORIGIN, challengeId, response: { id: 'CRED1' }, name: 'iPhone' },
      { db, auth, nowMs: NOW + 1000, webauthn },
    );
    expect(result.customToken).toBe('token:guest');
    expect(result.passkey).toMatchObject({ id: 'CRED1', name: 'iPhone', backedUp: true });
    expect(webauthn.verifyRegistrationResponse.mock.calls[0][0]).toMatchObject({
      expectedChallenge: 'REG-CH', expectedOrigin: ORIGIN, expectedRPID: 'jayykk.github.io',
    });
    expect(db.store.get('passkeys/CRED1')).toMatchObject({
      uid: 'guest', publicKey: 'AQID', counter: 0, rpID: 'jayykk.github.io', name: 'iPhone',
    });
    expect(db.store.get('users/guest')).toMatchObject({ hasPasskey: true, name: 'Ann', authProvider: 'passkey' });
    // Single use
    expect(challengeKeys(db)).toHaveLength(0);
  });

  it("leaves an existing account's profile alone", async () => {
    const db = fakeDb({ 'users/line_U1': { name: 'Jay', authProvider: 'line', createdAt: 1 } });
    const auth = fakeAuth({ line_U1: { displayName: 'Jay LINE' } });
    const webauthn = fakeWebAuthn();
    await startPasskeyRegistration({ uid: 'line_U1', origin: ORIGIN }, { db, auth, env: {}, nowMs: NOW, webauthn });
    await finishPasskeyRegistration(
      { uid: 'line_U1', origin: ORIGIN, challengeId: challengeIdOf(db), response: { id: 'CRED1' } },
      { db, auth, nowMs: NOW, webauthn },
    );
    expect(db.store.get('users/line_U1')).toMatchObject({ name: 'Jay', authProvider: 'line', hasPasskey: true });
  });

  it("rejects another account's, an expired or a reused challenge", async () => {
    const auth = fakeAuth({ me: {}, other: {} });
    const webauthn = fakeWebAuthn();

    const db = fakeDb();
    await startPasskeyRegistration({ uid: 'me', origin: ORIGIN }, { db, auth, env: {}, nowMs: NOW, webauthn });
    const id = challengeIdOf(db);
    await expect(finishPasskeyRegistration(
      { uid: 'other', origin: ORIGIN, challengeId: id, response: {} }, { db, auth, nowMs: NOW, webauthn },
    )).rejects.toThrow(/CHALLENGE_EXPIRED/);
    // consumed by the failed attempt too
    await expect(finishPasskeyRegistration(
      { uid: 'me', origin: ORIGIN, challengeId: id, response: {} }, { db, auth, nowMs: NOW, webauthn },
    )).rejects.toThrow(/CHALLENGE_EXPIRED/);

    const db2 = fakeDb();
    await startPasskeyRegistration({ uid: 'me', origin: ORIGIN }, { db: db2, auth, env: {}, nowMs: NOW, webauthn });
    await expect(finishPasskeyRegistration(
      { uid: 'me', origin: ORIGIN, challengeId: challengeIdOf(db2), response: {} },
      { db: db2, auth, nowMs: NOW + CHALLENGE_TTL_MS + 1, webauthn },
    )).rejects.toThrow(/CHALLENGE_EXPIRED/);
    expect(webauthn.verifyRegistrationResponse).not.toHaveBeenCalled();
  });

  it('stores nothing when the response does not verify', async () => {
    const db = fakeDb();
    const auth = fakeAuth({ me: {} });
    const webauthn = fakeWebAuthn({ verified: false });
    await startPasskeyRegistration({ uid: 'me', origin: ORIGIN }, { db, auth, env: {}, nowMs: NOW, webauthn });
    await expect(finishPasskeyRegistration(
      { uid: 'me', origin: ORIGIN, challengeId: challengeIdOf(db), response: {} },
      { db, auth, nowMs: NOW, webauthn },
    )).rejects.toThrow(/NOT_VERIFIED/);
    expect([...db.store.keys()].some((k) => k.startsWith('passkeys/'))).toBe(false);
  });

  it('caps passkeys per account', async () => {
    const initial = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`passkeys/K${i}`, { uid: 'me' }]),
    );
    await expect(startPasskeyRegistration(
      { uid: 'me', origin: ORIGIN },
      { db: fakeDb(initial), auth: fakeAuth({ me: {} }), env: {}, nowMs: NOW, webauthn: fakeWebAuthn() },
    )).rejects.toThrow(/PASSKEY_LIMIT/);
  });
});

describe('sign-in', () => {
  const stored = {
    uid: 'owner', publicKey: 'AQID', counter: 2, transports: ['internal'], rpID: 'jayykk.github.io',
  };

  it("returns a token for the passkey's account and moves its counter", async () => {
    const db = fakeDb({ 'passkeys/CRED1': stored });
    const auth = fakeAuth();
    const webauthn = fakeWebAuthn();
    const start = await startPasskeyLogin({ origin: ORIGIN }, { db, env: {}, nowMs: NOW, webauthn });
    expect(start.options.challenge).toBe('LOGIN-CH');

    const result = await finishPasskeyLogin(
      { origin: ORIGIN, challengeId: start.challengeId, response: { id: 'CRED1' } },
      { db, auth, nowMs: NOW, webauthn },
    );
    expect(result).toEqual({ customToken: 'token:owner' });
    const { credential } = webauthn.verifyAuthenticationResponse.mock.calls[0][0];
    expect(credential).toMatchObject({ id: 'CRED1', counter: 2 });
    expect([...credential.publicKey]).toEqual([1, 2, 3]);
    expect(db.store.get('passkeys/CRED1').counter).toBe(5);
  });

  it('refuses unknown passkeys and failed signatures', async () => {
    const webauthn = fakeWebAuthn();
    const db = fakeDb();
    const { challengeId } = await startPasskeyLogin({ origin: ORIGIN }, { db, env: {}, nowMs: NOW, webauthn });
    await expect(finishPasskeyLogin(
      { origin: ORIGIN, challengeId, response: { id: 'NOPE' } }, { db, auth: fakeAuth(), nowMs: NOW, webauthn },
    )).rejects.toThrow(/PASSKEY_UNKNOWN/);

    const bad = fakeWebAuthn({ verified: false });
    const db2 = fakeDb({ 'passkeys/CRED1': stored });
    const s2 = await startPasskeyLogin({ origin: ORIGIN }, { db: db2, env: {}, nowMs: NOW, webauthn: bad });
    const auth = fakeAuth();
    await expect(finishPasskeyLogin(
      { origin: ORIGIN, challengeId: s2.challengeId, response: { id: 'CRED1' } },
      { db: db2, auth, nowMs: NOW, webauthn: bad },
    )).rejects.toThrow(/NOT_VERIFIED/);
    expect(auth.createCustomToken).not.toHaveBeenCalled();
  });

  it('does not accept a registration challenge for sign-in', async () => {
    const db = fakeDb({ 'passkeys/CRED1': stored });
    const webauthn = fakeWebAuthn();
    await startPasskeyRegistration(
      { uid: 'owner', origin: ORIGIN }, { db, auth: fakeAuth({ owner: {} }), env: {}, nowMs: NOW, webauthn },
    );
    await expect(finishPasskeyLogin(
      { origin: ORIGIN, challengeId: challengeIdOf(db), response: { id: 'CRED1' } },
      { db, auth: fakeAuth(), nowMs: NOW, webauthn },
    )).rejects.toThrow(/CHALLENGE_EXPIRED/);
  });
});

describe('list / delete', () => {
  it('lists only the caller’s passkeys, newest first', async () => {
    const db = fakeDb({
      'passkeys/A': { uid: 'me', name: 'Mac', createdAt: { toMillis: () => 1 } },
      'passkeys/B': { uid: 'me', name: 'iPhone', createdAt: { toMillis: () => 2 }, lastUsedAt: { toMillis: () => 3 } },
      'passkeys/C': { uid: 'other', name: 'x' },
    });
    const { passkeys } = await listPasskeys({ uid: 'me' }, { db });
    expect(passkeys.map((p) => p.id)).toEqual(['B', 'A']);
    expect(passkeys[0]).toMatchObject({ name: 'iPhone', createdAt: 2, lastUsedAt: 3 });
  });

  it('keeps the only way into an account', async () => {
    const db = fakeDb({ 'passkeys/A': { uid: 'me' } });
    await expect(deletePasskey({ uid: 'me', id: 'A' }, { db, auth: fakeAuth({ me: {} }) }))
      .rejects.toThrow(/PASSKEY_LAST_SIGN_IN/);
    expect(db.store.has('passkeys/A')).toBe(true);
  });

  it('removes a passkey when another way in remains', async () => {
    const db = fakeDb({ 'passkeys/A': { uid: 'me' }, 'users/me': { lineUserId: 'U1', hasPasskey: true } });
    await deletePasskey({ uid: 'me', id: 'A' }, { db, auth: fakeAuth({ me: {} }) });
    expect(db.store.has('passkeys/A')).toBe(false);
    expect(db.store.get('users/me').hasPasskey).toBe(false);

    const db2 = fakeDb({ 'passkeys/A': { uid: 'me' }, 'passkeys/B': { uid: 'me' } });
    await deletePasskey({ uid: 'me', id: 'A' }, { db: db2, auth: fakeAuth({ me: {} }) });
    expect(db2.store.has('passkeys/A')).toBe(false);
  });

  it("can't remove someone else's passkey", async () => {
    const db = fakeDb({ 'passkeys/A': { uid: 'other' }, 'passkeys/B': { uid: 'me' } });
    await expect(deletePasskey({ uid: 'me', id: 'A' }, { db, auth: fakeAuth({ me: { email: 'x@y.z' } }) }))
      .rejects.toThrow(/PASSKEY_UNKNOWN/);
    expect(db.store.has('passkeys/A')).toBe(true);
  });
});
