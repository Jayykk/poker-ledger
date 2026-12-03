import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ref } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import zhTW from '../src/i18n/locales/zh-TW.json';

// 我的 → 登入方式: LINE state / binding, the passkey list, add and delete.
let userDoc = {};
let confirmAnswer = true;
const store = {
  user: { uid: 'me', email: '' },
  isGuest: false,
  listPasskeys: vi.fn(),
  addPasskey: vi.fn(),
  deletePasskey: vi.fn(),
  linkLine: vi.fn(),
  claimLineLinkHandoff: vi.fn(),
};
const liff = { isInitialized: ref(true), isInLineClient: ref(false), getAccessToken: vi.fn(), loginWithLiff: vi.fn() };
const toasts = { success: vi.fn(), error: vi.fn() };

vi.mock('../src/firebase-init.js', () => ({ db: {}, FUNCTIONS_REGION: 'asia-east1', FIREBASE_PROJECT_ID: 'p' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, collection, id) => ({ collection, id }),
  getDoc: async () => ({ exists: () => true, data: () => userDoc }),
}));
vi.mock('../src/store/modules/auth.js', () => ({ useAuthStore: () => store }));
vi.mock('../src/composables/useLiff.js', () => ({ useLiff: () => liff }));
vi.mock('../src/composables/useConfirm.js', () => ({ useConfirm: () => ({ confirm: async () => confirmAnswer }) }));
vi.mock('../src/composables/useNotification.js', () => ({ useNotification: () => toasts }));
vi.mock('../src/utils/passkey.js', async (orig) => ({ ...(await orig()), passkeySupported: () => true }));

const { default: SignInMethods } = await import('../src/components/profile/SignInMethods.vue');
const i18n = createI18n({ legacy: false, locale: 'zh-TW', messages: { 'zh-TW': zhTW } });

async function render() {
  const w = mount(SignInMethods, { global: { plugins: [i18n] } });
  await flushPromises();
  return w;
}

beforeEach(() => {
  vi.clearAllMocks();
  userDoc = {};
  confirmAnswer = true;
  store.user = { uid: 'me', email: '' };
  store.isGuest = false;
  store.listPasskeys.mockResolvedValue([]);
  liff.isInitialized.value = true;
  liff.getAccessToken.mockReturnValue(null);
});

describe('LINE', () => {
  it('shows a LINE account as its own sign-in', async () => {
    store.user = { uid: 'line_U1' };
    const w = await render();
    expect(w.find('[data-testid="line-method"]').text()).toContain('LINE 帳號');
    expect(w.find('[data-testid="line-link"]').exists()).toBe(false);
  });

  it('shows a bound LINE', async () => {
    userDoc = { lineUserId: 'U1' };
    const w = await render();
    expect(w.find('[data-testid="line-method"]').text()).toContain('已綁定');
  });

  it('binds right away with a LIFF token', async () => {
    liff.getAccessToken.mockReturnValue('AT');
    store.linkLine.mockResolvedValue();
    const w = await render();
    await w.find('[data-testid="line-link"]').trigger('click');
    await flushPromises();
    expect(store.linkLine).toHaveBeenCalledWith('AT');
    expect(toasts.success).toHaveBeenCalled();
  });

  it('remembers the binding and goes through LIFF login without a token', async () => {
    const w = await render();
    await w.find('[data-testid="line-link"]').trigger('click');
    expect(liff.loginWithLiff).toHaveBeenCalledWith(window.location.href);
    expect(JSON.parse(localStorage.getItem('line_link_intent')).uid).toBe('me');
    localStorage.clear();
  });

  it('explains a LINE account that already has its own account', async () => {
    liff.getAccessToken.mockReturnValue('AT');
    store.linkLine.mockRejectedValue(new Error('LINE_HAS_ACCOUNT'));
    const w = await render();
    await w.find('[data-testid="line-link"]').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('這個 LINE 已經有自己的帳號了');
  });
});

describe('passkeys', () => {
  it('nudges a guest to keep the account', async () => {
    store.isGuest = true;
    const w = await render();
    expect(w.text()).toContain('加一個通行密鑰或綁定 LINE');
    expect(w.text()).toContain('還沒有通行密鑰');
  });

  it('lists passkeys and adds one', async () => {
    store.listPasskeys
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'A', name: 'iPhone · 2026/12/02', createdAt: 1, lastUsedAt: null }]);
    store.addPasskey.mockResolvedValue({ id: 'A' });
    const w = await render();
    await w.find('[data-testid="passkey-add"]').trigger('click');
    await flushPromises();
    expect(store.addPasskey).toHaveBeenCalledWith(expect.stringMatching(/ · \d{4}\/\d{2}\/\d{2}$/));
    expect(w.find('[data-testid="passkey-list"]').text()).toContain('iPhone · 2026/12/02');
    // bound now: shown as 已綁定, no more 新增
    expect(w.find('[data-testid="passkey-add"]').exists()).toBe(false);
    expect(w.text()).toContain('已綁定');
  });

  it('says nothing when the passkey sheet is closed', async () => {
    store.addPasskey.mockRejectedValue(Object.assign(new Error('closed'), { name: 'NotAllowedError' }));
    const w = await render();
    await w.find('[data-testid="passkey-add"]').trigger('click');
    await flushPromises();
    expect(w.find('.text-rose-400').exists()).toBe(false);
  });

  it('deletes after confirming, and explains the last way in', async () => {
    store.listPasskeys.mockResolvedValue([
      { id: 'A', name: 'Mac', createdAt: 1 }, { id: 'B', name: 'iPhone', createdAt: 2 },
    ]);
    store.deletePasskey.mockResolvedValueOnce().mockRejectedValueOnce(new Error('PASSKEY_LAST_SIGN_IN'));
    const w = await render();
    const trash = () => w.findAll('[data-testid="passkey-list"] button');

    confirmAnswer = false;
    await trash()[0].trigger('click');
    await flushPromises();
    expect(store.deletePasskey).not.toHaveBeenCalled();

    confirmAnswer = true;
    await trash()[0].trigger('click');
    await flushPromises();
    expect(store.deletePasskey).toHaveBeenCalledWith('A');
    expect(trash()).toHaveLength(1);

    await trash()[0].trigger('click');
    await flushPromises();
    expect(w.text()).toContain('這是你唯一的登入方式');
    expect(trash()).toHaveLength(1);
  });
});
