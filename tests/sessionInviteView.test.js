/**
 * SessionView 邀請牌友: the host and anyone signed up pick from their 牌友圈;
 * someone invited sees the invite and can say no; nobody else sees either.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import zhTW from '../src/i18n/locales/zh-TW.json';

const session = ref(null);
const inviteToSession = vi.fn(async (id, uids) => uids.length);
const declineInvite = vi.fn(async () => {});
const success = vi.fn();
const myHostedSessions = ref([]);
const myJoinedSessions = ref([]);
let pals = [];
const NAMES = { amy: 'Amy', bob: 'Bob', cat: 'Cat', dan: 'Dan' };

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { sessionId: 's1' }, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(async () => {}) }),
}));
vi.mock('../src/composables/useSessions.js', () => ({
  useSessions: () => ({
    session,
    loading: ref(false),
    listenSession: vi.fn(),
    getSession: vi.fn(),
    rsvp: vi.fn(),
    cancelRsvp: vi.fn(),
    activateFirstTable: vi.fn(),
    advanceToNextTable: vi.fn(),
    endSession: vi.fn(),
    deleteSession: vi.fn(),
    loadSessionSummary: vi.fn(async () => null),
    listenGameStatus: vi.fn(() => () => {}),
    isGameLive: vi.fn(async () => false),
    hasNextSlot: vi.fn(() => false),
    inviteToSession,
    declineInvite,
    myHostedSessions,
    myJoinedSessions,
  }),
}));
vi.mock('../src/composables/useLiff.js', () => ({
  useLiff: () => ({
    shareSessionInvite: vi.fn(),
    sendSessionRsvpMessage: vi.fn(),
    shareSessionTableCard: vi.fn(),
    shareSessionSummary: vi.fn(),
  }),
}));
vi.mock('../src/composables/useConfirm.js', () => ({
  useConfirm: () => ({ confirm: vi.fn(async () => true) }),
}));
vi.mock('../src/composables/useNotification.js', () => ({
  useNotification: () => ({ success, error: vi.fn() }),
}));
vi.mock('../src/composables/useEventExpenses.js', () => ({
  useEventExpenses: () => ({
    expenses: ref([]),
    recognizing: ref(false),
    listen: vi.fn(),
    stop: vi.fn(),
    saveExpense: vi.fn(),
    deleteExpense: vi.fn(),
    recognizeReceipt: vi.fn(),
  }),
  deleteEventExpenses: vi.fn(),
  prewarmReceiptRecognition: vi.fn(),
}));
vi.mock('../src/composables/useUserTitles.js', () => ({
  palsOf: () => pals,
  watchMyTitles: () => () => {},
}));
vi.mock('../src/composables/useUserNames.js', () => ({
  ensureUserNames: vi.fn(async () => {}),
  userNameOf: (uid) => NAMES[uid] || '',
}));

const { default: SessionView } = await import('../src/views/SessionView.vue');
const { useAuthStore } = await import('../src/store/modules/auth.js');

const event = (over = {}) => ({
  id: 's1',
  name: '週六局',
  hostUid: 'host',
  status: 'scheduling',
  dateTimeMs: Date.now(),
  periods: [
    { id: 'p1', type: 'cash', label: '晚上', status: 'queued', maxPlayers: 8,
      roster: [{ uid: 'host', name: 'Host' }, { uid: 'amy', name: 'Amy' }], rosterUids: ['host', 'amy'] },
  ],
  participantUids: ['host', 'amy'],
  activeSlot: null,
  ...over,
});

async function mountAs(uid, sess = event()) {
  setActivePinia(createPinia());
  useAuthStore().user = { uid, displayName: uid };
  session.value = null;
  const i18n = createI18n({ legacy: false, locale: 'zh-TW', messages: { 'zh-TW': zhTW } });
  const w = mount(SessionView, { global: { plugins: [i18n], stubs: { Teleport: true } } });
  session.value = sess;
  await flushPromises();
  return w;
}

describe('SessionView 邀請牌友', () => {
  enableAutoUnmount(afterEach);

  beforeEach(() => {
    inviteToSession.mockClear();
    declineInvite.mockClear();
    success.mockClear();
    pals = ['amy', 'bob', 'cat', 'dan'];
    myHostedSessions.value = [];
    myJoinedSessions.value = [];
  });

  it('the host picks 牌友 who are not in yet and sends the invites', async () => {
    const w = await mountAs('host', event({ invitedUids: ['cat'] }));
    expect(w.find('[data-test="invite-sheet"]').exists()).toBe(false);
    await w.find('[data-test="invite-open"]').trigger('click');

    const rows = w.findAll('[data-test="invite-sheet"] li');
    // free ones first; amy is signed up, cat already invited
    expect(rows.map((r) => r.text())).toEqual(['Bob', 'Dan', 'Amy已報名', 'Cat已邀請']);
    expect(rows.map((r) => r.find('input').element.disabled)).toEqual([false, false, true, true]);
    expect(w.find('[data-test="invite-send"]').element.disabled).toBe(true);

    await rows[0].find('input').setValue(true);
    await w.find('[data-test="invite-send"]').trigger('click');
    await flushPromises();
    expect(inviteToSession).toHaveBeenCalledWith('s1', ['bob']);
    expect(success).toHaveBeenCalledWith('已邀請 1 人');
    expect(w.find('[data-test="invite-sheet"]').exists()).toBe(false);
  });

  it('上一場的人 ticks everyone from my last event who can still be invited', async () => {
    myJoinedSessions.value = [{ id: 's0', dateTimeMs: 1, participantUids: ['host', 'amy', 'bob', 'dan', 'zed'] }];
    const w = await mountAs('amy');
    await w.find('[data-test="invite-open"]').trigger('click');
    const last = w.find('[data-test="invite-last"]');
    expect(last.text()).toContain('2');
    await last.trigger('click');
    await w.find('[data-test="invite-send"]').trigger('click');
    await flushPromises();
    expect(inviteToSession).toHaveBeenCalledWith('s1', ['bob', 'dan']);
  });

  it('who was invited and has not answered is listed for the people who can invite', async () => {
    const w = await mountAs('amy', event({ invitedUids: ['bob', 'cat', 'amy'], declinedUids: ['cat'] }));
    const pending = w.find('[data-test="invite-pending"]');
    expect(pending.text()).toContain('已邀請・未回覆（1）');
    expect(pending.findAll('li').map((li) => li.text())).toEqual(['Bob']);
  });

  it('with no 牌友 the sheet says where invites come from', async () => {
    pals = [];
    const w = await mountAs('host');
    await w.find('[data-test="invite-open"]').trigger('click');
    expect(w.find('[data-test="invite-empty"]').exists()).toBe(true);
    expect(w.find('[data-test="invite-send"]').exists()).toBe(false);
  });

  it('someone invited sees the invite over the sign-up board and can say no', async () => {
    const w = await mountAs('bob', event({ invitedUids: ['bob'] }));
    expect(w.find('[data-test="invited"]').text()).toContain('你收到這場活動的邀請');
    // not signed up: no inviting others yet
    expect(w.find('[data-test="invite-open"]').exists()).toBe(false);
    await w.find('[data-test="decline"]').trigger('click');
    await flushPromises();
    expect(declineInvite).toHaveBeenCalledWith('s1');
    expect(success).toHaveBeenCalledWith('已回覆這次不去');
  });

  it('no invite banner once declined or signed up, nor for a visitor nobody invited', async () => {
    const declined = await mountAs('bob', event({ invitedUids: ['bob'], declinedUids: ['bob'] }));
    expect(declined.find('[data-test="invited"]').exists()).toBe(false);
    const joined = await mountAs('amy', event({ invitedUids: ['amy'] }));
    expect(joined.find('[data-test="invited"]').exists()).toBe(false);
    const visitor = await mountAs('zed');
    expect(visitor.find('[data-test="invited"]').exists()).toBe(false);
    expect(visitor.find('[data-test="invite-open"]').exists()).toBe(false);
  });

  it('a finished event invites nobody', async () => {
    const w = await mountAs('host', event({ status: 'completed', invitedUids: ['bob'] }));
    expect(w.find('[data-test="invite-open"]').exists()).toBe(false);
  });
});
