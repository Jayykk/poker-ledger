// 頭像框 effects: a canvas particle renderer, one draw function per frame.
//
// PlayerAvatar.vue lays a <canvas> over the avatar, FRAME_CANVAS_SCALE times
// its size and centred, so the effects reach outside the photo without taking
// any layout space. Each draw function paints what sits behind the face, then
// punches the face's circle out of the canvas (hole) and paints what goes in
// front (ornaments, sparks, snow).
//
// One requestAnimationFrame loop drives every avatar on the page (mountFrame
// registers, its destroy() unregisters). The loop stops while the tab is
// hidden and skips avatars that are off screen.
// 簡化特效 (:root[data-fx="lite"], utils/fx.js) and a frame mounted with
// { still } get ONE static picture instead: no particles, nothing moving, and
// they stay out of the loop. Flipping the switch is seen here (the root
// attribute is watched), no reload needed. The system's reduced-motion
// setting is deliberately NOT followed: it is on by default on many PCs
// (Windows "animation effects" off) and would hide the frames from people who
// never asked for that — the switch is the way to turn them off.
//
// A new frame = a draw function in DRAWERS under its id (+ its catalog entry
// in titleRules THEME_FRAMES, APEX_FRAMES or CROWN_FRAMES and its name in
// titles.frames.*).

const TAU = Math.PI * 2;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

// The canvas box, as a multiple of the avatar size
export const FRAME_CANVAS_SCALE = 2.1;
// The time a still frame is drawn at
const STILL_T = 0.9;
// Above this many px the effects stop growing with the avatar at full rate,
// so a large avatar (profile header) is a crisp bigger version of the small
// one instead of a blown-up one
const UNIT_FULL_UNTIL = 48;
const UNIT_SLOWER = 0.25;

/**
 * The effect unit `u` for an avatar of `size` px: size / 100 up to 48px, then
 * a quarter of the rate (80px → 0.56 instead of 0.8). Ring widths, ray
 * reach and particle sizes are all multiples of it.
 *
 * @param {number} size Avatar diameter in px.
 * @return {number}
 */
export function frameUnit(size) {
  const d = Math.max(0, Number(size) || 0);
  return (d <= UNIT_FULL_UNTIL ? d : UNIT_FULL_UNTIL + (d - UNIT_FULL_UNTIL) * UNIT_SLOWER) / 100;
}

// ── The draw functions ──────────────────────────────────────────────
// Each gets the kit `k` (context, geometry, helpers, its own state `S`) and
// the time `t` in seconds. `k.still`: a static picture — nothing is spawned
// or moved.

const DRAWERS = {
  bronze(k, t) {
    const { ctx, c, u, R } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.4, '196,127,69', 0.16 + 0.03 * Math.sin(t * 1.6));
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R + 3.4 * u, k.px(0.9, 0.5), 'rgba(243,192,138,.5)');
    k.ring(R, 4.2 * u, k.conic(0.6 + t * 0.2, ['#5c3311', '#e0a060', '#8a5226', '#f3c08a', '#6b3d16', '#d9935a', '#5c3311']), '#c47f45', 7 * u);
    k.ring(R - 1.5 * u, k.px(0.7, 0.4), 'rgba(255,224,190,.55)');
    k.shine(t, 1.1, 4.2 * u, '255,214,170');
    k.hole();
    // eight rivets hammered into it; a glint hops from one to the next
    const rv = k.px(1.9, 0.9);
    for (let i = 0; i < 8; i++) {
      const [x, y] = k.at((i * TAU) / 8 + TAU / 16, R);
      const g = ctx.createRadialGradient(x - rv * 0.35, y - rv * 0.35, 0, x, y, rv);
      g.addColorStop(0, '#ffe8cc'); g.addColorStop(0.5, '#c98a4e'); g.addColorStop(1, '#4a2a0e');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rv, 0, TAU); ctx.fill();
    }
    const hop = t * 1.4;
    const [gx, gy] = k.at((Math.floor(hop) % 8) * (TAU / 8) + TAU / 16, R);
    k.star4(gx, gy, k.px(6, 2.4), t, '#ffe8cc', Math.sin((hop % 1) * Math.PI));
  },

  silver(k, t) {
    const { ctx, c, u, R } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.5, '203,213,225', 0.17 + 0.04 * Math.sin(t * 2));
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 1.2, ['#64748b', '#ffffff', '#94a3b8', '#f1f5f9', '#475569', '#e2e8f0', '#64748b']), '#e2e8f0', 9 * u);
    k.ring(R - 1.4 * u, k.px(0.7, 0.4), 'rgba(255,255,255,.7)');
    ctx.save(); ctx.setLineDash([2 * u, 5 * u]); ctx.lineDashOffset = -t * 10 * u; k.ring(R + 6 * u, k.px(1.2, 0.6), 'rgba(226,232,240,.7)'); ctx.restore();
    k.shine(t, 2, 4 * u, '226,240,255');
    k.hole();
    // a sprig of three silver leaves each side of the foot
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 - side * (0.28 + i * 0.3);
        const len = k.px(9.5 - i * 1.2, 3.8 - i * 0.4);
        ctx.save(); ctx.translate(...k.at(a, R + 7.5 * u)); ctx.rotate(a - side * (Math.PI / 2 - 0.6 + Math.sin(t * 1.6 + i) * 0.06));
        const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, '#64748b'); g.addColorStop(0.5, '#e2e8f0'); g.addColorStop(1, '#ffffff');
        ctx.fillStyle = g; ctx.shadowColor = '#cbd5e1'; ctx.shadowBlur = 3 * u; k.leaf(len, len * 0.24, 0.45); ctx.fill(); ctx.restore();
      }
    }
    // a small cut stone set at the top
    const [sx, sy] = k.at(-Math.PI / 2, R + 4.5 * u);
    const ss = k.px(3.2, 1.4);
    ctx.save(); ctx.translate(sx, sy); ctx.fillStyle = '#f8fafc'; ctx.shadowColor = '#e2e8f0'; ctx.shadowBlur = 6 * u;
    ctx.beginPath(); ctx.moveTo(0, -ss * 1.3); ctx.lineTo(ss, 0); ctx.lineTo(0, ss * 1.3); ctx.lineTo(-ss, 0); ctx.closePath(); ctx.fill(); ctx.restore();
    for (const s of k.fixed(4, () => ({ a: rnd(TAU), r: rnd(0, 12) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(7, 2.6), t + s.ph, '#ffffff', Math.max(0, Math.sin(t * 2 + s.ph)));
    }
  },

  // The tier frame 金框: rays, a laurel
  gold(k, t) {
    const { ctx, c, u, R, D } = k;
    k.rays(12, t * 0.3, 34 * u, '255,215,0', 0.26);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.6, '255,200,40', 0.2 + 0.07 * Math.sin(t * 3));
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4.2 * u, k.conic(t * 1.8, ['#8a6508', '#fff7c2', '#ffd700', '#a67400', '#fffbe6', '#e0a800', '#8a6508']), '#ffb300', 12 * u);
    k.ring(R - 1.5 * u, k.px(0.7, 0.4), 'rgba(255,251,230,.75)');
    ctx.save(); ctx.setLineDash([3 * u, 4 * u]); ctx.lineDashOffset = t * 14 * u; k.ring(R + 6.5 * u, k.px(1.6, 0.6), '#ffd700', '#ffb300', 4 * u); ctx.restore();
    k.shine(t, 2.6, 4.2 * u, '255,240,170');
    k.hole();
    // a laurel of gold: six leaves up each side from the foot, a gleam running up them
    const gleam = (t * 0.6) % 1.8;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const q = i / 5;
        const a = Math.PI / 2 - side * (0.25 + q * 1.5);
        const len = k.px(12 - 3 * q, 4.8 - 1.1 * q);
        const lit = Math.max(0, 1 - Math.abs(q - gleam) * 3.5);
        ctx.save(); ctx.translate(...k.at(a, R + 8.5 * u)); ctx.rotate(a - side * (Math.PI / 2 - 0.62 + Math.sin(t * 1.8 + i * 0.6) * 0.07));
        const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, '#8a6508'); g.addColorStop(0.55, i % 2 ? '#ffd700' : '#e0a800'); g.addColorStop(1, '#fff7c2');
        ctx.fillStyle = g; ctx.shadowColor = '#ffb300'; ctx.shadowBlur = 3 * u; k.leaf(len, len * 0.24, 0.45); ctx.fill(); ctx.shadowBlur = 0;
        if (lit > 0) { ctx.fillStyle = `rgba(255,255,255,${(lit * 0.75).toFixed(3)})`; ctx.fill(); }
        ctx.strokeStyle = 'rgba(138,101,8,.6)'; ctx.lineWidth = k.px(0.5, 0.35); ctx.beginPath(); ctx.moveTo(len * 0.1, 0); ctx.lineTo(len * 0.85, 0); ctx.stroke();
        ctx.restore();
      }
    }
    // a sun-star set over the head
    const sy = c - D / 2 - 7 * u + Math.sin(t * 2.2) * 1.2 * u;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, sy, k.px(10, 4), '255,224,102', 0.55 + 0.2 * Math.sin(t * 4));
    ctx.globalCompositeOperation = 'source-over';
    k.star4(c, sy, k.px(9.5, 3.9), t * 0.4, '#fff7c2', 1);
    k.star4(c, sy, k.px(5.5, 2.3), t * 0.4 + Math.PI / 4, '#ffd700', 0.95);
    // gold dust rising
    ctx.globalCompositeOperation = 'lighter';
    for (const p of k.parts(8, 0.08, () => ({ x: c + rnd(-1, 1) * R * 1.6, y: c + R * 1.5, vy: rnd(0.25, 0.7) * u, ph: rnd(TAU), life: 1 }))) {
      p.y -= p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.3 * u; p.life -= 0.008;
      if (k.off(p.x, p.y)) k.glow(p.x, p.y, k.px(2.2, 0.9), '255,224,102', p.life * (0.6 + 0.4 * Math.sin(t * 9 + p.ph)) * k.edge(p.x, p.y));
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const s of k.fixed(6, () => ({ a: rnd(TAU), r: rnd(0, 18) * u, ph: rnd(TAU) }), 'glints')) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(8, 3), t + s.ph, '#fff7c2', Math.max(0, Math.sin(t * 2.4 + s.ph)));
    }
  },

  platinum(k, t) {
    const { ctx, c, u, R, D } = k;
    k.rays(16, -t * 0.3, 38 * u, '125,211,252', 0.26);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.7, '56,189,248', 0.2 + 0.07 * Math.sin(t * 2.6));
    // wings of light: five blades each side, fanned out, beating slowly
    const beat = Math.sin(t * 2.2);
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(c, c); ctx.scale(side, 1); ctx.translate(Math.cos(-0.15) * R, Math.sin(-0.15) * R); ctx.rotate(beat * 0.08);
      for (let i = 4; i >= 0; i--) {
        const len = k.px(54 - i * 7, 19.5 - i * 2.5);
        ctx.save(); ctx.rotate(-1.12 + i * 0.32 * (1 - 0.1 * beat));
        const g = ctx.createLinearGradient(0, 0, len, 0);
        g.addColorStop(0, 'rgba(255,255,255,.98)'); g.addColorStop(0.6, 'rgba(125,211,252,.8)'); g.addColorStop(1, 'rgba(56,189,248,.12)');
        ctx.fillStyle = g; k.leaf(len, k.px(4.8, 1.9), 0.3); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = k.px(0.7, 0.4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.7, 0); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    k.ring(R + 8 * u, k.px(1.4, 0.6), 'rgba(186,230,253,.8)', '#7dd3fc', 8 * u);
    k.ring(R, 4 * u, k.conic(-t * 2.2, ['#e2e8f0', '#7dd3fc', '#ffffff', '#38bdf8', '#f1f5f9', '#0ea5e9', '#e2e8f0']), '#7dd3fc', 14 * u);
    // two lights chasing each other round the outer ring
    for (let n = 0; n < 2; n++) k.comet(t * 2.4 + n * Math.PI, R + 8 * u, { n: 16, step: 0.06, size: 5.5, rgb: '224,242,254', alpha: 0.85 });
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R - 1.4 * u, k.px(0.7, 0.4), 'rgba(255,255,255,.8)');
    k.shine(t, 3, 4 * u, '186,230,253');
    k.hole();
    // a star of platinum over the head
    const sy = c - D / 2 - 8 * u + Math.sin(t * 2.2) * 1.4 * u;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, sy, k.px(12, 4.6), '186,230,253', 0.6 + 0.2 * Math.sin(t * 4));
    ctx.globalCompositeOperation = 'source-over';
    k.star4(c, sy, k.px(11, 4.4), 0, '#ffffff', 1);
    k.star4(c, sy, k.px(6.5, 2.6), Math.PI / 4, '#bae6fd', 0.9);
    for (const s of k.fixed(6, () => ({ a: rnd(TAU), r: rnd(4, 24) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(8, 3), t + s.ph, '#e0f2fe', Math.max(0, Math.sin(t * 2.6 + s.ph)));
    }
  },

  diamond(k, t) {
    const { ctx, c, u, R, D } = k;
    const hue = (t * 60) % 360;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) {
      const a0 = t * 0.4 + (i * TAU) / 18;
      const L = R + (i % 2 ? 30 : 48) * u;
      const half = 0.07;
      const h = (hue + i * 20) % 360;
      const g = ctx.createRadialGradient(c, c, R * 0.9, c, c, L);
      g.addColorStop(0, `hsla(${h},95%,70%,.42)`); g.addColorStop(1, `hsla(${h},95%,70%,0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, L, a0 - half, a0 + half); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.75, '167,139,250', 0.22 + 0.08 * Math.sin(t * 3));
    k.glow(c, c, R * 1.4, '103,232,249', 0.16);
    k.ring(R, 4 * u, k.conic(t * 3, ['#67e8f9', '#a78bfa', '#f0abfc', '#fde68a', '#6ee7b7', '#67e8f9']), '#c4b5fd', 16 * u);
    ctx.save(); ctx.setLineDash([2 * u, 6 * u]); ctx.lineDashOffset = -t * 20 * u; k.ring(R + 7 * u, k.px(2, 0.8), k.conic(-t * 2, ['#f0abfc', '#67e8f9', '#fde68a', '#a78bfa', '#f0abfc'])); ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R - 1.4 * u, k.px(0.7, 0.4), 'rgba(255,255,255,.85)');
    k.shine(t, 3.4, 4 * u);
    k.hole();
    // a cut stone: the table on top, the crown sloping to the girdle, the
    // pavilion down to a point; its facets show when it is big enough
    const gem = (x, y, s, rot, h) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.lineJoin = 'round';
      const g = ctx.createLinearGradient(-s, -s * 0.6, s, s);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, `hsl(${h},95%,80%)`); g.addColorStop(1, `hsl(${(h + 60) % 360},90%,62%)`);
      ctx.fillStyle = g; ctx.shadowColor = `hsl(${h},95%,75%)`; ctx.shadowBlur = s * 0.9;
      ctx.beginPath(); ctx.moveTo(-s * 0.55, -s * 0.62); ctx.lineTo(s * 0.55, -s * 0.62); ctx.lineTo(s, -s * 0.18); ctx.lineTo(0, s); ctx.lineTo(-s, -s * 0.18); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(s * 0.07, 0.4); ctx.stroke();
      if (s > 3.2) {
        ctx.beginPath(); ctx.moveTo(-s, -s * 0.18); ctx.lineTo(s, -s * 0.18);
        ctx.moveTo(-s * 0.55, -s * 0.62); ctx.lineTo(-s * 0.3, -s * 0.18); ctx.lineTo(0, s); ctx.lineTo(s * 0.3, -s * 0.18); ctx.lineTo(s * 0.55, -s * 0.62);
        ctx.moveTo(-s * 0.3, -s * 0.18); ctx.lineTo(0, -s * 0.62); ctx.lineTo(s * 0.3, -s * 0.18);
        ctx.stroke();
      }
      ctx.restore();
    };
    // five stones in orbit, each its own colour, light trailing behind
    for (let i = 0; i < 5; i++) {
      const a = -t * 1.1 + (i * TAU) / 5;
      ctx.globalCompositeOperation = 'lighter';
      k.comet(a, R + 15 * u, { n: 8, step: -0.07, size: 5, rgb: '224,231,255', head: '224,231,255', alpha: 0.45 });
      ctx.globalCompositeOperation = 'source-over';
      const [x, y] = k.at(a, R + 15 * u);
      gem(x, y, k.px(5.8, 2.6), Math.sin(t * 2 + i) * 0.3, (hue + i * 72) % 360);
    }
    // the great stone over the head, and the flare off it
    const gy = c - D / 2 - 9 * u + Math.sin(t * 2.4) * 1.4 * u;
    const flare = 0.6 + 0.4 * Math.sin(t * 3.2);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, gy, k.px(15, 5.5), '233,213,255', 0.5 * flare);
    ctx.fillStyle = `rgba(255,255,255,${(0.85 * flare).toFixed(3)})`;
    k.lens(c - k.px(27, 10) * flare, gy, c + k.px(27, 10) * flare, gy, k.px(1.7, 0.7)); ctx.fill();
    k.lens(c, gy - k.px(16, 6) * flare, c, gy + k.px(16, 6) * flare, k.px(1.4, 0.6)); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    gem(c, gy, k.px(11.5, 4.8), 0, (hue + 200) % 360);
    // flashes of colour thrown off it
    for (const s of k.fixed(10, () => ({ a: rnd(TAU), r: rnd(2, 30) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(9, 3.2), t * 1.4 + s.ph, `hsl(${Math.round((hue + s.ph * 57) % 360)},95%,85%)`, Math.max(0, Math.sin(t * 3 + s.ph)));
    }
  },

  fire(k, t) {
    // 連勝: a crown of flames with a real edge over a body of fire, embers
    // flying up, two fireballs circling, and every few seconds the whole
    // fire flaring up with a ring of heat
    const { ctx, c, u, R, S } = k;
    const lt = k.still ? 1.1 : t;
    S.sparks ||= [];
    const CYCLE = 4.2;
    const cyc = (lt % CYCLE) / CYCLE;
    // 1 at the flare, gone in about half a second
    const flare = k.still ? 0.2 : Math.max(0, 1 - cyc * 8) ** 1.5;
    const ember = (a, speed) => ({
      x: c + Math.cos(a) * R, y: c + Math.sin(a) * R,
      vx: Math.cos(a) * speed * 0.5 * u + rnd(-0.5, 0.5) * u, vy: Math.sin(a) * speed * 0.3 * u - rnd(2.2, 4.4) * u - 0.25,
      life: 1, d: rnd(0.02, 0.045),
    });
    if (!k.still) {
      // the body of the fire: soft tongues born on the ring, rising and cooling
      for (let i = 0; i < 6; i++) {
        const a = Math.random() < 0.62 ? rnd(-Math.PI, 0) : rnd(TAU);
        const up = Math.max(0, -Math.sin(a)); // 1 right at the top, 0 at the sides and below
        S.parts.push({
          x: c + Math.cos(a) * R, y: c + Math.sin(a) * R, vx: Math.cos(a) * 0.25 * u + rnd(-0.4, 0.4) * u,
          vy: -rnd(0.8, 2.1) * u * (0.75 + up * 0.95), life: 1, d: rnd(0.02, 0.045),
          s: Math.max(rnd(9, 18) * u * (1 + up * 0.5), 2.6 + up * 1.8), up,
        });
      }
      if (Math.random() < 0.5) S.sparks.push(ember(rnd(-Math.PI * 0.95, -Math.PI * 0.05), 0));
      // the flare throws a ring of embers, once
      const n = Math.floor(lt / CYCLE);
      if (S.flareN !== undefined && S.flareN !== n) {
        for (let i = 0; i < 16; i++) S.sparks.push(ember((i * TAU) / 16 + rnd(0.3), rnd(2, 5)));
      }
      S.flareN = n;
    }
    ctx.globalCompositeOperation = 'lighter';
    // the halo flickers like a fire, not a lamp
    k.glow(c, c - 6 * u, R * 1.85, '255,70,0', 0.2 + 0.09 * Math.sin(lt * 11) + 0.05 * Math.sin(lt * 23 + 1) + 0.2 * flare);
    if (!k.still) {
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.x += p.vx; p.y += p.vy; p.vx += rnd(-0.14, 0.14) * u; p.vy *= 0.992; p.life -= p.d;
        const heat = p.life;
        const rgb = heat > 0.8 ? '255,246,200' : heat > 0.5 ? '255,160,36' : heat > 0.22 ? '255,64,8' : '140,20,6';
        const rad = p.s * (0.4 + heat * 0.7);
        k.glow(p.x, p.y, rad, rgb, (0.26 + p.up * 0.12) * heat * k.edge(p.x, p.y - rad));
      }
    }
    // the ring of heat thrown off by the flare
    if (!k.still && cyc < 0.14) {
      const q = cyc / 0.14;
      k.ring(R + q * k.px(34, 11), k.px(3 * (1 - q) + 0.6, 0.7), `rgba(255,170,60,${(0.75 * (1 - q)).toFixed(3)})`, '#ff6d00', 10 * u);
    }
    // the crown of flames: each tongue a blade with a red-orange body and a
    // white-hot core, leaning up, licking from side to side
    const TONGUES = 18;
    const tongue = (len, hw, bend) => {
      ctx.beginPath(); ctx.moveTo(0, -hw);
      ctx.quadraticCurveTo(len * 0.45, -hw * 1.5 + bend * 0.3, len, bend);
      ctx.quadraticCurveTo(len * 0.4, hw * 1.25 + bend * 0.5, 0, hw);
      ctx.closePath();
    };
    // three layers: dark red at the back and bigger, the orange body, the core
    for (const layer of [-1, 0, 1]) {
      ctx.globalCompositeOperation = layer > 0 ? 'lighter' : 'source-over';
      for (let i = 0; i < TONGUES; i++) {
        const a = (i * TAU) / TONGUES + 0.2;
        const up = (1 - Math.sin(a)) / 2; // 1 at the top, 0 at the bottom
        const ph = layer < 0 ? 1.7 : 0; // the back layer flickers out of step
        const flick = 0.78 + 0.2 * Math.sin(lt * 9 + i * 2.4 + ph) + 0.12 * Math.sin(lt * 17 + i * 1.3 + ph);
        const len = Math.min(k.px(45, 12.5), k.px(56, 15.5) * (0.22 + 0.78 * up ** 1.1) * flick * (1 + 0.25 * flare) * (i % 2 ? 0.66 : 1));
        const hw = k.px(10.5, 3.3) * (0.62 + 0.38 * up) * (i % 2 ? 0.8 : 1);
        const bend = Math.sin(lt * 7 + i * 1.9 + ph) * len * 0.2;
        // flames rise: the tongue leans from straight out towards straight up
        const dir = Math.atan2(Math.sin(a) * 0.62 - 0.6, Math.cos(a) * 0.62);
        ctx.save(); ctx.translate(c + Math.cos(a) * (R - u), c + Math.sin(a) * (R - u)); ctx.rotate(dir);
        const g = ctx.createLinearGradient(0, 0, len, 0);
        if (layer > 0) {
          g.addColorStop(0, 'rgba(255,253,231,.95)'); g.addColorStop(0.4, 'rgba(255,213,79,.8)'); g.addColorStop(0.68, 'rgba(255,152,0,0)');
          ctx.fillStyle = g; tongue(len * 0.64, hw * 0.5, bend * 0.5);
        } else if (layer < 0) {
          g.addColorStop(0, 'rgba(190,30,0,.8)'); g.addColorStop(0.7, 'rgba(150,16,0,.6)'); g.addColorStop(1, 'rgba(90,0,0,0)');
          ctx.fillStyle = g; tongue(Math.min(k.px(48, 13.5), len * 1.22), hw * 1.35, -bend * 0.8);
        } else {
          g.addColorStop(0, 'rgba(255,160,30,.96)'); g.addColorStop(0.55, 'rgba(255,72,0,.92)'); g.addColorStop(0.85, 'rgba(210,30,0,.6)'); g.addColorStop(1, 'rgba(127,0,0,0)');
          ctx.fillStyle = g; tongue(len, hw, bend);
        }
        ctx.fill(); ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    // two fireballs circling, one each way
    k.comet(lt * 2.5, R + k.px(11, 3.8), { n: 18, step: 0.075, size: 6.5, rgb: '255,120,20', head: '255,250,220' });
    k.comet(-lt * 2 + 2, R + k.px(18, 6), { n: 14, step: -0.08, size: 5, rgb: '255,70,10', head: '255,224,130' });
    if (!k.still) {
      S.sparks = S.sparks.filter((p) => p.life > 0);
      for (const p of S.sparks) {
        p.x += p.vx; p.y += p.vy; p.vx += rnd(-0.1, 0.1) * u; p.vy += 0.02 * u; p.life -= p.d;
        ctx.save(); ctx.shadowColor = '#ffb300'; ctx.shadowBlur = 5 * u;
        k.spark(p, '255,236,170', k.px(1.7, 0.9), 2.2);
        ctx.restore();
      }
    }
    // the ring itself: molten, with a white-hot inner edge
    k.ring(R, 3.6 * u, k.conic(lt * 5, ['#fff3c4', '#ffb300', '#ff3d00', '#7f0000', '#ff6d00', '#ffe082', '#fff3c4']), '#ff6d00', (16 + 14 * flare) * u);
    k.ring(R - 1.4 * u, 1 * u, 'rgba(255,250,210,.9)', '#ffd54f', 6 * u);
    ctx.globalCompositeOperation = 'source-over';
    k.hole();
  },

  thunder(k, t) {
    // 波動: six conductors on the ring with arcs jumping between them, a crown
    // of static, ball lightning circling, and every couple of seconds a
    // forked bolt striking down from the sky with its thunderclap
    const { ctx, c, u, R, S } = k;
    const lt = k.still ? 0.9 : t;
    S.tick++;
    const NODES = 6;
    const rot = lt * 0.22;
    const STRIKE = 2.6;
    // a jagged line between two points: the ends stay put, the middle wanders
    const jag = (x0, y0, x1, y1, n, amp) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const q = i / n;
        const wander = i && i < n ? amp : 0;
        pts.push([x0 + (x1 - x0) * q + rnd(-wander, wander), y0 + (y1 - y0) * q + rnd(-wander, wander)]);
      }
      return pts;
    };
    // arcs between neighbouring conductors, bowed outward, redrawn every few
    // draws (kept as angle / radius, so they turn with the conductors)
    if (k.still ? !S.bolts.length : S.tick % 3 === 0) {
      S.bolts = [];
      for (let i = 0; i < NODES; i++) {
        if (!k.still && Math.random() > 0.72) continue; // a gap goes dark now and then
        const bow = k.px(rnd(9, 20), 3.6);
        const pts = [];
        for (let j = 0; j <= 10; j++) {
          const wander = j && j < 10 ? rnd(-4.6, 4.6) * u : 0;
          pts.push([((i + j / 10) * TAU) / NODES, R + Math.sin((j / 10) * Math.PI) * bow + wander]);
        }
        S.bolts.push(pts);
      }
    }
    // the strike: from the top of the canvas down onto the ring, with two forks
    const strikeNow = () => {
      const a = -Math.PI / 2 + rnd(-0.75, 0.75);
      const [hx, hy] = k.at(a, R);
      const main = jag(hx + rnd(-16, 16) * u, 0, hx, hy, 9, 5 * u);
      const fork = (i, side) => jag(main[i][0], main[i][1], main[i][0] + side * rnd(10, 20) * u, main[i][1] + rnd(8, 16) * u, 4, 3 * u);
      return { lines: [main, fork(2, 1), fork(4, -1), fork(6, 1)], hit: [hx, hy], life: 1 };
    };
    if (k.still) {
      S.strike ||= { ...strikeNow(), life: 0.75 };
    } else {
      const n = Math.floor(lt / STRIKE);
      if (S.strikeN !== undefined && S.strikeN !== n) {
        S.strike = strikeNow();
        S.flash = 1;
        const [hx, hy] = S.strike.hit;
        for (let i = 0; i < 12; i++) S.parts.push({ x: hx, y: hy, vx: rnd(-2.2, 2.2) * u, vy: rnd(-2.6, 1) * u, life: 1, d: rnd(0.04, 0.08) });
      }
      S.strikeN = n;
      // static spitting off a conductor
      if (Math.random() < 0.35) {
        const a = rot + (Math.floor(rnd(NODES)) * TAU) / NODES;
        S.parts.push({ x: c + Math.cos(a) * R, y: c + Math.sin(a) * R, vx: Math.cos(a) * rnd(0.8, 2) * u + rnd(-0.6, 0.6) * u, vy: Math.sin(a) * rnd(0.8, 2) * u + rnd(-0.6, 0.6) * u, life: 1, d: rnd(0.05, 0.09) });
      }
      if (S.strike) S.strike.life -= 0.06;
      // a bolt leaping off a conductor into the dark, now and then
      S.rays = (S.rays || []).filter((r) => (r.life -= 0.1) > 0);
      if (S.tick % 3 === 0 && Math.random() < 0.55) {
        const a = rot + (Math.floor(rnd(NODES)) * TAU) / NODES;
        const [x0, y0] = k.at(a, R);
        const [x1, y1] = k.at(a + rnd(-0.35, 0.35), R + rnd(26, 44) * u);
        S.rays.push({ pts: jag(x0, y0, x1, y1, 7, 4 * u), life: 1 });
      }
    }
    S.flash = k.still ? 0.2 : (S.flash || 0) * 0.86;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.85, '56,189,248', 0.16 + 0.3 * S.flash);
    k.glow(c, c, R * 1.45, '129,140,248', 0.14 + 0.1 * S.flash);
    // the thunderclap: a ring thrown off the avatar
    if (!k.still && S.flash > 0.08) {
      const q = 1 - S.flash;
      k.ring(R + q * k.px(30, 10), k.px(2.4 * S.flash + 0.5, 0.6), `rgba(186,230,253,${(0.8 * S.flash).toFixed(3)})`, '#38bdf8', 8 * u);
    }
    // a crown of static: fine hairs standing off the ring, never two alike
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = k.px(0.9, 0.5);
    for (let i = 0; i < 30; i++) {
      const a = (i * TAU) / 30 + 0.05 * Math.sin(lt * 5 + i * 3.1);
      const len = k.px(5, 1.8) + k.px(12, 4) * Math.abs(Math.sin(lt * 13 + i * 7.3)) * (1 + S.flash);
      const [x0, y0] = k.at(a, R + 1.5 * u);
      const [x1, y1] = k.at(a + 0.04 * Math.sin(lt * 9 + i), R + 1.5 * u + len);
      ctx.strokeStyle = `rgba(186,230,253,${(0.25 + 0.4 * Math.abs(Math.sin(lt * 11 + i * 2.3))).toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.restore();
    k.ring(R, 3.4 * u, k.conic(-lt * 3, ['#1e3a8a', '#7dd3fc', '#eef2ff', '#6366f1', '#0ea5e9', '#e0f2fe', '#1e3a8a']), '#38bdf8', (14 + 12 * S.flash) * u);
    k.ring(R - 1.4 * u, k.px(0.9, 0.5), `rgba(238,242,255,${(0.6 + 0.4 * S.flash).toFixed(3)})`, '#7dd3fc', 5 * u);
    // every line of lightning is drawn twice: a wide blue one, a thin white
    // one on top. `fromSky`: it melts into the dark over the top tenth of the
    // canvas instead of being cut off flat (the line itself fades, so
    // whatever else is drawn up there is left alone)
    const stroke = (pts, alpha, wide, fromSky = false) => {
      for (const [w, rgb, a, blur] of [[k.px(2.8 * wide, 1.3), '125,211,252', 0.9 * alpha, 14 * u], [k.px(1.1 * wide, 0.6), '255,255,255', alpha, 4 * u]]) {
        let col = `rgba(${rgb},${a.toFixed(3)})`;
        if (fromSky) {
          const g = ctx.createLinearGradient(0, 0, 0, k.C * 0.1);
          g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, col);
          col = g;
        }
        ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = w; ctx.strokeStyle = col; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = blur;
        ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.restore();
      }
    };
    for (const arc of S.bolts) stroke(arc.map(([a, r]) => k.at(a + rot, r)), 1, 1.2);
    for (const ray of S.rays || []) stroke(ray.pts, ray.life, 0.5 + 0.7 * ray.life);
    // the conductors
    for (let i = 0; i < NODES; i++) {
      const [x, y] = k.at(rot + (i * TAU) / NODES, R);
      k.glow(x, y, k.px(10, 3.6), '186,230,253', 0.6 + 0.4 * S.flash);
      k.star4(x, y, k.px(9.5, 3.6), rot + (i * TAU) / NODES, '#f0f9ff', 0.95);
    }
    // ball lightning, one each way
    k.comet(lt * 3.1, R + k.px(15, 5), { n: 14, step: 0.09, size: 8, rgb: '125,211,252' });
    k.comet(-lt * 2.3 + 1, R + k.px(25, 8.5), { n: 12, step: -0.09, size: 6, rgb: '165,180,252' });
    // the bolt from the sky, fading where it leaves the canvas, and its hit
    if (S.strike && S.strike.life > 0) {
      const al = Math.min(1, S.strike.life * 1.5);
      S.strike.lines.forEach((pts, i) => stroke(pts, al * (i ? 0.8 : 1), i ? 1 : 2.2, true));
      const [hx, hy] = S.strike.hit;
      k.glow(hx, hy, k.px(24, 8), '224,242,254', al);
    }
    if (!k.still) {
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.x += p.vx; p.y += p.vy; p.life -= p.d;
        if (k.off(p.x, p.y)) k.spark(p, '224,242,254', k.px(1.5, 0.8), 2.5);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    k.hole();
  },

  // 黃金律: a studded ring, coins orbiting
  coin(k, t) {
    const { ctx, c, u, R } = k;
    k.rays(14, t * 0.35, 40 * u, '255,215,0', 0.3);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.6, '255,200,40', 0.22 + 0.07 * Math.sin(t * 3));
    ctx.globalCompositeOperation = 'source-over';
    // studded outer ring, counter-rotating
    for (let i = 0; i < 24; i++) {
      const [x, y] = k.at(-t * 0.6 + (i * TAU) / 24, R + 7.5 * u);
      ctx.fillStyle = i % 3 === 0 ? '#fff6c8' : '#c9940a'; ctx.beginPath(); ctx.arc(x, y, k.px(i % 3 === 0 ? 2.1 : 1.3, i % 3 === 0 ? 0.9 : 0.6), 0, TAU); ctx.fill();
    }
    k.ring(R + 7.5 * u, k.px(0.8, 0.4), 'rgba(255,215,0,.45)');
    k.ring(R, 4.2 * u, k.conic(t * 1.6, ['#8a6508', '#fff7c2', '#ffd700', '#a67400', '#fffbe6', '#e0a800', '#8a6508']), '#ffb300', 12 * u);
    k.ring(R - 1.5 * u, k.px(0.7, 0.4), 'rgba(255,251,230,.75)');
    k.shine(t, 2.6, 4.2 * u, '255,240,170');
    k.hole();
    // one coin at any point of its spin: the face narrows to the edge and
    // comes back as the other side; a rim, and a star struck in the middle
    const coin = (x, y, r, spin, alpha = 1) => {
      if (alpha <= 0) return;
      const w = Math.cos(spin);
      const rx = Math.max(Math.abs(w) * r, r * 0.14);
      ctx.save(); ctx.globalAlpha = Math.min(1, alpha); ctx.shadowColor = '#ffb300'; ctx.shadowBlur = 8 * u;
      // its thickness, showing on the side turned away
      ctx.fillStyle = '#8a6508'; ctx.beginPath(); ctx.ellipse(x + (Math.sin(spin) < 0 ? -1 : 1) * r * 0.16 * (1 - Math.abs(w)), y, rx, r, 0, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
      const g = ctx.createLinearGradient(x - rx, y - r, x + rx, y + r);
      g.addColorStop(0, '#fffbe6'); g.addColorStop(0.5, w > 0 ? '#ffd700' : '#e0a800'); g.addColorStop(1, '#8a6508');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rx, r, 0, 0, TAU); ctx.fill();
      if (Math.abs(w) > 0.3) {
        ctx.strokeStyle = 'rgba(138,101,8,.8)'; ctx.lineWidth = Math.max(r * 0.1, 0.4); ctx.beginPath(); ctx.ellipse(x, y, rx * 0.74, r * 0.74, 0, 0, TAU); ctx.stroke();
        ctx.translate(x, y); ctx.scale(Math.abs(w), 1); ctx.fillStyle = w > 0 ? '#fff7c2' : '#a67400'; ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const sa = -Math.PI / 2 + (i * TAU) / 10;
          const sr = r * (i % 2 ? 0.2 : 0.48);
          ctx.lineTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
        }
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    };
    // three in orbit, flipping
    for (let i = 0; i < 3; i++) {
      const [x, y] = k.at(t * 1.3 + (i * TAU) / 3, R + 17 * u);
      coin(x, y, k.px(8, 3.4), t * 6 + i * 2);
    }
    // and a fountain of them tossed up from below, falling back
    for (const p of k.parts(9, 0.12, () => {
      const side = Math.random() < 0.5 ? -1 : 1;
      return { x: c + side * rnd(0.55, 1.25) * R, y: c + R * 1.75, vx: side * rnd(0, 0.6) * u, vy: -rnd(3, 4.6) * u, spin: rnd(TAU), sv: rnd(0.2, 0.4), z: rnd(0.6, 0.9), life: 1 };
    })) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.085 * u; p.spin += p.sv; p.life -= 0.007;
      if (p.vy > 0 && p.y > c + R * 1.85) p.life = 0;
      if (k.off(p.x, p.y)) coin(p.x, p.y, k.px(6, 2.6) * p.z, p.spin, k.edge(p.x, p.y));
    }
    for (const s of k.fixed(7, () => ({ a: rnd(TAU), r: rnd(-4, 22) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(8, 3), t + s.ph, '#fff7c2', Math.max(0, Math.sin(t * 2.4 + s.ph)));
    }
  },

  king(k, t) {
    const { ctx, c, u, R, D } = k;
    k.rays(16, t * 0.25, 50 * u, '250,204,21', 0.34);
    k.rays(8, -t * 0.18, 34 * u, '216,180,254', 0.22, 0.3);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.7, '168,85,247', 0.22 + 0.08 * Math.sin(t * 2.5));
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setLineDash([3 * u, 6 * u]); ctx.lineDashOffset = t * 22 * u;
    k.ring(R + 8 * u, k.px(2, 0.8), '#facc15', '#f59e0b', 6 * u); ctx.restore();
    ctx.save(); ctx.setLineDash([1.2 * u, 7 * u]); ctx.lineDashOffset = -t * 16 * u;
    k.ring(R + 13 * u, k.px(1.6, 0.6), '#e9d5ff'); ctx.restore();
    k.ring(R, 4.2 * u, k.conic(t * 2, ['#4c1d95', '#fde68a', '#a855f7', '#fff7cc', '#7c3aed', '#facc15', '#4c1d95']), '#c084fc', 14 * u);
    k.ring(R - 1.5 * u, k.px(0.7, 0.4), 'rgba(255,247,204,.8)');
    k.shine(t, 3, 4.2 * u, '253,230,138');
    k.hole();
    // fleurs-de-lis at the foot and to either side
    const fleur = (a) => {
      const s = k.px(10, 4.2);
      ctx.save(); ctx.translate(...k.at(a, R + 5 * u)); ctx.rotate(a);
      const g = ctx.createLinearGradient(0, 0, s, 0); g.addColorStop(0, '#b45309'); g.addColorStop(0.5, '#facc15'); g.addColorStop(1, '#fff7cc');
      ctx.fillStyle = g; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 5 * u;
      k.leaf(s, s * 0.26, 0.5); ctx.fill();
      for (const turn of [-0.8, 0.8]) { ctx.save(); ctx.rotate(turn); k.leaf(s * 0.72, s * 0.2, 0.6); ctx.fill(); ctx.restore(); }
      ctx.fillStyle = '#a855f7'; ctx.shadowColor = '#a855f7'; ctx.beginPath(); ctx.arc(s * 0.14, 0, Math.max(s * 0.15, 0.7), 0, TAU); ctx.fill();
      ctx.restore();
    };
    fleur(Math.PI / 2); fleur(0.2); fleur(Math.PI - 0.2);
    // the jewels of the realm in orbit: ruby, sapphire, emerald, amethyst
    ['239,68,68', '59,130,246', '16,185,129', '168,85,247'].forEach((rgb, i) => {
      const [x, y] = k.at(t * 0.7 + (i * TAU) / 4 + 0.75, R + 20 * u);
      const r = k.px(3.6, 1.6);
      ctx.globalCompositeOperation = 'lighter';
      k.glow(x, y, r * 2.8, rgb, 0.55 + 0.25 * Math.sin(t * 3 + i * 1.6));
      ctx.globalCompositeOperation = 'source-over';
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, `rgb(${rgb})`); g.addColorStop(1, 'rgba(15,10,46,.9)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    });
    // the crown, floating
    const cy = c - D / 2 - 5 * u + Math.sin(t * 2.2) * 1.6 * u;
    k.crown(cy, 50 * u, ['#fff7cc', '#facc15', '#b45309'], '#a855f7');
    k.star4(c, cy - Math.max(50 * u, 11) * 0.62, k.px(7, 2.8), t * 1.5, '#ffffff', 0.5 + 0.5 * Math.sin(t * 3.4));
    for (const s of k.fixed(9, () => ({ a: rnd(TAU), r: rnd(4, 30) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(9, 3.2), t * 1.2 + s.ph, '#fde68a', Math.max(0, Math.sin(t * 2.8 + s.ph)));
    }
  },

  frost(k, t) {
    const { ctx, c, u, R, S } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.7, '125,211,252', 0.2 + 0.06 * Math.sin(t * 2));
    // ice crystals growing out of the ring: each with a ridge of light down
    // it, the big ones branching
    const shard = (bx, by, a, len, hw) => {
      const tx = bx + Math.cos(a) * len;
      const ty = by + Math.sin(a) * len;
      const g = ctx.createLinearGradient(bx, by, tx, ty); g.addColorStop(0, 'rgba(240,249,255,.95)'); g.addColorStop(0.6, 'rgba(125,211,252,.75)'); g.addColorStop(1, 'rgba(56,189,248,.05)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx - Math.sin(a) * hw, by + Math.cos(a) * hw); ctx.lineTo(tx, ty); ctx.lineTo(bx + Math.sin(a) * hw, by - Math.cos(a) * hw); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = k.px(0.6, 0.35); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a) * len * 0.8, by + Math.sin(a) * len * 0.8); ctx.stroke();
      return [tx, ty];
    };
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16 + t * 0.12;
      const len = (i % 2 ? 13 : 25) * u + Math.sin(t * 2 + i) * 3 * u;
      const [bx, by] = k.at(a, R + 1 * u);
      const [tx, ty] = shard(bx, by, a, len, k.px(i % 2 ? 2.6 : 3.8, 1));
      if (i % 2) continue;
      // two smaller crystals off its sides
      const [mx, my] = k.at(a, R + 1 * u + len * 0.42);
      shard(mx, my, a + 0.85, len * 0.38, k.px(1.6, 0.6));
      shard(mx, my, a - 0.85, len * 0.38, k.px(1.6, 0.6));
      k.star4(tx, ty, k.px(5, 2), t + i, '#ffffff', Math.max(0, Math.sin(t * 3 + i * 1.7)));
    }
    k.ring(R, 3.4 * u, k.conic(-t * 0.9, ['#e0f2fe', '#38bdf8', '#f0f9ff', '#0ea5e9', '#bae6fd', '#ffffff', '#e0f2fe']), '#7dd3fc', 14 * u);
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R - 1.3 * u, k.px(0.7, 0.4), 'rgba(255,255,255,.85)');
    k.hole();
    if (k.still) return;
    // snow coming down: the bigger flakes have six arms and turn
    if (S.parts.length < 26 && Math.random() < 0.5) S.parts.push({ x: c + rnd(-1, 1) * R * 1.7, y: c - R * 1.9, vy: rnd(0.35, 0.9) * u, ph: rnd(TAU), z: rnd(1, 2.6) });
    S.parts = S.parts.filter((p) => p.y < c + R * 1.9);
    ctx.save(); ctx.strokeStyle = 'rgba(240,249,255,.95)'; ctx.fillStyle = 'rgba(240,249,255,.9)'; ctx.shadowColor = '#bae6fd'; ctx.shadowBlur = 4 * u; ctx.lineCap = 'round';
    for (const p of S.parts) {
      p.y += p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.35 * u;
      // never across the face
      if (!k.off(p.x, p.y)) continue;
      ctx.globalAlpha = k.edge(p.x, p.y);
      if (p.z < 1.8) { ctx.beginPath(); ctx.arc(p.x, p.y, k.px(p.z, 0.6), 0, TAU); ctx.fill(); continue; }
      const arm = k.px(p.z * 1.7, 1.7);
      ctx.lineWidth = k.px(0.7, 0.45); ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const fa = t * 1.2 + p.ph + (i * Math.PI) / 3;
        ctx.moveTo(p.x - Math.cos(fa) * arm, p.y - Math.sin(fa) * arm); ctx.lineTo(p.x + Math.cos(fa) * arm, p.y + Math.sin(fa) * arm);
      }
      ctx.stroke();
    }
    ctx.restore();
  },

  abyss(k, t) {
    // 河牌惡魔: a vortex of shadow. Arms of dark light wind into the ring,
    // tendrils reach out of it and curl, a circle of runes turns the other
    // way, lights are dragged in, souls spiral out, and now and then
    // everything is pulled inward in one beat
    const { ctx, c, u, R, S } = k;
    const lt = k.still ? 1.3 : t;
    const BEAT = 2.9;
    const beat = (lt % BEAT) / BEAT;
    // smoke swirling off the ring: dark wisps, and more glowing ones (the
    // dark ones vanish on a dark page)
    if (!k.still) {
      for (let i = 0; i < 3; i++) {
        S.parts.push({
          a: rnd(TAU), r: R + rnd(-2, 4) * u, va: rnd(0.02, 0.05), vr: rnd(0.12, 0.42) * u, life: 1, d: rnd(0.012, 0.024),
          s: Math.max(rnd(12, 24) * u, 4), light: Math.random() < 0.62, pink: Math.random() < 0.4,
        });
      }
    }
    k.glow(c, c, R * 1.85, '36,12,84', 0.6);
    if (!k.still) {
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.a += p.va; p.r += p.vr; p.life -= p.d;
        const x = c + Math.cos(p.a) * p.r;
        const y = c + Math.sin(p.a) * p.r;
        if (p.light) {
          ctx.globalCompositeOperation = 'lighter'; k.glow(x, y, p.s * 0.7, p.pink ? '232,121,249' : '167,139,250', 0.42 * p.life); ctx.globalCompositeOperation = 'source-over';
        } else k.glow(x, y, p.s, '20,6,48', 0.6 * p.life);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    const pulse = Math.abs(Math.sin(lt * 2.6));
    k.glow(c, c, R * 1.45, '147,51,234', 0.22 + 0.16 * pulse);
    // the vortex: three arms winding in, bright where they meet the ring
    for (let arm = 0; arm < 3; arm++) {
      for (let j = 0; j < 18; j++) {
        const q = j / 17; // 0 far out → 1 on the ring
        const [x, y] = k.at(lt * 0.9 + (arm * TAU) / 3 - (1 - q) * 2.5, R + k.px(3, 1.2) + (1 - q) ** 1.3 * k.px(36, 12));
        k.glow(x, y, k.px(11, 3.8) * (0.45 + 0.55 * q), arm === 1 ? '192,132,252' : '139,92,246', (0.14 + 0.46 * q) * k.edge(x, y));
      }
    }
    // the circle of runes, turning against the vortex, lighting up in a wave
    const rr = R + k.px(33, 11.5);
    k.ring(rr, k.px(0.9, 0.5), 'rgba(167,139,250,.45)');
    k.ring(rr - k.px(8, 3), k.px(0.6, 0.4), 'rgba(167,139,250,.28)');
    const RUNES = [
      [[0, -1, 0, 1], [0, -1, 0.7, -0.3], [0, 0, 0.7, 0.7]],
      [[-0.6, -1, 0.6, 1], [0.6, -1, -0.6, 1]],
      [[0, -1, 0, 1], [-0.7, -0.2, 0, -1], [0.7, -0.2, 0, -1]],
      [[-0.6, 1, 0, -1], [0, -1, 0.6, 1], [-0.3, 0.2, 0.3, 0.2]],
    ];
    const rs = k.px(4.4, 1.7);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = k.px(1.4, 0.7); ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 6 * u;
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12 - lt * 0.3;
      const [x, y] = k.at(a, rr - k.px(4, 1.5));
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);
      ctx.strokeStyle = `rgba(233,213,255,${Math.max(0.22, Math.sin(lt * 4 - i * 0.52)).toFixed(3)})`;
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of RUNES[i % 4]) { ctx.moveTo(x0 * rs, y0 * rs); ctx.lineTo(x1 * rs, y1 * rs); }
      ctx.stroke(); ctx.restore();
    }
    ctx.restore();
    // the beat: a ring closing in on the avatar
    if (!k.still && beat < 0.3) {
      const q = beat / 0.3;
      k.ring(R + (1 - q) ** 2 * k.px(32, 11), k.px(1.6, 0.8), `rgba(216,180,254,${(0.7 * q * (1 - q) * 3).toFixed(3)})`, '#a855f7', 8 * u);
    }
    // tendrils of shadow reaching out of the ring: dark with a lit edge, each
    // curling its own way
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 7; i++) {
      const a0 = (i * TAU) / 7 + lt * 0.12;
      const len = k.px(38, 12.5) * (0.66 + 0.34 * Math.sin(lt * 1.3 + i * 2.1));
      const curl = 0.75 * Math.sin(lt * 1.7 + i * 1.3) + (i % 2 ? 0.35 : -0.35);
      const w = k.px(9, 3.2);
      const side = (sign) => {
        const pts = [];
        for (let j = 0; j <= 8; j++) {
          const s = j / 8;
          const a = a0 + curl * s ** 1.6 * 0.9 + (sign * w * (1 - s) ** 0.85) / (R + len * s);
          pts.push(k.at(a, R - u + len * s));
        }
        return pts;
      };
      const left = side(-1);
      const right = side(1).reverse();
      ctx.save(); ctx.lineJoin = 'round';
      const [mx, my] = left[8];
      const [bx, by] = k.at(a0, R);
      const tg = ctx.createLinearGradient(bx, by, mx, my);
      tg.addColorStop(0, 'rgba(88,28,180,.96)'); tg.addColorStop(0.6, 'rgba(46,16,101,.95)'); tg.addColorStop(1, 'rgba(20,6,48,.9)');
      ctx.fillStyle = tg; ctx.strokeStyle = 'rgba(221,196,255,.9)'; ctx.lineWidth = k.px(1.3, 0.65);
      ctx.shadowColor = '#a855f7'; ctx.shadowBlur = 10 * u;
      ctx.beginPath(); [...left, ...right].forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
      // a point of light at its tip
      const [tx, ty] = left[8];
      ctx.globalCompositeOperation = 'lighter';
      k.glow(tx, ty, k.px(7, 2.5), '232,121,249', 0.85);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalCompositeOperation = 'lighter';
    // lights dragged in from outside, faster the closer they get
    for (const p of k.parts(46, 0.75, () => ({ a: rnd(TAU), r: R + rnd(34, 48) * u, life: 1 }), 'motes')) {
      const near = 1 - Math.min(1, (p.r - R) / (48 * u));
      p.r -= (0.25 + near * 1.3) * u; p.a += 0.02 + near * 0.06;
      if (p.r <= R + u) p.life = 0;
      const [x, y] = k.at(p.a, p.r);
      k.glow(x, y, k.px(2.8, 1.1), '216,180,254', (0.25 + 0.6 * near) * k.edge(x, y));
    }
    k.ring(R, 3.6 * u, k.conic(-lt * 4, ['#0f0a2e', '#a78bfa', '#1e1b4b', '#c4b5fd', '#0f0a2e', '#7c3aed', '#0f0a2e']), '#7c3aed', 16 * u);
    // the inner edge, pulsing bright
    k.ring(R - 1.3 * u, Math.max(1.1 * u, 0.7), `rgba(240,220,255,${0.5 + 0.45 * pulse})`, '#e879f9', 7 * u);
    // souls: bright sparks spiralling outward, each with a short trail
    if (!k.still) {
      for (let n = 0; n < 3; n++) {
        for (let j = 0; j < 9; j++) {
          const q = (lt * 0.5 + n / 3 - j * 0.014 + 1) % 1; // 0 on the ring → 1 far out
          const a = lt * 2.2 + (n * TAU) / 3 + q * 3.4;
          const r = R + 2 * u + q * 30 * u;
          const fade = Math.sin(q * Math.PI) * (1 - j / 9);
          k.glow(c + Math.cos(a) * r, c + Math.sin(a) * r, Math.max((j ? 3.4 - j * 0.25 : 4.2) * u, j ? 1 : 1.5), j ? '232,121,249' : '255,255,255', (j ? 0.6 : 1) * fade);
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    k.hole();
  },

  tide(k, t) {
    const { ctx, c, u, R, S } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.75, '14,165,233', 0.22 + 0.06 * Math.sin(t * 2));
    ctx.globalCompositeOperation = 'source-over';
    // the sea round the ring: a far body of water and a near one, and a
    // swell travelling round the near one
    const swell = t * 0.9;
    const surf = (far, a) => {
      const d = Math.atan2(Math.sin(a - swell), Math.cos(a - swell));
      const chop = Math.sin(a * (far ? 7 : 5) + t * (far ? -1.8 : 2.4)) * (far ? 2.2 : 2.6) + Math.sin(a * 3 - t * 1.3) * 1.6;
      return R + ((far ? 15 : 8) + chop + (far ? 0 : 9 * Math.exp(-d * d * 3.2))) * u;
    };
    for (const far of [true, false]) {
      const g = ctx.createRadialGradient(c, c, R, c, c, R + 22 * u);
      if (far) {
        g.addColorStop(0, 'rgba(12,74,110,.5)'); g.addColorStop(1, 'rgba(56,189,248,.28)');
      } else {
        g.addColorStop(0, 'rgba(8,47,73,.9)'); g.addColorStop(0.45, 'rgba(2,132,199,.8)'); g.addColorStop(1, 'rgba(103,232,249,.85)');
      }
      ctx.fillStyle = g; ctx.beginPath();
      for (let a = 0; a <= TAU + 0.04; a += 0.04) {
        const [x, y] = k.at(a, surf(far, a));
        if (a) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      // foam along the crest
      ctx.save(); ctx.strokeStyle = far ? 'rgba(186,230,253,.45)' : 'rgba(240,249,255,.95)'; ctx.lineWidth = k.px(far ? 0.8 : 1.3, 0.5);
      ctx.shadowColor = '#67e8f9'; ctx.shadowBlur = 5 * u; ctx.stroke(); ctx.restore();
    }
    k.ring(R, 3.6 * u, k.conic(t * 1.4, ['#0c4a6e', '#22d3ee', '#e0f2fe', '#0284c7', '#67e8f9', '#0369a1', '#0c4a6e']), '#22d3ee', 14 * u);
    k.ring(R - 1.3 * u, k.px(0.7, 0.4), 'rgba(224,242,254,.8)');
    k.shine(t, 2.2, 3.6 * u, '207,250,254');
    k.hole();
    // white water on top of the swell
    ctx.globalCompositeOperation = 'lighter';
    for (let j = -2; j <= 2; j++) {
      const a = swell + j * 0.13;
      const [x, y] = k.at(a, surf(false, a) + 1 * u);
      k.glow(x, y, k.px(3.4 - Math.abs(j) * 0.6, 1.3), '240,249,255', 0.8 - Math.abs(j) * 0.18);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (k.still) return;
    // spray thrown off the swell, falling back
    if (Math.random() < 0.5) {
      const a = swell + rnd(-0.3, 0.3);
      const [x, y] = k.at(a, surf(false, a));
      S.parts.push({ x, y, vx: Math.cos(a) * rnd(0.4, 1.3) * u, vy: Math.sin(a) * rnd(0.4, 1.3) * u - rnd(0.3, 1.2) * u, life: 1, z: rnd(1, 2.6) });
    }
    S.parts = S.parts.filter((p) => p.life > 0);
    for (const p of S.parts) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.07 * u; p.life -= 0.025;
      if (!k.off(p.x, p.y)) continue;
      ctx.fillStyle = `rgba(207,250,254,${Math.max(0, p.life).toFixed(3)})`; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 5 * u;
      ctx.beginPath(); ctx.arc(p.x, p.y, k.px(p.z, 0.6), 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    }
  },

  // ── 主題框, the rest of the families (one each) ──────────────────────

  // 累積給出: cherry blossoms on a branch, petals on the wind
  petal(k, t) {
    const { ctx, c, u, R } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.85, '244,114,182', 0.2 + 0.05 * Math.sin(t * 1.8));
    // lights out of focus, drifting behind
    for (const b of k.fixed(5, (i) => ({ a: (i * TAU) / 5 + rnd(0.8), r: rnd(14, 32), z: rnd(8, 13), ph: rnd(TAU) }), 'bokeh')) {
      const [x, y] = k.at(b.a + t * 0.1, R + b.r * u);
      k.glow(x, y, k.px(b.z, 3), '251,207,232', 0.16 + 0.1 * Math.sin(t * 1.3 + b.ph));
    }
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 1.1, ['#831843', '#fbcfe8', '#ec4899', '#fff1f2', '#be185d', '#f9a8d4', '#831843']), '#f472b6', 14 * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(255,241,242,.75)');
    k.shine(t, 2.1, 4 * u, '252,231,243');
    k.hole();
    // one petal, notched at the tip and paler towards it; `flip` turns it over
    const petal = (x, y, rot, s, alpha, flip = 1) => {
      if (alpha <= 0) return;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(1, flip || 0.01); ctx.globalAlpha = Math.min(1, alpha);
      const g = ctx.createLinearGradient(0, 0, s, 0); g.addColorStop(0, '#f472b6'); g.addColorStop(0.5, '#fbcfe8'); g.addColorStop(1, '#fff1f2');
      ctx.fillStyle = g; ctx.shadowColor = '#ec4899'; ctx.shadowBlur = 4 * u;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.bezierCurveTo(s * 0.25, -s * 0.62, s * 0.9, -s * 0.52, s, -s * 0.15);
      ctx.lineTo(s * 0.84, 0); ctx.lineTo(s, s * 0.15);
      ctx.bezierCurveTo(s * 0.9, s * 0.52, s * 0.25, s * 0.62, 0, 0);
      ctx.fill(); ctx.restore();
    };
    // a branch along the lower left and a twig at the upper right, in bloom
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = k.px(2.2, 0.9); ctx.shadowColor = '#431407'; ctx.shadowBlur = 2 * u;
    ctx.beginPath(); ctx.arc(c, c, R + 8 * u, 1.75, 3.75); ctx.stroke();
    ctx.beginPath(); ctx.arc(c, c, R + 8 * u, -1.05, -0.4); ctx.stroke();
    ctx.strokeStyle = 'rgba(253,186,116,.5)'; ctx.lineWidth = k.px(0.7, 0.4); ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(c, c, R + 8.6 * u, 1.8, 3.7); ctx.stroke(); ctx.restore();
    for (const [a, size, ph] of [[2.0, 10.5, 0], [2.75, 8, 1.7], [3.45, 9, 3.1], [-0.72, 9, 4.4]]) {
      const s = k.px(size, size * 0.42) * (1 + 0.05 * Math.sin(t * 2 + ph));
      const [x, y] = k.at(a, R + 9 * u);
      const rot = ph + Math.sin(t * 1.1 + ph) * 0.18;
      for (let i = 0; i < 5; i++) petal(x, y, rot + (i * TAU) / 5, s, 1);
      ctx.save(); ctx.fillStyle = '#be185d'; ctx.beginPath(); ctx.arc(x, y, s * 0.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fde68a'; ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 3 * u;
      for (let i = 0; i < 5; i++) {
        const sa = rot + 0.63 + (i * TAU) / 5;
        ctx.beginPath(); ctx.arc(x + Math.cos(sa) * s * 0.34, y + Math.sin(sa) * s * 0.34, Math.max(s * 0.09, 0.5), 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // petals caught in a spiral round the ring
    for (let i = 0; i < 9; i++) {
      const q = (t * 0.16 + i / 9) % 1;
      const a = t * 0.7 + i * 2.4 + q * 2.2;
      const [x, y] = k.at(a, R + (5 + q * 36) * u);
      petal(x, y, a + t * 3 + i, k.px(5.5, 2.3) * (0.7 + 0.5 * q), Math.sin(q * Math.PI) * 0.95, Math.cos(t * 4 + i * 1.3));
    }
    // and the ones coming down, blown sideways now and then
    const wind = Math.sin(t * 0.5) * 0.5 * u;
    for (const p of k.parts(16, 0.2, () => ({ x: c + rnd(-1, 1) * R * 1.9, y: c - R * 2, vy: rnd(0.45, 1) * u, ph: rnd(TAU), z: rnd(0.8, 1.3), life: 1 }))) {
      p.y += p.vy; p.x += Math.sin(t * 1.6 + p.ph) * 0.6 * u + wind; p.life -= 0.005;
      if (p.y > c + R * 2.1) p.life = 0;
      if (k.off(p.x, p.y)) petal(p.x, p.y, t * 2 + p.ph, k.px(5, 2) * p.z, Math.min(1, p.life * 4) * k.edge(p.x, p.y), Math.cos(t * 3 + p.ph));
    }
  },

  // 單場大贏: a fireworks show
  firework(k, t) {
    const { ctx, c, u, R, S } = k;
    S.flash = (S.flash || 0) * 0.86;
    k.rays(12, t * 0.3, 38 * u, '250,204,21', 0.16);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.85, '192,38,211', 0.2 + 0.06 * Math.sin(t * 2.4) + 0.22 * S.flash);
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 2.2, ['#4a044e', '#f5d0fe', '#d946ef', '#fef08a', '#a21caf', '#facc15', '#4a044e']), '#d946ef', 14 * u);
    ctx.save(); ctx.setLineDash([1.4 * u, 5 * u]); ctx.lineDashOffset = -t * 12 * u; k.ring(R + 6.5 * u, k.px(1.4, 0.6), 'rgba(253,224,71,.8)'); ctx.restore();
    k.shine(t, 3.4, 4 * u, '250,232,255');
    k.hole();
    // a shell's [bright core, colour]
    const PAL = [['255,244,180', '250,204,21'], ['255,214,235', '244,63,160'], ['210,250,255', '34,211,238'], ['225,255,215', '74,222,128'], ['240,225,255', '167,139,250']];
    const lw = k.px(1.9, 0.9);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    if (k.still) {
      // three shells caught in mid-air
      for (const [a, far, q, pal] of [[-2.35, 24, 0.8, 0], [-0.7, 21, 0.62, 1], [1.35, 23, 0.7, 2]]) {
        const [bx, by] = k.at(a, R + far * u);
        k.glow(bx, by, k.px(10, 4), PAL[pal][1], 0.35);
        for (let i = 0; i < 16; i++) {
          const sa = (i * TAU) / 16 + pal;
          const r1 = q * (i % 2 ? 17 : 26) * u;
          const ex = bx + Math.cos(sa) * r1;
          const ey = by + Math.sin(sa) * r1 + q * 2 * u;
          ctx.lineWidth = lw; ctx.strokeStyle = `rgba(${PAL[pal][1]},.85)`;
          ctx.beginPath(); ctx.moveTo(bx + Math.cos(sa) * r1 * 0.3, by + Math.sin(sa) * r1 * 0.3); ctx.lineTo(ex, ey); ctx.stroke();
          k.glow(ex, ey, k.px(2.6, 1.1), PAL[pal][0], 1);
        }
      }
      ctx.restore();
      return;
    }
    S.shells ||= [];
    S.next ||= 0;
    if (t >= S.next && S.shells.length < 5) {
      S.next = t + rnd(0.25, 0.55);
      const [tx, ty] = k.at(rnd(TAU), R + rnd(17, 27) * u);
      S.shells.push({ x: tx + rnd(-5, 5) * u, y: ty + rnd(20, 28) * u, tx, ty, q: 0, pal: PAL[Math.floor(rnd(PAL.length))], kind: Math.floor(rnd(3)) });
    }
    S.shells = S.shells.filter((s) => s.q < 1);
    for (const s of S.shells) {
      // the shell climbing, a gold tail behind it
      const e0 = 1 - (1 - s.q) ** 2;
      s.q = Math.min(1, s.q + 0.07);
      const e1 = 1 - (1 - s.q) ** 2;
      const x0 = s.x + (s.tx - s.x) * e0;
      const y0 = s.y + (s.ty - s.y) * e0;
      const x1 = s.x + (s.tx - s.x) * e1;
      const y1 = s.y + (s.ty - s.y) * e1;
      if (k.off(x1, y1)) {
        ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(253,230,138,.8)';
        ctx.beginPath(); ctx.moveTo(x0 - (x1 - x0), y0 - (y1 - y0)); ctx.lineTo(x1, y1); ctx.stroke();
        k.glow(x1, y1, k.px(3, 1.2), '255,255,255', 0.9);
      }
      if (s.q < 1) continue;
      // …and bursting: a round one, a ring with a white heart, or a gold willow
      S.flash = 1;
      const willow = s.kind === 2;
      const n = willow ? 20 : 30;
      const v = Math.max(rnd(1.9, 2.5) * u, 0.8);
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n + rnd(-0.08, 0.08);
        const sp = v * (s.kind === 1 ? (i % 2 ? 1 : 0.55) : rnd(0.45, 1));
        S.parts.push({
          x: s.tx, y: s.ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1,
          d: willow ? rnd(0.011, 0.016) : rnd(0.016, 0.026), g: (willow ? 0.045 : 0.02) * u,
          core: willow ? '255,244,180' : s.pal[0],
          rgb: willow ? '250,204,21' : (s.kind === 1 && i % 2 === 0 ? '255,255,255' : s.pal[1]),
        });
      }
      S.parts.push({ x: s.tx, y: s.ty, life: 1, d: 0.12, pop: true, rgb: s.pal[1] });
    }
    S.parts = S.parts.filter((p) => p.life > 0);
    for (const p of S.parts) {
      if (p.pop) { k.glow(p.x, p.y, k.px(24, 9) * (1.2 - p.life * 0.5), p.rgb, 0.7 * p.life); p.life -= p.d; continue; }
      p.x += p.vx; p.y += p.vy; p.vx *= 0.95; p.vy = p.vy * 0.95 + p.g; p.life -= p.d;
      if (p.life <= 0 || !k.off(p.x, p.y)) continue;
      // going out, the sparks crackle
      const a = (p.life > 0.35 ? p.life : p.life * 2 * (0.35 + 0.65 * Math.random())) * k.edge(p.x, p.y);
      k.spark({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, life: a }, p.rgb, lw, 8);
      k.glow(p.x, p.y, k.px(3.4, 1.4), p.core, Math.min(1, a * 1.3));
    }
    ctx.restore();
  },

  // 單場大給: a meteor shower across a night sky
  meteor(k, t) {
    const { ctx, c, u, R, C, S } = k;
    // they fall to the lower left
    const DX = -0.78;
    const DY = 0.626;
    S.dust ||= [];
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.95, '67,56,202', 0.3 + 0.06 * Math.sin(t * 1.5));
    k.glow(c - 14 * u, c + 10 * u, R * 1.2, '14,165,233', 0.1);
    const stars = k.fixed(30, () => ({ a: rnd(TAU), r: rnd(4, 48), ph: rnd(TAU), z: rnd(0.6, 1.6) }), 'stars');
    for (const s of stars) {
      const [x, y] = k.at(s.a, R + s.r * u);
      ctx.fillStyle = `rgba(224,231,255,${(0.3 + 0.7 * Math.max(0, Math.sin(t * 2.2 + s.ph))).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, k.px(s.z, 0.5), 0, TAU); ctx.fill();
    }
    // one meteor: a hot head, and a tail narrowing to nothing behind it
    const meteor = (x, y, len, w, a) => {
      if (a <= 0) return;
      for (const [wide, far, rgb, al] of [[w, 1, '129,140,248', 0.5], [w * 0.5, 0.7, '199,210,254', 0.8], [w * 0.2, 0.45, '255,255,255', 1]]) {
        const ex = x - DX * len * far;
        const ey = y - DY * len * far;
        const g = ctx.createLinearGradient(x, y, ex, ey);
        g.addColorStop(0, `rgba(${rgb},${(al * a).toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(x - DY * wide, y + DX * wide); ctx.lineTo(x + DY * wide, y - DX * wide); ctx.closePath(); ctx.fill();
      }
      k.glow(x, y, w * 3.4, '129,140,248', 0.55 * a);
      k.glow(x, y, w * 1.5, '255,255,255', a);
    };
    if (k.still) {
      for (const [a, far, len, w] of [[-2.55, 22, 30, 2.4], [-0.5, 34, 24, 1.8], [1.05, 26, 34, 2.8], [2.6, 36, 20, 1.6]]) {
        const [x, y] = k.at(a, R + far * u);
        meteor(x, y, len * u, k.px(w, 0.9), 0.95);
      }
    }
    // they pass BEHIND the face: each runs straight across the canvas
    for (const p of k.parts(8, 0.11, () => {
      const big = Math.random() < 0.2;
      const side = rnd(-0.95, 0.95) * C * 0.62;
      return {
        x: c - DY * side - DX * C * 0.8, y: c + DX * side - DY * C * 0.8, v: rnd(4.5, 7.5) * u * (big ? 0.8 : 1),
        len: rnd(26, 42) * u * (big ? 1.5 : 1), w: big ? k.px(4.2, 1.8) : k.px(rnd(2, 3), 1), big, gone: 0, life: 1,
      };
    })) {
      p.x += DX * p.v; p.y += DY * p.v; p.gone += p.v;
      if (p.gone > C * 1.7) p.life = 0;
      meteor(p.x, p.y, p.len, p.w, Math.min(1, p.gone / (C * 0.2)) * k.edge(p.x, p.y));
      // a big one sheds glitter
      if (p.big && Math.random() < 0.6) S.dust.push({ x: p.x + rnd(-2, 2) * u, y: p.y + rnd(-2, 2) * u, life: 1, ph: rnd(TAU) });
    }
    S.dust = S.dust.filter((d) => d.life > 0);
    for (const d of S.dust) {
      d.life -= 0.03; d.y += 0.15 * u;
      k.star4(d.x, d.y, k.px(4.5, 1.8), d.ph, '#e0e7ff', d.life * (0.5 + 0.5 * Math.sin(t * 20 + d.ph)));
    }
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 1.4, ['#1e1b4b', '#c7d2fe', '#6366f1', '#fde68a', '#312e81', '#a5b4fc', '#1e1b4b']), '#6366f1', 14 * u);
    ctx.save(); ctx.setLineDash([1 * u, 5 * u]); k.ring(R + 7 * u, k.px(1.3, 0.6), 'rgba(199,210,254,.75)'); ctx.restore();
    k.shine(t, 2.5, 4 * u, '224,231,255');
    k.hole();
    for (const s of stars.slice(0, 5)) {
      const [x, y] = k.at(s.a, R + s.r * u);
      k.star4(x, y, k.px(7, 2.6), t + s.ph, '#e0e7ff', Math.max(0, Math.sin(t * 1.8 + s.ph)));
    }
  },

  // 穩定型: two koi circling each other in still water
  zen(k, t) {
    const { ctx, c, u, R } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.85, '20,184,166', 0.2 + 0.04 * Math.sin(t * 1.2));
    // slow ripples spreading over the water
    for (let i = 0; i < 4; i++) {
      const q = (t * 0.16 + i / 4) % 1;
      k.ring(R + (3 + q * 42) * u, k.px(0.5 + 1.6 * (1 - q), 0.5), `rgba(153,246,228,${(0.5 * (1 - q) ** 1.5).toFixed(3)})`);
    }
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 3.8 * u, k.conic(t * 0.5, ['#042f2e', '#99f6e4', '#0d9488', '#f0fdfa', '#115e59', '#5eead4', '#042f2e']), '#2dd4bf', 12 * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(240,253,250,.7)');
    k.shine(t, 1.2, 3.8 * u, '204,251,241');
    k.hole();
    const bw = k.px(5.4, 2.2); // half the body's width
    const orbit = R + Math.max(13.5 * u, bw + 2.6);
    const N = 14;
    const step = (bw * 6.6) / N / orbit; // a fish is some 6.6 half-widths long
    const KOI = [
      { body: '#f8fafc', under: '#ccfbf1', patch: '#ef4444', fin: 'rgba(240,253,250,.72)', glow: '#99f6e4' },
      { body: '#0f3f3c', under: '#5eead4', patch: '#fbbf24', fin: 'rgba(94,234,212,.62)', glow: '#2dd4bf' },
    ];
    KOI.forEach((koi, n) => {
      const head = t * 0.55 + n * Math.PI;
      // its spine: points back along the orbit, swaying more towards the tail
      const pts = [];
      for (let j = 0; j < N; j++) {
        const s = j / (N - 1);
        const [x, y] = k.at(head - j * step, orbit + Math.sin(t * 5 - j * 0.55 + n * 2) * 2.6 * u * s ** 1.3);
        pts.push([x, y, bw * (s < 0.2 ? 0.75 + 1.25 * s : 1 - 0.76 * ((s - 0.2) / 0.8) ** 1.1)]);
      }
      const dir = (a, b) => Math.atan2(pts[a][1] - pts[b][1], pts[a][0] - pts[b][0]);
      const fin = (j, rot, len, hw) => {
        ctx.save(); ctx.translate(pts[j][0], pts[j][1]); ctx.rotate(rot); ctx.fillStyle = koi.fin; ctx.shadowColor = koi.glow; ctx.shadowBlur = 4 * u;
        k.leaf(len, hw, 0.6); ctx.fill(); ctx.restore();
      };
      // rings in the water where it has just been
      for (let m = 0; m < 2; m++) {
        const q = (t * 0.9 + m / 2 + n * 0.3) % 1;
        const [x, y] = k.at(head - (N + 1 + q * 5) * step, orbit);
        ctx.save(); ctx.strokeStyle = `rgba(153,246,228,${(0.5 * (1 - q)).toFixed(3)})`; ctx.lineWidth = k.px(0.8, 0.5);
        ctx.beginPath(); ctx.arc(x, y, bw * (0.5 + q * 1.6), 0, TAU); ctx.stroke(); ctx.restore();
      }
      // fins: the two lobes of the tail, wagging, and one at each shoulder
      const back = dir(N - 1, N - 3);
      const wag = Math.sin(t * 5 - N * 0.55 + n * 2) * 0.3;
      fin(N - 1, back + 0.42 + wag, bw * 2.4, bw * 0.75);
      fin(N - 1, back - 0.42 + wag, bw * 2.4, bw * 0.75);
      const along = dir(4, 2);
      fin(3, along + 1.05, bw * 1.8, bw * 0.55);
      fin(3, along - 1.05, bw * 1.8, bw * 0.55);
      // the body, tail to head: a rim of light under it, then its colour
      ctx.save(); ctx.shadowColor = koi.glow; ctx.shadowBlur = 6 * u; ctx.fillStyle = koi.under;
      for (let j = N - 1; j >= 0; j--) { ctx.beginPath(); ctx.arc(pts[j][0], pts[j][1], pts[j][2] + Math.max(0.7 * u, 0.5), 0, TAU); ctx.fill(); }
      ctx.shadowBlur = 0; ctx.fillStyle = koi.body;
      for (let j = N - 1; j >= 0; j--) { ctx.beginPath(); ctx.arc(pts[j][0], pts[j][1], pts[j][2], 0, TAU); ctx.fill(); }
      // its markings
      ctx.fillStyle = koi.patch;
      for (const [j, off, z] of [[2, 0.2, 0.62], [5, -0.25, 0.6], [6, 0.1, 0.5], [9, 0.15, 0.62]]) {
        ctx.beginPath(); ctx.arc(pts[j][0] + off * pts[j][2], pts[j][1] - off * pts[j][2], pts[j][2] * z, 0, TAU); ctx.fill();
      }
      ctx.restore();
    });
    for (const s of k.fixed(4, () => ({ a: rnd(TAU), r: rnd(20, 34), ph: rnd(TAU) }))) {
      const [x, y] = k.at(s.a, R + s.r * u);
      k.star4(x, y, k.px(6, 2.4), t + s.ph, '#ccfbf1', Math.max(0, Math.sin(t * 1.6 + s.ph)) * 0.8);
    }
  },

  // 人氣目標: spirit fires circling in a cold fog
  ghost(k, t) {
    const { ctx, c, u, R, S } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.9, '8,145,178', 0.2 + 0.07 * Math.sin(t * 1.3));
    // the fog, rolling both ways
    for (let i = 0; i < 8; i++) {
      const [x, y] = k.at((i * TAU) / 8 + t * 0.2 * (i % 2 ? 1 : -1), R + (12 + 6 * Math.sin(t * 0.9 + i * 1.7)) * u);
      k.glow(x, y, k.px(15 + 4 * Math.sin(t * 1.4 + i), 5), i % 2 ? '71,85,105' : '14,116,144', 0.2);
    }
    // a pale echo of the ring, drifting off
    const echo = (t * 0.25) % 1;
    k.ring(R + echo * 32 * u, k.px(1.2, 0.6), `rgba(165,243,252,${(0.4 * (1 - echo) ** 2).toFixed(3)})`);
    ctx.globalCompositeOperation = 'source-over';
    // the ring itself flickers, as if not quite here
    const here = 0.74 + 0.26 * Math.sin(t * 3.1) * Math.sin(t * 1.3);
    ctx.save(); ctx.globalAlpha = here;
    k.ring(R, 3.8 * u, k.conic(-t * 0.9, ['#0f172a', '#e2e8f0', '#475569', '#a5f3fc', '#1e293b', '#67e8f9', '#0f172a']), '#22d3ee', 16 * u);
    ctx.restore();
    k.ring(R - 1.3 * u, k.px(0.9, 0.5), `rgba(236,254,255,${(0.3 + 0.45 * here).toFixed(3)})`, '#a5f3fc', 6 * u);
    k.shine(t, 1.9, 3.8 * u, '236,254,255');
    k.hole();
    ctx.globalCompositeOperation = 'lighter';
    // three spirit fires going round, one against the others; each burns
    // upwards as it goes
    const heads = [];
    for (let i = 0; i < 3; i++) {
      const dir = i === 1 ? -1 : 1;
      const a = t * (0.8 + i * 0.22) * dir + i * 2.1;
      const rr = R + (13 + 5 * Math.sin(t * 1.3 + i * 2)) * u;
      const [x, y] = k.at(a, rr);
      heads.push([x, y]);
      if (k.still) {
        k.comet(a, rr, { n: 16, step: 0.075 * dir, size: 8, rgb: i % 2 ? '165,243,252' : '103,232,249', alpha: 0.8 });
        for (let j = 1; j < 5; j++) k.glow(x + Math.sin(j * 2 + i) * 1.5 * u, y - j * 3.2 * u, k.px(6.5 - j, 2), j > 2 ? '59,130,246' : '103,232,249', 0.5 - j * 0.08);
      } else {
        for (let n = 0; n < 3; n++) {
          S.parts.push({ x: x + rnd(-1.5, 1.5) * u, y: y + rnd(-1.5, 1.5) * u, vx: rnd(-0.12, 0.12) * u, vy: -rnd(0.25, 0.7) * u, life: 1, d: rnd(0.022, 0.04), s: k.px(rnd(6, 9.5), 2.6) });
        }
      }
    }
    if (!k.still) {
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.x += p.vx; p.y += p.vy; p.vx += rnd(-0.05, 0.05) * u; p.life -= p.d;
        if (p.life <= 0 || !k.off(p.x, p.y)) continue;
        const h = p.life;
        k.glow(p.x, p.y, p.s * (0.35 + h * 0.75), h > 0.7 ? '236,254,255' : h > 0.4 ? '103,232,249' : h > 0.18 ? '59,130,246' : '67,56,202', 0.5 * h);
      }
    }
    for (const [x, y] of heads) {
      k.glow(x, y, k.px(10, 3.8), '34,211,238', 0.55);
      k.glow(x, y, k.px(4.8, 1.9), '255,255,255', 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 神秘大獎: a summoning circle, question marks rising out of it
  mystery(k, t) {
    const { ctx, c, u, R } = k;
    k.rays(8, t * 0.35, 48 * u, '168,85,247', 0.24, 0.3);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.9, '126,34,206', 0.26 + 0.08 * Math.sin(t * 2.2));
    ctx.globalCompositeOperation = 'source-over';
    const rho = R + 30 * u;
    const line = k.px(1.1, 0.6);
    // two squares turning against each other: an eight-pointed star whose
    // sides slip behind the face
    const corners = [];
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = line; ctx.shadowColor = '#facc15'; ctx.shadowBlur = 6 * u;
    for (const [rot, col] of [[t * 0.3, 'rgba(253,224,71,.9)'], [-t * 0.3 + TAU / 8, 'rgba(233,213,255,.85)']]) {
      ctx.strokeStyle = col; ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const p = k.at(rot + (i * TAU) / 4, rho);
        corners.push(p);
        if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
      }
      ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
    // the circle round it: two rims, runes lighting up one after another
    k.ring(rho, line, 'rgba(253,224,71,.8)', '#facc15', 6 * u);
    k.ring(rho + 5.5 * u, line, 'rgba(216,180,254,.7)');
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = line; ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 4 * u;
    for (let i = 0; i < 24; i++) {
      const a = -t * 0.5 + (i * TAU) / 24;
      const lit = 0.3 + 0.7 * Math.max(0, Math.sin(t * 3 - i * 0.55));
      ctx.strokeStyle = `rgba(243,232,255,${lit.toFixed(3)})`; ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      if (i % 3 === 0) {
        ctx.moveTo(...k.at(a, rho + 1.2 * u)); ctx.lineTo(...k.at(a, rho + 4.3 * u)); ctx.stroke();
      } else if (i % 3 === 1) {
        ctx.arc(c, c, rho + 2.75 * u, a - 0.05, a + 0.05); ctx.stroke();
      } else {
        const [x, y] = k.at(a, rho + 2.75 * u);
        ctx.arc(x, y, k.px(0.9, 0.5), 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
    k.ring(R, 4 * u, k.conic(t * 2, ['#3b0764', '#e9d5ff', '#9333ea', '#fde68a', '#581c87', '#facc15', '#3b0764']), '#9333ea', 14 * u);
    ctx.save(); ctx.setLineDash([2 * u, 4 * u]); ctx.lineDashOffset = t * 10 * u; k.ring(R + 6.5 * u, k.px(1.2, 0.6), 'rgba(253,224,71,.7)'); ctx.restore();
    k.shine(t, 3.2, 4 * u, '243,232,255');
    k.hole();
    // a gem at each of the eight points, pulsing in turn
    ctx.globalCompositeOperation = 'lighter';
    corners.forEach(([x, y], i) => {
      const pulse = 0.55 + 0.45 * Math.sin(t * 3 + i * 0.8);
      k.glow(x, y, k.px(5.5, 2.2), i < 4 ? '253,224,71' : '216,180,254', 0.85 * pulse);
      k.glow(x, y, k.px(2, 0.9), '255,255,255', 1);
    });
    ctx.globalCompositeOperation = 'source-over';
    // the question, asked again and again
    for (let i = 0; i < 3; i++) {
      const q = (t * 0.35 + i / 3) % 1;
      const [x, y] = k.at([-2.55, -1.57, -0.6][i], R + 9 * u);
      k.glyph('?', x, y - q * 16 * u, k.px(13, 6.5) * (0.75 + 0.5 * q), '#fde68a', Math.sin(t * 2 + i) * 0.2, Math.sin(q * Math.PI));
    }
    for (const s of k.fixed(6, () => ({ a: rnd(TAU), r: rnd(6, 28) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(7, 2.6), t + s.ph, '#fef3c7', Math.max(0, Math.sin(t * 2.8 + s.ph)));
    }
  },

  // 復仇者: crossed swords behind the face, cuts of light across it
  blade(k, t) {
    const { ctx, c, u, R, S } = k;
    k.rays(10, t * 0.5, 40 * u, '225,29,72', 0.2, 0.26);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.85, '159,18,57', 0.26 + 0.07 * Math.sin(t * 2.2));
    ctx.globalCompositeOperation = 'source-over';
    // two swords crossed behind the face: points up, hilts down
    const bw = k.px(3.3, 1.3);
    const tip = R + 38 * u;
    const glint = (t * 0.5) % 1.8;
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(c, c); ctx.rotate(side * 0.62);
      ctx.shadowColor = '#e11d48'; ctx.shadowBlur = 9 * u;
      let g = ctx.createLinearGradient(-bw, 0, bw, 0);
      g.addColorStop(0, '#475569'); g.addColorStop(0.3, '#f8fafc'); g.addColorStop(0.5, '#94a3b8'); g.addColorStop(0.7, '#e2e8f0'); g.addColorStop(1, '#334155');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-bw, 0); ctx.lineTo(-bw, -(tip - bw * 3)); ctx.lineTo(0, -tip); ctx.lineTo(bw, -(tip - bw * 3)); ctx.lineTo(bw, 0); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      // light running up the blade
      if (glint < 1) {
        const gy = -(R + glint * 40 * u);
        ctx.save(); ctx.clip();
        g = ctx.createLinearGradient(0, gy + 9 * u, 0, gy - 9 * u);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(-bw, gy - 9 * u, bw * 2, 18 * u); ctx.restore();
      }
      // the hilt, on the far side: guard, grip, pommel
      const hy = R + 4.5 * u;
      ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 4 * u;
      g = ctx.createLinearGradient(0, hy, 0, hy + bw * 1.1); g.addColorStop(0, '#fef3c7'); g.addColorStop(0.5, '#f59e0b'); g.addColorStop(1, '#92400e');
      ctx.fillStyle = g; ctx.fillRect(-bw * 3.2, hy, bw * 6.4, bw * 1.1);
      ctx.fillStyle = '#7f1d1d'; ctx.fillRect(-bw * 0.62, hy + bw * 1.1, bw * 1.24, bw * 3.4);
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(0, hy + bw * 5.2, bw * 0.9, 0, TAU); ctx.fill();
      ctx.restore();
    }
    k.ring(R, 4 * u, k.conic(t * 2.6, ['#1c1917', '#fecdd3', '#be123c', '#e7e5e4', '#44403c', '#fb7185', '#1c1917']), '#e11d48', 14 * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(255,228,230,.7)');
    k.shine(t, 3.9, 4 * u, '255,228,230');
    // three cuts, one after another: two crossing, then the finisher. Each is
    // drawn in a blink right across the canvas (behind the face), burns
    // white, and cools to a red line
    const T = 2.6;
    const cyc = Math.floor(t / T);
    const lt = k.still ? 0.56 : t - cyc * T;
    const turn = k.still ? 0.2 : cyc * 2.4;
    if (S.cyc !== cyc) { S.cyc = cyc; S.cut = 0; }
    const L = R + 48 * u;
    // each: when it starts (s), its angle, how far off centre it runs (× R)
    const CUTS = [[0, 0.4, 0.22], [0.16, -0.4, -0.2], [0.44, Math.PI / 2 + 0.15, 0.05]];
    const hits = [];
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    CUTS.forEach(([t0, ang, off], i) => {
      const e = lt - t0;
      if (e < 0 || e > 1.25) return;
      const a = ang + turn;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const ox = c - dy * off * R;
      const oy = c + dx * off * R;
      const wipe = Math.min(1, e / 0.07);
      const fade = e < 0.14 ? 1 : Math.max(0, 1 - (e - 0.14) / 1.1) ** 1.6;
      const big = i === 2 ? 1.35 : 1;
      const x0 = ox - dx * L;
      const y0 = oy - dy * L;
      const x1 = x0 + dx * 2 * L * wipe;
      const y1 = y0 + dy * 2 * L * wipe;
      // afterimages peeling off to either side
      for (const sgn of [-1, 1]) {
        const d = sgn * e * 7 * u;
        k.lens(x0 - dy * d, y0 + dx * d, x1 - dy * d, y1 + dx * d, k.px(2.4, 1) * big); ctx.fillStyle = `rgba(244,63,94,${(0.22 * fade).toFixed(3)})`; ctx.fill();
      }
      ctx.shadowColor = '#f43f5e'; ctx.shadowBlur = 14 * u;
      k.lens(x0, y0, x1, y1, k.px(10, 3.4) * big * (0.3 + 0.7 * fade)); ctx.fillStyle = `rgba(225,29,72,${(0.6 * fade).toFixed(3)})`; ctx.fill();
      ctx.shadowBlur = 0;
      k.lens(x0, y0, x1, y1, k.px(5, 1.8) * big * (0.3 + 0.7 * fade)); ctx.fillStyle = `rgba(255,170,185,${(0.9 * fade).toFixed(3)})`; ctx.fill();
      k.lens(x0, y0, x1, y1, k.px(1.9, 0.8) * big); ctx.fillStyle = `rgba(255,255,255,${Math.min(1, fade * 1.6).toFixed(3)})`; ctx.fill();
      if (i === 2 && e < 0.2) k.glow(c, c, R * 1.95, '255,200,210', 0.34 * (1 - e / 0.2));
      // where it crosses the ring: a hot spot, and sparks thrown along the cut
      const half = Math.sqrt(Math.max(0, R * R - (off * R) ** 2));
      for (const sgn of [-1, 1]) hits.push([ox + dx * half * sgn, oy + dy * half * sgn, fade]);
      if (!k.still && S.cut === i) {
        S.cut = i + 1;
        for (const sgn of [-1, 1]) {
          for (let n = 0; n < 7; n++) {
            const sa = Math.atan2(dy * sgn, dx * sgn) + rnd(-0.7, 0.7);
            const v = rnd(1.2, 3.4) * u;
            S.parts.push({ x: ox + dx * half * sgn, y: oy + dy * half * sgn, vx: Math.cos(sa) * v, vy: Math.sin(sa) * v, life: 1, d: rnd(0.03, 0.06) });
          }
        }
      }
    });
    ctx.restore();
    k.hole();
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, f] of hits) {
      k.glow(x, y, k.px(9, 3.4) * (0.4 + 0.6 * f), '255,214,220', f);
      k.star4(x, y, k.px(8, 3) * f, t * 3, '#ffffff', f);
    }
    S.parts = S.parts.filter((p) => p.life > 0);
    for (const p of S.parts) {
      p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy = p.vy * 0.96 + 0.05 * u; p.life -= p.d;
      if (k.off(p.x, p.y)) k.spark(p, p.life > 0.6 ? '255,255,255' : '251,113,133', k.px(1.5, 0.8), 3);
    }
    // embers in the quiet between
    for (const p of k.parts(8, 0.08, () => ({ x: c + rnd(-1, 1) * R * 1.6, y: c + R * 1.7, vy: rnd(0.3, 0.8) * u, ph: rnd(TAU), life: 1 }), 'motes')) {
      p.y -= p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.3 * u; p.life -= 0.008;
      if (k.off(p.x, p.y)) k.glow(p.x, p.y, k.px(2.4, 1), '251,113,133', p.life * 0.9);
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 錢圈常客: a laurel wreath, a medal on its ribbon
  laurel(k, t) {
    const { ctx, c, u, R } = k;
    k.rays(12, t * 0.2, 36 * u, '250,204,21', 0.16);
    k.base(t, { glow: '34,197,94', stops: ['#14532d', '#bbf7d0', '#16a34a', '#fef9c3', '#166534', '#86efac', '#14532d'], shine: '220,252,231', speed: 1.5 });
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(254,249,195,.7)');
    k.hole();
    // the wreath: a branch up each side from the foot, leaves in pairs, a
    // gleam running up them
    const N = 9;
    const stem = R + 9 * u;
    const gleam = (t * 0.55) % 1.7;
    for (const side of [-1, 1]) {
      ctx.save(); ctx.strokeStyle = '#a16207'; ctx.lineWidth = k.px(1.2, 0.6); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(c, c, stem, Math.PI / 2 - side * 0.2, Math.PI / 2 - side * 2.8, side > 0); ctx.stroke(); ctx.restore();
      for (let i = 0; i < N; i++) {
        const q = i / (N - 1);
        const a = Math.PI / 2 - side * (0.3 + q * 2.4);
        const [x, y] = k.at(a, stem);
        const len = k.px(15.5 - 5 * q, 6.2 - 1.8 * q);
        const lit = Math.max(0, 1 - Math.abs(q - gleam) * 3.5);
        const sway = Math.sin(t * 1.8 + i * 0.6) * 0.08;
        // the outer leaf of the pair, then the inner, smaller
        for (const [turn, scale] of [[Math.PI / 2 - 0.62, 1], [Math.PI / 2 + 0.5, 0.72]]) {
          ctx.save(); ctx.translate(x, y); ctx.rotate(a - side * (turn + sway));
          const g = ctx.createLinearGradient(0, 0, len * scale, 0);
          g.addColorStop(0, '#14532d'); g.addColorStop(0.55, i % 2 ? '#22c55e' : '#16a34a'); g.addColorStop(1, '#bbf7d0');
          ctx.fillStyle = g; ctx.shadowColor = '#16a34a'; ctx.shadowBlur = 3 * u;
          k.leaf(len * scale, len * scale * 0.24, 0.45); ctx.fill(); ctx.shadowBlur = 0;
          if (lit > 0) { ctx.fillStyle = `rgba(254,240,138,${(lit * 0.8).toFixed(3)})`; ctx.fill(); }
          ctx.strokeStyle = 'rgba(254,249,195,.55)'; ctx.lineWidth = k.px(0.5, 0.35);
          ctx.beginPath(); ctx.moveTo(len * scale * 0.1, 0); ctx.lineTo(len * scale * 0.85, 0); ctx.stroke();
          ctx.restore();
        }
        // a golden berry between every other pair
        if (i % 2) {
          const [bx, by] = k.at(a + side * 0.14, stem + 1.5 * u);
          ctx.save(); ctx.fillStyle = '#fde047'; ctx.shadowColor = '#facc15'; ctx.shadowBlur = 4 * u;
          ctx.beginPath(); ctx.arc(bx, by, k.px(1.5, 0.7), 0, TAU); ctx.fill(); ctx.restore();
        }
      }
    }
    k.star4(c, c - R - 11 * u, k.px(8, 3.2), t * 0.8, '#fef9c3', 0.65 + 0.35 * Math.sin(t * 3));
    // the medal at the foot: two ribbon tails, a gold disc with a star
    const my = c + R + 9.5 * u;
    const mr = k.px(6.5, 2.9);
    ctx.save();
    for (const side of [-1, 1]) {
      ctx.fillStyle = side < 0 ? '#b91c1c' : '#dc2626';
      ctx.beginPath(); ctx.moveTo(c, my); ctx.lineTo(c + side * mr * 0.5, my); ctx.lineTo(c + side * mr * 1.25, my + mr * 2.3);
      ctx.lineTo(c + side * mr * 0.75, my + mr * 1.95); ctx.lineTo(c + side * mr * 0.3, my + mr * 2.3); ctx.closePath(); ctx.fill();
    }
    ctx.shadowColor = '#facc15'; ctx.shadowBlur = 8 * u;
    let g = ctx.createLinearGradient(c - mr, my - mr, c + mr, my + mr); g.addColorStop(0, '#fffbeb'); g.addColorStop(0.45, '#facc15'); g.addColorStop(1, '#a16207');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, my, mr, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = k.px(0.7, 0.4); ctx.beginPath(); ctx.arc(c, my, mr * 0.76, 0, TAU); ctx.stroke();
    // a five-pointed star struck into it
    ctx.fillStyle = '#fffbeb'; ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const sa = -Math.PI / 2 + (i * TAU) / 10;
      const sr = mr * (i % 2 ? 0.26 : 0.62);
      ctx.lineTo(c + Math.cos(sa) * sr, my + Math.sin(sa) * sr);
    }
    ctx.closePath(); ctx.fill();
    // light sliding across the disc
    const slide = ((t * 0.6) % 1.6) * 2 - 1;
    if (slide < 1.2) {
      ctx.beginPath(); ctx.arc(c, my, mr, 0, TAU); ctx.clip();
      g = ctx.createLinearGradient(c + (slide - 0.5) * mr * 2, my, c + (slide + 0.5) * mr * 2, my + mr);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(c - mr, my - mr, mr * 2, mr * 2);
    }
    ctx.restore();
    // gold dust rising
    ctx.globalCompositeOperation = 'lighter';
    for (const p of k.parts(10, 0.1, () => ({ x: c + rnd(-1, 1) * R * 1.7, y: c + R * 1.6, vy: rnd(0.25, 0.7) * u, ph: rnd(TAU), life: 1 }))) {
      p.y -= p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.3 * u; p.life -= 0.007;
      if (k.off(p.x, p.y)) k.glow(p.x, p.y, k.px(2.2, 0.9), '253,224,71', p.life * (0.6 + 0.4 * Math.sin(t * 9 + p.ph)) * k.edge(p.x, p.y));
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 不死鳥: wings of flame, a tail of three plumes, and the fire surging
  firebird(k, t) {
    const { ctx, c, u, R, S } = k;
    // every few seconds it flares up: born again
    const flare = k.still ? 0.3 : Math.max(0, Math.sin(t * 1.3)) ** 8;
    const beat = Math.sin(t * 2.6);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c - 4 * u, R * (1.75 + 0.15 * flare), '249,115,22', 0.26 + 0.05 * Math.sin(t * 9) + 0.22 * flare);
    k.glow(c, c, R * 1.4, '220,38,38', 0.18);
    // the tail: three long plumes curling down, an eye at the end of each
    for (let j = -1; j <= 1; j++) {
      const [x0, y0] = k.at(Math.PI / 2 + j * 0.3, R);
      const long = (j ? 34 : 44) * u;
      let ex = x0;
      let ey = y0;
      for (let i = 0; i <= 14; i++) {
        const s = i / 14;
        ex = x0 + j * s * 21 * u + Math.sin(s * 3.2 + t * 2 + j * 1.4) * 3.4 * u * s;
        ey = y0 + s * long;
        k.glow(ex, ey, k.px(7.5 - 4.5 * s, 1.8), s < 0.3 ? '254,240,138' : s < 0.65 ? '249,115,22' : '220,38,38', 0.6 - 0.25 * s);
      }
      k.glow(ex, ey, k.px(5.5, 2.2), '253,224,71', 0.9);
      k.glow(ex, ey, k.px(2.2, 1), '255,255,255', 1);
    }
    // the wings, each side: long red feathers behind, shorter gold ones over them
    const LAYERS = [
      [7, 48, 4.6, 0.29, ['rgba(253,186,116,.9)', 'rgba(239,68,68,.7)', 'rgba(153,27,27,0)']],
      [6, 27, 3.3, 0.3, ['rgba(255,251,235,.95)', 'rgba(251,191,36,.8)', 'rgba(249,115,22,0)']],
    ];
    const feather = (n, i, long, step) => {
      const root = -0.98 + i * step * (1 + 0.1 * beat) + (n === 6 ? 0.1 : 0);
      // the second feather down is the longest: a wing raised and spread
      const size = 1 - 0.13 * Math.abs(i - 1) - (i > 1 ? 0.02 * (i - 1) : 0);
      return [root, root * 0.72 - 0.42 - 0.1 * beat, long * size * u * (1 + 0.06 * Math.sin(t * 12 + i * 2) + 0.2 * flare)];
    };
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(c, c); ctx.scale(side, 1);
      for (const [n, long, hw, step, cols] of LAYERS) {
        for (let i = 0; i < n; i++) {
          const [root, aim, len] = feather(n, i, long, step);
          ctx.save(); ctx.rotate(root); ctx.translate(R - 1 * u, 0); ctx.rotate(aim - root);
          const g = ctx.createLinearGradient(0, 0, len, 0);
          g.addColorStop(0, cols[0]); g.addColorStop(0.5, cols[1]); g.addColorStop(1, cols[2]);
          ctx.fillStyle = g; k.leaf(len, k.px(hw, hw * 0.4), 0.35); ctx.fill(); ctx.restore();
        }
      }
      ctx.restore();
    }
    // flames coming off the feathers
    if (!k.still) {
      for (let n = 0; n < 3 + Math.round(flare * 5); n++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const [root, aim, len] = feather(7, Math.floor(rnd(7)), 48, 0.29);
        const s = rnd(0.3, 1) * len;
        S.parts.push({
          x: c + side * (Math.cos(root) * R + Math.cos(aim) * s), y: c + Math.sin(root) * R + Math.sin(aim) * s,
          vx: side * rnd(0, 0.35) * u, vy: -rnd(0.5, 1.4) * u, life: 1, d: rnd(0.035, 0.06), s: k.px(rnd(5, 9), 2.2),
        });
      }
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.x += p.vx; p.y += p.vy; p.vx += rnd(-0.1, 0.1) * u; p.life -= p.d;
        const h = p.life;
        if (h > 0) k.glow(p.x, p.y, p.s * (0.4 + h * 0.7), h > 0.75 ? '255,246,200' : h > 0.45 ? '255,160,36' : h > 0.2 ? '255,64,8' : '140,20,6', 0.34 * h);
      }
    }
    k.ring(R, 4 * u, k.conic(t * 2, ['#7c2d12', '#fef08a', '#f97316', '#fff7ed', '#b91c1c', '#fbbf24', '#7c2d12']), '#fb923c', (16 + 10 * flare) * u);
    k.ring(R - 1.4 * u, k.px(1, 0.5), 'rgba(255,250,210,.9)', '#ffd54f', 6 * u);
    ctx.globalCompositeOperation = 'source-over';
    k.shine(t, 3, 4 * u, '255,237,213');
    k.hole();
    ctx.globalCompositeOperation = 'lighter';
    // the crest: three small flames over the head
    for (let j = -1; j <= 1; j++) {
      const a = -Math.PI / 2 + j * 0.24;
      const len = k.px(j ? 11 : 16, j ? 4 : 5.6) * (1 + 0.1 * Math.sin(t * 10 + j) + 0.25 * flare);
      ctx.save(); ctx.translate(...k.at(a, R + 1 * u)); ctx.rotate(a + j * 0.25);
      const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, 'rgba(255,251,235,.95)'); g.addColorStop(0.5, 'rgba(251,146,60,.85)'); g.addColorStop(1, 'rgba(220,38,38,0)');
      ctx.fillStyle = g; k.leaf(len, len * 0.2, 0.35); ctx.fill(); ctx.restore();
    }
    // embers going up, a rush of them when it flares
    for (const p of k.parts(22, 0.3 + flare, () => ({ x: c + rnd(-1, 1) * R * 1.5, y: c + R * rnd(0.6, 1.4), vx: rnd(-0.2, 0.2) * u, vy: -rnd(0.9, 2.2) * u, life: 1 }), 'embers')) {
      p.x += p.vx + Math.sin(t * 3 + p.y) * 0.2 * u; p.y += p.vy; p.life -= 0.016;
      if (k.off(p.x, p.y)) k.spark(p, p.life > 0.6 ? '255,240,170' : '253,186,116', k.px(1.4, 0.8), 2.5);
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 重買王: charging up cell by cell, then letting it all go, again and again
  reload(k, t) {
    const { ctx, c, u, R, S } = k;
    const N = 12;
    const lt = k.still ? 1.65 : t % 3.2; // 2.2 s to fill, then the discharge
    const charge = Math.min(1, lt / 2.2);
    const e = lt - 2.2; // seconds since it went off (< 0 while charging)
    const boom = e >= 0 ? Math.max(0, 1 - e / 0.7) : 0;
    S.tick++;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * (1.7 + 0.25 * boom), '6,182,212', 0.16 + 0.14 * charge * (e < 0 ? 1 : 0) + 0.42 * boom);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = k.px(1.2, 0.6);
    if (e < 0) {
      // power drawn in: streaks falling onto the ring, faster as it fills
      for (let i = 0; i < 16; i++) {
        const q = (t * (1 + (i % 4) * 0.3) * (0.7 + 0.8 * charge) + i * 0.37) % 1;
        const a = i * 2.399;
        const r = R + (46 - 36 * q * q) * u;
        ctx.strokeStyle = `rgba(165,243,252,${(q * (0.25 + 0.6 * charge)).toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(...k.at(a, r)); ctx.lineTo(...k.at(a, r + (3 + 9 * q) * u)); ctx.stroke();
      }
    } else if (e < 0.5) {
      // let go: a shock wave, and everything flying out
      const q = e / 0.5;
      for (let i = 0; i < 24; i++) {
        const a = (i * TAU) / 24 + 0.1;
        const r = R + (8 + 40 * q) * u;
        ctx.strokeStyle = `rgba(236,254,255,${(1 - q).toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(...k.at(a, r)); ctx.lineTo(...k.at(a, r + (i % 2 ? 12 : 7) * (1 - q) * u)); ctx.stroke();
      }
      k.ring(R + (8 + 44 * q) * u, k.px(0.5 + 3.5 * (1 - q), 0.6), `rgba(236,254,255,${(1 - q).toFixed(3)})`, '#22d3ee', 10 * u);
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 2.4, ['#083344', '#a5f3fc', '#0891b2', '#ecfeff', '#155e75', '#67e8f9', '#083344']), '#22d3ee', (12 + 12 * boom) * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(236,254,255,.75)');
    // an instrument ring further out, two lights chasing round it
    ctx.save(); ctx.setLineDash([8 * u, 3 * u, 1.5 * u, 3 * u]); ctx.lineDashOffset = t * 9 * u; k.ring(R + 15 * u, k.px(0.9, 0.5), 'rgba(103,232,249,.5)'); ctx.restore();
    k.shine(t, 3.7, 4 * u, '207,250,254');
    k.hole();
    // twelve cells filling clockwise from the top
    const filled = e < 0 ? charge * N : 0;
    const blaze = e >= 0 ? Math.max(0, 1 - e / 0.45) : 0;
    ctx.save(); ctx.lineCap = 'butt'; ctx.lineWidth = k.px(4, 1.5);
    for (let i = 0; i < N; i++) {
      const a0 = -Math.PI / 2 + (i * TAU) / N + 0.05;
      const span = TAU / N - 0.1;
      const lvl = Math.max(0, Math.min(1, filled - i));
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(103,232,249,.2)';
      ctx.beginPath(); ctx.arc(c, c, R + 8 * u, a0, a0 + span); ctx.stroke();
      if (lvl > 0 || blaze > 0) {
        ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 8 * u;
        ctx.strokeStyle = blaze > 0 ? `rgba(236,254,255,${blaze.toFixed(3)})` : (i >= 9 ? '#ecfeff' : '#67e8f9');
        ctx.beginPath(); ctx.arc(c, c, R + 8 * u, a0, a0 + span * (blaze > 0 ? 1 : lvl)); ctx.stroke();
      }
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    if (e < 0) {
      // the leading edge: a spark, and current arcing off the cells
      const fa = -Math.PI / 2 + (filled / N) * TAU;
      const [fx, fy] = k.at(fa, R + 8 * u);
      if (k.still ? !S.bolts.length : S.tick % 3 === 0) {
        S.bolts = [];
        for (let b = 0; b < 1 + Math.round(charge * 2); b++) {
          const pts = [];
          const reach = rnd(9, 20) * u;
          const ba = fa - b * rnd(0.5, 1.6);
          for (let i = 0; i <= 5; i++) pts.push([R + 8 * u + (reach * i) / 5, (i ? rnd(-0.07, 0.07) : 0) + ba - fa]); // [how far out, angle from the leading edge]
          S.bolts.push(pts);
        }
      }
      ctx.save(); ctx.lineJoin = 'round';
      for (const pts of S.bolts) {
        for (const [w, col, blur] of [[k.px(2.2, 1), 'rgba(103,232,249,.85)', 10 * u], [k.px(0.9, 0.5), '#ffffff', 3 * u]]) {
          ctx.lineWidth = w; ctx.strokeStyle = col; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = blur;
          ctx.beginPath(); pts.forEach(([r, da], i) => { const p = k.at(fa + da, r); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();
        }
      }
      ctx.restore();
      k.glow(fx, fy, k.px(8, 3), '165,243,252', 0.8);
      k.star4(fx, fy, k.px(8, 3), t * 4, '#ffffff', 0.95);
    }
    const lap = t * (1.4 + 2.2 * charge * (e < 0 ? 1 : 0));
    for (let i = 0; i < 2; i++) k.comet(lap + i * Math.PI, R + 15 * u, { n: 12, step: 0.07, size: 4.5, rgb: '103,232,249', alpha: 0.8 });
    ctx.globalCompositeOperation = 'source-over';
  },

  // 亞軍: silver wings, feather by feather
  silverwing(k, t) {
    const { ctx, c, u, R } = k;
    k.rays(14, -t * 0.25, 38 * u, '226,232,240', 0.2);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.75, '148,163,184', 0.22 + 0.05 * Math.sin(t * 2));
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R + 6.5 * u, k.px(1.2, 0.6), 'rgba(241,245,249,.8)', '#e2e8f0', 6 * u);
    k.ring(R, 4 * u, k.conic(t * 1.5, ['#334155', '#ffffff', '#94a3b8', '#f8fafc', '#475569', '#e2e8f0', '#334155']), '#e2e8f0', 13 * u);
    k.shine(t, 2.4, 4 * u, '241,245,249');
    k.hole();
    // a wing each side: long flight feathers, a row of shorter ones over
    // them, small ones at the shoulder. A sheen runs out along them.
    const flap = Math.sin(t * 2.2);
    const sheen = (t * 0.7) % 2;
    const ROWS = [
      [6, -1.22, 0.25, 52, 4.4, 5, ['#f8fafc', '#cbd5e1', 'rgba(148,163,184,.55)']],
      [5, -0.55, 0.27, 33, 3, 4.4, ['#ffffff', '#e2e8f0', 'rgba(203,213,225,.7)']],
      [5, -1.0, 0.36, 16, 0.8, 4, ['#ffffff', '#f8fafc', '#e2e8f0']],
    ];
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(c, c); ctx.scale(side, 1);
      ctx.translate(Math.cos(-0.2) * R, Math.sin(-0.2) * R); ctx.rotate(flap * 0.1);
      ROWS.forEach(([n, first, step, long, less, hw, cols], row) => {
        for (let i = n - 1; i >= 0; i--) {
          const len = k.px(long - i * less, (long - i * less) * 0.36);
          ctx.save(); ctx.rotate(first + i * step * (1 - 0.12 * flap));
          const g = ctx.createLinearGradient(0, 0, len, 0);
          g.addColorStop(0, cols[0]); g.addColorStop(0.6, cols[1]); g.addColorStop(1, cols[2]);
          ctx.fillStyle = g; ctx.shadowColor = '#cbd5e1'; ctx.shadowBlur = 4 * u;
          k.leaf(len, k.px(hw, hw * 0.4), 0.55); ctx.fill(); ctx.shadowBlur = 0;
          const lit = Math.max(0, 1 - Math.abs(sheen - (i / n) * 0.7 - row * 0.15) * 3);
          if (lit > 0) { ctx.fillStyle = `rgba(255,255,255,${(lit * 0.7).toFixed(3)})`; ctx.fill(); }
          // the shaft
          ctx.strokeStyle = 'rgba(100,116,139,.55)'; ctx.lineWidth = k.px(0.5, 0.35);
          ctx.beginPath(); ctx.moveTo(len * 0.08, 0); ctx.lineTo(len * 0.9, 0); ctx.stroke();
          ctx.restore();
        }
      });
      ctx.restore();
    }
    // second place: a silver medal at the foot
    const my = c + R + 10 * u;
    const mr = k.px(6.5, 3.1);
    ctx.save(); ctx.shadowColor = '#e2e8f0'; ctx.shadowBlur = 7 * u;
    let g = ctx.createLinearGradient(c - mr, my - mr, c + mr, my + mr); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#cbd5e1'); g.addColorStop(1, '#475569');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, my, mr, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    g = ctx.createRadialGradient(c - mr * 0.3, my - mr * 0.3, 0, c, my, mr * 0.8); g.addColorStop(0, '#475569'); g.addColorStop(1, '#0f172a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, my, mr * 0.78, 0, TAU); ctx.fill(); ctx.restore();
    k.glyph('2', c, my, mr * 1.35, '#f8fafc', 0, 1);
    // feathers shed now and then, drifting down
    for (const p of k.parts(5, 0.03, () => ({ x: c + (Math.random() < 0.5 ? -1 : 1) * rnd(0.9, 1.9) * R, y: c - R * rnd(0.2, 1.2), vy: rnd(0.25, 0.5) * u, ph: rnd(TAU), life: 1 }))) {
      p.y += p.vy; p.x += Math.sin(t * 1.4 + p.ph) * 0.7 * u; p.life -= 0.005;
      if (!k.off(p.x, p.y)) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(t * 1.4 + p.ph) * 0.9 + 1.2); ctx.globalAlpha = Math.min(1, p.life * 4, (1 - p.life) * 8);
      ctx.fillStyle = '#f1f5f9'; ctx.shadowColor = '#e2e8f0'; ctx.shadowBlur = 4 * u; k.leaf(k.px(9, 3.6), k.px(2.2, 0.9), 0.5); ctx.fill(); ctx.restore();
    }
    for (const s of k.fixed(6, () => ({ a: rnd(TAU), r: rnd(8, 34) * u, ph: rnd(TAU) }), 'glints')) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(7, 2.6), t + s.ph, '#ffffff', Math.max(0, Math.sin(t * 2.4 + s.ph)));
    }
  },

  // 泡沫: soap bubbles, froth at the foot
  foam(k, t) {
    const { ctx, c, u, R } = k;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.8, '56,189,248', 0.18 + 0.05 * Math.sin(t * 1.6));
    k.glow(c + 10 * u, c - 12 * u, R * 1.3, '232,121,249', 0.12);
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 1.3, ['#0c4a6e', '#bae6fd', '#38bdf8', '#fbcfe8', '#0369a1', '#a5f3fc', '#0c4a6e']), '#38bdf8', 14 * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(240,249,255,.75)');
    k.shine(t, 2.4, 4 * u, '224,242,254');
    k.hole();
    const conic = typeof ctx.createConicGradient === 'function';
    // one bubble: a clear film tinted towards the rim, colours sliding round
    // the rim, a window of light on it. `squash` wobbles it.
    const bubble = (x, y, r, a, turn, squash = 1) => {
      if (a <= 0 || r <= 0) return;
      ctx.save(); ctx.translate(x, y); ctx.scale(squash, 1 / squash); ctx.globalAlpha = Math.min(1, a);
      const g = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, r);
      g.addColorStop(0, 'rgba(186,230,253,.03)'); g.addColorStop(0.8, 'rgba(186,230,253,.13)'); g.addColorStop(1, 'rgba(240,171,252,.4)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
      let rim = '#bae6fd';
      if (conic) {
        rim = ctx.createConicGradient(turn, 0, 0);
        ['#a5f3fc', '#f0abfc', '#fde68a', '#a7f3d0', '#a5f3fc'].forEach((col, i) => rim.addColorStop(i / 4, col));
      }
      ctx.lineWidth = Math.max(r * 0.14, 0.6); ctx.strokeStyle = rim; ctx.shadowColor = '#7dd3fc'; ctx.shadowBlur = 4 * u; ctx.stroke(); ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(r * 0.16, 0.6); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.62, Math.PI * 1.08, Math.PI * 1.42); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(r * 0.42, r * 0.42, Math.max(r * 0.1, 0.4), 0, TAU); ctx.fill();
      ctx.restore();
    };
    // froth round the lower half
    for (const b of k.fixed(28, () => {
      const big = Math.random() < 0.3;
      return { a: rnd(0.2, 2.94), r: big ? rnd(7, 13) : rnd(3, 11), z: big ? rnd(4.5, 7) : rnd(1.6, 3.4), ph: rnd(TAU) };
    }, 'froth')) {
      const [x, y] = k.at(b.a, R + b.r * u);
      bubble(x, y + Math.sin(t * 2 + b.ph) * 0.6 * u, k.px(b.z, b.z * 0.42), 0.9, t + b.ph);
    }
    // big ones hanging in the air, wobbling
    for (const b of k.fixed(5, (i) => ({ a: -2.9 + i * 0.68 + rnd(-0.1, 0.1), r: rnd(17, 26), z: rnd(7.5, 12), ph: rnd(TAU) }), 'big')) {
      const a = b.a + Math.sin(t * 0.6 + b.ph) * 0.14;
      const [x, y] = k.at(a, R + b.r * u + Math.sin(t * 1.1 + b.ph) * 2.5 * u);
      bubble(x, y, k.px(b.z, 2.6), 0.95, t * 0.8 + b.ph, 1 + 0.07 * Math.sin(t * 3 + b.ph));
    }
    // small ones rising from the froth; each pops at the end
    for (const p of k.parts(12, 0.14, () => ({ x: c + rnd(-1, 1) * R * 1.6, y: c + R * 1.5, vy: rnd(0.45, 1) * u, z: rnd(2.6, 5), ph: rnd(TAU), life: 1, d: rnd(0.006, 0.011) }))) {
      p.life -= p.d;
      if (!k.off(p.x, p.y)) { p.y -= p.vy; continue; }
      const r = k.px(p.z, 1.3);
      if (p.life > 0.1) {
        p.y -= p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.4 * u;
        bubble(p.x, p.y, r, Math.min(1, (1 - p.life) * 6), t + p.ph, 1 + 0.06 * Math.sin(t * 4 + p.ph));
      } else {
        // pop: a ring of droplets flying off
        const q = 1 - p.life / 0.1;
        ctx.save(); ctx.strokeStyle = `rgba(224,242,254,${(1 - q).toFixed(3)})`; ctx.lineWidth = k.px(1, 0.5); ctx.lineCap = 'round';
        for (let i = 0; i < 7; i++) {
          const a = (i * TAU) / 7 + p.ph;
          ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * r * (1 + q * 0.8), p.y + Math.sin(a) * r * (1 + q * 0.8));
          ctx.lineTo(p.x + Math.cos(a) * r * (1.3 + q * 1.4), p.y + Math.sin(a) * r * (1.3 + q * 1.4)); ctx.stroke();
        }
        ctx.restore();
      }
    }
  },

  // 開路先鋒: a whirlwind, leaves torn along in it
  gale(k, t) {
    const { ctx, c, u, R } = k;
    // it blows in gusts
    const gust = k.still ? 0.4 : Math.max(0, Math.sin(t * 0.9)) ** 4;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.8, '132,204,22', 0.18 + 0.05 * Math.sin(t * 2.4) + 0.1 * gust);
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 3.4, ['#1a2e05', '#ecfccb', '#65a30d', '#f7fee7', '#3f6212', '#bef264', '#1a2e05']), '#a3e635', 14 * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(247,254,231,.75)');
    k.shine(t, 4.9, 4 * u, '236,252,203');
    k.hole();
    // a ribbon of wind: a swoosh curving round, its head on the inside and
    // sharp, swelling behind it and trailing off outwards to a point
    const ribbon = (head, span, r0, drift, w) => {
      const M = 18;
      ctx.beginPath();
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i <= M; i++) {
          const s = pass ? 1 - i / M : i / M;
          const [x, y] = k.at(head - s * span, r0 + s * drift + (pass ? -1 : 1) * w * Math.sin(Math.PI * s ** 0.55));
          if (pass || i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
      }
      ctx.closePath(); ctx.fill();
    };
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.shadowColor = '#a3e635'; ctx.shadowBlur = 6 * u;
    // each: speed, where it starts, how far out, how long, drift outwards, width
    for (const [speed, at, far, span, drift, w] of [[3.2, 0, 7, 2.2, 6, 2.6], [2.6, 2.1, 13, 1.8, 8, 2.2], [3.8, 4, 19, 2.6, 7, 1.9], [2.9, 1, 26, 1.5, 9, 1.6], [3.5, 3.1, 10, 1.3, 12, 1.4], [2.3, 5.2, 31, 2, 6, 1.3]]) {
      const head = t * speed + at;
      const wide = k.px(w, w * 0.42) * (1 + 0.6 * gust);
      ctx.fillStyle = 'rgba(190,242,100,.3)'; ribbon(head, span, R + far * u, drift * u, wide * 1.7);
      ctx.fillStyle = 'rgba(247,254,231,.85)'; ribbon(head, span * 0.85, R + far * u, drift * u * 0.85, wide * 0.6);
    }
    ctx.restore();
    // leaves flung outwards as they go round, tumbling
    for (let i = 0; i < 6; i++) {
      const q = (t * 0.45 + i / 6) % 1;
      const a = t * 2.4 + i * 1.9 + q * 2;
      const len = k.px(8.5, 3.4);
      ctx.save(); ctx.translate(...k.at(a, R + (8 + 36 * q) * u)); ctx.rotate(a * 2 + t * 5); ctx.scale(1, Math.cos(t * 6 + i * 2) || 0.01);
      ctx.globalAlpha = Math.sin(q * Math.PI) ** 0.6;
      const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, '#3f6212'); g.addColorStop(0.6, '#84cc16'); g.addColorStop(1, '#ecfccb');
      ctx.fillStyle = g; ctx.shadowColor = '#84cc16'; ctx.shadowBlur = 4 * u; k.leaf(len, len * 0.22, 0.4); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(247,254,231,.6)'; ctx.lineWidth = k.px(0.5, 0.35); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.85, 0); ctx.stroke();
      ctx.restore();
    }
    // grit streaking past
    for (const p of k.parts(14, 0.4, () => ({ a: rnd(TAU), r: R + rnd(5, 40) * u, va: rnd(0.07, 0.13), life: 1 }), 'grit')) {
      p.a += p.va * (1 + gust); p.r += 0.25 * u; p.life -= 0.035;
      ctx.save(); ctx.strokeStyle = `rgba(236,252,203,${(0.7 * Math.sin(p.life * Math.PI)).toFixed(3)})`; ctx.lineWidth = k.px(0.9, 0.5); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(c, c, p.r, p.a - 0.16, p.a); ctx.stroke(); ctx.restore();
    }
  },

  // 大牌對決: fire on one side, ice on the other, lightning where they meet
  clash(k, t) {
    const { ctx, c, u, R, S } = k;
    S.tick++;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c - R * 0.8, c, R * 1.5, '239,68,68', 0.24 + 0.06 * Math.sin(t * 11));
    k.glow(c + R * 0.8, c, R * 1.5, '56,189,248', 0.24 + 0.06 * Math.sin(t * 2.2));
    // the left half burns
    if (k.still) {
      for (let i = 0; i < 7; i++) {
        const a = Math.PI + (i - 3) * 0.36;
        const [x, y] = k.at(a, R + 3 * u);
        k.glow(x, y - (i % 2 ? 4 : 9) * u, Math.max((i % 2 ? 10 : 13) * u, 3.4), i % 2 ? '255,150,30' : '255,64,8', 0.36);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const a = rnd(Math.PI * 0.56, Math.PI * 1.44);
        S.parts.push({ x: c + Math.cos(a) * R, y: c + Math.sin(a) * R, vx: Math.cos(a) * 0.5 * u + rnd(-0.3, 0.3) * u, vy: -rnd(0.7, 1.8) * u, life: 1, d: rnd(0.025, 0.05), s: Math.max(rnd(7, 14) * u, 2.4) });
      }
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.x += p.vx; p.y += p.vy; p.vx += rnd(-0.12, 0.12) * u; p.life -= p.d;
        const h = p.life;
        // the fire stops at the middle
        const mid = Math.max(0, Math.min(1, (c - p.x) / (5 * u) + 0.4));
        if (h > 0) k.glow(p.x, p.y, p.s * (0.4 + h * 0.7), h > 0.8 ? '255,246,200' : h > 0.5 ? '255,160,36' : h > 0.22 ? '255,64,8' : '140,20,6', 0.36 * h * mid);
      }
    }
    // the right half freezes: crystals growing out of the ring
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + 0.22 + (i * (Math.PI - 0.44)) / 8;
      const len = (i % 2 ? 12 : 23) * u + Math.sin(t * 2 + i) * 3 * u;
      const hw = k.px(i % 2 ? 2.6 : 3.8, 1);
      const [bx, by] = k.at(a, R + 1 * u);
      const [tx, ty] = k.at(a, R + len);
      const g = ctx.createLinearGradient(bx, by, tx, ty); g.addColorStop(0, 'rgba(240,249,255,.95)'); g.addColorStop(0.6, 'rgba(125,211,252,.75)'); g.addColorStop(1, 'rgba(56,189,248,.05)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx - Math.sin(a) * hw, by + Math.cos(a) * hw); ctx.lineTo(tx, ty); ctx.lineTo(bx + Math.sin(a) * hw, by - Math.cos(a) * hw); ctx.closePath(); ctx.fill();
      if (!(i % 2)) k.star4(tx, ty, k.px(5, 2), t + i, '#ffffff', Math.max(0, Math.sin(t * 3 + i * 1.7)));
    }
    ctx.globalCompositeOperation = 'source-over';
    // the ring: red-hot on the left, frozen on the right
    ctx.save(); ctx.lineWidth = 4.2 * u; ctx.shadowBlur = 14 * u;
    ctx.strokeStyle = k.conic(t * 1.5, ['#7f1d1d', '#fecaca', '#ef4444', '#fff7ed', '#7f1d1d']); ctx.shadowColor = '#ef4444';
    ctx.beginPath(); ctx.arc(c, c, R, Math.PI / 2, Math.PI * 1.5); ctx.stroke();
    ctx.strokeStyle = k.conic(-t * 1.5, ['#0c4a6e', '#e0f2fe', '#38bdf8', '#ffffff', '#0c4a6e']); ctx.shadowColor = '#38bdf8';
    ctx.beginPath(); ctx.arc(c, c, R, -Math.PI / 2, Math.PI / 2); ctx.stroke(); ctx.restore();
    k.shine(t, 2.8, 4.2 * u, '255,255,255');
    k.hole();
    ctx.globalCompositeOperation = 'lighter';
    // where the two meet, top and bottom: lightning cracking outwards, steam
    if (k.still ? !S.bolts.length : S.tick % 3 === 0) {
      S.bolts = [-1, 1].map((dir) => {
        const pts = [];
        const reach = rnd(18, 30) * u;
        for (let i = 0; i <= 6; i++) pts.push([c + (i ? rnd(-3.5, 3.5) * u : 0), c + dir * (R + (reach * i) / 6)]);
        return pts;
      });
    }
    ctx.save(); ctx.lineJoin = 'round';
    for (const pts of S.bolts) {
      for (const [w, col, blur] of [[k.px(2.6, 1.1), 'rgba(196,181,253,.9)', 12 * u], [k.px(1, 0.5), '#ffffff', 4 * u]]) {
        ctx.lineWidth = w; ctx.strokeStyle = col; ctx.shadowColor = '#a78bfa'; ctx.shadowBlur = blur;
        ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
      }
    }
    ctx.restore();
    for (const dir of [-1, 1]) {
      const y = c + dir * R;
      const pulse = 0.6 + 0.4 * Math.sin(t * 6 + dir);
      k.glow(c, y, k.px(11, 4) * pulse, '255,255,255', 0.6);
      k.star4(c, y, k.px(15, 5.5) * pulse, t * 2, '#ffffff', 0.95);
      for (let n = 0; n < 3; n++) {
        const q = (t * 0.7 + n / 3) % 1;
        k.glow(c + Math.sin(n * 2 + t) * 3 * u, y - q * 15 * u, k.px(4 + 7 * q, 1.6), '226,232,240', 0.22 * (1 - q));
      }
    }
    // embers on the left going up, snow on the right coming down
    for (const p of k.parts(8, 0.14, () => ({ x: c - rnd(0.5, 1.7) * R, y: c + R * 1.5, vx: 0, vy: -rnd(0.8, 1.9) * u, ph: rnd(TAU), life: 1 }), 'embers')) {
      p.vx = Math.sin(t * 3 + p.ph) * 0.3 * u; p.x += p.vx; p.y += p.vy; p.life -= 0.014;
      if (k.off(p.x, p.y)) k.spark(p, '253,186,116', k.px(1.4, 0.8), 2.5);
    }
    for (const p of k.parts(10, 0.14, () => ({ x: c + rnd(0.3, 1.8) * R, y: c - R * 1.9, vy: rnd(0.35, 0.8) * u, ph: rnd(TAU), z: rnd(1, 2.2), life: 1 }), 'snow')) {
      p.y += p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.35 * u; p.life -= 0.006;
      if (k.off(p.x, p.y)) k.glow(p.x, p.y, k.px(p.z * 1.6, 1), '240,249,255', Math.min(1, p.life * 4) * k.edge(p.x, p.y));
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 悲劇英雄: briars braided round the ring, roses on them
  thorn(k, t) {
    const { ctx, c, u, R } = k;
    // a heartbeat: two quick beats, then rest
    const hb = (t * 0.85) % 1;
    const beat = hb < 0.16 ? Math.sin((hb / 0.16) * Math.PI) : hb > 0.24 && hb < 0.42 ? 0.7 * Math.sin(((hb - 0.24) / 0.18) * Math.PI) : 0;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * (1.75 + 0.18 * beat), '190,18,60', 0.22 + 0.18 * beat);
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 1.1, ['#1c1917', '#fda4af', '#881337', '#d6d3d1', '#292524', '#be123c', '#1c1917']), '#be123c', (14 + 8 * beat) * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(254,205,211,.65)');
    k.shine(t, 2.1, 4 * u, '254,205,211');
    k.hole();
    // two briars weaving over and under each other, creeping slowly round
    const creep = t * 0.12;
    const vine = (phase, a) => R + (8 + 3.4 * Math.sin(a * 5 + phase)) * u;
    const strand = (phase) => {
      ctx.beginPath();
      for (let a = 0; a <= TAU + 0.06; a += 0.05) {
        const [x, y] = k.at(a + creep, vine(phase, a));
        if (a) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    };
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const [phase, dark, lite] of [[0, '#292018', '#a8937f'], [Math.PI, '#14261a', '#5fa877']]) {
      ctx.strokeStyle = dark; ctx.lineWidth = k.px(3.8, 1.6); ctx.shadowColor = '#000000'; ctx.shadowBlur = 3 * u; strand(phase);
      ctx.strokeStyle = lite; ctx.lineWidth = k.px(1.2, 0.6); ctx.shadowBlur = 0; strand(phase);
    }
    ctx.restore();
    // thorns, leaning one way and the other, pale at the point
    for (let i = 0; i < 22; i++) {
      const a = (i * TAU) / 22 + 0.07;
      const [bx, by] = k.at(a + creep, vine(i % 2 ? Math.PI : 0, a));
      const out = a + creep + (i % 2 ? 0.5 : -0.5);
      const len = k.px(i % 3 ? 9 : 14, i % 3 ? 3.4 : 5.2);
      const hw = k.px(2.4, 1);
      const tx = bx + Math.cos(out) * len;
      const ty = by + Math.sin(out) * len;
      const g = ctx.createLinearGradient(bx, by, tx, ty); g.addColorStop(0, '#44403c'); g.addColorStop(0.6, '#a8a29e'); g.addColorStop(1, '#fecdd3');
      ctx.save(); ctx.fillStyle = g; ctx.shadowColor = '#e11d48'; ctx.shadowBlur = 5 * u;
      ctx.beginPath(); ctx.moveTo(bx - Math.sin(out) * hw, by + Math.cos(out) * hw); ctx.lineTo(tx, ty); ctx.lineTo(bx + Math.sin(out) * hw, by - Math.cos(out) * hw); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    // a rose seen from above: three rounds of petals, darker at their edges,
    // and a small spiral at the heart
    const rose = (x, y, s, rot) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.shadowColor = '#9f1239'; ctx.shadowBlur = 7 * u;
      for (const [n, far, pr, col] of [[5, 0.6, 0.52, '#9f1239'], [5, 0.36, 0.42, '#e11d48'], [3, 0.15, 0.3, '#fb7185']]) {
        for (let i = 0; i < n; i++) {
          const a = (i * TAU) / n + far * 4;
          const px = Math.cos(a) * s * far;
          const py = Math.sin(a) * s * far;
          const g = ctx.createRadialGradient(px, py, 0, px, py, s * pr);
          g.addColorStop(0, col); g.addColorStop(0.72, col); g.addColorStop(1, '#4c0519');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, s * pr, 0, TAU); ctx.fill();
        }
        ctx.shadowBlur = 0;
      }
      ctx.strokeStyle = '#4c0519'; ctx.lineWidth = Math.max(s * 0.07, 0.5); ctx.lineCap = 'round'; ctx.beginPath();
      for (let a = 0; a < 7; a += 0.3) ctx.lineTo(Math.cos(a) * s * 0.035 * a, Math.sin(a) * s * 0.035 * a);
      ctx.stroke(); ctx.restore();
    };
    const ROSES = [[-0.75, 11, 4.8], [2.45, 8.5, 3.9], [1.15, 6.5, 3.2]];
    for (const [a, size, min] of ROSES) {
      const s = k.px(size, min) * (1 + 0.07 * beat);
      const [x, y] = k.at(a, R + 9.5 * u);
      // two leaves under it
      for (const turn of [-1.9, 1.9]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(a + turn);
        const g = ctx.createLinearGradient(0, 0, s * 1.5, 0); g.addColorStop(0, '#14532d'); g.addColorStop(1, '#4ade80');
        ctx.fillStyle = g; k.leaf(s * 1.5, s * 0.36, 0.45); ctx.fill(); ctx.restore();
      }
      rose(x, y, s, a + Math.sin(t * 0.8 + a) * 0.15);
    }
    // petals letting go of the biggest one
    const [rx, ry] = k.at(ROSES[0][0], R + 9.5 * u);
    for (const p of k.parts(7, 0.05, () => ({ x: rx + rnd(-3, 3) * u, y: ry, vy: rnd(0.35, 0.8) * u, ph: rnd(TAU), life: 1 }))) {
      p.y += p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.5 * u; p.life -= 0.006;
      if (p.y > c + R * 2.1) p.life = 0;
      if (!k.off(p.x, p.y)) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 2 + p.ph); ctx.scale(1, Math.cos(t * 3 + p.ph) || 0.01); ctx.globalAlpha = Math.min(1, p.life * 4) * k.edge(p.x, p.y);
      ctx.fillStyle = '#e11d48'; ctx.shadowColor = '#9f1239'; ctx.shadowBlur = 3 * u; k.leaf(k.px(5, 2), k.px(1.7, 0.7), 0.6); ctx.fill(); ctx.restore();
    }
  },

  // 四條: the four suits in formation
  quad(k, t) {
    const { ctx, c, u, R } = k;
    // every three seconds the four draw in, lock, and flash
    const cyc = k.still ? 0.5 : (t / 3) % 1;
    const pull = cyc > 0.8 ? Math.sin(((cyc - 0.8) / 0.2) * Math.PI * 0.5) : cyc < 0.1 ? 1 - cyc / 0.1 : 0;
    const flash = cyc < 0.2 ? 1 - cyc / 0.2 : 0;
    const rot = t * 0.5;
    const orbit = R + (17 - 4 * pull) * u;
    k.rays(4, rot, 48 * u, '250,204,21', 0.28 + 0.2 * flash, 0.22);
    k.rays(4, rot + TAU / 8, 32 * u, '248,250,252', 0.2, 0.18);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.8, '234,179,8', 0.2 + 0.06 * Math.sin(t * 2.4) + 0.25 * flash);
    if (flash > 0) k.ring(R + (8 + 38 * (1 - flash)) * u, k.px(0.5 + 3 * flash, 0.6), `rgba(254,249,195,${flash.toFixed(3)})`, '#facc15', 10 * u);
    ctx.globalCompositeOperation = 'source-over';
    // the formation: a square of light joining the four, its sides slipping
    // behind the face, and a fainter one turned against it
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = k.px(1.1, 0.6); ctx.shadowColor = '#facc15'; ctx.shadowBlur = 6 * u;
    for (const [turn, far, col] of [[rot, orbit, `rgba(253,224,71,${(0.55 + 0.45 * flash).toFixed(3)})`], [-rot * 1.5 + TAU / 8, R + 25 * u, 'rgba(244,244,245,.35)']]) {
      ctx.strokeStyle = col; ctx.beginPath();
      for (let i = 0; i < 4; i++) { const [x, y] = k.at(turn + (i * TAU) / 4, far); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
    k.ring(R, 4 * u, k.conic(t * 2, ['#18181b', '#fef9c3', '#eab308', '#f4f4f5', '#3f3f46', '#fde047', '#18181b']), '#eab308', 14 * u);
    ctx.save(); ctx.setLineDash([6 * u, 4 * u]); ctx.lineDashOffset = -t * 12 * u; k.ring(R + 7 * u, k.px(1.5, 0.6), '#fde047', '#eab308', 5 * u); ctx.restore();
    k.shine(t, 3.2, 4 * u, '254,249,195');
    k.hole();
    // the four suits, each on a gold-rimmed medallion, light trailing behind
    for (let i = 0; i < 4; i++) {
      const a = rot + (i * TAU) / 4;
      const [x, y] = k.at(a, orbit);
      const s = k.px(8.5, 4.3) * (1 + 0.14 * flash);
      const red = i % 2 === 1;
      ctx.globalCompositeOperation = 'lighter';
      k.comet(a, orbit, { n: 10, step: 0.075, size: 9, rgb: red ? '248,113,113' : '253,224,71', head: red ? '248,113,113' : '253,224,71', alpha: 0.4 });
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.shadowColor = '#eab308'; ctx.shadowBlur = (7 + 9 * flash) * u;
      let g = ctx.createLinearGradient(x - s, y - s, x + s, y + s); g.addColorStop(0, '#fffbeb'); g.addColorStop(0.45, '#facc15'); g.addColorStop(1, '#854d0e');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
      g = ctx.createRadialGradient(x - s * 0.3, y - s * 0.3, 0, x, y, s * 0.82); g.addColorStop(0, '#3f3f46'); g.addColorStop(1, '#09090b');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s * 0.8, 0, TAU); ctx.fill(); ctx.restore();
      k.suit(i, x, y, s * 0.52, red ? '#f87171' : '#f4f4f5');
      k.star4(x - s * 0.62, y - s * 0.62, s * 0.55, t * 2 + i, '#ffffff', Math.max(0, Math.sin(t * 3 + i * 1.6)));
    }
  },

  // 同花順: a spiral stair in the colours of the rainbow, a light climbing it
  rainbow(k, t) {
    const { ctx, c, u, R } = k;
    const hue = (t * 40) % 360;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.8, '129,140,248', 0.2 + 0.06 * Math.sin(t * 2.4));
    // a soft halo in all the colours, turning slowly
    ['239,68,68', '245,158,11', '34,197,94', '6,182,212', '99,102,241', '217,70,239'].forEach((rgb, i) => {
      const [x, y] = k.at(t * 0.4 + (i * TAU) / 6, R + 15 * u);
      k.glow(x, y, k.px(30, 10), rgb, 0.2);
    });
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4 * u, k.conic(t * 2.4, ['#ef4444', '#f59e0b', '#eab308', '#22c55e', '#06b6d4', '#6366f1', '#d946ef', '#ef4444']), '#a5b4fc', 14 * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(255,255,255,.75)');
    k.shine(t, 3, 4 * u);
    k.hole();
    // twelve steps winding once round and outwards, each a colour on
    const N = 12;
    const turn = t * 0.25;
    const climb = k.still ? 7.45 : (t * 3.2) % (N + 2.5); // where the light is, in steps
    const tread = (i) => R + (6 + i * 1.7) * u;
    for (let i = 0; i < N; i++) {
      const a0 = turn + (i * TAU) / N + 0.04;
      const lit = Math.max(0, 1 - Math.abs(climb - i - 0.5) / 1.1);
      const warm = climb > i ? Math.max(0, 1 - (climb - i) / 7) : 0; // the ones already climbed stay lit a while
      const col = `hsl(${(i * 30 + hue) % 360},95%,${Math.round(62 + 22 * lit)}%)`;
      ctx.save(); ctx.lineCap = 'butt'; ctx.lineWidth = k.px(3.3, 1.3); ctx.globalAlpha = 0.38 + 0.62 * Math.max(lit, warm);
      ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = (4 + 9 * lit) * u;
      ctx.beginPath(); ctx.arc(c, c, tread(i), a0, a0 + TAU / N - 0.08); ctx.stroke(); ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    const spot = (at) => k.at(turn + ((at + 0.5) * TAU) / N, tread(at) + (3.6 + 4.5 * Math.sin((at % 1) * Math.PI)) * u);
    if (climb < N) {
      // the light hopping from step to step, a tail behind it
      for (let j = 7; j >= 0; j--) {
        const at = climb - j * 0.14;
        if (at < 0) continue;
        const [x, y] = spot(at);
        k.glow(x, y, k.px(6.5 - j * 0.6, 2.4 - j * 0.2), j ? `${[255, 240, 200][j % 3]},${[255, 220, 240][j % 3]},255` : '255,255,255', (1 - j / 8) * (j ? 0.6 : 1));
      }
      const [x, y] = spot(climb);
      k.star4(x, y, k.px(8, 3.2), t * 4, '#ffffff', 0.95);
    } else {
      // off the top step: it goes out in a ring of sparks
      const q = (climb - N) / 2.5;
      const [x, y] = spot(N - 0.01);
      for (let i = 0; i < 9; i++) {
        const a = (i * TAU) / 9 + 0.3;
        k.glow(x + Math.cos(a) * q * 15 * u, y + Math.sin(a) * q * 15 * u, k.px(3.4, 1.4), '255,255,255', (1 - q) ** 2);
      }
      k.glow(x, y, k.px(12, 4.5) * (1 - q), '255,255,255', 0.7 * (1 - q));
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const s of k.fixed(6, () => ({ a: rnd(TAU), r: rnd(8, 32) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(7, 2.6), t + s.ph, '#ffffff', Math.max(0, Math.sin(t * 2.6 + s.ph)));
    }
  },

  // 皇家同花順: 10 J Q K A fanned under the face, crowned
  royal(k, t) {
    const { ctx, c, u, R, D } = k;
    k.rays(16, t * 0.3, 50 * u, '250,204,21', 0.3);
    k.rays(8, -t * 0.22, 36 * u, '239,68,68', 0.2, 0.3);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.9, '220,38,38', 0.2 + 0.08 * Math.sin(t * 2.6));
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R + 7.5 * u, k.px(0.8, 0.5), 'rgba(253,224,71,.5)');
    k.ring(R, 4.4 * u, k.conic(t * 2, ['#450a0a', '#fef08a', '#dc2626', '#fffbeb', '#7f1d1d', '#facc15', '#450a0a']), '#f59e0b', 16 * u);
    k.ring(R - 1.4 * u, k.px(0.8, 0.5), 'rgba(255,251,235,.8)');
    k.shine(t, 3, 4.4 * u, '254,243,199');
    k.hole();
    // a jewelled band: gold lozenges and rubies, turning slowly
    for (let i = 0; i < 16; i++) {
      const a = t * 0.3 + (i * TAU) / 16;
      const ruby = i % 4 === 0;
      const s = k.px(ruby ? 2.4 : 1.9, ruby ? 1 : 0.8);
      ctx.save(); ctx.translate(...k.at(a, R + 7.5 * u)); ctx.rotate(a);
      ctx.fillStyle = ruby ? '#ef4444' : '#fde047'; ctx.shadowColor = ruby ? '#ef4444' : '#f59e0b'; ctx.shadowBlur = 5 * u;
      ctx.beginPath(); ctx.moveTo(s * 1.25, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 1.25, 0); ctx.lineTo(0, -s); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    // the five cards, rising one after another, a gleam passing along them
    const ranks = ['10', 'J', 'Q', 'K', 'A'];
    const w = k.px(15, 7);
    const h = w * 1.36;
    const gleam = ((t * 1.1) % 3) / 0.32;
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (2 - i) * 0.4;
      const lift = Math.max(0, Math.sin(t * 2.2 - i * 0.7)) ** 2 * 3.5 * u;
      const lit = Math.max(0, 1 - Math.abs(gleam - i - 1));
      ctx.save(); ctx.translate(...k.at(a, R + Math.max(14 * u, h / 2 + 1.5) + lift)); ctx.rotate(a - Math.PI / 2);
      const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, '#fffdf5'); g.addColorStop(1, '#fde68a');
      ctx.fillStyle = g; ctx.strokeStyle = '#b45309'; ctx.lineWidth = k.px(0.7, 0.45); ctx.shadowColor = '#facc15'; ctx.shadowBlur = (6 + 8 * lit) * u;
      const rr = w * 0.16;
      ctx.beginPath(); ctx.moveTo(-w / 2 + rr, -h / 2); ctx.arcTo(w / 2, -h / 2, w / 2, h / 2, rr); ctx.arcTo(w / 2, h / 2, -w / 2, h / 2, rr);
      ctx.arcTo(-w / 2, h / 2, -w / 2, -h / 2, rr); ctx.arcTo(-w / 2, -h / 2, w / 2, -h / 2, rr); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
      if (lit > 0) { ctx.fillStyle = `rgba(255,255,255,${(lit * 0.75).toFixed(3)})`; ctx.fill(); }
      ctx.font = `800 ${(w * (i ? 0.92 : 0.66)).toFixed(2)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#b91c1c'; ctx.fillText(ranks[i], 0, -h * 0.1);
      k.suit(0, 0, h * 0.27, w * 0.16, '#b91c1c');
      ctx.restore();
    }
    k.crown(c - D / 2 - 5 * u + Math.sin(t * 2.2) * 1.5 * u, 32 * u, ['#fffbeb', '#facc15', '#92400e'], '#ef4444');
    // gold dust in the air
    ctx.globalCompositeOperation = 'lighter';
    for (const p of k.parts(12, 0.12, () => ({ x: c + rnd(-1, 1) * R * 1.8, y: c + R * 1.2, vy: rnd(0.3, 0.8) * u, ph: rnd(TAU), life: 1 }))) {
      p.y -= p.vy; p.x += Math.sin(t * 2 + p.ph) * 0.3 * u; p.life -= 0.007;
      if (k.off(p.x, p.y)) k.star4(p.x, p.y, k.px(4, 1.6), t * 2 + p.ph, '#fde68a', p.life * (0.5 + 0.5 * Math.sin(t * 8 + p.ph)) * k.edge(p.x, p.y));
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 常客: the face is the dial — hands sweeping out from behind it, cogs
  // turning, a chime every time the long hand comes round
  clock(k, t) {
    const { ctx, c, u, R } = k;
    const LAP = 6; // seconds for the long hand to go round
    const lap = k.still ? 0 : (t / LAP) % 1;
    const since = lap * LAP; // seconds since it passed twelve
    const chime = k.still ? 0 : Math.max(0, 1 - since / 0.9);
    const long = k.still ? -Math.PI / 2 + TAU * (10 / 60) : -Math.PI / 2 + lap * TAU;
    const short = k.still ? -Math.PI / 2 - TAU * (2 / 12) + 0.09 : -Math.PI / 2 + (t / (LAP * 12)) * TAU;
    const dial = R + 27 * u;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.9, '217,119,6', 0.22 + 0.06 * Math.sin(t * 2) + 0.2 * chime);
    // the time just gone by: a wedge of light trailing the long hand
    if (typeof ctx.createConicGradient === 'function') {
      const g = ctx.createConicGradient(long - 1.9, c, c);
      g.addColorStop(0, 'rgba(251,191,36,0)'); g.addColorStop(1.9 / TAU, 'rgba(251,191,36,.34)'); g.addColorStop(1.9 / TAU + 0.001, 'rgba(251,191,36,0)'); g.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, dial, 0, TAU); ctx.fill();
    }
    if (chime > 0) k.ring(R + (6 + 44 * (1 - chime)) * u, k.px(0.5 + 2.5 * chime, 0.6), `rgba(254,243,199,${chime.toFixed(3)})`, '#f59e0b', 10 * u);
    ctx.globalCompositeOperation = 'source-over';
    // a cog: teeth round a rim, spokes, a hub
    const cog = (x, y, r, teeth, rot, alpha) => {
      const depth = r * 0.22;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = alpha;
      const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#fde68a'); g.addColorStop(0.5, '#b45309'); g.addColorStop(1, '#451a03');
      ctx.fillStyle = g; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 4 * u;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a = (i * TAU) / teeth;
        const w = TAU / teeth;
        ctx.lineTo(Math.cos(a) * (r - depth), Math.sin(a) * (r - depth));
        ctx.lineTo(Math.cos(a + w * 0.18) * r, Math.sin(a + w * 0.18) * r);
        ctx.lineTo(Math.cos(a + w * 0.46) * r, Math.sin(a + w * 0.46) * r);
        ctx.lineTo(Math.cos(a + w * 0.64) * (r - depth), Math.sin(a + w * 0.64) * (r - depth));
      }
      ctx.closePath();
      // the gaps between the spokes are cut out
      ctx.moveTo(r * 0.56, 0); ctx.arc(0, 0, r * 0.56, 0, TAU, true);
      ctx.fill('evenodd'); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#d97706'; ctx.lineWidth = Math.max(r * 0.13, 0.6); ctx.beginPath();
      for (let i = 0; i < 3; i++) { ctx.moveTo(Math.cos((i * TAU) / 6) * r * 0.58, Math.sin((i * TAU) / 6) * r * 0.58); ctx.lineTo(-Math.cos((i * TAU) / 6) * r * 0.58, -Math.sin((i * TAU) / 6) * r * 0.58); }
      ctx.stroke();
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, TAU); ctx.fill();
      ctx.restore();
    };
    // the escapement: the cogs go round in ticks, four a second
    const tk = t * 4;
    const tick = k.still ? 0.4 : Math.floor(tk) + Math.min(1, (tk % 1) * 3.2) ** 0.5;
    const big = k.px(14, 5.6);
    const small = k.px(9.5, 3.9);
    const [gx, gy] = k.at(0.78, R + 30 * u + big * 0.5);
    cog(gx, gy, big, 10, tick * 0.16, 0.95);
    cog(gx - (big + small) * 0.86, gy + (big + small) * 0.38, small, 7, -tick * 0.16 * (10 / 7) + 0.25, 0.9);
    const [hx, hy] = k.at(-2.3, R + 30 * u + small * 0.5);
    cog(hx, hy, small, 7, -tick * 0.2, 0.85);
    // the dial round the face: a bezel, minute marks, the hours heavier
    k.ring(dial, k.px(1.3, 0.6), '#fbbf24', '#f59e0b', 6 * u);
    k.ring(dial + 2.6 * u, k.px(0.7, 0.4), 'rgba(253,230,138,.55)');
    const marks = u < 0.36 ? 12 : 60;
    ctx.save(); ctx.lineCap = 'round'; ctx.shadowColor = '#f59e0b';
    for (let i = 0; i < marks; i++) {
      const a = -Math.PI / 2 + (i * TAU) / marks;
      const hour = i % (marks / 12) === 0;
      const quarter = i % (marks / 4) === 0;
      // the mark the hand is passing lights up; all of them at the chime
      const near = Math.max(0, Math.cos(long - a)) ** 24;
      ctx.globalAlpha = Math.min(1, (hour ? 0.75 : 0.4) + near + chime * 0.6);
      ctx.strokeStyle = near > 0.3 || chime > 0.3 ? '#fffbeb' : '#fde68a'; ctx.shadowBlur = (hour ? 4 : 0) * u + near * 8 * u;
      ctx.lineWidth = k.px(quarter ? 2.4 : hour ? 1.6 : 0.8, quarter ? 1 : hour ? 0.7 : 0.4);
      ctx.beginPath(); ctx.moveTo(...k.at(a, dial - (quarter ? 7.5 : hour ? 6 : 3.5) * u)); ctx.lineTo(...k.at(a, dial - 1.8 * u)); ctx.stroke();
    }
    ctx.restore();
    k.ring(R, 4 * u, k.conic(t * 1.2, ['#292524', '#fde68a', '#b45309', '#fffbeb', '#44403c', '#fbbf24', '#292524']), '#d97706', 14 * u);
    k.ring(R - 1.3 * u, k.px(0.8, 0.5), 'rgba(255,251,235,.75)');
    k.shine(t, 2.2, 4 * u, '254,243,199');
    // the hands: they start behind the face, so only their far ends show
    const hand = (a, len, hw, alpha) => {
      if (alpha <= 0) return;
      ctx.save(); ctx.translate(c, c); ctx.rotate(a); ctx.globalAlpha = alpha;
      const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, '#b45309'); g.addColorStop(0.7, '#fde68a'); g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g; ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 8 * u;
      const neck = len - hw * 7;
      ctx.beginPath(); ctx.moveTo(0, -hw); ctx.lineTo(neck, -hw); ctx.lineTo(neck + hw * 2.2, -hw * 3); ctx.lineTo(len, 0);
      ctx.lineTo(neck + hw * 2.2, hw * 3); ctx.lineTo(neck, hw); ctx.lineTo(0, hw); ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    // the long hand leaves afterimages behind it
    for (let j = 5; j >= 1; j--) hand(long - j * 0.11, R + 25 * u, k.px(1.1, 0.5), k.still ? 0 : 0.3 * (1 - j / 6));
    hand(short, R + 14 * u, k.px(1.5, 0.65), 1);
    hand(long, R + 25 * u, k.px(1.1, 0.5), 1);
    k.hole();
    // a jewel at twelve
    const [jx, jy] = k.at(-Math.PI / 2, dial);
    ctx.save(); ctx.translate(jx, jy); ctx.fillStyle = '#fffbeb'; ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = (8 + 10 * chime) * u;
    const js = k.px(3.4, 1.5) * (1 + 0.5 * chime);
    ctx.beginPath(); ctx.moveTo(0, -js * 1.4); ctx.lineTo(js, 0); ctx.lineTo(0, js * 1.4); ctx.lineTo(-js, 0); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    // the tip of the long hand burns
    const [tx, ty] = k.at(long, R + 25 * u);
    k.glow(tx, ty, k.px(7, 2.8), '253,230,138', 0.8);
    k.star4(tx, ty, k.px(7, 2.8), t * 2, '#ffffff', 0.9);
    // motes of time going the other way
    for (const s of k.fixed(9, () => ({ a: rnd(TAU), r: rnd(6, 24), v: rnd(0.15, 0.4), ph: rnd(TAU) }), 'motes')) {
      const [x, y] = k.at(s.a - t * s.v, R + s.r * u);
      k.glow(x, y, k.px(2, 0.9), '253,230,138', 0.35 + 0.5 * Math.max(0, Math.sin(t * 2.4 + s.ph)));
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 主辦人: marquee lights, bunting, and confetti cannons going off
  carnival(k, t) {
    const { ctx, c, u, R, S } = k;
    const cols = ['#fde047', '#f472b6', '#67e8f9', '#86efac', '#c4b5fd'];
    k.rays(12, t * 0.3, 40 * u, '244,114,182', 0.2);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.8, '236,72,153', 0.2 + 0.07 * Math.sin(t * 2.4));
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4.2 * u, k.conic(t * 2.2, ['#701a75', '#fbcfe8', '#ec4899', '#fef08a', '#0e7490', '#67e8f9', '#701a75']), '#ec4899', 14 * u);
    // candy stripes turning on the ring
    ctx.save(); ctx.setLineDash([3 * u, 3.4 * u]); ctx.lineDashOffset = -t * 9 * u; k.ring(R, 4.2 * u, 'rgba(255,255,255,.3)'); ctx.restore();
    k.shine(t, 3.4, 4.2 * u, '253,242,248');
    k.hole();
    // bunting over the top: a string of pennants, swaying
    const flags = 9;
    ctx.save(); ctx.strokeStyle = 'rgba(253,242,248,.7)'; ctx.lineWidth = k.px(0.7, 0.4);
    ctx.beginPath(); ctx.arc(c, c, R + 14.5 * u, Math.PI + 0.42, TAU - 0.42); ctx.stroke();
    for (let i = 0; i < flags; i++) {
      const a = Math.PI + 0.5 + (i * (Math.PI - 1)) / (flags - 1);
      const sway = Math.sin(t * 2.4 + i * 0.9) * 0.16;
      const len = k.px(13, 5);
      ctx.save(); ctx.translate(...k.at(a, R + 14.5 * u)); ctx.rotate(a + sway);
      const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, cols[i % 5]); g.addColorStop(1, 'rgba(255,255,255,.85)');
      ctx.fillStyle = g; ctx.shadowColor = cols[i % 5]; ctx.shadowBlur = 4 * u;
      ctx.beginPath(); ctx.moveTo(0, -len * 0.36); ctx.lineTo(len, 0); ctx.lineTo(0, len * 0.36); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.restore();
    // marquee bulbs: the light runs round them
    for (let i = 0; i < 16; i++) {
      const [x, y] = k.at((i * TAU) / 16, R + 8 * u);
      const ph = (((t * 9 - i) % 4) + 4) % 4;
      const on = k.still ? 1 : Math.max(0.28, 1 - ph / 2.2);
      const r = k.px(2.9, 1.2);
      ctx.globalCompositeOperation = 'lighter';
      k.glow(x, y, r * 3, i % 2 ? '253,224,71' : '255,255,255', 0.5 * on);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.globalAlpha = 0.45 + 0.55 * on; ctx.fillStyle = i % 2 ? '#fde047' : '#fffbeb';
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.32, 0, TAU); ctx.fill(); ctx.restore();
    }
    // one piece of confetti: a paper square turning over, a dot, or a curl
    const piece = (p, alpha) => {
      const w = k.px(5, 2) * p.z;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = p.col; ctx.strokeStyle = p.col;
      if (p.kind === 0) ctx.fillRect(-w / 2, (-w / 2) * Math.abs(Math.cos(p.rot * 1.7)) - 0.3, w, w * Math.abs(Math.cos(p.rot * 1.7)) + 0.6);
      else if (p.kind === 1) { ctx.beginPath(); ctx.arc(0, 0, w * 0.4, 0, TAU); ctx.fill(); } else {
        ctx.lineWidth = k.px(1.1, 0.6); ctx.lineCap = 'round'; ctx.beginPath();
        for (let i = 0; i <= 8; i++) ctx.lineTo((i - 4) * w * 0.3, Math.sin(i * 1.3 + p.rot * 2) * w * 0.35);
        ctx.stroke();
      }
      ctx.restore();
    };
    if (k.still) {
      for (const p of k.fixed(16, (i) => {
        const [x, y] = k.at(rnd(TAU), R + rnd(18, 40) * u);
        return { x, y, rot: rnd(TAU), z: rnd(0.8, 1.3), kind: i % 3, col: cols[i % 5] };
      }, 'scatter')) piece(p, 0.95);
      return;
    }
    // a cannon at each lower corner, taking turns
    const shot = Math.floor(t / 1.3);
    if (S.shot !== shot) {
      S.shot = shot;
      const side = shot % 2 ? 1 : -1;
      const [mx, my] = k.at(Math.PI / 2 - side * 0.95, R + 34 * u);
      S.bang = { x: mx, y: my, life: 1 };
      for (let i = 0; i < 28; i++) {
        S.parts.push({ x: mx, y: my, vx: -side * rnd(0.1, 1.5) * u, vy: -rnd(2.4, 5) * u, rot: rnd(TAU), spin: rnd(-0.25, 0.25), z: rnd(0.8, 1.3), kind: Math.floor(rnd(3)), col: cols[Math.floor(rnd(5))], life: 1, d: rnd(0.009, 0.014) });
      }
    }
    if (S.bang && S.bang.life > 0) {
      ctx.globalCompositeOperation = 'lighter';
      k.glow(S.bang.x, S.bang.y, k.px(16, 6) * (1.3 - S.bang.life * 0.5), '255,255,255', 0.7 * S.bang.life);
      ctx.globalCompositeOperation = 'source-over';
      S.bang.life -= 0.1;
    }
    S.parts = S.parts.filter((p) => p.life > 0);
    for (const p of S.parts) {
      p.x += p.vx; p.y += p.vy; p.vx *= 0.985; p.vy = p.vy * 0.975 + 0.075 * u; p.rot += p.spin; p.life -= p.d;
      // once it is falling it flutters
      if (p.vy > 0) p.x += Math.sin(t * 4 + p.rot) * 0.3 * u;
      if (k.off(p.x, p.y)) piece(p, Math.min(1, p.life * 3) * k.edge(p.x, p.y));
    }
    // and some always coming down from above
    for (const p of k.parts(10, 0.12, () => ({ x: c + rnd(-1, 1) * R * 1.9, y: c - R * 2, vy: rnd(0.5, 1.1) * u, rot: rnd(TAU), spin: rnd(-0.15, 0.15), z: rnd(0.7, 1.1), kind: Math.floor(rnd(3)), col: cols[Math.floor(rnd(5))], life: 1 }), 'drizzle')) {
      p.y += p.vy; p.x += Math.sin(t * 3 + p.rot) * 0.4 * u; p.rot += p.spin; p.life -= 0.006;
      if (p.y > c + R * 2.1) p.life = 0;
      if (k.off(p.x, p.y)) piece(p, Math.min(1, p.life * 4) * k.edge(p.x, p.y));
    }
  },

  // ── 王座框: one per 本月王座, each under a small crown of its own colour ──

  // 本月印鈔機: banknotes fluttering up, green-gold
  mint(k, t) {
    const { ctx, c, u, R, D, S } = k;
    k.rays(14, t * 0.28, 40 * u, '52,211,153', 0.26);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.7, '16,185,129', 0.22 + 0.07 * Math.sin(t * 2.6));
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setLineDash([4 * u, 3 * u]); ctx.lineDashOffset = -t * 16 * u;
    k.ring(R + 7 * u, k.px(1.8, 0.7), '#fde68a', '#f59e0b', 5 * u); ctx.restore();
    k.ring(R, 4.2 * u, k.conic(t * 1.8, ['#064e3b', '#a7f3d0', '#10b981', '#fef3c7', '#047857', '#fde68a', '#064e3b']), '#34d399', 14 * u);
    k.ring(R - 1.5 * u, k.px(0.7, 0.4), 'rgba(236,253,245,.8)');
    k.shine(t, 2.8, 4.2 * u, '209,250,229');
    k.hole();
    // one banknote: a border inside its edge, a medallion in the middle,
    // darker on the back; `flip` turns it over
    const note = (x, y, rot, flip, alpha, z = 1) => {
      if (alpha <= 0) return;
      const w = k.px(16, 6.4) * z;
      const h = Math.max(w * 0.1, Math.abs(flip) * w * 0.54);
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = Math.min(1, alpha);
      const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      if (flip > 0) { g.addColorStop(0, '#d1fae5'); g.addColorStop(0.5, '#6ee7b7'); g.addColorStop(1, '#34d399'); } else { g.addColorStop(0, '#34d399'); g.addColorStop(1, '#047857'); }
      ctx.fillStyle = g; ctx.shadowColor = '#34d399'; ctx.shadowBlur = 5 * u; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#065f46'; ctx.lineWidth = k.px(0.7, 0.4); ctx.strokeRect(-w / 2, -h / 2, w, h);
      if (h > w * 0.3) {
        ctx.strokeStyle = 'rgba(6,95,70,.55)'; ctx.strokeRect(-w * 0.42, -h * 0.34, w * 0.84, h * 0.68);
        ctx.fillStyle = '#065f46'; ctx.beginPath(); ctx.ellipse(0, 0, w * 0.15, h * 0.3, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#d1fae5'; ctx.beginPath(); ctx.ellipse(0, 0, w * 0.07, h * 0.15, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    };
    if (k.still) {
      for (let i = 0; i < 5; i++) {
        const [x, y] = k.at(0.45 + i * 0.56, R + 13 * u);
        note(x, y, Math.sin(0.9 + i) * 0.5, i % 2 ? -0.9 : 0.9, 1);
      }
    } else {
      // the press: a batch of five shot up from under the face every so
      // often, and a trickle between; they slow, and flutter on upwards
      const batch = Math.floor(t / 1.6);
      if (S.batch !== batch) {
        S.batch = batch;
        for (let i = 0; i < 5; i++) {
          S.parts.push({ x: c + (i - 2) * R * 0.42 + rnd(-2, 2) * u, y: c + R * 1.75, vx: (i - 2) * 0.2 * u, vy: rnd(1.7, 2.6) * u, ph: rnd(TAU), sp: rnd(2, 4), z: rnd(0.8, 1.15), life: 1 });
        }
      }
      if (S.parts.length < 12 && Math.random() < 0.06) {
        S.parts.push({ x: c + rnd(-1, 1) * R * 1.5, y: c + R * 1.7, vx: 0, vy: rnd(0.75, 1.25) * u, ph: rnd(TAU), sp: rnd(1.5, 3), z: rnd(0.7, 1), life: 1 });
      }
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.y -= p.vy; p.vy = Math.max(0.7 * u, p.vy * 0.985); p.x += p.vx + Math.sin(t * 2 + p.ph) * 0.4 * u; p.life -= 0.007;
        // never across the face
        if (k.off(p.x, p.y)) note(p.x, p.y, Math.sin(t + p.ph) * 0.5, Math.cos(t * p.sp + p.ph), Math.min(1, p.life * 2.5) * k.edge(p.x, p.y), p.z);
      }
    }
    k.crown(c - D / 2 - 5 * u + Math.sin(t * 2.2) * 1.4 * u, 32 * u, ['#ecfdf5', '#34d399', '#065f46'], '#fde68a');
    for (const s of k.fixed(6, () => ({ a: rnd(TAU), r: rnd(2, 26) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(8, 3), t + s.ph, '#fef3c7', Math.max(0, Math.sin(t * 2.5 + s.ph)));
    }
  },

  // 本月大善人: a halo, hearts rising, warm rose-gold
  grace(k, t) {
    const { ctx, c, u, R, D, S } = k;
    k.rays(12, -t * 0.22, 44 * u, '253,186,116', 0.24, 0.42);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.8, '251,113,133', 0.2 + 0.07 * Math.sin(t * 2));
    k.glow(c, c - R * 0.9, R * 1.1, '254,243,199', 0.2);
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R + 6.5 * u, k.px(1.2, 0.6), 'rgba(254,205,211,.75)', '#fb7185', 6 * u);
    k.ring(R, 4 * u, k.conic(t * 1.4, ['#9f1239', '#fecdd3', '#fb7185', '#fef3c7', '#e11d48', '#fde68a', '#9f1239']), '#fb7185', 14 * u);
    k.ring(R - 1.4 * u, k.px(0.7, 0.4), 'rgba(255,241,242,.8)');
    k.shine(t, 2.4, 4 * u, '255,228,230');
    k.hole();
    // an angel's wings at the shoulders: long feathers, shorter ones over them
    const flap = Math.sin(t * 2);
    const ROWS = [
      [5, -1.15, 0.27, 36, 3.6, 4.4, ['#ffffff', '#ffe4e6', 'rgba(253,164,175,.6)']],
      [4, -0.78, 0.33, 20, 1.8, 4, ['#ffffff', '#fff1f2', '#fecdd3']],
    ];
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(c, c); ctx.scale(side, 1); ctx.translate(Math.cos(-0.1) * R, Math.sin(-0.1) * R); ctx.rotate(flap * 0.1);
      for (const [n, first, step, long, less, hw, cols] of ROWS) {
        for (let i = n - 1; i >= 0; i--) {
          const len = k.px(long - i * less, (long - i * less) * 0.36);
          ctx.save(); ctx.rotate(first + i * step * (1 - 0.12 * flap));
          const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, cols[0]); g.addColorStop(0.6, cols[1]); g.addColorStop(1, cols[2]);
          ctx.fillStyle = g; ctx.shadowColor = '#fda4af'; ctx.shadowBlur = 4 * u; k.leaf(len, k.px(hw, hw * 0.4), 0.55); ctx.fill(); ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(190,18,60,.3)'; ctx.lineWidth = k.px(0.5, 0.35); ctx.beginPath(); ctx.moveTo(len * 0.08, 0); ctx.lineTo(len * 0.9, 0); ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }
    // a heart, lit from the upper left
    const heart = (x, y, s, a, col) => {
      if (a <= 0) return;
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = Math.min(1, a);
      const g = ctx.createLinearGradient(0, -5, 0, 3); g.addColorStop(0, '#ffe4e6'); g.addColorStop(0.6, col); g.addColorStop(1, '#be123c');
      ctx.fillStyle = g; ctx.shadowColor = col; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.moveTo(0, 3); ctx.bezierCurveTo(-6, -2, -3, -6, 0, -3); ctx.bezierCurveTo(3, -6, 6, -2, 0, 3); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(-2, -3, 0.8, 0, TAU); ctx.fill();
      ctx.restore();
    };
    if (k.still) {
      for (let i = 0; i < 5; i++) {
        const [x, y] = k.at(0.45 + i * 0.56, R + (11 + (i % 2) * 7) * u);
        heart(x, y, Math.max(2 * u, 0.6), 0.9, i % 2 ? '#fda4af' : '#fb7185');
      }
    } else {
      if (S.parts.length < 12 && Math.random() < 0.14) {
        S.parts.push({ x: c + rnd(-1, 1) * R * 1.5, y: c + R * 1.5, vy: rnd(0.7, 1.2) * u, ph: rnd(TAU), z: rnd(1.5, 2.6), life: 1 });
      }
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.y -= p.vy; p.x += Math.sin(t * 2.4 + p.ph) * 0.35 * u; p.life -= 0.007;
        // never across the face
        if (k.off(p.x, p.y)) heart(p.x, p.y, Math.max(p.z * u, 0.6) * (1 + 0.08 * Math.sin(t * 6 + p.ph)), Math.min(1, p.life * 2.2) * k.edge(p.x, p.y), p.z > 2 ? '#fb7185' : '#fda4af');
      }
    }
    // the halo over the head: a ring of light, a spark going round it
    const hy = c - D / 2 - 7 * u + Math.sin(t * 2) * 1.5 * u;
    const hx = k.px(18, 6.5);
    const hz = hx * 0.29;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, hy, hx * 1.5, '254,240,138', 0.3 + 0.1 * Math.sin(t * 3));
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 10 * u; ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = k.px(2.8, 1.1);
    ctx.beginPath(); ctx.ellipse(c, hy, hx, hz, 0, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(245,158,11,.7)'; ctx.lineWidth = k.px(0.8, 0.4);
    ctx.beginPath(); ctx.ellipse(c, hy, hx, hz, 0, 0, TAU); ctx.stroke(); ctx.restore();
    k.star4(c + Math.cos(t * 2.4) * hx, hy + Math.sin(t * 2.4) * hz, k.px(6.5, 2.6), t * 2, '#fffbeb', 0.95);
  },

  // 本月老闆: shock rings pulsing out, red and gold
  tycoon(k, t) {
    const { ctx, c, u, R, D, S } = k;
    S.tick++;
    S.flash = (S.flash || 0) * 0.85;
    k.rays(10, t * 0.5, 46 * u, '248,113,113', 0.26, 0.36);
    k.rays(10, -t * 0.35, 30 * u, '251,191,36', 0.24, 0.3);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.8, '220,38,38', 0.22 + 0.1 * Math.sin(t * 3.4) + 0.2 * S.flash);
    // his aura: tongues of red and gold leaving the ring all round and climbing
    if (k.still) {
      for (let i = 0; i < 12; i++) {
        const [x, y] = k.at((i * TAU) / 12, R + 5 * u);
        k.glow(x, y - (i % 2 ? 4 : 9) * u, Math.max((i % 2 ? 9 : 12) * u, 3.2), i % 3 ? '239,68,68' : '245,158,11', 0.3);
      }
    } else {
      for (let i = 0; i < 5; i++) {
        const a = rnd(TAU);
        S.parts.push({ x: c + Math.cos(a) * (R + 2 * u), y: c + Math.sin(a) * (R + 2 * u), vx: Math.cos(a) * 0.35 * u, vy: -rnd(1.1, 2.6) * u, life: 1, d: rnd(0.026, 0.048), s: Math.max(rnd(8, 14) * u, 2.8), gold: Math.random() < 0.35 });
      }
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.x += p.vx; p.y += p.vy; p.vx += rnd(-0.1, 0.1) * u; p.life -= p.d;
        const h = p.life;
        if (h <= 0) continue;
        const rgb = p.gold ? (h > 0.5 ? '255,236,170' : '245,158,11') : (h > 0.7 ? '255,220,200' : h > 0.35 ? '239,68,68' : '127,29,29');
        k.glow(p.x, p.y, p.s * (0.4 + h * 0.7), rgb, 0.42 * h * k.edge(p.x, p.y));
      }
    }
    // rings bursting outwards, one after another
    for (let i = 0; i < 3; i++) {
      const q = k.still ? (0.25 + i * 0.3) : ((t * 0.55 + i / 3) % 1);
      k.ring(R + (4 + q * 30) * u, k.px(2.6 - q * 2, 0.5), `rgba(252,165,165,${(0.75 * (1 - q)).toFixed(3)})`, '#ef4444', 8 * u);
    }
    // now and then red lightning cracks off the ring
    if (k.still ? !S.bolts.length : S.tick % 5 === 0) {
      S.bolts = [];
      if (k.still || Math.random() < 0.4) {
        const a = k.still ? -2.4 : rnd(TAU);
        const pts = [];
        for (let i = 0; i <= 7; i++) pts.push(k.at(a + (i ? rnd(-0.12, 0.12) : 0), R + i * 5.5 * u));
        S.bolts.push(pts);
        if (!k.still) S.flash = 1;
      }
    }
    ctx.save(); ctx.lineJoin = 'round';
    for (const pts of S.bolts) {
      for (const [w, col, blur] of [[k.px(2.6, 1.1), 'rgba(252,165,165,.9)', 12 * u], [k.px(1, 0.5), '#fff7cc', 4 * u]]) {
        ctx.lineWidth = w; ctx.strokeStyle = col; ctx.shadowColor = '#ef4444'; ctx.shadowBlur = blur;
        ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
      }
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4.4 * u, k.conic(-t * 2.4, ['#450a0a', '#fca5a5', '#dc2626', '#fde68a', '#7f1d1d', '#f59e0b', '#450a0a']), '#ef4444', 16 * u);
    k.ring(R - 1.5 * u, k.px(0.7, 0.4), 'rgba(254,243,199,.8)');
    k.shine(t, 3.2, 4.4 * u, '254,226,226');
    k.hole();
    // gold studs round the ring, lit in turn
    for (let i = 0; i < 12; i++) {
      const [x, y] = k.at((i * TAU) / 12 + t * 0.4, R + 6.5 * u);
      const on = 0.45 + 0.55 * Math.max(0, Math.sin(t * 4 - i * 0.9));
      const r = k.px(1.9, 0.85);
      ctx.save(); ctx.globalAlpha = on; ctx.fillStyle = '#fde68a'; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 5 * u;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, TAU); ctx.fill(); ctx.restore();
    }
    k.crown(c - D / 2 - 5 * u + Math.sin(t * 2.6) * 1.6 * u, 36 * u, ['#fff7cc', '#f59e0b', '#7f1d1d'], '#ef4444');
    for (const s of k.fixed(7, () => ({ a: rnd(TAU), r: rnd(6, 28) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(8, 3), t * 1.4 + s.ph, '#fecaca', Math.max(0, Math.sin(t * 3 + s.ph)));
    }
  },

  // 本月獵頭王: a scope locking on, crimson
  reticle(k, t) {
    const { ctx, c, u, R, D } = k;
    // one acquisition every 2.6 s: the brackets close in, lock (a ping
    // goes out), hold, and let go
    const cyc = k.still ? 0.62 : (t / 2.6) % 1;
    const lock = cyc < 0.5 ? cyc / 0.5 : cyc < 0.8 ? 1 : 1 - (cyc - 0.8) / 0.2;
    const ease = lock * lock * (3 - 2 * lock);
    const ping = cyc >= 0.5 && cyc < 0.8 ? 1 - (cyc - 0.5) / 0.3 : 0;
    const sweepAt = t * 2.2;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.7, '244,63,94', 0.2 + 0.08 * Math.sin(t * 3) + 0.15 * ping);
    // radar sweep
    if (typeof ctx.createConicGradient === 'function') {
      const sweep = ctx.createConicGradient(sweepAt, c, c);
      sweep.addColorStop(0, 'rgba(251,113,133,0)'); sweep.addColorStop(0.8, 'rgba(251,113,133,0)'); sweep.addColorStop(1, 'rgba(251,113,133,.5)');
      ctx.fillStyle = sweep; ctx.beginPath(); ctx.arc(c, c, R + 24 * u, 0, TAU); ctx.fill();
    }
    if (ping > 0) k.ring(R + (4 + 34 * (1 - ping)) * u, k.px(0.5 + 2.5 * ping, 0.6), `rgba(255,241,242,${ping.toFixed(3)})`, '#f43f5e', 10 * u);
    ctx.globalCompositeOperation = 'source-over';
    // the cross hairs: fine lines right across (behind the face), dots along them
    ctx.save(); ctx.strokeStyle = 'rgba(254,205,211,.5)'; ctx.fillStyle = 'rgba(254,205,211,.85)'; ctx.lineWidth = k.px(0.8, 0.4);
    for (const a of [0, Math.PI / 2]) { ctx.beginPath(); ctx.moveTo(...k.at(a, R + 31 * u)); ctx.lineTo(...k.at(a + Math.PI, R + 31 * u)); ctx.stroke(); }
    for (let i = 0; i < 4; i++) {
      for (let n = 1; n <= 3; n++) {
        const [x, y] = k.at((i * TAU) / 4, R + (7 + n * 6.5) * u);
        ctx.beginPath(); ctx.arc(x, y, k.px(0.9, 0.5), 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
    // range rings: the edge of the scope, a ring of ticks, a ring of segments turning
    k.ring(R + 24 * u, k.px(0.8, 0.4), 'rgba(251,113,133,.5)');
    ctx.save(); ctx.setLineDash([1.4 * u, 4.2 * u]); ctx.lineDashOffset = t * 12 * u;
    k.ring(R + 13 * u, k.px(1.4, 0.6), 'rgba(254,205,211,.8)'); ctx.restore();
    ctx.save(); ctx.setLineDash([9 * u, 2.5 * u, 2 * u, 2.5 * u]); ctx.lineDashOffset = -t * 8 * u;
    k.ring(R + 19 * u, k.px(1.2, 0.6), 'rgba(253,164,175,.6)'); ctx.restore();
    k.ring(R, 3.8 * u, k.conic(t * 1.6, ['#4c0519', '#fda4af', '#e11d48', '#fff1f2', '#881337', '#fb7185', '#4c0519']), '#f43f5e', (14 + 8 * ping) * u);
    k.ring(R - 1.3 * u, k.px(0.7, 0.4), 'rgba(255,241,242,.8)');
    k.shine(t, 3, 3.8 * u, '255,228,230');
    k.hole();
    // four ticks and the brackets between them, turning in as they close
    ctx.save(); ctx.translate(c, c); ctx.rotate((1 - ease) * 0.7);
    ctx.strokeStyle = ping > 0.4 ? '#ffffff' : '#fff1f2'; ctx.shadowColor = '#f43f5e'; ctx.shadowBlur = (8 + 8 * ping) * u; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(TAU / 4);
      const r0 = R + (12 - ease * 7.5) * u;
      ctx.lineWidth = k.px(2.6, 1); ctx.beginPath(); ctx.moveTo(r0, 0); ctx.lineTo(r0 + 11 * u, 0); ctx.stroke();
      ctx.lineWidth = k.px(1.7, 0.7); ctx.beginPath(); ctx.arc(0, 0, R + (22 - ease * 9) * u, TAU / 8 - 0.24, TAU / 8 + 0.24); ctx.stroke();
    }
    ctx.restore();
    // blips on the scope: each flares as the sweep passes over it
    for (const b of k.fixed(4, () => ({ a: rnd(TAU), r: rnd(9, 21) }), 'blips')) {
      const since = (((sweepAt - b.a) % TAU) + TAU) % TAU;
      const hot = k.still ? 0.6 : Math.max(0, 1 - since / 2.4);
      const [x, y] = k.at(b.a, R + b.r * u);
      const s = k.px(2.4, 1.1);
      ctx.globalCompositeOperation = 'lighter';
      k.glow(x, y, s * 3, '251,113,133', 0.7 * hot);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.fillStyle = `rgba(255,228,230,${(0.3 + 0.7 * hot).toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    k.crown(c - D / 2 - 5 * u + Math.sin(t * 2.2) * 1.4 * u, 32 * u, ['#fff1f2', '#fb7185', '#881337'], '#fde68a');
  },

  // 本月釘子戶: a sun that never sets, amber
  sunrise(k, t) {
    const { ctx, c, u, R, D, S } = k;
    k.rays(20, t * 0.35, 46 * u, '251,191,36', 0.3, 0.42);
    k.rays(10, -t * 0.2, 30 * u, '253,224,71', 0.26, 0.55);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.85, '249,115,22', 0.24 + 0.08 * Math.sin(t * 2.2));
    // the corona: flame leaving the ring all the way round, streaming outwards
    if (k.still) {
      for (let i = 0; i < 26; i++) {
        const a = (i * TAU) / 26;
        const len = (8 + 6 * Math.sin(i * 1.9) + 4 * Math.sin(i * 0.7)) * u;
        const [x, y] = k.at(a, R + len * 0.5);
        k.glow(x, y, Math.max(2 * u, len * 0.75), '253,186,116', 0.34);
      }
    } else {
      for (let i = 0; i < 5; i++) {
        const a = rnd(TAU);
        const sp = rnd(0.5, 1.3) * u;
        S.parts.push({ x: c + Math.cos(a) * R, y: c + Math.sin(a) * R, vx: Math.cos(a) * sp + rnd(-0.2, 0.2) * u, vy: Math.sin(a) * sp - 0.25 * u, life: 1, d: rnd(0.035, 0.06), s: Math.max(rnd(6, 11) * u, 2.2) });
      }
      S.parts = S.parts.filter((p) => p.life > 0);
      for (const p of S.parts) {
        p.x += p.vx; p.y += p.vy; p.life -= p.d;
        const h = p.life;
        if (h > 0) k.glow(p.x, p.y, p.s * (0.4 + h * 0.7), h > 0.75 ? '255,251,235' : h > 0.45 ? '253,224,71' : h > 0.2 ? '249,115,22' : '154,52,18', 0.32 * h);
      }
    }
    // prominences: loops of fire arching off the limb, rising and sinking back
    for (let i = 0; i < 3; i++) {
      const phase = t * 0.22 + i / 3;
      const grow = Math.sin((k.still ? 0.5 : phase % 1) * Math.PI);
      const a = i * 2.2 + Math.floor(phase) * 1.3;
      ctx.save(); ctx.translate(...k.at(a, R + 1 * u)); ctx.rotate(a);
      ctx.strokeStyle = `rgba(253,186,116,${(0.85 * grow).toFixed(3)})`; ctx.lineWidth = k.px(2.2, 0.9); ctx.shadowColor = '#f97316'; ctx.shadowBlur = 8 * u;
      ctx.beginPath(); ctx.ellipse(0, 0, Math.max(k.px(14, 5.5) * grow, 0.1), k.px(6.5, 2.6), 0, -Math.PI / 2, Math.PI / 2); ctx.stroke(); ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, 4.2 * u, k.conic(t * 1.3, ['#7c2d12', '#fed7aa', '#f97316', '#fef9c3', '#c2410c', '#fbbf24', '#7c2d12']), '#fb923c', 16 * u);
    k.ring(R - 1.5 * u, k.px(0.9, 0.5), 'rgba(255,251,235,.9)', '#fde68a', 5 * u);
    k.shine(t, 2.6, 4.2 * u, '255,237,213');
    k.hole();
    // the days of the month: beads lighting one after another
    for (let i = 0; i < 16; i++) {
      const [x, y] = k.at(-Math.PI / 2 + (i * TAU) / 16, R + 9 * u);
      const on = k.still ? (i % 3 ? 0.5 : 1) : 0.3 + 0.7 * Math.max(0, Math.cos(t * 1.6 - (i * TAU) / 16));
      ctx.save(); ctx.globalAlpha = on; ctx.fillStyle = '#fff7ed'; ctx.shadowColor = '#fb923c'; ctx.shadowBlur = 6 * u;
      ctx.beginPath(); ctx.arc(x, y, k.px(1.8, 0.8), 0, TAU); ctx.fill(); ctx.restore();
    }
    k.crown(c - D / 2 - 5 * u + Math.sin(t * 2) * 1.4 * u, 32 * u, ['#fffbeb', '#fbbf24', '#9a3412'], '#fff7ed');
    for (const s of k.fixed(6, () => ({ a: rnd(TAU), r: rnd(8, 28) * u, ph: rnd(TAU) }))) {
      k.star4(c + Math.cos(s.a) * (R + s.r), c + Math.sin(s.a) * (R + s.r), k.px(8, 3), t + s.ph, '#fef3c7', Math.max(0, Math.sin(t * 2.2 + s.ph)));
    }
  },

  // ── 十階框 (titleRules APEX_FRAMES): a family's last step ──────────
  // Each is the family's themed frame grown up: the themed frame is drawn
  // whole (it punches the face out), with more behind it and in front.
  // What is added keeps to its own state keys and never crosses the face.

  // 黃金鄉 (贏下累積 Ⅹ): 黃金律 with pillars of golden light behind, a waterfall
  // of coins down each side and a heap of treasure underfoot
  eldorado(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1.2 : t;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = -3; i <= 3; i++) {
      const a = -Math.PI / 2 + i * 0.21 + 0.03 * Math.sin(lt * 0.7 + i);
      const half = 0.055 * (1 + 0.3 * Math.sin(lt * 1.9 + i * 1.7));
      const len = R + k.px(50, 16) * (1 - Math.abs(i) * 0.08);
      const g = ctx.createRadialGradient(c, c, R * 0.9, c, c, len);
      g.addColorStop(0, `rgba(255,214,90,${0.46 - Math.abs(i) * 0.08})`); g.addColorStop(1, 'rgba(255,214,90,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, len, a - half, a + half); ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // a coin seen at an angle: `spin` turns it edge-on and back
    const coin = (x, y, s, spin, alpha) => {
      if (alpha <= 0) return;
      const w = Math.max(Math.abs(Math.cos(spin)) * s, s * 0.16);
      ctx.save(); ctx.globalAlpha = Math.min(1, alpha); ctx.translate(x, y);
      const g = ctx.createLinearGradient(-w, -s, w, s);
      g.addColorStop(0, '#fff7c2'); g.addColorStop(0.5, '#facc15'); g.addColorStop(1, '#b45309');
      ctx.fillStyle = g; ctx.strokeStyle = '#92400e'; ctx.lineWidth = Math.max(0.5 * u, 0.3);
      ctx.beginPath(); ctx.ellipse(0, 0, w, s, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
    };
    // the waterfall: coins pouring from over the head down both sides
    for (const f of k.fixed(34, (i) => ({ side: i % 2 ? 1 : -1, ph: rnd(1), r: rnd(38, 48), sp: rnd(0.14, 0.24), spin: rnd(TAU) }), 'eldoradoFall')) {
      const q = (lt * f.sp + f.ph) % 1;
      const [x, y] = k.at(-Math.PI / 2 + f.side * (0.28 + q * q * 2.5), R + f.r * u);
      coin(x, y, k.px(3.8, 1.4), f.spin + lt * 7, Math.sin(q * Math.PI) ** 0.6 * k.edge(x, y));
    }
    DRAWERS.coin(k, t);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // the heap underfoot: three rows of coins lying flat, jewels on top
    const sp = k.px(8.4, 2.8);
    const rx = k.px(5.6, 1.9);
    const ry = k.px(2.4, 0.85);
    const baseY = c + R + k.px(19, 6.3);
    [7, 5, 3].forEach((n, row) => {
      for (let j = 0; j < n; j++) {
        const x = c + (j - (n - 1) / 2) * sp;
        const y = baseY - row * k.px(4.4, 1.5);
        ctx.fillStyle = '#92400e'; ctx.beginPath(); ctx.ellipse(x, y + ry * 0.7, rx, ry, 0, 0, TAU); ctx.fill();
        const g = ctx.createLinearGradient(x - rx, y, x + rx, y);
        g.addColorStop(0, '#f59e0b'); g.addColorStop(0.45, '#fff3b0'); g.addColorStop(1, '#d97706');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
      }
    });
    const topY = baseY - 3 * k.px(4.4, 1.5);
    k.suit(3, c - sp * 0.95, topY + k.px(1, 0.3), k.px(5, 1.8), '#fb7185');
    k.suit(3, c, topY - k.px(2, 0.7), k.px(6.2, 2.2), '#60a5fa');
    k.suit(3, c + sp * 0.95, topY + k.px(1, 0.3), k.px(5, 1.8), '#34d399');
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, baseY - k.px(4, 1.3), k.px(30, 10), '255,200,60', 0.3 + 0.08 * Math.sin(lt * 3));
    for (let i = 0; i < 6; i++) {
      const tw = Math.max(0, Math.sin(lt * 3.1 + i * 2.2));
      k.star4(c + (i - 2.5) * sp * 1.25, baseY - ((i * 7) % 5) * k.px(2.2, 0.75), k.px(5.5, 2), lt + i, '#fffbeb', tw);
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 千本櫻 (贊助累積 Ⅹ): 落英繽紛 under two boughs in full bloom arching
  // overhead, with a storm of petals winding out round it
  sakura(k, t) {
    const { ctx, u, R } = k;
    const lt = k.still ? 1.2 : t;
    // a bough from low on one side up over the head: angle and radius along it
    const boughA = (side, q) => -Math.PI / 2 + side * (2.25 - q * 2.05);
    const boughR = (q) => R + k.px(20, 5.6) + Math.sin(q * Math.PI) * k.px(15, 4.2) + q * k.px(5, 1.4);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#5b3a2e';
    for (const side of [-1, 1]) {
      ctx.lineWidth = k.px(3.2, 1.2);
      ctx.beginPath();
      for (let j = 0; j <= 14; j++) {
        const [x, y] = k.at(boughA(side, j / 14), boughR(j / 14));
        if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.lineWidth = k.px(1.5, 0.6);
      for (let j = 2; j <= 12; j += 2) {
        const q = j / 14;
        const [x0, y0] = k.at(boughA(side, q), boughR(q));
        const [x1, y1] = k.at(boughA(side, q) - side * 0.13, boughR(q) + k.px(11, 3) * (j % 4 ? 1 : -0.65));
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
    ctx.restore();
    // the bloom: clouds of pink along the boughs, some with a flower you can count the petals of
    const TONES = ['255,183,197', '255,209,220', '251,113,133'];
    const blooms = k.fixed(60, (i) => ({ side: i % 2 ? 1 : -1, q: rnd(0.06, 1), dr: rnd(-9, 13), s: rnd(5.5, 10.5), tone: i % 3, ph: rnd(TAU) }), 'sakuraBloom');
    ctx.globalCompositeOperation = 'lighter';
    for (const b of blooms) {
      const [x, y] = k.at(boughA(b.side, b.q) + 0.012 * Math.sin(lt * 1.1 + b.ph), boughR(b.q) + b.dr * u);
      k.glow(x, y, Math.max(b.s * u, b.s * 0.36), TONES[b.tone], 0.5 * k.edge(x, y));
    }
    ctx.globalCompositeOperation = 'source-over';
    blooms.forEach((b, i) => {
      if (i % 3) return;
      const [x, y] = k.at(boughA(b.side, b.q) + 0.012 * Math.sin(lt * 1.1 + b.ph), boughR(b.q) + b.dr * u);
      const s = k.px(3, 1.1);
      ctx.save(); ctx.translate(x, y); ctx.rotate(b.ph); ctx.globalAlpha = k.edge(x, y);
      ctx.fillStyle = '#ffe4ec';
      for (let p = 0; p < 5; p++) { ctx.rotate(TAU / 5); ctx.beginPath(); ctx.ellipse(s * 0.75, 0, s * 0.62, s * 0.42, 0, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, TAU); ctx.fill();
      ctx.restore();
    });
    // the storm: petals winding outward
    for (let i = 0; i < 40; i++) {
      const q = (lt * 0.22 + i / 40) % 1;
      const a = lt * 1.2 + i * 0.47 + q * 2.4;
      const [x, y] = k.at(a, R + k.px(7, 2.4) + q * k.px(42, 14));
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + lt * 3 + i);
      ctx.fillStyle = `rgba(255,${205 + (i % 3) * 15},${218 + (i % 2) * 14},${(Math.sin(q * Math.PI) * 0.9 * k.edge(x, y)).toFixed(3)})`;
      k.leaf(k.px(6.5, 2.4), k.px(1.9, 0.7), 0.5); ctx.fill(); ctx.restore();
    }
    DRAWERS.petal(k, t);
  },

  // 花火祭 (單場最多贏 Ⅹ): 煙火大會 under a curtain of golden willow, with three
  // great shells of two rings each going off in turn
  hanabi(k, t) {
    const { ctx, u, R } = k;
    const lt = k.still ? 1.6 : t;
    ctx.globalCompositeOperation = 'lighter';
    // 垂柳: strands of gold falling from an arc overhead, shimmering as they go
    for (const s of k.fixed(24, (i) => ({ a: -Math.PI / 2 + (i - 11.5) * 0.14 + rnd(-0.03, 0.03), r: rnd(40, 50), len: 9 + Math.floor(rnd(7)), ph: rnd(TAU), sp: rnd(0.5, 0.9) }), 'hanabiWillow')) {
      const [x0, y0] = k.at(s.a, R + s.r * u);
      const fall = (lt * s.sp + s.ph) % 1;
      for (let j = 0; j < s.len; j++) {
        const d = (j + fall) / s.len;
        const x = x0 + Math.sin(lt * 1.5 + s.ph + j * 0.4) * 0.9 * u;
        const y = y0 + (j + fall) * k.px(3.7, 1.25);
        k.glow(x, y, k.px(3.8, 1.3), d < 0.3 ? '255,236,170' : '255,190,70', (1 - d) * (0.5 + 0.5 * Math.abs(Math.sin(lt * 9 + j * 1.7 + s.ph))) * k.edge(x, y));
      }
    }
    // the great shells: an outer ring in colour, a white one inside, both sagging as they fade
    const SHELLS = [[-2.45, '255,120,170'], [-Math.PI / 2, '255,214,90'], [-0.69, '120,200,255']];
    SHELLS.forEach(([a, rgb], n) => {
      const q = ((lt + n * 0.9) % 2.7) / 2.7;
      if (q >= 0.78) return;
      const p = q / 0.78;
      const grow = 1 - (1 - p) ** 3;
      const fade = 1 - p * p;
      const [sx, sy] = k.at(a, R + k.px(31, 10.3));
      k.glow(sx, sy, k.px(20, 6.6) * (0.4 + grow), rgb, 0.28 * fade);
      for (const [count, scale, col] of [[18, 1, rgb], [10, 0.55, '255,255,255']]) {
        for (let i = 0; i < count; i++) {
          const da = (i * TAU) / count + n;
          for (let tr = 0; tr < 3; tr++) {
            const rad = k.px(19, 6.3) * scale * grow * (1 - tr * 0.13);
            const x = sx + Math.cos(da) * rad;
            const y = sy + Math.sin(da) * rad + grow * grow * k.px(4.5, 1.5);
            k.glow(x, y, k.px(3.2, 1.15) * (1 - tr * 0.22), col, fade * (tr ? 0.4 / tr : 1) * k.edge(x, y));
          }
        }
      }
    });
    DRAWERS.firework(k, t);
  },

  // 天隕 (單場贊助最多 Ⅹ): 流星雨 with one great comet circling close, its tail
  // wrapped half way round, and a ring of light each time it comes over the top
  starfall(k, t) {
    const { ctx, R } = k;
    const lt = k.still ? 2.2 : t;
    ctx.globalCompositeOperation = 'lighter';
    const head = lt * 1.05;
    const orbit = R + k.px(31, 10.3);
    // each time the head passes overhead the sky rings with it
    const over = (((head + Math.PI / 2) % TAU) + TAU) % TAU / TAU;
    if (!k.still && over < 0.09) {
      const q = over / 0.09;
      k.ring(R + q * k.px(44, 14.5), k.px(2.6 * (1 - q) + 0.5, 0.6), `rgba(186,230,253,${(0.7 * (1 - q)).toFixed(3)})`, '#7dd3fc', k.px(9, 3));
    }
    for (let j = 46; j >= 1; j--) {
      const q = j / 46;
      const [x, y] = k.at(head - q * 2.7, orbit + q * k.px(7, 2.3) + Math.sin(lt * 2 + j * 0.35) * q * k.px(3, 1));
      k.glow(x, y, k.px(14, 4.7) * (1 - q * 0.5), q < 0.22 ? '224,242,254' : q < 0.6 ? '125,211,252' : '99,102,241', 0.5 * (1 - q) ** 1.4 * k.edge(x, y));
    }
    // dust left glittering along the tail
    for (const d of k.fixed(22, () => ({ q: rnd(0.08, 1), dr: rnd(-9, 9), ph: rnd(TAU), s: rnd(3, 5.5) }), 'starfallDust')) {
      const [x, y] = k.at(head - d.q * 2.7, orbit + d.q * k.px(7, 2.3) + k.px(d.dr, d.dr * 0.33));
      k.star4(x, y, Math.max(k.px(d.s), 1.5), lt + d.ph, '#e0f2fe', Math.max(0, Math.sin(lt * 5 + d.ph)) * (1 - d.q) * k.edge(x, y));
    }
    const [hx, hy] = k.at(head, orbit);
    k.glow(hx, hy, k.px(27, 9), '186,230,253', 0.5 * k.edge(hx, hy));
    k.glow(hx, hy, k.px(14, 4.7), '255,255,255', 0.95 * k.edge(hx, hy));
    k.star4(hx, hy, k.px(17, 5.6), lt * 2, '#ffffff', 0.9 * k.edge(hx, hy));
    DRAWERS.meteor(k, t);
  },

  // 雷神 (起伏 Ⅹ): 雷霆 under a bank of storm cloud, with the thunder god's ring
  // of drums overhead: each drum struck in turn sends a bolt down onto the ring
  raijin(k, t) {
    const { ctx, c, u, R, S } = k;
    const lt = k.still ? 0.9 : t;
    const flash = Math.min(1, S.flash || 0);
    const DRUMS = 7;
    const drumR = R + k.px(40, 11.6);
    const drumA = (i) => -Math.PI * 0.93 + (i * Math.PI * 0.86) / (DRUMS - 1);
    // the cloud bank: dark, lit from inside when the lightning goes
    for (const p of k.fixed(22, (i) => ({ a: -Math.PI * 1.08 + (i * Math.PI * 1.16) / 21 + rnd(-0.05, 0.05), r: rnd(18, 29), s: rnd(13, 19), ph: rnd(TAU) }), 'raijinCloud')) {
      const [x, y] = k.at(p.a + 0.02 * Math.sin(lt * 0.4 + p.ph), R + p.r * u);
      const s = Math.max(p.s * u, p.s * 0.34);
      ctx.globalCompositeOperation = 'source-over';
      // flat and soft-edged, so the puffs run together into one bank
      const g = ctx.createRadialGradient(x, y, s * 0.2, x, y, s);
      g.addColorStop(0, 'rgba(76,90,114,.96)'); g.addColorStop(0.6, 'rgba(62,75,98,.9)'); g.addColorStop(1, 'rgba(51,65,85,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      k.glow(x, y, s * 1.1, '186,230,253', 0.03 + 0.5 * flash + 0.3 * Math.max(0, Math.sin(lt * 5 + p.ph * 3)) ** 8);
    }
    ctx.globalCompositeOperation = 'source-over';
    // the hoop the drums hang on
    ctx.save(); ctx.strokeStyle = 'rgba(212,160,23,.8)'; ctx.lineWidth = k.px(1.3, 0.6); ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 4 * u;
    ctx.beginPath(); ctx.arc(c, c, drumR, drumA(0), drumA(DRUMS - 1)); ctx.stroke(); ctx.restore();
    const BEAT = 3.2; // drums a second
    const struck = Math.floor(lt * BEAT) % DRUMS;
    const ringing = k.still ? 0.6 : 1 - ((lt * BEAT) % 1);
    // the bolt off the struck drum: made when the drum is hit, kept until it fades
    const boltFrom = (i) => {
      const [x0, y0] = k.at(drumA(i), drumR);
      const [x1, y1] = k.at(drumA(i) + rnd(-0.12, 0.12), R);
      const pts = [];
      for (let j = 0; j <= 6; j++) {
        const wander = j && j < 6 ? 3.6 * u : 0;
        pts.push([x0 + ((x1 - x0) * j) / 6 + rnd(-wander, wander), y0 + ((y1 - y0) * j) / 6 + rnd(-wander, wander)]);
      }
      return { pts, life: 1 };
    };
    if (k.still) S.raijinBolt ||= boltFrom(3);
    else {
      const n = Math.floor(lt * BEAT);
      if (S.raijinBeat !== n) { S.raijinBeat = n; S.raijinBolt = boltFrom(struck); }
      else if (S.raijinBolt) S.raijinBolt.life -= 0.14;
    }
    if (S.raijinBolt && S.raijinBolt.life > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const [w, col, blur] of [[k.px(2.6, 1.2), `rgba(125,211,252,${(0.9 * S.raijinBolt.life).toFixed(3)})`, 12 * u], [k.px(1, 0.55), `rgba(255,255,255,${S.raijinBolt.life.toFixed(3)})`, 4 * u]]) {
        ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = w; ctx.strokeStyle = col; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = blur;
        ctx.beginPath(); S.raijinBolt.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // the drums, each with its three-comma crest turning
    for (let i = 0; i < DRUMS; i++) {
      const [x, y] = k.at(drumA(i), drumR);
      const hit = i === struck ? ringing : 0;
      const s = k.px(6.6, 2.4) * (1 + 0.2 * hit);
      if (hit) { ctx.globalCompositeOperation = 'lighter'; k.glow(x, y, s * 2.6, '254,240,138', 0.7 * hit); ctx.globalCompositeOperation = 'source-over'; }
      ctx.save(); ctx.translate(x, y);
      const g = ctx.createRadialGradient(-s * 0.3, -s * 0.3, s * 0.1, 0, 0, s);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = g; ctx.strokeStyle = '#d4a017'; ctx.lineWidth = k.px(1.6, 0.7); ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = (3 + 8 * hit) * u;
      ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0; ctx.rotate(lt * 1.6 + i);
      ctx.fillStyle = '#1e3a8a'; ctx.strokeStyle = '#1e3a8a'; ctx.lineWidth = Math.max(s * 0.2, 0.5); ctx.lineCap = 'round';
      for (let m = 0; m < 3; m++) {
        ctx.rotate(TAU / 3);
        ctx.beginPath(); ctx.arc(s * 0.36, 0, s * 0.2, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0.25, 1.35); ctx.stroke();
      }
      ctx.restore();
    }
    DRAWERS.thunder(k, t);
  },

  // 明鏡 (穩健 Ⅹ): 止水 under a full moon, its reflection broken on the water
  // below, lotuses opening and closing, and a koi grown into a golden dragon
  mirror(k, t) {
    const { ctx, c, R } = k;
    const lt = k.still ? 1.4 : t;
    const mr = k.px(11, 3.3);
    const my = c - R - k.px(33, 9.2);
    ctx.globalCompositeOperation = 'lighter';
    // the halo stops short of the canvas edge, or it would be cut off flat
    k.glow(c, my, Math.min(mr * 3.3, my - 1), '226,232,240', 0.34 + 0.05 * Math.sin(lt * 1.2));
    ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createRadialGradient(c - mr * 0.3, my - mr * 0.3, mr * 0.1, c, my, mr);
    g.addColorStop(0, '#fffef5'); g.addColorStop(0.7, '#f1f5f9'); g.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, my, mr, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(148,163,184,.4)';
    for (const [dx, dy, s] of [[0.3, -0.2, 0.2], [-0.35, 0.25, 0.26], [0.2, 0.42, 0.14]]) { ctx.beginPath(); ctx.arc(c + dx * mr, my + dy * mr, s * mr, 0, TAU); ctx.fill(); }
    // the water below: rings spreading, the moon lying on it in slices
    const wy = c + R + k.px(22, 5.2);
    ctx.globalCompositeOperation = 'lighter';
    for (let n = 0; n < 3; n++) {
      const q = (lt * 0.26 + n / 3) % 1;
      ctx.save(); ctx.strokeStyle = `rgba(186,230,253,${(0.5 * (1 - q)).toFixed(3)})`; ctx.lineWidth = k.px(0.9, 0.5);
      ctx.beginPath(); ctx.ellipse(c, wy + k.px(8, 2.2), Math.max(q * k.px(46, 13), 0.5), Math.max(q * k.px(9, 2.6), 0.2), 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
    for (let j = 0; j < 9; j++) {
      const w = mr * (1.05 - Math.abs(j - 3.5) * 0.13) * (1 + 0.22 * Math.sin(lt * 2.4 + j * 1.3));
      ctx.fillStyle = `rgba(241,245,249,${(0.55 - j * 0.04).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(c + Math.sin(lt * 1.7 + j * 0.9) * k.px(2.2, 0.7), wy + j * k.px(2.9, 0.8), Math.max(w, 0.5), k.px(1, 0.4), 0, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // lotuses either side, opening and closing
    const lotus = (x, y, s, open) => {
      ctx.save(); ctx.translate(x, y);
      ctx.fillStyle = 'rgba(34,197,94,.8)'; ctx.beginPath(); ctx.ellipse(0, s * 0.14, s * 0.95, s * 0.22, 0, 0, TAU); ctx.fill();
      for (const [n, col, len] of [[7, 'rgba(244,114,182,.92)', 1], [5, 'rgba(253,226,236,.96)', 0.74]]) {
        for (let p = 0; p < n; p++) {
          ctx.save(); ctx.rotate(-Math.PI / 2 + (p - (n - 1) / 2) * (0.16 + 0.28 * open));
          ctx.fillStyle = col; k.leaf(s * len, s * 0.17, 0.45); ctx.fill(); ctx.restore();
        }
      }
      ctx.restore();
    };
    lotus(c - k.px(30, 10), c + R + k.px(15, 5), k.px(9, 3.2), 0.5 + 0.5 * Math.sin(lt * 0.7));
    lotus(c + k.px(30, 10), c + R + k.px(15, 5), k.px(9, 3.2), 0.5 + 0.5 * Math.sin(lt * 0.7 + 2));
    // the dragon: a long golden body weaving round, bright at the head
    ctx.globalCompositeOperation = 'lighter';
    const hd = -lt * 0.7;
    for (let j = 48; j >= 0; j--) {
      const a = hd + j * 0.052;
      const [x, y] = k.at(a, R + k.px(41, 11.6) + Math.sin(a * 3 + lt * 2.2) * k.px(4.5, 1.3));
      const q = 1 - j / 48;
      k.glow(x, y, k.px(7.4, 2.6) * (0.3 + 0.7 * q), j < 4 ? '255,251,235' : j % 6 === 0 ? '251,146,60' : '253,224,71', (0.22 + 0.62 * q) * k.edge(x, y));
    }
    const [dx, dy] = k.at(hd, R + k.px(41, 11.6) + Math.sin(hd * 3 + lt * 2.2) * k.px(4.5, 1.3));
    k.glow(dx, dy, k.px(13, 4.4), '255,236,170', 0.7 * k.edge(dx, dy));
    k.star4(dx, dy, k.px(11, 3.8), lt, '#fffbeb', 0.95 * k.edge(dx, dy));
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.zen(k, t);
  },

  // 海皇 (擊殺 Ⅹ): 怒濤 with the sea god's trident raised behind the head,
  // charging up to a flare at its points, and water leaping in arcs round it
  poseidon(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 2.95 : t;
    const charge = (lt % 3.4) / 3.4;
    const base = c - R + k.px(5, 1.6);
    const top = c - R - k.px(46, 12.4);
    const w = k.px(16, 5.4);
    const neck = c - R - k.px(25, 6.8);
    const tipC = top + k.px(7, 2.3);
    const tipS = top + k.px(13, 4.3);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 8 * u;
    const gold = ctx.createLinearGradient(c - w, 0, c + w, 0);
    gold.addColorStop(0, '#b45309'); gold.addColorStop(0.3, '#fde68a'); gold.addColorStop(0.5, '#fffbeb'); gold.addColorStop(0.7, '#fde68a'); gold.addColorStop(1, '#b45309');
    ctx.strokeStyle = gold; ctx.fillStyle = gold; ctx.lineWidth = k.px(3.8, 1.4);
    ctx.beginPath(); ctx.moveTo(c, base); ctx.lineTo(c, tipC); ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(c, neck);
      ctx.quadraticCurveTo(c + s * w, neck + k.px(1.5, 0.5), c + s * w, neck - k.px(9, 3));
      ctx.lineTo(c + s * w, tipS); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(c - w * 0.55, neck + k.px(4, 1.3)); ctx.lineTo(c + w * 0.55, neck + k.px(4, 1.3)); ctx.stroke();
    const barb = (x, y, s) => {
      ctx.beginPath(); ctx.moveTo(x, y - s * 1.6); ctx.lineTo(x + s * 0.85, y + s * 0.55); ctx.lineTo(x, y + s * 0.1); ctx.lineTo(x - s * 0.85, y + s * 0.55); ctx.closePath(); ctx.fill();
    };
    barb(c, tipC, k.px(5.4, 1.9)); barb(c - w, tipS, k.px(4.4, 1.6)); barb(c + w, tipS, k.px(4.4, 1.6));
    ctx.restore();
    // the charge: light climbing the shaft, then all three points flaring
    ctx.globalCompositeOperation = 'lighter';
    if (charge < 0.8) k.glow(c, base + (tipC - base) * (charge / 0.8), k.px(9, 3), '103,232,249', 0.8);
    const flare = charge < 0.8 ? 0.15 : Math.sin(((charge - 0.8) / 0.2) * Math.PI);
    for (const [x, y] of [[c, tipC], [c - w, tipS], [c + w, tipS]]) {
      k.glow(x, y - k.px(4, 1), k.px(11, 2.6) * (0.6 + flare), '165,243,252', 0.3 + 0.6 * flare);
      k.star4(x, y - k.px(5, 1.2), k.px(9, 2.3) * (0.5 + flare), lt * 1.5, '#ecfeff', 0.25 + 0.75 * flare);
    }
    // water leaping round the avatar in arcs
    for (let n = 0; n < 4; n++) {
      const q = (lt * 0.42 + n / 4) % 1;
      const a0 = (n * TAU) / 4 + 0.6 + Math.floor(lt * 0.42 + n / 4) * 1.1;
      for (let j = 0; j < 11; j++) {
        const qq = q - j * 0.022;
        if (qq < 0) continue;
        const [x, y] = k.at(a0 + qq * 0.95, R + k.px(9, 3) + Math.sin(qq * Math.PI) * k.px(30, 10));
        k.glow(x, y, k.px(5.2, 1.8) * (1 - j * 0.06), j ? '56,189,248' : '236,254,255', (j ? 0.5 : 0.95) * (1 - j / 11) * Math.sin(qq * Math.PI) ** 0.5 * k.edge(x, y));
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.tide(k, t);
  },

  // 百鬼夜行 (被收頭 Ⅹ): 幽魂 inside a ring of paper lanterns, with a long
  // procession of little spirits filing round the other way
  hyakki(k, t) {
    const { ctx, u, R } = k;
    const lt = k.still ? 1.2 : t;
    const LANTERNS = 9;
    for (let i = 0; i < LANTERNS; i++) {
      const a = (i * TAU) / LANTERNS + lt * 0.22;
      const [x, y] = k.at(a, R + k.px(39, 10.6) + Math.sin(lt * 1.6 + i * 2.2) * k.px(2.2, 0.6));
      const w = k.px(6.4, 2.3);
      const h = k.px(8.2, 2.9);
      const lit = 0.75 + 0.25 * Math.sin(lt * 5 + i * 1.9);
      const edge = k.edge(x, y);
      ctx.globalCompositeOperation = 'lighter';
      k.glow(x, y, h * 2.7, '255,120,40', 0.42 * lit * edge);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(lt * 1.3 + i) * 0.14); ctx.globalAlpha = edge;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h);
      g.addColorStop(0, '#fff3c4'); g.addColorStop(0.45, i % 3 ? '#f97316' : '#ef4444'); g.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, TAU); ctx.fill();
      // its ribs, its two caps and the tassel
      ctx.strokeStyle = 'rgba(69,10,10,.55)'; ctx.lineWidth = Math.max(0.5 * u, 0.3);
      for (const f of [-0.5, 0, 0.5]) {
        const hw = w * Math.sqrt(1 - f * f);
        ctx.beginPath(); ctx.moveTo(-hw, f * h); ctx.lineTo(hw, f * h); ctx.stroke();
      }
      ctx.fillStyle = '#1c1917';
      const cap = Math.max(h * 0.16, 0.5);
      ctx.fillRect(-w * 0.5, -h - cap * 0.6, w, cap); ctx.fillRect(-w * 0.5, h - cap * 0.4, w, cap);
      ctx.strokeStyle = '#fbbf24'; ctx.beginPath(); ctx.moveTo(0, h + cap * 0.6); ctx.lineTo(0, h + cap * 0.6 + h * 0.5); ctx.stroke();
      ctx.restore();
    }
    // the procession: spirits of every colour, one behind another
    ctx.globalCompositeOperation = 'lighter';
    const HUES = ['94,234,212', '196,181,253', '134,239,172', '253,186,116'];
    for (let i = 0; i < 16; i++) {
      const a = -lt * 0.6 + i * 0.21;
      const r = R + k.px(27, 9) + Math.sin(lt * 3 + i * 1.1) * k.px(3, 1);
      k.comet(a, r, { n: 6, step: -0.05, size: i % 3 ? 4.2 : 5.6, rgb: HUES[i % 4], alpha: 0.8 });
    }
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.ghost(k, t);
  },

  // 命運之輪 (神秘頭獎 Ⅹ): 神秘寶藏 on a great wheel of fortune: it spins, slows
  // and stops with a suit under the pointer, which lights up
  fortune(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 2.6 : t;
    const SEG = 12;
    const TURN = 3.2;
    const stride = (TAU * 5) / SEG; // five slices a turn
    const p = (lt % TURN) / TURN;
    const e = Math.min(1, p / 0.62);
    const ease = e < 0.5 ? 4 * e * e * e : 1 - ((-2 * e + 2) ** 3) / 2;
    // at rest a slice sits centred under the pointer at the top
    const rot = (Math.floor(lt / TURN) + ease) * stride - Math.PI / 2 - Math.PI / SEG;
    const rIn = R + k.px(31, 9);
    const rOut = R + k.px(45, 13);
    const rest = p > 0.62 ? Math.min(1, (p - 0.62) / 0.3) : -1; // 0 → 1 while it rests, -1 while it spins
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < SEG; i++) {
      const a0 = rot + (i * TAU) / SEG;
      const a1 = a0 + TAU / SEG;
      ctx.fillStyle = i % 4 === 0 ? 'rgba(161,98,7,.9)' : i % 2 ? 'rgba(88,28,135,.88)' : 'rgba(49,46,129,.88)';
      ctx.beginPath(); ctx.arc(c, c, rOut, a0, a1); ctx.arc(c, c, rIn, a1, a0, true); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(253,224,71,.7)'; ctx.lineWidth = k.px(0.8, 0.45); ctx.stroke();
      // the slice under the pointer, once the wheel has stopped
      const mid = (((a0 + a1) / 2 + Math.PI / 2) % TAU + TAU) % TAU;
      if (rest >= 0 && (mid < 0.01 || mid > TAU - 0.01)) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(253,224,71,${(0.55 * (1 - rest) + 0.15).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(c, c, rOut, a0, a1); ctx.arc(c, c, rIn, a1, a0, true); ctx.closePath(); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      const [sx, sy] = k.at((a0 + a1) / 2, (rIn + rOut) / 2);
      k.suit(i % 4, sx, sy, k.px(3.7, 1.35), i % 4 === 1 || i % 4 === 3 ? '#fb7185' : '#e2e8f0');
      const [px, py] = k.at(a0, rOut);
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(px, py, k.px(1.5, 0.6), 0, TAU); ctx.fill();
    }
    k.ring(rOut, k.px(1.7, 0.75), '#d4a017', '#fbbf24', 5 * u);
    k.ring(rIn, k.px(1, 0.5), 'rgba(212,160,23,.75)');
    // the pointer, ticking against the pegs while the wheel turns
    ctx.save(); ctx.translate(c, c - rOut - k.px(3.5, 0.4)); ctx.rotate(rest < 0 ? Math.sin(rot * SEG) * 0.3 : 0);
    ctx.fillStyle = '#fde047'; ctx.strokeStyle = '#92400e'; ctx.lineWidth = k.px(0.8, 0.4); ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 5 * u;
    const pw = k.px(3.8, 1.1);
    ctx.beginPath(); ctx.moveTo(-pw, -pw * 0.6); ctx.lineTo(pw, -pw * 0.6); ctx.lineTo(0, pw * 2.2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // a win: stars thrown out from under the pointer
    if (rest >= 0 && rest < 1) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * 0.3;
        k.star4(c + Math.cos(a) * rest * k.px(18, 6), c - (rIn + rOut) / 2 + Math.sin(a) * rest * k.px(18, 6) + k.px(4, 1.3), k.px(6, 2.2) * (1 - rest * 0.5), lt * 3 + i, '#fef9c3', 1 - rest);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    DRAWERS.mystery(k, t);
  },

  // 修羅 (復仇 Ⅹ): 復仇之刃 inside a wheel of eight swords. They circle, draw
  // back and thrust out together, and a cross of light is cut through it all
  shura(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.3 : t;
    const cyc = (lt % 3.2) / 3.2;
    const drawn = cyc > 0.8 ? Math.min(1, (cyc - 0.8) / 0.14) : 0; // pulling back before the thrust
    const thrust = cyc < 0.18 ? 1 - cyc / 0.18 : 0; // out at once, then settling
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.9, '127,29,29', 0.34 + 0.22 * thrust);
    // the cross cut: two blades of light through the centre, needle-pointed
    if (cyc < 0.24) {
      const q = cyc / 0.24;
      const len = k.C * 0.5 * Math.min(1, q * 4);
      for (const a of [Math.PI / 4, -Math.PI / 4]) {
        const dx = Math.cos(a) * len;
        const dy = Math.sin(a) * len;
        ctx.fillStyle = `rgba(239,68,68,${(0.6 * (1 - q)).toFixed(3)})`; k.lens(c - dx, c - dy, c + dx, c + dy, k.px(7, 2) * (1 - q * 0.6)); ctx.fill();
        ctx.fillStyle = `rgba(255,241,242,${(1 - q).toFixed(3)})`; k.lens(c - dx, c - dy, c + dx, c + dy, k.px(2.4, 0.7) * (1 - q * 0.6)); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    const SWORDS = 8;
    const len = k.px(27, 7.5);
    const bw = k.px(2.3, 0.75);
    for (let i = 0; i < SWORDS; i++) {
      const a = (i * TAU) / SWORDS + lt * 0.35;
      const r0 = R + k.px(14, 3.9) - drawn * k.px(6, 1.7) + thrust * k.px(9, 2.5) + Math.sin(lt * 2 + i) * k.px(1, 0.3);
      const gx = r0 + len * 0.24; // where the guard sits
      ctx.save(); ctx.translate(c, c); ctx.rotate(a);
      ctx.shadowColor = '#ef4444'; ctx.shadowBlur = (5 + 9 * thrust) * u;
      const g = ctx.createLinearGradient(r0, 0, r0 + len, 0);
      g.addColorStop(0, '#9ca3af'); g.addColorStop(0.5, '#f9fafb'); g.addColorStop(1, '#fecaca');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(gx, -bw); ctx.lineTo(r0 + len * 0.86, -bw * 0.8); ctx.lineTo(r0 + len, 0); ctx.lineTo(r0 + len * 0.86, bw * 0.8); ctx.lineTo(gx, bw); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(127,29,29,.7)'; ctx.lineWidth = Math.max(0.5 * u, 0.3);
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(r0 + len * 0.8, 0); ctx.stroke();
      ctx.fillStyle = '#451a03'; ctx.fillRect(r0, -bw * 0.55, gx - r0, bw * 1.1);
      ctx.fillStyle = '#d97706'; ctx.fillRect(gx - k.px(1, 0.35), -bw * 2.4, k.px(1.9, 0.65), bw * 4.8);
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(r0, 0, bw * 0.9, 0, TAU); ctx.fill();
      ctx.restore();
      if (thrust > 0.3) {
        const [x, y] = k.at(a, r0 + len);
        ctx.globalCompositeOperation = 'lighter';
        k.star4(x, y, k.px(8, 2.3) * thrust, lt * 4 + i, '#fff1f2', thrust * k.edge(x, y));
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    DRAWERS.blade(k, t);
  },

  // 天帝 (冠軍 Ⅹ): 萬王之王 before a sun of crisp rays, two sceptres crossed
  // behind the head, a crimson mantle falling from the shoulders and twelve
  // stars circling
  emperor(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1 : t;
    ctx.globalCompositeOperation = 'lighter';
    const RAYS = 24;
    for (let i = 0; i < RAYS; i++) {
      const a = (i * TAU) / RAYS + lt * 0.12;
      const len = (i % 2 ? k.px(30, 8.4) : k.px(47, 13.1)) * (0.92 + 0.08 * Math.sin(lt * 2.2 + i));
      const half = (TAU / RAYS) * (i % 2 ? 0.2 : 0.28);
      const [x0, y0] = k.at(a - half, R);
      const [x1, y1] = k.at(a + half, R);
      const [x2, y2] = k.at(a, R + len);
      const g = ctx.createLinearGradient((x0 + x1) / 2, (y0 + y1) / 2, x2, y2);
      g.addColorStop(0, 'rgba(253,224,71,.78)'); g.addColorStop(1, 'rgba(245,158,11,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x2, y2); ctx.lineTo(x1, y1); ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // the sceptres: gold rods crossed behind the head, an orb on each
    for (const side of [-1, 1]) {
      const a = -Math.PI / 2 + side * 0.52;
      const [x0, y0] = k.at(a + Math.PI, R + k.px(24, 6.7));
      const [x1, y1] = k.at(a, R + k.px(38, 10.6));
      ctx.save(); ctx.lineCap = 'round'; ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 5 * u;
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#92400e'); g.addColorStop(0.5, '#fde68a'); g.addColorStop(1, '#fffbeb');
      ctx.strokeStyle = g; ctx.lineWidth = k.px(2.8, 0.9);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.fillStyle = side > 0 ? '#60a5fa' : '#f87171'; ctx.strokeStyle = '#fde68a'; ctx.lineWidth = k.px(1, 0.4);
      ctx.beginPath(); ctx.arc(x1, y1, k.px(4.4, 1.3), 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';
      k.star4(x1, y1, k.px(7, 2) * (0.7 + 0.3 * Math.sin(lt * 3 + side)), lt, '#fffbeb', 0.8);
      ctx.globalCompositeOperation = 'source-over';
    }
    // the mantle: a lobe of crimson each side, gold along the hem, ermine spots
    for (const side of [-1, 1]) {
      const A = (q) => Math.PI / 2 + side * (0.1 + q * 1.2);
      const hem = (q, j) => R + k.px(31, 8.7) * (0.55 + 0.45 * Math.sin(q * Math.PI * 0.9 + 0.3)) + Math.sin(lt * 2 + j * 1.3) * k.px(1.4, 0.4);
      ctx.beginPath();
      for (let j = 0; j <= 10; j++) {
        const [x, y] = k.at(A(j / 10), R - u);
        if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      for (let j = 10; j >= 0; j--) {
        const [x, y] = k.at(A(j / 10) + side * 0.08 * (j / 10), hem(j / 10, j));
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createRadialGradient(c, c, R, c, c, R + k.px(32, 9));
      g.addColorStop(0, 'rgba(127,29,29,.96)'); g.addColorStop(0.7, 'rgba(220,38,38,.92)'); g.addColorStop(1, 'rgba(248,113,113,.9)');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = k.px(1.3, 0.5); ctx.stroke();
      for (let j = 1; j <= 9; j += 2) {
        const [x, y] = k.at(A(j / 10) + side * 0.08 * (j / 10), hem(j / 10, j) - k.px(3.6, 1));
        ctx.fillStyle = '#fafaf9'; ctx.beginPath(); ctx.arc(x, y, k.px(1.9, 0.6), 0, TAU); ctx.fill();
        ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(x, y, k.px(0.7, 0.25), 0, TAU); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const [x, y] = k.at((i * TAU) / 12 - lt * 0.2, R + k.px(45, 12.6));
      k.star4(x, y, k.px(4.6, 1.4), lt + i, '#fef9c3', (0.5 + 0.5 * Math.sin(lt * 2.4 + i * 1.7)) * k.edge(x, y));
    }
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.king(k, t);
  },

  // 凱旋 (進錢圈 Ⅹ): 榮耀桂冠 between two banners flying from their poles, with
  // salutes of gold going up from either side in turn and leaves coming down
  triumph(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.9 : t;
    const W = k.px(21, 5.9);
    const H = k.px(13, 3.6);
    for (const side of [-1, 1]) {
      const px = c + side * (R + k.px(21, 5.9));
      const top = c - k.px(40, 11.2);
      const foot = c + k.px(22, 6.2);
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = '#d4a017'; ctx.lineWidth = k.px(1.8, 0.6); ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 3 * u;
      ctx.beginPath(); ctx.moveTo(px, foot); ctx.lineTo(px, top); ctx.stroke();
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(px, top - k.px(1.5, 0.45), k.px(2.2, 0.65), 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      // the banner: a swallow-tail, rippling outward from the pole
      const wave = (s, ph) => Math.sin(lt * 5 - s * 5 + ph) * k.px(2.4, 0.65) * s;
      ctx.beginPath();
      for (let j = 0; j <= 8; j++) { const s = j / 8; ctx.lineTo(px + side * s * W, top + k.px(1, 0.3) + wave(s, side)); }
      ctx.lineTo(px + side * W * 0.72, top + H * 0.5 + wave(0.8, side));
      for (let j = 8; j >= 0; j--) { const s = j / 8; ctx.lineTo(px + side * s * W, top + H + wave(s, side + 0.6)); }
      ctx.closePath();
      const g = ctx.createLinearGradient(px, 0, px + side * W, 0);
      g.addColorStop(0, '#991b1b'); g.addColorStop(0.5, '#ef4444'); g.addColorStop(1, '#b91c1c');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = k.px(1, 0.4); ctx.stroke();
      ctx.restore();
      k.star4(px + side * W * 0.36, top + H * 0.5 + wave(0.36, side), k.px(4.4, 1.3), 0.6, '#fde047', 0.95);
    }
    // the salutes: sparks thrown up and inward from low on each side, by turns
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      const q = ((lt + (side > 0 ? 1.4 : 0)) % 2.8) / 2.8;
      if (q > 0.6) continue;
      const p = q / 0.6;
      const ox = c + side * (R + k.px(26, 7.3));
      const oy = c + k.px(36, 10);
      for (let i = 0; i < 11; i++) {
        const ang = -Math.PI / 2 - side * (0.15 + i * 0.075);
        const speed = k.px(52, 14.5) * (0.6 + ((i * 7) % 5) * 0.1);
        for (let tr = 0; tr < 4; tr++) {
          const pp = Math.max(0, p - tr * 0.035);
          const x = ox + Math.cos(ang) * speed * pp;
          const y = oy + Math.sin(ang) * speed * pp + pp * pp * k.px(34, 9.5);
          if (k.off(x, y)) k.glow(x, y, k.px(3.4, 1) * (1 - tr * 0.2), tr ? '251,191,36' : '255,251,235', (1 - p) * (tr ? 0.5 / tr : 1) * k.edge(x, y));
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.laurel(k, t);
    // laurel leaves coming down in front
    ctx.globalCompositeOperation = 'source-over';
    for (const p of k.parts(22, 0.3, () => ({ x: c + rnd(-48, 48) * u, y: c - rnd(44, 50) * u, vy: rnd(0.35, 0.7) * u, sway: rnd(TAU), rot: rnd(TAU), gold: Math.random() < 0.35, life: 1 }), 'triumphLeaves')) {
      p.y += p.vy; p.rot += 0.04; p.life -= 0.0045;
      const x = p.x + Math.sin(lt * 1.5 + p.sway) * 5 * u;
      if (!k.off(x, p.y)) continue;
      ctx.save(); ctx.translate(x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.gold ? `rgba(250,204,21,${(0.9 * Math.min(1, p.life * 3) * k.edge(x, p.y)).toFixed(3)})` : `rgba(74,222,128,${(0.85 * Math.min(1, p.life * 3) * k.edge(x, p.y)).toFixed(3)})`;
      k.leaf(k.px(6.5, 2), k.px(1.9, 0.6), 0.45); ctx.fill(); ctx.restore();
    }
  },

  // 不死鳥 (rebuy 後進錢圈 Ⅹ): 浴火鳳凰 with a second, far wider pair of wings
  // beating slowly, five long tail plumes with an eye of flame on each, and
  // every few seconds the whole bird flaring as it is reborn
  immortal(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.8 : t;
    const flap = Math.sin(lt * 1.6);
    const cyc = (lt % 5) / 5;
    const reborn = cyc < 0.16 ? 1 - cyc / 0.16 : 0;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.95, '255,170,40', 0.22 + 0.06 * Math.sin(lt * 3) + 0.25 * reborn);
    if (!k.still && cyc < 0.2) {
      const q = cyc / 0.2;
      k.ring(R + q * k.px(44, 12.3), k.px(3 * (1 - q) + 0.6, 0.6), `rgba(255,214,120,${(0.8 * (1 - q)).toFixed(3)})`, '#fbbf24', 10 * u);
    }
    ctx.globalCompositeOperation = 'source-over';
    // a feather of flame: pale at the root, gold, red at the tip
    const feather = (x, y, dir, len, hw) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(dir);
      const g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, 'rgba(255,247,214,.96)'); g.addColorStop(0.45, 'rgba(251,191,36,.94)'); g.addColorStop(0.8, 'rgba(249,115,22,.85)'); g.addColorStop(1, 'rgba(220,38,38,0)');
      ctx.fillStyle = g; k.leaf(len, hw, 0.36); ctx.fill();
      ctx.strokeStyle = 'rgba(255,251,235,.7)'; ctx.lineWidth = Math.max(0.5 * u, 0.3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.72, 0); ctx.stroke();
      ctx.restore();
    };
    for (const side of [-1, 1]) {
      for (let i = 8; i >= 0; i--) {
        const q = i / 8; // 0 the lowest feather → 1 the highest
        // roots close together on the side of the ring, the feathers fanning from
        // straight out to nearly straight up: a wing, not a mane
        const rootA = 0.3 - q * 0.75;
        const dir = 0.12 - q * 1.2 + flap * 0.12 * (0.4 + q);
        const [x, y] = k.at(side > 0 ? rootA : Math.PI - rootA, R - u);
        feather(x, y, side > 0 ? dir : Math.PI - dir, k.px(49, 13.7) * (0.5 + 0.5 * Math.sin(q * Math.PI * 0.9 + 0.2)) * (1 + 0.06 * reborn), k.px(6.2, 1.75));
      }
    }
    // the tail: five long plumes swaying, an eye near the end of each
    for (let j = 0; j < 5; j++) {
      const off = j - 2;
      const dir = Math.PI / 2 + off * 0.3 + Math.sin(lt * 1.4 + j) * 0.12;
      const len = k.px(46, 12.9) * (1 - Math.abs(off) * 0.11);
      const [x, y] = k.at(Math.PI / 2 + off * 0.2, R - u);
      feather(x, y, dir, len, k.px(4.6, 1.3));
      const ex = x + Math.cos(dir) * len * 0.74;
      const ey = y + Math.sin(dir) * len * 0.74;
      ctx.fillStyle = `rgba(254,240,138,${k.edge(ex, ey).toFixed(3)})`; ctx.beginPath(); ctx.arc(ex, ey, k.px(3.4, 1), 0, TAU); ctx.fill();
      ctx.fillStyle = `rgba(13,148,136,${k.edge(ex, ey).toFixed(3)})`; ctx.beginPath(); ctx.arc(ex, ey, k.px(1.9, 0.55), 0, TAU); ctx.fill();
      ctx.fillStyle = `rgba(127,29,29,${k.edge(ex, ey).toFixed(3)})`; ctx.beginPath(); ctx.arc(ex, ey, k.px(0.8, 0.25), 0, TAU); ctx.fill();
    }
    DRAWERS.firebird(k, t);
    // sparks of gold going up in front
    ctx.globalCompositeOperation = 'lighter';
    for (const p of k.parts(40, 0.6, () => ({ x: c + rnd(-46, 46) * u, y: c + rnd(10, 46) * u, vx: rnd(-0.2, 0.2) * u, vy: -rnd(0.6, 1.5) * u, life: 1, d: rnd(0.012, 0.022) }), 'immortalSparks')) {
      p.x += p.vx; p.y += p.vy; p.life -= p.d;
      if (k.off(p.x, p.y)) k.glow(p.x, p.y, k.px(2.6, 0.9), p.life > 0.6 ? '255,251,235' : '251,191,36', p.life * k.edge(p.x, p.y));
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 超載核心 (rebuy 次數 Ⅹ): 無限充能 inside three rings of a reactor turning
  // against each other, a beam through the core above and below, everything
  // running from cold blue to red-hot as the charge builds, then let go
  overload(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1.9 : t;
    const charge = (lt % 2.2) / 2.2;
    const hot = charge ** 3;
    const tint = (a) => `rgba(${Math.round(34 + 221 * hot)},${Math.round(211 - 100 * hot)},${Math.round(238 - 200 * hot)},${a.toFixed(3)})`;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.95, hot > 0.5 ? '249,115,22' : '34,211,238', 0.14 + 0.2 * hot);
    for (const dir of [-1, 1]) {
      const len = k.px(48, 13.4);
      const w = k.px(6, 1.7) * (0.55 + 0.9 * hot) * (1 + 0.15 * Math.sin(lt * 31));
      const y0 = c + dir * R;
      for (const [ww, style] of [[w, tint(0.6)], [w * 0.35, `rgba(255,255,255,${(0.5 + 0.4 * hot).toFixed(3)})`]]) {
        const g = ctx.createLinearGradient(c, y0, c, y0 + dir * len);
        g.addColorStop(0, style); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(c - ww, Math.min(y0, y0 + dir * len), ww * 2, len);
      }
    }
    // the rings: segments with gaps, each turning its own way, faster as it heats
    const RINGS = [[k.px(30, 8.4), 6, 0.9], [k.px(38, 10.6), 8, -1.3], [k.px(46, 12.9), 10, 1.8]];
    RINGS.forEach(([dr, n, speed], ri) => {
      const r = R + dr + (k.still ? 0 : Math.sin(lt * 61 + ri * 2) * hot * hot * 1.2 * u);
      const rot = lt * speed * (1 + 1.6 * hot) + ri;
      ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = k.px(2.3 - ri * 0.3, 0.75); ctx.strokeStyle = tint(0.92); ctx.shadowColor = tint(1); ctx.shadowBlur = (5 + 7 * hot) * u;
      for (let i = 0; i < n; i++) {
        const a0 = rot + (i * TAU) / n;
        ctx.beginPath(); ctx.arc(c, c, r, a0, a0 + (TAU / n) * 0.62); ctx.stroke();
      }
      ctx.restore();
      // a bead riding each ring
      const [bx, by] = k.at(-rot * 1.4, r);
      k.glow(bx, by, k.px(5.5, 1.6), '255,255,255', 0.85 * k.edge(bx, by));
    });
    // arcing between the rings once it runs hot
    if (hot > 0.35) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = k.px(1.1, 0.5); ctx.strokeStyle = `rgba(255,237,213,${Math.min(1, hot * 1.4).toFixed(3)})`; ctx.shadowColor = '#fb923c'; ctx.shadowBlur = 6 * u;
      for (let b = 0; b < 4; b++) {
        const a = rnd(TAU);
        ctx.beginPath();
        for (let j = 0; j <= 5; j++) {
          const [x, y] = k.at(a + rnd(-0.07, 0.07), R + k.px(30, 8.4) + (j / 5) * k.px(16, 4.5));
          if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    // warning lights at the four corners of the core
    for (let i = 0; i < 4; i++) {
      const [x, y] = k.at(Math.PI / 4 + (i * TAU) / 4, R + k.px(22, 6.2));
      k.glow(x, y, k.px(5, 1.5), '248,113,113', hot > 0.45 ? 0.9 * Math.abs(Math.sin(lt * 14)) : 0.12);
    }
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.reload(k, t);
  },

  // 六翼 (亞軍 Ⅹ): 銀之翼 with two more pairs of wings, one raised and one swept
  // down, a ring of moonlight behind them and a halo over the head
  seraph(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.7 : t;
    const beat = Math.sin(lt * 1.3);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.95, '186,200,255', 0.2 + 0.04 * beat);
    // a crescent of moonlight behind them, turning slowly
    const mr = R + k.px(46, 12.9);
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(224,231,255,.85)'; ctx.shadowColor = '#c7d2fe'; ctx.shadowBlur = 6 * u;
    for (let j = 0; j < 14; j++) {
      const a = -Math.PI * 0.95 + lt * 0.1 + j * 0.09;
      ctx.lineWidth = k.px(3.2, 0.9) * Math.sin(((j + 0.5) / 14) * Math.PI);
      ctx.beginPath(); ctx.arc(c, c, mr, a, a + 0.1); ctx.stroke();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    // a wing: seven feathers fanned about `baseA` (given for the right side)
    const wing = (side, baseA, spread, len, lift) => {
      for (let i = 6; i >= 0; i--) {
        const q = i / 6;
        const rootA = baseA + (q - 0.5) * 0.5;
        const dir = baseA + (q - 0.5) * spread + lift;
        const [x, y] = k.at(side > 0 ? rootA : Math.PI - rootA, R - u);
        const L = len * (0.62 + 0.38 * Math.sin((1 - q) * Math.PI * 0.8 + 0.35));
        ctx.save(); ctx.translate(x, y); ctx.rotate(side > 0 ? dir : Math.PI - dir);
        const g = ctx.createLinearGradient(0, 0, L, 0);
        g.addColorStop(0, 'rgba(255,255,255,.97)'); g.addColorStop(0.6, 'rgba(199,210,254,.92)'); g.addColorStop(1, 'rgba(129,140,248,0)');
        ctx.fillStyle = g; ctx.shadowColor = '#a5b4fc'; ctx.shadowBlur = 5 * u;
        k.leaf(L, k.px(5.2, 1.5), 0.4); ctx.fill();
        ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = Math.max(0.5 * u, 0.3);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L * 0.78, 0); ctx.stroke();
        ctx.restore();
      }
    };
    for (const side of [-1, 1]) {
      wing(side, -1.02, 0.95, k.px(44, 12.3), -0.1 * beat);
      wing(side, 0.88, 0.85, k.px(38, 10.6), 0.1 * beat);
    }
    DRAWERS.silverwing(k, t);
    // the halo over the head, in front
    ctx.globalCompositeOperation = 'lighter';
    ctx.save(); ctx.strokeStyle = 'rgba(254,249,195,.95)'; ctx.lineWidth = k.px(1.8, 0.6); ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 8 * u;
    ctx.beginPath(); ctx.ellipse(c, c - R - k.px(9, 2.5) + Math.sin(lt * 1.3) * k.px(1, 0.3), k.px(15, 4.2), k.px(4, 1.1), 0, 0, TAU); ctx.stroke(); ctx.restore();
    // motes of light drifting up
    for (const p of k.parts(28, 0.4, () => ({ x: c + rnd(-46, 46) * u, y: c + rnd(-10, 46) * u, vy: -rnd(0.25, 0.6) * u, ph: rnd(TAU), life: 1, d: rnd(0.008, 0.016) }), 'seraphMotes')) {
      p.y += p.vy; p.life -= p.d;
      if (k.off(p.x, p.y)) k.star4(p.x, p.y, k.px(3.6, 1.1), lt + p.ph, '#eef2ff', Math.sin(Math.min(1, p.life) * Math.PI) * k.edge(p.x, p.y));
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 海市蜃樓 (泡沫 Ⅹ): 泡沫幻境 under a castle in the air: it wavers like heat
  // haze over its own upside-down double, between two pieces of rainbow, with
  // three great bubbles drifting round
  mirage(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1 : t;
    const W = k.px(80, 22);
    const H = k.px(26, 7.2);
    const baseY = c - R - k.px(16, 4.4);
    // the skyline, left to right (-1 … 1) → height (0 … 1.25): a keep with a spire, two towers a side, walls between
    const profile = (x) => {
      const a = Math.abs(x);
      if (a < 0.12) return 1 + ((0.12 - a) / 0.12) * 0.25;
      if (a < 0.3) return 0.5;
      if (a < 0.44) return 0.8 + Math.max(0, 0.07 - Math.abs(a - 0.37)) * 2.6;
      if (a < 0.7) return 0.4;
      if (a < 0.84) return 0.62 + Math.max(0, 0.07 - Math.abs(a - 0.77)) * 2.6;
      return 0.25 * Math.max(0, (1 - a) / 0.16);
    };
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, baseY - H * 0.4, W * 0.62, '186,230,253', 0.16);
    const COLS = 30;
    const cw = W / COLS;
    for (let i = 0; i < COLS; i++) {
      const xn = (i + 0.5) / COLS * 2 - 1;
      const battlement = Math.abs(xn) > 0.12 && i % 2 ? 0.05 : 0;
      const h = (profile(xn) + battlement) * H;
      const x = c + xn * W * 0.5 - cw / 2 + Math.sin(lt * 2.6 + i * 0.55) * k.px(0.9, 0.25);
      const sway = Math.sin(lt * 1.9 + i * 0.4) * k.px(1.1, 0.3);
      const g = ctx.createLinearGradient(0, baseY, 0, baseY - h);
      g.addColorStop(0, 'rgba(165,243,252,.35)'); g.addColorStop(0.5, 'rgba(216,180,254,.7)'); g.addColorStop(1, 'rgba(255,255,255,.92)');
      ctx.fillStyle = g; ctx.fillRect(x, baseY - h + sway, cw * 1.08, h);
      // its double, hanging upside down beneath, fainter
      const g2 = ctx.createLinearGradient(0, baseY, 0, baseY + h * 0.45);
      g2.addColorStop(0, 'rgba(186,230,253,.3)'); g2.addColorStop(1, 'rgba(186,230,253,0)');
      ctx.fillStyle = g2; ctx.fillRect(x - sway, baseY, cw * 1.08, h * 0.45);
    }
    // lit windows
    for (const [wx, wy, ph] of [[0, 0.7, 0], [-0.37, 0.5, 1.3], [0.37, 0.52, 2.1], [-0.77, 0.36, 3.2], [0.77, 0.38, 4]]) {
      k.glow(c + wx * W * 0.5, baseY - wy * H, k.px(2.6, 0.75), '254,240,138', 0.5 + 0.5 * Math.sin(lt * 2.2 + ph));
    }
    // two pieces of rainbow, low on each side
    const BOW = ['248,113,113', '251,191,36', '163,230,53', '56,189,248', '167,139,250'];
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = k.px(1.9, 0.55);
    for (const side of [-1, 1]) {
      BOW.forEach((rgb, n) => {
        ctx.strokeStyle = `rgba(${rgb},${(0.7 + 0.2 * Math.sin(lt * 1.6 + n + side)).toFixed(3)})`;
        const a0 = Math.PI / 2 + side * 0.55;
        ctx.beginPath(); ctx.arc(c, c, R + k.px(33, 9.2) + n * k.px(2, 0.58), Math.min(a0, a0 + side * 0.95), Math.max(a0, a0 + side * 0.95)); ctx.stroke();
      });
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.foam(k, t);
    ctx.globalCompositeOperation = 'source-over';
    // three great bubbles in front, each with its rim of colours and a window of light
    for (let i = 0; i < 3; i++) {
      const a = lt * 0.28 + (i * TAU) / 3 + 0.9;
      const [x, y] = k.at(a, R + k.px(30, 8.4) + Math.sin(lt * 1.1 + i * 2) * k.px(3, 0.8));
      const r = k.px(9.5, 2.7) * (1 + 0.05 * Math.sin(lt * 3 + i));
      const edge = k.edge(x, y);
      ctx.save(); ctx.globalAlpha = edge;
      const fill = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      fill.addColorStop(0, 'rgba(255,255,255,.28)'); fill.addColorStop(0.7, 'rgba(186,230,253,.08)'); fill.addColorStop(1, 'rgba(216,180,254,.3)');
      ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      rim.addColorStop(0, '#f9a8d4'); rim.addColorStop(0.5, '#a5f3fc'); rim.addColorStop(1, '#fde68a');
      ctx.strokeStyle = rim; ctx.lineWidth = k.px(1.3, 0.45); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.12, -0.6, 0, TAU); ctx.fill();
      ctx.restore();
    }
  },

  // 颶風眼 (最先出局 Ⅹ): 疾風 as the eye of a storm seen from above: three bands
  // of cloud wound round it, turning, wreckage carried round and lightning
  // going off inside the cloud
  cyclone(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1 : t;
    const spin = lt * 0.85;
    ctx.globalCompositeOperation = 'source-over';
    for (let band = 0; band < 3; band++) {
      // lightning inside this band, now and then
      const bolt = Math.max(0, Math.sin(lt * 2.1 + band * 2.4)) ** 24;
      for (let j = 0; j < 36; j++) {
        const q = j / 35; // 0 at the eye wall → 1 out at the rim
        const [x, y] = k.at(spin + (band * TAU) / 3 - q * 2.5, R + k.px(4, 1.1) + q * k.px(40, 11.2));
        const s = k.px(13.5, 3.8) * (1 - q * 0.5);
        const edge = k.edge(x, y);
        const g = ctx.createRadialGradient(x, y, 0, x, y, s);
        g.addColorStop(0, `rgba(241,245,249,${(0.6 * (1 - q * 0.5) * edge).toFixed(3)})`); g.addColorStop(0.5, `rgba(203,213,225,${(0.38 * (1 - q * 0.5) * edge).toFixed(3)})`); g.addColorStop(1, 'rgba(148,163,184,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill();
        if (bolt > 0.05 && j > 8 && j < 21) {
          ctx.globalCompositeOperation = 'lighter';
          k.glow(x, y, s * 1.2, '165,180,252', 0.6 * bolt * edge);
          ctx.globalCompositeOperation = 'source-over';
        }
      }
    }
    // the wind you can see: thin arcs racing round, the inner ones fastest
    ctx.globalCompositeOperation = 'lighter';
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = k.px(0.9, 0.4);
    for (let i = 0; i < 14; i++) {
      const a = lt * (2.4 - i * 0.09) + i * 1.7;
      ctx.strokeStyle = `rgba(241,245,249,${(0.22 + 0.2 * Math.sin(lt * 3 + i)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(c, c, R + k.px(7, 2) + i * k.px(2.9, 0.8), a, a + 0.5 + (i % 3) * 0.15); ctx.stroke();
    }
    ctx.restore();
    // the eye wall: a bright rim of cloud right round the eye
    k.ring(R + k.px(3.5, 1), k.px(4.5, 1.3), 'rgba(241,245,249,.42)', '#e2e8f0', 8 * u);
    ctx.globalCompositeOperation = 'source-over';
    // wreckage carried round, faster the nearer the eye
    for (const p of k.parts(34, 0.5, () => ({ a: rnd(TAU), r: R + rnd(8, 42) * u, rot: rnd(TAU), plank: Math.random() < 0.5, life: 1, d: rnd(0.004, 0.009) }), 'cycloneWreck')) {
      const near = 1 - Math.min(1, (p.r - R) / (44 * u));
      p.a += 0.035 + 0.05 * near; p.rot += 0.13; p.life -= p.d;
      const [x, y] = k.at(p.a, p.r);
      const alpha = Math.sin(Math.min(1, p.life) * Math.PI) * k.edge(x, y);
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); ctx.globalAlpha = alpha;
      if (p.plank) { ctx.fillStyle = '#a16207'; ctx.fillRect(-k.px(2.6, 0.8), -k.px(0.7, 0.25), k.px(5.2, 1.6), k.px(1.4, 0.5)); } else { ctx.fillStyle = '#4ade80'; k.leaf(k.px(5, 1.5), k.px(1.5, 0.5), 0.45); ctx.fill(); }
      ctx.restore();
    }
    DRAWERS.gale(k, t);
  },

  // 虛空之眼 (逆轉拿下 Ⅹ): 深淵暗影 with a great eye opened over the head,
  // looking from side to side and blinking, its light falling in rays, and
  // smaller eyes opening and closing in the dark round it
  voideye(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1.2 : t;
    // the lids part and close: mostly open, a quick blink every few seconds
    const lids = (ph) => {
      const p = (lt + ph) % 4.6;
      return p < 0.12 ? 1 - p / 0.12 : p < 0.26 ? (p - 0.12) / 0.14 : 1;
    };
    // an eye of half-width `w` at (x, y): `open` 0 … 1, `look` -1 … 1 across it
    const eye = (x, y, w, open, look, rot) => {
      const h = w * 0.4 * open;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      const shape = () => {
        ctx.beginPath(); ctx.moveTo(-w, 0); ctx.quadraticCurveTo(0, -h * 2, w, 0); ctx.quadraticCurveTo(0, h * 2, -w, 0); ctx.closePath();
      };
      ctx.shadowColor = '#e879f9'; ctx.shadowBlur = w * 0.55;
      shape(); ctx.fillStyle = 'rgba(12,4,30,.96)'; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.save(); shape(); ctx.clip();
      const ir = w * 0.42;
      const ix = look * w * 0.3;
      const g = ctx.createRadialGradient(ix, 0, ir * 0.15, ix, 0, ir);
      g.addColorStop(0, '#fdf4ff'); g.addColorStop(0.35, '#e879f9'); g.addColorStop(0.8, '#7e22ce'); g.addColorStop(1, '#2e1065');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ix, 0, ir, 0, TAU); ctx.fill();
      ctx.fillStyle = '#05010d'; ctx.beginPath(); ctx.ellipse(ix, 0, ir * 0.17, ir * 0.84, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.beginPath(); ctx.arc(ix - ir * 0.32, -ir * 0.3, ir * 0.14, 0, TAU); ctx.fill();
      ctx.restore();
      shape(); ctx.strokeStyle = 'rgba(240,171,252,.95)'; ctx.lineWidth = Math.max(w * 0.07, 0.5); ctx.stroke();
      ctx.restore();
    };
    const ex = c;
    const ey = c - R - k.px(29, 8.1);
    const ew = k.px(27, 7.5);
    const open = lids(0);
    // its light, behind everything: rays fanning down past the head
    ctx.globalCompositeOperation = 'lighter';
    k.glow(ex, ey, ew * 1.5, '232,121,249', 0.3 * open);
    for (let i = -3; i <= 3; i++) {
      const a = Math.PI / 2 + i * 0.3 + Math.sin(lt * 0.8) * 0.12;
      const len = k.px(70, 19.6);
      const g = ctx.createLinearGradient(ex, ey, ex + Math.cos(a) * len, ey + Math.sin(a) * len);
      g.addColorStop(0, `rgba(232,121,249,${(0.3 * open).toFixed(3)})`); g.addColorStop(1, 'rgba(232,121,249,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.arc(ex, ey, len, a - 0.06, a + 0.06); ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.abyss(k, t);
    ctx.globalCompositeOperation = 'source-over';
    // the eyes themselves, in front of the shadow
    [0.5, 1.2, 1.94, 2.64, -0.35, 3.49].forEach((a, i) => {
      const [x, y] = k.at(a, R + k.px(38, 10.6));
      ctx.save(); ctx.globalAlpha = k.edge(x, y);
      eye(x, y, k.px(7.2, 2), lids(i * 1.37 + 0.8), Math.sin(lt * 1.1 + i * 2), a + Math.PI / 2);
      ctx.restore();
    });
    eye(ex, ey, ew, open, Math.sin(lt * 0.8), 0);
  },

  // ── 十階框, the last nine ──

  // 冰火太極 (大牌對決 Ⅹ): 冰火對決 in front of a great taiji turning slowly: a
  // fish of fire and a fish of ice, each carrying the other's eye, the eight
  // trigrams round its rim, and two spirits chasing each other round the ring
  taiji(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.9 : t;
    const RD = R + k.px(45, 12.6);
    const turn = lt * 0.3;
    ctx.globalCompositeOperation = 'source-over';
    // one fish: half the disc, less the round belly of the other, plus its own head
    const fish = (rot, near, far) => {
      ctx.save(); ctx.translate(c, c); ctx.rotate(rot);
      ctx.beginPath();
      ctx.arc(0, 0, RD, -Math.PI / 2, Math.PI / 2);
      ctx.arc(0, RD / 2, RD / 2, Math.PI / 2, -Math.PI / 2, true);
      ctx.arc(0, -RD / 2, RD / 2, Math.PI / 2, -Math.PI / 2);
      ctx.closePath();
      const g = ctx.createRadialGradient(0, 0, R, 0, 0, RD);
      g.addColorStop(0, near); g.addColorStop(1, far);
      ctx.fillStyle = g; ctx.fill(); ctx.restore();
    };
    fish(turn, 'rgba(253,186,116,.66)', 'rgba(153,27,27,.6)');
    fish(turn + Math.PI, 'rgba(186,230,253,.66)', 'rgba(7,89,133,.6)');
    // the line between them, and the rim
    ctx.save(); ctx.translate(c, c); ctx.rotate(turn);
    ctx.strokeStyle = 'rgba(254,249,195,.5)'; ctx.lineWidth = k.px(1, 0.4);
    ctx.beginPath(); ctx.arc(0, RD / 2, RD / 2, Math.PI / 2, -Math.PI / 2, true); ctx.arc(0, -RD / 2, RD / 2, Math.PI / 2, -Math.PI / 2); ctx.stroke();
    ctx.restore();
    k.ring(RD, k.px(1.3, 0.45), 'rgba(254,249,195,.6)', '#fde68a', 5 * u);
    // the eight trigrams, going round the other way, lighting up one after another
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'butt'; ctx.lineWidth = k.px(1.7, 0.48);
    const half = k.px(6.5, 1.8);
    [7, 6, 5, 4, 0, 1, 2, 3].forEach((bits, i) => {
      const a = -lt * 0.18 + (i * TAU) / 8;
      ctx.save(); ctx.translate(c, c); ctx.rotate(a);
      ctx.strokeStyle = `rgba(254,249,195,${(0.4 + 0.5 * Math.max(0, Math.sin(lt * 1.6 - (i * TAU) / 8))).toFixed(3)})`;
      ctx.beginPath();
      for (let j = 0; j < 3; j++) {
        const x = R + k.px(33, 9.2) + j * k.px(3.8, 1.06);
        if ((bits >> j) & 1) { ctx.moveTo(x, -half); ctx.lineTo(x, half); } else {
          ctx.moveTo(x, -half); ctx.lineTo(x, -half * 0.24); ctx.moveTo(x, half * 0.24); ctx.lineTo(x, half);
        }
      }
      ctx.stroke(); ctx.restore();
    });
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.clash(k, t);
    // the two spirits, fire and ice, always opposite
    ctx.globalCompositeOperation = 'lighter';
    const orbit = R + k.px(30, 8.4);
    k.comet(lt * 1.5, orbit, { n: 22, step: 0.07, size: 9, rgb: '255,110,30', head: '255,244,214', alpha: 0.8 });
    k.comet(lt * 1.5 + Math.PI, orbit, { n: 22, step: 0.07, size: 9, rgb: '56,189,248', head: '240,249,255', alpha: 0.8 });
    // each fish carries the other's eye
    for (const [a, rgb, core] of [[turn - Math.PI / 2, '125,211,252', '#f0f9ff'], [turn + Math.PI / 2, '251,146,60', '#fff7ed']]) {
      const [x, y] = k.at(a, R + k.px(22, 6.2));
      const r = k.px(5.5, 1.55) * (1 + 0.08 * Math.sin(lt * 3 + a));
      ctx.globalCompositeOperation = 'lighter';
      k.glow(x, y, r * 2.6, rgb, 0.6);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.fillStyle = `rgb(${rgb})`; ctx.shadowColor = `rgb(${rgb})`; ctx.shadowBlur = 8 * u;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = core; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.5, 0, TAU); ctx.fill(); ctx.restore();
    }
  },

  // 血色王冠 (悲劇英雄 Ⅹ): 荊棘薔薇 under a crown of crimson, long spines standing
  // out behind it like a dark sun, a ring of red going out with every
  // heartbeat, and drops falling on either side
  bloodcrown(k, t) {
    const { ctx, c, u, R, D } = k;
    // the same heartbeat as the briars
    const hb = (t * 0.85) % 1;
    const beat = hb < 0.16 ? Math.sin((hb / 0.16) * Math.PI) : hb > 0.24 && hb < 0.42 ? 0.7 * Math.sin(((hb - 0.24) / 0.18) * Math.PI) : 0;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.95, '136,19,55', 0.2 + 0.16 * beat);
    if (!k.still && hb < 0.7) {
      const q = hb / 0.7;
      k.ring(R + q * k.px(47, 13.2), k.px(2.6 * (1 - q) + 0.5, 0.5), `rgba(244,63,94,${(0.7 * (1 - q) ** 1.5).toFixed(3)})`, '#e11d48', 8 * u);
    }
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R + k.px(30, 8.4), k.px(0.9, 0.4), 'rgba(251,113,133,.45)');
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) * TAU) / N;
      const long = i % 2 === 0;
      const len = k.px(long ? 46 : 30, long ? 12.9 : 8.4) + beat * k.px(3, 0.84);
      const hw = k.px(long ? 4.6 : 3.6, long ? 1.28 : 1);
      const [bx, by] = k.at(a, R);
      const [tx, ty] = k.at(a, R + len);
      const g = ctx.createLinearGradient(bx, by, tx, ty); g.addColorStop(0, '#450a0a'); g.addColorStop(0.55, '#9f1239'); g.addColorStop(1, '#fecdd3');
      ctx.save(); ctx.fillStyle = g; ctx.shadowColor = '#e11d48'; ctx.shadowBlur = (6 + 6 * beat) * u;
      ctx.beginPath(); ctx.moveTo(bx - Math.sin(a) * hw, by + Math.cos(a) * hw); ctx.lineTo(tx, ty); ctx.lineTo(bx + Math.sin(a) * hw, by - Math.cos(a) * hw); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(254,205,211,.5)'; ctx.lineWidth = k.px(0.6, 0.35);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
    }
    DRAWERS.thorn(k, t);
    ctx.globalCompositeOperation = 'source-over';
    // a glint on the point of every short spine
    for (let i = 1; i < N; i += 2) {
      const [x, y] = k.at(((i + 0.5) * TAU) / N, R + k.px(30, 8.4));
      k.star4(x, y, k.px(5, 1.4), t + i, '#fecdd3', Math.max(0, Math.sin(t * 2.2 + i * 1.9)));
    }
    // drops of crimson falling down either side, never across the face
    for (const p of k.parts(7, 0.07, () => ({ x: c + (Math.random() < 0.5 ? -1 : 1) * (R + rnd(8, 40) * u), y: c - R * rnd(0.1, 1.2), vy: 0.15 * u, life: 1 }), 'crownDrops')) {
      p.vy += 0.03 * u; p.y += p.vy; p.life -= 0.011;
      if (p.y > c + R * 1.95) p.life = 0;
      const s = k.px(2.4, 0.67);
      ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 5)) * k.edge(p.x, p.y); ctx.fillStyle = '#e11d48'; ctx.shadowColor = '#fb7185'; ctx.shadowBlur = 4 * u;
      ctx.beginPath(); ctx.moveTo(p.x, p.y - s * 2.6); ctx.quadraticCurveTo(p.x + s * 1.5, p.y + s * 0.2, p.x, p.y + s); ctx.quadraticCurveTo(p.x - s * 1.5, p.y + s * 0.2, p.x, p.y - s * 2.6); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(p.x - s * 0.3, p.y, s * 0.28, 0, TAU); ctx.fill(); ctx.restore();
    }
    // the crown, resting on the briars
    const cw = 40 * u;
    const cy = c - D / 2 - 5 * u + (k.still ? 0 : Math.sin(t * 1.6) * 1.2 * u);
    k.crown(cy, cw, ['#ffe4e6', '#e11d48', '#4c0519'], '#fcd34d');
    k.star4(c, cy + 2 * u - Math.max(cw, 11) * 0.62, k.px(7, 1.96), t * 1.5, '#ffffff', 0.5 + 0.5 * Math.sin(t * 3.1));
  },

  // 四神 (四條 Ⅹ): 四象, its four suits guarded by the four gods — 青龍, 朱雀, 白虎,
  // 玄武 — each on its seal in its own colour, going round the other way, a
  // square of light joining them
  fourgods(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.9 : t;
    // the flash of 四條, every three seconds
    const cyc = k.still ? 0.5 : (t / 3) % 1;
    const flash = cyc < 0.2 ? 1 - cyc / 0.2 : 0;
    const turn = Math.PI / 4 - lt * 0.2;
    const orbit = R + k.px(34.5, 9.7);
    const GODS = [['34,211,238', '#67e8f9'], ['249,115,22', '#fb923c'], ['226,232,240', '#f8fafc'], ['52,211,153', '#6ee7b7']];
    const pos = GODS.map((g, i) => k.at(turn + (i * TAU) / 4, orbit));
    ctx.globalCompositeOperation = 'lighter';
    const far = R + k.px(50, 14);
    GODS.forEach(([rgb], i) => {
      const a = turn + (i * TAU) / 4;
      // its light, a wedge from the ring to the edge
      const g = ctx.createRadialGradient(c, c, R, c, c, far);
      g.addColorStop(0, `rgba(${rgb},${(0.3 + 0.25 * flash).toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, far, a - 0.24, a + 0.24); ctx.closePath(); ctx.fill();
      k.glow(pos[i][0], pos[i][1], k.px(20, 5.6), rgb, 0.3 + 0.3 * flash);
    });
    ctx.save(); ctx.lineWidth = k.px(1.3, 0.45); ctx.lineCap = 'round';
    GODS.forEach(([rgb], i) => {
      const [x0, y0] = pos[i];
      const [x1, y1] = pos[(i + 1) % 4];
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(${rgb},.8)`); g.addColorStop(1, `rgba(${GODS[(i + 1) % 4][0]},.8)`);
      ctx.strokeStyle = g; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      // its quarter of the outer ring
      const a = turn + (i * TAU) / 4;
      ctx.strokeStyle = `rgba(${rgb},${(0.45 + 0.4 * flash).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(c, c, R + k.px(48.5, 13.6), a - 0.62, a + 0.62); ctx.stroke();
    });
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.quad(k, t);
    GODS.forEach(([rgb, col], i) => {
      const a = turn + (i * TAU) / 4;
      const [x, y] = pos[i];
      const s = k.px(10.5, 2.9) * (1 + 0.16 * flash);
      ctx.globalCompositeOperation = 'lighter';
      k.comet(a, orbit, { n: 9, step: -0.07, size: 10, rgb, head: rgb, alpha: 0.35 });
      ctx.globalCompositeOperation = 'source-over';
      // the seal: a dark disc rimmed in the god's colour
      ctx.save(); ctx.translate(x, y);
      ctx.fillStyle = 'rgba(9,9,11,.88)'; ctx.strokeStyle = col; ctx.lineWidth = k.px(1.2, 0.45); ctx.shadowColor = col; ctx.shadowBlur = (7 + 9 * flash) * u;
      ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.fillStyle = col;
      if (i === 0) {
        // 青龍: a body in coils, a horned head
        const wave = (q) => Math.sin(q * 6.2 + lt * 4) * s * 0.32 * (1 - q * 0.45);
        ctx.lineWidth = Math.max(s * 0.2, 0.6); ctx.beginPath();
        for (let j = 0; j <= 12; j++) ctx.lineTo((j / 12 - 0.55) * s * 1.2, wave(j / 12));
        ctx.stroke();
        const hx = 0.45 * s * 1.2;
        const hy = wave(1);
        ctx.beginPath(); ctx.arc(hx, hy, s * 0.2, 0, TAU); ctx.fill();
        ctx.lineWidth = Math.max(s * 0.09, 0.4); ctx.beginPath();
        ctx.moveTo(hx - s * 0.06, hy - s * 0.12); ctx.lineTo(hx - s * 0.26, hy - s * 0.46); ctx.moveTo(hx + s * 0.06, hy - s * 0.14); ctx.lineTo(hx, hy - s * 0.5); ctx.stroke();
      } else if (i === 1) {
        // 朱雀: wings spread, a tail of three feathers
        const flap = Math.sin(lt * 5) * 0.22;
        for (const side of [-1, 1]) { ctx.save(); ctx.rotate(-Math.PI / 2 + side * (1 + flap)); k.leaf(s * 0.85, s * 0.2, 0.45); ctx.fill(); ctx.restore(); }
        for (const d of [-0.38, 0, 0.38]) { ctx.save(); ctx.translate(0, s * 0.05); ctx.rotate(Math.PI / 2 + d); k.leaf(s * (d ? 0.55 : 0.75), s * 0.1, 0.5); ctx.fill(); ctx.restore(); }
        ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(0, -s * 0.2, s * 0.15, 0, TAU); ctx.fill();
      } else if (i === 2) {
        // 白虎: three strokes of its claws
        for (const j of [-1, 0, 1]) { k.lens(j * s * 0.36 - s * 0.16, -s * 0.6, j * s * 0.36 + s * 0.16, s * 0.6, s * 0.12, s * 0.07); ctx.fill(); }
      } else {
        // 玄武: its shell
        ctx.lineWidth = Math.max(s * 0.1, 0.45);
        for (const r of [0.66, 0.3]) {
          ctx.beginPath();
          for (let j = 0; j < 6; j++) ctx.lineTo(Math.cos((j * TAU) / 6) * s * r, Math.sin((j * TAU) / 6) * s * r);
          ctx.closePath(); ctx.stroke();
        }
        ctx.beginPath();
        for (let j = 0; j < 6; j++) {
          const a2 = (j * TAU) / 6;
          ctx.moveTo(Math.cos(a2) * s * 0.3, Math.sin(a2) * s * 0.3); ctx.lineTo(Math.cos(a2) * s * 0.66, Math.sin(a2) * s * 0.66);
        }
        ctx.stroke();
      }
      ctx.restore();
    });
  },

  // 彩虹橋 (同花順 Ⅹ): 虹階 under a whole rainbow arching over the head, its
  // feet in cloud, a light crossing it, dust of every colour coming down, and
  // a shaft of the same light falling on the head
  bifrost(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1.3 : t;
    const BOW = ['239,68,68', '249,115,22', '250,204,21', '74,222,128', '34,211,238', '99,102,241', '192,132,252'];
    const cy = c + k.px(8, 2.2);
    const r0 = R + k.px(30, 8.4);
    const band = k.px(2.6, 0.73);
    const DIP = 0.28; // how far below level its feet come down
    const A0 = Math.PI - DIP;
    const A1 = TAU + DIP;
    // the shaft: seven strips of light from the top of the sky down to the head
    ctx.globalCompositeOperation = 'lighter';
    const sw = k.px(3.2, 0.9);
    const pulse = 0.55 + 0.45 * Math.sin(lt * 2.2);
    BOW.forEach((rgb, i) => {
      const g = ctx.createLinearGradient(0, 0, 0, c);
      g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(0.3, `rgba(${rgb},${(0.26 + 0.18 * pulse).toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},${(0.4 + 0.2 * pulse).toFixed(3)})`);
      ctx.fillStyle = g; ctx.fillRect(c + (i - 3.5) * sw, 0, sw * 1.05, c);
    });
    ctx.globalCompositeOperation = 'source-over';
    // the bow, red outermost
    ctx.save(); ctx.lineCap = 'butt'; ctx.lineWidth = band * 1.1;
    BOW.forEach((rgb, i) => {
      ctx.strokeStyle = `rgba(${rgb},${(0.74 + 0.2 * Math.sin(lt * 2.4 - i * 0.7)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(c, cy, r0 + (6 - i) * band, A0, A1); ctx.stroke();
    });
    ctx.restore();
    DRAWERS.rainbow(k, t);
    const mid = r0 + 3 * band;
    // dust of every colour shaken off it
    for (const p of k.parts(14, 0.2, () => {
      const a = rnd(A0, A1);
      const r = r0 + rnd(0, 6) * band;
      return { x: c + Math.cos(a) * r, y: cy + Math.sin(a) * r, vy: rnd(0.15, 0.4) * u, ph: rnd(TAU), hue: Math.floor(rnd(360)), life: 1 };
    }, 'bifrostDust')) {
      p.y += p.vy; p.life -= 0.02;
      if (k.off(p.x, p.y)) k.star4(p.x, p.y, k.px(4.5, 1.3), lt * 2 + p.ph, `hsl(${p.hue},95%,82%)`, Math.max(0, Math.sin(p.life * Math.PI)) * k.edge(p.x, p.y));
    }
    // a light crossing from one foot to the other
    ctx.globalCompositeOperation = 'lighter';
    const q = (lt * 0.28) % 1;
    const fade = Math.sin(q * Math.PI) ** 0.5;
    for (let j = 8; j >= 0; j--) {
      const a = A0 + q * (A1 - A0) - j * 0.055;
      if (a < A0) continue;
      k.glow(c + Math.cos(a) * mid, cy + Math.sin(a) * mid, k.px(j ? 9 - j * 0.7 : 13, j ? 2.5 - j * 0.2 : 3.6), '255,255,255', fade * (j ? 0.5 * (1 - j / 9) : 0.8));
    }
    const ga = A0 + q * (A1 - A0);
    k.star4(c + Math.cos(ga) * mid, cy + Math.sin(ga) * mid, k.px(11, 3.1), lt * 3, '#ffffff', fade);
    ctx.globalCompositeOperation = 'source-over';
    // a bank of cloud at each foot
    for (const side of [-1, 1]) {
      const fx = c + side * Math.cos(DIP) * mid;
      const fy = cy + Math.sin(DIP) * mid;
      for (const [dx, dy, r] of [[-8, 2, 9], [2, -4, 10], [7, 3, 7], [-1, 5, 9]]) {
        const x = fx + side * dx * u + Math.sin(lt * 0.8 + dx) * k.px(1.2, 0.34);
        const y = fy + dy * u;
        const pr = k.px(r, r * 0.28);
        const g = ctx.createRadialGradient(x, y - pr * 0.2, 0, x, y, pr);
        g.addColorStop(0, 'rgba(255,255,255,.94)'); g.addColorStop(0.55, 'rgba(241,245,249,.72)'); g.addColorStop(1, 'rgba(226,232,240,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, pr, 0, TAU); ctx.fill();
      }
    }
  },

  // 皇家殿堂 (皇家同花順 Ⅹ): 皇家禮讚 in its hall: a pillar of gold on either side
  // standing on a dais of red, an arch over the top with a ruby for a
  // keystone, and curtains of crimson tied back under it
  palace(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.9 : t;
    const px = R + k.px(33, 9.2); // how far out the pillars stand
    const pw = k.px(10, 2.8);
    const top = c - R + k.px(9, 2.5);
    const floor = c + R + k.px(25, 7);
    const ar = Math.hypot(px, c - top); // the arch goes through the pillar tops
    const a0 = Math.atan2(top - c, -px);
    const a1 = Math.atan2(top - c, px);
    const GOLD = ['#78350f', '#fbbf24', '#fffbeb', '#f59e0b', '#78350f'];
    ctx.globalCompositeOperation = 'source-over';
    // the dais: three steps of red, each edged with gold
    const step = k.px(7, 1.96);
    for (let i = 0; i < 3; i++) {
      const y = floor + i * step;
      const half = R + k.px(41 + i * 4.5, 11.5 + i * 1.26);
      const g = ctx.createLinearGradient(0, y, 0, y + step); g.addColorStop(0, '#dc2626'); g.addColorStop(1, '#450a0a');
      ctx.fillStyle = g; ctx.fillRect(c - half, y, half * 2, step);
      ctx.fillStyle = '#fde047'; ctx.fillRect(c - half, y, half * 2, k.px(1.1, 0.4));
    }
    // the curtains: from the top of the arch down to where they are tied back
    for (const side of [-1, 1]) {
      const sway = Math.sin(lt * 1.3 + side) * k.px(1.6, 0.45);
      const tieX = c + side * (px - pw * 0.5);
      const tieY = c - R * 0.15;
      const topA = -Math.PI / 2 + side * 0.1;
      const [sx, sy] = k.at(topA, ar);
      const hemX = c + side * (R + k.px(7, 1.96)) + sway;
      const hemY = c - R - k.px(11, 3.1);
      const g = ctx.createLinearGradient(sx, 0, c + side * px, 0);
      g.addColorStop(0, '#7f1d1d'); g.addColorStop(0.35, '#dc2626'); g.addColorStop(0.6, '#991b1b'); g.addColorStop(0.85, '#ef4444'); g.addColorStop(1, '#7f1d1d');
      ctx.save(); ctx.shadowColor = '#7f1d1d'; ctx.shadowBlur = 6 * u; ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.arc(c, c, ar, topA, side > 0 ? a1 : a0, side < 0); ctx.lineTo(tieX, tieY);
      ctx.quadraticCurveTo(hemX, hemY, sx, sy); ctx.closePath(); ctx.fill();
      // a fringe of gold along the hem, a tassel at the tie
      ctx.shadowBlur = 0; ctx.strokeStyle = '#fde047'; ctx.lineWidth = k.px(1.2, 0.45);
      ctx.beginPath(); ctx.moveTo(tieX, tieY); ctx.quadraticCurveTo(hemX, hemY, sx, sy); ctx.stroke();
      ctx.fillStyle = '#fde047'; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 5 * u;
      ctx.beginPath(); ctx.arc(tieX, tieY, k.px(2.4, 0.67), 0, TAU); ctx.fill();
      ctx.fillRect(tieX - k.px(0.9, 0.3), tieY, k.px(1.8, 0.6), k.px(8, 2.2));
      ctx.restore();
    }
    // the pillars: fluted gold, a capital and a base, a gleam running up each
    for (const side of [-1, 1]) {
      const x = c + side * px;
      const g = ctx.createLinearGradient(x - pw / 2, 0, x + pw / 2, 0);
      GOLD.forEach((col, i) => g.addColorStop([0, 0.3, 0.5, 0.72, 1][i], col));
      ctx.save(); ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 8 * u; ctx.fillStyle = g;
      ctx.fillRect(x - pw / 2, top, pw, floor - top);
      ctx.shadowBlur = 0;
      for (const [y, h, w] of [[top - k.px(4, 1.1), k.px(4, 1.1), 1.7], [top, k.px(2.4, 0.67), 1.35], [floor - k.px(5, 1.4), k.px(5, 1.4), 1.6]]) ctx.fillRect(x - (pw * w) / 2, y, pw * w, h);
      ctx.fillStyle = 'rgba(120,53,15,.45)';
      for (const f of [-0.22, 0.2]) ctx.fillRect(x + f * pw - k.px(0.4, 0.2), top + k.px(2.4, 0.67), k.px(0.8, 0.4), floor - top - k.px(7.4, 2.07));
      ctx.restore();
      const q = (lt * 0.3 + (side > 0 ? 0.5 : 0)) % 1;
      ctx.globalCompositeOperation = 'lighter';
      k.glow(x, floor - q * (floor - top), pw * 1.5, '255,251,235', 0.6 * Math.sin(q * Math.PI));
      ctx.globalCompositeOperation = 'source-over';
    }
    // the arch
    ctx.save(); ctx.lineCap = 'butt'; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 8 * u;
    ctx.strokeStyle = k.conic(lt * 0.5, ['#b45309', '#fde68a', '#f59e0b', '#fffbeb', '#b45309', '#fde68a', '#f59e0b', '#fffbeb', '#b45309']);
    ctx.lineWidth = k.px(5, 1.4); ctx.beginPath(); ctx.arc(c, c, ar, a0, a1); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,251,235,.8)'; ctx.lineWidth = k.px(0.8, 0.4);
    ctx.beginPath(); ctx.arc(c, c, ar - k.px(1.6, 0.45), a0, a1); ctx.stroke();
    ctx.restore();
    DRAWERS.royal(k, t);
    ctx.globalCompositeOperation = 'source-over';
    // lights along the arch
    for (let i = 0; i < 6; i++) {
      const [x, y] = k.at(a0 + ((i + 0.5) * (a1 - a0)) / 6, ar);
      k.star4(x, y, k.px(5, 1.4), lt + i, '#fffbeb', Math.max(0, Math.sin(lt * 2.3 + i * 2.2)));
    }
    // the keystone: a ruby set in gold
    const ky = c - ar;
    const ks = k.px(5, 1.4) * (1 + 0.1 * Math.sin(lt * 2.6));
    ctx.save(); ctx.translate(c, ky);
    ctx.fillStyle = '#fde047'; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 8 * u;
    ctx.beginPath(); ctx.moveTo(0, -ks * 1.15); ctx.lineTo(ks, 0); ctx.lineTo(0, ks * 1.15); ctx.lineTo(-ks, 0); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.moveTo(0, -ks * 0.72); ctx.lineTo(ks * 0.62, 0); ctx.lineTo(0, ks * 0.72); ctx.lineTo(-ks * 0.62, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
    k.star4(c - ks * 0.2, ky - ks * 0.25, k.px(6, 1.7), lt * 2, '#ffffff', 0.4 + 0.6 * Math.max(0, Math.sin(lt * 2.6)));
  },

  // 永恆 (常客 Ⅹ): 時光 with the sign of the endless over it, a light running
  // round that sign without ever stopping, two wanderers on their tilted
  // paths behind, and motes of time winding in to the dial
  eternity(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.9 : t;
    // the chime of the clock, when its long hand passes twelve
    const LAP = 6;
    const chime = k.still ? 0 : Math.max(0, 1 - (((t / LAP) % 1) * LAP) / 0.9);
    ctx.globalCompositeOperation = 'lighter';
    const A = R + k.px(46, 12.9);
    const B = R * 0.62;
    for (const [tilt, speed, ph, rgb] of [[-0.55, 0.9, 0, '253,230,138'], [0.55, -0.65, 2.1, '186,230,253']]) {
      ctx.save(); ctx.translate(c, c); ctx.rotate(tilt);
      ctx.strokeStyle = `rgba(${rgb},.5)`; ctx.lineWidth = k.px(0.9, 0.4);
      ctx.beginPath(); ctx.ellipse(0, 0, A, B, 0, 0, TAU); ctx.stroke();
      // its wanderer, a tail of light behind it
      for (let j = 9; j >= 0; j--) {
        const th = lt * speed + ph - j * 0.07 * Math.sign(speed);
        k.glow(Math.cos(th) * A, Math.sin(th) * B, k.px(j ? 5 - j * 0.35 : 6.5, j ? 1.4 - j * 0.1 : 1.8), j ? rgb : '255,255,255', j ? 0.55 * (1 - j / 10) : 0.95);
      }
      ctx.restore();
    }
    // the hours of a larger clock, going backwards
    ctx.save(); ctx.setLineDash([k.px(1.2, 0.4), k.px(6.6, 1.85)]); ctx.lineDashOffset = lt * 5 * u;
    k.ring(R + k.px(42, 11.8), k.px(3.4, 0.95), `rgba(253,230,138,${(0.42 + 0.4 * chime).toFixed(3)})`);
    ctx.restore();
    k.ring(R + k.px(38.5, 10.8), k.px(0.7, 0.35), 'rgba(253,230,138,.35)');
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.clock(k, t);
    ctx.globalCompositeOperation = 'source-over';
    // the sign of the endless over the head
    const iy = c - R - k.px(37, 10.4);
    const ia = k.px(21, 5.9);
    const lem = (th) => {
      const d = 1 + Math.sin(th) ** 2;
      return [c + (ia * Math.cos(th)) / d, iy + (ia * Math.sin(th) * Math.cos(th)) / d];
    };
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, col, blur] of [[k.px(2.6, 0.8), `rgba(251,191,36,${(0.75 + 0.25 * chime).toFixed(3)})`, (8 + 10 * chime) * u], [k.px(0.9, 0.4), '#fffbeb', 0]]) {
      ctx.lineWidth = w; ctx.strokeStyle = col; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = blur;
      ctx.beginPath();
      for (let j = 0; j <= 48; j++) ctx.lineTo(...lem((j * TAU) / 48));
      ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 9; j >= 0; j--) {
      const [x, y] = lem(lt * 2.4 - j * 0.16);
      k.glow(x, y, k.px(j ? 4.5 - j * 0.3 : 6, j ? 1.26 - j * 0.08 : 1.7), j ? '253,230,138' : '255,255,255', j ? 0.6 * (1 - j / 10) : 1);
    }
    if (chime > 0) k.star4(c, iy, k.px(12, 3.4) * chime, t * 3, '#ffffff', chime);
    // motes of time winding in
    for (const p of k.parts(12, 0.15, () => ({ a: rnd(TAU), r: R + rnd(40, 50) * u, life: 1 }), 'eternityMotes')) {
      p.a += 0.035; p.r -= 0.32 * u; p.life -= 0.009;
      if (p.r < R + 3 * u) p.life = 0;
      const [x, y] = k.at(p.a, p.r);
      k.glow(x, y, k.px(2.6, 0.75), '253,230,138', Math.max(0, Math.sin(Math.min(1, p.life) * Math.PI)) * k.edge(x, y));
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 不夜城 (主辦人 Ⅹ): 嘉年華 in front of a city at night: a skyline edged in neon
  // with its windows lit, searchlights sweeping the sky, a big wheel turning,
  // a neon sign, a moon
  nightcity(k, t) {
    const { ctx, c, u, R, C } = k;
    const lt = k.still ? 0.9 : t;
    // the scene is laid out on the canvas, not on the ring: `v` is a 210th of it
    const v = C / 210;
    const NEON = ['244,114,182', '34,211,238', '250,204,21', '167,139,250'];
    ctx.globalCompositeOperation = 'lighter';
    // the glow of the city on the sky
    k.glow(c, c + 38 * v, 66 * v, '192,38,211', 0.22);
    [[-66, '255,255,255'], [-24, '244,114,182'], [26, '34,211,238'], [68, '255,255,255']].forEach(([bx, rgb], i) => {
      const x0 = c + bx * v;
      const y0 = c + 72 * v;
      const a = -Math.PI / 2 - Math.sign(bx) * 0.22 + Math.sin(lt * 0.8 + i * 1.9) * 0.3;
      const len = 150 * v;
      const g = ctx.createRadialGradient(x0, y0, 0, x0, y0, len);
      g.addColorStop(0, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.arc(x0, y0, len, a - 0.08, a + 0.08); ctx.closePath(); ctx.fill();
    });
    // a crescent moon
    const mx = c + 64 * v;
    const my = c - 74 * v;
    const mr = 8 * v;
    k.glow(mx, my, mr * 2.4, '254,249,195', 0.3);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.beginPath(); ctx.rect(mx - mr * 2, my - mr * 2, mr * 4, mr * 4); ctx.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.85, 0, TAU, true); ctx.clip('evenodd');
    ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fill(); ctx.restore();
    // the big wheel: a rim of neon, spokes, a car of another colour at each
    const wx = c + 75 * v;
    const wy = c - 12 * v;
    const wr = 17 * v;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(165,180,252,.8)'; ctx.lineWidth = k.px(1.2, 0.45);
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx - wr * 0.6, wy + wr * 1.9); ctx.moveTo(wx, wy); ctx.lineTo(wx + wr * 0.6, wy + wr * 1.9); ctx.stroke();
    ctx.strokeStyle = 'rgba(244,114,182,.95)'; ctx.shadowColor = '#f472b6'; ctx.shadowBlur = 6 * u; ctx.lineWidth = k.px(1.3, 0.5);
    ctx.beginPath(); ctx.arc(wx, wy, wr, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(249,168,212,.6)'; ctx.lineWidth = k.px(0.6, 0.3);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = lt * 0.5 + (i * Math.PI) / 4;
      ctx.moveTo(wx - Math.cos(a) * wr, wy - Math.sin(a) * wr); ctx.lineTo(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr);
    }
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = lt * 0.5 + (i * TAU) / 8;
      const col = `rgb(${NEON[i % 4]})`;
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 4 * u;
      ctx.beginPath(); ctx.arc(wx + Math.cos(a) * wr, wy + Math.sin(a) * wr + k.px(1.6, 0.45), k.px(2.3, 0.64), 0, TAU); ctx.fill();
    }
    ctx.restore();
    // the sign on its pole: it buzzes now and then
    const buzz = k.still ? 1 : Math.sin(lt * 1.7) > 0.96 ? 0.35 : 1;
    const sx = c - 75 * v;
    const sy = c - 14 * v;
    const sw = 20 * v;
    const sh = 26 * v;
    ctx.save(); ctx.globalAlpha = buzz;
    ctx.strokeStyle = 'rgba(165,180,252,.8)'; ctx.lineWidth = k.px(1.2, 0.45); ctx.beginPath(); ctx.moveTo(sx, sy + sh / 2); ctx.lineTo(sx, sy + sh / 2 + 24 * v); ctx.stroke();
    ctx.fillStyle = 'rgba(15,10,40,.88)'; ctx.fillRect(sx - sw / 2, sy - sh / 2, sw, sh);
    ctx.strokeStyle = '#22d3ee'; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 7 * u; ctx.lineWidth = k.px(1.3, 0.5); ctx.strokeRect(sx - sw / 2, sy - sh / 2, sw, sh);
    ctx.shadowBlur = 0;
    k.suit(0, sx, sy, sh * 0.3, '#f472b6');
    ctx.restore();
    // the skyline: taller towards the sides, each tower edged in its own neon
    const NB = 13;
    const bw = (C * 0.97) / NB;
    const bottom = C - 1 * v;
    const pitch = 8 * v;
    const warm = [];
    const cool = [];
    for (let i = 0; i < NB; i++) {
      const x = C * 0.015 + i * bw;
      const side = Math.abs(i - (NB - 1) / 2) / ((NB - 1) / 2);
      const h = v * (24 + 40 * side + 24 * Math.abs(Math.sin(i * 2.7 + 0.6)));
      const y = bottom - h;
      const g = ctx.createLinearGradient(0, y, 0, bottom);
      g.addColorStop(0, 'rgba(30,27,75,.96)'); g.addColorStop(0.7, 'rgba(30,27,75,.9)'); g.addColorStop(1, 'rgba(30,27,75,0)');
      ctx.fillStyle = g; ctx.fillRect(x + bw * 0.04, y, bw * 0.92, h);
      ctx.save(); ctx.strokeStyle = `rgba(${NEON[i % 4]},.9)`; ctx.shadowColor = `rgb(${NEON[i % 4]})`; ctx.shadowBlur = 5 * u; ctx.lineWidth = k.px(0.9, 0.4);
      ctx.beginPath(); ctx.moveTo(x + bw * 0.04, y + h * 0.75); ctx.lineTo(x + bw * 0.04, y); ctx.lineTo(x + bw * 0.96, y); ctx.lineTo(x + bw * 0.96, y + h * 0.75); ctx.stroke(); ctx.restore();
      // its windows: some lit warm, some cold, some dark, changing now and then
      const rows = Math.floor((h * 0.7) / pitch);
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < 2; col++) {
          const seed = Math.sin(i * 12.9 + r * 7.3 + col * 3.1 + Math.floor(lt * 0.6 + i * 0.37 + r * 0.61) * 1.7);
          if (seed < -0.15) continue;
          (seed > 0.5 ? cool : warm).push([x + bw * (0.24 + col * 0.36), y + pitch * (0.5 + r)]);
        }
      }
    }
    const ws = k.px(2.6, 0.73);
    for (const [list, col] of [[warm, 'rgba(253,224,71,.92)'], [cool, 'rgba(165,243,252,.92)']]) {
      ctx.fillStyle = col; ctx.beginPath();
      for (const [x, y] of list) ctx.rect(x, y, ws, ws);
      ctx.fill();
    }
    DRAWERS.carnival(k, t);
    ctx.globalCompositeOperation = 'source-over';
  },

  // 業火 (連勝 Ⅹ): 烈焰 wreathed in a second, darker fire of violet that burns
  // all the way round, three blue soul-fires circling it, and a ring of
  // violet thrown off with every flare
  hellfire(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 1.1 : t;
    // the flare of 烈焰
    const CYCLE = 4.2;
    const cyc = (lt % CYCLE) / CYCLE;
    const flare = k.still ? 0.2 : Math.max(0, 1 - cyc * 8) ** 1.5;
    const tongue = (len, hw, bend) => {
      ctx.beginPath(); ctx.moveTo(0, -hw);
      ctx.quadraticCurveTo(len * 0.45, -hw * 1.5 + bend * 0.3, len, bend);
      ctx.quadraticCurveTo(len * 0.4, hw * 1.25 + bend * 0.5, 0, hw);
      ctx.closePath();
    };
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.95, '126,34,206', 0.2 + 0.07 * Math.sin(lt * 7) + 0.15 * flare);
    if (!k.still && cyc < 0.2) {
      const q = cyc / 0.2;
      k.ring(R + q * k.px(48, 13.4), k.px(4 * (1 - q) + 0.6, 0.6), `rgba(192,132,252,${(0.75 * (1 - q)).toFixed(3)})`, '#a855f7', 10 * u);
    }
    // the dark fire: a body nearly black, then its violet edge burning over it
    const N = 18;
    for (const layer of [0, 1]) {
      ctx.globalCompositeOperation = layer ? 'lighter' : 'source-over';
      for (let i = 0; i < N; i++) {
        const a = (i * TAU) / N + 0.05;
        const up = (1 - Math.sin(a)) / 2;
        const flick = 0.8 + 0.14 * Math.sin(lt * 5.5 + i * 2.1) + 0.08 * Math.sin(lt * 11 + i * 1.7);
        const len = Math.min(k.px(49, 13.7), k.px(58, 16.2) * (0.35 + 0.65 * Math.min(1, up * 2.2)) * flick * (1 + 0.2 * flare) * (i % 2 ? 0.8 : 1));
        const hw = k.px(13, 3.6) * (0.7 + 0.3 * up);
        const bend = Math.sin(lt * 4 + i * 1.9) * len * 0.24;
        // it stands further out than the red fire, so it shows round its sides
        const dir = Math.atan2(Math.sin(a) * 0.62 - 0.5, Math.cos(a) * 0.8);
        ctx.save(); ctx.translate(...k.at(a, R - u)); ctx.rotate(dir);
        const g = ctx.createLinearGradient(0, 0, len, 0);
        if (layer) {
          g.addColorStop(0, 'rgba(192,132,252,0)'); g.addColorStop(0.3, 'rgba(168,85,247,.55)'); g.addColorStop(0.75, 'rgba(99,102,241,.4)'); g.addColorStop(1, 'rgba(99,102,241,0)');
          ctx.fillStyle = g; tongue(len, hw * 0.8, bend);
        } else {
          g.addColorStop(0, 'rgba(24,6,40,.92)'); g.addColorStop(0.6, 'rgba(59,7,100,.85)'); g.addColorStop(1, 'rgba(88,28,135,0)');
          ctx.fillStyle = g; tongue(len, hw, bend);
        }
        ctx.fill(); ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    DRAWERS.fire(k, t);
    // sparks of violet thrown outwards
    for (const p of k.parts(12, 0.25, () => {
      const a = rnd(TAU);
      const v = rnd(0.3, 0.9) * u;
      return { x: c + Math.cos(a) * (R + 6 * u), y: c + Math.sin(a) * (R + 6 * u), vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(0.4, 1) * u, life: 1, d: rnd(0.015, 0.03) };
    }, 'hellSparks')) {
      p.x += p.vx; p.y += p.vy; p.life -= p.d;
      if (k.off(p.x, p.y)) k.spark(p, '216,180,254', k.px(1.5, 0.6), 2.6);
    }
    // the soul-fires: each a small blue flame standing on its own light
    for (let i = 0; i < 3; i++) {
      const a = lt * 0.7 + (i * TAU) / 3;
      const r = R + k.px(30, 8.4) + Math.sin(lt * 1.9 + i * 2) * k.px(3, 0.84);
      const [x, y] = k.at(a, r);
      const s = k.px(7, 1.96) * (1 + 0.12 * Math.sin(lt * 9 + i * 3));
      ctx.globalCompositeOperation = 'lighter';
      k.comet(a, r, { n: 8, step: 0.08, size: 7, rgb: '56,189,248', head: '56,189,248', alpha: 0.4 });
      k.glow(x, y, s * 1.9, '56,189,248', 0.55);
      ctx.save(); ctx.translate(x, y + s * 0.4); ctx.rotate(-Math.PI / 2);
      const sway = Math.sin(lt * 8 + i * 2) * s * 0.35;
      let g = ctx.createLinearGradient(0, 0, s * 2.1, 0);
      g.addColorStop(0, 'rgba(125,211,252,.95)'); g.addColorStop(0.6, 'rgba(59,130,246,.75)'); g.addColorStop(1, 'rgba(79,70,229,0)');
      ctx.fillStyle = g; tongue(s * 2.1, s * 0.62, sway); ctx.fill();
      g = ctx.createLinearGradient(0, 0, s * 1.1, 0);
      g.addColorStop(0, 'rgba(240,249,255,.95)'); g.addColorStop(1, 'rgba(186,230,253,0)');
      ctx.fillStyle = g; tongue(s * 1.1, s * 0.3, sway * 0.5); ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
  },

  // 冰晶王座 (連敗 Ⅹ): 不滅冰魂 as a throne of ice: a high back of crystal spires
  // behind the head, an arm of crystals on either side, two steps of ice
  // under it, a great snowflake turning behind, and a light that runs up the
  // ice making every point flash
  icethrone(k, t) {
    const { ctx, c, u, R } = k;
    const lt = k.still ? 0.9 : t;
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c - R * 0.3, R * 1.6, '125,211,252', 0.18 + 0.05 * Math.sin(lt * 1.7));
    // the great snowflake: six arms, two pairs of branches on each
    const reach = R + k.px(48, 13.4);
    ctx.save(); ctx.translate(c, c); ctx.rotate(lt * 0.07); ctx.strokeStyle = 'rgba(186,230,253,.38)'; ctx.lineWidth = k.px(1, 0.4); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R); ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
      for (const [far, len] of [[0.45, 13], [0.72, 9]]) {
        const br = R + (reach - R) * far;
        for (const s of [-1, 1]) {
          ctx.moveTo(Math.cos(a) * br, Math.sin(a) * br);
          ctx.lineTo(Math.cos(a) * br + Math.cos(a + s * 1.05) * len * u, Math.sin(a) * br + Math.sin(a + s * 1.05) * len * u);
        }
      }
    }
    ctx.stroke(); ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    // a crystal: a kite of two facets, one in the light and one in shade, a ridge down it
    const crystal = (bx, by, dir, len, hw) => {
      const tx = bx + Math.cos(dir) * len;
      const ty = by + Math.sin(dir) * len;
      const mx = bx + Math.cos(dir) * len * 0.28;
      const my = by + Math.sin(dir) * len * 0.28;
      for (const [s, c0, c1] of [[1, 'rgba(240,249,255,.95)', 'rgba(125,211,252,.6)'], [-1, 'rgba(125,211,252,.9)', 'rgba(12,74,110,.55)']]) {
        const g = ctx.createLinearGradient(bx, by, tx, ty); g.addColorStop(0, c0); g.addColorStop(1, c1);
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(mx - Math.sin(dir) * hw * s, my + Math.cos(dir) * hw * s); ctx.lineTo(tx, ty); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = k.px(0.7, 0.35); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      return [tx, ty];
    };
    const tips = [];
    // the back: seven spires standing straight up, the middle one tallest
    const H = [49, 43, 32, 18];
    for (const j of [-3, 3, -2, 2, -1, 1, 0]) tips.push(crystal(c + j * R * 0.26, c - R * 0.5, -Math.PI / 2, R * 0.5 + H[Math.abs(j)] * u, R * 0.13));
    // the arms
    for (const side of [-1, 1]) {
      for (const [d, len] of [[-0.42, 38], [0.02, 31], [0.5, 21]]) tips.push(crystal(c + side * (R - 6 * u), c + R * 0.42, side > 0 ? d : Math.PI - d, k.px(len, len * 0.28), k.px(6, 1.7)));
    }
    // the two steps under it
    for (const [y0, y1, w0, w1] of [[13, 23, 2, 8], [23, 35, 15, 23]]) {
      const ya = c + R + y0 * u;
      const yb = c + R + y1 * u;
      const g = ctx.createLinearGradient(0, ya, 0, yb); g.addColorStop(0, 'rgba(240,249,255,.92)'); g.addColorStop(0.25, 'rgba(125,211,252,.7)'); g.addColorStop(1, 'rgba(12,74,110,.5)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(c - R - w0 * u, ya); ctx.lineTo(c + R + w0 * u, ya); ctx.lineTo(c + R + w1 * u, yb); ctx.lineTo(c - R - w1 * u, yb); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = k.px(0.8, 0.4); ctx.beginPath(); ctx.moveTo(c - R - w0 * u, ya); ctx.lineTo(c + R + w0 * u, ya); ctx.stroke();
    }
    DRAWERS.frost(k, t);
    ctx.globalCompositeOperation = 'source-over';
    // the light running up the ice: every point flashes as it passes
    const sweep = k.still ? 0.62 : (lt / 3.4) % 1;
    const sy = c + R * 1.2 - sweep * R * 4.4;
    for (const [x, y] of tips) {
      const near = Math.max(0, 1 - Math.abs(y - sy) / (R * 0.5));
      k.star4(x, y, k.px(9, 2.5) * (0.5 + 0.5 * near), lt + x, '#ffffff', 0.35 + 0.65 * near);
    }
    // diamond dust hanging in the air
    for (const s of k.fixed(14, () => ({ a: rnd(TAU), r: rnd(8, 46), ph: rnd(TAU) }), 'throneDust')) {
      const [x, y] = k.at(s.a, R + s.r * u);
      k.star4(x, y, k.px(4.5, 1.26), lt * 1.3 + s.ph, '#e0f2fe', Math.max(0, Math.sin(lt * 2.4 + s.ph)) * 0.9);
    }
    // the cold coming off it, drifting along the floor
    const span = R * 3;
    for (let i = 0; i < 5; i++) {
      const along = (i / 5 + (lt * 7 * u) / span) % 1; // 0 at one end of the floor → 1 at the other
      const x = c - span / 2 + along * span;
      const y = c + R + k.px(26 + (i % 2) * 5, 7.3 + (i % 2) * 1.4);
      const r = k.px(17, 4.8);
      const a = 0.3 * Math.sin(along * Math.PI);
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.5);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, `rgba(224,242,254,${a.toFixed(3)})`); g.addColorStop(0.6, `rgba(224,242,254,${(a * 0.5).toFixed(3)})`); g.addColorStop(1, 'rgba(224,242,254,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.restore();
    }
  },
};

/** Frame ids this renderer can draw. */
export const FRAME_FX_IDS = Object.freeze(Object.keys(DRAWERS));

/**
 * Can this frame id be drawn?
 *
 * @param {?string} kind Frame id.
 * @return {boolean}
 */
export function hasFrameFx(kind) {
  return typeof kind === 'string' && Object.hasOwn(DRAWERS, kind);
}

/**
 * A draw function for one avatar: `(t, { still, light }) => void` paints the
 * frame `kind` at time `t` (seconds) on a 2D context whose canvas is
 * `size * FRAME_CANVAS_SCALE` CSS px square (the context already scaled for
 * the device pixel ratio).
 *
 * @param {CanvasRenderingContext2D} ctx 2D context.
 * @param {string} kind Frame id (hasFrameFx).
 * @param {number} size Avatar diameter in CSS px.
 * @return {?function(number, {still?: boolean, light?: boolean}=): void} null
 *   for an unknown frame.
 */
export function createFrameRenderer(ctx, kind, size) {
  if (!ctx || !hasFrameFx(kind)) return null;
  const D = size;
  const C = D * FRAME_CANVAS_SCALE;
  const c = C / 2;
  const u = frameUnit(D);
  const k = {
    ctx, D, C, c, u,
    R: D / 2 + 3 * u, // ring radius, just outside the face
    S: { parts: [], bolts: [], tick: 0, fixed: [] },
    still: false,
  };
  const { R } = k;

  k.glow = (x, y, r, rgb, a) => {
    if (r <= 0 || a <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  };
  // A browser without conic gradients gets the same colours across the ring
  k.conic = (rot, stops) => {
    const g = typeof ctx.createConicGradient === 'function'
      ? ctx.createConicGradient(rot, c, c)
      : ctx.createLinearGradient(c + Math.cos(rot) * R, c + Math.sin(rot) * R, c - Math.cos(rot) * R, c - Math.sin(rot) * R);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    return g;
  };
  k.ring = (r, w, style, blurColor, blur) => {
    ctx.save(); ctx.lineWidth = w; ctx.strokeStyle = style;
    if (blurColor) { ctx.shadowColor = blurColor; ctx.shadowBlur = blur; }
    ctx.beginPath(); ctx.arc(c, c, r, 0, TAU); ctx.stroke(); ctx.restore();
  };
  k.star4 = (x, y, r, rot, color, a) => {
    if (a <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = a; ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = r;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 ? r * 0.22 : r;
      const a2 = (i * TAU) / 8;
      ctx.lineTo(Math.cos(a2) * rr, Math.sin(a2) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  };
  k.rays = (n, rot, len, rgb, a, wide = 0.5) => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const a0 = rot + (i * TAU) / n;
      const half = (TAU / n) * wide * 0.5;
      const L = R + (i % 2 ? len * 0.62 : len);
      const g = ctx.createRadialGradient(c, c, R * 0.9, c, c, L);
      g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, L, a0 - half, a0 + half); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  };
  // The ring catching the light: the whole ring brightens in its tint and
  // dims again, slowly (a faster frame breathes a little faster). Nothing
  // travels round it: no moving dot, no glint.
  k.shine = (t, speed, w, rgb = '255,255,255') => {
    const breath = 0.5 - 0.5 * Math.cos(t * (0.6 + speed * 0.25));
    const a = 0.32 * breath * breath;
    if (a < 0.01) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = w * 0.6;
    ctx.strokeStyle = `rgba(${rgb},${a.toFixed(3)})`;
    ctx.shadowColor = `rgba(${rgb},${a.toFixed(3)})`; ctx.shadowBlur = w * 2;
    ctx.beginPath(); ctx.arc(c, c, R, 0, TAU); ctx.stroke();
    ctx.restore();
  };
  // The usual start of a frame: a glow behind, the ring in its colours,
  // catching the light now and then
  k.base = (t, { glow, stops, shine, speed = 1.6, width = 4 }) => {
    ctx.globalCompositeOperation = 'lighter';
    k.glow(c, c, R * 1.7, glow, 0.2 + 0.07 * Math.sin(t * 2.4));
    ctx.globalCompositeOperation = 'source-over';
    k.ring(R, width * u, k.conic(t * speed, stops), `rgb(${glow})`, 14 * u);
    k.shine(t, speed * 1.2 + 0.8, width * u, shine);
  };
  // Is a point clear of the face? (particles never cross it)
  k.off = (x, y) => Math.hypot(x - c, y - c) >= D / 2 + 2 * u;
  // The moving particles of a frame: at most `max`, a new one (make()) with
  // probability `rate` per draw, gone when their life runs out. None in a
  // still picture.
  k.parts = (max, rate, make, key = 'parts') => {
    if (k.still) return [];
    const list = (k.S[key] ||= []);
    if (list.length < max && Math.random() < rate) list.push(make());
    return (k.S[key] = list.filter((p) => p.life > 0));
  };
  // `n` effect units, never under `min` px: small avatars keep the detail
  k.px = (n, min = 0) => Math.max(n * u, min);
  // The point at angle `a`, `r` from the avatar's centre
  k.at = (a, r) => [c + Math.cos(a) * r, c + Math.sin(a) * r];
  // 1 well inside the canvas, falling to 0 at its edge: what flies off is
  // faded out there instead of being cut off flat
  k.edge = (x, y) => Math.max(0, Math.min(1, Math.min(x, y, C - x, C - y) / (C * 0.07)));
  // The path of a leaf (a feather, a petal) lying along +x from the origin of
  // the current transform: `len` long, `hw` to each side at its widest, which
  // is `belly` of the way along. Ready to fill.
  k.leaf = (len, hw, belly = 0.4) => {
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * belly, -hw * 2, len, 0);
    ctx.quadraticCurveTo(len * belly, hw * 2, 0, 0);
    ctx.closePath();
  };
  // The path of a blade of light between two points: `w` thick in the middle,
  // a needle point at each end, bowed sideways by `bend` (a crescent)
  k.lens = (x0, y0, x1, y1, w, bend = 0) => {
    const L = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / L;
    const ny = (x1 - x0) / L;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    ctx.beginPath(); ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(mx + nx * (bend * 2 + w), my + ny * (bend * 2 + w), x1, y1);
    ctx.quadraticCurveTo(mx + nx * (bend * 2 - w), my + ny * (bend * 2 - w), x0, y0);
    ctx.closePath();
  };
  // A light going round the avatar at radius `r`, head at angle `a`, its tail
  // `n` dots long fading out behind it (`step` < 0: it travels the other way)
  k.comet = (a, r, { n = 14, step = 0.06, size = 5, rgb, head = '255,255,255', alpha = 0.85 }) => {
    for (let j = n - 1; j >= 0; j--) {
      const q = 1 - j / n;
      const [x, y] = k.at(a - j * step, r);
      k.glow(x, y, Math.max(size * u * (0.3 + 0.7 * q), 0.8), j ? rgb : head, alpha * q * (j ? q : 1));
    }
  };
  // A spark in flight: a short streak along the way it is going
  k.spark = (p, rgb, w, stretch = 3) => {
    if (p.life <= 0) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = w; ctx.strokeStyle = `rgba(${rgb},${(Math.min(1, p.life) * k.edge(p.x, p.y)).toFixed(3)})`;
    ctx.beginPath(); ctx.moveTo(p.x - p.vx * stretch, p.y - p.vy * stretch); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.restore();
  };
  // A card suit as a shape (0 ♠, 1 ♥, 2 ♣, 3 ♦), `s` half its height: the
  // same on every device, where a font may swap in an emoji
  k.suit = (n, x, y, s, color) => {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = s * 0.5;
    ctx.beginPath();
    if (n === 3) {
      ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * 0.22, -s * 0.25, s * 0.74, 0); ctx.quadraticCurveTo(s * 0.22, s * 0.25, 0, s);
      ctx.quadraticCurveTo(-s * 0.22, s * 0.25, -s * 0.74, 0); ctx.quadraticCurveTo(-s * 0.22, -s * 0.25, 0, -s);
    } else if (n === 2) {
      for (const [cx, cy] of [[0, -s * 0.45], [-s * 0.5, s * 0.18], [s * 0.5, s * 0.18]]) { ctx.moveTo(cx + s * 0.44, cy); ctx.arc(cx, cy, s * 0.44, 0, TAU); }
      ctx.moveTo(-s * 0.32, s); ctx.quadraticCurveTo(0, s * 0.65, 0, 0); ctx.quadraticCurveTo(0, s * 0.65, s * 0.32, s); ctx.closePath();
    } else {
      // a heart; the spade is the same turned over, on a stem
      const f = n === 1 ? 1 : -1;
      ctx.moveTo(0, f * s * 0.92);
      ctx.bezierCurveTo(-s * 1.3, f * s * 0.1, -s * 0.75, -f * s * 1.0, 0, -f * s * 0.38);
      ctx.bezierCurveTo(s * 0.75, -f * s * 1.0, s * 1.3, f * s * 0.1, 0, f * s * 0.92);
      if (n === 0) { ctx.moveTo(-s * 0.34, s); ctx.quadraticCurveTo(0, s * 0.7, 0, s * 0.1); ctx.quadraticCurveTo(0, s * 0.7, s * 0.34, s); ctx.closePath(); }
    }
    ctx.fill(); ctx.restore();
  };
  // One character (a suit, a rank, a mark) centred on a point
  k.glyph = (text, x, y, size, color, rot = 0, alpha = 1) => {
    if (alpha <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = Math.min(1, alpha);
    ctx.font = `800 ${size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = size * 0.35;
    ctx.fillText(text, 0, size * 0.06); ctx.restore();
  };
  // A small crown floating over the head (王座框): [light, body, dark] and
  // the colour of its gems. `cy` is its base line.
  k.crown = (cy, width, [light, body, dark], gem) => {
    const w = Math.max(width, 11);
    const h = w * 0.62;
    const half = w / 2;
    const band = h * 0.26;
    const lean = w * 0.05;
    ctx.save(); ctx.translate(c, cy + 2 * u); ctx.lineJoin = 'round';
    ctx.shadowColor = body; ctx.shadowBlur = 9 * u;
    // three peaks, the valleys between them curved
    let g = ctx.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, light); g.addColorStop(0.55, body); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.strokeStyle = light; ctx.lineWidth = Math.max(0.8 * u, 0.4);
    ctx.beginPath(); ctx.moveTo(-half, -band); ctx.lineTo(-half - lean, -h * 0.72);
    ctx.quadraticCurveTo(-half * 0.64, -h * 0.5, -half * 0.5, -h * 0.32);
    ctx.quadraticCurveTo(-half * 0.26, -h * 0.55, 0, -h);
    ctx.quadraticCurveTo(half * 0.26, -h * 0.55, half * 0.5, -h * 0.32);
    ctx.quadraticCurveTo(half * 0.64, -h * 0.5, half + lean, -h * 0.72);
    ctx.lineTo(half, -band); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    // the band under them
    g = ctx.createLinearGradient(0, -band, 0, 0); g.addColorStop(0, light); g.addColorStop(0.5, body); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.fillRect(-half, -band, w, band); ctx.strokeRect(-half, -band, w, band);
    // a pearl on each peak; on the band a big stone between two small ones
    const stone = (x, y, r, col) => {
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 5 * u; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.36, 0, TAU); ctx.fill();
    };
    const pearl = Math.max(w * 0.055, 0.9);
    stone(0, -h, pearl * 1.15, '#fffbeb'); stone(-half - lean, -h * 0.72, pearl, '#fffbeb'); stone(half + lean, -h * 0.72, pearl, '#fffbeb');
    stone(0, -band / 2, Math.max(band * 0.4, 0.9), gem);
    stone(-half * 0.56, -band / 2, Math.max(band * 0.27, 0.6), gem); stone(half * 0.56, -band / 2, Math.max(band * 0.27, 0.6), gem);
    ctx.restore();
  };
  // Everything drawn so far sits BEHIND the face
  k.hole = () => {
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(c, c, D / 2 - 0.5, 0, TAU); ctx.fill(); ctx.restore();
  };
  // Things placed once per avatar (sparkle spots, the star field)
  k.fixed = (n, make, key = 'fixed') => {
    const list = (k.S[key] ||= []);
    if (!list.length) for (let i = 0; i < n; i++) list.push(make(i));
    return list;
  };

  return (t, { still = false, light = false } = {}) => {
    k.still = still;
    ctx.clearRect(0, 0, C, C);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // Glows are additive: on a light page they wash out, so they get a dark
    // backing to shine against, close around the ring like a soft shadow
    if (light) {
      const g = ctx.createRadialGradient(c, c, R, c, c, R + 26 * u);
      g.addColorStop(0, 'rgba(15,23,42,.55)'); g.addColorStop(0.45, 'rgba(15,23,42,.2)'); g.addColorStop(1, 'rgba(15,23,42,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, R + 26 * u, 0, TAU); ctx.fill();
    }
    DRAWERS[kind](k, t);
  };
}

// ── The shared loop ─────────────────────────────────────────────────

const entries = new Set();
let rafId = 0;
let lastDraw = 0;
let startedAt = 0;
let watching = false;
let visibility = null;
// ~60 draws a second at most, so a 120Hz screen doesn't run the particles
// (which move per draw) twice as fast
const MIN_FRAME_MS = 14;

const root = () => (typeof document !== 'undefined' ? document.documentElement : null);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Should frames stand still for this viewer: 簡化特效 is on. (Only the
 * switch; not the system's reduced-motion setting, see the top of the file.)
 *
 * @return {boolean}
 */
export function frameFxStill() {
  return root()?.getAttribute('data-fx') === 'lite';
}

const lightMode = () => root()?.getAttribute('data-mode') === 'light';
const animated = (entry, still) => !still && !entry.still;

function drawStill(entry) {
  entry.render(STILL_T, { still: true, light: lightMode() });
}

function loop(time) {
  rafId = 0;
  if (typeof document !== 'undefined' && document.hidden) return;
  const still = frameFxStill();
  let running = 0;
  const due = time - lastDraw >= MIN_FRAME_MS;
  if (due) lastDraw = time;
  const light = due && lightMode();
  for (const entry of entries) {
    if (!animated(entry, still)) continue;
    running += 1;
    if (due && entry.visible) entry.render((time - startedAt) / 1000, { light });
  }
  if (running) rafId = requestAnimationFrame(loop);
}

function kick() {
  if (rafId || typeof requestAnimationFrame !== 'function') return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const still = frameFxStill();
  for (const entry of entries) {
    if (animated(entry, still)) {
      rafId = requestAnimationFrame(loop);
      return;
    }
  }
}

// The viewer's settings changed (簡化特效, theme) or the tab came back: still pictures are redrawn, the loop starts again if needed
function refresh() {
  const still = frameFxStill();
  for (const entry of entries) if (!animated(entry, still)) drawStill(entry);
  kick();
}

function watch() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  startedAt = now();
  document.addEventListener('visibilitychange', refresh);
  if (typeof MutationObserver === 'function') {
    new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['data-fx', 'data-mode'] });
  }
  if (typeof IntersectionObserver === 'function') {
    visibility = new IntersectionObserver((records) => {
      for (const record of records) {
        const entry = [...entries].find((e) => e.canvas === record.target);
        if (entry) entry.visible = record.isIntersecting;
      }
    }, { rootMargin: '40px' });
  }
}

/**
 * Draw a frame on a canvas and keep it animated through the shared loop.
 * Sizes the canvas (size × FRAME_CANVAS_SCALE CSS px, device pixel ratio up
 * to 2). Where there is no 2D canvas (jsdom, a blocked canvas) or for an
 * unknown frame nothing is drawn and null comes back.
 *
 * @param {HTMLCanvasElement} canvas The canvas over the avatar.
 * @param {string} kind Frame id.
 * @param {number} size Avatar diameter in CSS px.
 * @param {{still?: boolean}} [options] `still`: one static picture, never
 *   animated (a locked frame's preview).
 * @return {?{destroy: function(): void}}
 */
export function mountFrame(canvas, kind, size, { still = false } = {}) {
  if (!canvas || !hasFrameFx(kind) || !(size > 0)) return null;
  // No 2D canvas in this environment at all: don't even ask for a context
  if (typeof CanvasRenderingContext2D === 'undefined') return null;
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const box = size * FRAME_CANVAS_SCALE;
  let ctx = null;
  try {
    canvas.width = Math.round(box * dpr);
    canvas.height = Math.round(box * dpr);
    ctx = canvas.getContext('2d');
  } catch { /* no canvas here */ }
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const entry = { canvas, still, visible: true, render: createFrameRenderer(ctx, kind, size) };
  watch();
  entries.add(entry);
  visibility?.observe(canvas);
  // Always one picture right away (a still one stays as it is)
  drawStill(entry);
  kick();
  return {
    destroy() {
      entries.delete(entry);
      visibility?.unobserve(canvas);
      if (!entries.size && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
  };
}

/** How many frames are mounted (tests). */
export function mountedFrameCount() {
  return entries.size;
}
