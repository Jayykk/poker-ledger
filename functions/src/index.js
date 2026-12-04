/**
 * Firebase Cloud Functions for Poker Ledger
 * Main entry point: settlement, history projection, titles, LINE login
 */

import { initializeApp } from 'firebase-admin/app';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onCall, HttpsError, onRequest } from 'firebase-functions/v2/https';
import { onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { FUNCTIONS_REGION } from './utils/config.js';
import { FIRESTORE_DATABASE_ID } from './utils/db.js';
import { getAuth } from 'firebase-admin/auth';
import {
  lineLogin as lineLoginHandler,
  linkLineAccount as linkLineAccountHandler,
} from './handlers/lineAuth.js';
import {
  startPasskeyRegistration,
  finishPasskeyRegistration,
  startPasskeyLogin,
  finishPasskeyLogin,
  listPasskeys as listPasskeysHandler,
  deletePasskey as deletePasskeyHandler,
} from './handlers/passkeys.js';
import {
  handleLineLoginCallback,
  claimLineLoginHandoff as claimLineLoginHandoffHandler,
} from './handlers/lineLoginHandoff.js';
import {
  recordBuyIn as recordBuyInHandler,
  undoBuyIn as undoBuyInHandler,
  getTransactionLog as getTransactionLogHandler,
} from './handlers/transaction.js';
import {
  assertCanManageCompletedGame,
  recordProjectionError,
  shouldSyncCompletedGame,
  syncCompletedGameHistoryProjection,
} from './handlers/gameHistoryProjection.js';
import { getFirestore } from './utils/db.js';
import {
  settleTournamentDeal as settleTournamentDealHandler,
  settleTournamentGame as settleTournamentGameHandler,
} from './handlers/tournamentSettlement.js';
import { settleCashGame as settleCashGameHandler } from './handlers/cashSettlement.js';
import { reportClientError as reportClientErrorHandler } from './handlers/clientErrors.js';
import { setTitlePrefs as setTitlePrefsHandler, syncPublicProfile } from './handlers/userTitles.js';
import { refreshGameHandEvents } from './handlers/gameHandEvents.js';
import {
  notifyDrawOpen, notifyExpenseTagged, notifyInvited, notifyKnockouts, notifyTablesOpened,
} from './handlers/push.js';
import { editorOf } from './utils/pushEvents.js';

// Initialize Firebase Admin
initializeApp();

// Deploy every function to FUNCTIONS_REGION (asia-east1 / Taiwan) by default.
// Individual triggers can still override per-function, but all share this region.
setGlobalOptions({ region: FUNCTIONS_REGION });

export const settleCashGame = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required');
  const { gameId, exchangeRate, cashDecimals } = request.data || {};
  if (!gameId) throw new HttpsError('invalid-argument', 'Missing gameId');
  return settleCashGameHandler({
    gameId, callerUid: request.auth.uid, exchangeRate, cashDecimals, db: getFirestore(),
  });
});

export const settleTournamentGame = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required');
  const gameId = request.data?.gameId;
  if (!gameId) throw new HttpsError('invalid-argument', 'Missing gameId');
  return settleTournamentGameHandler({ gameId, callerUid: request.auth.uid, db: getFirestore() });
});

export const settleTournamentDeal = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required');
  const { gameId, deal } = request.data || {};
  if (!gameId || !deal) throw new HttpsError('invalid-argument', 'Missing gameId or deal');
  return settleTournamentDealHandler({
    gameId, callerUid: request.auth.uid, deal, db: getFirestore(),
  });
});

// ============================================
// LINE Integration Endpoints
// ============================================

/**
 * LINE Login — verify LINE access token and return Firebase Custom Token
 */
export const lineLogin = onCall(async (request) => {
  try {
    const { accessToken } = request.data;
    const result = await lineLoginHandler(accessToken);
    return result;
  } catch (error) {
    console.error('Error in lineLogin:', error);
    throw new HttpsError('internal', error.message);
  }
});

/**
 * LINE Login redirect target for the home-screen app hand-off: parks the
 * authorization code and asks the user to confirm (see lineLoginHandoff.js).
 */
export const lineLoginCallback = onRequest(async (req, res) => {
  try {
    await handleLineLoginCallback(req, res, { db: getFirestore() });
  } catch (error) {
    console.error('Error in lineLoginCallback:', error);
    res.status(500).send('Internal error');
  }
});

/**
 * Home-screen app polls this after starting LINE Login; returns a Firebase
 * custom token once the hand-off is confirmed.
 */
export const claimLineLoginHandoff = onCall(async (request) => {
  const { state, codeVerifier, mode } = request.data || {};
  try {
    return await claimLineLoginHandoffHandler(
      { state, codeVerifier, mode: mode === 'link' ? 'link' : 'login', uid: request.auth?.uid || null },
      { db: getFirestore() },
    );
  } catch (error) {
    console.error('Error in claimLineLoginHandoff:', error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', error.message);
  }
});

/**
 * Bind a LINE account (LIFF access token) to the signed-in account, so LINE
 * login opens it (see lineAuth.js).
 */
export const linkLineAccount = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required');
  try {
    return await linkLineAccountHandler({
      uid: request.auth.uid, accessToken: request.data?.accessToken,
    });
  } catch (error) {
    console.error('Error in linkLineAccount:', error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', error.message);
  }
});

// ============================================
// Passkeys (WebAuthn) — see handlers/passkeys.js
// ============================================

/**
 * Wrap a passkey handler: pass the caller's origin (passkeys are bound to the
 * site) and keep HttpsError codes for the app, logging anything else.
 * @param {string} name Function name for logs
 * @param {Function} fn (request, origin) → result
 * @return {Function} onCall handler
 */
const passkeyCall = (name, fn) => onCall(async (request) => {
  try {
    return await fn(request, request.rawRequest?.headers?.origin);
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error(`Error in ${name}:`, error);
    throw new HttpsError('internal', error.message);
  }
});

const requireUid = (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required');
  return request.auth.uid;
};

export const passkeyRegisterOptions = passkeyCall('passkeyRegisterOptions', (request, origin) =>
  startPasskeyRegistration(
    { uid: requireUid(request), origin },
    { db: getFirestore(), auth: getAuth() },
  ));

export const passkeyRegisterVerify = passkeyCall('passkeyRegisterVerify', (request, origin) => {
  const { challengeId, response, name } = request.data || {};
  return finishPasskeyRegistration(
    { uid: requireUid(request), origin, challengeId, response, name },
    { db: getFirestore(), auth: getAuth() },
  );
});

export const passkeyLoginOptions = passkeyCall('passkeyLoginOptions', (request, origin) =>
  startPasskeyLogin({ origin }, { db: getFirestore() }));

export const passkeyLoginVerify = passkeyCall('passkeyLoginVerify', (request, origin) => {
  const { challengeId, response } = request.data || {};
  return finishPasskeyLogin(
    { origin, challengeId, response },
    { db: getFirestore(), auth: getAuth() },
  );
});

export const listPasskeys = passkeyCall('listPasskeys', (request) =>
  listPasskeysHandler({ uid: requireUid(request) }, { db: getFirestore() }));

export const deletePasskey = passkeyCall('deletePasskey', (request) =>
  deletePasskeyHandler(
    { uid: requireUid(request), id: request.data?.id },
    { db: getFirestore(), auth: getAuth() },
  ));

/**
 * The app's uncaught errors → one GitHub issue per kind of error (private
 * repo), see handlers/clientErrors.js. Signed-out reports count but file
 * nothing new, so only people using the app can open issues.
 */
export const reportClientError = onCall(async (request) => {
  try {
    const uid = request.auth?.uid || null;
    const env = uid ? process.env : { ...process.env, ERRORS_GITHUB_TOKEN: '' };
    return await reportClientErrorHandler(request.data || {}, { db: getFirestore(), uid, env });
  } catch (error) {
    console.error('Error in reportClientError:', error);
    return { ok: false };
  }
});

/**
 * 稱號: display mode (off / auto / pick), the picked title (must be unlocked),
 * the 頭像框 (auto or an earned frame) and the in-room titles toggle.
 * userTitles is server-written only, so the
 * profile page saves through here; returns the prefs and resolved display.
 */
export const setTitlePrefs = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required');
  return setTitlePrefsHandler(getFirestore(), request.auth.uid, request.data || {});
});

// ============================================
// Transaction Endpoints (Buy-in Audit Trail)
// ============================================

/**
 * Record a buy-in transaction (with "who did it for whom")
 */
export const recordBuyInTx = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated');
  }

  try {
    const { gameId, targetId, targetUid, targetName, amount, type } = request.data;
    const actionUid = request.auth.uid;
    const actionName = request.auth.token.name || 'Player';

    const result = await recordBuyInHandler(
      { gameId, targetId, targetUid, targetName, amount, type },
      actionUid,
      actionName,
    );
    return { success: true, ...result };
  } catch (error) {
    console.error('Error recording buy-in:', error);
    throw new HttpsError('internal', error.message);
  }
});

/**
 * Undo a buy-in transaction
 */
export const undoBuyInTx = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated');
  }

  try {
    const { txId } = request.data;
    const callerUid = request.auth.uid;
    const callerName = request.auth.token.name || 'Player';

    const result = await undoBuyInHandler(txId, callerUid, callerName);
    return { success: true, ...result };
  } catch (error) {
    console.error('Error undoing buy-in:', error);
    throw new HttpsError('internal', error.message);
  }
});

/**
 * Get transaction log for a game
 */
export const getTransactionLog = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'User must be authenticated');
  }

  try {
    const { gameId } = request.data;
    const log = await getTransactionLogHandler(gameId);
    return { success: true, transactions: log };
  } catch (error) {
    console.error('Error getting transaction log:', error);
    throw new HttpsError('internal', error.message);
  }
});

export const syncCompletedGameHistory = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required');
  }

  const { gameId, syncToken } = request.data || {};
  if (!gameId) {
    throw new HttpsError('invalid-argument', 'Missing gameId');
  }

  try {
    const result = await syncCompletedGameHistoryProjection(gameId, {
      authUid: request.auth.uid,
      assertPermission: assertCanManageCompletedGame,
      syncToken,
    });

    return {
      success: true,
      result,
    };
  } catch (error) {
    console.error('syncCompletedGameHistory callable failed:', gameId, error);
    await recordProjectionError(gameId, error);
    throw error;
  }
});

// A new LINE photo / name reaches userTitles (what every name in the app
// reads) right away, not only after the user's next game
export const onUserProfileWrite = onDocumentWritten({ document: 'users/{uid}', database: FIRESTORE_DATABASE_ID }, async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after.exists ? event.data.after.data() : null;
  try {
    await syncPublicProfile(getFirestore(), event.params.uid, before, after);
  } catch (error) {
    console.error('onUserProfileWrite failed:', event.params.uid, error);
  }
});

// 補記手牌: a hand added / changed / removed after a game finished brings the
// players' hand titles up to date (active games: the projection counts their
// hands at completion). Logged, never thrown.
export const onGameHandWrite = onDocumentWritten({ document: 'games/{gameId}/hands/{handId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
  const { gameId, handId } = event.params;
  try {
    const result = await refreshGameHandEvents(getFirestore(), gameId);
    if (result.written.length) {
      console.log('onGameHandWrite: hand events updated', gameId, handId, result);
    }
  } catch (error) {
    console.error('onGameHandWrite failed:', gameId, handId, error);
  }
});

export const onCompletedGameProjectionUpdate = onDocumentUpdated({ document: 'games/{gameId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
  const beforeGame = event.data.before.exists ? event.data.before.data() : null;
  const afterGame = event.data.after.exists ? event.data.after.data() : null;
  const { gameId } = event.params;

  if (!shouldSyncCompletedGame(beforeGame, afterGame)) {
    return;
  }

  try {
    await syncCompletedGameHistoryProjection(gameId, {
      beforeGame,
      afterGame,
    });
  } catch (error) {
    console.error('onCompletedGameProjectionUpdate failed:', gameId, error);
    await recordProjectionError(gameId, error);
    throw error;
  }
});

// ── 推播 (handlers/push.js) ─────────────────────────────────────────
// Each push trigger logs and swallows its errors: a push is a nicety, and a
// thrown error would retry the trigger (and could push twice). A redelivered
// event (at-least-once) is caught by its event.id (sendPush).
const data = (snap) => (snap?.exists ? snap.data() : null);

// 活動轉房間: a period of an event got its table → its players
// 活動邀請: 牌友 newly put on its invitedUids → them
export const onSessionPush = onDocumentUpdated({ document: 'sessions/{sessionId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
  const { sessionId } = event.params;
  try {
    const result = await notifyTablesOpened(getFirestore(), {
      sessionId,
      before: data(event.data?.before),
      after: data(event.data?.after),
      actorUid: editorOf(data(event.data?.after)),
    }, { eventId: event.id });
    if (result.sent || result.failed) console.log('onSessionPush', sessionId, result);
  } catch (error) {
    console.error('onSessionPush failed:', sessionId, error);
  }
  // 活動邀請: its own claim on the event id (the table push above may have
  // claimed the plain one)
  try {
    const result = await notifyInvited(getFirestore(), {
      sessionId,
      before: data(event.data?.before),
      after: data(event.data?.after),
    }, { eventId: `${event.id}-invite` });
    if (result.sent || result.failed) console.log('onSessionPush invite', sessionId, result);
  } catch (error) {
    console.error('onSessionPush invite failed:', sessionId, error);
  }
});

// 代墊: an expense tags new people → them
export const onExpensePush = onDocumentWritten({ document: 'sessions/{sessionId}/expenses/{expenseId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
  const { sessionId, expenseId } = event.params;
  try {
    const result = await notifyExpenseTagged(getFirestore(), {
      sessionId,
      expenseId,
      before: data(event.data?.before),
      after: data(event.data?.after),
      actorUid: editorOf(data(event.data?.after)),
    }, { eventId: event.id });
    if (result.sent || result.failed) console.log('onExpensePush', sessionId, expenseId, result);
  } catch (error) {
    console.error('onExpensePush failed:', sessionId, expenseId, error);
  }
});

// 賞金賽: a knockout (KO / PKO bounty, a mystery draw earned) → the eliminators
export const onGameKnockoutPush = onDocumentUpdated({ document: 'games/{gameId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
  const { gameId } = event.params;
  const after = data(event.data?.after);
  if (after?.type !== 'tournament' || !after?.bounty) return;
  try {
    const result = await notifyKnockouts(getFirestore(), { gameId, before: data(event.data?.before), after }, { eventId: event.id });
    if (result.sent || result.failed) console.log('onGameKnockoutPush', gameId, result);
  } catch (error) {
    console.error('onGameKnockoutPush failed:', gameId, error);
  }
});

// 神秘賞金: the draw stage opened → everyone holding draws
export const onDrawStagePush = onDocumentUpdated({ document: 'tournamentSessions/{sessionId}', database: FIRESTORE_DATABASE_ID }, async (event) => {
  const { sessionId } = event.params;
  try {
    const result = await notifyDrawOpen(getFirestore(), {
      before: data(event.data?.before),
      after: data(event.data?.after),
    }, { eventId: event.id });
    if (result.sent || result.failed) console.log('onDrawStagePush', sessionId, result);
  } catch (error) {
    console.error('onDrawStagePush failed:', sessionId, error);
  }
});
