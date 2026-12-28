import { createApp } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import App from './App.vue';
import pinia from './store/index.js';
import i18n from './i18n/index.js';
import { useLiff } from './composables/useLiff.js';
import { useNotificationStore } from './store/modules/notification.js';
import './styles/main.css';
import './styles/themes/dark.css';
import './styles/themes/light.css';
import { buildThemeCss, applyTheme } from './utils/themes.js';
import { applyFxLite, isFxLite } from './utils/fx.js';
import { reportError, installHandledErrorReporting } from './utils/errorReport.js';
import { STORAGE_KEYS as THEME_STORAGE_KEYS } from './utils/constants.js';
import {
  takePendingPushTap, clearPendingPushTap, lookForPushPath, claimPushTap,
} from './utils/pushNav.js';
import { notePushEvent, flushPushTapLogs, PUSH_LOG_SETTLE_MS } from './utils/pushTapLog.js';

// Errors the app catches and logs go to the error-report issues too (and ones
// that couldn't be sent while offline are sent once back online)
installHandledErrorReporting();

// ── Color themes: every theme's variables, then the saved choice ─────
{
  const style = document.createElement('style');
  style.id = 'app-themes';
  style.textContent = buildThemeCss();
  document.head.appendChild(style);
  let saved = null;
  try { saved = localStorage.getItem(THEME_STORAGE_KEYS.THEME); } catch { /* private mode */ }
  applyTheme(saved);
  // 簡化特效: this device's choice for the 頭像框 effects
  applyFxLite(isFxLite(THEME_STORAGE_KEYS.FX_LITE));
}

// ── Service Worker registration with update detection ────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register(
        import.meta.env.BASE_URL + 'sw.js'
      );
      // Check for updates every 5 minutes. A check that can't reach sw.js
      // (offline, a flaky phone network, the app backgrounded) rejects; that's
      // harmless — the next check retries — so it's not an app error.
      setInterval(() => {
        if (!navigator.onLine) return;
        reg.update().catch((err) => console.warn('[SW] Update check failed:', err?.message || err));
      }, 5 * 60 * 1000);

      // Reload only after the user ACCEPTS the update. The old flow reloaded
      // on every controllerchange, which — combined with sw.js's former
      // skipWaiting + clients.claim — force-refreshed every open client the
      // moment a deploy landed (the "screen flashes after release" bug).
      let updateAccepted = false;
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!updateAccepted || refreshing) return;
        refreshing = true;
        window.location.reload();
      });

      const promptUpdate = (waitingWorker) => {
        if (!waitingWorker) return;
        // Prompt via the app's shared action notification. The store is given
        // its Pinia: an update already waiting is prompted on 'load', which can
        // come before app.use(pinia) (a LIFF link waits on liff.init() first),
        // and useStore() without an active Pinia threw "reading '_s'". The
        // prompt shows once the app mounts.
        try {
          useNotificationStore(pinia).addActionNotification({
            type: 'custom',
            title: '有新版本可用',
            message: '是否立即更新？',
            onConfirm: () => {
              updateAccepted = true;
              waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            },
          });
        } catch (e) {
          console.error('[SW] Update prompt failed:', e);
        }
      };

      // An update may already be waiting from a previous visit.
      promptUpdate(reg.waiting);

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          // 'installed' with an existing controller = an update is waiting
          // for consent (without a controller it's the very first install).
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            promptUpdate(newWorker);
          }
        });
      });
    } catch (err) {
      console.error('[SW] Registration failed:', err);
    }
  });
}

// ── LIFF deep-link → hash-route redirect ────────────────────────────
// GitHub Pages doesn't support SPA rewrites. LIFF links carry the page as
// liff.line.me/ID/?__path=game%2Fabc123 (LIFF redirects to
// /poker-ledger/?__path=…); older links (liff.line.me/ID/game/abc123) get a
// 404.html that redirects to the same ?__path= form. We pick that up here
// and convert it into a proper hash route: /poker-ledger/#/game/abc123.
// Also handles the direct-pathname case (e.g. Firebase Hosting).
(function liffPathRedirect() {
  const base = import.meta.env.BASE_URL || '/'; // '/poker-ledger/'
  const { pathname, search, hash } = window.location;

  // Case 1: ?__path= — from a LIFF link (utils/liffLink.js) or 404.html.
  // Rewritten in place: the router isn't created yet, so no reload is needed.
  const params = new URLSearchParams(search);
  const pathFromQuery = params.get('__path');
  if (pathFromQuery) {
    params.delete('__path');
    const remaining = params.toString();
    // The page may carry its own query (daily-report?start=…)
    const qs = remaining ? `${pathFromQuery.includes('?') ? '&' : '?'}${remaining}` : '';
    // Query params must be INSIDE the hash for Vue Router (hash history) to read them
    history.replaceState(null, '', `${base}#/${pathFromQuery}${qs}`);
    return;
  }

  // Case 2: Direct pathname (e.g. Firebase Hosting rewrite to index.html)
  if (pathname.startsWith(base) && pathname !== base) {
    const subPath = pathname.slice(base.length).replace(/^\/+/, '');
    if (subPath && !hash) {
      window.location.replace(`${base}#/${subPath}${search}`);
      throw new Error('LIFF_REDIRECT');
    }
  }
})();

// Import views
import { useAuthStore } from './store/modules/auth.js';
import { returnsAfterLogin } from './utils/loginReturn.js';
import LoginView from './views/LoginView.vue';
import LobbyView from './views/LobbyView.vue';
import GameView from './views/GameView.vue';
import ReportView from './views/ReportView.vue';
import ProfileView from './views/ProfileView.vue';
import TitlesView from './views/TitlesView.vue';
import FriendsView from './views/FriendsView.vue';
import DailyReportView from './views/DailyReportView.vue';
import YearReviewView from './views/YearReviewView.vue';
import TournamentClockView from './views/TournamentClockView.vue';
import BlindStructuresView from './views/BlindStructuresView.vue';
import BlindStructureSetupView from './views/BlindStructureSetupView.vue';
import TableTemplatesView from './views/TableTemplatesView.vue';
import TableTemplateSetupView from './views/TableTemplateSetupView.vue';
import MysteryDrawView from './views/MysteryDrawView.vue';
import TimeBankView from './views/TimeBankView.vue';
import DealerClockView from './views/DealerClockView.vue';
import DealerClockDemoView from './views/DealerClockDemoView.vue';
import TournamentGameView from './views/TournamentGameView.vue';
import SessionView from './views/SessionView.vue';
import SessionSetupView from './views/SessionSetupView.vue';
import SessionHistoryView from './views/SessionHistoryView.vue';
import TableManagementView from './views/admin/TableManagementView.vue';
import CashTableEditView from './views/admin/CashTableEditView.vue';
import TournamentEditView from './views/admin/TournamentEditView.vue';
import { logger } from "./utils/logger.js";

// ── Async bootstrap ─────────────────────────────────────────────────
// Must be async so we can await LIFF token processing BEFORE Vue Router
// reads the hash. Without this, LIFF auth callback tokens in the hash
// (#/access_token=...) get interpreted as a Vue route and break routing.
(async function bootstrap() {
  const { initLiff } = useLiff();

  // LIFF external-browser auth callback: LINE puts tokens in the hash.
  // We must let LIFF SDK process them BEFORE creating the router,
  // otherwise Vue Router sees "#/access_token=..." as a route path.
  if (/[#&]access_token=/.test(window.location.hash)) {
    logger.debug('[LIFF] Auth tokens detected in hash, processing...');
    try {
      await initLiff();
    } catch (e) {
      console.error('[LIFF] Token processing failed:', e);
    }
    // LIFF has read the tokens. Clean the hash for Vue Router.
    history.replaceState(null, '',
      window.location.pathname + window.location.search + '#/');
  }

  // Opened from a LIFF link that names a page (?liff.state=…): liff.init()
  // reloads into that page, so run it now rather than booting the whole app
  // for a page about to be replaced. Capped in case LIFF stalls.
  let bootPushTap = null;
  if (new URLSearchParams(window.location.search).has('liff.state')) {
    await Promise.race([
      initLiff().catch(() => {}),
      new Promise((r) => setTimeout(r, 5000)),
    ]);
  } else {
    // Started by a tapped push (sw.js left its page): start on that page, even
    // if this window was opened at the start page instead of the push's URL
    bootPushTap = await takePendingPushTap();
    notePushEvent('boot', { took: bootPushTap?.path || '', search: window.location.search.slice(0, 120) });
    if (bootPushTap) {
      claimPushTap(bootPushTap.at); // moved for: a look that also read it does not move again
      history.replaceState(null, '', `${import.meta.env.BASE_URL || '/'}#${bootPushTap.path}`);
    }
  }

  // Create router (hash is now clean)
  const router = createRouter({
    history: createWebHashHistory(import.meta.env.BASE_URL),
    // Without this the window keeps the previous page's scroll offset: e.g.
    // opening 限時賽設定 from the lobby's Tools section (bottom of the page)
    // landed the form scrolled past its first field. New pages start at the
    // top; back / forward restores where you were.
    scrollBehavior(to, from, savedPosition) {
      if (savedPosition) return savedPosition;
      // Only the query changed (a dialog such as the 稱號圖鑑 detail opening,
      // a tab): stay where the page is
      if (to.path === from.path) return false;
      return { top: 0 };
    },
    routes: [
      { path: '/', redirect: '/login' },
      { path: '/login', name: 'Login', component: LoginView, meta: { requiresAuth: false } },
      { path: '/lobby', name: 'Lobby', component: LobbyView, meta: { requiresAuth: true } },
      { path: '/game', name: 'Game', component: GameView, meta: { requiresAuth: true } },
      { path: '/game/:gameId', name: 'GameDirect', component: GameView, meta: { requiresAuth: true } },
      { path: '/report', name: 'Report', component: ReportView, meta: { requiresAuth: true, returnAfterLogin: true } },
      { path: '/report/:gameId', name: 'ReportDetail', component: ReportView, meta: { requiresAuth: true } },
      { path: '/daily-report', name: 'DailyReport', component: DailyReportView, meta: { requiresAuth: true } },
      { path: '/year-review/:year?', name: 'YearReview', component: YearReviewView, meta: { requiresAuth: true, returnAfterLogin: true } },
      { path: '/profile', name: 'Profile', component: ProfileView, meta: { requiresAuth: true } },
      // 稱號圖鑑
      { path: '/titles', name: 'Titles', component: TitlesView, meta: { requiresAuth: true } },
      { path: '/friends', name: 'Friends', component: FriendsView, meta: { requiresAuth: true } },
      // 線上德撲已下架：舊的邀請連結／書籤回到大廳
      { path: '/poker-lobby', redirect: '/lobby' },
      { path: '/poker-game/:gameId', redirect: '/lobby' },
      // 賽制設定 = blind-structure library; 開桌範本 = table templates
      { path: '/structures', name: 'BlindStructures', component: BlindStructuresView, meta: { requiresAuth: true } },
      { path: '/structure-setup', name: 'StructureSetup', component: BlindStructureSetupView, meta: { requiresAuth: true } },
      { path: '/structure-setup/:structureId', name: 'StructureSetupEdit', component: BlindStructureSetupView, meta: { requiresAuth: true } },
      { path: '/templates', name: 'TableTemplates', component: TableTemplatesView, meta: { requiresAuth: true } },
      { path: '/template-setup', name: 'TemplateSetup', component: TableTemplateSetupView, meta: { requiresAuth: true } },
      { path: '/template-setup/:templateId', name: 'TemplateSetupEdit', component: TableTemplateSetupView, meta: { requiresAuth: true } },
      // 神秘賞金抽獎 (from the room or the clock, any time)
      { path: '/mystery-draw/:gameId', name: 'MysteryDraw', component: MysteryDrawView, meta: { requiresAuth: true } },
      // Old preset pages (bookmarks, shared 賽制 links) → their new homes
      { path: '/tournament-presets', redirect: '/structures' },
      {
        path: '/tournament-setup',
        redirect: (to) => {
          if (to.query.preset) return { path: '/template-setup', query: { kind: 'tournament', preset: to.query.preset } };
          if (to.query.template) return { path: '/template-setup', query: { kind: 'tournament', builtin: `builtin:${to.query.template}` } };
          return '/structure-setup';
        },
      },
      { path: '/tournament-setup/:presetId', redirect: (to) => ({ path: `/structure-setup/${to.params.presetId}`, query: { source: 'tournamentPresets' } }) },
      { path: '/cash-presets', redirect: { path: '/templates', query: { kind: 'cash' } } },
      { path: '/cash-preset-setup', redirect: { path: '/template-setup', query: { kind: 'cash' } } },
      { path: '/cash-preset-setup/:presetId', redirect: (to) => ({ path: `/template-setup/${to.params.presetId}`, query: { source: 'cashPresets' } }) },
      { path: '/tournament-clock/:sessionId', name: 'TournamentClock', component: TournamentClockView, meta: { requiresAuth: true } },
      { path: '/time-bank/:sessionId', name: 'TimeBank', component: TimeBankView, meta: { requiresAuth: true } },
      { path: '/tournament-game', name: 'TournamentGame', component: TournamentGameView, meta: { requiresAuth: true } },
      { path: '/tournament-game/:gameId', name: 'TournamentGameDirect', component: TournamentGameView, meta: { requiresAuth: true } },
      { path: '/dealer-clock-demo', name: 'DealerClockDemo', component: DealerClockDemoView, meta: { requiresAuth: false } },
      { path: '/dealer-clock/:sessionId', name: 'DealerClock', component: DealerClockView, meta: { requiresAuth: false } },
      { path: '/session-setup', name: 'SessionSetup', component: SessionSetupView, meta: { requiresAuth: true } },
      { path: '/session-setup/:sessionId', name: 'SessionSetupEdit', component: SessionSetupView, meta: { requiresAuth: true } },
      { path: '/session/:sessionId', name: 'Session', component: SessionView, meta: { requiresAuth: true } },
      { path: '/session-history', name: 'SessionHistory', component: SessionHistoryView, meta: { requiresAuth: true } },
      { path: '/admin/tables', name: 'AdminTables', component: TableManagementView, meta: { requiresAuth: true } },
      { path: '/admin/cash/:gameId', name: 'AdminCashEdit', component: CashTableEditView, meta: { requiresAuth: true } },
      { path: '/admin/tournament/:sessionId', name: 'AdminTournamentEdit', component: TournamentEditView, meta: { requiresAuth: true } }
    ]
  });

  // Navigation guard: store intended path for post-login redirect
  router.beforeEach((to, from, next) => {
    if (returnsAfterLogin(to, useAuthStore(pinia).isAuthenticated)) {
      sessionStorage.setItem('liff_redirect', to.fullPath);
    }
    next();
  });

  // Create and mount app
  const app = createApp(App);

  app.use(pinia);
  app.use(i18n);
  app.use(router);

  // 推播點擊紀錄 (utils/pushTapLog.js): a tap's sw + page timeline goes up
  // once it has settled; also on start, for taps the app never noticed
  let tapLogTimer = null;
  const flushTapLogsSoon = (ms = PUSH_LOG_SETTLE_MS + 1500) => {
    clearTimeout(tapLogTimer);
    tapLogTimer = setTimeout(() => {
      import('./firebase-init.js')
        .then(({ auth }) => flushPushTapLogs({ uid: auth.currentUser?.uid }))
        .catch(() => {});
    }, ms);
  };
  const goToPushPage = (path, via) => {
    notePushEvent('go', { path, via, from: router.currentRoute.value?.fullPath || '' });
    router.push(path).then(
      () => notePushEvent('went', { route: router.currentRoute.value?.fullPath || '' }),
      (err) => notePushEvent('go-failed', { error: String(err) }),
    );
    flushTapLogsSoon();
  };
  flushTapLogsSoon(15000);
  // Where a push's page taken on start actually landed (the router may redirect)
  if (bootPushTap) {
    router.isReady().then(
      () => notePushEvent('went', { route: router.currentRoute.value?.fullPath || '', via: 'boot' }),
      (err) => notePushEvent('go-failed', { error: String(err), via: 'boot' }),
    );
  }

  // A push tapped while the app is open: sw.js asks it to go to the push's page
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      const path = event.data?.type === 'PUSH_NAVIGATE' ? String(event.data.path || '') : '';
      if (!path.startsWith('/')) return;
      notePushEvent('message', { path, tapAt: Number(event.data.at) || 0, vis: document.visibilityState });
      // Handled here: the copy sw.js also left for this tap must not move the
      // app again later. A newer tap's copy is left alone, and this older
      // message moves nothing (that tap's own hand-off will)
      clearPendingPushTap(event.data.at).catch(() => false).then((newerWaiting) => {
        if (newerWaiting || !claimPushTap(event.data.at)) {
          // a newer tap is waiting, or this one already moved the app (a look)
          notePushEvent('skip', { path, why: newerWaiting ? 'newer' : 'handled' });
          return;
        }
        goToPushPage(path, 'message');
      });
    });
    // addEventListener (unlike onmessage) leaves the sw's messages queued
    // until the page has loaded in some browsers: deliver them from now on
    try { navigator.serviceWorker.startMessages(); } catch { /* not supported */ }
  }
  // …and when the message never arrived (iOS can bring a backgrounded app to
  // the front without it), the page sw.js left is taken on coming back. Looked
  // for a few times: the app is back before sw.js has finished saving it.
  const lookOnReturn = (event) => {
    if (document.visibilityState !== 'visible') {
      notePushEvent('hide');
      return;
    }
    notePushEvent('return', { via: event?.type || '' });
    lookForPushPath((path) => goToPushPage(path, 'look'), {
      take: async () => {
        const tap = await takePendingPushTap();
        notePushEvent('look', { found: tap?.path || '' });
        return tap;
      },
      skipped: (path) => notePushEvent('skip', { path, why: 'handled' }),
    });
    flushTapLogsSoon();
  };
  document.addEventListener('visibilitychange', lookOnReturn);
  window.addEventListener('pageshow', lookOnReturn);
  window.addEventListener('focus', lookOnReturn);

  // ── Global error handling ─────────────────────────────────────────
  // Render/lifecycle errors and unhandled promise rejections previously
  // vanished into the console; surface them with a toast so users aren't
  // stuck on a silently-broken screen, and keep the full error in the log.
  const reportGlobalError = (err, context) => {
    // Report first: the log line below goes through console.error, which
    // reports too, and the first report wins (it keeps this context)
    reportError(err, context);
    logger.error(`[global:${context}]`, err);
    try {
      useNotificationStore().error(
        i18n.global.t('common.unexpectedError'),
        5000
      );
    } catch (notifyErr) {
      // Pinia/notification not ready (very early failure) — log only.
      logger.error('[global] toast failed:', notifyErr);
    }
  };

  app.config.errorHandler = (err, _instance, info) => {
    reportGlobalError(err, `vue:${info}`);
  };

  window.addEventListener('unhandledrejection', (event) => {
    reportGlobalError(event.reason, 'unhandledrejection');
  });

  // Errors outside Vue (e.g. inside a library's animation frame) — reported
  // without a toast, the screen usually keeps working
  window.addEventListener('error', (event) => {
    if (event.error || event.message) reportError(event.error || event.message, 'window:error');
  });

  app.mount('#app');

  // Initialize LIFF for non-callback cases (skips if already done above)
  initLiff().catch(() => {});
})();
