<template>
  <div class="flex flex-col items-center justify-center min-h-[80vh] p-6 text-center">
    <i class="fas fa-poker-chip text-7xl text-amber-500 animate-pulse mb-6"></i>
    <h2 class="text-3xl font-bold mb-8 text-white">Poker Sync Pro</h2>
    
    <div class="w-full max-w-sm space-y-4">

      <!-- LINE Login (shown when LIFF is available) -->
      <div v-if="liffAvailable" class="bg-[#06C755]/10 p-5 rounded-2xl border border-[#06C755]/30 space-y-3">
        <!-- Home-screen app: waiting for the LINE login confirmed in Safari/LINE -->
        <div v-if="handoff.waiting.value" class="space-y-3">
          <div class="flex items-center justify-center gap-2 text-white font-bold">
            <i class="fas fa-spinner fa-spin text-[#06C755]"></i>
            {{ $t('auth.lineHandoffWaiting') }}
          </div>
          <p class="text-xs text-gray-300 leading-relaxed">{{ $t('auth.lineHandoffHint') }}</p>
          <BaseButton @click="handoff.cancel" variant="ghost" size="sm" fullWidth>
            {{ $t('common.cancel') }}
          </BaseButton>
        </div>
        <BaseButton
          v-else
          @click="handleLineLogin"
          :loading="loading"
          :disabled="loading"
          fullWidth
          size="lg"
          class="!bg-[#06C755] hover:!bg-[#05b64d] !text-white !border-0"
        >
          <span class="flex items-center justify-center gap-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 5.95 2 10.75c0 3.15 2.36 5.93 5.88 7.26-.08.73-.51 2.7-.58 3.12 0 0-.01.1.05.14.06.03.13.01.13.01.17-.03 2.03-1.34 2.86-1.97.53.08 1.08.12 1.66.12 5.52 0 10-3.95 10-8.75S17.52 2 12 2z"/></svg>
            {{ $t('auth.lineLogin') }}
          </span>
        </BaseButton>
        <div v-if="handoffMessage" class="text-rose-400 text-xs">{{ handoffMessage }}</div>
      </div>

      <!-- Divider (only between LINE and passkeys) -->
      <div v-if="liffAvailable && passkeyReady" class="relative py-2">
        <span class="bg-[var(--bg-primary)] px-2 text-gray-500 text-xs">
          {{ $t('common.or') }}
        </span>
      </div>

      <!-- Passkey: sign in, or a new account that signs in with a passkey only -->
      <div v-if="passkeyReady" class="bg-slate-800 p-5 rounded-2xl border border-slate-700 space-y-3" data-testid="passkey-card">
        <BaseButton
          @click="handlePasskeyLogin"
          :loading="passkeyBusy === 'login'"
          :disabled="!!passkeyBusy"
          variant="primary"
          fullWidth
          size="lg"
          data-testid="passkey-login"
        >
          <span class="flex items-center justify-center gap-2">
            <i class="fas fa-fingerprint"></i>
            {{ $t('auth.passkeyLogin') }}
          </span>
        </BaseButton>

        <div v-if="passkeySignUpOpen" class="space-y-3">
          <p class="text-xs text-gray-400 text-left leading-relaxed">{{ $t('auth.passkeySignUpHint') }}</p>
          <BaseInput
            v-model="passkeyName"
            type="text"
            :placeholder="$t('auth.displayName')"
          />
          <BaseButton
            @click="handlePasskeySignUp"
            :loading="passkeyBusy === 'signup'"
            :disabled="!!passkeyBusy || !passkeyName.trim()"
            variant="secondary"
            fullWidth
            data-testid="passkey-signup"
          >
            {{ $t('auth.passkeySignUp') }}
          </BaseButton>
        </div>
        <div
          v-else
          @click="passkeySignUpOpen = true"
          class="text-xs text-gray-400 cursor-pointer hover:text-gray-300"
          data-testid="passkey-signup-open"
        >
          {{ $t('auth.passkeySignUpOpen') }}
        </div>
        <div v-if="passkeyError" class="text-rose-400 text-xs">{{ passkeyError }}</div>
      </div>

      <!-- Guest and email/password, folded under one line -->
      <button
        v-if="hasMainMethods"
        type="button"
        class="w-full flex items-center justify-center gap-1 py-2 text-xs text-gray-400 hover:text-gray-300"
        :aria-expanded="othersOpen"
        data-testid="other-methods"
        @click="othersOpen = !othersOpen"
      >
        {{ $t('auth.otherMethods') }}
        <i class="fas text-[10px]" :class="othersOpen ? 'fa-chevron-up' : 'fa-chevron-down'"></i>
      </button>

      <template v-if="othersOpen || !hasMainMethods">
      <!-- Guest Login -->
      <div class="bg-slate-800 p-5 rounded-2xl border border-slate-700 space-y-3">
        <BaseInput
          v-model="guestForm.name"
          type="text"
          :placeholder="$t('auth.guestName')"
        />
        <BaseButton
          @click="handleGuestLogin"
          :loading="loading"
          :disabled="loading"
          variant="ghost"
          fullWidth
          size="lg"
        >
          {{ $t('auth.guestLogin') }}
        </BaseButton>
      </div>

      <!-- Email/Password Login -->
      <div class="bg-slate-800 p-5 rounded-2xl border border-slate-700 space-y-3">
        <BaseInput
          v-model="form.email"
          type="email"
          :placeholder="$t('auth.email')"
        />
        <BaseInput
          v-model="form.password"
          type="password"
          :placeholder="$t('auth.password')"
        />
        <BaseInput
          v-if="isRegister"
          v-model="form.name"
          type="text"
          :placeholder="$t('auth.displayName')"
        />
        
        <BaseButton
          @click="handleAuth"
          :loading="loading"
          :disabled="loading"
          variant="secondary"
          fullWidth
        >
          {{ isRegister ? $t('auth.register') : $t('auth.login') }}
        </BaseButton>

        <div
          @click="isRegister = !isRegister"
          class="text-xs text-gray-400 mt-2 cursor-pointer hover:text-gray-300"
        >
          {{ isRegister ? $t('auth.backToLogin') : $t('auth.registerAccount') }}
        </div>
      </div>
      </template>

      <div v-if="error" class="text-rose-400 text-xs">{{ error }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuth } from '../composables/useAuth.js';
import { useLiff } from '../composables/useLiff.js';
import { useLineHandoff } from '../composables/useLineHandoff.js';
import { useLoading } from '../composables/useLoading.js';
import BaseButton from '../components/common/BaseButton.vue';
import BaseInput from '../components/common/BaseInput.vue';
import { passkeySupported, defaultPasskeyName, isPasskeyCancel, authErrorKey } from '../utils/passkey.js';

const { t } = useI18n();
const router = useRouter();
const { login, register, guestLogin, loginWithLine, claimLineHandoff, updateGuestDisplayName, loginWithPasskey, signUpWithPasskey, loading, error } = useAuth();
const { isInitialized, isLoggedIn: liffLoggedIn, getAccessToken, loginWithLiff: liffLogin, isInLineClient } = useLiff();
const { withLoading } = useLoading();

const isRegister = ref(false);
const form = ref({
  email: '',
  password: '',
  name: ''
});

const guestForm = ref({
  name: ''
});

// Opened from the home-screen icon: LINE's redirect would land in Safari, so
// log in through the backend hand-off instead of liff.login().
const handoff = useLineHandoff({
  claim: claimLineHandoff,
  onSuccess: () => router.push('/lobby'),
});

const HANDOFF_MESSAGES = {
  cancelled: 'auth.lineHandoffCancelled',
  expired: 'auth.lineHandoffExpired',
  failed: 'auth.lineHandoffFailed',
};
const handoffMessage = computed(() => {
  const key = HANDOFF_MESSAGES[handoff.outcome.value];
  return key ? t(key) : '';
});

const liffAvailable = computed(() => isInitialized.value || handoff.enabled);

// Auto-login when opened inside LINE and LIFF is already logged in
onMounted(async () => {
  if (isInitialized.value && liffLoggedIn.value) {
    await handleLineLogin();
  }
});

const handleLineLogin = async () => {
  if (handoff.enabled && !getAccessToken()) {
    handoff.start();
    return;
  }
  await withLoading(async () => {
    const token = getAccessToken();
    if (!token) {
      // Not logged in to LIFF yet — trigger LIFF login redirect
      liffLogin();
      return;
    }
    const success = await loginWithLine(token);
    if (success) {
      router.push('/lobby');
    }
  }, t('loading.loggingIn'));
};

// Passkeys: not inside the LINE app (its browser can't, and LINE signs in there)
const passkeyReady = computed(() => passkeySupported({ inLineClient: isInLineClient.value }));
const passkeyBusy = ref('');
// LINE and passkeys up front; guest and email/password open from one line
// (always shown when neither of those is available here).
const hasMainMethods = computed(() => liffAvailable.value || passkeyReady.value);
const othersOpen = ref(false);
const passkeyError = ref('');
const passkeySignUpOpen = ref(false);
const passkeyName = ref('');

const runPasskey = async (kind, action) => {
  passkeyError.value = '';
  passkeyBusy.value = kind;
  try {
    await action();
    router.push('/lobby');
  } catch (err) {
    if (!isPasskeyCancel(err)) {
      console.error('Passkey error:', err);
      passkeyError.value = t(authErrorKey(err, kind === 'login' ? 'auth.passkeyLoginFailed' : 'auth.passkeySignUpFailed'));
    }
  } finally {
    passkeyBusy.value = '';
  }
};

const handlePasskeyLogin = () => runPasskey('login', loginWithPasskey);

const handlePasskeySignUp = () => runPasskey('signup', () => signUpWithPasskey(
  passkeyName.value.trim(),
  defaultPasskeyName(navigator.userAgent),
));

const handleGuestLogin = async () => {
  await withLoading(async () => {
    const success = await guestLogin();
    if (success) {
      // If user provided a custom name, update it
      if (guestForm.value.name.trim()) {
        await updateGuestDisplayName(guestForm.value.name.trim());
      } else {
        // Use default guest name based on locale
        await updateGuestDisplayName(t('auth.defaultGuestName'));
      }
      router.push('/lobby');
    }
  }, t('loading.loggingIn'));
};

const handleAuth = async () => {
  if (isRegister.value) {
    await withLoading(async () => {
      const success = await register(form.value.email, form.value.password, form.value.name);
      if (success) {
        router.push('/lobby');
      }
    }, t('loading.registering'));
  } else {
    await withLoading(async () => {
      const success = await login(form.value.email, form.value.password);
      if (success) {
        router.push('/lobby');
      }
    }, t('loading.loggingIn'));
  }
};
</script>
