import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ref } from 'vue';
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import zhTW from '../src/i18n/locales/zh-TW.json';
import { APEX_FRAME_IDS, THEME_FRAMES, FRAME_TIERS } from '../functions/src/utils/titleRules.js';
import { STORAGE_KEYS } from '../src/utils/constants.js';
import { applyFxLite, isFxLite } from '../src/utils/fx.js';

// 我的 → 頭像框: 等級框 / 主題框 / 王座框 groups, 只顯示已獲得 (on by default),
// and the 簡化特效 switch.
// 12 titles held → bronze; hotStreak at 5 earns its themed frame, hunter at 4
// doesn't yet; avenger / badBeat are hidden families not found yet.
const myDoc = {
  ladder: 2,
  unlocked: { hotStreak: { tier: 5, at: 3 }, hunter: { tier: 4, at: 2 }, regular: { tier: 3, at: 1 } },
  prefs: { mode: 'auto', frame: 'auto', nameSet: 'classic' },
  display: { familyId: 'hotStreak', tier: 5, frame: 'bronze' },
};
const calls = [];
// titleStats/global: whether anyone anywhere is at a title's last step yet
let siteStats = null;
const themed = (family) => THEME_FRAMES.find((f) => f.family === family).id;

vi.mock('../src/firebase-init.js', () => ({ db: {}, functions: {} }));
vi.mock('firebase/functions', () => ({
  httpsCallable: () => async (prefs) => {
    calls.push(prefs);
    return { data: { prefs: { ...myDoc.prefs, ...prefs }, display: { ...myDoc.display, frame: prefs.frame } } };
  },
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db, collection, id) => ({ collection, id }),
  getDoc: async (r) => (r.collection === 'titleStats'
    ? { exists: () => !!siteStats, data: () => siteStats }
    : { exists: () => true, data: () => myDoc }),
  onSnapshot: (_ref, next) => {
    Promise.resolve().then(() => next({ exists: () => true, data: () => myDoc }));
    return () => {};
  },
}));
vi.mock('../src/composables/useAuth.js', () => ({
  useAuth: () => ({
    user: ref({ uid: 'me', photoURL: '' }), displayName: ref('Me'), isGuest: ref(false),
    logout: async () => {}, linkEmailToGuest: async () => true,
  }),
}));
vi.mock('../src/composables/usePushNotification.js', () => ({
  usePushNotification: () => ({
    notificationsEnabled: ref(false), syncNotifications: () => {}, toggleNotifications: async () => ({ success: true }),
  }),
}));
vi.mock('../src/composables/useLiff.js', () => ({
  useLiff: () => ({ lineNotifyEnabled: ref(false), toggleLineNotify: () => {}, isInLineClient: ref(false) }),
}));
vi.mock('../src/composables/useNotification.js', () => ({
  useNotification: () => ({ error: () => {}, success: () => {} }),
}));
vi.mock('../src/composables/useLoading.js', () => ({ useLoading: () => ({ withLoading: (fn) => fn() }) }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: () => {} }) }));
// The 登入方式 card has its own data (passkeys, LINE binding); not under test here.
vi.mock('../src/components/profile/SignInMethods.vue', () => ({ default: { render: () => null } }));

const { default: ProfileView } = await import('../src/views/ProfileView.vue');
const i18n = createI18n({ legacy: false, locale: 'zh-TW', messages: { 'zh-TW': zhTW } });

async function openPicker() {
  const w = mount(ProfileView, { global: { plugins: [i18n], stubs: { 'router-link': RouterLinkStub } } });
  await flushPromises();
  const fold = w.findAll('button.title-fold').find((b) => b.text().includes('頭像框'));
  await fold.trigger('click');
  await flushPromises();
  return w;
}

beforeEach(() => {
  calls.length = 0;
  siteStats = null;
  localStorage.clear();
  document.documentElement.removeAttribute('data-fx');
});

describe('頭像框 picker', () => {
  it('earned only by default: off / auto / earned tier frames, earned themed ones, a note for an empty group', async () => {
    const w = await openPicker();
    expect(w.text()).toContain('等級框');
    expect(w.text()).toContain('主題框');
    expect(w.find('[data-testid="frames-earned-only"] input').element.checked).toBe(true);
    const tiers = w.find('[data-testid="frame-tiers"]');
    expect(tiers.findAll('.frame-opt')).toHaveLength(2 + 1);
    expect(tiers.findAll('[data-frame]').map((b) => b.attributes('data-frame'))).toEqual(['bronze']);
    const themes = w.find('[data-testid="frame-themes"]');
    expect(themes.findAll('[data-frame]').map((b) => b.attributes('data-frame'))).toEqual([themed('hotStreak')]);
    expect(themes.find('.frame-opt .pa').classes()).toContain(`frame-${themed('hotStreak')}`);
    // No crown frame earned: the group says so and points at the 圖鑑
    expect(w.find('[data-testid="frame-crowns"]').exists()).toBe(false);
    expect(w.find('[data-testid="frame-crowns-none"]').text()).toContain('還沒有王座框');
    // How to get one is not told here any more
    expect(w.text()).not.toContain('收集 25 個稱號');
    expect(w.findAll('[data-frame] .frame-opt-sub')).toHaveLength(0);
  });

  it('十階框: no group at all (not even 還沒有) until someone reaches a title\'s last step', async () => {
    siteStats = { titles: { netWin: [5, 4, 3, 3, 2, 2, 1, 1, 1, 0] } };
    const w = await openPicker();
    expect(w.find('[data-testid="frame-crowns-none"]').exists()).toBe(true);
    expect(w.find('[data-testid="frame-apex-none"]').exists()).toBe(false);
    await w.find('[data-testid="frames-earned-only"] input').trigger('change');
    expect(w.find('[data-testid="frame-themes"]').exists()).toBe(true);
    expect(w.find('[data-testid="frame-apex"]').exists()).toBe(false);
    expect(w.find('[data-testid="frame-apex-none"]').exists()).toBe(false);
    expect(w.text()).not.toContain(zhTW.titles.frameApex);
    for (const id of APEX_FRAME_IDS) expect(w.find(`[data-frame="${id}"]`).exists()).toBe(false);
  });

  it('turned off: every frame shows, the locked ones dashed, still and disabled; remembered on this device', async () => {
    // someone somewhere is at step 10: the 十階框 are out
    siteStats = { titles: { netWin: [5, 4, 3, 3, 2, 2, 1, 1, 1, 1] } };
    const w = await openPicker();
    await w.find('[data-testid="frames-earned-only"] input').trigger('change');
    expect(localStorage.getItem(STORAGE_KEYS.FRAMES_EARNED_ONLY)).toBe('false');
    const tiers = w.find('[data-testid="frame-tiers"]');
    expect(tiers.findAll('[data-frame]').map((b) => b.attributes('data-frame'))).toEqual(FRAME_TIERS.map((f) => f.id));
    const themes = w.find('[data-testid="frame-themes"]');
    expect(themes.findAll('[data-frame]').map((b) => b.attributes('data-frame'))).toEqual(THEME_FRAMES.map((f) => f.id));
    for (const f of THEME_FRAMES) {
      expect(themes.find(`[data-frame="${f.id}"] .frame-opt-name`).text()).toBe(zhTW.titles.frames[f.id]);
    }
    const tier = (id) => tiers.find(`[data-frame="${id}"]`);
    expect(tier('bronze').classes()).not.toContain('locked');
    expect(tier('silver').classes()).toContain('locked');
    expect(tier('silver').attributes('disabled')).toBeDefined();
    const hunter = themes.find(`[data-frame="${themed('hunter')}"]`);
    expect(hunter.classes()).toContain('locked');
    expect(hunter.attributes('disabled')).toBeDefined();
    // Hidden families not found yet: the frame's own name only, never the title's
    for (const family of ['avenger', 'badBeat']) {
      expect(themes.find(`[data-frame="${themed(family)}"]`).text()).not.toContain(zhTW.titles.families[family].t5);
    }
    expect(w.find('[data-testid="frame-crowns"]').findAll('[data-frame]')).toHaveLength(5);
    // 十階框: every one listed, none earned yet (they need a family at its last step)
    const apex = w.find('[data-testid="frame-apex"]').findAll('[data-frame]');
    expect(apex.map((b) => b.attributes('data-frame'))).toEqual(APEX_FRAME_IDS);
    expect(apex.every((b) => b.classes().includes('locked') && b.attributes('disabled') !== undefined)).toBe(true);
    // A fresh page starts from the stored choice
    const again = await openPicker();
    expect(again.find('[data-testid="frames-earned-only"] input').element.checked).toBe(false);
  });

  it('a link to the 圖鑑 頭像框 tab; the old how-to strings are gone', () => {
    const src = readFileSync(resolve(__dirname, '../src/views/ProfileView.vue'), 'utf-8');
    expect(src).toContain("const FRAMES_CODEX_LINK = { path: '/titles', query: { tab: 'frames' } };");
    expect(src).toContain(':to="FRAMES_CODEX_LINK"');
    for (const key of ['frameNeed', 'frameHint', 'frameThemesHint', 'frameThemeNeed', 'frameCrownsHint', 'frameCrownNeed']) {
      expect(src).not.toContain(`titles.${key}'`);
      expect(zhTW.titles[key]).toBeUndefined();
    }
  });

  it('picking a themed frame saves it; the summary then shows its name', async () => {
    const w = await openPicker();
    const fire = themed('hotStreak');
    await w.find(`[data-testid="frame-themes"] [data-frame="${fire}"]`).trigger('click');
    await flushPromises();
    expect(calls).toEqual([{ frame: fire }]);
    expect(w.find(`[data-frame="${fire}"]`).classes()).toContain('active');
    const fold = w.findAll('button.title-fold').find((b) => b.text().includes('頭像框'));
    expect(fold.text()).toContain(zhTW.titles.frames[fire]);
    // A locked one does nothing
    await w.find('[data-testid="frames-earned-only"] input').trigger('change');
    await w.find(`[data-testid="frame-themes"] [data-frame="${themed('hunter')}"]`).trigger('click');
    await flushPromises();
    expect(calls).toHaveLength(1);
  });

  it('the options wrap inside the card and long text breaks instead of spilling', () => {
    const src = readFileSync(resolve(__dirname, '../src/views/ProfileView.vue'), 'utf-8');
    expect(src).toMatch(/\.frame-grid \{ display: grid; grid-template-columns: repeat\(auto-fill, minmax\(4\.25rem, 1fr\)\);/);
    expect(src).toMatch(/\.frame-opt-name, \.frame-opt-sub \{ max-width: 100%; overflow-wrap: anywhere;/);
    expect(src).toMatch(/\.frame-opt \{[^}]*min-width: 0;/);
  });
});

describe('簡化特效', () => {
  it('the switch stores the flag and sets it on the document root', async () => {
    const w = mount(ProfileView, { global: { plugins: [i18n], stubs: { 'router-link': RouterLinkStub } } });
    await flushPromises();
    const row = w.find('[data-testid="fx-lite"]');
    expect(row.text()).toContain('簡化特效');
    const sw = row.find('button[role="switch"]');
    expect(sw.attributes('aria-checked')).toBe('false');

    await sw.trigger('click');
    expect(sw.attributes('aria-checked')).toBe('true');
    expect(localStorage.getItem(STORAGE_KEYS.FX_LITE)).toBe('true');
    expect(document.documentElement.getAttribute('data-fx')).toBe('lite');

    await sw.trigger('click');
    expect(sw.attributes('aria-checked')).toBe('false');
    expect(localStorage.getItem(STORAGE_KEYS.FX_LITE)).toBe('false');
    expect(document.documentElement.hasAttribute('data-fx')).toBe(false);
  });

  it('starts from the stored choice', async () => {
    localStorage.setItem(STORAGE_KEYS.FX_LITE, 'true');
    const w = mount(ProfileView, { global: { plugins: [i18n], stubs: { 'router-link': RouterLinkStub } } });
    await flushPromises();
    expect(w.find('[data-testid="fx-lite"] button[role="switch"]').attributes('aria-checked')).toBe('true');
  });

  it('applyFxLite / isFxLite: off by default, survive a storage that throws', () => {
    expect(isFxLite(STORAGE_KEYS.FX_LITE)).toBe(false);
    expect(applyFxLite(true)).toBe(true);
    expect(document.documentElement.getAttribute('data-fx')).toBe('lite');
    // Without a key nothing is stored
    expect(localStorage.getItem(STORAGE_KEYS.FX_LITE)).toBeNull();
    expect(applyFxLite(false, { storageKey: STORAGE_KEYS.FX_LITE })).toBe(false);
    expect(document.documentElement.hasAttribute('data-fx')).toBe(false);

    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private mode'); });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private mode'); });
    expect(isFxLite(STORAGE_KEYS.FX_LITE)).toBe(false);
    expect(applyFxLite(true, { storageKey: STORAGE_KEYS.FX_LITE })).toBe(true);
    expect(document.documentElement.getAttribute('data-fx')).toBe('lite');
    getItem.mockRestore();
    setItem.mockRestore();
  });

  it('read at app start, next to the theme', () => {
    const main = readFileSync(resolve(__dirname, '../src/main.js'), 'utf-8');
    expect(main).toContain('applyFxLite(isFxLite(THEME_STORAGE_KEYS.FX_LITE));');
  });

  it('the frame renderer reads the flag itself, watching the root for changes', () => {
    const src = readFileSync(resolve(__dirname, '../src/utils/frameFx.js'), 'utf-8');
    expect(src).toContain("root()?.getAttribute('data-fx') === 'lite'");
    expect(src).toContain("attributeFilter: ['data-fx', 'data-mode']");
  });
});
