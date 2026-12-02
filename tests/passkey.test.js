import { describe, it, expect } from 'vitest';
import {
  passkeySupported, defaultPasskeyName, isPasskeyCancel, authErrorKey,
} from '../src/utils/passkey.js';
import { saveLineLinkIntent, takeLineLinkIntent, HANDOFF_TTL_MS } from '../src/utils/lineHandoff.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

const win = (over = {}) => ({
  isSecureContext: true,
  PublicKeyCredential: function PublicKeyCredential() {},
  navigator: { credentials: {} },
  ...over,
});

describe('passkeySupported', () => {
  it('needs WebAuthn in a secure page, outside the LINE app', () => {
    expect(passkeySupported({ win: win() })).toBe(true);
    expect(passkeySupported({ win: win(), inLineClient: true })).toBe(false);
    expect(passkeySupported({ win: win({ isSecureContext: false }) })).toBe(false);
    expect(passkeySupported({ win: win({ PublicKeyCredential: undefined }) })).toBe(false);
    expect(passkeySupported({ win: null })).toBe(false);
  });
});

describe('defaultPasskeyName', () => {
  const day = new Date(2026, 11, 2);
  it('names the device and the date', () => {
    expect(defaultPasskeyName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', day)).toBe('iPhone · 2026/12/02');
    expect(defaultPasskeyName('Mozilla/5.0 (Linux; Android 15; Pixel 9)', day)).toBe('Android · 2026/12/02');
    expect(defaultPasskeyName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', day)).toBe('Mac · 2026/12/02');
    expect(defaultPasskeyName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', day)).toBe('Windows · 2026/12/02');
    expect(defaultPasskeyName('', day)).toBe('Passkey · 2026/12/02');
  });
});

describe('isPasskeyCancel', () => {
  it('treats a closed passkey sheet as no error', () => {
    expect(isPasskeyCancel({ name: 'NotAllowedError' })).toBe(true);
    expect(isPasskeyCancel({ name: 'Error', cause: { name: 'AbortError' } })).toBe(true);
    expect(isPasskeyCancel({ code: 'ERROR_CEREMONY_ABORTED' })).toBe(true);
    expect(isPasskeyCancel(new Error('PASSKEY_NOT_VERIFIED'))).toBe(false);
  });
});

describe('authErrorKey', () => {
  it('maps server codes to messages', () => {
    expect(authErrorKey(new Error('PASSKEY_LAST_SIGN_IN'), 'x')).toBe('auth.passkeyLastSignIn');
    expect(authErrorKey({ message: 'LINE_HAS_ACCOUNT' }, 'x')).toBe('auth.lineHasAccount');
    expect(authErrorKey({ code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' }, 'x')).toBe('auth.passkeyExists');
    expect(authErrorKey(new Error('internal'), 'auth.passkeyLoginFailed')).toBe('auth.passkeyLoginFailed');
  });
});

describe('LINE link intent', () => {
  it('is read once, for 10 minutes', () => {
    const storage = memoryStorage();
    saveLineLinkIntent('me', storage, 1000);
    expect(takeLineLinkIntent(storage, 2000)).toBe('me');
    expect(takeLineLinkIntent(storage, 2000)).toBe(null);

    saveLineLinkIntent('me', storage, 1000);
    expect(takeLineLinkIntent(storage, 1000 + HANDOFF_TTL_MS + 1)).toBe(null);
    expect(storage.map.size).toBe(0);
  });
});
