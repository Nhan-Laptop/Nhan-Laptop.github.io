/* Lightweight Canvas 2D ethereal starlight overlay for the mobile homepage.
 * Pairs with public/galaxy-poster.webp: ~110 tinted stars, soft halos on the brightest,
 * two faint drifting nebula wisps, a recurring shooting star, and two tiny orbiting
 * satellites with hairline orbit rings. No Three.js, no layout reads in the draw loop. */

export interface MobileSkyOptions {
  reduced?: boolean;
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

interface Wisp {
  rgb: string;
  x: number;
  y: number;
  radius: number;
  phase: number;
  drift: number;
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

const WISPS: Wisp[] = [
  { rgb: '176, 192, 255', x: 0.26, y: 0.3, radius: 0.68, phase: 0.4, drift: 0.05 },
  { rgb: '255, 208, 147', x: 0.76, y: 0.62, radius: 0.56, phase: 2.2, drift: -0.04 },
];

const SATELLITES: Satellite[] = [
  // Portrait Aurelia (0.72w, 0.52h) — pearl satellite, slow prograde orbit.
  { cx: 0.72, cy: 0.52, rx: 0.15, ry: 0.048, tilt: -0.32, speed: 0.42, phase: 0.62, par: 0.035, size: 12 },
  // Portrait Vesper (0.59w, 0.37h) — mint satellite, counter-rotating whisper orbit.
  { cx: 0.59, cy: 0.37, rx: 0.08, ry: 0.032, tilt: 0.42, speed: -0.34, phase: 2.15, par: 0.055, size: 10 },
];

const METEOR_DURATION = 0.75;
const ORBIT_STROKE = 'rgba(176, 192, 255, 0.14)';
const TAIL_RGB = '176, 192, 255';
const HEAD_RGB = '255, 241, 210';

const wrap = (v: number, span: number) => ((v % span) + span) % span;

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

export function initMobileSky(canvas: HTMLCanvasElement, options: MobileSkyOptions = {}): () => void {
  const rawCtx = canvas.getContext('2d', { alpha: true });
  if (!rawCtx) return () => {};
  const ctx: CanvasRenderingContext2D = rawCtx;
  canvas.hidden = false;
  const reduced = !!options.reduced;
  const stars = buildStars();
  const satAurelia = makeGlowSprite('255, 241, 210', '255, 208, 147');
  const satVesper = makeGlowSprite('190, 255, 228', '136, 242, 200');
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
    const scroll = window.scrollY || 0;
    const dt = reduced || prevMs < 0 ? 0 : Math.min(0.1, Math.max(0, (ms - prevMs) / 1000));
    if (!reduced) prevMs = ms;
    ctx.clearRect(0, 0, width, height);

    for (const wisp of WISPS) {
      const parallax = wrap(scroll * 0.04, height * 0.5) - height * 0.25;
      const cx = (wisp.x + Math.sin(t * wisp.drift + wisp.phase) * 0.08) * width;
      const cy = (wisp.y + Math.cos(t * wisp.drift * 0.8 + wisp.phase) * 0.06) * height - parallax;
      const radius = wisp.radius * Math.max(width, height);
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, `rgba(${wisp.rgb}, 0.11)`);
      grad.addColorStop(0.5, `rgba(${wisp.rgb}, 0.04)`);
      grad.addColorStop(1, `rgba(${wisp.rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, TAU);
      ctx.fill();
    }

    const spanY = height + 24;
    for (const s of stars) {
      const px = s.x * width;
      const py = wrap(s.y * spanY - scroll * s.par, spanY) - 12;
      const twinkle = reduced ? 1 : 0.62 + 0.38 * Math.sin(t * s.speed + s.phase);
      if (s.halo) {
        const hr = s.r * 7;
        const halo = ctx.createRadialGradient(px, py, 0, px, py, hr);
        halo.addColorStop(0, `rgba(${s.rgb}, ${(0.22 * twinkle).toFixed(3)})`);
        halo.addColorStop(1, `rgba(${s.rgb}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(px, py, hr, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(${s.rgb}, ${(s.a * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, s.r, 0, TAU);
      ctx.fill();
    }

    // Hairline orbit arcs + two tiny glowing orbiting satellites.
    for (let i = 0; i < SATELLITES.length; i++) {
      const sat = SATELLITES[i];
      const cx = sat.cx * width;
      const cy = sat.cy * height - scroll * sat.par;
      const rx = sat.rx * width;
      const ry = sat.ry * width;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sat.tilt);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      ctx.strokeStyle = ORBIT_STROKE;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      const ang = t * sat.speed + sat.phase;
      const ex = Math.cos(ang) * rx;
      const ey = Math.sin(ang) * ry;
      const ct = Math.cos(sat.tilt);
      const st = Math.sin(sat.tilt);
      const px = cx + ex * ct - ey * st;
      const py = cy + ex * st + ey * ct;
      ctx.restore();
      const half = sat.size * 0.5;
      ctx.drawImage(i === 0 ? satAurelia : satVesper, px - half, py - half, sat.size, sat.size);
    }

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

  return () => {
    disposed = true;
    stopLoop();
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = 0;
    removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
    ctx.clearRect(0, 0, width, height);
    satAurelia.width = satAurelia.height = 0;
    satVesper.width = satVesper.height = 0;
    if (meteorHead) meteorHead.width = meteorHead.height = 0;
    canvas.hidden = true;
  };
}
