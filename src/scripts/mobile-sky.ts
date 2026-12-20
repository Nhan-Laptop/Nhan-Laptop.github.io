/* Lightweight Canvas 2D ethereal starlight overlay for the mobile homepage.
 * Pairs with public/galaxy-poster.webp: ~110 tinted stars, soft halos on the brightest,
 * and two faint drifting nebula wisps. No Three.js, no layout reads in the draw loop. */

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

const wrap = (v: number, span: number) => ((v % span) + span) % span;

export function initMobileSky(canvas: HTMLCanvasElement, options: MobileSkyOptions = {}): () => void {
  const rawCtx = canvas.getContext('2d', { alpha: true });
  if (!rawCtx) return () => {};
  const ctx: CanvasRenderingContext2D = rawCtx;
  canvas.hidden = false;
  const reduced = !!options.reduced;
  const stars = buildStars();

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
    canvas.hidden = true;
  };
}
