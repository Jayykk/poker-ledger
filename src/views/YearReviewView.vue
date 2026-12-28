<template>
  <div class="yr" @keydown.left="go(index - 1)" @keydown.right="go(index + 1)">
    <header class="yr-top">
      <div v-if="slides.length" class="yr-bars" aria-hidden="true">
        <span v-for="(s, i) in slides" :key="s" :class="{ on: i <= index }"></span>
      </div>
      <div class="yr-top-row">
        <span class="yr-tag">{{ $t('yearReview.title', { year }) }}<b v-if="isPreview">{{ $t('yearReview.preview') }}</b></span>
        <button type="button" class="yr-close" :aria-label="$t('common.close')" @click="close"><i class="fas fa-times"></i></button>
      </div>
    </header>

    <!-- Not open yet · loading · no games -->
    <div v-if="!slides.length" class="yr-slide yr-bg-games yr-alone">
      <div class="yr-in">
        <template v-if="!isOpen">
          <div class="yr-emoji">🎁</div>
          <h2>{{ $t('yearReview.notOpen', { year }) }}</h2>
          <p>{{ $t('yearReview.notOpenHint') }}</p>
        </template>
        <LoadingSpinner v-else-if="!userStore.historyLoaded" />
        <template v-else>
          <div class="yr-emoji">🃏</div>
          <h2>{{ $t('yearReview.empty', { year }) }}</h2>
        </template>
      </div>
    </div>

    <template v-else>
      <div ref="track" class="yr-track" tabindex="0" @scroll.passive="onScroll">
        <section
          v-for="(s, i) in slides"
          :key="s"
          class="yr-slide"
          :class="[`yr-bg-${s}`, { seen: seen >= i }]"
          :aria-label="`${i + 1} / ${slides.length}`"
        >
          <div class="yr-in">
            <template v-if="s === 'games'">
              <p>{{ $t('yearReview.gamesLead', { year }) }}</p>
              <div class="yr-big">{{ review.games }}<small>{{ $t('yearReview.gamesUnit') }}</small></div>
              <div class="yr-chips">
                <span v-if="review.cashGames">💵 {{ $t('yearReview.cashN', { n: review.cashGames }) }}</span>
                <span v-if="review.tournamentGames">🏆 {{ $t('yearReview.tournamentN', { n: review.tournamentGames }) }}</span>
                <span>🌙 {{ $t('yearReview.nightsN', { n: review.nights }) }}</span>
                <span v-if="review.hosted">🏠 {{ $t('yearReview.hostedN', { n: review.hosted }) }}</span>
              </div>
              <p v-if="review.busiestMonth" class="yr-note">
                {{ $t('yearReview.busiest', { month: monthName(review.busiestMonth.month), n: review.busiestMonth.games }) }}
              </p>
            </template>

            <template v-else-if="s === 'night'">
              <p>{{ $t('yearReview.nightLead') }}</p>
              <div class="yr-big yr-mid">{{ nightDate }}</div>
              <div v-if="showMoney" class="yr-money">+${{ money(review.bestNight.cash) }}</div>
              <p class="yr-note">
                {{ review.bestNight.names.slice(0, 3).join('、') }}
                <template v-if="review.bestNight.champion"><br>🏆 {{ $t('yearReview.nightChampion') }}</template>
              </p>
              <div class="yr-chips">
                <span v-if="review.winStreak >= 3">🔥 {{ $t('yearReview.streakN', { n: review.winStreak }) }}</span>
                <span v-if="showMoney && review.net">📈 {{ $t('yearReview.netN', { amount: money(review.net) }) }}</span>
              </div>
            </template>

            <template v-else-if="s === 'tournament'">
              <p>{{ $t('yearReview.tournamentLead') }}</p>
              <div class="yr-stats">
                <div v-for="stat in tournamentStats" :key="stat.key">
                  <span>{{ stat.emoji }}</span><b>{{ stat.value }}</b><i>{{ $t(`yearReview.${stat.key}`) }}</i>
                </div>
              </div>
            </template>

            <template v-else-if="s === 'pals'">
              <p>{{ $t('yearReview.palsLead') }}</p>
              <ol class="yr-pals">
                <li v-for="(pal, p) in review.pals" :key="pal.uid">
                  <span class="yr-medal">{{ ['🥇', '🥈', '🥉'][p] }}</span>
                  <PlayerAvatar :uid="pal.uid" :name="pal.name" size="md" still />
                  <b>{{ pal.name || '—' }}</b>
                  <i>{{ $t('yearReview.togetherN', { n: pal.games }) }}</i>
                </li>
              </ol>
            </template>

            <template v-else-if="s === 'honors'">
              <p>{{ $t('yearReview.honorsLead') }}</p>
              <template v-if="review.titles.count">
                <h3>🎖️ {{ $t('yearReview.titlesN', { n: review.titles.count }) }}</h3>
                <div class="yr-badges">
                  <TitleBadge
                    v-for="title in review.titles.featured"
                    :key="title.familyId"
                    :family-id="title.familyId"
                    :tier="title.tier"
                    :name-set="nameSet"
                  />
                </div>
              </template>
              <template v-if="review.crownCount">
                <h3>👑 {{ $t('yearReview.crownsN', { n: review.crownCount }) }}</h3>
                <ul class="yr-crowns">
                  <li v-for="crown in review.crowns" :key="crown.id">
                    <b>{{ $t(getTitleFamily(crown.id).tiers[0].nameKey) }}</b>
                    <i>{{ crown.months.map(monthName).join('、') }}</i>
                  </li>
                </ul>
              </template>
            </template>

            <template v-else>
              <p>{{ $t('yearReview.summaryLead') }}</p>
              <div class="yr-card">
                <h2>{{ $t('yearReview.cardTitle', { year }) }}</h2>
                <dl>
                  <div v-for="[emoji, label, value] in rows" :key="label"><dt>{{ emoji }} {{ label }}</dt><dd>{{ value }}</dd></div>
                </dl>
              </div>
              <button v-if="!isPreview" type="button" class="yr-share" :class="{ line: inLine }" :disabled="sharing" @click="share">
                <i :class="inLine ? 'fab fa-line' : 'fas fa-share-square'"></i>{{ $t('yearReview.share') }}
              </button>
              <p class="yr-note">{{ $t(isPreview ? 'yearReview.previewHint' : 'yearReview.shareHint') }}</p>
            </template>
          </div>
        </section>
      </div>
      <button v-if="index > 0" type="button" class="yr-arrow prev" :aria-label="$t('yearReview.prev')" @click="go(index - 1)"><i class="fas fa-chevron-left"></i></button>
      <button v-if="index < slides.length - 1" type="button" class="yr-arrow next" :aria-label="$t('common.next')" @click="go(index + 1)"><i class="fas fa-chevron-right"></i></button>
    </template>
  </div>
</template>

<script setup>
// 年度回顧「你的 2026」: one highlight a page, swiped sideways, ending in a
// card to share. The numbers come from utils/yearReview.js. Amounts are for
// the owner only (and not even then when the lobby's 👁 hides them); what is
// shared never has any. Opens on 1 January; ?preview=1 shows the year so far.
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import LoadingSpinner from '../components/common/LoadingSpinner.vue';
import PlayerAvatar from '../components/common/PlayerAvatar.vue';
import TitleBadge from '../components/common/TitleBadge.vue';
import { useLiff } from '../composables/useLiff.js';
import { useNotification } from '../composables/useNotification.js';
import { appLink, useShare } from '../composables/useShare.js';
import { useUserTitles } from '../composables/useUserTitles.js';
import { useAuthStore } from '../store/modules/auth.js';
import { useUserStore } from '../store/modules/user.js';
import { STORAGE_KEYS } from '../utils/constants.js';
import { formatNumber } from '../utils/formatters.js';
import { getTitleFamily } from '../utils/titles.js';
import {
  FIRST_REVIEW_YEAR, buildYearReview, latestReviewYear, reviewOpensAt,
} from '../utils/yearReview.js';
import { yearReviewRows, yearReviewText } from '../utils/yearReviewCard.js';

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const userStore = useUserStore();
const { titles, watchMyTitles } = useUserTitles();
const { inLine, shareOut } = useShare();
const { shareYearReview } = useLiff();
const { success, error: showError } = useNotification();

const now = Date.now();
const uid = computed(() => authStore.user?.uid || '');
const year = computed(() => {
  const asked = Number(route.params.year);
  return Number.isInteger(asked) && asked >= FIRST_REVIEW_YEAR ? asked : latestReviewYear(now) || FIRST_REVIEW_YEAR;
});
const isPreview = computed(() => now < reviewOpensAt(year.value) && route.query.preview === '1');
const isOpen = computed(() => isPreview.value || now >= reviewOpensAt(year.value));

watch(uid, (id, _old, onCleanup) => onCleanup(watchMyTitles(id)), { immediate: true });

const review = computed(() => (isOpen.value && uid.value && userStore.historyLoaded
  ? buildYearReview({ uid: uid.value, records: userStore.history, titles: titles[uid.value], year: year.value, now })
  : null));
const nameSet = computed(() => titles[uid.value]?.prefs?.nameSet || '');

const tournamentStats = computed(() => [
  { key: 'champion', emoji: '🏆', value: review.value.champion },
  { key: 'runnerUp', emoji: '🥈', value: review.value.runnerUp },
  { key: 'itm', emoji: '💰', value: review.value.itm },
  { key: 'knockouts', emoji: '🎯', value: review.value.knockouts },
].filter((stat) => stat.value > 0));

const slides = computed(() => {
  const r = review.value;
  if (!r) return [];
  return [
    'games',
    r.bestNight && 'night',
    tournamentStats.value.length && 'tournament',
    r.pals.length && 'pals',
    (r.titles.count || r.crownCount) && 'honors',
    'summary',
  ].filter(Boolean);
});

const showMoney = (() => {
  try { return localStorage.getItem(STORAGE_KEYS.HIDE_CAREER_PROFIT) !== '1'; } catch { return true; }
})();
const money = (n) => formatNumber(Math.round(n));
const monthName = (m) => new Date(Date.UTC(2026, m - 1, 1)).toLocaleDateString(locale.value, { month: 'short', timeZone: 'UTC' });
const nightDate = computed(() => new Date(`${review.value.bestNight.date}T00:00:00Z`)
  .toLocaleDateString(locale.value, { month: 'long', day: 'numeric', timeZone: 'UTC' }));
const rows = computed(() => yearReviewRows(review.value));

// ── Pages ──
const track = ref(null);
const index = ref(0);
const seen = ref(0); // a page's entrance plays once
const onScroll = () => {
  const el = track.value;
  if (!el?.clientWidth) return;
  index.value = Math.round(el.scrollLeft / el.clientWidth);
  seen.value = Math.max(seen.value, index.value);
};
const go = (i) => {
  const el = track.value;
  if (!el) return;
  const to = Math.min(Math.max(i, 0), slides.value.length - 1);
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({ left: to * el.clientWidth, behavior: still ? 'auto' : 'smooth' });
};
const close = () => (window.history.state?.back ? router.back() : router.replace('/lobby'));

// ── Share ──
const sharing = ref(false);
const share = async () => {
  const name = titles[uid.value]?.name || authStore.user?.displayName || '';
  const url = appLink(`year-review/${year.value}`);
  sharing.value = true;
  try {
    if (inLine.value) {
      const result = await shareYearReview(review.value, { name, uri: url });
      if (result === 'shared') success(t('yearReview.shared'));
      else if (result === 'failed') showError(t('yearReview.shareFailed'));
      return;
    }
    await shareOut({ title: t('yearReview.title', { year: year.value }), text: yearReviewText(review.value, { name, url }) });
  } finally {
    sharing.value = false;
  }
};
</script>

<style scoped>
/* Fixed colours, not the themed slate / white: it looks the same in every theme */
.yr { position: fixed; inset: 0; z-index: 10010; background: #0f0a2a; color: #fff; overflow: hidden; }
.yr-top {
  position: absolute; inset: 0 0 auto; z-index: 2; width: 100%; max-width: 48rem; margin: 0 auto;
  padding: calc(env(safe-area-inset-top, 0px) + 0.75rem) 1rem 0;
}
.yr-bars { display: flex; gap: 0.25rem; }
.yr-bars span { flex: 1; height: 3px; border-radius: 3px; background: rgb(255 255 255 / 0.25); transition: background-color 0.3s; }
.yr-bars span.on { background: #fff; }
.yr-top-row { display: flex; align-items: center; justify-content: space-between; margin-top: 0.35rem; }
.yr-tag { font-size: 0.85rem; font-weight: 700; opacity: 0.85; }
.yr-tag b { margin-left: 0.5rem; padding: 0.1rem 0.5rem; border-radius: 99px; background: #fbbf24; color: #1c1917; font-size: 0.7rem; }
.yr-close { width: 2.75rem; height: 2.75rem; margin-right: -0.75rem; font-size: 1.15rem; }

.yr-track {
  display: flex; height: 100%; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory;
  scrollbar-width: none; outline: none; overscroll-behavior: contain;
}
.yr-track::-webkit-scrollbar { display: none; }
.yr-slide {
  flex: 0 0 100%; height: 100%; overflow-y: auto; scroll-snap-align: start; scroll-snap-stop: always;
  display: flex;
  padding: calc(env(safe-area-inset-top, 0px) + 5rem) 1.5rem calc(env(safe-area-inset-bottom, 0px) + 4.5rem);
}
/* margin:auto (not align-items) so a page taller than the screen can still scroll to its top */
.yr-in { width: 100%; max-width: 26rem; margin: auto; text-align: center; }
.yr-in > * { opacity: 0; transform: translateY(1rem); }
.yr-alone .yr-in > *, .seen .yr-in > * { opacity: 1; transform: none; transition: opacity 0.6s, transform 0.6s; }
.seen .yr-in > :nth-child(2) { transition-delay: 0.15s; }
.seen .yr-in > :nth-child(3) { transition-delay: 0.3s; }
.seen .yr-in > :nth-child(n + 4) { transition-delay: 0.45s; }

.yr-bg-games { background: radial-gradient(circle at 20% 10%, #6d28d9, transparent 60%), #1e1147; }
.yr-bg-night { background: radial-gradient(circle at 80% 15%, #0e7490, transparent 60%), #0b1f3a; }
.yr-bg-tournament { background: radial-gradient(circle at 50% 0%, #b45309, transparent 60%), #2a1206; }
.yr-bg-pals { background: radial-gradient(circle at 15% 80%, #047857, transparent 60%), #06281f; }
.yr-bg-honors { background: radial-gradient(circle at 85% 85%, #be185d, transparent 60%), #2b0a1f; }
.yr-bg-summary { background: radial-gradient(circle at 50% 100%, #4338ca, transparent 65%), #14103a; }

.yr-in p { font-size: 1.1rem; line-height: 1.6; }
.yr-in h2 { font-size: 1.4rem; font-weight: 800; }
.yr-in h3 { margin: 1.5rem 0 0.75rem; font-weight: 700; }
.yr-in .yr-note { margin-top: 1.25rem; font-size: 0.95rem; opacity: 0.8; overflow-wrap: anywhere; }
.yr-emoji { font-size: 3.5rem; line-height: 1.4; }
.yr-big { margin: 0.5rem 0 1rem; font-size: 6.5rem; font-weight: 900; line-height: 1.1; }
.yr-big small { margin-left: 0.4rem; font-size: 1.5rem; font-weight: 700; }
.yr-mid { font-size: 3.25rem; }
.yr-money { font-size: 1.9rem; font-weight: 800; color: #6ee7b7; }
.yr-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem; margin-top: 1rem; }
.yr-chips span { padding: 0.35rem 0.8rem; border-radius: 99px; background: rgb(255 255 255 / 0.14); font-size: 0.9rem; }

.yr-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-top: 1.5rem; }
.yr-stats > div { display: flex; flex-direction: column; padding: 1rem 0.5rem; border-radius: 1rem; background: rgb(255 255 255 / 0.12); }
.yr-stats > div:only-child, .yr-stats > div:last-child:nth-child(odd) { grid-column: 1 / -1; }
.yr-stats span { font-size: 1.6rem; }
.yr-stats b { font-size: 2.6rem; line-height: 1.2; }
.yr-in i:not(.fas):not(.fab) { font-style: normal; font-size: 0.85rem; opacity: 0.8; }

.yr-pals { margin-top: 1.5rem; }
.yr-pals li { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.75rem; padding: 0.85rem 1rem; border-radius: 1rem; background: rgb(255 255 255 / 0.12); text-align: left; }
.yr-pals b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.yr-pals i { flex: none; }
.yr-medal { font-size: 1.5rem; }

.yr-badges { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6rem; }
.yr-badges :deep(.title-badge) { padding: 0.3rem 0.85rem; background: #17132e; font-size: 0.95rem; }
.yr-crowns li { display: flex; justify-content: space-between; gap: 1rem; margin-bottom: 0.5rem; padding: 0.6rem 1rem; border-radius: 0.75rem; background: rgb(255 255 255 / 0.12); text-align: left; }
.yr-crowns b { flex: none; }
.yr-crowns i { text-align: right; }

.yr-card { margin: 1rem 0 1.25rem; padding: 1.25rem; border: 1px solid rgb(255 255 255 / 0.25); border-radius: 1.25rem; background: rgb(255 255 255 / 0.1); }
.yr-card dl { margin-top: 0.75rem; }
.yr-card dl > div { display: flex; justify-content: space-between; gap: 1rem; padding: 0.45rem 0; border-top: 1px solid rgb(255 255 255 / 0.12); }
.yr-card dt { flex: none; opacity: 0.85; }
.yr-card dd { min-width: 0; font-weight: 700; text-align: right; overflow-wrap: anywhere; }
.yr-share { display: inline-flex; align-items: center; gap: 0.6rem; padding: 0.85rem 2rem; border-radius: 99px; background: #fff; color: #312e81; font-weight: 800; }
.yr-share.line { background: #06c755; color: #fff; }
.yr-share:disabled { opacity: 0.6; }

.yr-arrow { position: absolute; bottom: calc(env(safe-area-inset-bottom, 0px) + 0.75rem); z-index: 2; width: 3rem; height: 3rem; border-radius: 99px; background: rgb(255 255 255 / 0.15); }
.yr-arrow.prev { left: max(1rem, 50% - 24rem); }
.yr-arrow.next { right: max(1rem, 50% - 24rem); }

@media (prefers-reduced-motion: reduce) {
  .yr-in > * { opacity: 1; transform: none; transition: none !important; }
}
</style>
