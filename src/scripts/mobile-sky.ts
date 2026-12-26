/* Lightweight Canvas 2D ethereal starlight + procedural silk mist overlay for the mobile homepage.
 * Pairs with public/galaxy-poster-mobile.webp: pre-rendered offscreen silk mist sprites, ~110 tinted
 * stars, soft halos on the brightest, a recurring shooting star, and two tiny orbiting satellites
 * with hairline orbit rings. No Three.js, no layout reads in the draw loop. */
import { buildMobileMistSprite } from './mist-core';

export interface MobileSkyOptions {
  reduced?: boolean;
}

export interface MobileSkyController {
  dispose(): void;
  /** Freeze the scroll parallax at a fixed offset (Sky View lock) or pass null to resume. */
  setScrollOverride(y: number | null): void;
}

interface Star {
  x: number;
  y: number;
  r: number;
  rgb: string;
  a: number;
  phase: number;
  speed: number;
  par: number;
  halo: boolean;
}

interface MistLayer {
  canvas: HTMLCanvasElement;
  cx: number;
  cy: number;
  scaleW: number;
  alpha: number;
  swayX: number;
  swayY: number;
  speedX: number;
  speedY: number;
  phase: number;
  par: number;
}

interface Satellite {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  tilt: number;
  speed: number;
  phase: number;
  par: number;
  size: number;
}

const TAU = Math.PI * 2;
const PALETTE: [string, number][] = [
  ['244, 246, 252', 0.46], // starlight ink
  ['255, 208, 147', 0.24], // starlight gold
  ['176, 192, 255', 0.2], // nebula periwinkle
  ['136, 242, 200', 0.05], // aurora mint (rare)
  ['255, 166, 192', 0.05], // dust rose (rare)
];

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildStars(): Star[] {
  const rand = makeRng(0x5eed1a);
  const stars: Star[] = [];
  for (let i = 0; i < 110; i++) {
    let u = rand();
    let rgb = PALETTE[0][0];
    for (const [color, weight] of PALETTE) {
      if (u < weight) {
        rgb = color;
        break;
      }
      u -= weight;
    }
    stars.push({
      x: rand(),
      y: rand(),
      r: 0.5 + Math.pow(rand(), 2.2) * 1.4,
      rgb,
      a: 0.55 + rand() * 0.45,
      phase: rand() * TAU,
      speed: 0.35 + rand() * 0.9,
      par: 0.02 + rand() * 0.055,
      halo: false,
    });
  }
  // Soft halos only on the ~14 brightest (largest) stars.
  [...stars]
    .sort((a, b) => b.r - a.r)
    .slice(0, 14)
    .forEach((s) => {
      s.halo = true;
    });
  return stars;
}

const SCOUT_ORBIT: Omit<Satellite, 'size'> = {
  // Portrait Aurelia (0.72w, 0.52h) — Armillary Scout orbital patrol.
  cx: 0.72, cy: 0.52, rx: 0.15, ry: 0.048, tilt: -0.32, speed: 0.42, phase: 0.62, par: 0.035,
};

/** Aurelia's tilted poster ring plane, sharing the scout's centre and parallax. */
const RING_PLANE = {
  cx: 0.72, cy: 0.52, rx: 0.152, ry: 0.050, tilt: -0.32, par: 0.036,
};

const METEOR_DURATION = 0.75;
const TAIL_RGB = '176, 192, 255';
const HEAD_RGB = '255, 241, 210';

interface OrbitFleck {
  lag: number;
  rOff: number;
  yOff: number;
  r: number;
  warm: boolean;
  alpha: number;
  wake: boolean;
}

function buildOrbitFlecks(): OrbitFleck[] {
  const rand = makeRng(0xD057A1);
  const flecks: OrbitFleck[] = [];
  for (let i = 0; i < 42; i++) {
    const wake = i < 28;
    const u = wake ? Math.pow(rand(), 1.45) : rand();
    flecks.push({
      lag: wake ? 0.10 + u * 1.75 : u * TAU,
      rOff: (rand() + rand() - 1) * 0.08,
      yOff: (rand() + rand() - 1) * 2.4,
      r: rand() < 0.14 ? 1.15 : 0.65 + rand() * 0.35,
      warm: rand() < 0.38,
      alpha: wake ? (0.48 * Math.pow(1 - u, 1.5)) : (0.10 + rand() * 0.10),
      wake,
    });
  }
  return flecks;
}

interface RingFleck {
  angle: number;
  radius: number;
  yOff: number;
  r: number;
  rgb: string;
  alpha: number;
  speed: number;
}

/** Subtle dust flecks along Aurelia's tilted poster ring plane (two nested ringlets). */
function buildRingFlecks(): RingFleck[] {
  const rand = makeRng(0xa0e11a);
  const flecks: RingFleck[] = [];
  for (let i = 0; i < 64; i++) {
    const outer = i >= 44;
    flecks.push({
      angle: rand() * TAU,
      radius: outer ? 1.075 + (rand() - 0.5) * 0.04 : 0.94 + (rand() - 0.5) * 0.07,
      yOff: (rand() - 0.5) * 2.1,
      r: rand() < 0.16 ? 1.05 : 0.55 + rand() * 0.3,
      rgb: rand() < 0.42 ? '255, 208, 147' : '176, 192, 255',
      alpha: 0.16 + rand() * 0.22,
      speed: 0.018 + rand() * 0.016,
    });
  }
  return flecks;
}

const wrap = (v: number, span: number) => ((v % span) + span) % span;

/** Pre-rendered 44x24 Armillary Scout sprite (dark lens, tilted nebula halo, gold core, tapered tail). */
function makeScoutSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 44;
  c.height = 24;
  const g = c.getContext('2d');
  if (!g) return c;
  // Tapered nebula ion tail trailing to -X
  const tail = g.createLinearGradient(2, 12, 28, 12);
  tail.addColorStop(0, 'rgba(176, 192, 255, 0)');
  tail.addColorStop(0.6, 'rgba(176, 192, 255, 0.42)');
  tail.addColorStop(1, 'rgba(255, 208, 147, 0.72)');
  g.fillStyle = tail;
  g.beginPath();
  g.moveTo(28, 10.4);
  g.lineTo(2, 12);
  g.lineTo(28, 13.6);
  g.closePath();
  g.fill();
  // Dark observatory saucer hull (@theme --color-surface #0c1020)
  g.fillStyle = '#0c1020';
  g.beginPath();
  g.ellipse(30, 12, 6.4, 2.8, 0, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(176, 192, 255, 0.72)';
  g.lineWidth = 0.9;
  g.stroke();
  // 14°-tilted armillary halo ring
  g.save();
  g.translate(30, 12);
  g.rotate(-0.24);
  g.strokeStyle = 'rgba(176, 192, 255, 0.88)';
  g.lineWidth = 1.0;
  g.beginPath();
  g.ellipse(0, 0, 9.4, 3.4, 0, 0, TAU);
  g.stroke();
  g.restore();
  // Pinpoint star-gold beacon core
  g.fillStyle = 'rgba(255, 208, 147, 1.0)';
  g.beginPath();
  g.arc(31, 11.4, 1.5, 0, TAU);
  g.fill();
  return c;
}

/** Pre-rendered 32x32 soft shaded obsidian-indigo B-612 moonlet (no rigid outline). */
function makeB612Sprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) return c;
  const cx = 32;
  const cy = 32;
  const R = 25;
  g.save();
  g.beginPath();
  g.arc(cx, cy, R, 0, TAU);
  g.clip();
  // Soft shaded obsidian-indigo body lit faintly from the upper-right
  const body = g.createRadialGradient(cx + 9, cy - 10, 2, cx - 2, cy + 4, R * 1.18);
  body.addColorStop(0, '#1c2444');
  body.addColorStop(0.42, '#141b36');
  body.addColorStop(0.78, '#0a0f22');
  body.addColorStop(1, '#05070f');
  g.fillStyle = body;
  g.fillRect(0, 0, 64, 64);
  // Subtle internal mare basins
  g.fillStyle = 'rgba(4, 6, 15, 0.32)';
  for (const [x, y, rx, ry, rot] of [
    [24, 24, 9, 6, -0.4],
    [40, 30, 7, 5, 0.5],
    [27, 39, 6, 4, 0.2],
    [38, 42, 5, 3.5, -0.3],
  ] as const) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, TAU);
    g.fill();
  }
  // Faint highland sheen upper-right (no rim stroke)
  g.fillStyle = 'rgba(176, 192, 255, 0.055)';
  g.beginPath();
  g.ellipse(39, 21, 8, 5, -0.5, 0, TAU);
  g.fill();
  // Gentle cool crescent rim glow on the bottom-left limb
  const rim = g.createRadialGradient(cx - 7, cy + 7, R * 0.42, cx, cy, R * 1.22);
  rim.addColorStop(0, 'rgba(176, 192, 255, 0)');
  rim.addColorStop(0.6, 'rgba(176, 192, 255, 0)');
  rim.addColorStop(0.8, 'rgba(176, 192, 255, 0.36)');
  rim.addColorStop(0.93, 'rgba(196, 208, 255, 0.16)');
  rim.addColorStop(1, 'rgba(176, 192, 255, 0)');
  g.fillStyle = rim;
  g.fillRect(0, 0, 64, 64);
  g.restore();
  // Very soft outer cool breath, never a hard ring
  const halo = g.createRadialGradient(cx, cy, R * 0.86, cx, cy, 31);
  halo.addColorStop(0, 'rgba(176, 192, 255, 0.12)');
  halo.addColorStop(1, 'rgba(176, 192, 255, 0)');
  g.fillStyle = halo;
  g.beginPath();
  g.arc(cx, cy, 31, 0, TAU);
  g.fill();
  return c;
}

/** Pre-rendered 18x24 glowing minimalist silhouette ("Chú Cuội / Little Prince") with gold lantern & scarf. */
function makeWalkerSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 18;
  c.height = 24;
  const g = c.getContext('2d');
  if (!g) return c;
  // Trailing nebula -> rose scarf
  g.strokeStyle = 'rgba(176, 192, 255, 0.62)';
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(8, 11.5);
  g.quadraticCurveTo(4.5, 10.5, 2, 12.6);
  g.stroke();
  g.fillStyle = 'rgba(255, 166, 192, 0.68)';
  g.beginPath();
  g.arc(2, 12.6, 0.9, 0, TAU);
  g.fill();
  // Soft obsidian silhouette, no outline stroke (feet near y=22)
  g.fillStyle = '#070b18';
  g.beginPath();
  g.moveTo(7.2, 10.6);
  g.quadraticCurveTo(9.1, 9.6, 11, 10.6);
  g.lineTo(11.9, 17.2);
  g.lineTo(11, 21.8);
  g.lineTo(9.4, 21.8);
  g.lineTo(9, 18);
  g.lineTo(8.3, 21.8);
  g.lineTo(6.7, 21.8);
  g.lineTo(6.3, 17.2);
  g.closePath();
  g.fill();
  // Faint cool edge on the coat's back, never a stick-figure outline
  g.fillStyle = 'rgba(176, 192, 255, 0.14)';
  g.beginPath();
  g.ellipse(7.3, 13.8, 0.9, 3.4, 0.16, 0, TAU);
  g.fill();
  // Rounded helmet head
  g.fillStyle = '#080c1a';
  g.beginPath();
  g.arc(9.1, 8.1, 2.55, 0, TAU);
  g.fill();
  // Soft warm golden lantern bloom + tiny warm core held forward
  const glow = g.createRadialGradient(13.1, 12.2, 0, 13.1, 12.2, 4.2);
  glow.addColorStop(0, 'rgba(255, 236, 196, 0.98)');
  glow.addColorStop(0.22, 'rgba(255, 208, 147, 0.68)');
  glow.addColorStop(0.52, 'rgba(255, 208, 147, 0.24)');
  glow.addColorStop(1, 'rgba(255, 208, 147, 0)');
  g.fillStyle = glow;
  g.beginPath();
  g.arc(13.1, 12.2, 4.2, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255, 232, 186, 0.92)';
  g.beginPath();
  g.arc(13.1, 12.2, 0.85, 0, TAU);
  g.fill();
  return c;
}

/** Pre-rendered soft radial halo sprite per star colour; avoids per-frame gradients. */
function makeHaloSprite(rgb: string): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = 48;
  sprite.height = 48;
  const g = sprite.getContext('2d');
  if (!g) return sprite;
  const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  grad.addColorStop(0, `rgba(${rgb}, 0.85)`);
  grad.addColorStop(0.3, `rgba(${rgb}, 0.26)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(24, 24, 24, 0, TAU);
  g.fill();
  return sprite;
}

/** Pre-rendered soft 6px radial halo + bright core; avoids per-frame gradients. */
function makeGlowSprite(coreRgb: string, haloRgb: string): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = 48;
  sprite.height = 48;
  const g = sprite.getContext('2d');
  if (!g) return sprite;
  const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  grad.addColorStop(0, `rgba(${coreRgb}, 0.95)`);
  grad.addColorStop(0.18, `rgba(${coreRgb}, 0.85)`);
  grad.addColorStop(0.34, `rgba(${haloRgb}, 0.42)`);
  grad.addColorStop(0.68, `rgba(${haloRgb}, 0.1)`);
  grad.addColorStop(1, `rgba(${haloRgb}, 0)`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(24, 24, 24, 0, TAU);
  g.fill();
  return sprite;
}

export function initMobileSky(canvas: HTMLCanvasElement, options: MobileSkyOptions = {}): MobileSkyController {
  const rawCtx = canvas.getContext('2d', { alpha: true });
  if (!rawCtx) return { dispose() {}, setScrollOverride() {} };
  const ctx: CanvasRenderingContext2D = rawCtx;
  canvas.hidden = false;
  const reduced = !!options.reduced;
  const stars = buildStars();
  const orbitFlecks = buildOrbitFlecks();
  const ringFlecks = buildRingFlecks();
  const haloSprites = new Map<string, HTMLCanvasElement>();
  for (const [rgb] of PALETTE) haloSprites.set(rgb, makeHaloSprite(rgb));
  const rootStyle = window.getComputedStyle(document.documentElement);
  const headerH = parseFloat(rootStyle.getPropertyValue('--header-h')) || 72;
  const deepMistA = buildMobileMistSprite({ width: 160, height: 220, seed: 17, angleRad: 0.32, kind: 'deep' });
  const deepMistB = buildMobileMistSprite({ width: 148, height: 204, seed: 41, angleRad: -0.26, kind: 'deep' });
  const veilMist = buildMobileMistSprite({ width: 144, height: 196, seed: 73, angleRad: 0.22, kind: 'veil' });
  const mistLayers: MistLayer[] = [
    // Deep nocturnal indigo + fine aurora thread in upper-left/edge void
    { canvas: deepMistA, cx: 0.32, cy: 0.20, scaleW: 1.48, alpha: 0.48, swayX: 0.042, swayY: 0.022, speedX: 0.075, speedY: 0.055, phase: 0.6, par: 0.022 },
    // Lower/outer counter-drifting midnight silk ribbon
    { canvas: deepMistB, cx: 0.70, cy: 0.62, scaleW: 1.40, alpha: 0.36, swayX: 0.036, swayY: 0.020, speedX: -0.062, speedY: 0.048, phase: 2.3, par: 0.034 },
    // Ultra-sheer peripheral aurora/periwinkle gossamer thread
    { canvas: veilMist, cx: 0.42, cy: 0.34, scaleW: 1.32, alpha: 0.22, swayX: 0.050, swayY: 0.026, speedX: 0.092, speedY: -0.068, phase: 1.4, par: 0.050 },
  ];
  const scoutSprite = makeScoutSprite();
  const b612Sprite = makeB612Sprite();
  const walkerSprite = makeWalkerSprite();
  const meteorHead = reduced ? null : makeGlowSprite(HEAD_RGB, '255, 208, 147');
  const tailFill = `rgba(${TAIL_RGB}, 0.5)`;
  const headStroke = `rgba(${HEAD_RGB}, 0.85)`;
  const meteorRng = makeRng(0x5c007);
  let meteorWait = 1.6;
  let meteorActive = false;
  let meteorElapsed = 0;
  let meteorX0 = 0;
  let meteorY0 = 0;
  let meteorDX = 0;
  let meteorDY = 0;
  let prevMs = -1;
  let scrollOverride: number | null = null;

  let width = 1;
  let height = 1;
  let dpr = 1;
  let raf = 0;
  let resizeRaf = 0;
  let running = false;
  let disposed = false;
  let lastDraw = -1e9;

  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    width = Math.max(1, w);
    height = Math.max(1, h);
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // Assigning canvas.width resets the 2D transform; scale once to logical CSS pixels.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(ms: number) {
    if (disposed) return;
    lastDraw = ms;
    const t = reduced ? 0 : ms / 1000;
    const scroll = scrollOverride ?? (window.scrollY || 0);
    const dt = reduced || prevMs < 0 ? 0 : Math.min(0.1, Math.max(0, (ms - prevMs) / 1000));
    if (!reduced) prevMs = ms;
    ctx.clearRect(0, 0, width, height);

    // Pre-rendered procedural gossamer silk mist layers (0 per-frame gradient allocations).
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'screen';
    for (const m of mistLayers) {
      const drawW = width * m.scaleW;
      const drawH = drawW * (m.canvas.height / m.canvas.width);
      const sx = reduced ? 0 : Math.sin(t * m.speedX + m.phase) * width * m.swayX;
      const sy = reduced ? 0 : Math.cos(t * m.speedY + m.phase) * height * m.swayY;
      // Bounded vertical parallax avoids hard wrap seams
      const py = Math.max(-height * 0.14, Math.min(height * 0.14, -scroll * m.par));
      const dx = m.cx * width - drawW * 0.5 + sx;
      const dy = m.cy * height - drawH * 0.5 + sy + py;
      ctx.globalAlpha = m.alpha;
      ctx.drawImage(m.canvas, dx, dy, drawW, drawH);
    }
    ctx.restore();

    const spanY = height + 24;
    for (const s of stars) {
      const px = s.x * width;
      const py = wrap(s.y * spanY - scroll * s.par, spanY) - 12;
      const twinkle = reduced ? 1 : 0.62 + 0.38 * Math.sin(t * s.speed + s.phase);
      if (s.halo) {
        const hr = s.r * 7;
        const sprite = haloSprites.get(s.rgb);
        if (sprite) {
          const prevAlpha = ctx.globalAlpha;
          ctx.globalAlpha = 0.28 * twinkle;
          ctx.drawImage(sprite, px - hr, py - hr, hr * 2, hr * 2);
          ctx.globalAlpha = prevAlpha;
        }
      }
      ctx.fillStyle = `rgba(${s.rgb}, ${(s.a * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, s.r, 0, TAU);
      ctx.fill();
    }

    // Accent 1a: subtle dust flecks along Aurelia's tilted poster ring plane (two nested ringlets).
    {
      const cx = RING_PLANE.cx * width;
      const cy = RING_PLANE.cy * height - scroll * RING_PLANE.par;
      const rx = RING_PLANE.rx * width;
      const ry = RING_PLANE.ry * width;
      const ct = Math.cos(RING_PLANE.tilt);
      const st = Math.sin(RING_PLANE.tilt);
      for (const f of ringFlecks) {
        const fa = f.angle + t * f.speed;
        const fx0 = Math.cos(fa) * rx * f.radius;
        const fy0 = Math.sin(fa) * ry * f.radius + f.yOff;
        const fx = cx + fx0 * ct - fy0 * st;
        const fy = cy + fx0 * st + fy0 * ct;
        const backDim = Math.sin(fa) < -0.2 ? 0.42 : 1;
        ctx.fillStyle = `rgba(${f.rgb}, ${(f.alpha * backDim).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, TAU);
        ctx.fill();
      }
    }

    // Accent 1b: Keplerian dust wake + Armillary Scout around Aurelia (replaces rigid wireframe ellipse).
    {
      const cx = SCOUT_ORBIT.cx * width;
      const cy = SCOUT_ORBIT.cy * height - scroll * SCOUT_ORBIT.par;
      const rx = SCOUT_ORBIT.rx * width;
      const ry = SCOUT_ORBIT.ry * width;
      const ang = t * SCOUT_ORBIT.speed + SCOUT_ORBIT.phase;
      const ct = Math.cos(SCOUT_ORBIT.tilt);
      const st = Math.sin(SCOUT_ORBIT.tilt);
      for (const f of orbitFlecks) {
        const fa = f.wake ? ang - f.lag : f.lag + t * SCOUT_ORBIT.speed * (1 - f.rOff * 1.5);
        const fr = 1 + f.rOff;
        const fx0 = Math.cos(fa) * rx * fr;
        const fy0 = Math.sin(fa) * ry * fr + f.yOff;
        const fx = cx + fx0 * ct - fy0 * st;
        const fy = cy + fx0 * st + fy0 * ct;
        // Softly dim flecks passing behind Aurelia's shadow side
        const backDim = Math.sin(fa) < -0.25 ? 0.35 : 1;
        ctx.fillStyle = f.warm
          ? `rgba(255, 208, 147, ${(f.alpha * backDim).toFixed(3)})`
          : `rgba(176, 192, 255, ${(f.alpha * backDim).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, TAU);
        ctx.fill();
      }
      const ex = Math.cos(ang) * rx;
      const ey = Math.sin(ang) * ry;
      const px = cx + ex * ct - ey * st;
      const py = cy + ex * st + ey * ct;
      const tx = -Math.sin(ang) * rx * SCOUT_ORBIT.speed;
      const ty = Math.cos(ang) * ry * SCOUT_ORBIT.speed;
      const heading = Math.atan2(tx * st + ty * ct, tx * ct - ty * st);
      if (!reduced) {
        const cycle = t % 9.2;
        if (cycle < 1.2) {
          const sp = Math.sin((cycle / 1.2) * Math.PI);
          ctx.save();
          ctx.globalAlpha = sp * 0.24;
          ctx.fillStyle = 'rgb(136, 242, 200)';
          ctx.beginPath();
          ctx.moveTo(px, py);
          const toX = cx - px;
          const toY = cy - py;
          const len = Math.hypot(toX, toY) || 1;
          const nx = -toY / len;
          const ny = toX / len;
          const bx = px + toX * 0.72;
          const by = py + toY * 0.72;
          ctx.lineTo(bx + nx * 8, by + ny * 8);
          ctx.lineTo(bx - nx * 8, by - ny * 8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(heading);
      ctx.drawImage(scoutSprite, -22, -12, 44, 24);
      ctx.restore();
    }

    // Accent 2: B-612 obsidian moonlet + glowing horizon walker, kept safely below the header while scrolling.
    const mx = 0.82 * width;
    const my = Math.max(headerH + 64, 0.165 * height - scroll * 0.042);
    const mr = 13;
    ctx.drawImage(b612Sprite, mx - 16, my - 16, 32, 32);
    const wTheta = reduced ? 0.22 : Math.sin(t * 0.55) * 0.46;
    const hopC = reduced ? 0 : (t % 4.5);
    const wHop = !reduced && hopC >= 1.4 && hopC < 2.55 ? 4 * 5.2 * ((hopC - 1.4) / 1.15) * (1 - (hopC - 1.4) / 1.15) : 0;
    const wx = mx + Math.sin(wTheta) * (mr + wHop);
    const wy = my - Math.cos(wTheta) * (mr + wHop);
    const facingLeft = !reduced && Math.cos(t * 0.55) < 0;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(wTheta);
    if (facingLeft) ctx.scale(-1, 1);
    ctx.drawImage(walkerSprite, -6.5, -15, 13, 17);
    ctx.restore();

    // Frequent sleek tapered shooting star; frozen/off under reduced motion.
    if (!reduced) {
      meteorWait -= dt;
      if (meteorActive) {
        meteorElapsed += dt;
        if (meteorElapsed >= METEOR_DURATION) {
          meteorActive = false;
          meteorElapsed = 0;
        }
      }
      if (!meteorActive && meteorWait <= 0) {
        meteorWait = 3.2 + meteorRng() * 2.3;
        meteorActive = true;
        meteorElapsed = 0;
        const ltr = meteorRng() < 0.5;
        meteorX0 = (ltr ? 0.08 : 0.92) * width + (meteorRng() - 0.5) * 0.16 * width;
        meteorY0 = (0.1 + meteorRng() * 0.28) * height;
        meteorDX = (ltr ? 1 : -1) * (0.34 + meteorRng() * 0.16) * width;
        meteorDY = (0.22 + meteorRng() * 0.16) * height;
      }
      if (meteorActive) {
        const p = Math.min(1, meteorElapsed / METEOR_DURATION);
        const fade = Math.min(1, p / 0.15) * Math.min(1, (1 - p) / 0.25);
        if (fade > 0.001) {
          const hx = meteorX0 + meteorDX * p;
          const hy = meteorY0 + meteorDY * p;
          const tailP = Math.max(0, p - 0.2);
          const tx = meteorX0 + meteorDX * tailP;
          const ty = meteorY0 + meteorDY * tailP;
          const dx = hx - tx;
          const dy = hy - ty;
          const segLen = Math.sqrt(dx * dx + dy * dy) || 1;
          const nx = -dy / segLen;
          const ny = dx / segLen;
          const hw = 1.35;
          // Tapered periwinkle tail + pearl-gold inner streak & faded head sprite (zero per-frame allocs).
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.fillStyle = tailFill;
          ctx.beginPath();
          ctx.moveTo(hx + nx * hw, hy + ny * hw);
          ctx.lineTo(tx, ty);
          ctx.lineTo(hx - nx * hw, hy - ny * hw);
          ctx.closePath();
          ctx.fill();
          const mx = tx + dx * 0.42;
          const my = ty + dy * 0.42;
          ctx.strokeStyle = headStroke;
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          if (meteorHead) ctx.drawImage(meteorHead, hx - 5, hy - 5, 10, 10);
          ctx.restore();
        }
      }
    }
  }

  function loop(now: number) {
    raf = 0;
    if (!running || disposed || document.hidden) return;
    // Throttle redraws to ~30 fps to keep mobile battery cool.
    if (now - lastDraw >= 32) draw(now);
    raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (reduced || running || disposed || document.hidden) return;
    running = true;
    lastDraw = -1e9;
    raf = requestAnimationFrame(loop);
  }

  function stopLoop() {
    running = false;
    prevMs = -1;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  const onVisibility = () => {
    if (document.hidden) stopLoop();
    else if (!reduced) startLoop();
  };

  const onResize = () => {
    if (disposed) return;
    if (reduced) {
      // Single crisp static frame, still zero animation loop.
      resize();
      draw(0);
      return;
    }
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      if (disposed || document.hidden) return;
      resize();
      lastDraw = -1e9;
      if (!running) draw(performance.now());
    });
  };

  resize();
  if (reduced) {
    draw(0);
  } else {
    draw(performance.now());
    startLoop();
  }
  addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  return {
    dispose() {
      disposed = true;
      stopLoop();
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = 0;
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      ctx.clearRect(0, 0, width, height);
      deepMistA.width = deepMistA.height = 0;
      deepMistB.width = deepMistB.height = 0;
      veilMist.width = veilMist.height = 0;
      scoutSprite.width = scoutSprite.height = 0;
      b612Sprite.width = b612Sprite.height = 0;
      walkerSprite.width = walkerSprite.height = 0;
      for (const sprite of haloSprites.values()) sprite.width = sprite.height = 0;
      if (meteorHead) meteorHead.width = meteorHead.height = 0;
      canvas.hidden = true;
    },
    setScrollOverride(y: number | null) {
      scrollOverride = y;
    },
  };
}
