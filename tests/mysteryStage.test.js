import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import { ref, nextTick, effectScope } from 'vue';

// The game listener: tests push snapshots through `emit`
let emit = null;
vi.mock('../src/firebase-init.js', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, col, id) => ({ col, id }),
  onSnapshot: (_ref, cb) => {
    emit = (data) => cb({ exists: () => true, id: 'g1', data: () => data });
    return () => {};
  },
}));

const { useMysteryStage } = await import('../src/composables/useMysteryStage.js');

const ticket = (id, envelope = null, drawnAt = null) => ({ id, by: ['p1'], holderId: 'p2', envelope, drawnAt });
const gameWith = (...tickets) => ({
  bounty: { type: 'mystery', envelopes: [{ share: 1, count: 3 }] },
  players: [{ id: 'p1', name: 'A', mysteryTickets: tickets }, { id: 'p2', name: 'B' }],
});

function setup() {
  const scope = effectScope();
  const stage = scope.run(() => useMysteryStage(ref('g1')));
  return stage;
}

describe('useMysteryStage', () => {
  beforeEach(() => { emit = null; });

  it('reveals a draw made on this screen right away', async () => {
    const s = setup();
    emit(gameWith(ticket('t1')));
    expect(s.pendingCount.value).toBe(1);
    s.markDrawn('t1', 2);
    await nextTick();
    expect(s.current.value).toMatchObject({ id: 't1', envelope: 2 });
    expect(s.pendingCount.value).toBe(0);
    // the listener bringing it back doesn't queue it twice
    emit(gameWith(ticket('t1', 2, Date.now())));
    expect(s.queue.value).toHaveLength(1);
  });

  it('a snapshot from before our own draw is not an undo', () => {
    const s = setup();
    emit(gameWith(ticket('t1')));
    s.markDrawn('t1', 0);
    s.next(); // revealed
    emit(gameWith(ticket('t1'))); // stale
    emit(gameWith(ticket('t1', 0, Date.now())));
    expect(s.queue.value).toHaveLength(0);
  });

  it('still queues draws made elsewhere, and replays a re-draw after an undo', () => {
    const s = setup();
    emit(gameWith(ticket('t1')));
    emit(gameWith(ticket('t1', 1, Date.now())));
    expect(s.current.value?.id).toBe('t1');
    s.next();
    emit(gameWith(ticket('t1'))); // undone
    emit(gameWith(ticket('t1', 2, Date.now())));
    expect(s.current.value).toMatchObject({ id: 't1', envelope: 2 });
  });

  it('ignores a draw already shown', () => {
    const s = setup();
    emit(gameWith(ticket('t1')));
    emit(gameWith(ticket('t1', 1, Date.now())));
    s.markDrawn('t1', 1);
    expect(s.queue.value).toHaveLength(1);
  });
});

describe('TV stage reveal', () => {
  const stage = fs.readFileSync('src/components/tournament/MysteryStage.vue', 'utf8');
  it('always finishes: steps time out, and the end runs in finally', () => {
    expect(stage).toMatch(/const step = \(anim, ms\) => Promise\.race/);
    expect(stage).not.toMatch(/\}\)\.finished;/);
    expect(stage).toMatch(/finally \{[\s\S]*?reveal\.value = null;[\s\S]*?emit\('done', tk\);/);
  });
  it('awaits the draw and says when it failed', () => {
    expect(stage).toContain('onDraw: { type: Function');
    expect(stage).toContain("$t('mystery.drawFailed')");
  });
  for (const f of ['src/views/TournamentClockView.vue', 'src/views/DealerClockView.vue']) {
    it(`${f}: reveals its own draw now and goes back to the clock when all are drawn`, () => {
      const v = fs.readFileSync(f, 'utf8');
      expect(v).toContain('if (ok) stageMarkDrawn(ticket.id, slot);');
      expect(v).toContain('return ok;');
      expect(v).toMatch(/!stagePending\.value\) \{\s*setMysteryStage\(false\)/);
    });
  }
});

describe('TV stage card on a phone', () => {
  const stage = fs.readFileSync('src/components/tournament/MysteryStage.vue', 'utf8');
  it('portrait screens get a wider card', () => {
    expect(stage).toMatch(/s\.height > s\.width\s*\?\s*Math\.min\(s\.width \* 0\.8, s\.height \* 0\.4\)/);
  });
  it('the card text is sized off the card (--cw), not the screen height', () => {
    expect(stage).toContain("cardEl.style.setProperty('--cw', `${W}px`);");
    expect(stage).toMatch(/\.ms-card-amt \{[^}]*font-size: calc\(var\(--cw, 30cqw\) \* 0\.18\)/);
    expect(stage).toMatch(/\.ms-card-name, \.ms-card-split \{[^}]*overflow-wrap: anywhere/);
  });
});

describe('TV stage: no spoilers behind the card', () => {
  const stage = fs.readFileSync('src/components/tournament/MysteryStage.vue', 'utf8');
  it('unrevealed draws (queued, or on screen until they land) stay off the wall and the history', () => {
    expect(stage).toContain('hold: { type: Array, default: () => [] },');
    expect(stage).toMatch(/const hidden = computed\(\(\) => new Set\(\[\s*\.\.\.props\.hold,\s*\.\.\.\(reveal\.value && !landed\.value \? \[reveal\.value\.id\] : \[\]\),/);
    expect(stage).toContain('!hiddenSlots.value.has(slot)');
    expect(stage).toMatch(/const history = computed[\s\S]*?!hidden\.value\.has\(tk\.id\)/);
  });
  it('the card rises from the middle of the wall, not its own envelope', () => {
    expect(stage).not.toContain('querySelector(`[data-slot="${slot}"]`)');
    expect(stage).not.toContain('flying:');
    expect(stage).toContain("stageEl.querySelector('.ms-wall')");
  });
  for (const f of ['src/views/TournamentClockView.vue', 'src/views/DealerClockView.vue']) {
    it(`${f} passes the queue as hold`, () => {
      expect(fs.readFileSync(f, 'utf8')).toContain(':hold="stageHold"');
    });
  }
});

describe('TV stage: switchable reveal effects', () => {
  const stage = fs.readFileSync('src/components/tournament/MysteryStage.vue', 'utf8');
  it('envelope (default), slot machine, wheel, or random — picked by the host, remembered on the screen', () => {
    expect(stage).toContain("const EFFECTS = ['envelope', 'slot', 'wheel', 'random', 'instant'];");
    // random never picks 直接揭曉
    expect(stage).toContain("? ['envelope', 'slot', 'wheel'][Math.floor(Math.random() * 3)]");
    expect(stage).toContain("if (effect === 'instant') return instantSequence(2200);");
    expect(stage).toMatch(/<label v-if="canControl" class="ms-effect">/);
    expect(stage).toContain("localStorage.setItem(EFFECT_KEY, v)");
    expect(stage).toContain("if (effect === 'slot') return slotSequence();");
    expect(stage).toContain("if (effect === 'wheel') return wheelSequence();");
  });
  it('a reveal can be skipped, or the whole queue, by whoever controls the stage', () => {
    expect(stage).toMatch(/<div v-if="reveal && canControl" class="ms-skip">/);
    expect(stage).toMatch(/<button v-if="hold\.length > 1" type="button" @click="skip\(true\)">/);
    // every wait of the reveal ends on a skip
    expect(stage).toMatch(/const wait = \(ms\) => Promise\.race\(\[\s*new Promise\(\(r\) => \{ timers\.push\(setTimeout\(r, ms\)\); \}\),\s*skipped,\s*\]\);/);
    // skipping all: queued reveals land unshown, until the queue is empty
    expect(stage).toContain('if (!skipAll.value) {');
    expect(stage).toContain('if (!tk) skipAll.value = false;');
    // a new result element per draw: the next reveal starts before the last one leaves the page,
    // and a reused element would keep its finished fade-out (opacity 0)
    expect(stage).toMatch(/<div v-if="reveal && reveal.effect !== 'envelope'" :key="reveal.id" class="ms-result"/);
    // whatever happened, the result lands and the stage moves on
    expect(stage).toMatch(/finally \{[^}]*landed\.value = true;[^}]*emit\('done', tk\);/);
  });
  it('全部抽完: system draws only, more than one waiting, a second tap to confirm', () => {
    expect(stage).toContain(`v-if="canControl && onDrawAll && drawMode !== 'manual' && pending.length > 1"`);
    expect(stage).toMatch(/if \(!armed\.value\) \{\s*armed\.value = true;/);
    const view = fs.readFileSync('src/views/MysteryDrawView.vue', 'utf8');
    expect(view).toMatch(/const canDrawAll = computed\(\(\) => isHost\.value && drawMode\.value === 'system'\s*&& pending\.value\.length > 1 && pending\.value\.every\(\(tk\) => mayDraw\(tk\)\)\);/);
    for (const f of ['src/views/TournamentClockView.vue', 'src/views/DealerClockView.vue']) {
      expect(fs.readFileSync(f, 'utf8')).toContain('@draw-all="onStageDrawAll"');
    }
  });
  it('the reel and the wheel are built from envelopes still in play (no spoilers), the draw always on them', () => {
    expect(stage).toMatch(/const inPlay = computed\(\(\) => slots\.value\.filter\(\(sl\) => !isGone\(sl\.slot\)\)\)/);
    expect(stage).toContain('items[target] = { amount: amounts.value[slot] || 0');
    expect(stage).toMatch(/the draw itself always has a slice/);
    // the wheel lands the drawn slice under the pointer
    expect(stage).toContain('const end = 360 * 6 - target.mid + jitter;');
  });
});
