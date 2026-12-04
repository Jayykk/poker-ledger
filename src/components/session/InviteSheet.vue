<template>
  <Teleport to="body">
    <!-- Above the bottom nav (main.css, z-index 9999); toasts and confirm dialogs sit above this -->
    <div v-if="modelValue" class="fixed inset-0 z-[10010] bg-slate-900 overflow-y-auto overscroll-contain" data-test="invite-sheet">
      <div class="w-full max-w-md md:max-w-3xl lg:max-w-5xl mx-auto px-4 pt-4 pb-40">
        <div class="flex items-center justify-between mb-2">
          <h2 class="text-lg font-bold text-white">{{ t('session.invite.title') }}</h2>
          <button type="button" class="text-gray-400 hover:text-white p-2" :aria-label="t('common.close')" @click="close">
            <i class="fas fa-times text-lg"></i>
          </button>
        </div>
        <p class="text-xs text-gray-400 mb-4">{{ t('session.invite.hint') }}</p>

        <p v-if="!rows.length" class="text-sm text-gray-400 py-8 text-center" data-test="invite-empty">
          {{ t('session.invite.empty') }}
        </p>

        <template v-else>
          <button
            v-if="lastEventUids.length"
            type="button"
            class="mb-3 px-3 py-2 rounded-xl text-sm font-bold bg-white/10 text-white border border-white/15"
            data-test="invite-last"
            @click="pickLast"
          >
            <i class="fas fa-users mr-1" aria-hidden="true"></i>{{ t('session.invite.lastEvent', { n: lastEventUids.length }) }}
          </button>

          <ul class="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            <li v-for="row in rows" :key="row.uid">
              <label
                class="flex items-center gap-3 px-3 py-3 rounded-xl border"
                :class="row.state === 'free'
                  ? (picked.includes(row.uid) ? 'border-emerald-500/60 bg-emerald-500/10 cursor-pointer' : 'border-white/10 bg-white/5 cursor-pointer')
                  : 'border-white/5 bg-white/[0.02] opacity-60'"
              >
                <input
                  v-model="picked"
                  type="checkbox"
                  class="w-[18px] h-[18px] flex-none accent-emerald-500"
                  :value="row.uid"
                  :disabled="row.state !== 'free'"
                />
                <span class="flex-1 min-w-0 truncate text-white font-bold">{{ row.name || t('session.invite.unknown') }}</span>
                <span v-if="row.state !== 'free'" class="flex-none text-xs text-gray-400">
                  {{ row.state === 'joined' ? t('session.signedUp') : t('session.invite.stateInvited') }}
                </span>
              </label>
            </li>
          </ul>
        </template>
      </div>

      <!-- The one action, pinned to the bottom of the sheet -->
      <div v-if="rows.length" class="fixed inset-x-0 bottom-0 z-[10011] bg-slate-900/95 border-t border-white/10 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
        <div class="w-full max-w-md md:max-w-3xl lg:max-w-5xl mx-auto">
          <button
            type="button"
            class="w-full min-h-[44px] rounded-xl font-bold text-white bg-emerald-600 disabled:opacity-45"
            :disabled="!picked.length || busy"
            data-test="invite-send"
            @click="send"
          >
            {{ t('session.invite.send', { n: picked.length }) }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
// 邀請牌友: pick people from my 牌友圈 to invite to this event. They get a push
// and see the event in their lobby (sessions.invitedUids).
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { inviteCandidates } from '../../utils/sessionFlow.js';
import { ensureUserNames, userNameOf } from '../../composables/useUserNames.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  session: { type: Object, default: null },
  // my 牌友圈 (uids)
  pals: { type: Array, default: () => [] },
  // who was at the last other event of mine (uids); those I can invite get
  // picked in one tap
  lastUids: { type: Array, default: () => [] },
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue', 'invite']);
const { t } = useI18n();

const picked = ref([]);

// People who can be picked first, then the ones already in; by name in each
const rows = computed(() => inviteCandidates(props.session, props.pals)
  .map((c) => ({ ...c, name: userNameOf(c.uid) }))
  .sort((a, b) => (a.state === 'free' ? 0 : 1) - (b.state === 'free' ? 0 : 1) || a.name.localeCompare(b.name)));
const free = computed(() => new Set(rows.value.filter((r) => r.state === 'free').map((r) => r.uid)));
const lastEventUids = computed(() => [...new Set(props.lastUids)].filter((uid) => free.value.has(uid)));

function pickLast() {
  picked.value = [...new Set([...picked.value, ...lastEventUids.value])];
}
function close() {
  emit('update:modelValue', false);
}
function send() {
  const uids = picked.value.filter((uid) => free.value.has(uid));
  if (uids.length) emit('invite', uids);
}

watch(() => props.modelValue, (open) => {
  if (open) picked.value = [];
});
watch(() => [props.modelValue, props.pals.join(',')], ([open]) => {
  if (open) ensureUserNames(props.pals);
}, { immediate: true });
</script>
