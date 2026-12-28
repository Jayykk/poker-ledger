// 年度回顧: the player. Runs the clock of the page on screen, fades to the
// next one when its time is up, and reads the gestures: hold to pause, tap the
// right side for the next page and the left for the previous one, or swipe.
// What each page does with its time is in yearReviewScenes.js.
//
// Markup it expects inside `root` (YearReviewView.vue): a <canvas data-canvas>,
// one [data-page="key"] per page with [data-el] parts, and one [data-bar] per
// page. Sizes there are in --u, set here: 1/390 of the width, less on a short
// screen. [data-in="ms"] fades a part in at that time; [data-fit="units"]
// shrinks a line that would be wider than that.
import {
  SCENES, at, drawDust, drawTable, makeFelt,
} from './yearReviewScenes.js';

const FADE_MS = 520;
const HOLD_MS = 260; // a press this long is a pause, not a tap
const DESIGN_W = 390;
const DESIGN_H = 760;
const MAX_DPR = 2;
const SLOW_FRAME_MS = 30;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;

/** What a press on the screen means: 'next', 'prev' or null (it was a pause). */
export function gestureOf({ dx, dy, ms, x }) {
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'next' : 'prev';
  if (ms < HOLD_MS && Math.abs(dx) < 12 && Math.abs(dy) < 12) return x < 0.32 ? 'prev' : 'next';
  return null;
}

/**
 * @param {HTMLElement} root The full-screen element.
 * @param {{still?: boolean, onChange?: (now: {index: number, paused: boolean}) => void}} [options]
 *   still: every page as a finished picture that never turns by itself (簡化特效)
 */
export function mountYearReview(root, { still = false, onChange = () => {} } = {}) {
  const canvas = root.querySelector('[data-canvas]');
  const cx = canvas.getContext('2d');
  const felt = cx.createPattern(makeFelt(), 'repeat');
  const tilt = { on: false, x: 0, y: 0, toX: 0, toY: 0 };
  const stop = new AbortController();

  let pages = []; // [{ key, scene, root, ctx, total, anim }]
  let bars = [];
  let current = 0;
  let previous = null; // { page, t } fading out
  let t = 0;
  let fade = 1;
  let now = 0;
  let last = 0;
  let raf = 0;
  let playing = false;
  let paused = false;
  let press = null;
  let light = null;
  let dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
  let slow = 0;
  let W = 0;
  let H = 0;
  let U = 1;

  const tell = () => onChange({ index: current, paused });
  const px = (n) => `${(n * U).toFixed(2)}px`;
  const size = { get W() { return W; }, get H() { return H; }, get U() { return U; } };

  function contextOf(el, scene, r) {
    const parts = {};
    el.querySelectorAll('[data-el]').forEach((part) => { (parts[part.dataset.el] ||= []).push(part); });
    const all = (name) => parts[name] || [];
    return Object.defineProperties({
      r,
      cx,
      still,
      tilt,
      px,
      all,
      el: (name) => all(name)[0],
      own: scene.prepare?.(r),
      // Where a part sits before any transform, from the top left of the screen
      centerOf(name, i = 0) {
        let node = all(name)[i];
        let x = node.offsetWidth / 2;
        let y = node.offsetHeight / 2;
        for (; node && node !== root; node = node.offsetParent) {
          x += node.offsetLeft;
          y += node.offsetTop;
        }
        return { x, y };
      },
    }, Object.getOwnPropertyDescriptors(size));
  }

  function paint(page, time, alpha) {
    const shown = still ? 1e6 : time;
    page.root.classList.add('live');
    page.root.style.opacity = alpha;
    cx.save();
    cx.globalAlpha = alpha;
    page.scene.draw(shown, page.ctx);
    cx.restore();
    page.fadeIns.forEach((el) => {
      const k = at(shown, Number(el.dataset.in), 700);
      el.style.opacity = k;
      el.style.transform = `translateY(${px((1 - k) * 14)})`;
    });
    page.scene.dom(shown, page.ctx);
  }

  function frame(dt) {
    const page = pages[current];
    if (!page || !W) return;
    now += dt;
    const to = page.scene.light;
    light = !light || still ? [...to] : light.map((v, i) => mix(v, to[i], 1 - Math.exp(-dt / 420)));
    tilt.x += (tilt.toX - tilt.x) * 0.1;
    tilt.y += (tilt.toY - tilt.y) * 0.1;
    fade = still ? 1 : clamp(fade + dt / FADE_MS);
    if (fade === 1) previous = null;

    const ctx = page.ctx;
    drawTable(ctx, light, felt, now);
    pages.forEach((p) => {
      p.root.style.zIndex = p === page ? 2 : 1;
      if (p !== page && p !== previous?.page) p.root.classList.remove('live');
    });
    const k = fade * fade * (3 - 2 * fade);
    if (previous) {
      previous.page.root.style.transform = `scale(${1 + 0.05 * k})`;
      paint(previous.page, previous.t, 1 - k);
    }
    page.root.style.transform = '';
    paint(page, t, k);
    drawDust(ctx, now);

    bars.forEach((bar, i) => {
      const part = still || page.total === Infinity ? 1 : clamp(t / page.total);
      let filled = i < current ? 1 : 0;
      if (i === current) filled = part;
      bar.style.transform = `scaleX(${filled})`;
    });
  }

  function go(index) {
    if (index < 0) {
      t = 0;
      paused = false;
      tell();
      return;
    }
    if (index >= pages.length || index === current) return;
    previous = { page: pages[current], t };
    current = index;
    t = 0;
    fade = 0;
    paused = false; // turning the page plays it
    tell();
    if (still) frame(0);
  }

  function tick(ts) {
    raf = requestAnimationFrame(tick);
    const gap = last ? ts - last : 0;
    last = ts;
    if (paused || press || !pages.length) return;
    const dt = Math.min(50, gap); // back from the background: go on, don't jump
    // A phone that can't keep up draws fewer pixels
    slow = clamp(slow + (gap > SLOW_FRAME_MS && gap < 250 ? 1 : -1), 0, 45);
    if (slow === 45 && dpr > 1) { dpr = 1; slow = 0; resize(); }
    t += dt;
    if (t >= pages[current].total) go(current + 1);
    frame(dt);
  }

  function resize() {
    W = root.clientWidth;
    H = root.clientHeight;
    U = Math.min(W / DESIGN_W, H / DESIGN_H);
    root.style.setProperty('--u', `${U}px`);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const lines = [...root.querySelectorAll('[data-fit]')];
    lines.forEach((el) => { el.style.fontSize = ''; });
    lines.forEach((el) => {
      const over = el.offsetWidth / (Number(el.dataset.fit) * U);
      if (over > 1) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) / over}px`;
    });
    if (playing) frame(0);
  }

  /** (Re)read the pages after the markup changed; stays on the page it was on. */
  function setPages(keys, review) {
    const was = pages[current]?.key;
    pages = keys.map((key) => {
      const el = root.querySelector(`[data-page="${key}"]`);
      const scene = SCENES[key];
      const ctx = contextOf(el, scene, review);
      const anim = scene.anim(ctx);
      return { key, scene, root: el, ctx, total: anim + scene.hold, fadeIns: [...el.querySelectorAll('[data-in]')] };
    });
    bars = [...root.querySelectorAll('[data-bar]')];
    previous = null;
    fade = playing ? 1 : fade;
    const index = keys.indexOf(was);
    if (index < 0 && was) t = 0;
    current = index < 0 ? clamp(current, 0, Math.max(0, pages.length - 1)) : index;
    tell();
    resize();
  }

  function play() {
    if (playing) return;
    playing = true;
    fade = 0;
    resize();
    if (!still) raf = requestAnimationFrame(tick);
  }

  // ── Input ──
  const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { signal: stop.signal, ...options });
  const release = () => {
    clearTimeout(press?.timer);
    root.classList.remove('holding');
    press = null;
  };
  on(root, 'pointerdown', (e) => {
    if (!playing || !pages.length || !e.isPrimary || e.button > 0 || e.target.closest('button')) return;
    root.setPointerCapture?.(e.pointerId);
    press = { x: e.clientX, y: e.clientY, at: performance.now(), timer: setTimeout(() => root.classList.add('holding'), HOLD_MS) };
  });
  on(root, 'pointerup', (e) => {
    if (!press) return;
    const { x, y, at: since } = press;
    release();
    const gesture = gestureOf({
      dx: e.clientX - x, dy: e.clientY - y, ms: performance.now() - since, x: e.clientX / (W || 1),
    });
    if (gesture) go(current + (gesture === 'next' ? 1 : -1));
  });
  on(root, 'pointercancel', release);
  on(root, 'contextmenu', (e) => e.preventDefault()); // a long press on a phone
  on(root, 'pointermove', (e) => {
    if (e.pointerType !== 'mouse' || still) return;
    tilt.on = true;
    tilt.toX = clamp((e.clientX / W) * 2 - 1, -1, 1);
    tilt.toY = clamp((e.clientY / H) * 2 - 1, -1, 1);
  });
  on(root, 'pointerleave', () => { tilt.on = false; });
  // iPhones ask the player first. Not worth a prompt: there the light sweeps by itself
  if (!still && window.DeviceOrientationEvent && !window.DeviceOrientationEvent.requestPermission) {
    on(window, 'deviceorientation', (e) => {
      if (e.gamma === null || e.beta === null) return;
      tilt.on = true;
      tilt.toX = clamp(e.gamma / 28, -1, 1);
      tilt.toY = clamp((e.beta - 45) / 35, -1, 1);
    });
  }
  on(window, 'keydown', (e) => {
    if (e.key === 'ArrowRight') go(current + 1);
    else if (e.key === 'ArrowLeft') go(current - 1);
  });
  on(window, 'resize', resize);

  return {
    setPages,
    play,
    resize,
    next: () => go(current + 1),
    prev: () => go(current - 1),
    setPaused(value) {
      paused = value;
      tell();
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(press?.timer);
      stop.abort();
    },
  };
}
