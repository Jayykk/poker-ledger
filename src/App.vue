<template>
  <div
    id="app"
    class="relative min-h-screen flex flex-col"
    :class="{ 'liff-mode': isLiffMode }"
  >
    <!-- Global loading overlay -->
    <LoadingSpinner v-if="globalLoading" fullScreen :text="loadingText" />
    
    <!-- Initial loading -->
    <div v-else-if="loading" class="fixed inset-0 flex flex-col items-center justify-center bg-slate-900 z-50">
      <LoadingSpinner fullScreen />
    </div>

    <!-- Debug panel (dev only): visible when logs exist (independent of loading state) -->
    <div v-if="isDev && showDebugPanel && debugLogs.length" class="fixed bottom-0 left-0 right-0 max-h-[40vh] overflow-y-auto bg-black/90 text-xs text-green-400 font-mono p-3 z-[9999]">
      <div class="flex justify-between items-center mb-1">
        <span class="text-yellow-400 font-bold">🔧 LIFF Debug</span>
        <div class="flex items-center gap-2">
          <span class="text-gray-500">{{ debugLogs.length }} logs</span>
          <button @click="showDebugPanel = false" class="text-gray-500 hover:text-white">[X]</button>
        </div>
      </div>
      <div v-for="(log, i) in debugLogs" :key="i" :class="log.includes('❌') ? 'text-red-400' : log.includes('✅') ? 'text-emerald-400' : log.includes('⚠️') ? 'text-yellow-300' : 'text-green-300'">
        {{ log }}
      </div>
    </div>
    
    <!-- Main content -->
    <router-view v-slot="{ Component }">
      <transition name="fade" mode="out-in">
        <component :is="Component" />
      </transition>
    </router-view>

    <!-- Bottom navigation (hidden on login and full-screen pages) -->
    <nav v-if="!hideBottomNav" class="fixed-bottom-nav glass">
      <div class="flex justify-around items-center h-16 max-w-md md:max-w-3xl lg:max-w-5xl mx-auto relative">
        <!-- Lobby -->
        <router-link
          to="/lobby"
          class="flex flex-col items-center gap-1 w-full h-full justify-center"
          :class="$route.path === '/lobby' ? 'text-amber-500' : 'text-gray-500'"
        >
          <i class="fas fa-home text-xl"></i>
          <span class="text-[10px]">{{ $t('nav.lobby') }}</span>
        </router-link>
        
        <!-- Stats (Report) -->
        <router-link
          to="/report"
          class="flex flex-col items-center gap-1 w-full h-full justify-center"
          :class="$route.path === '/report' ? 'text-amber-500' : 'text-gray-500'"
        >
          <i class="fas fa-chart-line text-xl"></i>
          <span class="text-[10px]">{{ $t('nav.stats') }}</span>
        </router-link>
        
        <!-- Friends -->
        <router-link
          to="/friends"
          class="flex flex-col items-center gap-1 w-full h-full justify-center"
          :class="$route.path === '/friends' ? 'text-amber-500' : 'text-gray-500'"
        >
          <i class="fas fa-user-friends text-xl"></i>
          <span class="text-[10px]">{{ $t('nav.friends') }}</span>
        </router-link>
        
        <!-- Profile -->
        <router-link
          to="/profile"
          class="flex flex-col items-center gap-1 w-full h-full justify-center"
          :class="['/profile', '/titles'].includes($route.path) ? 'text-amber-500' : 'text-gray-500'"
        >
          <i class="fas fa-user text-xl"></i>
          <span class="text-[10px]">{{ $t('nav.profile') }}</span>
        </router-link>
      </div>
    </nav>

    <!-- Toast notifications -->
    <ToastNotification />

    <!-- Action notifications -->
    <ActionNotification />

    <!-- Confirm dialog -->
    <ConfirmDialog
      v-model="confirmDialog.show"
      :title="confirmDialog.title"
      :message="confirmDialog.message"
      :type="confirmDialog.type"
      :confirm-text="confirmDialog.confirmText"
      :cancel-text="confirmDialog.cancelText"
      @confirm="handleConfirm(true)"
      @cancel="handleConfirm(false)"
    />
  </div>
</template>

<script setup>
import { logger } from './utils/logger.js';
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from './store/modules/auth.js';
import { useGameStore } from './store/modules/game.js';
import { useUserStore } from './store/modules/user.js';
import { useNotificationStore } from './store/modules/notification.js';
import { useLoadingStore } from './store/modules/loading.js';
import { useConfirm } from './composables/useConfirm.js';
import { useLiff } from './composables/useLiff.js';
import { lineProfileStale, lineProfileKey } from './utils/lineProfileSync.js';
import { takeLineLinkIntent } from './utils/lineHandoff.js';
import { authErrorKey } from './utils/passkey.js';
import LoadingSpinner from './components/common/LoadingSpinner.vue';
import ToastNotification from './components/common/ToastNotification.vue';
import ActionNotification from './components/common/ActionNotification.vue';
import ConfirmDialog from './components/common/ConfirmDialog.vue';
import { STORAGE_KEYS } from './utils/constants.js';
import { createAwakeClock, withAwakeTimeout as withTimeout } from './utils/awakeTime.js';
import { refreshPushDevice, updatePushLocale } from './utils/webPush.js';

const router = useRouter();
const route = useRoute();
const { locale, t } = useI18n();
const authStore = useAuthStore();
const gameStore = useGameStore();
const userStore = useUserStore();
const notificationStore = useNotificationStore();
const loadingStore = useLoadingStore();
const { confirm } = useConfirm();
const { isInLineClient, isLoggedIn: liffLoggedIn, initLiff, getAccessToken, fetchProfile, logoutLiff } = useLiff();

const loading = ref(true);
// LIFF debug overlay — dev builds only; in production the logs aren't
// collected and the panel markup never renders.
const isDev = import.meta.env.DEV;
const debugLogs = ref([]);
const showDebugPanel = ref(false);
const pendingInvite = ref(null);
const inviteProcessedInMount = ref(false);

const isAuthenticated = computed(() => authStore.isAuthenticated);
const isInGame = computed(() => gameStore.isInGame);
const confirmDialog = computed(() => notificationStore.confirmDialog);
const globalLoading = computed(() => loadingStore.isLoading);
const loadingText = computed(() => loadingStore.loadingText);

// Whether the app is running inside LINE client (LIFF)
const isLiffMode = computed(() => isInLineClient.value);

// In LIFF mode, also hide bottom nav on game detail pages
const hideBottomNav = computed(() => {
  if (!isAuthenticated.value || route.path === '/login') return true;
  if (route.path.startsWith('/tournament-clock')) return true;
  if (route.path.startsWith('/dealer-clock')) return true;
  if (route.path.startsWith('/time-bank')) return true;
  // A room's 抽獎 screen has its own back-to-room button
  if (route.path.startsWith('/mystery-draw')) return true;
  // 年度回顧 fills the screen and has its own close button
  if (route.path.startsWith('/year-review')) return true;
  // Rooms have their own bottom bar and a back-to-lobby button
  if (/^\/(game|tournament-game)(\/|$)/.test(route.path)) return true;
  return false;
});

const handleConfirm = (result) => {
  notificationStore.resolveConfirm(result);
};


// Process pending invite
const processPendingInvite = async () => {
  const invite = pendingInvite.value;
  if (!invite) return false;
  
  const shouldJoin = await confirm({
    message: t('game.inviteDetected'),
    type: 'info'
  });
  
  // Clear pending invite (user has made a decision)
  pendingInvite.value = null;
  localStorage.removeItem(STORAGE_KEYS.PENDING_INVITE);
  
  if (shouldJoin) {
    const success = await gameStore.joinByBinding(invite.gameId, invite.seatId);
    if (success) {
      router.push('/game');
      return true;
    }
  }
  
  return false;
};

// Signed in with LINE from a saved session: refresh the account when its
// LINE photo or name changed (tried once per change, see lineProfileKey)
const syncLineProfile = async () => {
  const profile = await fetchProfile();
  if (!lineProfileStale(authStore.user, profile)) return;
  const key = lineProfileKey(profile);
  try {
    if (localStorage.getItem(STORAGE_KEYS.LINE_PROFILE_SYNCED) === key) return;
    localStorage.setItem(STORAGE_KEYS.LINE_PROFILE_SYNCED, key);
  } catch { /* storage blocked: refresh anyway */ }
  const token = getAccessToken();
  if (!token) return;
  dbg('⏳ refreshLineProfile (LINE photo / name changed)...');
  const ok = await authStore.refreshLineProfile(token);
  dbg(ok ? `✅ LINE profile refreshed: ${authStore.user?.photoURL}` : '⚠️ LINE profile refresh failed');
};

/**
 * Bind the LINE account LIFF just signed in to the current account (the user
 * tapped 綁定 LINE on the profile page before the LIFF login redirect). If it
 * doesn't bind, that LINE session goes again: left behind, the next start
 * would switch a guest to the LINE account (step 3 auto-login).
 */
const finishLineLink = async () => {
  const token = getAccessToken();
  if (!token) {
    logoutLiff();
    return;
  }
  dbg('⏳ linkLine...');
  try {
    await withTimeout(authStore.linkLine(token), 15000, 'linkLine');
    notificationStore.success(t('auth.lineLinked'));
    dbg('✅ LINE linked');
  } catch (err) {
    dbg(`❌ linkLine: ${err.message}`);
    logoutLiff();
    notificationStore.error(t(authErrorKey(err, 'auth.lineLinkFailed')), 6000);
  }
};

// Debug logging helper (shows on LIFF debug overlay; no-op in production)
const dbg = (msg) => {
  if (!isDev) return;
  const ts = new Date().toLocaleTimeString('en', { hour12: false, fractionalSecondDigits: 1 });
  debugLogs.value.push(`[${ts}] ${msg}`);
  logger.debug(`[DBG] ${msg}`);
};

// App start that takes this long is reported with how long each step took
// (a link that "spins and never opens" — which step was it?). Running time
// only: minutes in the background aren't a slow start (utils/awakeTime.js).
const SLOW_START_MS = 20000;

// Start gave up and showed the login page: the page that was being opened, for
// when the saved session turns up after all (see the user watch below)
let startGaveUpAt = '';

// Initialize auth
onMounted(async () => {
  const clock = createAwakeClock();
  const stepMs = {};
  const timed = async (label, run) => {
    const t0 = clock.elapsed();
    try { return await run(); } finally { stepMs[label] = clock.elapsed() - t0; }
  };
  try {
    dbg(`📍 URL: ${window.location.href}`);
    dbg(`📍 Hash: ${window.location.hash || '(empty)'}`);

    // Check URL params for game invitation
    const params = new URLSearchParams(window.location.search);
    const gameId = params.get('game');
    const seatId = params.get('seat');
    
    if (gameId && seatId) {
      // Clear URL params
      window.history.replaceState({}, document.title, window.location.pathname);
      // Save invite info
      pendingInvite.value = { gameId, seatId };
      localStorage.setItem(STORAGE_KEYS.PENDING_INVITE, JSON.stringify({ gameId, seatId }));
      dbg(`📨 Pending invite: game=${gameId} seat=${seatId}`);
    } else {
      // Check localStorage for pending invite
      const saved = localStorage.getItem(STORAGE_KEYS.PENDING_INVITE);
      if (saved) {
        try {
          pendingInvite.value = JSON.parse(saved);
        } catch (e) {
          console.warn('Failed to parse pending invite:', e);
          localStorage.removeItem(STORAGE_KEYS.PENDING_INVITE);
        }
      }
    }
    
    // Step 1: Firebase Auth
    dbg('⏳ initAuth...');
    const authUser = await timed('initAuth', () => withTimeout(authStore.initAuth(), 10000, 'initAuth'));
    dbg(authUser ? `✅ Firebase user: ${authUser.displayName || authUser.uid} (anon=${authUser.isAnonymous})` : '⚠️ No Firebase session');
    
    // Step 2: LIFF init
    dbg('⏳ initLiff...');
    const liffOk = await timed('initLiff', () => withTimeout(initLiff(), 10000, 'initLiff'));
    dbg(liffOk ? `✅ LIFF ready (loggedIn=${liffLoggedIn.value}, inClient=${isInLineClient.value})` : '⚠️ LIFF init failed or no LIFF_ID');
    
    // Step 3: LIFF auto-login — or, back from 綁定 LINE on the profile page,
    // bind that LINE account to the signed-in one instead of switching to it
    const linkFor = takeLineLinkIntent();
    if (liffLoggedIn.value && linkFor && authStore.user?.uid === linkFor) {
      await finishLineLink();
    } else if (liffLoggedIn.value) {
      const currentUser = authStore.user;
      const shouldAutoLogin = !currentUser || currentUser.isAnonymous;
      dbg(`🔑 shouldAutoLogin=${shouldAutoLogin} (user=${currentUser?.uid || 'null'}, anon=${currentUser?.isAnonymous})`);
      
      if (shouldAutoLogin) {
        const token = getAccessToken();
        if (token) {
          dbg(`⏳ loginWithLine (token=${token.substring(0, 8)}...)...`);
          try {
            const success = await timed('loginWithLine', () => withTimeout(authStore.loginWithLine(token), 15000, 'loginWithLine'));
            dbg(success ? `✅ LINE login success: ${authStore.user?.displayName}` : `❌ LINE login returned false: ${authStore.error}`);
          } catch (err) {
            dbg(`❌ LINE login failed: ${err.message}`);
            if (err.code) dbg(`   code=${err.code}`);
            if (err.details) dbg(`   details=${JSON.stringify(err.details)}`);
          }
        } else {
          dbg('❌ No LIFF access token available');
        }
      } else {
        // A saved session skips lineLogin: catch up on a new LINE photo / name
        // in the background (start doesn't wait on it)
        syncLineProfile().catch((e) => dbg(`⚠️ syncLineProfile: ${e.message}`));
      }
    } else {
      dbg(`ℹ️ LIFF not logged in (loggedIn=${liffLoggedIn.value}, inClient=${isInLineClient.value})`);
    }
    
    // Signed in (or not) for good: a table link's page can read now
    authStore.markAuthSettled();

    // Step 4: Route decision
    if (authStore.user) {
      dbg(`✅ Authenticated as: ${authStore.user.displayName || authStore.user.uid}`);
      
      // Load user data
      dbg('⏳ loadUserData...');
      await timed('loadUserData', () => withTimeout(userStore.loadUserData(), 10000, 'loadUserData')).catch(e => dbg(`⚠️ loadUserData: ${e.message}`));
      
      // Process pending invite first
      // Capped: it joins over the network, and the start screen waits on it
      const inviteProcessed = await timed('pendingInvite', () => withTimeout(processPendingInvite(), 15000, 'processPendingInvite'))
        .catch((e) => { dbg(`⚠️ pendingInvite: ${e.message}`); return false; });
      inviteProcessedInMount.value = true;
      
      // Only check for saved game if no invite was processed
      if (!inviteProcessed) {
        const savedGameId = localStorage.getItem(STORAGE_KEYS.LAST_GAME_ID);
        if (savedGameId) {
          dbg(`⏳ Restoring game: ${savedGameId}`);
          await timed('restoreGame', () => withTimeout(gameStore.joinGameListener(savedGameId), 10000, 'joinGameListener')).catch(e => dbg(`⚠️ joinGame: ${e.message}`));
        }
      }
      
      if (router.currentRoute.value.path === '/' || router.currentRoute.value.path === '/login') {
        // Check for LIFF deep link redirect (saved by router guard)
        const liffRedirect = sessionStorage.getItem('liff_redirect');
        if (liffRedirect) {
          sessionStorage.removeItem('liff_redirect');
          dbg(`🔀 Redirect to: ${liffRedirect}`);
          router.push(liffRedirect);
        } else {
          dbg('🔀 Redirect to: /lobby');
          router.push('/lobby');
        }
      } else {
        dbg(`🔀 Stay on: ${router.currentRoute.value.path}`);
      }
    } else {
      // Don't redirect to login if on a public route (e.g., dealer mode)
      const currentPath = router.currentRoute.value.path;
      const isPublicRoute = router.currentRoute.value.meta?.requiresAuth === false;
      if (isPublicRoute && currentPath !== '/' && currentPath !== '/login') {
        dbg(`ℹ️ Not authenticated but on public route: ${currentPath}`);
      } else {
        dbg('❌ Not authenticated → /login');
        router.push('/login');
      }
    }
  } catch (err) {
    dbg(`❌ Fatal: ${err.message}`);
    // On fatal error, go to login instead of spinning forever
    const { path, fullPath } = router.currentRoute.value;
    startGaveUpAt = path === '/' || path === '/login' ? '/lobby' : fullPath;
    router.push('/login');
  } finally {
    authStore.markAuthSettled();
    loading.value = false;
    dbg('🏁 Init complete, loading=false');
    const totalMs = clock.elapsed();
    clock.stop();
    if (totalMs > SLOW_START_MS) {
      const steps = Object.entries(stepMs).map(([k, ms]) => `${k} ${(ms / 1000).toFixed(1)}s`).join(', ');
      console.error('[App] Slow start:', new Error(`Start took ${Math.round(totalMs / 1000)}s (${steps})`));
    }
  }
});

// 推播通知: keep this device's registration current (rotated token, language)
watch(() => authStore.user?.uid, (uid) => {
  if (uid) refreshPushDevice(uid);
}, { immediate: true });
// …and pushes follow a language switch right away
watch(locale, (next) => {
  updatePushLocale(authStore.user?.uid, next);
});

// Watch for auth changes
watch(() => authStore.user, async (newUser, oldUser) => {
  if (newUser && !oldUser) {
    // User just logged in, load data and process pending invite
    // Skip if already processed in onMounted
    if (!inviteProcessedInMount.value) {
      await userStore.loadUserData();
      const inviteProcessed = await processPendingInvite();
      if (!inviteProcessed) {
        // Check for LIFF deep link redirect
        const liffRedirect = sessionStorage.getItem('liff_redirect');
        if (liffRedirect) {
          sessionStorage.removeItem('liff_redirect');
          router.push(liffRedirect);
        } else if (startGaveUpAt && router.currentRoute.value.path === '/login') {
          // The session only came back after start had given up on it
          router.push(startGaveUpAt);
        }
        startGaveUpAt = '';
      }
    }
  } else if (!newUser) {
    // User logged out
    gameStore.cleanup();
    userStore.cleanup();
    router.push('/login');
  }
});

// Theme: applied in main.js before mount, switched in 個人設定 (utils/themes.js)
</script>

<style>
/* LIFF safe area padding for iPhone notch and gesture bar */
#app.liff-mode {
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
}

</style>