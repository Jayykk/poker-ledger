import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  ALL_FRAME_IDS, APEX_FRAMES, APEX_FRAME_IDS, APEX_FRAME_MIN_TIER, CROWN_FRAME_IDS, FRAME_IDS, THEME_FRAMES,
  THEME_FRAME_IDS, TITLE_TIER_COUNT, buildUserTitles, earnedApexFrames, earnedThemeFrames, getApexFrame,
  getThemeFrame, getTitleFamily, isFrameEarned, lastingFrames, resolveFrame, trackFrames, validateTitlePrefs,
} from '../functions/src/utils/titleRules.js';
import {
  FRAME_KINDS, apexRevealed, frameKind, framesOfKind, frameStatus,
} from '../src/utils/codex.js';
import { FRAME_FX_IDS, hasFrameFx } from '../src/utils/frameFx.js';

// 十階框: a second frame per title family, earned at the family's last step.
// Earned, kept and picked like a themed frame; listed as its own group.

const read = (path) => readFileSync(resolve(__dirname, '..', path), 'utf-8');
const first = APEX_FRAMES[0];
const at = (tier) => ({ [first.family]: { tier, at: 100 + tier } });

describe('十階框 catalog', () => {
  it('one per family at most, at the last step, with ids apart from every other frame', () => {
    expect(APEX_FRAME_MIN_TIER).toBe(TITLE_TIER_COUNT);
    expect(APEX_FRAME_IDS).toEqual(APEX_FRAMES.map((f) => f.id));
    expect(new Set(APEX_FRAME_IDS).size).toBe(APEX_FRAME_IDS.length);
    expect(new Set(APEX_FRAMES.map((f) => f.family)).size).toBe(APEX_FRAMES.length);
    for (const f of APEX_FRAMES) {
      expect(f.minTier, f.id).toBe(TITLE_TIER_COUNT);
      expect(getTitleFamily(f.family)?.source, f.id).toBe('stats');
      // the family's themed frame is what it grows out of
      expect(THEME_FRAMES.some((theme) => theme.family === f.family), f.id).toBe(true);
      expect([...FRAME_IDS, ...THEME_FRAME_IDS, ...CROWN_FRAME_IDS]).not.toContain(f.id);
      expect(ALL_FRAME_IDS).toContain(f.id);
      expect(getApexFrame(f.id)).toBe(f);
      expect(getThemeFrame(f.id)).toBe(f);
    }
    expect(getApexFrame(THEME_FRAME_IDS[0])).toBeNull();
    expect(getApexFrame('gold')).toBeNull();
  });

  it('every family has one: each themed frame grows into its own 十階框', () => {
    expect(APEX_FRAMES).toHaveLength(THEME_FRAMES.length);
    for (const theme of THEME_FRAMES) {
      expect(APEX_FRAMES.filter((f) => f.family === theme.family), theme.id).toHaveLength(1);
    }
  });

  it('each has its drawing and its name in every language', () => {
    for (const id of APEX_FRAME_IDS) {
      expect(hasFrameFx(id), id).toBe(true);
      expect(FRAME_FX_IDS).toContain(id);
    }
    for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
      const t = JSON.parse(read(`src/i18n/locales/${loc}.json`)).titles;
      for (const id of APEX_FRAME_IDS) expect(t.frames[id], `${loc} ${id}`).toBeTruthy();
      expect(t.frameApex, loc).toBeTruthy();
      expect(t.codexDetail.kind.apex, loc).toBeTruthy();
      expect(t.codexDetail.unlocksApex, loc).toContain('{n}');
      // no two frames share a name
      expect(new Set(Object.values(t.frames)).size, loc).toBe(Object.keys(t.frames).length);
    }
    // each draws its themed frame whole, so the face is punched out exactly once
    const fx = read('src/utils/frameFx.js');
    for (const f of APEX_FRAMES) {
      const theme = THEME_FRAMES.find((x) => x.family === f.family);
      const start = fx.indexOf(`\n  ${f.id}(k, t) {`);
      const body = fx.slice(start, fx.indexOf('\n  },', start));
      expect(body, f.id).toContain(`DRAWERS.${theme.id}(k, t);`);
      expect(body, f.id).not.toContain('k.hole()');
    }
  });
});

describe('十階框 earned at the last step only', () => {
  it('nine steps are not enough; ten earn it for good', () => {
    expect(earnedApexFrames(at(9))).toEqual([]);
    expect(isFrameEarned(first.id, at(9))).toBe(false);
    expect(earnedApexFrames(at(10))).toEqual([first.id]);
    expect(isFrameEarned(first.id, at(10))).toBe(true);
    expect(earnedApexFrames(null)).toEqual([]);
    // an entry that expires never earns a frame
    expect(earnedApexFrames({ [first.family]: { tier: 10, at: 1, expiresAt: 9 } })).toEqual([]);
    // the themed frames are still their own list
    const theme = THEME_FRAMES.find((f) => f.family === first.family);
    expect(earnedThemeFrames(at(10))).toEqual([theme.id]);
    expect(lastingFrames(at(10))).toEqual(expect.arrayContaining([theme.id, first.id]));
    expect(lastingFrames(at(9))).not.toContain(first.id);
  });

  it('worn only when picked; auto stays the tier frame; a pick not earned falls back', () => {
    // 10 titles held: bronze
    expect(resolveFrame(at(10), { frame: 'auto' })).toBe('bronze');
    expect(resolveFrame(at(10), { frame: first.id })).toBe(first.id);
    expect(resolveFrame(at(9), { frame: first.id })).toBeNull();
    expect(validateTitlePrefs({ frame: first.id }, null, at(9)).error).toBe('frame-locked');
    expect(validateTitlePrefs({ frame: first.id }, null, at(10)).prefs.frame).toBe(first.id);
  });

  it('when it was earned is recorded like any lasting frame', () => {
    expect(trackFrames({}, at(9), at(10), 5000)[first.id]).toBe(5000);
    // earned before frames were recorded: the step's own time
    expect(trackFrames({}, at(10), at(10), 5000)[first.id]).toBe(110);
    expect(trackFrames({ [first.id]: 42 }, at(10), at(10), 5000)[first.id]).toBe(42);
    const metric = { total: {}, tournament: {} };
    const built = buildUserTitles({ ladder: 2, unlocked: at(10), prefs: { frame: first.id } }, metric, 7000);
    expect(built.display.frame).toBe(first.id);
    expect(built.frames[first.id]).toBe(110);
  });
});

describe('十階框 in the 圖鑑 and the picker', () => {
  it('its own kind, between the themed and the throne frames', () => {
    expect(FRAME_KINDS).toEqual(['tier', 'theme', 'apex', 'crown']);
    expect(framesOfKind('apex')).toEqual(APEX_FRAME_IDS);
    expect(framesOfKind('theme')).toEqual(THEME_FRAME_IDS);
    expect(frameKind(first.id)).toBe('apex');
    expect(frameKind(THEME_FRAME_IDS[0])).toBe('theme');
  });

  it('progress is the family tier out of ten', () => {
    const doc = { unlocked: at(7), frames: {} };
    expect(frameStatus(first.id, doc, '2026-12')).toMatchObject({
      kind: 'apex', earned: false, at: null, progress: { value: 7, goal: 10 },
    });
    const done = { unlocked: at(10), frames: { [first.id]: 99 } };
    expect(frameStatus(first.id, done, '2026-12')).toMatchObject({ kind: 'apex', earned: true, at: 99 });
  });

  it('hidden until someone anywhere reaches a title\'s last step, then all at once', () => {
    const steps = (n) => Array.from({ length: TITLE_TIER_COUNT }, (_, i) => (i < n ? 3 : 0));
    // nobody there yet: site counts stop at step 9, no doc at hand at 10
    expect(apexRevealed(null)).toBe(false);
    expect(apexRevealed({ titles: { [first.family]: steps(9) } }, [{ unlocked: at(9) }, null])).toBe(false);
    expect(apexRevealed({}, [{ unlocked: { [first.family]: { tier: 9 } } }])).toBe(false);
    // one player at step 10 of any family, from the site counts …
    expect(apexRevealed({ titles: { [first.family]: steps(10) } })).toBe(true);
    const other = APEX_FRAMES[APEX_FRAMES.length - 1].family;
    expect(apexRevealed({ titles: { [other]: steps(10) } }, [])).toBe(true);
    // … or from a doc at hand (me, my 牌友圈) before the counts have it
    expect(apexRevealed(null, [null, { unlocked: at(10) }])).toBe(true);
  });

  it('the 圖鑑, its detail and the picker all follow that one rule', () => {
    const view = read('src/views/TitlesView.vue');
    expect(view).toContain('const apexShown = computed(() => apexRevealed(siteStats.value, circleDocs.value));');
    expect(view).toContain("FRAME_KINDS.filter((kind) => kind !== 'apex' || apexShown.value)");
    expect(view).toContain("(frameKind(id) !== 'apex' || apexShown.value)");
    expect(view).toContain('apexShown: apexShown.value,');
    const detail = read('src/components/titles/CodexDetail.vue');
    expect(detail).toContain('...(props.ctx.apexShown ? APEX_FRAMES');
    expect(detail).toContain("if (!status || (status.kind === 'apex' && !ctx.apexShown)) return null;");
    const profile = read('src/views/ProfileView.vue');
    expect(profile).toContain('const apexShown = computed(() => apexRevealed(siteStats.value, [myTitles.value]));');
    expect(profile).toContain(".filter((group) => group.kind !== 'apex' || apexShown.value));");
  });

  it('the picker lists them as a group; a title\'s detail links both of its frames', () => {
    const profile = read('src/views/ProfileView.vue');
    expect(profile).toContain("{ kind: 'apex', titleKey: 'titles.frameApex', testid: 'frame-apex', options: apexFrameOptions.value },");
    expect(profile).toMatch(/const earned = new Set\(earnedApexFrames\(myTitles\.value\?\.unlocked\)\);\s*return APEX_FRAMES\.map\(\(f\) => \(\{ id: f\.id, locked: !earned\.has\(f\.id\) \}\)\);/);
    const detail = read('src/components/titles/CodexDetail.vue');
    expect(detail).toContain('v-for="frame in view.frames"');
    expect(detail).toContain("frame.apex ? 'titles.codexDetail.unlocksApex' : 'titles.codexDetail.unlocksFrame'");
    expect(detail).toContain("status.kind === 'theme' || status.kind === 'apex'");
  });
});
