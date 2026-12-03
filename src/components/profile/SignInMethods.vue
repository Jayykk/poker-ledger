<template>
  <!-- 登入方式: LINE (own account or bound), email, passkeys -->
  <BaseCard padding="md" data-testid="sign-in-methods">
    <div class="text-white text-left">{{ $t('auth.signInMethods') }}</div>
    <p v-if="isGuest" class="text-xs text-amber-400 text-left mt-1">{{ $t('auth.guestKeepHint') }}</p>

    <!-- LINE -->
    <div class="method-row" data-testid="line-method">
      <span class="method-label">
        <i class="fab fa-line text-[#06C755]"></i>
        LINE
      </span>
      <span v-if="lineState === 'own' || lineState === 'linked'" class="text-xs text-emerald-400">
        <i class="fas fa-check mr-1"></i>{{ $t(lineState === 'own' ? 'auth.lineOwnAccount' : 'auth.lineLinkedState') }}
      </span>
      <template v-else-if="lineState === 'unlinked'">
        <span v-if="lineHandoff.waiting.value" class="text-xs text-gray-300 flex items-center gap-2">
          <i class="fas fa-spinner fa-spin text-[#06C755]"></i>{{ $t('auth.lineLinkWaiting') }}
          <button type="button" class="text-gray-400 underline" @click="lineHandoff.cancel">{{ $t('common.cancel') }}</button>
        </span>
        <BaseButton
          v-else
          size="sm"
          :loading="lineBusy"
          :disabled="lineBusy"
          class="!bg-[#06C755] hover:!bg-[#05b64d] !text-white !border-0"
          data-testid="line-link"
          @click="handleLinkLine"
        >
          {{ $t('auth.lineLink') }}
        </BaseButton>
      </template>
      <span v-else class="text-xs text-gray-400">{{ $t('auth.lineUnavailable') }}</span>
    </div>
    <div v-if="lineMessage" class="text-rose-400 text-xs text-left mt-1">{{ lineMessage }}</div>

    <!-- Email -->
    <div v-if="user?.email" class="method-row">
      <span class="method-label"><i class="fas fa-envelope text-gray-400"></i>Email</span>
      <span class="text-xs text-gray-300 truncate max-w-[60%]">{{ user.email }}</span>
    </div>

    <!-- Passkeys -->
    <div class="method-row">
      <span class="method-label"><i class="fas fa-fingerprint text-amber-400"></i>{{ $t('auth.passkeys') }}</span>
      <span v-if="passkeys.length" class="text-xs text-emerald-400">
        <i class="fas fa-check mr-1"></i>{{ $t('auth.lineLinkedState') }}
      </span>
      <BaseButton
        v-else-if="passkeyReady && loaded"
        size="sm"
        variant="primary"
        :loading="adding"
        :disabled="adding"
        data-testid="passkey-add"
        @click="handleAddPasskey"
      >
        {{ $t('auth.passkeyAdd') }}
      </BaseButton>
    </div>
    <p v-if="!passkeyReady && !passkeys.length" class="text-xs text-gray-400 text-left mt-1">{{ $t('auth.passkeyUnsupported') }}</p>
    <p v-else-if="loaded && !passkeys.length" class="text-xs text-gray-400 text-left mt-1">{{ $t('auth.passkeyNone') }}</p>
    <ul v-if="passkeys.length" class="mt-1" data-testid="passkey-list">
      <li v-for="pk in passkeys" :key="pk.id" class="passkey-item">
        <div class="min-w-0 text-left">
          <div class="text-sm text-white truncate">{{ pk.name }}</div>
          <div class="text-[11px] text-gray-400">
            {{ $t('auth.passkeyCreated', { date: formatDate(pk.createdAt) }) }}
            <template v-if="pk.lastUsedAt"> · {{ $t('auth.passkeyLastUsed', { date: formatDate(pk.lastUsedAt) }) }}</template>
          </div>
        </div>
        <button
          type="button"
          class="text-gray-400 hover:text-rose-400 px-2 py-1 shrink-0"
          :aria-label="$t('auth.passkeyDelete')"
          :disabled="deleting === pk.id"
          @click="handleDeletePasskey(pk)"
        >
          <i class="fas" :class="deleting === pk.id ? 'fa-spinner fa-spin' : 'fa-trash'"></i>
        </button>
      </li>
    </ul>
    <div v-if="passkeyError" class="text-rose-400 text-xs text-left mt-1">{{ passkeyError }}</div>
  </BaseCard>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase-init.js';
import { useAuthStore } from '../../store/modules/auth.js';
import { useLiff } from '../../composables/useLiff.js';
import { useLineHandoff } from '../../composables/useLineHandoff.js';
import { useConfirm } from '../../composables/useConfirm.js';
import { useNotification } from '../../composables/useNotification.js';
import { LINK_STORAGE_KEY, saveLineLinkIntent } from '../../utils/lineHandoff.js';
import { passkeySupported, defaultPasskeyName, isPasskeyCancel, authErrorKey } from '../../utils/passkey.js';
import BaseCard from '../common/BaseCard.vue';
import BaseButton from '../common/BaseButton.vue';

const { t, locale } = useI18n();
const authStore = useAuthStore();
const { isInitialized, isInLineClient, getAccessToken, loginWithLiff } = useLiff();
const { confirm } = useConfirm();
const notification = useNotification();

const user = computed(() => authStore.user);
const isGuest = computed(() => authStore.isGuest);
const passkeyReady = computed(() => passkeySupported({ inLineClient: isInLineClient.value }));

// ---- LINE ----
const linkedLineUserId = ref('');
const lineBusy = ref(false);
const lineError = ref('');

const lineHandoff = useLineHandoff({
  claim: (h) => authStore.claimLineLinkHandoff(h),
  onSuccess: () => {
    notification.success(t('auth.lineLinked'));
    loadUserDoc();
  },
  storageKey: LINK_STORAGE_KEY,
});

// 'own' = a LINE account; 'linked' = bound to this one; 'unlinked' = can bind;
// 'unavailable' = LINE login isn't set up in this build.
const lineState = computed(() => {
  if (user.value?.uid?.startsWith('line_')) return 'own';
  if (linkedLineUserId.value) return 'linked';
  return isInitialized.value || lineHandoff.enabled ? 'unlinked' : 'unavailable';
});

const HANDOFF_KEYS = {
  cancelled: 'auth.lineHandoffCancelled',
  expired: 'auth.lineHandoffExpired',
  failed: 'auth.lineLinkFailed',
};
const lineMessage = computed(() => {
  if (lineError.value) return lineError.value;
  const outcome = lineHandoff.outcome.value;
  if (!outcome) return '';
  return t(HANDOFF_KEYS[outcome] || authErrorKey({ message: outcome }, 'auth.lineLinkFailed'));
});

const loadUserDoc = async () => {
  const uid = user.value?.uid;
  if (!uid) return;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    linkedLineUserId.value = snap.exists() ? (snap.data().lineUserId || '') : '';
  } catch (err) {
    console.warn('Load user doc failed:', err);
  }
};

const handleLinkLine = async () => {
  lineError.value = '';
  // Home-screen app: LINE login comes back through the backend hand-off.
  if (lineHandoff.enabled && !getAccessToken()) {
    lineHandoff.start();
    return;
  }
  const token = getAccessToken();
  if (!token) {
    // LIFF login reloads the app; app start finishes the binding (App.vue).
    saveLineLinkIntent(user.value.uid);
    loginWithLiff(window.location.href);
    return;
  }
  lineBusy.value = true;
  try {
    await authStore.linkLine(token);
    notification.success(t('auth.lineLinked'));
    await loadUserDoc();
  } catch (err) {
    console.error('LINE link error:', err);
    lineError.value = t(authErrorKey(err, 'auth.lineLinkFailed'));
  } finally {
    lineBusy.value = false;
  }
};

// ---- Passkeys ----
const passkeys = ref([]);
const loaded = ref(false);
const adding = ref(false);
const deleting = ref('');
const passkeyError = ref('');

const loadPasskeys = async () => {
  if (!user.value) return;
  try {
    passkeys.value = await authStore.listPasskeys();
  } catch (err) {
    console.warn('List passkeys failed:', err);
  } finally {
    loaded.value = true;
  }
};

const handleAddPasskey = async () => {
  passkeyError.value = '';
  adding.value = true;
  try {
    await authStore.addPasskey(defaultPasskeyName(navigator.userAgent));
    notification.success(t('auth.passkeyAdded'));
    await loadPasskeys();
  } catch (err) {
    if (!isPasskeyCancel(err)) {
      console.error('Add passkey error:', err);
      passkeyError.value = t(authErrorKey(err, 'auth.passkeyAddFailed'));
    }
  } finally {
    adding.value = false;
  }
};

const handleDeletePasskey = async (pk) => {
  passkeyError.value = '';
  const ok = await confirm({
    title: t('auth.passkeyDelete'),
    message: t('auth.passkeyDeleteConfirm', { name: pk.name }),
    type: 'danger',
    confirmText: t('auth.passkeyDelete'),
  });
  if (!ok) return;
  deleting.value = pk.id;
  try {
    await authStore.deletePasskey(pk.id);
    passkeys.value = passkeys.value.filter((p) => p.id !== pk.id);
  } catch (err) {
    console.error('Delete passkey error:', err);
    passkeyError.value = t(authErrorKey(err, 'auth.passkeyDeleteFailed'));
  } finally {
    deleting.value = '';
  }
};

const formatDate = (ms) => (ms ? new Date(ms).toLocaleDateString(locale.value) : '');

watch(() => user.value?.uid, (uid) => {
  passkeys.value = [];
  loaded.value = false;
  linkedLineUserId.value = '';
  if (!uid) return;
  loadUserDoc();
  loadPasskeys();
}, { immediate: true });
</script>

<style scoped>
.method-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.75rem;
}
/* Theme colors go through the theme variables, so ivory flips them too */
.method-label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: rgb(var(--tw-white));
  font-size: 0.875rem;
}
.passkey-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0 0.375rem 1.5rem;
}
</style>
