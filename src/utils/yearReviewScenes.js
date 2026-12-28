// 年度回顧: what moves on each page. Everything is a function of the page's own
// clock `t` (ms since it opened), so a page can be paused, replayed, or shown
// finished (簡化特效) just by the time it is given. The player that runs the
// clock is yearReviewStage.js; the markup is YearReviewView.vue.
//
// A scene:
//   anim(c)     how long its entrance plays, ms
//   hold        how long it then stays before the page turns, ms
//   light       where the table light sits and its colour: [x, y, r, g, b]
//   dom(t, c)   moves the page's elements (c.el('name') → [data-el="name"])
//   draw(t, c)  draws on the canvas behind them
// `c` also has the review `r`, the canvas `cx`, the size `W` `H`, the unit `U`
// (px; a page is 390 units wide), `still` and `tilt`.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const line = (x) => x;
const easeIn = (x) => x * x * x;
const easeOut = (x) => 1 - (1 - x) ** 3;
const easeInOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const easeBack = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;

/** How far a move that starts at `start` and lasts `dur` is at `t`, 0–1. */
export const at = (t, start, dur, ease = easeOut) => ease(clamp((t - start) / dur));

/** A fixed "random" 0–1 for an index: the same picture every frame. */
const rnd = (i) => {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const put = (el, opacity, transform = '') => {
  if (!el) return;
  el.style.opacity = opacity;
  el.style.transform = transform;
};
/** The light that runs over gold lettering. */
const shine = (el, k) => { if (el) el.style.backgroundPosition = `${-k * 100}% 0`; };

// ── Canvas pieces ──

function glow({ cx }, { x, y }, r, color, a) {
  if (a <= 0) return;
  const g = cx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  cx.save();
  cx.globalCompositeOperation = 'lighter';
  cx.globalAlpha *= a;
  cx.fillStyle = g;
  cx.fillRect(x - r, y - r, r * 2, r * 2);
  cx.restore();
}

function rays({ cx }, { x, y }, r, turn, a) {
  if (a <= 0) return;
  cx.save();
  cx.globalCompositeOperation = 'lighter';
  cx.translate(x, y);
  cx.rotate(turn);
  const g = cx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
  g.addColorStop(0, 'rgba(240,205,125,.32)');
  g.addColorStop(1, 'transparent');
  cx.fillStyle = g;
  cx.globalAlpha *= a * 0.13;
  // Each beam is a stack of thinner and thinner wedges, which softens its edge
  for (let i = 0; i < 13; i += 1) {
    const w = 0.07 + rnd(i) * 0.13;
    cx.rotate(Math.PI * 2 / 13 + (rnd(i + 30) - 0.5) * 0.12);
    for (let q = 1; q <= 7; q += 1) {
      cx.beginPath();
      cx.moveTo(0, 0);
      cx.arc(0, 0, r * (0.7 + rnd(i + 3) * 0.3), -w * q / 7, w * q / 7);
      cx.fill();
    }
  }
  cx.restore();
}

const CHIP_COLORS = {
  cash: ['#0c3d2c', '#17694c', '#2c9a72'],
  tournament: ['#4a0f1b', '#8a1f33', '#bb3d50'],
  online: ['#14264d', '#26498c', '#4672c4'],
};

function chip(cx, x, y, rx, th, [dark, mid, hi], rot) {
  const ry = rx * 0.3;
  const side = cx.createLinearGradient(x - rx, 0, x + rx, 0);
  side.addColorStop(0, dark);
  side.addColorStop(0.3, hi);
  side.addColorStop(0.55, mid);
  side.addColorStop(1, dark);
  cx.fillStyle = side;
  cx.beginPath();
  cx.ellipse(x, y + th, rx, ry, 0, 0, Math.PI);
  cx.lineTo(x - rx, y);
  cx.ellipse(x, y, rx, ry, 0, Math.PI, 0, true);
  cx.fill();
  // The light blocks on the edge, on the half that faces us
  for (let k = 0; k < 8; k += 1) {
    const from = Math.max(0, rot + k * Math.PI / 4);
    const to = Math.min(Math.PI, rot + k * Math.PI / 4 + 0.3);
    if (to <= from) continue;
    cx.beginPath();
    for (let j = 0; j <= 6; j += 1) { const a = mix(from, to, j / 6); cx.lineTo(x + rx * Math.cos(a), y + ry * Math.sin(a)); }
    for (let j = 6; j >= 0; j -= 1) { const a = mix(from, to, j / 6); cx.lineTo(x + rx * Math.cos(a), y + th + ry * Math.sin(a)); }
    const lum = 0.55 + 0.45 * Math.sin((from + to) / 2 + 0.5);
    cx.fillStyle = `rgba(${Math.round(240 * lum)},${Math.round(228 * lum)},${Math.round(200 * lum)},.95)`;
    cx.fill();
  }
  cx.strokeStyle = 'rgba(0,0,0,.4)';
  cx.lineWidth = 1;
  cx.beginPath();
  cx.ellipse(x, y + th, rx, ry, 0, 0, Math.PI);
  cx.stroke();

  const top = cx.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
  top.addColorStop(0, hi);
  top.addColorStop(1, mid);
  cx.fillStyle = top;
  cx.beginPath();
  cx.ellipse(x, y, rx, ry, 0, 0, 7);
  cx.fill();
  cx.save();
  cx.translate(x, y);
  cx.scale(1, 0.3);
  cx.lineWidth = rx * 0.17;
  cx.strokeStyle = '#efe4c8';
  for (let k = 0; k < 8; k += 1) {
    const a = rot + k * Math.PI / 4;
    cx.beginPath();
    cx.arc(0, 0, rx * 0.91, a, a + 0.3);
    cx.stroke();
  }
  cx.lineWidth = rx * 0.025;
  cx.strokeStyle = '#e6c47a';
  cx.beginPath();
  cx.arc(0, 0, rx * 0.72, 0, 7);
  cx.stroke();
  cx.fillStyle = 'rgba(0,0,0,.22)';
  cx.beginPath();
  cx.arc(0, 0, rx * 0.6, 0, 7);
  cx.fill();
  cx.restore();
}

function confetti({ cx, W, H, U, still }, t) {
  if (t < 0 || still) return;
  const pieces = Math.min(220, Math.round(70 * Math.max(1, W / U / 390)));
  for (let i = 0; i < pieces; i += 1) {
    const y = -0.05 - rnd(i + 200) * 0.75 + (t / 1000) * (0.07 + rnd(i) * 0.075) * 1.7;
    if (y < -0.05 || y > 1.05) continue;
    const x = rnd(i + 100) + Math.sin(t / 900 + i) * 0.035;
    const flip = Math.cos(t / (170 + rnd(i) * 220) + i);
    const z = (3 + rnd(i + 7) * 4) * U;
    cx.save();
    cx.translate(x * W, y * H);
    cx.rotate((t / 1400) * (rnd(i + 3) - 0.5) * 4 + i);
    cx.scale(1, flip);
    cx.globalAlpha *= clamp((1.05 - y) * 4) * 0.95;
    cx.fillStyle = flip > 0 ? ['#f6dc9c', '#d5a650', '#fff4d2'][i % 3] : '#946c2c';
    cx.fillRect(-z, -z * 0.6, z * 2, z * 1.2);
    cx.restore();
  }
}

// The skyline, in units from the middle of the screen: [x, width, height as a
// share of the screen's]
const CITY = (() => {
  const out = [];
  let x = -720;
  for (let i = 0; x < 720; i += 1) {
    const w = 20 + rnd(i + 300) * 27;
    out.push([x, w, 0.06 + rnd(i + 400) * 0.11]);
    x += w + 1;
  }
  return out;
})();

function nightSky({ cx, W, H, U, still }, t) {
  const ga = cx.globalAlpha;
  const come = at(t, 0, 1400, line);
  cx.globalAlpha = ga * come;
  const sky = cx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#060c1f');
  sky.addColorStop(0.55, '#10234a');
  sky.addColorStop(0.85, '#37426a');
  sky.addColorStop(1, '#6b5560');
  cx.fillStyle = sky;
  cx.fillRect(0, 0, W, H);

  cx.fillStyle = '#fff6df';
  for (let i = 0; i < 90; i += 1) {
    const twinkle = still ? 1 : 0.7 + 0.3 * Math.sin(t / 500 + i * 3);
    cx.globalAlpha = ga * at(t, 200 + rnd(i) * 1700, 500, line) * (0.25 + 0.65 * rnd(i + 20)) * twinkle;
    cx.beginPath();
    cx.arc(rnd(i + 70) * W, rnd(i + 50) ** 1.3 * 0.7 * H, (0.5 + rnd(i + 90) ** 4 * 1.4) * U, 0, 7);
    cx.fill();
  }

  const moon = { x: W / 2 + 101 * U, y: H * mix(0.52, 0.185, at(t, 100, 2600)) };
  const r = 27 * U;
  cx.globalAlpha = ga * at(t, 200, 900);
  glow({ cx }, moon, r * 5, 'rgba(255,232,180,.35)', 1);
  const face = cx.createRadialGradient(moon.x - r * 0.3, moon.y - r * 0.3, 0, moon.x, moon.y, r);
  face.addColorStop(0, '#fffaf0');
  face.addColorStop(1, '#ecd7a6');
  cx.fillStyle = face;
  cx.beginPath();
  cx.arc(moon.x, moon.y, r, 0, 7);
  cx.fill();
  cx.fillStyle = 'rgba(180,150,95,.14)';
  for (const [dx, dy, q] of [[-0.3, 0.1, 0.22], [0.3, -0.25, 0.15], [0.2, 0.4, 0.18]]) {
    cx.beginPath();
    cx.arc(moon.x + dx * r, moon.y + dy * r, q * r, 0, 7);
    cx.fill();
  }

  // The city comes up, then its windows light one by one
  const rise = (1 - at(t, 0, 1500)) * 0.06;
  const s = 5.5 * U;
  CITY.forEach(([ux, uw, h], i) => {
    const x = W / 2 + ux * U;
    const w = uw * U;
    if (x > W || x + w < 0) return;
    const y = H * (1 - h + rise);
    cx.globalAlpha = ga * come;
    cx.fillStyle = i % 2 ? '#0a101f' : '#0d1528';
    cx.fillRect(x, y, w, H);
    let seed = i * 97 + 1000;
    for (let yy = y + s; yy < H - s; yy += s * 1.7) {
      for (let xx = x + s * 0.8; xx < x + w - s; xx += s * 1.5) {
        seed += 1;
        const q = rnd(seed);
        if (q < 0.62) continue;
        cx.globalAlpha = ga * at(t, 700 + rnd(seed + 5) * 2600, 160) * (0.45 + 0.5 * rnd(seed + 9));
        cx.fillStyle = q > 0.93 ? '#fff1c8' : '#f2c46d';
        cx.fillRect(xx, yy, s * 0.6, s * 0.75);
      }
    }
  });

  // Taipei 101
  const x = W / 2 - 90 * U;
  const base = H * (1 + rise);
  const h = H * 0.31;
  const q = 25 * U;
  cx.globalAlpha = ga * come;
  cx.fillStyle = '#080d19';
  cx.fillRect(x - q * 0.8, base - h * 0.32, q * 1.6, h * 0.32);
  for (let i = 0; i < 8; i += 1) {
    const y = base - h * (0.32 + i * 0.066);
    cx.beginPath();
    cx.moveTo(x - q * 0.56, y);
    cx.lineTo(x - q * 0.74, y - h * 0.066);
    cx.lineTo(x + q * 0.74, y - h * 0.066);
    cx.lineTo(x + q * 0.56, y);
    cx.fill();
  }
  cx.fillRect(x - q * 0.34, base - h * 0.905, q * 0.68, h * 0.06);
  cx.fillRect(x - 1.2 * U, base - h, 2.4 * U, h * 0.12);
  cx.fillStyle = '#f2c46d';
  for (let i = 0; i < 8; i += 1) {
    cx.globalAlpha = ga * at(t, 1500 + i * 130, 200) * 0.75;
    cx.fillRect(x - q * 0.56, base - h * (0.34 + i * 0.066), q * 1.12, 1.6 * U);
  }
  if (!still) {
    cx.globalAlpha = ga * at(t, 2400, 300) * (0.5 + 0.5 * Math.sin(t / 420));
    cx.fillStyle = '#ff6a5a';
    cx.beginPath();
    cx.arc(x, base - h, 2 * U, 0, 7);
    cx.fill();
  }
  cx.globalAlpha = ga;
}

// ── 場數: a pile of chips for each kind of game ──

const PILE_MAX = 12;

/**
 * The year's games by kind, only the kinds played. Old online rooms count in
 * the total but in neither bucket, so they are what is left.
 */
export function gameKinds({ games, cashGames, tournamentGames }) {
  return [
    { key: 'cash', games: cashGames },
    { key: 'tournament', games: tournamentGames },
    { key: 'online', games: games - cashGames - tournamentGames },
  ].filter((kind) => kind.games > 0);
}

/** Units between the middles of two piles. */
export const pileGap = (kinds) => (kinds.length > 2 ? 118 : 156);

/** Chips per pile: the biggest up to 12, the others in proportion. */
export function chipPiles(kinds) {
  const most = Math.max(...kinds.map((kind) => kind.games));
  return Object.fromEntries(kinds.map(({ key, games }) => (
    [key, Math.max(1, Math.round((games / most) * Math.min(PILE_MAX, most)))])));
}

const CHIP_FIRST = 350;
const CHIP_FALL = 240;

/** Every chip in the order it falls: [{ pile, k, start }] (k: its place in the pile). */
export function chipDrops(piles) {
  const drops = Object.entries(piles)
    .flatMap(([pile, n]) => Array.from({ length: n }, (_, k) => ({ pile, k, order: k / n })))
    .sort((a, b) => a.order - b.order);
  const span = Math.min(1900, drops.length * 190);
  return drops.map(({ pile, k }, i) => ({
    pile, k, start: CHIP_FIRST + span * (1 - (1 - i / drops.length) ** 1.25),
  }));
}

// ── 稱號與王座: later parts wait for however many titles there are ──
const TITLE_FIRST = 400;
const TITLE_STEP = 250;
const titlesEnd = (r) => TITLE_FIRST + r.titles.featured.length * TITLE_STEP;
/** When the crown starts to fall. */
export const crownStart = (r) => (r.titles.count ? titlesEnd(r) + 750 : 500);

// The last pal turned over is the first of the ranking. By how many there are,
// in the order they are dealt: [x, y, tilt]
const SEATS = {
  1: [[0, -10, 0]],
  2: [[70, 12, 4], [-70, -12, -4]],
  3: [[124, 22, 5], [-124, 22, -5], [0, -22, 0]],
};
const palTurn = (i, n) => (i === n - 1 ? 1500 + (n - 1) * 775 : 1500 + i * 650);

// The lamp over the trophy flickers before it stays on
const lamp = (t, still) => {
  if (still || t >= 660) return 1;
  if (t < 350) return 0;
  if (t < 420) return 0.7;
  if (t < 520) return 0.1;
  return t < 580 ? 0.85 : 0.3;
};

export const SCENES = {
  open: {
    anim: () => 2900,
    hold: 2100,
    light: [0.5, 0.42, 34, 92, 66],
    dom(t, { el, px, still }) {
      const come = at(t, 150, 950);
      const flip = at(t, 1250, 850, easeInOut);
      const lift = Math.sin(Math.PI * flip);
      const sway = still ? 0 : 1;
      put(el('card'), at(t, 150, 250), [
        `translateY(${px(mix(560, 0, come) - lift * 16)})`,
        `rotateZ(${mix(-24, 0, come)}deg)`,
        `rotateX(${Math.sin(t / 1700) * 3 * sway}deg)`,
        `rotateY(${flip * 180 + Math.sin(t / 1300) * 5 * flip * sway}deg)`,
        `scale(${1 + lift * 0.07})`,
      ].join(' '));
    },
    draw(t, c) {
      const mid = c.centerOf('card');
      rays(c, mid, 330 * c.U, c.still ? 0 : t / 14000, at(t, 1650, 900));
      glow(c, mid, 270 * c.U, 'rgba(240,205,130,.5)', at(t, 1600, 300) * mix(1, 0.4, at(t, 1900, 900)));
    },
  },

  games: {
    anim: () => 3300,
    hold: 3200,
    light: [0.5, 0.62, 26, 98, 74],
    prepare(r) {
      const kinds = gameKinds(r);
      return { kinds, drops: chipDrops(chipPiles(kinds)) };
    },
    dom(t, { r, el, own }) {
      const { drops } = own;
      const landed = drops.reduce((sum, d) => sum + at(t, d.start + CHIP_FALL, 90, line), 0) / drops.length;
      const last = drops[drops.length - 1].start + CHIP_FALL + 60;
      const count = String(Math.round(r.games * landed));
      if (el('count').textContent !== count) el('count').textContent = count;
      shine(el('count'), at(t, last, 1500, easeInOut));
      const beat = Math.max(0, 1 - Math.abs(t - last) / 180);
      put(el('total'), at(t, 250, 300), `scale(${1 + beat * 0.05})`);
    },
    draw(t, { cx, W, H, U, own }) {
      const base = H * 0.775;
      const th = 15 * U;
      const rx = 52 * U;
      const x = {};
      own.kinds.forEach(({ key }, i) => {
        x[key] = W / 2 + (i - (own.kinds.length - 1) / 2) * pileGap(own.kinds) * U;
        cx.save();
        cx.globalAlpha *= 0.55 * at(t, 200, 500);
        cx.translate(x[key] + 9 * U, base + th + 5 * U);
        cx.scale(1, 0.32);
        const shade = cx.createRadialGradient(0, 0, rx * 0.5, 0, 0, rx * 1.5);
        shade.addColorStop(0, '#000');
        shade.addColorStop(1, 'transparent');
        cx.fillStyle = shade;
        cx.fillRect(-rx * 2, -rx * 2, rx * 4, rx * 4);
        cx.restore();
      });
      own.drops.forEach(({ pile, k, start }, i) => {
        const d = t - start;
        if (d < 0) return;
        const fall = clamp(d / CHIP_FALL);
        const landed = d - CHIP_FALL;
        const hop = landed > 0 && landed < 170 ? Math.sin((landed / 170) * Math.PI) * 5 * U : 0;
        cx.save();
        cx.globalAlpha *= clamp(d / 90);
        chip(
          cx, x[pile] + (rnd(i + 60) - 0.5) * 6 * U, base - k * th - (1 - fall * fall) * 250 * U - hop,
          rx, th, CHIP_COLORS[pile], rnd(i) * 0.78,
        );
        cx.restore();
      });
    },
  },

  night: {
    anim: ({ el }) => (el('amount') ? 3900 : 3000),
    hold: 2900,
    light: [0.72, 0.2, 38, 66, 112],
    dom(t, { el, all, px }) {
      all('letter').forEach((letter, i) => {
        const k = at(t, 1700 + i * 130, 800);
        put(letter, k, `translateY(${px((1 - k) * 18)})`);
        letter.style.filter = k < 1 ? `blur(${((1 - k) * 9).toFixed(1)}px)` : '';
      });
      put(el('amount'), at(t, 2850, 180), `scale(${mix(0.6, 1, at(t, 2850, 480, easeBack))})`);
      shine(el('amountText'), at(t, 3000, 1500, easeInOut));
    },
    draw(t, c) {
      nightSky(c, t);
      if (c.el('amount')) {
        glow(c, c.centerOf('amount'), 170 * c.U, 'rgba(240,200,110,.5)', at(t, 2850, 160) * (1 - 0.7 * at(t, 3050, 900)));
      }
    },
  },

  tournament: {
    anim: () => 3400,
    hold: 3600,
    light: [0.5, 0.05, 122, 84, 34],
    dom(t, { r, el, px, still }) {
      const lit = lamp(t, still);
      const metal = r.champion > 0 ? '' : ' grayscale(0.85)';
      el('trophy').style.filter = `brightness(${0.12 + 0.88 * lit})${metal} drop-shadow(0 ${px(12)} ${px(18)} rgba(0,0,0,.55))`;
      put(el('trophy'), 0.2 + 0.8 * at(t, 0, 400), `translateY(${px((1 - at(t, 0, 900)) * 20)})`);
      put(el('headline'), at(t, 1500, 200), `scale(${mix(1.6, 1, at(t, 1500, 520, easeBack))})`);
      shine(el('headlineNumber'), at(t, 1700, 1500, easeInOut));
    },
    draw(t, c) {
      const { cx, W, H, U, r } = c;
      const lit = lamp(t, c.still);
      const floor = { x: W / 2, y: H * 0.16 + 212 * U };
      cx.save();
      cx.globalCompositeOperation = 'lighter';
      cx.globalAlpha *= lit;
      const beam = cx.createLinearGradient(0, 0, 0, floor.y + 40 * U);
      beam.addColorStop(0, 'rgba(255,226,160,.09)');
      beam.addColorStop(1, 'rgba(255,214,130,.022)');
      cx.fillStyle = beam;
      for (let q = 1; q <= 16; q += 1) {
        const w = (q / 14) * U;
        cx.beginPath();
        cx.moveTo(floor.x - 16 * w, -10);
        cx.lineTo(floor.x + 16 * w, -10);
        cx.lineTo(floor.x + 138 * w, floor.y);
        cx.ellipse(floor.x, floor.y, 138 * w, 25 * w, 0, 0, Math.PI);
        cx.fill();
      }
      cx.restore();
      glow(c, floor, 150 * U, 'rgba(255,214,130,.35)', lit * 0.8);
      if (r.champion > 0) confetti(c, t - 1550);
    },
  },

  pals: {
    anim: ({ r }) => palTurn(r.pals.length - 1, r.pals.length) + 1350,
    hold: 3600,
    light: [0.5, 0.45, 28, 92, 80],
    dom(t, { r, el, all, px, still }) {
      const n = r.pals.length;
      all('pal').forEach((card, i) => {
        const start = 200 + i * 260;
        const first = i === n - 1;
        const turn = palTurn(i, n);
        const [x, y, tilt] = SEATS[n][i];
        const come = at(t, start, 620);
        const flip = at(t, turn, first ? 800 : 560, easeInOut);
        const lift = Math.sin(Math.PI * flip);
        const shiver = first && !still
          ? at(t, turn - 350, 350) * (1 - at(t, turn, 100)) * Math.sin(t / 28) * 1.1 : 0;
        put(card, at(t, start, 120), [
          `translate(${px(x * come)}, ${px(mix(560, y, come) - lift * 26)})`,
          `rotateZ(${mix(150, tilt, come) + shiver}deg)`,
          `rotateY(${flip * 180}deg)`,
          `scale(${1 + lift * 0.1})`,
        ].join(' '));
      });
      const k = at(t, palTurn(n - 1, n) + 700, 600);
      put(el('caption'), k, `translateY(${px((1 - k) * 14)})`);
    },
    draw(t, c) {
      const n = c.r.pals.length;
      const turned = palTurn(n - 1, n) + 350;
      const card = c.centerOf('pal', n - 1);
      const mid = { x: card.x + SEATS[n][n - 1][0] * c.U, y: card.y + SEATS[n][n - 1][1] * c.U };
      rays(c, mid, 300 * c.U, c.still ? 0 : t / 13000, at(t, turned + 50, 800) * 0.9);
      glow(c, mid, 240 * c.U, 'rgba(240,205,130,.55)', at(t, turned, 200) * (1 - 0.6 * at(t, turned + 250, 900)));
    },
  },

  honors: {
    anim: ({ r }) => (r.crownCount ? crownStart(r) + 1850 : titlesEnd(r) + 1100),
    hold: 3600,
    light: [0.5, 0.64, 110, 50, 62],
    dom(t, { r, el, all, px, still }) {
      const crown = crownStart(r);
      const sweep = r.crownCount ? crown + 1000 : titlesEnd(r) + 300;
      let shake = 0;
      all('title').forEach((title, i) => {
        const start = TITLE_FIRST + i * TITLE_STEP;
        const k = at(t, start, 170, easeIn);
        put(title, at(t, start, 90), `scale(${mix(2.1, 1, k)}) rotate(${mix(-7, 0, k)}deg)`);
        const ring = title.querySelector('.yr-ring');
        const spread = at(t, start + 160, 480);
        put(ring, spread > 0 && spread < 1 ? 1 - spread : 0, `scale(${1 + spread * 0.16}, ${1 + spread * 0.42})`);
        if (t > start + 165 && t < start + 260) shake = 1.6;
        const delay = Math.floor(i / 2) * 110 + (i % 2) * 90;
        title.style.setProperty('--sheen', `${mix(-150, 330, at(t, sweep + delay, 800, easeInOut))}%`);
      });
      put(el('more'), at(t, titlesEnd(r) + 100, 500));
      if (r.crownCount) {
        const land = crown + 380;
        if (t > land - 20 && t < land + 100) shake = 2.4;
        const fall = at(t, crown, 380, easeIn);
        const hop = t > land && t < land + 240 ? Math.sin(((t - land) / 240) * Math.PI) * 9 : 0;
        put(el('crown'), at(t, crown, 120), `translateY(${px(mix(-330, 0, fall) - hop)}) rotate(${mix(-26, 0, fall)}deg)`);
        put(el('throne'), at(t, land + 20, 180), `scale(${mix(0.8, 1, at(t, land + 20, 420, easeBack))})`);
        put(el('months'), at(t, land + 170, 300));
        let lit = 0;
        all('month').forEach((month) => {
          if (month.dataset.crowned === undefined) return;
          month.classList.toggle('on', t > land + 320 + lit * 95);
          lit += 1;
        });
        const k = at(t, crown + 1450, 700);
        put(el('crowns'), k, `translateY(${px((1 - k) * 14)})`);
      }
      const box = el('titles');
      if (box) box.style.transform = shake && !still ? `translateY(${px(shake)})` : '';
    },
    draw(t, c) {
      if (!c.r.crownCount) return;
      const land = crownStart(c.r) + 380;
      glow(c, c.centerOf('crown'), 180 * c.U, 'rgba(240,205,130,.6)', at(t, land, 110) * (1 - 0.55 * at(t, land + 170, 900)));
    },
  },

  // The last page: it stays
  summary: {
    anim: () => 1700,
    hold: Infinity,
    light: [0.5, 0.4, 46, 92, 74],
    dom(t, { el, all, px, still, tilt }) {
      const come = at(t, 100, 1100);
      const drift = still ? 0 : 1;
      const turnY = tilt.on ? tilt.x * 13 : Math.sin(t / 1900) * 5 * drift;
      const turnX = tilt.on ? -tilt.y * 9 : Math.cos(t / 2300) * 2.5 * drift;
      put(el('metal'), at(t, 100, 400), `translateY(${px((1 - come) * 90)}) rotateX(${mix(28, turnX, come)}deg) rotateY(${turnY}deg)`);
      el('metal').style.setProperty('--foil', `${50 + turnY * 7}%`);
      let glare = 50;
      if (!still) glare = tilt.on ? 50 + tilt.x * 42 : mix(105, -5, ((t + 1500) % 5200) / 2600);
      el('glare').style.backgroundPosition = `${glare}% 0`;
      all('row').forEach((row, i) => {
        const k = at(t, 600 + i * 80, 420);
        put(row, k, `translateX(${px((1 - k) * 14)})`);
      });
      const k = at(t, 1350, 450);
      put(el('share'), k, `translateY(${px((1 - k) * 14)})`);
      put(el('note'), at(t, 1600, 400));
    },
    draw(t, c) {
      glow(c, c.centerOf('metal'), 290 * c.U, 'rgba(120,190,155,.22)', 1);
    },
  },
};

// ── Behind every page ──

/** Fine grain for the felt, tiled over the light. */
export function makeFelt() {
  const felt = document.createElement('canvas');
  felt.width = 220;
  felt.height = 220;
  const cx = felt.getContext('2d');
  const grain = cx.createImageData(220, 220);
  for (let i = 0; i < grain.data.length; i += 4) {
    const v = Math.random() * 255;
    grain.data[i] = v;
    grain.data[i + 1] = v;
    grain.data[i + 2] = v;
    grain.data[i + 3] = 13;
  }
  cx.putImageData(grain, 0, 0);
  return felt;
}

export function drawTable({ cx, W, H, still }, light, felt, now) {
  const [lx, ly, ...rgb] = light;
  const color = rgb.map(Math.round).join(',');
  const x = (lx + (still ? 0 : Math.sin(now / 3800) * 0.03)) * W;
  cx.globalAlpha = 1;
  cx.fillStyle = '#07100d';
  cx.fillRect(0, 0, W, H);
  const g = cx.createRadialGradient(x, ly * H, 0, x, ly * H, H * 0.62);
  g.addColorStop(0, `rgba(${color},.85)`);
  g.addColorStop(0.45, `rgba(${color},.3)`);
  g.addColorStop(1, `rgba(${color},0)`);
  cx.fillStyle = g;
  cx.fillRect(0, 0, W, H);
  cx.fillStyle = felt;
  cx.fillRect(0, 0, W, H);
}

export function drawDust({ cx, W, H, U, still }, now) {
  if (still) return;
  cx.fillStyle = '#f2d899';
  for (let i = 0; i < 26; i += 1) {
    const y = 1 - ((now / (26000 + rnd(i + 9) * 22000) + rnd(i + 40)) % 1);
    const x = rnd(i + 80) + Math.sin(now / 5000 + i) * 0.03;
    cx.globalAlpha = (0.1 + 0.3 * rnd(i + 5)) * (0.6 + 0.4 * Math.sin(now / 900 + i * 2));
    cx.beginPath();
    cx.arc(x * W, y * H, (0.5 + rnd(i) * 1.3) * U, 0, 7);
    cx.fill();
  }
  cx.globalAlpha = 1;
}
