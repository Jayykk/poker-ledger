/**
 * Whether to come back to this page after signing in (the router guard saves
 * it, App.vue goes there). Rooms and events always; pages marked
 * `meta.returnAfterLogin` (opened from a shared link, or handed over from
 * LINE to the phone's browser) only while signed out, so visiting them
 * normally doesn't decide where a later sign-in lands.
 * @param {object} to Route being opened.
 * @param {boolean} signedIn
 * @returns {boolean}
 */
export function returnsAfterLogin(to, signedIn) {
  if (to.meta?.requiresAuth === false || to.path === '/login') return false;
  if (to.params?.gameId || to.params?.sessionId) return true;
  return !!to.meta?.returnAfterLogin && !signedIn;
}
