import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

// Auth store passkey actions: sign up removes the new guest only when no
// passkey was stored; a guest adding a passkey signs in again as a non-guest.
const fb = vi.hoisted(() => ({
  auth: { currentUser: null },
  calls: {},
  signInWithCustomToken: null,
}));

vi.mock('../src/firebase-init.js', () => ({ auth: fb.auth, db: {}, functions: {} }));
vi.mock('../src/utils/webPush.js', () => ({ disablePush: async () => {} }));
vi.mock('firebase/firestore', () => ({ doc: () => ({}), setDoc: async () => {} }));
vi.mock('firebase/functions', () => ({
  httpsCallable: (_f, name) => async (data) => ({ data: await fb.calls[name](data) }),
}));
vi.mock('@simplewebauthn/browser', () => ({
  startRegistration: vi.fn(async () => ({ id: 'CRED' })),
  startAuthentication: vi.fn(async () => ({ id: 'CRED' })),
}));
vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signInAnonymously: vi.fn(async () => {
    fb.auth.currentUser = { uid: 'guest', isAnonymous: true, reload: async () => {} };
  }),
  signInWithCustomToken: vi.fn(async (_a, token) => {
    if (fb.signInWithCustomToken) return fb.signInWithCustomToken(token);
    fb.auth.currentUser = { uid: token.replace('token:', ''), isAnonymous: false, reload: async () => {} };
  }),
  signOut: vi.fn(async () => { fb.auth.currentUser = null; }),
  updateProfile: vi.fn(async () => {}),
  onAuthStateChanged: vi.fn(),
  EmailAuthProvider: {},
  linkWithCredential: vi.fn(),
  deleteUser: vi.fn(async () => { fb.auth.currentUser = null; }),
}));

const { deleteUser } = await import('firebase/auth');
const { startRegistration } = await import('@simplewebauthn/browser');
const { useAuthStore } = await import('../src/store/modules/auth.js');

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  fb.auth.currentUser = null;
  fb.signInWithCustomToken = null;
  fb.calls = {
    passkeyRegisterOptions: async () => ({ challengeId: 'C', options: {} }),
    passkeyRegisterVerify: async () => ({ passkey: { id: 'CRED' }, customToken: 'token:guest' }),
  };
});

describe('signUpWithPasskey', () => {
  it('ends signed in as a non-guest with the passkey', async () => {
    const store = useAuthStore();
    await store.signUpWithPasskey('Ann', 'iPhone');
    expect(store.user).toMatchObject({ uid: 'guest', isAnonymous: false });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('removes the new guest when the passkey sheet is closed', async () => {
    startRegistration.mockRejectedValueOnce(Object.assign(new Error('closed'), { name: 'NotAllowedError' }));
    const store = useAuthStore();
    await expect(store.signUpWithPasskey('Ann', 'iPhone')).rejects.toThrow('closed');
    expect(deleteUser).toHaveBeenCalled();
    expect(store.user).toBe(null);
  });

  it('keeps the account once the server holds the passkey', async () => {
    fb.signInWithCustomToken = async () => { throw new Error('network'); };
    const store = useAuthStore();
    await expect(store.signUpWithPasskey('Ann', 'iPhone')).rejects.toThrow('network');
    expect(deleteUser).not.toHaveBeenCalled();
  });
});

describe('addPasskey', () => {
  it('signs a guest in again so it stops being a guest', async () => {
    fb.auth.currentUser = { uid: 'guest', isAnonymous: true, reload: async () => {} };
    const store = useAuthStore();
    await store.addPasskey('iPhone');
    expect(store.user).toMatchObject({ uid: 'guest', isAnonymous: false });
  });

  it('only reloads an account that is not a guest', async () => {
    const reload = vi.fn(async () => {});
    fb.auth.currentUser = { uid: 'line_U1', isAnonymous: false, reload };
    fb.calls.passkeyRegisterVerify = async () => ({ passkey: { id: 'CRED' }, customToken: 'token:line_U1' });
    const store = useAuthStore();
    await store.addPasskey('iPhone');
    expect(reload).toHaveBeenCalled();
  });
});

describe('claimLineLinkHandoff', () => {
  it('reports the binding even if signing in again here fails', async () => {
    fb.auth.currentUser = { uid: 'guest', isAnonymous: true, reload: async () => {} };
    fb.calls.claimLineLoginHandoff = async () => ({ status: 'ok', customToken: 'token:guest' });
    fb.signInWithCustomToken = async () => { throw new Error('network'); };
    const store = useAuthStore();
    expect(await store.claimLineLinkHandoff({ state: 's', codeVerifier: 'v' })).toBe('ok');
  });

  it('passes a refusal code through', async () => {
    fb.calls.claimLineLoginHandoff = async () => { throw new Error('LINE_HAS_ACCOUNT'); };
    const store = useAuthStore();
    expect(await store.claimLineLinkHandoff({ state: 's', codeVerifier: 'v' })).toBe('LINE_HAS_ACCOUNT');
  });
});
