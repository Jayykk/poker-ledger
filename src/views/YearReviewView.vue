<template>
  <div ref="root" class="yr" :style="{ '--serif': serif }">
    <canvas data-canvas class="yr-canvas" aria-hidden="true"></canvas>
    <!-- Gold for the drawn trophy and crown -->
    <svg width="0" height="0" class="absolute" aria-hidden="true">
      <defs>
        <linearGradient id="yr-gold" x1="0" x2="1">
          <stop offset="0" stop-color="#8a6225" /><stop offset=".22" stop-color="#e9c877" /><stop offset=".4" stop-color="#fff3cd" />
          <stop offset=".58" stop-color="#d2a452" /><stop offset=".82" stop-color="#8f672a" /><stop offset="1" stop-color="#d9b160" />
        </linearGradient>
        <linearGradient id="yr-gold-down" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#fff0c4" /><stop offset=".5" stop-color="#d9ae5b" /><stop offset="1" stop-color="#8b6226" />
        </linearGradient>
        <symbol id="yr-spade" viewBox="0 0 24 24"><path :d="SPADE" fill="currentColor" /></symbol>
      </defs>
    </svg>

    <header class="yr-top">
      <div v-if="slides.length" class="yr-bars" aria-hidden="true">
        <i v-for="s in slides" :key="s"><b data-bar></b></i>
      </div>
      <div class="yr-top-row">
        <span class="yr-tag">{{ $t('yearReview.title', { year }) }}<b v-if="isPreview">{{ $t('yearReview.preview') }}</b></span>
        <button
          v-if="slides.length && !still && index < slides.length - 1"
          type="button" class="yr-icon ml-auto" :aria-label="$t(paused ? 'yearReview.play' : 'yearReview.pause')" @click="togglePause"
        ><i class="fas" :class="paused ? 'fa-play' : 'fa-pause'"></i></button>
        <button type="button" class="yr-icon" :aria-label="$t('common.close')" @click="close"><i class="fas fa-times"></i></button>
      </div>
    </header>

    <!-- Not open yet · closed · loading · no games -->
    <div v-if="!slides.length" class="yr-alone">
      <LoadingSpinner v-if="isOpen && !userStore.historyLoaded" />
      <template v-else>
        <div class="yr-alone-card yr-back"><svg><use href="#yr-spade" /></svg></div>
        <h2>{{ $t(isOpen ? 'yearReview.empty' : isClosed ? 'yearReview.closed' : 'yearReview.notOpen', { year }) }}</h2>
        <p v-if="!isOpen">{{ $t('yearReview.notOpenHint') }}</p>
      </template>
    </div>

    <template v-else>
      <section
        v-for="(s, i) in slides"
        :key="s"
        :data-page="s"
        class="yr-page"
        :aria-label="`${i + 1} / ${slides.length}`"
      >
        <div class="yr-col">
          <template v-if="s === 'open'">
            <div class="yr-row yr-3d" style="top: 21%">
              <div data-el="card" class="yr-pc yr-open">
                <div class="yr-back"><svg><use href="#yr-spade" /></svg></div>
                <div class="yr-face">
                  <div v-for="corner in 2" :key="corner" class="yr-corner yr-num" aria-hidden="true">{{ String(year).slice(-2) }}<svg><use href="#yr-spade" /></svg></div>
                  <div class="yr-num yr-year">{{ year }}</div>
                  <template v-if="myName"><hr><div data-fit="180" class="yr-line yr-serif yr-who">{{ myName }}</div></template>
                </div>
              </div>
            </div>
            <div class="yr-row yr-lead" style="top: 72%" data-in="2300">{{ $t('yearReview.openLine') }}</div>
          </template>

          <template v-else-if="s === 'games'">
            <div class="yr-row yr-lead" style="top: 15%" data-in="150">{{ $t('yearReview.gamesLead', { year }) }}</div>
            <div class="yr-row" style="top: 18.5%">
              <div data-el="total">
                <div data-fit="350" class="yr-line yr-total">
                  <span data-el="count" class="yr-num yr-foil">{{ review.games }}</span><span class="yr-serif yr-unit">{{ $t('yearReview.gamesUnit') }}</span>
                </div>
              </div>
            </div>
            <div class="yr-row yr-piles" :style="{ '--gap': pileGap(kinds) }" style="top: 81%" data-in="2700">
              <div v-for="kind in kinds" :key="kind.key"><b class="yr-num">{{ kind.games }}</b><span>{{ $t(`yearReview.${kind.key}`) }}</span></div>
            </div>
            <div class="yr-row yr-small" style="top: 90.5%" data-in="3200"><span v-for="fact in gameFacts" :key="fact" class="yr-fact">{{ fact }}</span></div>
          </template>

          <template v-else-if="s === 'night'">
            <div class="yr-row" style="top: 25%">
              <div class="yr-lead" data-in="1300">{{ $t('yearReview.nightLead') }}</div>
              <div data-fit="350" class="yr-line yr-serif yr-date">
                <span class="sr-only">{{ nightDate }}</span><span v-for="(letter, l) in nightDate" :key="l" data-el="letter" aria-hidden="true">{{ letter }}</span>
              </div>
              <div v-if="showMoney" data-el="amount">
                <div data-fit="340" class="yr-line yr-amount"><span data-el="amountText" class="yr-num yr-foil">+${{ formatNumber(review.bestNight.cash) }}</span></div>
              </div>
              <div class="yr-small yr-night-facts" :data-in="showMoney ? 3600 : 2700">
                <div v-if="review.bestNight.names.length" class="yr-names">{{ review.bestNight.names.slice(0, 3).join('、') }}</div>
                <div v-if="review.bestNight.champion">{{ $t('yearReview.nightChampion') }}</div>
                <div v-if="showMoney && review.net">{{ $t('yearReview.netN', { amount: formatNumber(review.net) }) }}</div>
              </div>
            </div>
          </template>

          <template v-else-if="s === 'tournament'">
            <div class="yr-row" style="top: 16%">
              <div data-el="trophy" class="yr-trophy">
                <svg viewBox="0 0 176 200" aria-hidden="true">
                  <g fill="none" stroke="url(#yr-gold)" stroke-width="8" stroke-linecap="round"><path d="M46 34H22c-3 34 12 56 40 60" /><path d="M130 34h24c3 34-12 56-40 60" /></g>
                  <path fill="url(#yr-gold)" d="M40 14h96c0 52-10 92-38 100v22h-20v-22C50 106 40 66 40 14z" />
                  <ellipse cx="88" cy="14" rx="48" ry="8" fill="#6d4b18" /><ellipse cx="88" cy="13" rx="48" ry="8" fill="none" stroke="#fff0c4" stroke-width="2" />
                  <path fill="url(#yr-gold)" d="M70 136h36l6 16H64z" /><rect x="50" y="152" width="76" height="32" rx="4" fill="#17110a" stroke="url(#yr-gold)" stroke-width="2.5" />
                  <rect x="66" y="162" width="44" height="12" rx="2" fill="url(#yr-gold)" />
                  <path d="M56 26c1 30 7 54 18 70" fill="none" stroke="#fffbe8" stroke-opacity=".75" stroke-width="5" stroke-linecap="round" />
                  <path transform="translate(70 40) scale(1.5)" fill="#7a5519" fill-opacity=".75" :d="SPADE" />
                </svg>
              </div>
            </div>
            <div class="yr-row yr-lead" style="top: 47.5%" data-in="900">{{ $t('yearReview.tournamentLead') }}</div>
            <div class="yr-row" style="top: 52.5%">
              <div data-el="headline">
                <div data-fit="350" class="yr-line yr-serif yr-headline">
                  <i18n-t :keypath="`yearReview.headline.${tournamentStats[0].key}`" :plural="tournamentStats[0].value" scope="global">
                    <template #n><span data-el="headlineNumber" class="yr-num yr-foil">{{ tournamentStats[0].value }}</span></template>
                  </i18n-t>
                </div>
              </div>
            </div>
            <div v-if="tournamentStats.length > 1" class="yr-row yr-trio" style="top: 73%" data-in="2800">
              <div v-for="stat in tournamentStats.slice(1)" :key="stat.key"><b class="yr-num">{{ stat.value }}</b><span>{{ $t(`yearReview.${stat.key}`) }}</span></div>
            </div>
          </template>

          <template v-else-if="s === 'pals'">
            <div class="yr-row yr-lead" style="top: 17%" data-in="150">{{ $t('yearReview.palsLead') }}</div>
            <!-- Dealt from the last of the ranking to the first -->
            <div class="yr-row yr-3d" style="top: 34%">
              <div
                v-for="{ pal, rank } in dealtPals"
                :key="pal.uid"
                data-el="pal"
                class="yr-pc yr-pal"
                :class="{ first: rank === 1 }"
              >
                <div class="yr-back"><svg><use href="#yr-spade" /></svg></div>
                <div class="yr-face">
                  <div class="yr-num yr-rank">{{ rank }}</div>
                  <PlayerAvatar :uid="pal.uid" :name="pal.name" size="lg" :still="rank > 1" />
                  <b>{{ pal.name || '—' }}</b>
                  <span>{{ $t('yearReview.togetherN', { n: pal.games }) }}</span>
                </div>
              </div>
            </div>
            <div class="yr-row" style="top: 69%">
              <div data-el="caption">
                <div v-if="review.pals[0].name" data-fit="340" class="yr-line yr-serif yr-pal-top">{{ $t('yearReview.palTop', { name: review.pals[0].name }) }}</div>
                <div class="yr-small">{{ $t('yearReview.palTopN', { n: review.pals[0].games }) }}</div>
              </div>
            </div>
          </template>

          <template v-else-if="s === 'honors'">
            <div class="yr-row yr-lead" style="top: 13.5%" data-in="100">{{ $t('yearReview.honorsLead') }}</div>
            <div class="yr-honors">
              <template v-if="review.titles.count">
                <div v-if="review.titles.featured.length" data-el="titles" class="yr-titles">
                  <div
                    v-for="title in review.titles.featured"
                    :key="title.familyId"
                    data-el="title"
                    class="yr-title yr-serif"
                    :class="titleRarity(title.tier, title.familyId)"
                  >
                    <span data-fit="116" class="yr-line">{{ nameOfTitle(title) }}</span><i class="yr-ring"></i><i class="yr-sheen"></i>
                  </div>
                </div>
                <div v-if="moreTitles" data-el="more" class="yr-small">
                  {{ $t(review.titles.featured.length ? 'yearReview.moreTitles' : 'yearReview.titlesN', { n: moreTitles }) }}
                </div>
              </template>
              <template v-if="review.crownCount">
                <div data-el="crown" class="yr-crown">
                  <svg viewBox="0 0 92 62" aria-hidden="true">
                    <path fill="url(#yr-gold)" d="M8 50 3 15l22 16L46 4l21 27 22-16-5 35z" /><rect x="8" y="51" width="76" height="9" rx="2.5" fill="url(#yr-gold-down)" />
                    <g fill="#fff3cd"><circle cx="46" cy="5" r="4.5" /><circle cx="4" cy="15" r="3.5" /><circle cx="88" cy="15" r="3.5" /></g>
                    <g fill="#a3283c"><circle cx="46" cy="40" r="5" /><circle cx="24" cy="42" r="3" /><circle cx="68" cy="42" r="3" /></g>
                  </svg>
                </div>
                <div data-el="throne">
                  <div data-fit="340" class="yr-line yr-serif yr-throne">
                    <i18n-t keypath="yearReview.crownsN" scope="global"><template #n><span class="yr-num yr-foil">{{ review.crownCount }}</span></template></i18n-t>
                  </div>
                </div>
                <div data-el="months" class="yr-months">
                  <div v-for="m in 12" :key="m" data-el="month" :data-crowned="crownedMonths.has(m) ? '' : undefined"><i></i>{{ m }}</div>
                </div>
                <div data-el="crowns" class="yr-small">
                  <span v-for="crown in review.crowns" :key="crown.id" class="yr-fact">{{ $t('yearReview.crownTimes', { name: $t(getTitleFamily(crown.id).tiers[0].nameKey), n: crown.months.length }) }}</span>
                </div>
              </template>
            </div>
          </template>

          <div v-else class="yr-summary">
            <div data-el="metal" class="yr-metal">
              <header><b class="yr-num yr-foil">{{ year }}</b><span class="yr-serif">{{ myName }}</span></header>
              <dl>
                <div v-for="[emoji, label, value] in rows" :key="label" data-el="row">
                  <dt><svg viewBox="0 0 24 24" aria-hidden="true"><path :d="ROW_ICONS[emoji]" /></svg>{{ label }}</dt><dd>{{ value }}</dd>
                </div>
              </dl>
              <div data-el="glare" class="yr-glare"></div>
            </div>
            <div v-if="!isPreview" data-el="share">
              <button type="button" class="yr-share" :disabled="sharing" @click="share">
                <i :class="inLine ? 'fab fa-line' : 'fas fa-share-square'"></i>{{ $t('yearReview.share') }}
              </button>
            </div>
            <p data-el="note" class="yr-small">
              {{ $t(isPreview ? 'yearReview.previewHint' : 'yearReview.shareHint') }}
              <template v-if="!isPreview && !isFinal"><br>{{ $t('yearReview.countingHint') }}</template>
            </p>
          </div>
        </div>
      </section>
      <button v-if="index > 0" type="button" class="yr-arrow prev" :aria-label="$t('yearReview.prev')" @click="stage?.prev()"><i class="fas fa-chevron-left"></i></button>
      <button v-if="index < slides.length - 1" type="button" class="yr-arrow next" :aria-label="$t('common.next')" @click="stage?.next()"><i class="fas fa-chevron-right"></i></button>
    </template>
  </div>
</template>

<script setup>
// 年度回顧「你的 2026」: one highlight a page, each with its own entrance,
// turning by itself like a story and ending in a card to share. The numbers
// come from utils/yearReview.js; the clock and the gestures are
// utils/yearReviewStage.js, what moves is utils/yearReviewScenes.js. Amounts
// are for the owner only (and not even then when the lobby's 👁 hides them);
// what is shared never has any. Open from 15 December to 15 January, counting
// games up to 31 December; ?preview=1 shows the year so far before that.
// 簡化特效 shows finished pages that don't turn by themselves; like the
// avatar frames, it is the only switch (not the system's reduced motion).
import {
  computed, onBeforeUnmount, onMounted, ref, watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import LoadingSpinner from '../components/common/LoadingSpinner.vue';
import PlayerAvatar from '../components/common/PlayerAvatar.vue';
import { useLiff } from '../composables/useLiff.js';
import { useNotification } from '../composables/useNotification.js';
import { appLink, useShare } from '../composables/useShare.js';
import { useUserTitles } from '../composables/useUserTitles.js';
import { useAuthStore } from '../store/modules/auth.js';
import { useUserStore } from '../store/modules/user.js';
import { STORAGE_KEYS } from '../utils/constants.js';
import { formatNumber } from '../utils/formatters.js';
import { isFxLite } from '../utils/fx.js';
import {
  displayNameSet, getTitleFamily, titleName, titleRarity,
} from '../utils/titles.js';
import {
  FIRST_REVIEW_YEAR, buildYearReview, defaultReviewYear, isReviewFinal, isReviewOpen, reviewClosesAt, reviewOpensAt,
} from '../utils/yearReview.js';
import { yearReviewRows, yearReviewText } from '../utils/yearReviewCard.js';
import { gameKinds, pileGap } from '../utils/yearReviewScenes.js';
import { mountYearReview } from '../utils/yearReviewStage.js';

const SPADE = 'M12 1.5C9.5 5.6 3 9 3 14a4.6 4.6 0 0 0 7.9 3.2C10.7 19.4 9.8 21.2 8.2 22.5h7.6c-1.6-1.3-2.5-3.1-2.7-5.3A4.6 4.6 0 0 0 21 14c0-5-6.5-8.4-9-12.5z';
// Line drawings for the card's rows, by the emoji the shared card uses
const ROW_ICONS = {
  '🃏': 'M6 5h6a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM14 7l5 1.3-3.2 12-3-.8',
  '🏆': 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3.5 5.3M17 6h3c0 3-1 5-3.5 5.3M12 14v4M8.5 20.5h7',
  '💰': 'M5 7a7 3 0 1 0 14 0a7 3 0 1 0-14 0M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5',
  '🎯': 'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M9.7 12a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0M12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5',
  '🔥': 'M12 3c1 4 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-3.5 2-5.5 1.5.8 2 2 2 3C12 9.5 12.5 6 12 3z',
  '👑': 'M4 18 3 8l5 3.5L12 5l4 6.5L21 8l-1 10z',
  '🎖️': 'M6.5 15a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M8.5 10.5 5.5 3h4l2.5 6 2.5-6h4l-3 7.5',
  '🤝': 'M5.5 8.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M14 9.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M3 19c0-3.5 2.5-5.5 5.5-5.5S14 15.5 14 19M15.5 14.2c3-.4 5.5 1.3 5.5 4.3',
};
// The display type is only used here, so it loads with the page
const SERIF = { 'zh-CN': 'Noto Serif SC', ja: 'Noto Serif JP' };

const { t, te, locale } = useI18n();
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
  return Number.isInteger(asked) && asked >= FIRST_REVIEW_YEAR ? asked : defaultReviewYear(now);
});
const isPreview = computed(() => now < reviewOpensAt(year.value) && route.query.preview === '1');
const isOpen = computed(() => isPreview.value || isReviewOpen(year.value, now));
const isClosed = computed(() => now >= reviewClosesAt(year.value));
const isFinal = computed(() => isReviewFinal(year.value, now));

watch(uid, (id, _old, onCleanup) => onCleanup(watchMyTitles(id)), { immediate: true });

const review = computed(() => (isOpen.value && uid.value && userStore.historyLoaded
  ? buildYearReview({ uid: uid.value, records: userStore.history, titles: titles[uid.value], year: year.value, now })
  : null));
const myName = computed(() => titles[uid.value]?.name || authStore.user?.displayName || '');
const nameOfTitle = ({ familyId, tier }) => titleName(
  { t, te }, familyId, tier, displayNameSet({ familyId, nameSet: titles[uid.value]?.prefs?.nameSet }),
);

const tournamentStats = computed(() => [
  { key: 'champion', value: review.value.champion },
  { key: 'runnerUp', value: review.value.runnerUp },
  { key: 'itm', value: review.value.itm },
  { key: 'knockouts', value: review.value.knockouts },
].filter((stat) => stat.value > 0));

const slides = computed(() => {
  const r = review.value;
  if (!r) return [];
  return [
    'open',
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
const monthName = (m) => new Date(Date.UTC(2026, m - 1, 1)).toLocaleDateString(locale.value, { month: 'short', timeZone: 'UTC' });
const nightDate = computed(() => new Date(`${review.value.bestNight.date}T00:00:00Z`)
  .toLocaleDateString(locale.value, { month: 'long', day: 'numeric', timeZone: 'UTC' }));
const rows = computed(() => yearReviewRows(review.value));
const kinds = computed(() => gameKinds(review.value));
const gameFacts = computed(() => [
  t('yearReview.nightsN', { n: review.value.nights }),
  review.value.hosted && t('yearReview.hostedN', { n: review.value.hosted }),
  review.value.busiestMonth && t('yearReview.busiest', { month: monthName(review.value.busiestMonth.month) }),
].filter(Boolean));
const dealtPals = computed(() => review.value.pals.map((pal, i) => ({ pal, rank: i + 1 })).reverse());
const moreTitles = computed(() => review.value.titles.count - review.value.titles.featured.length);
const crownedMonths = computed(() => new Set(review.value.crowns.flatMap((crown) => crown.months)));

// ── Pages ──
const root = ref(null);
const index = ref(0);
const paused = ref(false);
const still = isFxLite(STORAGE_KEYS.FX_LITE);
const serifFont = SERIF[locale.value] || 'Noto Serif TC';
const serif = `'Playfair Display', '${serifFont}', serif`;
let stage = null;

const loadFonts = () => new Promise((resolve) => {
  const id = `year-review-${serifFont.replaceAll(' ', '-')}`;
  if (document.getElementById(id)) { resolve(); return; }
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${serifFont.replaceAll(' ', '+')}:wght@900&family=Playfair+Display:wght@900&display=swap`;
  link.onload = resolve;
  link.onerror = resolve;
  document.head.append(link);
});

const onChange = (at) => {
  index.value = at.index;
  paused.value = at.paused;
};
const openStage = async () => {
  stage = mountYearReview(root.value, { still, onChange });
  stage.setPages(slides.value, review.value);
  // Measuring the lines is what makes the browser fetch the fonts
  const fonts = loadFonts().then(() => {
    stage?.resize();
    return document.fonts?.ready;
  });
  fonts.then(() => stage?.resize());
  await Promise.race([fonts, new Promise((resolve) => { setTimeout(resolve, 1500); })]);
  stage?.play();
};
onMounted(() => {
  // The markup is up by the time this runs (post); titles may arrive later
  watch([slides, review, locale], () => {
    if (!slides.value.length) {
      stage?.destroy();
      stage = null;
    } else if (stage) stage.setPages(slides.value, review.value);
    else openStage();
  }, { immediate: true, flush: 'post' });
});
onBeforeUnmount(() => {
  stage?.destroy();
  stage = null;
});

const togglePause = () => stage?.setPaused(!paused.value);
const close = () => (window.history.state?.back ? router.back() : router.replace('/lobby'));

// ── Share ──
const sharing = ref(false);
const share = async () => {
  const name = myName.value;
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
/* Fixed colours, not the themed slate / white: it looks the same in every
   theme. Sizes are in --u, set by yearReviewStage.js: a page is 390 wide. */
.yr {
  --u: 1px;
  position: fixed; inset: 0; z-index: 10010; overflow: hidden;
  background: radial-gradient(circle at 50% 42%, #225c42, #07100d 75%); color: #f4ecdc;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none;
}
.yr-canvas { position: absolute; inset: 0; width: 100%; height: 100%; }

/* ── Bars, title, buttons ── */
.yr-top {
  position: absolute; inset: 0 0 auto; z-index: 5; width: 100%; max-width: 48rem; margin: 0 auto;
  padding: calc(env(safe-area-inset-top, 0px) + 0.75rem) 1rem 0; transition: opacity 0.25s;
}
.holding .yr-top { opacity: 0; }
.yr-bars { display: flex; gap: 0.25rem; }
.yr-bars i { flex: 1; height: 2.5px; border-radius: 3px; background: rgb(244 236 220 / 0.22); overflow: hidden; }
.yr-bars b { display: block; height: 100%; background: linear-gradient(90deg, #cda558, #fff0c4); transform: scaleX(0); transform-origin: left; }
.yr-top-row { display: flex; align-items: center; margin-top: 0.25rem; }
.yr-tag { font-size: 0.85rem; letter-spacing: 0.08em; color: #cbc2ad; }
.yr-tag b { margin-left: 0.5rem; padding: 0.1rem 0.5rem; border-radius: 99px; background: #e6c47a; color: #2a1d06; font-size: 0.7rem; }
.yr-icon { width: 2.75rem; height: 2.75rem; color: #cbc2ad; }
.yr-icon:last-child { margin-right: -0.75rem; font-size: 1.15rem; }
.yr-tag:has(+ .yr-icon:last-child) { margin-right: auto; }

/* ── A page ── */
.yr-page { position: absolute; inset: 0; opacity: 0; visibility: hidden; pointer-events: none; }
.yr-page.live { visibility: visible; }
.yr-col { position: absolute; top: 0; bottom: 0; left: 50%; width: calc(var(--u) * 390); margin-left: calc(var(--u) * -195); }
.yr-row { position: absolute; left: 0; right: 0; padding: 0 calc(var(--u) * 20); text-align: center; }
.yr-3d { padding: 0; perspective: calc(var(--u) * 1050); }
.yr-lead { font-size: calc(var(--u) * 17); letter-spacing: 0.1em; color: #d9d0bc; }
.yr-small { font-size: calc(var(--u) * 13.5); line-height: 1.8; letter-spacing: 0.05em; color: #b5ac97; }
.yr-fact { display: inline-block; }
.yr-fact:not(:last-child)::after { content: '・'; margin: 0 0.4em; }
/* A line measured by data-fit */
.yr-line { display: inline-block; white-space: nowrap; }
.yr-serif, .yr-num { font-family: var(--serif); font-weight: 900; font-variant-numeric: lining-nums tabular-nums; }
.yr-foil {
  background: linear-gradient(100deg, #b98d43 0%, #f0d595 22%, #fff6d8 38%, #dcb566 52%, #a87b34 72%, #f3dca4 100%);
  background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
}

/* ── Playing cards (opening, pals) ── */
.yr-pc { position: absolute; left: 50%; top: 0; transform-style: preserve-3d; will-change: transform; }
.yr-pc > div {
  position: absolute; inset: 0; border-radius: calc(var(--u) * 12); backface-visibility: hidden; -webkit-backface-visibility: hidden;
  box-shadow: 0 calc(var(--u) * 14) calc(var(--u) * 34) rgb(0 0 0 / 0.55);
}
.yr-back { background: #10241d; border: calc(var(--u) * 1.5) solid #c9a45c; }
.yr-back::before {
  content: ''; position: absolute; inset: calc(var(--u) * 6); border: 1px solid #c9a45c88; border-radius: calc(var(--u) * 7);
  background:
    repeating-linear-gradient(45deg, transparent 0 calc(var(--u) * 7), #c9a45c3d calc(var(--u) * 7) calc(var(--u) * 8)),
    repeating-linear-gradient(-45deg, transparent 0 calc(var(--u) * 7), #c9a45c3d calc(var(--u) * 7) calc(var(--u) * 8)), #0c1b16;
}
.yr-back svg { position: absolute; inset: 0; width: 34%; margin: auto; aspect-ratio: 1; color: #d9b466; }
.yr-face {
  display: flex; flex-direction: column; align-items: center; justify-content: center; transform: rotateY(180deg);
  background: radial-gradient(circle at 30% 12%, #fffdf6, #f1e7d1 65%, #dfd0b0); color: #1a221e;
}
.yr-face::after { content: ''; position: absolute; inset: calc(var(--u) * 6); border: 1px solid #b08d4b80; border-radius: calc(var(--u) * 7); pointer-events: none; }

.yr-open { width: calc(var(--u) * 236); height: calc(var(--u) * 336); margin-left: calc(var(--u) * -118); }
.yr-corner { position: absolute; left: calc(var(--u) * 17); top: calc(var(--u) * 18); font-size: calc(var(--u) * 26); line-height: 1; }
.yr-corner + .yr-corner { inset: auto calc(var(--u) * 17) calc(var(--u) * 18) auto; transform: rotate(180deg); }
.yr-corner svg { width: calc(var(--u) * 18); height: calc(var(--u) * 18); margin: calc(var(--u) * 3) auto 0; }
.yr-year { font-size: calc(var(--u) * 72); line-height: 1; letter-spacing: -0.02em; color: #1a2a22; }
.yr-open hr { width: 46%; height: 1px; margin: calc(var(--u) * 14) 0; border: 0; background: linear-gradient(90deg, transparent, #a67c36, transparent); }
.yr-who { font-size: calc(var(--u) * 22); letter-spacing: 0.15em; text-indent: 0.15em; }

.yr-pal { width: calc(var(--u) * 112); height: calc(var(--u) * 164); margin-left: calc(var(--u) * -56); }
.yr-pal.first { z-index: 1; width: calc(var(--u) * 136); height: calc(var(--u) * 200); margin-left: calc(var(--u) * -68); }
.yr-pal .yr-face { padding: calc(var(--u) * 12); }
.yr-pal :deep(.pa) { --size: calc(var(--u) * 50); }
.yr-pal.first :deep(.pa) { --size: calc(var(--u) * 66); }
.yr-pal :deep(.pa.frame-none) { background: #b48c46; }
.yr-pal :deep(.pa-face) { background: radial-gradient(circle at 35% 25%, #3d6555, #13271f); color: #f6ecd6; }
.yr-pal :deep(.pa-initial) { font-family: var(--serif); font-size: calc(var(--size) * 0.42); }
.yr-rank { position: absolute; left: calc(var(--u) * 13); top: calc(var(--u) * 10); font-size: calc(var(--u) * 20); line-height: 1.2; color: #8d6625; }
.yr-pal b { max-width: 100%; margin-top: calc(var(--u) * 13); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: calc(var(--u) * 15); }
.yr-pal.first b { font-size: calc(var(--u) * 19); }
.yr-pal .yr-face > span:last-child { margin-top: calc(var(--u) * 3); font-size: calc(var(--u) * 11.5); color: #6c614b; }
.yr-pal-top { font-size: calc(var(--u) * 25); letter-spacing: 0.06em; }

/* ── 場數 ── */
.yr-total { font-size: calc(var(--u) * 148); line-height: 1.15; }
.yr-unit { margin-left: 0.4em; font-size: 0.165em; }
.yr-piles { display: flex; justify-content: center; }
.yr-piles div { width: calc(var(--u) * var(--gap)); }
.yr-piles b { display: block; font-size: calc(var(--u) * 25); line-height: 1.3; }
.yr-piles span { font-size: calc(var(--u) * 13.5); letter-spacing: 0.05em; color: #b5ac97; }

/* ── 最精彩的一晚 ── */
.yr-date { margin-top: calc(var(--u) * 6); font-size: calc(var(--u) * 62); line-height: 1.5; letter-spacing: 0.04em; }
.yr-date span { display: inline-block; white-space: pre; }
.yr-amount { font-size: calc(var(--u) * 46); line-height: 1.5; }
.yr-night-facts { margin-top: calc(var(--u) * 14); color: #c9c3b6; }
.yr-names { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }

/* ── 錦標賽 ── */
.yr-trophy { width: calc(var(--u) * 194); margin: 0 auto; }
.yr-headline { font-size: calc(var(--u) * 26); line-height: 1.1; }
.yr-headline .yr-num { margin: 0 0.1em; font-size: 3.5em; }
.yr-trio { display: flex; justify-content: center; }
.yr-trio div { flex: 0 0 33%; padding: calc(var(--u) * 2) calc(var(--u) * 4); }
.yr-trio div + div { border-left: 1px solid rgb(230 196 122 / 0.25); }
.yr-trio b { display: block; font-size: calc(var(--u) * 34); line-height: 1.2; }
.yr-trio span { font-size: calc(var(--u) * 12.5); letter-spacing: 0.06em; color: #b9b09a; }

/* ── 稱號與王座 ── */
.yr-honors {
  position: absolute; inset: 19% calc(var(--u) * 26) 7%; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: calc(var(--u) * 16); text-align: center;
}
.yr-titles { display: flex; flex-wrap: wrap; justify-content: center; gap: calc(var(--u) * 11); }
.yr-title {
  --c: #c9d2dd;
  position: relative; display: grid; place-items: center; width: calc(var(--u) * 160); height: calc(var(--u) * 48);
  border: 1px solid color-mix(in srgb, var(--c) 65%, transparent); border-radius: calc(var(--u) * 8);
  background: linear-gradient(165deg, rgb(255 255 255 / 0.1), transparent 45%), #111a18;
  box-shadow: inset 0 0 calc(var(--u) * 14) color-mix(in srgb, var(--c) 18%, transparent), 0 calc(var(--u) * 5) calc(var(--u) * 14) rgb(0 0 0 / 0.45);
  font-size: calc(var(--u) * 17); letter-spacing: 0.06em; color: var(--c);
}
.yr-title.rare { --c: #8fc4f5; }
.yr-title.epic { --c: #c3a3ff; }
.yr-title.legendary { --c: #f0cd7d; }
.yr-title.mythic { --c: #ff9ec7; }
.yr-title::before, .yr-title::after {
  content: ''; position: absolute; top: 50%; width: calc(var(--u) * 4); height: calc(var(--u) * 4); margin-top: calc(var(--u) * -2);
  border-radius: 50%; background: color-mix(in srgb, var(--c) 70%, #000);
}
.yr-title::before { left: calc(var(--u) * 8); }
.yr-title::after { right: calc(var(--u) * 8); }
.yr-ring, .yr-sheen { position: absolute; inset: 0; border-radius: inherit; }
.yr-ring { border: 1.5px solid var(--c); opacity: 0; }
.yr-sheen { overflow: hidden; }
.yr-sheen::after {
  content: ''; position: absolute; inset: -30% auto -30% 0; width: 45%; transform: translateX(var(--sheen, -150%)) skewX(-18deg);
  background: linear-gradient(90deg, transparent, rgb(255 248 220 / 0.5), transparent);
}
.yr-crown { width: calc(var(--u) * 92); margin-top: calc(var(--u) * 14); }
.yr-throne { font-size: calc(var(--u) * 21); line-height: 1.2; letter-spacing: 0.06em; }
.yr-throne .yr-num { margin: 0 0.12em; font-size: 2.1em; }
.yr-months { display: flex; justify-content: center; gap: calc(var(--u) * 7); font-size: calc(var(--u) * 10.5); color: #8b8472; }
.yr-months div { width: calc(var(--u) * 21); }
.yr-months i { display: block; width: calc(var(--u) * 12); height: calc(var(--u) * 12); margin: 0 auto calc(var(--u) * 5); border: 1px solid #5d5746; border-radius: 50%; }
.yr-months .on { color: #e6c47a; }
.yr-months .on i { border-color: #e6c47a; background: radial-gradient(circle at 35% 30%, #fff3cd, #d2a452); box-shadow: 0 0 calc(var(--u) * 9) rgb(230 196 122 / 0.65); }

/* ── 總結 ── */
.yr-summary {
  position: absolute; inset: 11% 0 3%; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: calc(var(--u) * 22); text-align: center; perspective: calc(var(--u) * 1200);
}
.yr-metal {
  position: relative; width: calc(var(--u) * 318); padding: calc(var(--u) * 26); border-radius: calc(var(--u) * 20); text-align: left;
  background: repeating-linear-gradient(92deg, rgb(255 255 255 / 0.018) 0 1px, transparent 1px 3px), linear-gradient(150deg, #25322c, #101815 45%, #1b2621 75%, #0c1210);
  box-shadow:
    inset 0 0 0 1px rgb(230 196 122 / 0.55), inset 0 0 0 calc(var(--u) * 5) #0e1613, inset 0 0 0 calc(var(--u) * 6) rgb(230 196 122 / 0.28),
    0 calc(var(--u) * 26) calc(var(--u) * 60) rgb(0 0 0 / 0.6);
}
.yr-metal header { display: flex; align-items: flex-end; justify-content: space-between; gap: 1em; padding-bottom: calc(var(--u) * 14); border-bottom: 1px solid rgb(230 196 122 / 0.3); }
.yr-metal header b { font-size: calc(var(--u) * 44); line-height: 1; background-position: var(--foil, 0%) 0; }
.yr-metal header span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: calc(var(--u) * 17); line-height: 1.4; letter-spacing: 0.08em; }
.yr-metal dl > div { display: flex; align-items: center; justify-content: space-between; gap: 1em; height: calc(var(--u) * 45); border-bottom: 1px solid rgb(244 236 220 / 0.07); }
.yr-metal dl > div:last-child { border: 0; }
.yr-metal dt { display: flex; flex: none; align-items: center; gap: calc(var(--u) * 12); font-size: calc(var(--u) * 14.5); letter-spacing: 0.05em; color: #c9c0ab; }
.yr-metal dt svg { width: calc(var(--u) * 18); height: calc(var(--u) * 18); fill: none; stroke: #e6c47a; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.yr-metal dd { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: calc(var(--u) * 16); font-weight: 700; }
.yr-glare {
  position: absolute; inset: 0; border-radius: inherit; pointer-events: none; mix-blend-mode: screen; background-size: 300% 100%;
  background-image: linear-gradient(115deg, transparent 32%, rgb(255 240 200 / 0.05) 40%, rgb(255 244 214 / 0.26) 50%, rgb(170 220 200 / 0.09) 58%, transparent 68%);
}
.yr-share {
  display: inline-flex; align-items: center; gap: 0.6em; min-height: 44px; padding: calc(var(--u) * 13) calc(var(--u) * 40); border-radius: 99px;
  background: linear-gradient(100deg, #cda257, #f6dfa6 45%, #d5ac60); box-shadow: 0 calc(var(--u) * 8) calc(var(--u) * 26) rgb(214 170 90 / 0.3), inset 0 1px 0 #fff3d0;
  color: #2a1d06; font-size: calc(var(--u) * 16); font-weight: 700; letter-spacing: 0.08em; white-space: nowrap;
}
.live .yr-share { pointer-events: auto; }
.yr-share:disabled { opacity: 0.6; }

/* A phone taps and swipes; the arrows are for a mouse, a keyboard and screen readers */
.yr-arrow { position: absolute; top: 50%; z-index: 5; width: 3rem; height: 3rem; margin-top: -1.5rem; border-radius: 99px; background: rgb(244 236 220 / 0.12); opacity: 0; pointer-events: none; }
.yr-arrow:focus-visible { opacity: 1; }
.yr-arrow.prev { left: max(1rem, 50% - 24rem); }
.yr-arrow.next { right: max(1rem, 50% - 24rem); }
@media (min-width: 48rem) { .yr-arrow { opacity: 1; pointer-events: auto; } }

/* ── Nothing to play ── */
.yr-alone { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.75rem; padding: 5rem 1.5rem 3rem; text-align: center; }
.yr-alone-card { position: relative; width: 7.5rem; height: 10.75rem; margin-bottom: 1.25rem; border-radius: 0.75rem; transform: rotate(-6deg); box-shadow: 0 0.9rem 2.2rem rgb(0 0 0 / 0.5); }
.yr-alone h2 { font-size: 1.35rem; font-weight: 700; }
.yr-alone p { color: #cbc2ad; }
</style>
