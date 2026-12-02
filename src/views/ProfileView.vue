<template>
  <div class="pt-8 px-4 pb-nav w-full max-w-md md:max-w-3xl lg:max-w-5xl mx-auto text-center">
    <!-- Avatar, in the 頭像框 you show -->
    <div class="flex justify-center mb-4">
      <PlayerAvatar size="lg" :src="userAvatar || ''" :name="displayName || ''" :frame="myFrame" :uid="user?.uid || ''" />
    </div>

    <h2 class="text-xl font-bold text-white mb-1">
      {{ displayName }}
    </h2>
    <div v-if="myDisplay?.familyId" class="flex justify-center mb-1">
      <TitleBadge :family-id="myDisplay.familyId" :tier="myDisplay.tier" :name-set="titlePrefs.nameSet" />
    </div>
    <p v-if="isGuest" class="text-xs text-amber-500 mb-6">{{ $t('auth.guest') }}</p>

    <!-- Settings -->
    <div class="space-y-3 mt-8 max-w-sm md:max-w-xl mx-auto">
      <!-- Upgrade Account for Guests -->
      <div v-if="isGuest" class="bg-slate-800 p-5 rounded-2xl border border-amber-600 mb-4">
        <div class="flex justify-between items-center cursor-pointer" @click="upgradeExpanded = !upgradeExpanded">
          <h3 class="text-white font-bold text-lg">{{ $t('profile.upgradeAccount') }}</h3>
          <button class="text-amber-400 transition-transform duration-300" :class="upgradeExpanded ? 'rotate-180' : ''">
            <i class="fas fa-chevron-down"></i>
          </button>
        </div>
        
        <Transition name="expand">
          <div v-if="upgradeExpanded" class="space-y-3 mt-3">
            <p class="text-gray-400 text-sm">{{ $t('profile.upgradeDescription') }}</p>
            
            <BaseInput
              v-model="upgradeForm.email"
              type="email"
              :placeholder="$t('auth.email')"
            />
            <BaseInput
              v-model="upgradeForm.password"
              type="password"
              :placeholder="$t('auth.password')"
            />
            <BaseInput
              v-model="upgradeForm.name"
              type="text"
              :placeholder="$t('profile.lastChanceToRename')"
            />
            
            <BaseButton
              @click="handleUpgrade"
              :loading="upgradeLoading"
              :disabled="upgradeLoading"
              variant="secondary"
              fullWidth
            >
              {{ $t('profile.linkEmail') }}
            </BaseButton>
            
            <div v-if="upgradeError" class="text-rose-400 text-xs">{{ upgradeError }}</div>
          </div>
        </Transition>
      </div>

      <!-- 登入方式: LINE binding, passkeys -->
      <SignInMethods />

      <!-- 稱號 -->
      <BaseCard padding="md">
        <div class="flex justify-between items-center gap-2">
          <span class="text-white">{{ $t('titles.title') }}</span>
          <router-link to="/titles" class="text-sm text-amber-400 whitespace-nowrap">
            <i class="fas fa-book-open mr-1"></i>{{ $t('titles.codex') }}<i class="fas fa-chevron-right text-xs ml-1"></i>
          </router-link>
        </div>
        <div class="text-xs text-gray-400 text-left mt-1">
          {{ $t('titles.unlockedCount', { n: myTitleCount, total: totalTitleSteps }) }}
        </div>

        <!-- 顯示方式 + 指定: folded to one row showing what's on now -->
        <button type="button" class="title-fold" :aria-expanded="titleOpen" @click="titleOpen = !titleOpen">
          <span class="text-xs text-gray-400 whitespace-nowrap">{{ $t('titles.mode') }}</span>
          <span class="title-fold-now">
            <TitleBadge v-if="titlePrefs.mode !== 'off' && myDisplay?.familyId" :family-id="myDisplay.familyId" :tier="myDisplay.tier" :name-set="titlePrefs.nameSet" />
            <span v-else class="text-xs text-gray-300">{{ $t(`titles.mode${titlePrefs.mode === 'off' ? 'Off' : titlePrefs.mode === 'auto' ? 'Auto' : 'Pick'}`) }}</span>
          </span>
          <i class="fas fa-chevron-down title-fold-icon" :class="{ open: titleOpen }" aria-hidden="true"></i>
        </button>
        <div v-if="titleOpen" class="text-left">
          <div class="grid grid-cols-3 gap-2">
            <button
              v-for="m in titleModes"
              :key="m.id"
              type="button"
              class="title-mode"
              :class="{ active: titlePrefs.mode === m.id }"
              :disabled="titleSaving || (m.id === 'pick' && !pickableTitles.length)"
              @click="setTitleMode(m.id)"
            >
              {{ $t(m.label) }}
            </button>
          </div>
          <p class="text-[11px] text-gray-400 mt-1.5">
            <template v-if="titlePrefs.mode === 'off'">{{ $t('titles.modeOffHint') }}</template>
            <template v-else-if="titlePrefs.mode === 'auto'">{{ $t('titles.modeAutoHint') }}</template>
            <template v-else>{{ $t('titles.pick') }}</template>
          </p>

          <!-- 名稱風格: the set of names my title shows in, for everyone who sees it -->
          <div class="title-nameset" data-testid="name-set">
            <div class="min-w-0">
              <div class="title-nameset-label">{{ $t('titles.nameSet') }}</div>
              <div class="text-[11px] text-gray-400">{{ $t('titles.nameSetHint') }}</div>
            </div>
            <div class="title-nameset-opts" role="group" :aria-label="$t('titles.nameSet')">
              <button
                v-for="s in nameSets"
                :key="s.id"
                type="button"
                class="title-mode title-nameset-opt"
                :class="{ active: titlePrefs.nameSet === s.id }"
                :aria-pressed="titlePrefs.nameSet === s.id"
                :disabled="titleSaving"
                :data-name-set="s.id"
                @click="setNameSet(s.id)"
              >
                {{ $t(s.label) }}
              </button>
            </div>
          </div>

        <!-- 指定: a cell per family; one with several steps opens them to pick from -->
        <TitlePickGrid
          v-if="titlePrefs.mode === 'pick' && pickableTitles.length"
          :items="pickableTitles"
          :picked-id="titlePrefs.titleId"
          :picked-tier="titlePrefs.titleTier"
          :name-set="titlePrefs.nameSet"
          :disabled="titleSaving"
          @pick="pickTitle"
        />
        <p v-if="!pickableTitles.length" class="text-xs text-gray-500 text-left mt-2">{{ $t('titles.noneUnlocked') }}</p>
        </div>

        <!-- 頭像框: folded the same way; three groups (等級框 / 主題框 / 王座框),
             earned ones to pick (their previews move). 只顯示已獲得 (on by
             default, this device) hides the rest; with it off they show
             dashed and still. How to get one lives in the 稱號圖鑑. -->
        <button type="button" class="title-fold" :aria-expanded="frameOpen" @click="frameOpen = !frameOpen">
          <span class="text-xs text-gray-400 whitespace-nowrap">{{ $t('titles.frame') }}</span>
          <span class="title-fold-now">
            <span class="text-[11px] text-amber-400 whitespace-nowrap">{{ $t('titles.titleCount', { n: myTitleCount }) }}</span>
            <span class="text-xs text-gray-300 truncate">{{ frameSummary }}</span>
          </span>
          <i class="fas fa-chevron-down title-fold-icon" :class="{ open: frameOpen }" aria-hidden="true"></i>
        </button>
        <div v-if="frameOpen" class="text-left">
          <div class="frame-tools">
            <label class="frame-only" data-testid="frames-earned-only">
              <input type="checkbox" :checked="framesEarnedOnly" @change="toggleFramesEarnedOnly" />
              <span>{{ $t('titles.frameEarnedOnly') }}</span>
            </label>
            <router-link :to="FRAMES_CODEX_LINK" class="frame-how" data-testid="frames-how-more">
              {{ $t('titles.frameHowMore') }} <i class="fas fa-chevron-right" aria-hidden="true"></i>
            </router-link>
          </div>
          <div class="frame-group-title">{{ $t('titles.frameTiers') }}</div>
          <div class="frame-grid" data-testid="frame-tiers">
            <button
              type="button"
              class="frame-opt"
              :class="{ active: titlePrefs.frame === 'none' }"
              :disabled="titleSaving"
              @click="pickFrame('none')"
            >
              <PlayerAvatar size="md" :src="userAvatar || ''" :name="displayName || ''" :frame="null" />
              <span class="frame-opt-name">{{ $t('titles.frameOff') }}</span>
            </button>
            <button
              type="button"
              class="frame-opt"
              :class="{ active: titlePrefs.frame === 'auto' }"
              :disabled="titleSaving"
              @click="pickFrame('auto')"
            >
              <PlayerAvatar size="md" :src="userAvatar || ''" :name="displayName || ''" :frame="myEarnedFrame" />
              <span class="frame-opt-name">{{ $t('titles.frameAuto') }}</span>
              <span class="frame-opt-sub">{{ myEarnedFrame ? $t(`titles.frames.${myEarnedFrame}`) : $t('titles.frameNone') }}</span>
            </button>
            <button
              v-for="f in shownFrames(frameOptions)"
              :key="f.id"
              type="button"
              class="frame-opt"
              :class="{ active: titlePrefs.frame === f.id, locked: f.locked }"
              :disabled="titleSaving || f.locked"
              :data-frame="f.id"
              @click="pickFrame(f.id)"
            >
              <PlayerAvatar size="md" :src="userAvatar || ''" :name="displayName || ''" :frame="f.id" :still="f.locked" />
              <span class="frame-opt-name">{{ $t(`titles.frames.${f.id}`) }}</span>
            </button>
          </div>

          <!-- 主題框, 十階框 and 王座框: shown only when picked; a group with nothing to
               show says so and points at the 圖鑑 -->
          <template v-for="group in specialFrameGroups" :key="group.kind">
            <div class="frame-group-title mt-3">{{ $t(group.titleKey) }}</div>
            <div v-if="shownFrames(group.options).length" class="frame-grid" :data-testid="group.testid">
              <button
                v-for="f in shownFrames(group.options)"
                :key="f.id"
                type="button"
                class="frame-opt"
                :class="{ active: titlePrefs.frame === f.id, locked: f.locked }"
                :disabled="titleSaving || f.locked"
                :data-frame="f.id"
                @click="pickFrame(f.id)"
              >
                <PlayerAvatar size="md" :src="userAvatar || ''" :name="displayName || ''" :frame="f.id" :still="f.locked" />
                <span class="frame-opt-name">{{ $t(`titles.frames.${f.id}`) }}</span>
              </button>
            </div>
            <router-link v-else :to="FRAMES_CODEX_LINK" class="frame-none" :data-testid="`${group.testid}-none`">
              {{ $t('titles.frameNoneOfKind', { kind: $t(group.titleKey) }) }} · {{ $t('titles.frameHowMore') }}
              <i class="fas fa-chevron-right" aria-hidden="true"></i>
            </router-link>
          </template>
        </div>

        <!-- 簡化特效: this device only — frames stop moving on my screen -->
        <div class="flex justify-between items-center gap-3 mt-4 text-left" data-testid="fx-lite">
          <div class="min-w-0">
            <div class="text-white text-sm">{{ $t('profile.fxLite') }}</div>
            <div class="text-[11px] text-gray-400">{{ $t('profile.fxLiteHint') }}</div>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="fxLite"
            :aria-label="$t('profile.fxLite')"
            @click="toggleFxLite"
            class="w-12 h-6 rounded-full transition relative flex-shrink-0"
            :class="fxLite ? 'bg-emerald-600' : 'bg-slate-700'"
          >
            <div
              class="w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform"
              :class="fxLite ? 'translate-x-6' : 'translate-x-0.5'"
            ></div>
          </button>
        </div>

        <div class="flex justify-between items-center gap-3 mt-4 text-left">
          <div class="min-w-0">
            <div class="text-white text-sm">{{ $t('titles.roomTitles') }}</div>
            <div class="text-[11px] text-gray-400">{{ $t('titles.roomTitlesHint') }}</div>
          </div>
          <button
            type="button"
            @click="toggleRoomTitles"
            :disabled="titleSaving"
            class="w-12 h-6 rounded-full transition relative flex-shrink-0"
            :class="titlePrefs.showRoomTitles ? 'bg-emerald-600' : 'bg-slate-700'"
          >
            <div
              class="w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform"
              :class="titlePrefs.showRoomTitles ? 'translate-x-6' : 'translate-x-0.5'"
            ></div>
          </button>
        </div>
      </BaseCard>

      <!-- Language -->
      <BaseCard padding="md">
        <div class="flex justify-between items-center">
          <span class="text-white">{{ $t('profile.language') }}</span>
          <select
            v-model="selectedLanguage"
            @change="handleLanguageChange"
            class="bg-slate-900 border border-slate-600 rounded-lg px-3 py-1 text-white"
          >
            <option value="zh-TW">繁體中文</option>
            <option value="zh-CN">简体中文</option>
            <option value="en">English</option>
            <option value="ja">日本語</option>
          </select>
        </div>
      </BaseCard>

      <!-- Theme: folded to one row showing the current theme, like the 稱號 pickers -->
      <BaseCard padding="md">
        <button type="button" class="pv-fold" :aria-expanded="themeOpen" @click="themeOpen = !themeOpen">
          <span class="text-white">{{ $t('profile.theme') }}</span>
          <span class="pv-fold-now">{{ $t(`profile.themes.${currentTheme}.name`) }}</span>
          <i class="fas fa-chevron-down title-fold-icon" :class="{ open: themeOpen }" aria-hidden="true"></i>
        </button>
        <div v-if="themeOpen" class="grid grid-cols-2 gap-2 mt-3">
          <button
            v-for="th in themeOptions"
            :key="th.id"
            type="button"
            @click="setTheme(th.id)"
            class="theme-opt"
            :class="{ active: currentTheme === th.id }"
          >
            <span class="flex items-center justify-between gap-1">
              <span class="text-sm font-semibold text-white">{{ $t(`profile.themes.${th.id}.name`) }}</span>
              <i v-if="currentTheme === th.id" class="fas fa-check text-amber-400 text-xs"></i>
            </span>
            <span class="text-[11px] text-gray-400 leading-snug">{{ $t(`profile.themes.${th.id}.desc`) }}</span>
          </button>
        </div>
      </BaseCard>

      <!-- Sound -->
      <BaseCard padding="md">
        <div class="flex justify-between items-center">
          <span class="text-white">{{ $t('profile.sound') }}</span>
          <button
            @click="toggleSound"
            class="w-12 h-6 rounded-full transition relative"
            :class="soundEnabled ? 'bg-emerald-600' : 'bg-slate-700'"
          >
            <div
              class="w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform"
              :class="soundEnabled ? 'translate-x-6' : 'translate-x-0.5'"
            ></div>
          </button>
        </div>
      </BaseCard>

      <!-- 推播通知: real pushes to this device (開桌 / 代墊 / 賞金) -->
      <BaseCard padding="md">
        <div class="flex justify-between items-center gap-3 text-left">
          <div class="min-w-0">
            <div class="text-white">{{ $t('profile.notifications') }}</div>
            <div class="text-xs text-gray-400 mt-0.5" data-testid="push-hint">{{ $t('profile.pushHint') }}</div>
          </div>
          <button
            @click="handleToggleNotifications"
            class="w-12 h-6 rounded-full transition relative shrink-0"
            :class="notificationsEnabled ? 'bg-emerald-600' : 'bg-slate-700'"
            :disabled="notificationsBusy"
            :aria-pressed="notificationsEnabled"
            data-testid="push-toggle"
          >
            <div
              class="w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform"
              :class="notificationsEnabled ? 'translate-x-6' : 'translate-x-0.5'"
            ></div>
          </button>
        </div>
      </BaseCard>

      <!-- LINE Notify -->
      <BaseCard v-if="isLineUser" padding="md">
        <div class="flex justify-between items-center">
          <span class="text-white">{{ $t('profile.lineNotify') }}</span>
          <button
            @click="toggleLineNotify"
            class="w-12 h-6 rounded-full transition relative"
            :class="lineNotifyEnabled ? 'bg-emerald-600' : 'bg-slate-700'"
          >
            <div
              class="w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform"
              :class="lineNotifyEnabled ? 'translate-x-6' : 'translate-x-0.5'"
            ></div>
          </button>
        </div>
      </BaseCard>

      <!-- Logout (hidden inside the LINE client — logout isn't possible in LIFF) -->
      <BaseButton v-if="!isInLineClient" @click="handleLogout" variant="danger" fullWidth>
        {{ $t('auth.logout') }}
      </BaseButton>
    </div>

    <div class="mt-8 text-xs text-gray-600">
      {{ $t('profile.version') }} 10.0.0
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuth } from '../composables/useAuth.js';
import { usePushNotification } from '../composables/usePushNotification.js';
import { useNotification } from '../composables/useNotification.js';
import { useLoading } from '../composables/useLoading.js';
import { useLiff } from '../composables/useLiff.js';
import BaseCard from '../components/common/BaseCard.vue';
import BaseButton from '../components/common/BaseButton.vue';
import BaseInput from '../components/common/BaseInput.vue';
import TitleBadge from '../components/common/TitleBadge.vue';
import TitlePickGrid from '../components/common/TitlePickGrid.vue';
import PlayerAvatar from '../components/common/PlayerAvatar.vue';
import SignInMethods from '../components/profile/SignInMethods.vue';
import { useUserTitles } from '../composables/useUserTitles.js';
import { useSiteTitleStats } from '../composables/useSiteTitleStats.js';
import { apexRevealed } from '../utils/codex.js';
import {
  TITLE_FAMILIES, FRAME_TIERS, THEME_FRAMES, APEX_FRAMES, getTitleFamily, normalizeTitlePrefs,
  titleCount, earnedFrame, earnedThemeFrames, earnedApexFrames, earnedCrownFrames, CROWN_FRAMES, frameRank, wornCrowns, crownCtxOf, CROWN_TIER,
} from '../utils/titles.js';
import { STORAGE_KEYS } from '../utils/constants.js';
import { THEMES as THEME_LIST, applyTheme, resolveThemeId } from '../utils/themes.js';
import { applyFxLite, isFxLite } from '../utils/fx.js';

const { t, locale } = useI18n();
const router = useRouter();
const { displayName, isGuest, user, logout, linkEmailToGuest } = useAuth();
const { notificationsEnabled, syncNotifications, toggleNotifications } = usePushNotification();
// 推播通知 shows this device's state for whoever is signed in
watch(() => user.value?.uid, (uid) => syncNotifications(uid), { immediate: true });
const { lineNotifyEnabled, toggleLineNotify, isInLineClient } = useLiff();
const notification = useNotification();
const { withLoading } = useLoading();

const userAvatar = computed(() => user.value?.photoURL || null);
const isLineUser = computed(() => user.value?.uid?.startsWith('line_') ?? false);

const selectedLanguage = ref(locale.value);
const currentTheme = ref(resolveThemeId(localStorage.getItem(STORAGE_KEYS.THEME)));
// The theme list starts folded: one row with the current theme until opened
const themeOpen = ref(false);
const themeOptions = THEME_LIST.map((th) => ({ id: th.id }));
const soundEnabled = ref(localStorage.getItem(STORAGE_KEYS.SOUND_ENABLED) !== 'false');
// 簡化特效: stored on this device, applied to the document root (utils/fx.js)
const fxLite = ref(isFxLite(STORAGE_KEYS.FX_LITE));

const upgradeForm = ref({
  email: '',
  password: '',
  name: displayName.value || t('auth.defaultGuestName')
});
const upgradeLoading = ref(false);
const upgradeError = ref('');
const upgradeExpanded = ref(false);

// ── 稱號 ──────────────────────────────────────────────────────────
// userTitles/{uid} is server-written: read it live, save through setTitlePrefs
const {
  titles, watchMyTitles, saveTitlePrefs, titleDisplayOf, currentCrownMonth,
} = useUserTitles();
const titleModes = [
  { id: 'off', label: 'titles.modeOff' },
  { id: 'auto', label: 'titles.modeAuto' },
  { id: 'pick', label: 'titles.modePick' },
];
// 名稱風格: the same titles under other names (prefs.nameSet)
const nameSets = [
  { id: 'classic', label: 'titles.nameSetClassic' },
  { id: 'chuuni', label: 'titles.nameSetChuuni' },
];
const myTitles = computed(() => titles[user.value?.uid] || null);
const titlePrefs = computed(() => normalizeTitlePrefs(myTitles.value?.prefs));
// The stored display, re-resolved when its crown is from an older month
const myDisplay = computed(() => (myTitles.value ? titleDisplayOf(user.value?.uid) : null));
// Highest tier first, then the most recently reached, then 圖鑑 order — a
// backfill unlocks many at the same instant, and without the last key the
// order follows the map's key order, which differs between the callable's
// reply and the snapshot (the list jumped on every pick)
const familyOrder = new Map(TITLE_FAMILIES.map((f, i) => [f.id, i]));
const unlockedTitles = computed(() => Object.entries(myTitles.value?.unlocked || {})
  .filter(([id, entry]) => getTitleFamily(id) && entry?.tier > 0)
  .map(([familyId, entry]) => ({ familyId, tier: entry.tier, at: entry.at || 0 }))
  .sort((a, b) => (b.tier - a.tier) || (b.at - a.at) || (familyOrder.get(a.familyId) - familyOrder.get(b.familyId))));
// 指定 grid: the 王座 worn this month (won last month, CROWN_IDS order), then the titles
const heldCrownIds = computed(() => wornCrowns(crownCtxOf(myTitles.value, currentCrownMonth())));
const pickableTitles = computed(() => [
  ...heldCrownIds.value.map((familyId) => ({ familyId, tier: CROWN_TIER, at: 0 })),
  ...unlockedTitles.value,
]);
const titleSaving = ref(false);
// 頭像框: titles held, the frame they earn, the one shown (from the display)
const myTitleCount = computed(() => titleCount(myTitles.value?.unlocked));
// Every tier is its own title: count steps held out of all steps (28 × 10)
const totalTitleSteps = TITLE_FAMILIES.reduce((sum, f) => sum + f.tiers.length, 0);
const myEarnedFrame = computed(() => earnedFrame(myTitles.value?.unlocked));
const myFrame = computed(() => myDisplay.value?.frame || null);
// Both pickers start folded: the card is one short row each until opened
const titleOpen = ref(false);
const frameOpen = ref(false);
const frameSummary = computed(() => {
  if (titlePrefs.value.frame === 'none') return t('titles.frameOff');
  return myFrame.value ? t(`titles.frames.${myFrame.value}`) : t('titles.frameNone');
});
const frameOptions = computed(() => FRAME_TIERS.map((f) => ({
  id: f.id,
  locked: frameRank(f.id) > frameRank(myEarnedFrame.value),
})));
// 主題框: earned while the family is at its minTier
const themeFrameOptions = computed(() => {
  const earned = new Set(earnedThemeFrames(myTitles.value?.unlocked));
  return THEME_FRAMES.map((f) => ({ id: f.id, locked: !earned.has(f.id) }));
});
// 十階框: earned at the family's last step
const apexFrameOptions = computed(() => {
  const earned = new Set(earnedApexFrames(myTitles.value?.unlocked));
  return APEX_FRAMES.map((f) => ({ id: f.id, locked: !earned.has(f.id) }));
});
// 王座框: wearable the month after its crown is won
const crownFrameOptions = computed(() => {
  const earned = new Set(earnedCrownFrames(crownCtxOf(myTitles.value, currentCrownMonth())));
  return CROWN_FRAMES.map((f) => ({ id: f.id, locked: !earned.has(f.id) }));
});
// The 十階框 group stays out until someone anywhere reaches a title's last
// step (site-wide counts, read when the picker opens, or my own doc)
const { siteStats, loadSiteStats } = useSiteTitleStats();
watch(frameOpen, (open) => {
  if (open && user.value?.uid) loadSiteStats();
});
const apexShown = computed(() => apexRevealed(siteStats.value, [myTitles.value]));
const specialFrameGroups = computed(() => [
  { kind: 'theme', titleKey: 'titles.frameThemes', testid: 'frame-themes', options: themeFrameOptions.value },
  { kind: 'apex', titleKey: 'titles.frameApex', testid: 'frame-apex', options: apexFrameOptions.value },
  { kind: 'crown', titleKey: 'titles.frameCrowns', testid: 'frame-crowns', options: crownFrameOptions.value },
].filter((group) => group.kind !== 'apex' || apexShown.value));

// 只顯示已獲得: on unless turned off on this device (try/catch: storage can be
// blocked)
const FRAMES_CODEX_LINK = { path: '/titles', query: { tab: 'frames' } };
function readFramesEarnedOnly() {
  try {
    return localStorage.getItem(STORAGE_KEYS.FRAMES_EARNED_ONLY) !== 'false';
  } catch {
    return true;
  }
}
const framesEarnedOnly = ref(readFramesEarnedOnly());
function toggleFramesEarnedOnly() {
  framesEarnedOnly.value = !framesEarnedOnly.value;
  try {
    localStorage.setItem(STORAGE_KEYS.FRAMES_EARNED_ONLY, String(framesEarnedOnly.value));
  } catch {
    // this device only; nothing to do when it can't be stored
  }
}
// The options a group shows: the locked ones only with the toggle off
function shownFrames(options) {
  return framesEarnedOnly.value ? options.filter((f) => !f.locked) : options;
}

let stopTitles = () => {};
watch(() => user.value?.uid, (uid) => {
  stopTitles();
  stopTitles = watchMyTitles(uid);
}, { immediate: true });
onBeforeUnmount(() => stopTitles());

async function saveTitles(prefs) {
  if (!user.value?.uid || titleSaving.value) return;
  titleSaving.value = true;
  try {
    // A Cloud Function (setTitlePrefs): a cold start can take a few seconds
    await withLoading(() => saveTitlePrefs(user.value.uid, prefs), t('loading.saving'));
  } catch (error) {
    console.error('[titles] save failed', error);
    notification.error(t('titles.saveFailed'));
  } finally {
    titleSaving.value = false;
  }
}

function setTitleMode(mode) {
  if (mode === titlePrefs.value.mode) return;
  if (mode !== 'pick') {
    saveTitles({ mode });
    return;
  }
  // 指定 needs a title: keep the last pick, else what's shown now, else the
  // first in the grid (a held crown or the best title)
  const pickable = new Set(pickableTitles.value.map((item) => item.familyId));
  const titleId = [titlePrefs.value.titleId, myDisplay.value?.familyId, pickableTitles.value[0]?.familyId]
    .find((id) => id && pickable.has(id));
  if (titleId) saveTitles({ mode, titleId });
}

// From TitlePickGrid: a family, and which of its steps (null = its highest)
function pickTitle({ titleId, titleTier = null }) {
  const { titleId: pickedId, titleTier: pickedTier } = titlePrefs.value;
  if (titleId === pickedId && titleTier === pickedTier) return;
  saveTitles({ mode: 'pick', titleId, titleTier });
}

function setNameSet(nameSet) {
  if (nameSet !== titlePrefs.value.nameSet) saveTitles({ nameSet });
}

function pickFrame(frame) {
  if (frame !== titlePrefs.value.frame) saveTitles({ frame });
}

function toggleRoomTitles() {
  saveTitles({ showRoomTitles: !titlePrefs.value.showRoomTitles });
}

const handleLanguageChange = () => {
  locale.value = selectedLanguage.value;
  localStorage.setItem(STORAGE_KEYS.LANGUAGE, selectedLanguage.value);
};

const setTheme = (id) => {
  currentTheme.value = applyTheme(id, { storageKey: STORAGE_KEYS.THEME });
};

const toggleFxLite = () => {
  fxLite.value = applyFxLite(!fxLite.value, { storageKey: STORAGE_KEYS.FX_LITE });
};

const toggleSound = () => {
  soundEnabled.value = !soundEnabled.value;
  localStorage.setItem(STORAGE_KEYS.SOUND_ENABLED, soundEnabled.value);
};

// Why it couldn't be turned on, as the toast says it (closing the prompt: nothing)
const PUSH_ERRORS = {
  'needs-home-screen': 'profile.errors.pushNeedsHomeScreen',
  'needs-update': 'profile.errors.pushNeedsUpdate',
  blocked: 'profile.errors.notificationDenied',
  unsupported: 'profile.errors.notificationUnsupported',
  unconfigured: 'profile.errors.pushUnconfigured',
  failed: 'profile.errors.pushFailed',
};
const notificationsBusy = ref(false);
const handleToggleNotifications = async () => {
  if (notificationsBusy.value) return;
  notificationsBusy.value = true;
  try {
    const wasOn = notificationsEnabled.value;
    const result = await toggleNotifications(user.value?.uid);
    if (result.success) {
      if (!wasOn) notification.success(t('profile.pushOn'));
    } else if (PUSH_ERRORS[result.error]) {
      notification.error(t(PUSH_ERRORS[result.error]));
    }
  } finally {
    notificationsBusy.value = false;
  }
};

const handleUpgrade = async () => {
  upgradeError.value = '';
  
  if (!upgradeForm.value.email || !upgradeForm.value.password) {
    upgradeError.value = t('profile.emailPasswordRequired');
    return;
  }
  
  upgradeLoading.value = true;
  const success = await linkEmailToGuest(
    upgradeForm.value.email,
    upgradeForm.value.password,
    upgradeForm.value.name || displayName.value || t('auth.defaultGuestName')
  );
  upgradeLoading.value = false;
  
  if (success) {
    notification.success(t('profile.upgradeSuccess'));
    // Reset form
    upgradeForm.value = {
      email: '',
      password: '',
      name: ''
    };
  } else {
    upgradeError.value = t('profile.upgradeError');
  }
};

const handleLogout = async () => {
  await logout();
  router.push('/login');
};
</script>

<style scoped>
.theme-opt {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.6rem;
  border-radius: 0.75rem;
  text-align: left;
  border: 1px solid rgb(var(--tw-slate-600));
  background: rgb(var(--tw-slate-900) / 0.5);
}
.theme-opt.active { border-color: rgb(var(--tw-amber-500)); background: rgb(var(--tw-amber-500) / 0.08); }
/* Folded card (主題): label · current choice · chevron */
.pv-fold { display: flex; align-items: center; gap: 0.5rem; width: 100%; text-align: left; }
.pv-fold-now {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: 0.75rem;
  color: rgb(var(--tw-slate-300));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Folded picker row: label · what's on now · chevron */
.title-fold {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  margin-top: 0.75rem;
  padding: 0.6rem 0 0.3rem;
  border-top: 1px solid rgb(var(--tw-slate-700));
  text-align: left;
}
.title-fold + div { margin-top: 0.5rem; }
.title-fold-now {
  flex: 1;
  min-width: 0;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 0.5rem;
  overflow: hidden;
}
.title-fold-now > .title-badge { max-width: 100%; }
.title-fold-icon { flex-shrink: 0; font-size: 0.7rem; color: rgb(var(--tw-slate-400)); transition: transform 0.2s; }
.title-fold-icon.open { transform: rotate(180deg); }
.title-mode {
  padding: 0.4rem 0;
  border-radius: 0.6rem;
  font-size: 0.85rem;
  color: rgb(var(--tw-slate-300));
  border: 1px solid rgb(var(--tw-slate-600));
  background: rgb(var(--tw-slate-900) / 0.5);
}
.title-mode.active { color: rgb(var(--tw-white)); border-color: rgb(var(--tw-amber-500)); background: rgb(var(--tw-amber-500) / 0.12); font-weight: 600; }
.title-mode:disabled:not(.active) { opacity: 0.4; }
/* 名稱風格: label (it gives way) · a two-option switch that keeps its size */
.title-nameset {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-width: 0;
  margin-top: 0.75rem;
}
.title-nameset-label { font-size: 0.875rem; color: rgb(var(--tw-white)); }
.title-nameset-opts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.35rem; flex-shrink: 0; }
.title-nameset-opt { padding: 0.3rem 0.75rem; font-size: 0.8rem; white-space: nowrap; }
/* 頭像框 groups: as many columns as fit, the rest wraps */
/* 只顯示已獲得 + the way to the 圖鑑, above the groups */
.frame-tools { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.6rem; }
.frame-only { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.72rem; color: rgb(var(--tw-slate-300)); }
.frame-only input { accent-color: rgb(var(--tw-amber-500)); }
.frame-how, .frame-none { font-size: 0.72rem; color: rgb(var(--tw-amber-400)); white-space: nowrap; }
.frame-how .fa-chevron-right, .frame-none .fa-chevron-right { font-size: 0.55rem; margin-left: 0.15rem; }
.frame-none { display: block; white-space: normal; }
.frame-group-title { font-size: 0.75rem; font-weight: 600; color: rgb(var(--tw-slate-300)); margin-bottom: 0.4rem; }
.frame-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(4.25rem, 1fr)); gap: 0.5rem; }
.frame-opt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.5rem 0.25rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--tw-slate-600));
  background: rgb(var(--tw-slate-900) / 0.5);
}
.frame-opt.active { border-color: rgb(var(--tw-amber-500)); background: rgb(var(--tw-amber-500) / 0.1); }
.frame-opt.locked { border-style: dashed; background: transparent; }
.frame-opt.locked :deep(.pa) { opacity: 0.35; }
.frame-opt-name, .frame-opt-sub { max-width: 100%; overflow-wrap: anywhere; text-align: center; }
.frame-opt-name { font-size: 0.75rem; font-weight: 600; line-height: 1.25; color: rgb(var(--tw-white)); }
.frame-opt.locked .frame-opt-name { color: rgb(var(--tw-slate-400)); }
.frame-opt-sub { font-size: 0.62rem; line-height: 1.2; color: rgb(var(--tw-slate-400)); }
.expand-enter-active,
.expand-leave-active {
  transition: all 0.3s ease;
  overflow: hidden;
}

.expand-enter-from,
.expand-leave-to {
  max-height: 0;
  opacity: 0;
}

.expand-enter-to,
.expand-leave-from {
  max-height: 500px;
  opacity: 1;
}
</style>
