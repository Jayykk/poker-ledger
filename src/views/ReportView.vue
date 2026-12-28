<template>
  <div class="pt-8 px-4 pb-nav w-full max-w-md md:max-w-3xl lg:max-w-5xl mx-auto">
    <div class="flex items-center justify-between mb-6">
      <h2 class="text-2xl font-bold text-white">{{ $t('report.title') }}</h2>
      <router-link
        to="/daily-report"
        class="px-3 py-1.5 rounded-lg text-sm bg-amber-600 text-white hover:bg-amber-500 transition flex items-center gap-1.5"
      >
        <i class="fas fa-calendar-day"></i>
        {{ $t('dailyReport.title') }}
      </router-link>
    </div>

    <!-- 年度回顧, while it is open (15 Dec – 15 Jan) -->
    <router-link
      v-if="reviewYear"
      :to="`/year-review/${reviewYear}`"
      class="flex items-center gap-2 mb-6 px-4 py-3 rounded-xl text-sm font-bold text-[#fff] bg-gradient-to-r from-[#5b21b6] to-[#4338ca]"
    >
      ✨ {{ $t('yearReview.title', { year: reviewYear }) }}<i class="fas fa-chevron-right ml-auto"></i>
    </router-link>

    <!-- Tab selector -->
    <div class="flex gap-2 mb-6">
      <button
        @click="activeTab = 'recent'"
        class="px-4 py-2 rounded-lg text-sm transition"
        :class="activeTab === 'recent' ? 'bg-amber-600 text-white' : 'bg-slate-700 text-gray-300'"
      >
        {{ $t('report.recentRecords') }}
      </button>
      <button
        @click="activeTab = 'career'"
        class="px-4 py-2 rounded-lg text-sm transition"
        :class="activeTab === 'career' ? 'bg-amber-600 text-white' : 'bg-slate-700 text-gray-300'"
      >
        {{ $t('report.careerStats') }}
      </button>
    </div>

    <!-- Game Type Filter -->
    <div class="flex gap-2 mb-4">
      <button
        @click="gameTypeFilter = 'all'"
        class="px-3 py-1 rounded-lg text-sm transition"
        :class="gameTypeFilter === 'all' ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-gray-300'"
      >
        {{ $t('report.filterAll') }}
      </button>
      <button
        @click="gameTypeFilter = 'live'"
        class="px-3 py-1 rounded-lg text-sm transition"
        :class="gameTypeFilter === 'live' ? 'bg-blue-600 text-white' : 'bg-slate-700 text-gray-300'"
      >
        💵 {{ $t('report.filterLive') }}
      </button>
      <button
        @click="gameTypeFilter = 'tournament'"
        class="px-3 py-1 rounded-lg text-sm transition"
        :class="gameTypeFilter === 'tournament' ? 'bg-amber-600 text-white' : 'bg-slate-700 text-gray-300'"
      >
        🏆 {{ $t('report.filterTournament') }}
      </button>
      <button
        @click="gameTypeFilter = 'online'"
        class="px-3 py-1 rounded-lg text-sm transition"
        :class="gameTypeFilter === 'online' ? 'bg-purple-600 text-white' : 'bg-slate-700 text-gray-300'"
      >
        🌐 {{ $t('report.filterOnline') }}
      </button>
    </div>

    <!-- Recent Records Tab -->
    <div v-show="activeTab === 'recent'">
      <!-- Game count selector -->
      <div class="flex gap-2 mb-4">
        <button
          v-for="count in gameCounts"
          :key="count"
          @click="selectedGameCount = count"
          class="px-3 py-1 rounded-lg text-sm transition"
          :class="selectedGameCount === count ? 'bg-amber-600 text-white' : 'bg-slate-700 text-gray-300'"
        >
          {{ $t('report.lastNGames', { n: count }) }}
        </button>
      </div>

      <!-- Line chart for recent records -->
      <BaseCard v-show="recentRecords.length > 0" :title="$t('report.profitTrend')" padding="md" class="mb-4">
        <div class="relative h-48 w-full">
          <canvas :id="recentChartId"></canvas>
        </div>
      </BaseCard>

      <!-- Recent records list -->
      <div v-if="recentRecords.length === 0" class="text-center text-gray-500 py-6">
        {{ $t('report.noRecords') }}
      </div>
      
      <div class="grid gap-2 md:grid-cols-2">
        <div
          v-for="(record, i) in recentRecords"
          :key="i"
          @click="handleRecordClick(record)"
          class="flex items-center gap-3 p-3 rounded-lg bg-slate-700 cursor-pointer hover:bg-slate-600 transition-colors"
        >
          <!-- Game number -->
          <div class="flex-shrink-0 w-8 h-8 rounded-full bg-slate-600 flex items-center justify-center text-sm font-bold text-gray-300">
            {{ i + 1 }}
          </div>

          <!-- Game info -->
          <div class="flex-1">
            <div class="text-white font-bold">{{ record.gameName || 'Untitled' }}</div>
            <div class="text-xs text-gray-400">{{ record.dateStr }}</div>
          </div>

          <!-- Result -->
          <div class="text-right">
            <div class="text-sm text-gray-400">
              {{ record.profitCash >= 0 ? $t('report.win') : $t('report.loss') }}
            </div>
            <div
              class="text-lg font-mono font-bold"
              :class="record.profitCash >= 0 ? 'text-emerald-400' : 'text-rose-400'"
            >
              {{ record.profitCash > 0 ? '+' : '' }}${{ formatCashAmount(record.profitCash, record.cashDecimals) }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Career Stats Tab -->
    <div v-show="activeTab === 'career'">
      <!-- Charts -->
      <div class="grid gap-4 md:grid-cols-2 mb-6">
        <ProfitTrendChart :game-type-filter="gameTypeFilter" />
        <WinRateChart :game-type-filter="gameTypeFilter" />
      </div>

      <!-- Bounty games: knockouts, bounty won, mystery envelopes -->
      <BountyCareerCard v-if="gameTypeFilter !== 'cash'" class="mb-6" :uid="userStore.user?.uid || authUid" :records="userStore.history" />

      <!-- Export: what the type filter above shows, of one year or all -->
      <div v-if="userStore.history.length" class="flex gap-3 mb-6">
        <select
          v-model="exportYear"
          :aria-label="$t('report.exportYear')"
          class="px-3 rounded-lg text-sm bg-slate-700 text-white border border-slate-600"
        >
          <option value="all">{{ $t('report.allYears') }}</option>
          <option v-for="y in exportYears" :key="y" :value="y">{{ y }}</option>
        </select>
        <BaseButton @click="handleExportCSV" variant="ghost" fullWidth :disabled="!exportRecords.length">
          <i class="fas fa-file-csv mr-2"></i>{{ $t('report.exportCSVN', { n: exportRecords.length }) }}
        </BaseButton>
      </div>
    </div>
    
    <!-- Settlement Detail Modal -->
    <SettlementDetailModal
      v-model="showSettlementModal"
      :record="selectedRecord"
    />
  </div>
</template>

<script setup>
import { recordCash, formatCashAmount } from '../utils/cashRounding.js';
import { computed, ref, watch, onMounted, nextTick } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useUserStore } from '../store/modules/user.js';
import { useNotification } from '../composables/useNotification.js';
import { useChart } from '../composables/useChart.js';
import BaseButton from '../components/common/BaseButton.vue';
import BaseCard from '../components/common/BaseCard.vue';
import SettlementDetailModal from '../components/common/SettlementDetailModal.vue';
import ProfitTrendChart from '../components/chart/ProfitTrendChart.vue';
import BountyCareerCard from '../components/chart/BountyCareerCard.vue';
import { useAuthStore } from '../store/modules/auth.js';
import WinRateChart from '../components/chart/WinRateChart.vue';
import { formatNumber, formatDate } from '../utils/formatters.js';
import { useLiff } from '../composables/useLiff.js';
import { deliverCSV, filterHistory, generateCSV, historyYears } from '../utils/exportReport.js';
import { CHART_COLORS } from '../utils/constants.js';
import { openReviewYear, yearRecords } from '../utils/yearReview.js';

const { t } = useI18n();
const route = useRoute();
const userStore = useUserStore();
const authUid = computed(() => useAuthStore().user?.uid || '');
const { success, error: showError } = useNotification();
const { isInLineClient, openInBrowser } = useLiff();
const { createLineChart, destroyChart } = useChart();

const reviewYear = computed(() => {
  const year = openReviewYear();
  return year && yearRecords(authUid.value, userStore.history, year).length ? year : null;
});

const activeTab = ref('recent');
const selectedGameCount = ref(10);
const gameCounts = [5, 10, 20];
const gameTypeFilter = ref('all'); // 'all', 'live', 'online'
const recentChartId = ref(`recent-chart-${Date.now()}-${Math.floor(Math.random() * 1000)}`);

const recentRecords = computed(() => {
  // Get sorted history (newest first)
  let sorted = [...userStore.history]
    .sort((a, b) => {
      const dateA = typeof a.createdAt === 'number' ? a.createdAt : (Date.parse(a.createdAt || a.date) || 0);
      const dateB = typeof b.createdAt === 'number' ? b.createdAt : (Date.parse(b.createdAt || b.date) || 0);
      return dateB - dateA;
    });

  // Apply game type filter
  if (gameTypeFilter.value !== 'all') {
    sorted = sorted.filter(h => h.type === gameTypeFilter.value);
  }

  // Take only the requested count
  sorted = sorted.slice(0, selectedGameCount.value);
  
  // Format with date strings
  return sorted.map(h => ({
    ...h,
    profitCash: recordCash(h),
    dateStr: formatDate(h.createdAt || h.date)
  }));
});

const showSettlementModal = ref(false);
const selectedRecord = ref(null);

const handleRecordClick = (record) => {
  selectedRecord.value = record;
  showSettlementModal.value = true;
};

const exportYear = ref('all');
const exportYears = computed(() => historyYears(userStore.history));
const exportRecords = computed(() => filterHistory(userStore.history, {
  type: gameTypeFilter.value, year: exportYear.value,
}));

const handleExportCSV = async () => {
  const parts = ['poker-history'];
  if (gameTypeFilter.value !== 'all') parts.push(gameTypeFilter.value);
  parts.push(exportYear.value === 'all' ? new Date().toLocaleDateString('sv') : exportYear.value);
  const uid = authUid.value || userStore.user?.uid || '';
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  try {
    const result = await deliverCSV(generateCSV(exportRecords.value, uid), `${parts.join('-')}.csv`, {
      preferShare: isInLineClient.value || isIOS,
      canDownload: !isInLineClient.value,
    });
    if (result === 'downloaded') success(t('report.exported'));
    else if (result === 'unsupported') {
      // LINE's browser can't save files: carry on in the phone's own browser
      if (!openInBrowser('report')) showError(t('report.exportOpenBrowser'));
    }
  } catch (err) {
    console.error('CSV export failed:', err);
    showError(t('report.exportFailed'));
  }
};

const recentChartData = computed(() => {
  if (recentRecords.value.length === 0) {
    return {
      labels: [],
      datasets: [{
        label: 'Profit',
        data: [],
        borderColor: CHART_COLORS.profit,
        backgroundColor: CHART_COLORS.background,
        fill: true,
        tension: 0.4
      }]
    };
  }

  // Calculate cumulative profit (oldest first so x-axis is chronological).
  // recentRecords is sorted newest-first for the list, so we reverse for the chart.
  let accumulated = 0;
  const chronological = [...recentRecords.value].reverse();
  const data = chronological.map(record => {
    accumulated += record.profitCash;
    return Math.round(accumulated);
  });

  return {
    labels: chronological.map((_, i) => i + 1),
    datasets: [{
      label: 'Cumulative Profit',
      data,
      borderColor: CHART_COLORS.profit,
      backgroundColor: CHART_COLORS.background,
      fill: true,
      tension: 0.4
    }]
  };
});

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: false
    },
    tooltip: {
      callbacks: {
        label: (context) => {
              return `Profit: ${context.parsed.y >= 0 ? '+' : ''}$${formatNumber(context.parsed.y)}`;
        }
      }
    }
  },
  scales: {
    x: {
      display: true,
      grid: {
        display: false
      },
      ticks: {
        color: '#94a3b8'
      }
    },
    y: {
      grid: {
        color: '#334155'
      },
      ticks: {
        color: '#94a3b8',
        callback: (value) => `$${formatNumber(value)}`
      }
    }
  }
};

const renderRecentChart = () => {
  if (recentRecords.value.length === 0) {
    destroyChart();
    return;
  }
  // Always destroy+recreate synchronously. createLineChart internally calls
  // safeDestroy first, so there's no visible gap (same JS frame).
  // Clone data so Chart.js mutations don't touch Vue reactive objects.
  const data = JSON.parse(JSON.stringify(recentChartData.value));
  createLineChart(recentChartId.value, data, chartOptions);
};

// Watch the actual trigger sources.
watch([selectedGameCount, gameTypeFilter], () => {
  if (activeTab.value === 'recent') {
    nextTick(renderRecentChart);
  }
});

// Re-render when switching back to recent tab (canvas may have been hidden)
watch(activeTab, (newTab) => {
  if (newTab === 'recent') {
    nextTick(renderRecentChart);
  }
});

onMounted(() => {
  if (activeTab.value === 'recent') {
    nextTick(renderRecentChart);
  }

  // Deep-link: auto-open settlement detail when gameId is in the route
  const deepLinkGameId = route.params.gameId;
  if (deepLinkGameId) {
    const record = userStore.history.find(h => h.gameId === deepLinkGameId);
    if (record) {
      handleRecordClick(record);
    }
  }
});

// Fallback: history may load after mount (Firestore listener)
if (route.params.gameId) {
  const stopWatcher = watch(
    () => userStore.history,
    (history) => {
      if (showSettlementModal.value) return; // Already opened
      const record = history.find(h => h.gameId === route.params.gameId);
      if (record) {
        handleRecordClick(record);
        stopWatcher();
      }
    },
    { deep: true }
  );
}
</script>
