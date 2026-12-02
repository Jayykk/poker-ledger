// Passkey (WebAuthn) helpers for the login page and the profile's sign-in
// methods. The ceremony itself runs through @simplewebauthn/browser; the
// server half is functions/src/handlers/passkeys.js.

/**
 * Whether this browser can use passkeys here. Not inside the LINE app's own
 * browser: its web view usually has no passkey support, and LINE login is
 * automatic there anyway.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.inLineClient] Running inside the LINE app.
 * @param {object} [opts.win] window (tests).
 * @return {boolean}
 */
export function passkeySupported({ inLineClient = false, win = globalThis.window } = {}) {
  if (inLineClient || !win) return false;
  if (!win.isSecureContext) return false;
  return typeof win.PublicKeyCredential === 'function' && !!win.navigator?.credentials;
}

/**
 * A label for a new passkey: the kind of device and the date
 * ("iPhone · 2026/12/02"), so the profile list tells them apart.
 *
 * @param {string} userAgent navigator.userAgent
 * @param {Date} [now]
 * @return {string}
 */
export function defaultPasskeyName(userAgent = '', now = new Date()) {
  const ua = String(userAgent);
  let device = 'Passkey';
  if (/iPhone/.test(ua)) device = 'iPhone';
  else if (/iPad/.test(ua)) device = 'iPad';
  else if (/Android/.test(ua)) device = 'Android';
  else if (/Macintosh|Mac OS X/.test(ua)) device = 'Mac';
  else if (/Windows/.test(ua)) device = 'Windows';
  else if (/CrOS/.test(ua)) device = 'Chromebook';
  else if (/Linux/.test(ua)) device = 'Linux';
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())}`;
  return `${device} · ${date}`;
}

/**
 * The user closed the passkey sheet (or it timed out): not an error to show.
 *
 * @param {*} err Error from startRegistration / startAuthentication.
 * @return {boolean}
 */
export function isPasskeyCancel(err) {
  const cancelled = (name) => name === 'NotAllowedError' || name === 'AbortError';
  return cancelled(err?.name) || cancelled(err?.cause?.name) ||
    err?.code === 'ERROR_CEREMONY_ABORTED';
}

// Callable error messages (functions/src/handlers/passkeys.js, lineAuth.js)
// → i18n keys under auth.*
const ERROR_KEYS = {
  PASSKEY_UNKNOWN: 'auth.passkeyUnknown',
  PASSKEY_EXISTS: 'auth.passkeyExists',
  PASSKEY_LIMIT: 'auth.passkeyLimit',
  PASSKEY_LAST_SIGN_IN: 'auth.passkeyLastSignIn',
  PASSKEY_CHALLENGE_EXPIRED: 'auth.passkeyExpired',
  PASSKEY_ORIGIN_NOT_ALLOWED: 'auth.passkeyOriginNotAllowed',
  LINE_HAS_ACCOUNT: 'auth.lineHasAccount',
  LINE_IN_USE: 'auth.lineInUse',
  LINE_ALREADY_LINKED: 'auth.lineAlreadyLinked',
  LINE_TOKEN_INVALID: 'auth.lineLinkFailed',
};

/**
 * The i18n key for a callable error, or the fallback.
 *
 * @param {*} err Error from httpsCallable (message carries the server code).
 * @param {string} fallback i18n key
 * @return {string}
 */
export function authErrorKey(err, fallback) {
  // This device already holds a passkey for the account (excludeCredentials).
  if (err?.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return ERROR_KEYS.PASSKEY_EXISTS;
  const message = String(err?.message || '');
  const code = Object.keys(ERROR_KEYS).find((k) => message.includes(k));
  return code ? ERROR_KEYS[code] : fallback;
}
