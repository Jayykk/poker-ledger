/**
 * LINE login with bound accounts, and binding LINE to an existing account.
 * In-memory Firestore / Auth; the LINE profile lookup is injected.
 */
import { describe, it, expect, vi } from 'vitest';
import { lineLogin, linkLineAccount } from '../../functions/src/handlers/lineAuth.js';

function fakeDb(initial = {}) {
  const store = new Map(Object.entries(initial));
  const refOf = (col, id) => {
    const key = `${col}/${id}`;
    return {
      key,
      async get() {
        const data = store.get(key);
        return { exists: store.has(key), data: () => data };
      },
      async set(data, opts) {
        store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...data } : data);
      },
      async update(patch) { store.set(key, { ...store.get(key), ...patch }); },
    };
  };
  return {
    store,
    collection: (col) => ({ doc: (id) => refOf(col, id) }),
    async runTransaction(fn) {
      return fn({ get: (ref) => ref.get(), set: (ref, data, opts) => ref.set(data, opts) });
    },
  };
}

function fakeAuth(users = {}) {
  const notFound = () => Object.assign(new Error('no user'), { code: 'auth/user-not-found' });
  return {
    users,
    getUser: vi.fn(async (uid) => {
      if (!users[uid]) throw notFound();
      return { uid, ...users[uid] };
    }),
    updateUser: vi.fn(async (uid, patch) => {
      if (!users[uid]) throw notFound();
      Object.assign(users[uid], patch);
    }),
    createUser: vi.fn(async ({ uid, ...rest }) => { users[uid] = rest; }),
    createCustomToken: vi.fn(async (uid) => `token:${uid}`),
  };
}

const PROFILE = { userId: 'U1', displayName: 'Jay LINE', pictureUrl: 'https://pic/small' };
const fetchProfile = vi.fn(async () => PROFILE);

describe('lineLogin', () => {
  it('opens the line_ account when nothing is bound', async () => {
    const db = fakeDb();
    const auth = fakeAuth();
    const result = await lineLogin('AT', { db, auth, fetchProfile });
    expect(result.customToken).toBe('token:line_U1');
    expect(auth.createUser).toHaveBeenCalledWith(expect.objectContaining({ uid: 'line_U1' }));
    expect(db.store.get('users/line_U1')).toMatchObject({ lineUserId: 'U1', authProvider: 'line' });
    // The first login claims LINE for its own account, so a binding can't take it.
    expect(db.store.get('lineLinks/U1')).toMatchObject({ uid: 'line_U1' });
  });

  it('opens the bound account and keeps its own name and photo', async () => {
    const db = fakeDb({
      'lineLinks/U1': { uid: 'pk_user' },
      'users/pk_user': { name: 'Jay', avatarUrl: 'mine', createdAt: 1 },
    });
    const auth = fakeAuth({ pk_user: { displayName: 'Jay', photoURL: 'mine' } });
    const result = await lineLogin('AT', { db, auth, fetchProfile });
    expect(result.customToken).toBe('token:pk_user');
    expect(auth.createUser).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(db.store.has('users/line_U1')).toBe(false);
    expect(db.store.get('users/pk_user')).toMatchObject({ name: 'Jay', avatarUrl: 'mine', lineUserId: 'U1' });
  });
});

describe('linkLineAccount', () => {
  it('binds LINE to the account and fills what a guest lacks', async () => {
    const db = fakeDb();
    const auth = fakeAuth({ guest: {} });
    const result = await linkLineAccount({ uid: 'guest', accessToken: 'AT' }, { db, auth, fetchProfile });
    expect(result.customToken).toBe('token:guest');
    expect(db.store.get('lineLinks/U1')).toMatchObject({ uid: 'guest' });
    expect(db.store.get('users/guest')).toMatchObject({
      lineUserId: 'U1', lineNotifyEnabled: true, authProvider: 'line-linked',
      name: 'Jay LINE', avatarUrl: 'https://pic/small',
    });
    expect(auth.users.guest).toMatchObject({ displayName: 'Jay LINE', photoURL: 'https://pic/small' });

    // Binding again is a no-op, not an error.
    await expect(linkLineAccount({ uid: 'guest', accessToken: 'AT' }, { db, auth, fetchProfile }))
      .resolves.toMatchObject({ customToken: 'token:guest' });
  });

  it('refuses a LINE account that already has its own account', async () => {
    const db = fakeDb();
    const auth = fakeAuth({ me: {}, line_U1: {} });
    await expect(linkLineAccount({ uid: 'me', accessToken: 'AT' }, { db, auth, fetchProfile }))
      .rejects.toThrow(/LINE_HAS_ACCOUNT/);
    expect(db.store.has('lineLinks/U1')).toBe(false);
  });

  it('refuses a LINE account whose first login claimed it before its account exists', async () => {
    // lineLogin claimed lineLinks but hasn't created line_U1 in Auth yet.
    const db = fakeDb({ 'lineLinks/U1': { uid: 'line_U1' } });
    await expect(linkLineAccount({ uid: 'me', accessToken: 'AT' }, { db, auth: fakeAuth({ me: {} }), fetchProfile }))
      .rejects.toThrow(/LINE_HAS_ACCOUNT/);
    expect(db.store.get('lineLinks/U1').uid).toBe('line_U1');
  });

  it('refuses a LINE account bound elsewhere, or a second LINE', async () => {
    const auth = fakeAuth({ me: {} });
    await expect(linkLineAccount(
      { uid: 'me', accessToken: 'AT' }, { db: fakeDb({ 'lineLinks/U1': { uid: 'other' } }), auth, fetchProfile },
    )).rejects.toThrow(/LINE_IN_USE/);
    await expect(linkLineAccount(
      { uid: 'me', accessToken: 'AT' }, { db: fakeDb({ 'users/me': { lineUserId: 'U9' } }), auth, fetchProfile },
    )).rejects.toThrow(/LINE_ALREADY_LINKED/);
  });

  it('does nothing for a LINE account or a bad token', async () => {
    await expect(linkLineAccount(
      { uid: 'line_U2', accessToken: 'AT' }, { db: fakeDb(), auth: fakeAuth(), fetchProfile },
    )).rejects.toThrow(/LINE_ALREADY_LINE_ACCOUNT/);
    const failing = vi.fn(async () => { throw new Error('401'); });
    await expect(linkLineAccount(
      { uid: 'me', accessToken: 'x' }, { db: fakeDb(), auth: fakeAuth({ me: {} }), fetchProfile: failing },
    )).rejects.toThrow(/LINE_TOKEN_INVALID/);
  });
});
