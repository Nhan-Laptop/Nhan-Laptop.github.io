/**
 * Shared procedural cosmic-mist parameters, chapter choreography, and pure-JS
 * Canvas 2D silk-sprite synthesizer (zero Three.js imports — safe for mobile).
 *
 * Option B: "Velvet Nebula Haze"
 * - Deep Silk backdrop + ultra-sheer Foreground Gossamer Veil
 * - Irrational tap scales (1.0 / 1.618 / 2.37) + non-orthogonal rotations (0° / 37° / -53°)
 * - Palette locked strictly to DESIGN.md observatory tokens
 */

export type Vec3 = readonly [number, number, number];

/** Curated phase so t=0 (poster, reduced-motion, first live frame) shows an S-curved bridge. */
export const MIST_HERO_PHASE = 14.2;

/** Linear HDR observatory accent tokens (DESIGN.md tokens converted to linear-sRGB). */
const LINEAR_PALETTE = {
  periwinkle: [0.434, 0.527, 1.0] as Vec3,   // --color-nebula (#b0c0ff)
  gold: [1.0, 0.631, 0.292] as Vec3,         // --color-star (#ffd093)
  aurora: [0.246, 0.888, 0.578] as Vec3,     // --color-aurora (#88f2c8)
  rose: [1.0, 0.381, 0.527] as Vec3,         // --color-rose (#ffa6c0)
} as const;

/** Matching sRGB byte triplets for Canvas 2D sprite synthesis (same DESIGN.md tokens). */
const SRGB_PALETTE = {
  indigo: [36, 28, 96] as Vec3,
  violet: [92, 66, 178] as Vec3,
  periwinkle: [176, 192, 255] as Vec3,       // --color-nebula (#b0c0ff)
  gold: [255, 208, 147] as Vec3,             // --color-star (#ffd093)
  aurora: [136, 242, 200] as Vec3,           // --color-aurora (#88f2c8)
} as const;

export interface MistKey {
  /** Deep silk intensity multiplier. */
  deepStrength: number;
  /** Foreground veil intensity multiplier (0 disables on chapter/mode). */
  veilStrength: number;
  /** Shadow / base body tint (linear RGB). */
  colShadow: Vec3;
  /** Mid-body violet/nebula tint (linear RGB). */
  colMid: Vec3;
  /** Silk filament crest rim tint (linear RGB). */
  colRim: Vec3;
  /** Celestial scatter / chapter accent tint (linear RGB). */
  colAccent: Vec3;
  /** Chapter accent blend weight on outer silk crests. */
  accentAmt: number;
  /** Projected-core halo scatter weight. */
  coreScatter: number;
  /** Central subject dip radius & strength [radius, strength]. */
  centerDip: readonly [number, number];
  /** Screen-space soft text calm-zone [cx, cy, rx, ry] + strength. */
  guard: readonly [number, number, number, number];
  guardAmt: number;
  /** Horizontal composition bias [left, right] (never crushes left void to 0). */
  maskX: readonly [number, number];
  /** Vertical composition bias [bottom, top]. */
  maskY: readonly [number, number];
  /** Base UV flow direction (dx, dy) and scale. */
  flowX: number;
  flowY: number;
  scale: number;
  warp: number;
}

/** Six homepage chapters aligned 1:1 with POSES in src/scripts/home.ts. */
export const MIST_HOME_KEYS: readonly MistKey[] = [
  // 0 · #top (Hello) — Galaxy right (72%), Hero left: silk bridges right spiral into left void
  {
    deepStrength: 1.34,
    veilStrength: 1.18,
    colShadow: [0.020, 0.015, 0.095],
    colMid: [0.078, 0.048, 0.275],
    colRim: LINEAR_PALETTE.periwinkle,
    colAccent: LINEAR_PALETTE.gold,
    accentAmt: 0.12,
    coreScatter: 0.62,
    centerDip: [0.22, 0.34],
    guard: [0.26, 0.50, 0.28, 0.30],
    guardAmt: 0.20, // gentle calm pocket under Hero copy — lets silk breathe across left void while WCAG >= 5.5:1
    maskX: [1.0, 0.78],
    maskY: [0.95, 0.88],
    flowX: -0.92,
    flowY: -0.26,
    scale: 0.44,
    warp: 0.105,
  },
  // 1 · #latest — Galaxy left (28%), glass card right: cooler indigo/periwinkle tide
  {
    deepStrength: 1.15,
    veilStrength: 0.98,
    colShadow: [0.016, 0.014, 0.086],
    colMid: [0.064, 0.044, 0.260],
    colRim: LINEAR_PALETTE.periwinkle,
    colAccent: [0.34, 0.68, 0.86],
    accentAmt: 0.16,
    coreScatter: 0.46,
    centerDip: [0.25, 0.38],
    guard: [0.72, 0.50, 0.30, 0.38],
    guardAmt: 0.32,
    maskX: [0.95, 0.86],
    maskY: [0.90, 0.90],
    flowX: 0.86,
    flowY: -0.22,
    scale: 0.48,
    warp: 0.10,
  },
  // 2 · #building — Arm close-up right (70%), project cards left: whisper aurora-mint ionized silk
  {
    deepStrength: 1.27,
    veilStrength: 1.12,
    colShadow: [0.014, 0.024, 0.082],
    colMid: [0.052, 0.068, 0.235],
    colRim: [0.46, 0.72, 0.95],
    colAccent: LINEAR_PALETTE.aurora,
    accentAmt: 0.36,
    coreScatter: 0.58,
    centerDip: [0.24, 0.30],
    guard: [0.32, 0.48, 0.32, 0.36],
    guardAmt: 0.28,
    maskX: [0.92, 1.0],
    maskY: [0.88, 0.92],
    flowX: -0.88,
    flowY: 0.24,
    scale: 0.46,
    warp: 0.11,
  },
  // 3 · #writeups — Edge-on galactic band + 4-col grid: restrained warm gold edge scatter
  {
    deepStrength: 0.98,
    veilStrength: 0.66,
    colShadow: [0.020, 0.014, 0.076],
    colMid: [0.070, 0.040, 0.215],
    colRim: [0.68, 0.66, 0.90],
    colAccent: LINEAR_PALETTE.gold,
    accentAmt: 0.30,
    coreScatter: 0.68,
    centerDip: [0.28, 0.48],
    guard: [0.40, 0.42, 0.40, 0.26],
    guardAmt: 0.36,
    maskX: [0.86, 0.86],
    maskY: [0.80, 0.90],
    flowX: -0.96,
    flowY: 0.08,
    scale: 0.52,
    warp: 0.095,
  },
  // 4 · #learning — Bulge + Nyx close-up left (exposure 0.562), study cards right: rich violet/periwinkle cradle
  {
    deepStrength: 1.13,
    veilStrength: 0.74,
    colShadow: [0.020, 0.015, 0.095],
    colMid: [0.082, 0.050, 0.295],
    colRim: LINEAR_PALETTE.periwinkle,
    colAccent: [0.72, 0.60, 0.98],
    accentAmt: 0.22,
    coreScatter: 0.54,
    centerDip: [0.28, 0.42],
    guard: [0.72, 0.50, 0.30, 0.40],
    guardAmt: 0.38,
    maskX: [0.98, 0.82],
    maskY: [0.85, 0.94],
    flowX: 0.84,
    flowY: 0.26,
    scale: 0.50,
    warp: 0.105,
  },
  // 5 · #now — Wide panorama: calm nocturnal indigo + delicate gold/rose dusk in upper sky
  {
    deepStrength: 1.15,
    veilStrength: 0.82,
    colShadow: [0.018, 0.013, 0.088],
    colMid: [0.072, 0.038, 0.245],
    colRim: [0.60, 0.62, 0.96],
    colAccent: LINEAR_PALETTE.rose,
    accentAmt: 0.20,
    coreScatter: 0.46,
    centerDip: [0.25, 0.42],
    guard: [0.50, 0.74, 0.46, 0.25],
    guardAmt: 0.40,
    maskX: [0.92, 0.92],
    maskY: [0.66, 1.0],
    flowX: -0.82,
    flowY: -0.20,
    scale: 0.40,
    warp: 0.095,
  },
];

/** Dedicated restrained preset for /universe.html (26 post stars crisp, 0 foreground veil). */
export const MIST_UNIVERSE_KEY: MistKey = {
  deepStrength: 0.55,
  veilStrength: 0.0,
  colShadow: [0.016, 0.013, 0.080],
  colMid: [0.058, 0.036, 0.230],
  colRim: [0.40, 0.48, 0.92],
  colAccent: [0.24, 0.30, 0.70], // cool only — zero gold/cyan noise behind category stars
  accentAmt: 0.0,
  coreScatter: 0.0,
  centerDip: [0.36, 0.78], // wide hollow over the 26 spiral post stars
  guard: [0.20, 0.18, 0.28, 0.20], // protects top-left title + .chip-toggle filters
  guardAmt: 0.60,
  maskX: [0.90, 0.90],
  maskY: [0.82, 0.86],
  flowX: -0.85,
  flowY: -0.22,
  scale: 0.44,
  warp: 0.088,
};

/** Portrait mobile poster key (?poster&variant=mobile, 900x1600): bridges lower spiral into upper dark sky. */
export const MIST_PORTRAIT_KEY: MistKey = {
  ...MIST_HOME_KEYS[0],
  deepStrength: 1.24,
  veilStrength: 0.96,
  guard: [0.50, 0.30, 0.42, 0.26],
  guardAmt: 0.18,
  maskX: [0.94, 0.94],
  maskY: [0.88, 0.98],
  flowX: 0.34,
  flowY: 0.88,
  scale: 0.52,
  warp: 0.10,
};

export type MutableMistKey = {
  -readonly [K in keyof MistKey]: MistKey[K] extends readonly number[]
    ? { -readonly [I in keyof MistKey[K]]: MistKey[K][I] }
    : MistKey[K];
};

export function createMutableMistKey(): MutableMistKey {
  const k = MIST_HOME_KEYS[0];
  return {
    deepStrength: k.deepStrength,
    veilStrength: k.veilStrength,
    colShadow: [...k.colShadow],
    colMid: [...k.colMid],
    colRim: [...k.colRim],
    colAccent: [...k.colAccent],
    accentAmt: k.accentAmt,
    coreScatter: k.coreScatter,
    centerDip: [...k.centerDip],
    guard: [...k.guard],
    guardAmt: k.guardAmt,
    maskX: [...k.maskX],
    maskY: [...k.maskY],
    flowX: k.flowX,
    flowY: k.flowY,
    scale: k.scale,
    warp: k.warp,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

function lerp3(out: [number, number, number], a: Vec3, b: Vec3, t: number) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

export function interpolateMistKey(keys: readonly MistKey[], progress: number, out: MutableMistKey): MutableMistKey {
  const n = keys.length;
  const clamped = Math.max(0, Math.min(n - 1, progress));
  const i = Math.min(Math.max(0, n - 2), Math.floor(clamped));
  const t = n <= 1 ? 0 : smooth(clamped - i);
  const a = keys[i];
  const b = keys[Math.min(n - 1, i + 1)];

  out.deepStrength = lerp(a.deepStrength, b.deepStrength, t);
  out.veilStrength = lerp(a.veilStrength, b.veilStrength, t);
  lerp3(out.colShadow, a.colShadow, b.colShadow, t);
  lerp3(out.colMid, a.colMid, b.colMid, t);
  lerp3(out.colRim, a.colRim, b.colRim, t);
  lerp3(out.colAccent, a.colAccent, b.colAccent, t);
  out.accentAmt = lerp(a.accentAmt, b.accentAmt, t);
  out.coreScatter = lerp(a.coreScatter, b.coreScatter, t);
  out.centerDip[0] = lerp(a.centerDip[0], b.centerDip[0], t);
  out.centerDip[1] = lerp(a.centerDip[1], b.centerDip[1], t);
  out.guard[0] = lerp(a.guard[0], b.guard[0], t);
  out.guard[1] = lerp(a.guard[1], b.guard[1], t);
  out.guard[2] = lerp(a.guard[2], b.guard[2], t);
  out.guard[3] = lerp(a.guard[3], b.guard[3], t);
  out.guardAmt = lerp(a.guardAmt, b.guardAmt, t);
  out.maskX[0] = lerp(a.maskX[0], b.maskX[0], t);
  out.maskX[1] = lerp(a.maskX[1], b.maskX[1], t);
  out.maskY[0] = lerp(a.maskY[0], b.maskY[0], t);
  out.maskY[1] = lerp(a.maskY[1], b.maskY[1], t);
  out.flowX = lerp(a.flowX, b.flowX, t);
  out.flowY = lerp(a.flowY, b.flowY, t);
  out.scale = lerp(a.scale, b.scale, t);
  out.warp = lerp(a.warp, b.warp, t);
  return out;
}

/* --------------------------------------------------------------------------
 * Pure-JS offscreen procedural silk-mist synthesizer for mobile-sky.ts
 * Zero external assets, zero Three.js, runs once at boot (~6-12ms).
 * -------------------------------------------------------------------------- */

function hash2(ix: number, iy: number, seed: number): number {
  let x = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  x -= Math.floor(x);
  return x;
}

function vnoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmJs(x: number, y: number, seed: number, octaves = 4): number {
  let v = 0;
  let a = 0.5;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i++) {
    v += a * vnoise(px, py, seed + i * 13.7);
    // Non-orthogonal ~37° rotation + irrational scale to eliminate grid artifacts
    const nx = (px * 0.7986 - py * 0.6018) * 1.97 + 1.3;
    const ny = (px * 0.6018 + py * 0.7986) * 1.97 + 2.7;
    px = nx;
    py = ny;
    a *= 0.5;
  }
  return v;
}

function ridgeJs(x: number, y: number, seed: number): number {
  let v = 0;
  let a = 0.52;
  let px = x;
  let py = y;
  for (let i = 0; i < 3; i++) {
    const n = 1 - Math.abs(vnoise(px, py, seed + i * 19.3) * 2 - 1);
    v += a * n * n;
    const nx = (px * 0.6018 + py * 0.7986) * 2.07 + 3.1;
    const ny = (-px * 0.7986 + py * 0.6018) * 2.07 + 1.7;
    px = nx;
    py = ny;
    a *= 0.48;
  }
  return Math.min(1, v);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function ignJs(x: number, y: number): number {
  const f = (x * 0.06711056 + y * 0.00583715) % 1;
  const g = (52.9829189 * f) % 1;
  return g < 0 ? g + 1 : g;
}

export interface MobileMistSpriteSpec {
  width: number;
  height: number;
  seed: number;
  angleRad: number;
  /** 'deep' = indigo/violet silk + periwinkle crests; 'veil' = sparse silver-aurora/gold threads. */
  kind: 'deep' | 'veil';
}

/** Synthesize a soft, edge-faded procedural silk-mist sprite canvas once at boot. */
export function buildMobileMistSprite(spec: MobileMistSpriteSpec): HTMLCanvasElement {
  const { width, height, seed, angleRad, kind } = spec;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const img = ctx.createImageData(width, height);
  const data = img.data;
  const ca = Math.cos(angleRad);
  const sa = Math.sin(angleRad);

  for (let py = 0; py < height; py++) {
    const ny = (py / (height - 1)) * 2 - 1;
    for (let px = 0; px < width; px++) {
      const nx = (px / (width - 1)) * 2 - 1;
      // Radial edge fade guarantees exact alpha === 0 on 100% of border pixels (rad >= 1.0 > 0.92)
      const rad = Math.hypot(nx, ny);
      const env = 1 - smoothstep(0.30, 0.92, rad);
      if (env <= 0.002) continue;

      // Anisotropic rotated flow space
      const rx = nx * ca - ny * sa;
      const ry = nx * sa + ny * ca;
      const ux = rx * 1.15;
      const uy = ry * 2.15;

      // Divergence-free-ish curl warp via finite difference
      const eps = 0.06;
      const pX1 = fbmJs(ux + eps + 2.1, uy + 1.3, seed + 5, 3);
      const pX0 = fbmJs(ux - eps + 2.1, uy + 1.3, seed + 5, 3);
      const pY1 = fbmJs(ux + 2.1, uy + eps + 1.3, seed + 5, 3);
      const pY0 = fbmJs(ux + 2.1, uy - eps + 1.3, seed + 5, 3);
      const cx = (pY1 - pY0) * 3.8;
      const cy = -(pX1 - pX0) * 3.8;

      const macro = smoothstep(0.24, 0.76, fbmJs(ux * 0.85 + cx * 0.25, uy * 0.85 + cy * 0.25, seed + 11, 3));
      // Irrational-scale, rotated second & third silk ridge layers (full [0,1] range)
      const wx1 = ux * 1.618 + cx * 0.45;
      const wy1 = uy * 1.618 + cy * 0.45;
      const r1 = smoothstep(0.22, 0.80, ridgeJs(wx1 * 0.7986 - wy1 * 0.6018, wx1 * 0.6018 + wy1 * 0.7986, seed + 29));

      const wx2 = ux * 2.37 - cx * 0.34;
      const wy2 = uy * 2.37 - cy * 0.34;
      const r2 = smoothstep(0.20, 0.80, ridgeJs(wx2 * 0.6018 + wy2 * 0.7986, -wx2 * 0.7986 + wy2 * 0.6018, seed + 47));

      const pocket = smoothstep(0.18, 0.76, macro);
      const silk = smoothstep(0.24, 0.86, r1) * (0.45 + 0.55 * r2) * smoothstep(0.10, 0.66, macro);

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (kind === 'deep') {
        const body = pocket * (0.34 + 0.66 * r1) * env;
        const crest = silk * env;
        // Hollow heavy flat billows so dark obsidian gaps remain crisp
        const hollow = 1 - 0.34 * smoothstep(0.74, 0.98, macro) * (1 - smoothstep(0.32, 0.72, r1));
        const bAmt = body * hollow;
        // Luminous nocturnal indigo -> royal nebula violet -> periwinkle silk crests
        const mixV = smoothstep(0.14, 0.76, bAmt * 0.65 + crest * 0.55);
        const [ir, ig, ib] = SRGB_PALETTE.indigo;
        const [vr, vg, vb] = SRGB_PALETTE.violet;
        const [pr, pg, pb] = SRGB_PALETTE.periwinkle;
        r = (ir + (vr - ir) * mixV) * bAmt + pr * crest * 0.68;
        g = (ig + (vg - ig) * mixV) * bAmt + pg * crest * 0.74;
        b = (ib + (vb - ib) * mixV) * bAmt + pb * crest * 0.92;
        a = Math.min(1, bAmt * 0.86 + crest * 0.78);
      } else {
        // Ultra-sparse gossamer accent threads (periwinkle + whisper aurora top / warm gold bottom)
        const thread = smoothstep(0.34, 0.86, r1 * 0.65 + r2 * 0.50) * smoothstep(0.18, 0.70, macro) * env;
        const warm = smoothstep(-0.10, 0.78, ny);
        const mint = smoothstep(0.15, -0.75, ny) * smoothstep(0.42, 0.82, r2);
        const [pr, pg, pb] = SRGB_PALETTE.periwinkle;
        const [gr, gg, gb] = SRGB_PALETTE.gold;
        const [ar, ag, ab] = SRGB_PALETTE.aurora;
        r = (pr * (1 - warm) + gr * warm) * (1 - mint * 0.42) + ar * mint * 0.42;
        g = (pg * (1 - warm) + gg * warm) * (1 - mint * 0.42) + ag * mint * 0.42;
        b = (pb * (1 - warm) + gb * warm) * (1 - mint * 0.42) + ab * mint * 0.42;
        a = Math.min(1, thread * 0.92);
      }

      if (a <= 0.004) continue;
      // Static IGN dither to prevent 8-bit banding in dark mobile sky
      const d = (ignJs(px, py) - 0.5) * 1.4;
      const idx = (py * width + px) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r + d)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g + d)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b + d)));
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
