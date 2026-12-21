/* DUAdapt Observatory Explorable — interactive star-chart runtime for V1–V5.
   Pure TypeScript + SVG DOM + requestAnimationFrame. Zero external dependencies.
   All scales and readouts are strictly qualitative/conceptual (no experimental metrics,
   no undisclosed model architecture, reward, or hyperparameter details). */

type Attrs = Record<string, string | number>;
type Cubic = [Point, Point, Point, Point];

interface Point {
  x: number;
  y: number;
}

interface Seg {
  curve: Cubic;
  reverse?: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

const PAL = {
  void: 'var(--color-void)',
  deep: 'var(--color-deep)',
  panel: 'var(--color-panel)',
  raised: 'var(--color-panel-raised)',
  ink: 'var(--color-ink)',
  mist: 'var(--color-mist)',
  dim: 'var(--color-dim)',
  line: 'var(--color-line)',
  lineStrong: 'var(--color-line-strong)',
  star: 'var(--color-star)',
  nebula: 'var(--color-nebula)',
  aurora: 'var(--color-aurora)',
  rose: 'var(--color-rose)',
} as const;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function fmt(value: number): string {
  return value.toFixed(1);
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

function cubicPoint(c: Cubic, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const cc = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * c[0].x + b * c[1].x + cc * c[2].x + d * c[3].x,
    y: a * c[0].y + b * c[1].y + cc * c[2].y + d * c[3].y,
  };
}

function pathD(c: Cubic): string {
  return `M${fmt(c[0].x)} ${fmt(c[0].y)} C${fmt(c[1].x)} ${fmt(c[1].y)} ${fmt(c[2].x)} ${fmt(c[2].y)} ${fmt(c[3].x)} ${fmt(c[3].y)}`;
}

function curveBetween(a: Point, b: Point, bend: number): Cubic {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * bend;
  const oy = (dx / len) * bend;
  return [
    { x: a.x, y: a.y },
    { x: a.x + dx * 0.3 + ox, y: a.y + dy * 0.3 + oy },
    { x: a.x + dx * 0.7 + ox, y: a.y + dy * 0.7 + oy },
    { x: b.x, y: b.y },
  ];
}

function pointOnSegments(segs: Seg[], u: number): Point {
  if (!segs.length) return { x: 0, y: 0 };
  const scaled = clamp01(u) * segs.length;
  const idx = Math.min(segs.length - 1, Math.floor(scaled));
  const local = clamp01(scaled - idx);
  const seg = segs[idx]!;
  return cubicPoint(seg.curve, seg.reverse ? 1 - local : local);
}

/* ---------- Motion preferences & responsive helpers ---------- */

const mqReduced: MediaQueryList | null =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

function prefersReduced(): boolean {
  return Boolean(mqReduced?.matches);
}

function onReducedChange(cb: (reduced: boolean) => void): void {
  mqReduced?.addEventListener('change', (event) => cb(event.matches));
}

function watchNarrow(cb: (narrow: boolean) => void): void {
  const mq =
    typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 599px)') : null;
  const apply = (): void => cb(Boolean(mq?.matches));
  mq?.addEventListener('change', apply);
  apply();
}

function visibleEnough(entry: IntersectionObserverEntry, threshold: number): boolean {
  const h = entry.boundingClientRect.height || 1;
  const vh = window.innerHeight || 1;
  const effective = Math.min(threshold, (vh * 0.72) / h);
  return entry.isIntersecting && entry.intersectionRatio >= Math.max(0.05, effective);
}

function announce(el: HTMLElement, text: string): void {
  el.textContent = text;
}

/* ---------- Comet-tail pulses (head + fading trailing orbs) ---------- */

class Comet {
  readonly group: SVGGElement;
  private readonly dots: SVGCircleElement[] = [];
  private readonly step: number;

  constructor(
    parent: SVGElement,
    color: string,
    opts: { count?: number; headR?: number; tailR?: number; step?: number } = {},
  ) {
    const count = opts.count ?? 5;
    this.step = opts.step ?? 0.05;
    const headR = opts.headR ?? 3.4;
    const tailR = opts.tailR ?? 2.8;
    this.group = svgEl('g', {});
    for (let i = 0; i < count; i += 1) {
      const r = i === 0 ? headR : Math.max(1, tailR - (i - 1) * 0.38);
      const dot = svgEl('circle', {
        r,
        fill: color,
        opacity: 0,
        'pointer-events': 'none',
      });
      this.dots.push(dot);
      this.group.append(dot);
    }
    parent.append(this.group);
  }

  setColor(color: string): void {
    for (const dot of this.dots) dot.setAttribute('fill', color);
  }

  setVisible(visible: boolean): void {
    this.group.setAttribute('display', visible ? 'inline' : 'none');
  }

  place(
    pointAt: (u: number) => Point,
    u: number,
    opts: { wrap?: boolean; fade?: number; hidden?: boolean } = {},
  ): void {
    if (opts.hidden) {
      this.setVisible(false);
      return;
    }
    this.setVisible(true);
    const fade = opts.fade ?? 1;
    const n = this.dots.length;
    for (let i = 0; i < n; i += 1) {
      let ut = u - i * this.step;
      if (opts.wrap) ut = ((ut % 1) + 1) % 1;
      else ut = clamp01(ut);
      const pt = pointAt(ut);
      const dot = this.dots[i]!;
      dot.setAttribute('cx', fmt(pt.x));
      dot.setAttribute('cy', fmt(pt.y));
      const baseOpacity = i === 0 ? 1 : Math.max(0, 1 - i / (n * 0.9));
      dot.setAttribute('opacity', (baseOpacity * fade).toFixed(2));
    }
  }
}

class RingComet {
  readonly group: SVGGElement;
  private readonly dots: SVGCircleElement[] = [];

  constructor(parent: SVGElement, count = 5) {
    this.group = svgEl('g', {});
    for (let i = 0; i < count; i += 1) {
      const dot = svgEl('circle', { r: 2, fill: PAL.aurora, opacity: 0, 'pointer-events': 'none' });
      this.dots.push(dot);
      this.group.append(dot);
    }
    parent.append(this.group);
  }

  place(edges: Cubic[], u: number, colorAt: (edge: number) => string, visible: boolean): void {
    this.group.setAttribute('display', visible ? 'inline' : 'none');
    if (!visible) return;
    const n = edges.length;
    for (let k = 0; k < this.dots.length; k += 1) {
      const uu = (((u - k * 0.022) % 1) + 1) % 1;
      const scaled = uu * n;
      const idx = Math.min(n - 1, Math.floor(scaled));
      const local = scaled - idx;
      const pt = cubicPoint(edges[idx]!, local);
      const dot = this.dots[k]!;
      dot.setAttribute('cx', fmt(pt.x));
      dot.setAttribute('cy', fmt(pt.y));
      dot.setAttribute('r', k === 0 ? '3.6' : String(Math.max(1.1, 2.9 - k * 0.42)));
      const op = k === 0 ? 1 : Math.max(0.08, 1 - k / (this.dots.length * 0.85));
      dot.setAttribute('opacity', op.toFixed(2));
      dot.setAttribute('fill', colorAt(idx));
    }
  }
}

/* ==========================================================================
   V1 — tor-rendezvous: Tor 6-Step Rendezvous & Introduction Flooding
   ========================================================================== */

interface TorNodeDef {
  id: string;
  label: string;
  x: number;
  y: number;
  lx: number;
  ly: number;
  anchor: 'start' | 'middle' | 'end';
}

interface TorEdgeDef {
  key: string;
  a: string;
  b: string;
  bend: number;
}

interface TorLayoutDef {
  viewBox: string;
  desktop: boolean;
  nodeR: number;
  haloR: number;
  fontSize: number;
  nodes: TorNodeDef[];
  edges: TorEdgeDef[];
}

interface TorNodeEls {
  halo: SVGCircleElement;
  core: SVGCircleElement;
  dot: SVGCircleElement;
  label: SVGTextElement;
  def: TorNodeDef;
}

interface TorScene {
  svg: SVGSVGElement;
  curves: Record<string, Cubic>;
  edgePaths: Map<string, SVGPathElement>;
  mainComet: Comet;
  swarm: Comet[];
  honest: Comet;
  nodes: Map<string, TorNodeEls>;
  def: TorLayoutDef;
}

interface TorSegDef {
  key: string;
  reverse?: boolean;
}

interface TorStep {
  chip: string;
  shortTitle: string;
  hops: string;
  desc: string;
  tone: 'nebula' | 'star' | 'aurora';
  nodes: string[];
  edges: string[];
  segs: TorSegDef[];
}

const TOR_EDGE_KEYS = [
  'client-directory',
  'onion-directory',
  'directory-ip',
  'client-guard',
  'guard-middle',
  'middle-ip',
  'ip-onion',
  'middle-rp',
  'rp-onion',
] as const;

const TOR_LAYOUT_DESKTOP: TorLayoutDef = {
  viewBox: '0 0 640 310',
  desktop: true,
  nodeR: 10,
  haloR: 17,
  fontSize: 14.5,
  nodes: [
    { id: 'client', label: 'Client', x: 72, y: 158, lx: 72, ly: 130, anchor: 'middle' },
    { id: 'directory', label: 'Directory', x: 205, y: 58, lx: 205, ly: 30, anchor: 'middle' },
    { id: 'guard', label: 'Guard', x: 158, y: 248, lx: 158, ly: 280, anchor: 'middle' },
    { id: 'middle', label: 'Middle', x: 292, y: 258, lx: 292, ly: 290, anchor: 'middle' },
    { id: 'ip', label: 'IP', x: 368, y: 132, lx: 390, ly: 138, anchor: 'start' },
    { id: 'rp', label: 'RP', x: 474, y: 254, lx: 474, ly: 286, anchor: 'middle' },
    { id: 'onion', label: 'Onion Service', x: 570, y: 146, lx: 570, ly: 116, anchor: 'middle' },
  ],
  edges: [
    { key: 'client-directory', a: 'client', b: 'directory', bend: -16 },
    { key: 'onion-directory', a: 'onion', b: 'directory', bend: 36 },
    { key: 'directory-ip', a: 'directory', b: 'ip', bend: -14 },
    { key: 'client-guard', a: 'client', b: 'guard', bend: -10 },
    { key: 'guard-middle', a: 'guard', b: 'middle', bend: -12 },
    { key: 'middle-ip', a: 'middle', b: 'ip', bend: 14 },
    { key: 'ip-onion', a: 'ip', b: 'onion', bend: -18 },
    { key: 'middle-rp', a: 'middle', b: 'rp', bend: -16 },
    { key: 'rp-onion', a: 'rp', b: 'onion', bend: 10 },
  ],
};

const TOR_LAYOUT_MOBILE: TorLayoutDef = {
  viewBox: '0 0 340 400',
  desktop: false,
  nodeR: 11,
  haloR: 17,
  fontSize: 15.5,
  nodes: [
    { id: 'client', label: 'Client', x: 58, y: 166, lx: 58, ly: 136, anchor: 'middle' },
    { id: 'directory', label: 'Directory', x: 176, y: 58, lx: 176, ly: 30, anchor: 'middle' },
    { id: 'guard', label: 'Guard', x: 92, y: 268, lx: 92, ly: 300, anchor: 'middle' },
    { id: 'middle', label: 'Middle', x: 138, y: 354, lx: 138, ly: 384, anchor: 'middle' },
    { id: 'ip', label: 'IP', x: 224, y: 172, lx: 242, ly: 178, anchor: 'start' },
    { id: 'rp', label: 'RP', x: 288, y: 274, lx: 288, ly: 306, anchor: 'middle' },
    { id: 'onion', label: 'Onion Service', x: 270, y: 84, lx: 270, ly: 56, anchor: 'middle' },
  ],
  edges: [
    { key: 'client-directory', a: 'client', b: 'directory', bend: -12 },
    { key: 'onion-directory', a: 'onion', b: 'directory', bend: 18 },
    { key: 'directory-ip', a: 'directory', b: 'ip', bend: -12 },
    { key: 'client-guard', a: 'client', b: 'guard', bend: -8 },
    { key: 'guard-middle', a: 'guard', b: 'middle', bend: -8 },
    { key: 'middle-ip', a: 'middle', b: 'ip', bend: 14 },
    { key: 'ip-onion', a: 'ip', b: 'onion', bend: -10 },
    { key: 'middle-rp', a: 'middle', b: 'rp', bend: -16 },
    { key: 'rp-onion', a: 'rp', b: 'onion', bend: 16 },
  ],
};

function buildTorStepDefs(): TorStep[] {
  const seg = (key: string, reverse = false): TorSegDef => ({ key, reverse });
  return [
    {
      chip: 'IPs',
      shortTitle: 'Step 1 — Setting up Introduction Points',
      hops: 'Onion Service → IP',
      desc: 'The onion service selects relays as Introduction Points (IPs) and builds circuits asking them to relay incoming introductions.',
      tone: 'nebula',
      nodes: ['onion', 'ip'],
      edges: ['ip-onion'],
      segs: [seg('ip-onion', true)],
    },
    {
      chip: 'Descriptor',
      shortTitle: 'Step 2 — Publishing the Descriptor',
      hops: 'Onion Service → Directory',
      desc: 'The service signs a descriptor listing its Introduction Points (and PoW parameters when under load) and uploads it to the Directory.',
      tone: 'nebula',
      nodes: ['onion', 'directory'],
      edges: ['onion-directory'],
      segs: [seg('onion-directory')],
    },
    {
      chip: 'Lookup',
      shortTitle: 'Step 3 — Client Lookup',
      hops: 'Client ↔ Directory',
      desc: 'The client downloads the signed descriptor from the Directory to learn which Introduction Points to contact.',
      tone: 'star',
      nodes: ['client', 'directory'],
      edges: ['client-directory'],
      segs: [seg('client-directory'), seg('client-directory', true)],
    },
    {
      chip: 'RP',
      shortTitle: 'Step 4 — Creating a Rendezvous Point',
      hops: 'Client → Guard → Middle → RP',
      desc: 'The client picks a Rendezvous Point (RP), builds an anonymous circuit to it, and shares a one-time rendezvous cookie.',
      tone: 'star',
      nodes: ['client', 'guard', 'middle', 'rp'],
      edges: ['client-guard', 'guard-middle', 'middle-rp'],
      segs: [seg('client-guard'), seg('guard-middle'), seg('middle-rp')],
    },
    {
      chip: 'Introduce',
      shortTitle: 'Step 5 — Sending the Introduction',
      hops: 'Client → Guard → Middle → IP → Onion Service',
      desc: 'The client sends an Introduce message carrying its RP address, cookie, and PoW solution through the IP to the service.',
      tone: 'aurora',
      nodes: ['client', 'guard', 'middle', 'ip', 'onion'],
      edges: ['client-guard', 'guard-middle', 'middle-ip', 'ip-onion'],
      segs: [seg('client-guard'), seg('guard-middle'), seg('middle-ip'), seg('ip-onion')],
    },
    {
      chip: 'Rendezvous',
      shortTitle: 'Step 6 — Rendezvous',
      hops: 'Onion Service → RP ↔ Client',
      desc: 'After verifying the PoW solution, the service connects to the RP with the cookie so both sides exchange end-to-end encrypted data.',
      tone: 'aurora',
      nodes: ['onion', 'rp', 'middle', 'guard', 'client'],
      edges: ['rp-onion', 'middle-rp', 'guard-middle', 'client-guard'],
      segs: [
        seg('rp-onion', true),
        seg('middle-rp', true),
        seg('guard-middle', true),
        seg('client-guard', true),
      ],
    },
  ];
}

function buildTorSvg(def: TorLayoutDef): TorScene {
  const svg = svgEl('svg', {
    class: `duadapt-viz-svg duadapt-v1-svg duadapt-v1-svg--${def.desktop ? 'desktop' : 'mobile'}`,
    viewBox: def.viewBox,
    role: 'img',
    'aria-label': 'Tor rendezvous star chart',
  });
  const edgeLayer = svgEl('g', {});
  const pulseLayer = svgEl('g', {});
  const nodeLayer = svgEl('g', {});
  svg.append(edgeLayer, pulseLayer, nodeLayer);

  const nodeMap = new Map(def.nodes.map((n) => [n.id, n]));
  const curves: Record<string, Cubic> = {};
  const edgePaths = new Map<string, SVGPathElement>();
  for (const edge of def.edges) {
    const a = nodeMap.get(edge.a)!;
    const b = nodeMap.get(edge.b)!;
    const curve = curveBetween({ x: a.x, y: a.y }, { x: b.x, y: b.y }, edge.bend);
    curves[edge.key] = curve;
    const path = svgEl('path', {
      d: pathD(curve),
      fill: 'none',
      stroke: PAL.lineStrong,
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    });
    edgeLayer.append(path);
    edgePaths.set(edge.key, path);
  }

  const mainComet = new Comet(pulseLayer, PAL.aurora, {
    count: 5,
    headR: 3.6,
    tailR: 2.9,
    step: 0.045,
  });
  const swarm: Comet[] = [];
  for (let i = 0; i < 6; i += 1) {
    swarm.push(new Comet(pulseLayer, PAL.rose, { count: 4, headR: 2.8, tailR: 2.1, step: 0.06 }));
  }
  const honest = new Comet(pulseLayer, PAL.aurora, {
    count: 5,
    headR: 3.4,
    tailR: 2.6,
    step: 0.05,
  });

  const nodes = new Map<string, TorNodeEls>();
  for (const n of def.nodes) {
    const g = svgEl('g', {});
    const halo = svgEl('circle', {
      cx: n.x,
      cy: n.y,
      r: def.haloR,
      fill: 'none',
      stroke: PAL.lineStrong,
      'stroke-width': 1,
    });
    const core = svgEl('circle', {
      cx: n.x,
      cy: n.y,
      r: def.nodeR,
      fill: PAL.deep,
      stroke: PAL.lineStrong,
      'stroke-width': 1.5,
    });
    const dot = svgEl('circle', { cx: n.x, cy: n.y, r: 2.4, fill: PAL.dim });
    const label = svgEl('text', {
      x: n.lx,
      y: n.ly,
      'text-anchor': n.anchor,
      fill: PAL.ink,
      'font-family': 'var(--font-sans)',
      'font-size': def.fontSize,
      'font-weight': 500,
      'letter-spacing': '-0.01em',
    });
    label.textContent = n.label;
    g.append(halo, core, dot, label);
    nodeLayer.append(g);
    nodes.set(n.id, { halo, core, dot, label, def: n });
  }

  return { svg, curves, edgePaths, mainComet, swarm, honest, nodes, def };
}

function mountTorRendezvous(figure: HTMLElement, host: HTMLElement): void {
  const stepDur = 2.6;
  host.innerHTML = `
<div class="duadapt-viz-controls">
  <div class="duadapt-viz-pills" role="group" aria-label="Connection scenario">
    <button type="button" class="duadapt-viz-pill" data-mode="normal" aria-pressed="true">Normal Connection</button>
    <button type="button" class="duadapt-viz-pill" data-mode="flood" aria-pressed="false">Intro-Flood Attack (Step 5)</button>
  </div>
  <div class="duadapt-viz-actions" role="group" aria-label="Playback controls">
    <button type="button" class="duadapt-viz-btn duadapt-viz-btn--primary" data-action="play">Play</button>
    <button type="button" class="duadapt-viz-btn" data-action="step">Step</button>
    <button type="button" class="duadapt-viz-btn" data-action="reset">Reset</button>
  </div>
</div>
<div class="duadapt-viz-pills" role="group" aria-label="Rendezvous steps">
  ${['1 IPs', '2 Descriptor', '3 Lookup', '4 RP', '5 Introduce', '6 Rendezvous']
    .map(
      (label, i) =>
        `<button type="button" class="duadapt-viz-pill" data-step="${i}" aria-pressed="${i === 0 ? 'true' : 'false'}">${label}</button>`,
    )
    .join('')}
</div>
<div class="duadapt-v1-progress duadapt-viz-progress" role="progressbar" aria-label="Rendezvous step progress" aria-valuemin="1" aria-valuemax="6" aria-valuenow="1" style="display:flex;gap:4px;width:100%">
  ${Array.from({ length: 6 }, () => '<span style="flex:1 1 0;height:5px;border-radius:999px;background:var(--color-panel-raised);overflow:hidden;display:block"><span style="display:block;height:100%;width:0;border-radius:999px;background:var(--color-aurora)"></span></span>').join('')}
</div>
<div class="duadapt-v1-stage" data-v1-stage></div>
<div class="duadapt-v1-budget" style="margin-top:10px">
  <div style="display:flex;justify-content:space-between;gap:8px;font-size:0.8125rem;color:var(--color-mist)"><span>Service Circuit Budget</span><strong data-v1-budget-label style="color:var(--color-aurora)">Low</strong></div>
  <div role="meter" aria-label="Service circuit budget (qualitative)" aria-valuemin="0" aria-valuemax="100" aria-valuenow="28" aria-valuetext="Low" data-v1-budget-track style="height:7px;border-radius:999px;background:var(--color-panel-raised);border:1px solid var(--color-line);overflow:hidden;margin-top:5px">
    <span data-v1-budget-fill style="display:block;height:100%;width:28%;border-radius:999px;background:var(--color-aurora)"></span>
  </div>
</div>
<div class="duadapt-viz-readout" data-v1-readout style="margin-top:10px">
  <p data-v1-title style="margin:0 0 4px;color:var(--color-ink);font-weight:500"></p>
  <p data-v1-hops style="margin:0 0 4px;color:var(--color-star);font-family:var(--font-mono);font-size:0.8125rem"></p>
  <p data-v1-desc style="margin:0;color:var(--color-mist);font-size:0.9rem"></p>
  <div class="duadapt-viz-tags" data-v1-tags style="display:none;flex-wrap:wrap;gap:6px;margin-top:8px">
    <span class="duadapt-viz-tag">Source IP filtering: ineffective</span>
    <span class="duadapt-viz-tag">CAPTCHA: too late</span>
  </div>
</div>
<div class="duadapt-viz-status" role="status" aria-live="polite"></div>`;

  const stage = host.querySelector<HTMLElement>('[data-v1-stage]')!;
  const desktop = buildTorSvg(TOR_LAYOUT_DESKTOP);
  const mobile = buildTorSvg(TOR_LAYOUT_MOBILE);
  stage.append(desktop.svg, mobile.svg);

  watchNarrow((narrow) => {
    desktop.svg.style.display = narrow ? 'none' : 'block';
    mobile.svg.style.display = narrow ? 'block' : 'none';
  });

  const scenes = [desktop, mobile];
  const stepDefs = buildTorStepDefs();

  const modeBtns = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-mode]'));
  const stepBtns = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-step]'));
  const playBtn = host.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  const stepBtn = host.querySelector<HTMLButtonElement>('[data-action="step"]')!;
  const resetBtn = host.querySelector<HTMLButtonElement>('[data-action="reset"]')!;
  const progressEl = host.querySelector<HTMLElement>('.duadapt-v1-progress')!;
  const progressSegs = Array.from(
    progressEl.querySelectorAll<HTMLElement>('span > span'),
  ) as HTMLElement[];
  const readoutTitle = host.querySelector<HTMLElement>('[data-v1-title]')!;
  const readoutHops = host.querySelector<HTMLElement>('[data-v1-hops]')!;
  const readoutDesc = host.querySelector<HTMLElement>('[data-v1-desc]')!;
  const tagsEl = host.querySelector<HTMLElement>('[data-v1-tags]')!;
  const budgetLabel = host.querySelector<HTMLElement>('[data-v1-budget-label]')!;
  const budgetTrack = host.querySelector<HTMLElement>('[data-v1-budget-track]')!;
  const budgetFill = host.querySelector<HTMLElement>('[data-v1-budget-fill]')!;
  const statusEl = host.querySelector<HTMLElement>('.duadapt-viz-status')!;

  let mode: 'normal' | 'flood' = 'normal';
  let step = 0;
  let elapsed = 0;
  let wantPlay = false;
  let userPaused = false;
  let hasAutoStarted = false;
  let visible = false;
  let raf = 0;
  let lastTs = 0;

  const floodNodes = ['client', 'ip', 'onion'];
  const floodEdges = ['client-guard', 'guard-middle', 'middle-ip', 'ip-onion'];
  const floodSegDefs: TorSegDef[] = floodEdges.map((key) => ({ key }));

  function toneColor(tone: string): string {
    if (tone === 'star') return PAL.star;
    if (tone === 'nebula') return PAL.nebula;
    if (tone === 'rose') return PAL.rose;
    return PAL.aurora;
  }

  function activeStep(): {
    flood: boolean;
    title: string;
    hops: string;
    desc: string;
    tone: string;
    nodes: string[];
    edges: string[];
    segs: TorSegDef[];
  } {
    const base = stepDefs[step]!;
    if (mode === 'flood' && step === 4) {
      return {
        flood: true,
        title: 'Step 5 — Introduction Flood',
        hops: 'Client / Swarm → IP → Onion Service',
        desc: 'Indistinguishable introduce requests saturate the service’s circuit budget while the honest introduction stalls — source IP filtering cannot separate them, and a CAPTCHA arrives too late.',
        tone: 'rose',
        nodes: floodNodes,
        edges: floodEdges,
        segs: floodSegDefs,
      };
    }
    return {
      flood: false,
      title: base.shortTitle,
      hops: base.hops,
      desc: base.desc,
      tone: base.tone,
      nodes: base.nodes,
      edges: base.edges,
      segs: base.segs,
    };
  }

  function resolveSegs(scene: TorScene, defs: TorSegDef[]): Seg[] {
    return defs.map((def) => ({
      curve: scene.curves[def.key]!,
      reverse: def.reverse,
    }));
  }

  function renderQueueProgress(overall: number): void {
    for (let i = 0; i < progressSegs.length; i += 1) {
      const fill = clamp01(overall * 6 - i);
      const seg = progressSegs[i]!;
      seg.style.width = `${(fill * 100).toFixed(1)}%`;
      seg.style.background = fill > 0 ? PAL.aurora : 'transparent';
    }
    progressEl.setAttribute('aria-valuenow', String(step + 1));
  }

  function renderBudget(floodStep: boolean): void {
    let value = 28;
    let label = 'Low';
    let color: string = PAL.aurora;
    if (floodStep) {
      value = 100;
      label = 'Saturated';
      color = PAL.rose;
    } else if (step === 4) {
      value = 58;
      label = 'Moderate';
      color = PAL.star;
    } else if (step === 5) {
      value = 42;
      label = 'Moderate';
      color = PAL.aurora;
    } else if (step === 3) {
      value = 36;
      label = 'Low';
    }
    budgetFill.style.width = `${value}%`;
    budgetFill.style.background = color;
    budgetLabel.textContent = label;
    budgetLabel.style.color = color;
    budgetTrack.setAttribute('aria-valuenow', String(value));
    budgetTrack.setAttribute('aria-valuetext', label);
  }

  function applySceneStyle(info: ReturnType<typeof activeStep>): void {
    const accent = toneColor(info.tone);
    for (const scene of scenes) {
      for (const edgeKey of TOR_EDGE_KEYS) {
        const path = scene.edgePaths.get(edgeKey);
        if (!path) continue;
        const active = info.edges.includes(edgeKey);
        path.setAttribute('stroke', active ? accent : PAL.lineStrong);
        path.setAttribute('stroke-width', active ? '1.6' : '1.2');
        path.setAttribute('stroke-opacity', active ? '0.9' : '0.85');
      }
      const isFloodStep = info.flood;
      for (const [id, node] of scene.nodes) {
        const active = info.nodes.includes(id);
        node.halo.setAttribute('stroke', active ? accent : PAL.lineStrong);
        node.halo.setAttribute('stroke-width', active ? '1.8' : '1');
        node.halo.setAttribute('opacity', active ? '0.9' : '1');
        node.core.setAttribute('stroke', active ? accent : PAL.lineStrong);
        node.dot.setAttribute('fill', active ? accent : PAL.dim);
        node.label.setAttribute('fill', active ? PAL.ink : PAL.mist);
        if (id === 'client') {
          node.label.textContent = isFloodStep ? 'Client / Swarm' : 'Client';
        } else {
          node.label.textContent = node.def.label;
        }
      }
    }
    desktop.svg.setAttribute(
      'aria-label',
      `Tor rendezvous star chart. ${info.title}. Active hops: ${info.hops}. ${info.desc}`,
    );
    mobile.svg.setAttribute(
      'aria-label',
      `Tor rendezvous star chart (compact). ${info.title}. Active hops: ${info.hops}. ${info.desc}`,
    );
  }

  function renderMotion(): void {
    const info = activeStep();
    if (info.flood) {
      const base = wantPlay ? (elapsed / (stepDur * 0.82)) % 1 : 0.16;
      const honestT = wantPlay ? clamp(0.72 + Math.sin(elapsed * 4) * 0.06, 0.5, 0.9) : 0.72;
      for (const scene of scenes) {
        const pointAt = (u: number): Point => pointOnSegments(resolveSegs(scene, info.segs), u);
        scene.mainComet.setVisible(false);
        scene.honest.setColor(PAL.aurora);
        scene.honest.place((u) => cubicPoint(scene.curves['middle-ip']!, u), honestT, { fade: 0.92 });
        scene.swarm.forEach((comet, i) => {
          comet.setColor(PAL.rose);
          const u = (base + i * 0.165) % 1;
          comet.place(pointAt, u, { wrap: true, fade: 0.94 });
        });
      }
      return;
    }
    for (const scene of scenes) {
      scene.swarm.forEach((comet) => comet.setVisible(false));
      scene.honest.setVisible(false);
      const pointAt = (u: number): Point => pointOnSegments(resolveSegs(scene, info.segs), u);
      const u = wantPlay ? clamp01(elapsed / (stepDur * 0.78)) : 0.62;
      const color = toneColor(info.tone);
      scene.mainComet.setColor(color);
      scene.mainComet.place(pointAt, u, { fade: 1 });
    }
  }

  function renderAll(): void {
    const info = activeStep();
    for (const btn of modeBtns) {
      btn.setAttribute('aria-pressed', btn.dataset.mode === mode ? 'true' : 'false');
    }
    for (const btn of stepBtns) {
      btn.setAttribute('aria-pressed', Number(btn.dataset.step) === step ? 'true' : 'false');
    }
    readoutTitle.textContent = info.title;
    readoutHops.textContent = info.hops;
    readoutDesc.textContent = info.desc;
    tagsEl.style.display = info.flood ? 'flex' : 'none';
    applySceneStyle(info);
    renderBudget(info.flood);
    renderQueueProgress((step + (wantPlay ? clamp01(elapsed / stepDur) : 0)) / 6);
    playBtn.textContent = prefersReduced() ? 'Play' : wantPlay ? 'Pause' : 'Play';
    playBtn.setAttribute(
      'aria-label',
      prefersReduced()
        ? 'Advance to next step (reduced motion: animations disabled)'
        : wantPlay
          ? 'Pause rendezvous animation'
          : 'Play rendezvous animation',
    );
  }

  function shouldRun(): boolean {
    return wantPlay && visible && !document.hidden && !prefersReduced();
  }

  function frame(ts: number): void {
    raf = 0;
    if (!shouldRun()) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.06, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (elapsed >= stepDur) {
      elapsed -= stepDur;
      step = (step + 1) % 6;
      renderAll();
    }
    renderMotion();
    renderQueueProgress((step + clamp01(elapsed / stepDur)) / 6);
    if (shouldRun()) raf = requestAnimationFrame(frame);
  }

  function stopLoop(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  }

  function syncLoop(): void {
    if (shouldRun()) {
      if (!raf) {
        lastTs = 0;
        raf = requestAnimationFrame(frame);
      }
    } else {
      stopLoop();
    }
  }

  function advanceStep(): void {
    step = (step + 1) % 6;
    elapsed = 0;
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode === 'flood' ? 'flood' : 'normal';
      renderAll();
      renderMotion();
      announce(
        statusEl,
        mode === 'flood'
          ? 'Intro-Flood Attack mode selected. Steps 1 to 4 match normal rendezvous; Step 5 shows the introduction flood.'
          : 'Normal connection mode selected.',
      );
    });
  });

  stepBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      step = Number(btn.dataset.step);
      elapsed = 0;
      renderAll();
      renderMotion();
      announce(statusEl, `${stepDefs[step]!.shortTitle}: ${stepDefs[step]!.hops}`);
    });
  });

  playBtn.addEventListener('click', () => {
    if (prefersReduced()) {
      wantPlay = false;
      userPaused = true;
      advanceStep();
      renderAll();
      renderMotion();
      announce(statusEl, `Reduced motion: showing ${stepDefs[step]!.shortTitle}.`);
      return;
    }
    if (wantPlay) {
      wantPlay = false;
      userPaused = true;
      stopLoop();
      renderAll();
      renderMotion();
      announce(statusEl, 'Rendezvous animation paused.');
    } else {
      wantPlay = true;
      userPaused = false;
      syncLoop();
      renderAll();
      renderMotion();
      announce(statusEl, 'Rendezvous animation playing.');
    }
  });

  stepBtn.addEventListener('click', () => {
    wantPlay = false;
    userPaused = true;
    stopLoop();
    advanceStep();
    renderAll();
    renderMotion();
    announce(statusEl, `${stepDefs[step]!.shortTitle}: ${stepDefs[step]!.hops}`);
  });

  resetBtn.addEventListener('click', () => {
    wantPlay = false;
    userPaused = true;
    stopLoop();
    step = 0;
    elapsed = 0;
    renderAll();
    renderMotion();
    announce(statusEl, 'Reset to Step 1.');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else syncLoop();
  });

  onReducedChange((reduced) => {
    if (reduced) {
      wantPlay = false;
      stopLoop();
      if (step !== 4) {
        step = 4;
        elapsed = 0;
      }
    } else {
      syncLoop();
    }
    renderAll();
    renderMotion();
  });

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const vis = visibleEnough(entry, 0.55);
      if (vis === visible) return;
      visible = vis;
      if (visible) {
        if (!hasAutoStarted && !prefersReduced() && !userPaused) {
          hasAutoStarted = true;
          step = 0;
          elapsed = 0;
          wantPlay = true;
          renderAll();
        }
        syncLoop();
      } else {
        stopLoop();
      }
    },
    { threshold: 0.55 },
  );
  observer.observe(figure);

  if (prefersReduced()) {
    step = 4;
    wantPlay = false;
  }
  renderAll();
  renderMotion();
}

/* ==========================================================================
   V2 — pow-queue: Proof-of-Work Asymmetry & Priority Queue
   ========================================================================== */

type V2Tone = 'aurora' | 'rose';
type V2Diff = 1 | 2 | 3;
type V2Level = 'calm' | 'busy' | 'congested';

interface V2Seed {
  tone: V2Tone;
  diff: V2Diff;
}

interface V2Token {
  id: number;
  tone: V2Tone;
  diff: V2Diff;
  x: number;
  y: number;
  tx: number;
  ty: number;
  alpha: number;
  ta: number;
  leaving?: 'exit' | 'trim';
  g: SVGGElement;
  halo: SVGCircleElement;
  core: SVGCircleElement;
  dot: SVGCircleElement;
  carets: SVGPathElement;
}

const V2_SLOT_X = [64, 136, 208, 280, 352, 424];
const V2_SLOT_Y = 188;
const V2_LEVEL_LABELS: Record<V2Level, string> = {
  calm: 'Calm',
  busy: 'Busy',
  congested: 'Congested',
};
const V2_LEVEL_CAPS: Record<V2Level, number> = { calm: 4, busy: 5, congested: 6 };

function v2ChevronPath(count: number, cy: number): string {
  let d = '';
  for (let i = 0; i < count; i += 1) {
    const cx = (i - (count - 1) / 2) * 8;
    d += `M${fmt(cx - 4)} ${fmt(cy + 3)} L${fmt(cx)} ${fmt(cy - 3)} L${fmt(cx + 4)} ${fmt(cy + 3)} `;
  }
  return d.trim();
}

function v2InitialSeeds(level: V2Level): V2Seed[] {
  if (level === 'calm') {
    return [
      { tone: 'rose', diff: 1 },
      { tone: 'aurora', diff: 2 },
      { tone: 'aurora', diff: 1 },
      { tone: 'aurora', diff: 2 },
    ];
  }
  if (level === 'busy') {
    return [
      { tone: 'rose', diff: 1 },
      { tone: 'rose', diff: 2 },
      { tone: 'aurora', diff: 1 },
      { tone: 'aurora', diff: 2 },
      { tone: 'aurora', diff: 3 },
    ];
  }
  return [
    { tone: 'rose', diff: 1 },
    { tone: 'rose', diff: 1 },
    { tone: 'rose', diff: 2 },
    { tone: 'aurora', diff: 2 },
    { tone: 'aurora', diff: 3 },
    { tone: 'aurora', diff: 3 },
  ];
}

function v2NextSeeds(level: V2Level, cycle: number): V2Seed[] {
  if (level === 'calm') {
    const pattern: V2Seed[] = [
      { tone: 'aurora', diff: 2 },
      { tone: 'rose', diff: 1 },
      { tone: 'aurora', diff: 1 },
    ];
    return [pattern[cycle % pattern.length]!];
  }
  if (level === 'busy') {
    const pattern: V2Seed[] = [
      { tone: 'rose', diff: 2 },
      { tone: 'aurora', diff: 3 },
      { tone: 'aurora', diff: 1 },
      { tone: 'aurora', diff: 2 },
    ];
    return [pattern[cycle % pattern.length]!];
  }
  const cycleIdx = cycle % 3;
  if (cycleIdx === 0) {
    return [
      { tone: 'rose', diff: 1 },
      { tone: 'aurora', diff: 3 },
    ];
  }
  if (cycleIdx === 1) {
    return [
      { tone: 'rose', diff: 1 },
      { tone: 'rose', diff: 2 },
    ];
  }
  return [
    { tone: 'aurora', diff: 2 },
    { tone: 'rose', diff: 1 },
  ];
}

function mountPowQueue(_figure: HTMLElement, host: HTMLElement): void {
  host.innerHTML = `
<div class="duadapt-viz-controls">
  <div class="duadapt-viz-pills" role="group" aria-label="Congestion level">
    <button type="button" class="duadapt-viz-pill" data-level="calm" aria-pressed="false">Calm</button>
    <button type="button" class="duadapt-viz-pill" data-level="busy" aria-pressed="false">Busy</button>
    <button type="button" class="duadapt-viz-pill" data-level="congested" aria-pressed="true">Congested</button>
  </div>
  <div class="duadapt-viz-actions" role="group" aria-label="Playback controls">
    <button type="button" class="duadapt-viz-btn duadapt-viz-btn--primary" data-action="play">Play</button>
    <button type="button" class="duadapt-viz-btn" data-action="step">Step</button>
    <button type="button" class="duadapt-viz-btn" data-action="reset">Reset</button>
  </div>
</div>
<div class="duadapt-v2-keys" style="display:flex;flex-wrap:wrap;gap:4px 16px;font-size:0.8125rem;color:var(--color-mist);margin-bottom:6px">
  <span>Upper band: Legitimate Client (1 modest puzzle) vs Flooding Attacker (stacked puzzles) → cheap Verification Gate ✓</span>
  <span>Lower band: Priority Queue — low effort (left, ^) to high effort (right, ^^^) → Onion Service</span>
</div>
<div data-v2-stage></div>
<div class="duadapt-viz-readout" style="margin-top:8px">
  <p data-v2-status style="margin:0 0 4px;color:var(--color-ink);font-weight:500"></p>
  <p style="margin:0 0 4px;color:var(--color-mist);font-size:0.9rem">No identity check · higher puzzle effort = higher priority under congestion.</p>
  <p data-v2-detail style="margin:0;color:var(--color-dim);font-size:0.84rem"></p>
</div>
<div class="duadapt-viz-status" role="status" aria-live="polite"></div>`;

  const stage = host.querySelector<HTMLElement>('[data-v2-stage]')!;
  const svg = svgEl('svg', {
    class: 'duadapt-viz-svg duadapt-v2-svg',
    viewBox: '0 0 640 280',
    role: 'img',
    'aria-label': 'Proof-of-work asymmetry and priority queue diagram',
  });
  stage.append(svg);

  const upperGroup = svgEl('g', {});
  const rackGroup = svgEl('g', {});
  const tokenLayer = svgEl('g', {});
  svg.append(upperGroup, rackGroup, tokenLayer);

  // Upper band: legitimate client (modest work bar)
  const honestHalo = svgEl('circle', {
    cx: 58,
    cy: 38,
    r: 19,
    fill: 'none',
    stroke: PAL.aurora,
    'stroke-width': 1,
    opacity: 0.35,
  });
  const honestCore = svgEl('circle', {
    cx: 58,
    cy: 38,
    r: 12,
    fill: PAL.deep,
    stroke: PAL.aurora,
    'stroke-width': 1.8,
  });
  const honestDot = svgEl('circle', { cx: 58, cy: 38, r: 3.2, fill: PAL.aurora });
  const honestTrack = svgEl('rect', {
    x: 86,
    y: 32,
    width: 68,
    height: 12,
    rx: 6,
    fill: PAL.raised,
    stroke: PAL.lineStrong,
    'stroke-width': 1,
  });
  const honestWork = svgEl('rect', {
    x: 88,
    y: 34,
    width: 16,
    height: 8,
    rx: 4,
    fill: PAL.aurora,
    opacity: 0.9,
  });

  // Upper band: flooding attacker (stacked tokens + tall cumulative work bars)
  const attackerGroup = svgEl('g', {});
  for (let i = 0; i < 5; i += 1) {
    const cx = 52 + i * 20;
    const cy = 96 - i * 5;
    attackerGroup.append(
      svgEl('circle', {
        cx,
        cy,
        r: 12,
        fill: PAL.deep,
        stroke: PAL.rose,
        'stroke-width': 1.4,
        opacity: 0.95,
      }),
      svgEl('circle', { cx, cy, r: 2.4, fill: PAL.rose, opacity: 0.9 }),
    );
  }
  for (let i = 0; i < 5; i += 1) {
    const h = 12 + i * 6;
    attackerGroup.append(
      svgEl('rect', {
        x: 168 + i * 11,
        y: 104 - h,
        width: 8,
        height: h,
        rx: 3,
        fill: PAL.rose,
        opacity: 0.68,
      }),
    );
  }

  // Feeding signal paths to the Verification Gate
  const feedHonestCurve = curveBetween({ x: 74, y: 38 }, { x: 318, y: 52 }, -10);
  const feedAttackerCurve = curveBetween({ x: 160, y: 82 }, { x: 318, y: 64 }, 8);
  const feedHonestPath = svgEl('path', {
    d: pathD(feedHonestCurve),
    fill: 'none',
    stroke: PAL.lineStrong,
    'stroke-width': 1.3,
  });
  const feedAttackerPath = svgEl('path', {
    d: pathD(feedAttackerCurve),
    fill: 'none',
    stroke: PAL.lineStrong,
    'stroke-width': 1.3,
  });

  // Verification Gate (thin glowing lens + cheap check pass-through)
  const gateHalo = svgEl('ellipse', {
    cx: 334,
    cy: 58,
    rx: 19,
    ry: 38,
    fill: 'none',
    stroke: PAL.star,
    'stroke-width': 1,
    opacity: 0.3,
  });
  const gateCore = svgEl('ellipse', {
    cx: 334,
    cy: 58,
    rx: 12,
    ry: 32,
    fill: PAL.panel,
    stroke: PAL.star,
    'stroke-width': 1.8,
  });
  const gateCheck = svgEl('path', {
    d: 'M325 58 L331.5 65 L343.5 49',
    fill: 'none',
    stroke: PAL.star,
    'stroke-width': 3,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });

  // Output from gate to the lower band
  const gateOutput = svgEl('path', {
    d: pathD(curveBetween({ x: 348, y: 58 }, { x: 490, y: 132 }, -18)),
    fill: 'none',
    stroke: PAL.lineStrong,
    'stroke-width': 1.2,
    'stroke-dasharray': '3 5',
    opacity: 0.7,
  });

  upperGroup.append(
    honestHalo,
    honestTrack,
    honestWork,
    honestCore,
    honestDot,
    attackerGroup,
    feedHonestPath,
    feedAttackerPath,
    gateHalo,
    gateCore,
    gateCheck,
    gateOutput,
  );

  // Lower band: 6-slot rack
  rackGroup.append(
    svgEl('line', {
      x1: 34,
      y1: 188,
      x2: 452,
      y2: 188,
      stroke: PAL.lineStrong,
      'stroke-width': 1,
      'stroke-dasharray': '2 6',
      opacity: 0.5,
    }),
  );
  for (let i = 0; i < 6; i += 1) {
    const xc = V2_SLOT_X[i]!;
    rackGroup.append(
      svgEl('rect', {
        x: xc - 26,
        y: 146,
        width: 52,
        height: 86,
        rx: 11,
        fill: PAL.panel,
        'fill-opacity': 0.45,
        stroke: PAL.line,
        'stroke-width': 1,
      }),
    );
  }
  // Onion Service node
  const serviceHalo = svgEl('circle', {
    cx: 566,
    cy: 188,
    r: 29,
    fill: 'none',
    stroke: PAL.aurora,
    'stroke-width': 1,
    opacity: 0.3,
  });
  const serviceCore = svgEl('circle', {
    cx: 566,
    cy: 188,
    r: 19,
    fill: PAL.deep,
    stroke: PAL.aurora,
    'stroke-width': 1.8,
  });
  const serviceRing = svgEl('circle', {
    cx: 566,
    cy: 188,
    r: 9,
    fill: 'none',
    stroke: PAL.aurora,
    'stroke-width': 1,
    opacity: 0.65,
  });
  const serviceDot = svgEl('circle', { cx: 566, cy: 188, r: 3, fill: PAL.aurora });
  const queueArrow = svgEl('path', {
    d: 'M455 188 L529 188 M520 181 L530 188 L520 195',
    fill: 'none',
    stroke: PAL.lineStrong,
    'stroke-width': 1.4,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  rackGroup.append(serviceHalo, serviceCore, serviceRing, serviceDot, queueArrow);

  const feedLayer = svgEl('g', {});
  upperGroup.append(feedLayer);
  const feedHonestComet = new Comet(feedLayer, PAL.aurora, {
    count: 3,
    headR: 2.7,
    tailR: 2,
    step: 0.07,
  });
  const feedAttackerComet = new Comet(feedLayer, PAL.rose, {
    count: 3,
    headR: 2.7,
    tailR: 2,
    step: 0.07,
  });

  const levelBtns = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-level]'));
  const playBtn = host.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  const stepBtn = host.querySelector<HTMLButtonElement>('[data-action="step"]')!;
  const resetBtn = host.querySelector<HTMLButtonElement>('[data-action="reset"]')!;
  const statusEl = host.querySelector<HTMLElement>('.duadapt-viz-status')!;
  const statusLine = host.querySelector<HTMLElement>('[data-v2-status]')!;
  const detailLine = host.querySelector<HTMLElement>('[data-v2-detail]')!;

  const beatDur = 2.5;
  let level: V2Level = 'congested';
  let tokens: V2Token[] = [];
  let queue: V2Token[] = [];
  let cycle = 0;
  let nextId = 1;
  let beatTimer = 0;
  let feedPhase = 0;
  let visible = false;
  let userPaused = false;
  let hasAutoStarted = false;
  let raf = 0;
  let lastTs = 0;

  function createToken(seed: V2Seed, x: number, y: number, alpha: number): V2Token {
    const g = svgEl('g', { transform: `translate(${fmt(x)} ${fmt(y)})`, opacity: alpha });
    const halo = svgEl('circle', {
      r: 21,
      fill: 'none',
      stroke: PAL[seed.tone],
      'stroke-width': 1,
      opacity: 0.32,
    });
    const core = svgEl('circle', {
      r: 15,
      fill: PAL.deep,
      stroke: PAL[seed.tone],
      'stroke-width': 1.8,
    });
    const dot = svgEl('circle', { r: 4, fill: PAL[seed.tone], opacity: 0.85 });
    const carets = svgEl('path', {
      d: v2ChevronPath(seed.diff, 34),
      fill: 'none',
      stroke: PAL[seed.tone],
      'stroke-width': 2.4,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    g.append(halo, core, dot, carets);
    tokenLayer.append(g);
    return {
      id: nextId++,
      tone: seed.tone,
      diff: seed.diff,
      x,
      y,
      tx: x,
      ty: y,
      alpha,
      ta: alpha,
      g,
      halo,
      core,
      dot,
      carets,
    };
  }

  function applyToken(t: V2Token): void {
    t.g.setAttribute('transform', `translate(${fmt(t.x)} ${fmt(t.y)})`);
    t.g.setAttribute('opacity', clamp01(t.alpha).toFixed(2));
  }

  function clearTokens(): void {
    for (const t of tokens) t.g.remove();
    tokens = [];
    queue = [];
  }

  function assignTargets(): void {
    const offset = 6 - queue.length;
    queue.forEach((tok, i) => {
      tok.tx = V2_SLOT_X[offset + i]!;
      tok.ty = V2_SLOT_Y;
      tok.ta = 1;
    });
  }

  function seedSnapshot(): void {
    clearTokens();
    const seeds = v2InitialSeeds(level).slice();
    if (level !== 'calm') {
      seeds.sort((a, b) => a.diff - b.diff || (a.tone === 'aurora' ? 1 : 0) - (b.tone === 'aurora' ? 1 : 0));
    }
    const offset = 6 - seeds.length;
    seeds.forEach((seed, i) => {
      const x = V2_SLOT_X[offset + i]!;
      const tok = createToken(seed, x, V2_SLOT_Y, 1);
      queue.push(tok);
      tokens.push(tok);
    });
    applyTokensInstant();
  }

  function applyTokensInstant(): void {
    for (const t of tokens) {
      t.x = t.tx;
      t.y = t.ty;
      t.alpha = t.ta;
      applyToken(t);
    }
  }

  function beat(): void {
    cycle += 1;
    const out = queue.pop();
    if (out) {
      out.leaving = 'exit';
      out.tx = 560;
      out.ty = 188;
      out.ta = 0;
    }
    const seeds = v2NextSeeds(level, cycle);
    for (const seed of seeds) {
      const tok = createToken(seed, V2_SLOT_X[0]! - 78, V2_SLOT_Y, 0);
      queue.unshift(tok);
      tokens.push(tok);
    }
    if (level !== 'calm') {
      queue.sort(
        (a, b) => a.diff - b.diff || (a.tone === 'aurora' ? 1 : 0) - (b.tone === 'aurora' ? 1 : 0),
      );
    }
    const cap = V2_LEVEL_CAPS[level];
    while (queue.length > cap) {
      const trimmed = queue.shift();
      if (!trimmed) break;
      trimmed.leaving = 'trim';
      trimmed.tx = V2_SLOT_X[0]! - 74;
      trimmed.ty = V2_SLOT_Y + 28;
      trimmed.ta = 0;
    }
    assignTargets();
  }

  function tokensMoving(): boolean {
    for (const t of tokens) {
      if (Math.abs(t.tx - t.x) > 0.35 || Math.abs(t.ty - t.y) > 0.35 || Math.abs(t.ta - t.alpha) > 0.02) {
        return true;
      }
    }
    return false;
  }

  function renderFeed(): void {
    const playing = shouldPlay();
    const phaseHonest = playing ? feedPhase : 0.62;
    const phaseAttacker = playing ? (feedPhase + 0.5) % 1 : 0.34;
    feedHonestComet.place((u) => cubicPoint(feedHonestCurve, u), phaseHonest);
    feedAttackerComet.place((u) => cubicPoint(feedAttackerCurve, u), phaseAttacker);
    gateHalo.setAttribute(
      'opacity',
      playing ? (0.26 + 0.14 * Math.sin(feedPhase * Math.PI * 4)).toFixed(2) : '0.3',
    );
  }

  function renderStatus(): void {
    for (const btn of levelBtns) {
      btn.setAttribute('aria-pressed', btn.dataset.level === level ? 'true' : 'false');
    }
    if (level === 'calm') {
      statusLine.textContent = 'Calm — short queue, First-In-First-Out; modest puzzles verify cheaply.';
      detailLine.textContent = 'With spare capacity, requests are served without priority sorting.';
    } else if (level === 'busy') {
      statusLine.textContent = 'Busy — the rack begins sorting by puzzle effort as load builds.';
      detailLine.textContent = 'Medium-effort requests advance while low-effort entries wait further back.';
    } else {
      statusLine.textContent = 'Congested — high-effort honest tokens bubble forward while low-effort tail tokens trim.';
      detailLine.textContent = 'Highest puzzle difficulty sits closest to the Onion Service dequeue on the right.';
    }
    playBtn.textContent = prefersReduced() ? 'Play' : shouldPlay() ? 'Pause' : 'Play';
    playBtn.setAttribute(
      'aria-label',
      prefersReduced()
        ? 'Advance one verification beat (reduced motion: animations disabled)'
        : shouldPlay()
          ? 'Pause priority queue animation'
          : 'Play priority queue animation',
    );
    svg.setAttribute(
      'aria-label',
      `${V2_LEVEL_LABELS[level]}: proof-of-work asymmetry from a legitimate client and flooding attacker into a cheap verification gate, feeding a six-slot priority queue ordered low to high puzzle effort toward the onion service. ${
        level === 'congested'
          ? 'Under congestion higher-effort honest tokens move forward and low-effort tail tokens trim away.'
          : 'Illustrative only.'
      }`,
    );
  }

  function shouldPlay(): boolean {
    return visible && !userPaused && !prefersReduced() && !document.hidden;
  }

  function needsLoop(): boolean {
    return visible && !prefersReduced() && !document.hidden && (shouldPlay() || tokensMoving());
  }

  function frame(ts: number): void {
    raf = 0;
    if (!visible || prefersReduced() || document.hidden) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.06, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const playing = shouldPlay();
    if (playing) {
      beatTimer += dt;
      feedPhase = (feedPhase + dt * 0.5) % 1;
      if (beatTimer >= beatDur) {
        beatTimer -= beatDur;
        beat();
      }
    }
    const k = 1 - Math.exp(-dt * 6.5);
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      const t = tokens[i]!;
      t.x += (t.tx - t.x) * k;
      t.y += (t.ty - t.y) * k;
      t.alpha += (t.ta - t.alpha) * k;
      applyToken(t);
      if (t.leaving && t.alpha < 0.04) {
        t.g.remove();
        tokens.splice(i, 1);
      }
    }
    renderFeed();
    if (needsLoop()) {
      raf = requestAnimationFrame(frame);
    } else {
      lastTs = 0;
    }
  }

  function stopLoop(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  }

  function syncLoop(): void {
    if (needsLoop()) {
      if (!raf) {
        lastTs = 0;
        raf = requestAnimationFrame(frame);
      }
    } else {
      stopLoop();
      if (!shouldPlay()) renderFeed();
    }
  }

  function snapAll(): void {
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      const t = tokens[i]!;
      if (t.leaving) {
        t.g.remove();
        tokens.splice(i, 1);
        continue;
      }
      t.x = t.tx;
      t.y = t.ty;
      t.alpha = t.ta;
      applyToken(t);
    }
  }

  levelBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.level as V2Level;
      if (!V2_LEVEL_LABELS[next]) return;
      level = next;
      cycle = 0;
      beatTimer = 0;
      seedSnapshot();
      renderStatus();
      renderFeed();
      syncLoop();
      announce(
        statusEl,
        level === 'congested'
          ? 'Congested: high-effort honest tokens rise to the front while low-effort tail tokens trim away.'
          : level === 'busy'
            ? 'Busy: queue starts sorting by puzzle effort.'
            : 'Calm: short First-In-First-Out queue with spare capacity.',
      );
    });
  });

  playBtn.addEventListener('click', () => {
    if (prefersReduced()) {
      userPaused = true;
      beat();
      snapAll();
      renderStatus();
      renderFeed();
      announce(statusEl, `Reduced motion: advanced to next beat under ${V2_LEVEL_LABELS[level]}.`);
      return;
    }
    if (shouldPlay()) {
      userPaused = true;
      stopLoop();
    } else {
      userPaused = false;
      syncLoop();
    }
    renderStatus();
    renderFeed();
    announce(statusEl, shouldPlay() ? 'Priority queue animation playing.' : 'Priority queue animation paused.');
  });

  stepBtn.addEventListener('click', () => {
    userPaused = true;
    stopLoop();
    beat();
    if (prefersReduced()) {
      snapAll();
      renderFeed();
    }
    renderStatus();
    syncLoop();
    announce(statusEl, `Stepped one beat under ${V2_LEVEL_LABELS[level]}.`);
  });

  resetBtn.addEventListener('click', () => {
    userPaused = true;
    stopLoop();
    cycle = 0;
    beatTimer = 0;
    feedPhase = 0;
    seedSnapshot();
    renderStatus();
    renderFeed();
    announce(statusEl, `Reset ${V2_LEVEL_LABELS[level]} queue.`);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else syncLoop();
  });

  onReducedChange((reduced) => {
    if (reduced) {
      stopLoop();
      snapAll();
      renderFeed();
    } else {
      snapAll();
      syncLoop();
    }
    renderStatus();
  });

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const vis = visibleEnough(entry, 0.25);
      if (vis === visible) return;
      visible = vis;
      if (visible) {
        if (!hasAutoStarted && !prefersReduced() && !userPaused) {
          hasAutoStarted = true;
        }
        syncLoop();
      } else {
        stopLoop();
      }
      renderStatus();
    },
    { threshold: 0.25 },
  );
  observer.observe(_figure);

  seedSnapshot();
  renderFeed();
  renderStatus();
}

/* ==========================================================================
   V3 — onionflation: ONIONFLATION — 4 Symptom-Exploiting Attack Strategies
   ========================================================================== */

interface V3TokenDef {
  tone: V2Tone;
  diff: 0 | 1 | 2 | 3;
  halfOpen?: boolean;
}

interface V3Phase {
  t: number;
  flag: boolean;
  tokens: (V3TokenDef | null)[];
  dSug: number;
  effort: number;
  trim?: boolean;
  callout: string;
}

interface V3Strategy {
  key: string;
  tab: string;
  name: string;
  phases: V3Phase[];
}

const v3Tok = {
  aurora: (diff: 1 | 2 | 3): V3TokenDef => ({ tone: 'aurora', diff }),
  rose: (diff: 1 | 2 | 3): V3TokenDef => ({ tone: 'rose', diff }),
  half: (diff: 1 | 2 | 3): V3TokenDef => ({ tone: 'rose', diff, halfOpen: true }),
  zero: (): V3TokenDef => ({ tone: 'rose', diff: 0 }),
};

const V3_STRATEGIES: V3Strategy[] = [
  {
    key: 'end-rush',
    tab: '1. End-rush',
    name: 'End-rush',
    phases: [
      {
        t: 0.12,
        flag: false,
        tokens: [null, null, v3Tok.aurora(1), v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.rose(1)],
        dSug: 0.28,
        effort: 0.15,
        callout:
          'Start of the round: honest requests mix with a few crafted ones while the Current DUA watches remaining D_sug requests and flag_congestion.',
      },
      {
        t: 0.34,
        flag: false,
        tokens: [null, v3Tok.aurora(1), v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.rose(1), v3Tok.rose(1)],
        dSug: 0.34,
        effort: 0.2,
        callout:
          'Crafted requests wait quietly; remaining D_sug requests creep upward late in the round rather than at the start.',
      },
      {
        t: 0.55,
        flag: false,
        tokens: [v3Tok.aurora(1), v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.rose(1), v3Tok.rose(1), v3Tok.rose(2)],
        dSug: 0.4,
        effort: 0.25,
        callout:
          'Late-round arrivals accumulate so queue occupancy sits higher near T_round than it did earlier in the round.',
      },
      {
        t: 0.75,
        flag: false,
        tokens: [v3Tok.aurora(1), v3Tok.rose(1), v3Tok.rose(1), v3Tok.rose(2), v3Tok.rose(2), v3Tok.rose(2)],
        dSug: 0.52,
        effort: 0.34,
        callout:
          'An end-of-round burst lifts remaining D_sug requests just before the timer closes and sets up flag_congestion.',
      },
      {
        t: 0.9,
        flag: true,
        tokens: [v3Tok.rose(1), v3Tok.rose(1), v3Tok.rose(2), v3Tok.rose(2), v3Tok.rose(1), v3Tok.rose(2)],
        dSug: 0.78,
        effort: 0.42,
        callout:
          'flag_congestion + remaining D_sug requests → the Current DUA takes the increase branch.',
      },
      {
        t: 1,
        flag: false,
        tokens: [v3Tok.rose(1), v3Tok.rose(2), v3Tok.rose(2), v3Tok.rose(2), v3Tok.rose(1), v3Tok.rose(2)],
        dSug: 0.86,
        effort: 0.48,
        callout:
          'DUA runs at T_round: suggested difficulty D_sug[n] jumps while attacker effort paid stays low.',
      },
    ],
  },
  {
    key: 'temporary-turmoil',
    tab: '2. Temporary-turmoil',
    name: 'Temporary-turmoil',
    phases: [
      {
        t: 0.1,
        flag: false,
        tokens: [null, null, v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.aurora(1), v3Tok.rose(1)],
        dSug: 0.26,
        effort: 0.18,
        callout: 'A short burst begins; the queue starts filling quickly within the round.',
      },
      {
        t: 0.28,
        flag: true,
        tokens: [v3Tok.aurora(1), v3Tok.rose(1), v3Tok.rose(2), v3Tok.rose(2), v3Tok.rose(1), v3Tok.rose(2)],
        dSug: 0.5,
        effort: 0.34,
        callout: 'Congestion spikes and flag_congestion asserts while the burst is still in the queue.',
      },
      {
        t: 0.5,
        flag: true,
        trim: true,
        tokens: [null, null, v3Tok.rose(1), v3Tok.rose(1), v3Tok.rose(2), v3Tok.rose(2)],
        dSug: 0.68,
        effort: 0.46,
        callout:
          'Tail requests are trimmed from the queue, but trimmed requests still inflate ΣD_enqueued / rend_handled.',
      },
      {
        t: 0.7,
        flag: false,
        tokens: [null, v3Tok.aurora(1), v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.rose(1), null],
        dSug: 0.74,
        effort: 0.46,
        callout:
          'Calm returns to the queue, yet the trimmed accounting keeps ΣD_enqueued / rend_handled elevated.',
      },
      {
        t: 0.88,
        flag: false,
        tokens: [null, null, v3Tok.aurora(1), v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.rose(1)],
        dSug: 0.76,
        effort: 0.46,
        callout: 'Remaining D_sug requests still look high even though the queue is now calm.',
      },
      {
        t: 1,
        flag: false,
        tokens: [null, null, v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.aurora(1), v3Tok.aurora(2)],
        dSug: 0.78,
        effort: 0.46,
        callout:
          'DUA runs: trimmed requests still inflate ΣD_enqueued / rend_handled, so suggested difficulty stays elevated.',
      },
    ],
  },
  {
    key: 'choking',
    tab: '3. Choking',
    name: 'Choking',
    phases: [
      {
        t: 0.14,
        flag: false,
        tokens: [null, null, v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.aurora(1), v3Tok.rose(1)],
        dSug: 0.3,
        effort: 0.2,
        callout: 'Normal requests begin the round while the queue stays lightly loaded.',
      },
      {
        t: 0.3,
        flag: false,
        tokens: [null, v3Tok.aurora(1), v3Tok.half(1), v3Tok.half(1), v3Tok.aurora(2), v3Tok.rose(2)],
        dSug: 0.45,
        effort: 0.32,
        callout: 'Many half-open circuits enter with high puzzle difficulty and stall before completing.',
      },
      {
        t: 0.5,
        flag: true,
        tokens: [v3Tok.aurora(1), v3Tok.half(2), v3Tok.half(2), v3Tok.half(3), v3Tok.half(3), v3Tok.half(2)],
        dSug: 0.62,
        effort: 0.42,
        callout:
          'High-priority half-open circuits starve honest users and keep flag_congestion asserted.',
      },
      {
        t: 0.68,
        flag: true,
        tokens: [v3Tok.aurora(1), v3Tok.aurora(1), v3Tok.half(2), v3Tok.half(3), v3Tok.half(3), v3Tok.half(3)],
        dSug: 0.74,
        effort: 0.48,
        callout: 'Stalled high-difficulty entries keep the queue full while honest tokens wait behind them.',
      },
      {
        t: 0.86,
        flag: true,
        tokens: [v3Tok.aurora(1), v3Tok.half(2), v3Tok.half(2), v3Tok.half(3), v3Tok.half(3), v3Tok.half(3)],
        dSug: 0.82,
        effort: 0.52,
        callout: 'Remaining D_sug requests stay high, so the Current DUA keeps its increase posture.',
      },
      {
        t: 1,
        flag: true,
        tokens: [v3Tok.aurora(1), v3Tok.half(2), v3Tok.half(2), v3Tok.half(3), v3Tok.half(3), v3Tok.half(3)],
        dSug: 0.84,
        effort: 0.52,
        callout:
          'DUA runs: high-priority half-open circuits keep congestion flagged and D_sug[n] elevated.',
      },
    ],
  },
  {
    key: 'maintenance',
    tab: '4. Maintenance',
    name: 'Maintenance',
    phases: [
      {
        t: 0.12,
        flag: false,
        tokens: [null, null, v3Tok.aurora(1), v3Tok.aurora(2), v3Tok.aurora(1), v3Tok.rose(1)],
        dSug: 0.28,
        effort: 0.1,
        callout: 'Round starts calmly with few honest requests in the queue.',
      },
      {
        t: 0.3,
        flag: false,
        tokens: [null, v3Tok.zero(), v3Tok.aurora(1), v3Tok.zero(), v3Tok.aurora(2), v3Tok.zero()],
        dSug: 0.36,
        effort: 0.12,
        callout: 'Tiny zero-difficulty probes trickle in through the round at negligible effort.',
      },
      {
        t: 0.5,
        flag: false,
        tokens: [v3Tok.zero(), v3Tok.zero(), v3Tok.aurora(1), v3Tok.zero(), v3Tok.aurora(2), v3Tok.zero()],
        dSug: 0.42,
        effort: 0.14,
        callout:
          'Zero-difficulty probes keep the queue occupied just enough to avoid dropping below the congestion threshold.',
      },
      {
        t: 0.7,
        flag: true,
        tokens: [v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.aurora(1), v3Tok.zero()],
        dSug: 0.48,
        effort: 0.16,
        callout:
          'flag_congestion triggers while honest load is still low, because zero-difficulty probes keep the queue from emptying.',
      },
      {
        t: 0.88,
        flag: true,
        tokens: [v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.zero()],
        dSug: 0.52,
        effort: 0.18,
        callout:
          'Remaining D_sug requests look sustained even though most tokens carry zero difficulty.',
      },
      {
        t: 1,
        flag: true,
        tokens: [v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.zero(), v3Tok.zero()],
        dSug: 0.56,
        effort: 0.18,
        callout:
          'DUA runs: zero-difficulty probes prevent the queue from dropping below threshold, so D_sug[n] stays elevated.',
      },
    ],
  },
];

function v3ChevronPath(count: number, y: number): string {
  let d = '';
  for (let i = 0; i < count; i += 1) {
    const cx = (i - (count - 1) / 2) * 8;
    d += `M${fmt(cx - 4)} ${fmt(y + 3)} L${fmt(cx)} ${fmt(y - 3)} L${fmt(cx + 4)} ${fmt(y + 3)} `;
  }
  return d.trim();
}

function mountOnionflation(_figure: HTMLElement, host: HTMLElement): void {
  host.innerHTML = `
<div class="duadapt-viz-controls">
  <div class="duadapt-viz-pills" role="group" aria-label="ONIONFLATION attack strategy">
    ${V3_STRATEGIES.map(
      (s, i) =>
        `<button type="button" class="duadapt-viz-pill" data-strategy="${i}" aria-pressed="${i === 0 ? 'true' : 'false'}">${s.tab}</button>`,
    ).join('')}
  </div>
  <div class="duadapt-viz-actions" role="group" aria-label="Playback controls">
    <button type="button" class="duadapt-viz-btn duadapt-viz-btn--primary" data-action="play">Play</button>
    <button type="button" class="duadapt-viz-btn" data-action="step">Step</button>
    <button type="button" class="duadapt-viz-btn" data-action="reset">Reset</button>
    <span data-phase-label style="color:var(--color-ink);font-family:var(--font-mono);font-size:0.8125rem">Phase 1 / 6</span>
  </div>
</div>
<div data-v3-stage></div>
<div class="duadapt-v3-legend" style="display:flex;flex-wrap:wrap;gap:4px 14px;margin:8px 0;font-size:0.8125rem;color:var(--color-mist)">
  <span><span aria-hidden="true" style="display:inline-block;width:16px;height:0;border-top:2px solid var(--color-star);vertical-align:middle"></span> Chronometer: t → T_round (DUA runs at end)</span>
  <span><span aria-hidden="true" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--color-rose);vertical-align:middle"></span> flag_congestion: <strong data-v3-flag style="color:var(--color-mist)">OFF</strong></span>
  <span><span aria-hidden="true" style="display:inline-block;width:16px;height:0;border-top:2px solid var(--color-aurora);vertical-align:middle"></span> solid: D_sug[n] (Low → High)</span>
  <span><span aria-hidden="true" style="display:inline-block;width:16px;height:0;border-top:2px dashed var(--color-nebula);vertical-align:middle"></span> dashed: Attacker effort paid (Low → High)</span>
  <span>dashed ring = half-open stalled · small ring = zero-difficulty probe · rose wipe = tail trim</span>
</div>
<div class="duadapt-viz-readout" data-v3-callout style="margin-top:8px">
  <p data-v3-callout-title style="margin:0 0 4px;color:var(--color-ink);font-weight:500"></p>
  <p data-v3-callout-body style="margin:0;color:var(--color-mist);font-size:0.9rem"></p>
</div>
<div class="duadapt-viz-status" role="status" aria-live="polite"></div>`;

  const stage = host.querySelector<HTMLElement>('[data-v3-stage]')!;
  const svg = svgEl('svg', {
    class: 'duadapt-viz-svg duadapt-v3-svg',
    viewBox: '0 0 640 300',
    role: 'img',
    'aria-label': 'ONIONFLATION mission control: round chronometer, priority queue, and qualitative suggested difficulty versus attacker effort.',
  });
  stage.append(svg);

  // Panels
  const panels = svgEl('g', {});
  const panelRect = (x: number, y: number, w: number, h: number): SVGRectElement =>
    svgEl('rect', {
      x,
      y,
      width: w,
      height: h,
      rx: 12,
      fill: PAL.panel,
      'fill-opacity': 0.4,
      stroke: PAL.line,
      'stroke-width': 1,
    });
  panels.append(panelRect(12, 12, 312, 108), panelRect(12, 130, 312, 158), panelRect(336, 12, 292, 276));
  svg.append(panels);

  // Chronometer panel
  const trackX = 34;
  const trackLen = 228;
  const trackY = 54;
  const chronoGroup = svgEl('g', {});
  chronoGroup.append(
    svgEl('rect', {
      x: trackX,
      y: trackY,
      width: trackLen,
      height: 12,
      rx: 6,
      fill: PAL.raised,
      stroke: PAL.line,
      'stroke-width': 1,
    }),
  );
  const chronoFill = svgEl('rect', {
    x: trackX,
    y: trackY,
    width: 0,
    height: 12,
    rx: 6,
    fill: PAL.star,
    opacity: 0.85,
  });
  chronoGroup.append(chronoFill);
  for (const frac of [0.25, 0.5, 0.75]) {
    const x = trackX + trackLen * frac;
    chronoGroup.append(
      svgEl('line', {
        x1: x,
        y1: 46,
        x2: x,
        y2: 74,
        stroke: PAL.lineStrong,
        'stroke-width': 1,
      }),
    );
  }
  const endMarkerX = 276;
  const duaGlow = svgEl('circle', {
    cx: endMarkerX,
    cy: 32,
    r: 10,
    fill: 'none',
    stroke: PAL.star,
    'stroke-width': 1.4,
    opacity: 0,
  });
  const endMarkerLine = svgEl('line', {
    x1: endMarkerX,
    y1: 38,
    x2: endMarkerX,
    y2: 82,
    stroke: PAL.star,
    'stroke-width': 1.5,
  });
  const endMarkerDiamond = svgEl('polygon', {
    points: `${endMarkerX},24 ${endMarkerX + 7},32 ${endMarkerX},40 ${endMarkerX - 7},32`,
    fill: PAL.star,
  });
  const chronoKnob = svgEl('circle', {
    cx: trackX,
    cy: trackY + 6,
    r: 6,
    fill: PAL.star,
    stroke: PAL.deep,
    'stroke-width': 1.5,
  });
  const chronoKnobHalo = svgEl('circle', {
    cx: trackX,
    cy: trackY + 6,
    r: 11,
    fill: 'none',
    stroke: PAL.star,
    'stroke-width': 1,
    opacity: 0.35,
  });
  // flag_congestion lamp
  const lampHalo = svgEl('circle', {
    cx: 300,
    cy: 56,
    r: 16,
    fill: 'none',
    stroke: PAL.rose,
    'stroke-width': 1.3,
    opacity: 0.12,
  });
  const lampCore = svgEl('circle', {
    cx: 300,
    cy: 56,
    r: 8.5,
    fill: PAL.panel,
    stroke: PAL.lineStrong,
    'stroke-width': 1.5,
  });
  chronoGroup.append(
    duaGlow,
    endMarkerLine,
    endMarkerDiamond,
    chronoKnobHalo,
    chronoKnob,
    lampHalo,
    lampCore,
  );
  svg.append(chronoGroup);

  // Queue panel
  const queueGroup = svgEl('g', {});
  const V3_SLOT_X = [42, 90, 138, 186, 234, 282];
  const V3_TOKEN_Y = 204;
  for (const xc of V3_SLOT_X) {
    queueGroup.append(
      svgEl('rect', {
        x: xc - 21,
        y: 164,
        width: 42,
        height: 108,
        rx: 10,
        fill: PAL.panel,
        'fill-opacity': 0.4,
        stroke: PAL.line,
        'stroke-width': 1,
      }),
    );
  }
  const wipeRect = svgEl('rect', {
    x: 18,
    y: 172,
    width: 0,
    height: 94,
    rx: 8,
    fill: PAL.rose,
    opacity: 0,
  });
  const wipeLine = svgEl('line', {
    x1: 18,
    y1: 172,
    x2: 18,
    y2: 266,
    stroke: PAL.rose,
    'stroke-width': 2,
    opacity: 0,
  });
  queueGroup.append(wipeRect, wipeLine);
  const queueTokens = svgEl('g', {});
  queueGroup.append(queueTokens);
  svg.append(queueGroup);

  // Sparkline panel
  const sparkGroup = svgEl('g', {});
  const plotX0 = 362;
  const plotX1 = 596;
  const plotTop = 52;
  const plotBottom = 244;
  const xOfPhase = (i: number): number => plotX0 + (i / 5) * (plotX1 - plotX0);
  const yOfVal = (v: number): number => plotBottom - clamp01(v) * (plotBottom - plotTop);
  for (const v of [1, 0.5, 0]) {
    const y = yOfVal(v);
    sparkGroup.append(
      svgEl('line', {
        x1: plotX0 - 6,
        y1: y,
        x2: plotX1 + 6,
        y2: y,
        stroke: PAL.lineStrong,
        'stroke-width': 1,
        'stroke-opacity': 0.7,
      }),
    );
  }
  for (let i = 0; i < 6; i += 1) {
    sparkGroup.append(
      svgEl('line', {
        x1: xOfPhase(i),
        y1: plotTop,
        x2: xOfPhase(i),
        y2: plotBottom,
        stroke: PAL.line,
        'stroke-width': 1,
      }),
    );
  }
  const sparkEndX = 612;
  const sparkEndLine = svgEl('line', {
    x1: sparkEndX,
    y1: 30,
    x2: sparkEndX,
    y2: 258,
    stroke: PAL.star,
    'stroke-width': 1.3,
    'stroke-dasharray': '4 4',
    opacity: 0.4,
  });
  const sparkEndDiamond = svgEl('polygon', {
    points: `${sparkEndX},24 ${sparkEndX + 6},30 ${sparkEndX},36 ${sparkEndX - 6},30`,
    fill: PAL.star,
  });
  const sparkEndGlow = svgEl('circle', {
    cx: sparkEndX,
    cy: 30,
    r: 9,
    fill: 'none',
    stroke: PAL.star,
    'stroke-width': 1.4,
    opacity: 0,
  });
  const fullDSug = svgEl('path', { fill: 'none', stroke: PAL.aurora, 'stroke-width': 1.8, opacity: 0.25 });
  const fullEffort = svgEl('path', {
    fill: 'none',
    stroke: PAL.nebula,
    'stroke-width': 1.8,
    'stroke-dasharray': '5 5',
    opacity: 0.32,
  });
  const activeDSug = svgEl('path', {
    fill: 'none',
    stroke: PAL.aurora,
    'stroke-width': 2.6,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  const activeEffort = svgEl('path', {
    fill: 'none',
    stroke: PAL.nebula,
    'stroke-width': 2.2,
    'stroke-dasharray': '5 5',
    'stroke-linecap': 'round',
  });
  const cursorLine = svgEl('line', {
    x1: plotX0,
    y1: plotTop - 4,
    x2: plotX0,
    y2: plotBottom + 6,
    stroke: PAL.mist,
    'stroke-width': 1,
    opacity: 0.35,
  });
  const dSugHalo = svgEl('circle', {
    cx: plotX0,
    cy: plotBottom,
    r: 8,
    fill: 'none',
    stroke: PAL.aurora,
    'stroke-width': 1,
    opacity: 0.3,
  });
  const dSugDot = svgEl('circle', {
    cx: plotX0,
    cy: plotBottom,
    r: 4.5,
    fill: PAL.aurora,
    stroke: PAL.deep,
    'stroke-width': 1.2,
  });
  const effortDot = svgEl('circle', {
    cx: plotX0,
    cy: plotBottom,
    r: 4,
    fill: PAL.deep,
    stroke: PAL.nebula,
    'stroke-width': 1.8,
  });
  sparkGroup.append(
    sparkEndLine,
    sparkEndDiamond,
    sparkEndGlow,
    fullDSug,
    fullEffort,
    activeDSug,
    activeEffort,
    cursorLine,
    dSugHalo,
    dSugDot,
    effortDot,
  );
  svg.append(sparkGroup);

  const strategyBtns = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-strategy]'));
  const playBtn = host.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  const stepBtn = host.querySelector<HTMLButtonElement>('[data-action="step"]')!;
  const resetBtn = host.querySelector<HTMLButtonElement>('[data-action="reset"]')!;
  const phaseLabel = host.querySelector<HTMLElement>('[data-phase-label]')!;
  const flagLabel = host.querySelector<HTMLElement>('[data-v3-flag]')!;
  const calloutTitle = host.querySelector<HTMLElement>('[data-v3-callout-title]')!;
  const calloutBody = host.querySelector<HTMLElement>('[data-v3-callout-body]')!;
  const statusEl = host.querySelector<HTMLElement>('.duadapt-viz-status')!;

  const phaseDur = 2.7;
  let strategyIdx = 0;
  let phaseIdx = 0;
  let elapsed = 0;
  let wantPlay = false;
  let userPaused = false;
  let hasAutoStarted = false;
  let visible = false;
  let raf = 0;
  let lastTs = 0;

  function strategy(): V3Strategy {
    return V3_STRATEGIES[strategyIdx]!;
  }

  function phaseData(): V3Phase {
    return strategy().phases[phaseIdx]!;
  }

  function fullCurvePath(key: 'dSug' | 'effort'): string {
    const phases = strategy().phases;
    return phases
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(xOfPhase(i))} ${fmt(yOfVal(p[key]))}`)
      .join(' ');
  }

  function renderQueue(phase: V3Phase): void {
    queueTokens.replaceChildren();
    phase.tokens.forEach((tok, slot) => {
      if (!tok) return;
      const x = V3_SLOT_X[slot]!;
      const y = V3_TOKEN_Y;
      const color = tok.tone === 'aurora' ? PAL.aurora : PAL.rose;
      const g = svgEl('g', {});
      if (tok.diff === 0) {
        g.append(
          svgEl('circle', {
            cx: x,
            cy: y,
            r: 12,
            fill: 'none',
            stroke: color,
            'stroke-width': 1,
            'stroke-dasharray': '2 3',
            opacity: 0.45,
          }),
          svgEl('circle', {
            cx: x,
            cy: y,
            r: 5.5,
            fill: PAL.panel,
            stroke: color,
            'stroke-width': 1.6,
          }),
          svgEl('circle', { cx: x, cy: y, r: 2, fill: color }),
        );
      } else {
        g.append(
          svgEl('circle', {
            cx: x,
            cy: y,
            r: 17,
            fill: 'none',
            stroke: color,
            'stroke-width': tok.halfOpen ? 1.5 : 1,
            'stroke-dasharray': tok.halfOpen ? '4 4' : 'none',
            opacity: 0.65,
          }),
          svgEl('circle', {
            cx: x,
            cy: y,
            r: 12.5,
            fill: PAL.deep,
            stroke: color,
            'stroke-width': 1.8,
            'stroke-dasharray': tok.halfOpen ? '5 3' : 'none',
          }),
          svgEl('circle', { cx: x, cy: y, r: 3.4, fill: color, opacity: 0.9 }),
          svgEl('path', {
            d: v3ChevronPath(tok.diff, y + 33),
            transform: `translate(${fmt(x)} 0)`,
            fill: 'none',
            stroke: color,
            'stroke-width': 2.3,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }),
        );
      }
      queueTokens.append(g);
    });
  }

  function renderScene(phase: V3Phase): void {
    fullDSug.setAttribute('d', fullCurvePath('dSug'));
    fullEffort.setAttribute('d', fullCurvePath('effort'));
    renderQueue(phase);
    flagLabel.textContent = phase.flag ? 'ON' : 'OFF';
    flagLabel.style.color = phase.flag ? PAL.rose : PAL.mist;
    lampCore.setAttribute('fill', phase.flag ? PAL.rose : PAL.panel);
    lampCore.setAttribute('stroke', phase.flag ? PAL.rose : PAL.lineStrong);
    calloutTitle.textContent = `Phase ${phaseIdx + 1} / 6 — ${strategy().name}`;
    calloutBody.textContent = phase.callout;
    phaseLabel.textContent = `Phase ${phaseIdx + 1} / 6`;
    for (const btn of strategyBtns) {
      btn.setAttribute('aria-pressed', Number(btn.dataset.strategy) === strategyIdx ? 'true' : 'false');
    }
    playBtn.textContent = prefersReduced() ? 'Play' : wantPlay ? 'Pause' : 'Play';
    playBtn.setAttribute(
      'aria-label',
      prefersReduced()
        ? 'Advance to next phase (reduced motion: animations disabled)'
        : wantPlay
          ? 'Pause ONIONFLATION walkthrough'
          : 'Play ONIONFLATION walkthrough',
    );
    svg.setAttribute(
      'aria-label',
      `${strategy().name}, Phase ${phaseIdx + 1} of 6. ${phase.callout} flag_congestion is ${
        phase.flag ? 'on' : 'off'
      }. Qualitative suggested difficulty versus attacker effort paid chart, illustrative only.`,
    );
  }

  function renderMotion(p: number): void {
    const phases = strategy().phases;
    const cur = phases[phaseIdx]!;
    const prev = phaseIdx === 0 ? null : phases[phaseIdx - 1]!;
    const prevT = prev ? prev.t : 0;
    const t = lerp(prevT, cur.t, p);
    chronoFill.setAttribute('width', fmt(t * trackLen));
    const knobX = trackX + t * trackLen;
    chronoKnob.setAttribute('cx', fmt(knobX));
    chronoKnobHalo.setAttribute('cx', fmt(knobX));

    // End-of-round DUA runs emphasis
    const nearEnd = phaseIdx === 5 ? smooth((p - 0.45) / 0.4) : 0;
    endMarkerLine.setAttribute('stroke-opacity', (0.5 + nearEnd * 0.5).toFixed(2));
    endMarkerDiamond.setAttribute('opacity', (0.7 + nearEnd * 0.3).toFixed(2));
    duaGlow.setAttribute('opacity', (nearEnd * (0.35 + 0.35 * Math.sin(p * Math.PI * 3))).toFixed(2));
    duaGlow.setAttribute('r', fmt(10 + (1 - nearEnd) * 4));
    sparkEndLine.setAttribute('stroke-opacity', (0.4 + nearEnd * 0.6).toFixed(2));
    sparkEndGlow.setAttribute('opacity', (nearEnd * (0.3 + 0.3 * Math.sin(p * Math.PI * 3))).toFixed(2));

    // Flag lamp breathing
    if (cur.flag) {
      const pulse = 0.42 + 0.18 * Math.sin(p * Math.PI * 4);
      lampHalo.setAttribute('opacity', pulse.toFixed(2));
      lampHalo.setAttribute('r', fmt(15 + 1.4 * Math.sin(p * Math.PI * 4)));
    } else {
      lampHalo.setAttribute('opacity', '0.1');
      lampHalo.setAttribute('r', '15');
    }

    // Wipe for trim animation
    if (cur.trim) {
      const sweep = clamp01(p);
      const w = 144 * sweep;
      wipeRect.setAttribute('width', fmt(w));
      wipeRect.setAttribute('opacity', (0.24 * (1 - sweep * 0.35)).toFixed(2));
      wipeLine.setAttribute('x1', fmt(18 + w));
      wipeLine.setAttribute('x2', fmt(18 + w));
      wipeLine.setAttribute('opacity', '0.75');
    } else {
      wipeRect.setAttribute('width', '0');
      wipeRect.setAttribute('opacity', '0');
      wipeLine.setAttribute('opacity', '0');
    }

    // Sparkline cursor + active curves
    const prevDSug = prev ? prev.dSug : cur.dSug;
    const prevEffort = prev ? prev.effort : cur.effort;
    const curDSug = phaseIdx === 0 ? cur.dSug : lerp(prevDSug, cur.dSug, p);
    const curEffort = phaseIdx === 0 ? cur.effort : lerp(prevEffort, cur.effort, p);
    const cursorX = phaseIdx === 0 ? xOfPhase(0) : lerp(xOfPhase(phaseIdx - 1), xOfPhase(phaseIdx), p);
    cursorLine.setAttribute('x1', fmt(cursorX));
    cursorLine.setAttribute('x2', fmt(cursorX));

    let dSugD = '';
    let effortD = '';
    if (phaseIdx > 0) {
      const dPts: string[] = [];
      const ePts: string[] = [];
      for (let k = 0; k <= phaseIdx - 1; k += 1) {
        dPts.push(`${k === 0 ? 'M' : 'L'}${fmt(xOfPhase(k))} ${fmt(yOfVal(phases[k]!.dSug))}`);
        ePts.push(`${k === 0 ? 'M' : 'L'}${fmt(xOfPhase(k))} ${fmt(yOfVal(phases[k]!.effort))}`);
      }
      dSugD = `${dPts.join(' ')} L${fmt(cursorX)} ${fmt(yOfVal(curDSug))}`;
      effortD = `${ePts.join(' ')} L${fmt(cursorX)} ${fmt(yOfVal(curEffort))}`;
    } else {
      dSugD = `M${fmt(cursorX)} ${fmt(yOfVal(curDSug))}`;
      effortD = `M${fmt(cursorX)} ${fmt(yOfVal(curEffort))}`;
    }
    activeDSug.setAttribute('d', dSugD);
    activeEffort.setAttribute('d', effortD);
    const dY = yOfVal(curDSug);
    const eY = yOfVal(curEffort);
    dSugDot.setAttribute('cx', fmt(cursorX));
    dSugDot.setAttribute('cy', fmt(dY));
    dSugHalo.setAttribute('cx', fmt(cursorX));
    dSugHalo.setAttribute('cy', fmt(dY));
    effortDot.setAttribute('cx', fmt(cursorX));
    effortDot.setAttribute('cy', fmt(eY));
  }

  function shouldRun(): boolean {
    return wantPlay && visible && !document.hidden && !prefersReduced();
  }

  function frame(ts: number): void {
    raf = 0;
    if (!shouldRun()) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.06, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    if (elapsed >= phaseDur) {
      elapsed -= phaseDur;
      phaseIdx = (phaseIdx + 1) % 6;
      renderScene(phaseData());
    }
    renderMotion(clamp01(elapsed / phaseDur));
    if (shouldRun()) raf = requestAnimationFrame(frame);
  }

  function stopLoop(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  }

  function syncLoop(): void {
    if (shouldRun()) {
      if (!raf) {
        lastTs = 0;
        raf = requestAnimationFrame(frame);
      }
    } else {
      stopLoop();
    }
  }

  function renderStatic(): void {
    renderScene(phaseData());
    renderMotion(1);
  }

  function advancePhase(): void {
    phaseIdx = (phaseIdx + 1) % 6;
    elapsed = 0;
  }

  strategyBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      strategyIdx = Number(btn.dataset.strategy);
      if (prefersReduced()) {
        phaseIdx = 4;
        elapsed = 0;
        wantPlay = false;
        userPaused = true;
        renderStatic();
        announce(statusEl, `Reduced motion: ${strategy().name} overview at Phase 5 of 6.`);
      } else {
        phaseIdx = 0;
        elapsed = 0;
        wantPlay = true;
        userPaused = false;
        hasAutoStarted = true;
        renderScene(phaseData());
        renderMotion(0);
        syncLoop();
        announce(statusEl, `${strategy().name}: starting from Phase 1 of 6.`);
      }
    });
  });

  playBtn.addEventListener('click', () => {
    if (prefersReduced()) {
      wantPlay = false;
      userPaused = true;
      advancePhase();
      renderStatic();
      announce(statusEl, `Reduced motion: Phase ${phaseIdx + 1} of 6 — ${strategy().name}.`);
      return;
    }
    if (wantPlay) {
      wantPlay = false;
      userPaused = true;
      stopLoop();
      renderScene(phaseData());
      renderMotion(1);
      announce(statusEl, 'ONIONFLATION walkthrough paused.');
    } else {
      wantPlay = true;
      userPaused = false;
      syncLoop();
      renderScene(phaseData());
      renderMotion(wantPlay ? clamp01(elapsed / phaseDur) : 1);
      announce(statusEl, 'ONIONFLATION walkthrough playing.');
    }
  });

  stepBtn.addEventListener('click', () => {
    wantPlay = false;
    userPaused = true;
    stopLoop();
    advancePhase();
    renderStatic();
    announce(statusEl, `${strategy().name}, Phase ${phaseIdx + 1} of 6. ${phaseData().callout}`);
  });

  resetBtn.addEventListener('click', () => {
    wantPlay = false;
    userPaused = true;
    stopLoop();
    phaseIdx = 0;
    elapsed = 0;
    renderStatic();
    announce(statusEl, `${strategy().name}: reset to Phase 1 of 6.`);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else syncLoop();
  });

  onReducedChange((reduced) => {
    if (reduced) {
      wantPlay = false;
      stopLoop();
      if (phaseIdx !== 4) {
        phaseIdx = 4;
        elapsed = 0;
      }
      renderStatic();
    } else {
      renderScene(phaseData());
      renderMotion(wantPlay ? clamp01(elapsed / phaseDur) : 1);
      syncLoop();
    }
  });

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const vis = visibleEnough(entry, 0.55);
      if (vis === visible) return;
      visible = vis;
      if (visible) {
        if (!hasAutoStarted && !prefersReduced() && !userPaused) {
          hasAutoStarted = true;
          phaseIdx = 0;
          elapsed = 0;
          wantPlay = true;
          renderScene(phaseData());
          renderMotion(0);
        }
        syncLoop();
      } else {
        stopLoop();
      }
    },
    { threshold: 0.55 },
  );
  observer.observe(_figure);

  if (prefersReduced()) {
    phaseIdx = 4;
    wantPlay = false;
    renderStatic();
  } else {
    renderScene(phaseData());
    renderMotion(1);
  }
}

/* ==========================================================================
   V4 — delta-tradeoff: Rate-Based DUA — Fixed Sensitivity (δ) Trade-Off
   ========================================================================== */

interface V4StripScene {
  svg: SVGSVGElement;
  loadArea: SVGPathElement;
  loadLine: SVGPathElement;
  curve: SVGPathElement;
}

const V4_PLOT_LEFT = 42;
const V4_PLOT_RIGHT = 308;
const V4_PLOT_TOP = 18;
const V4_PLOT_BOTTOM = 116;

function v4Y(value: number): number {
  return V4_PLOT_BOTTOM - clamp01(value) * (V4_PLOT_BOTTOM - V4_PLOT_TOP);
}

function buildV4Strip(kind: 'burst' | 'flood'): V4StripScene {
  const svg = svgEl('svg', {
    class: 'duadapt-viz-svg duadapt-v4-strip-svg',
    viewBox: '0 0 320 145',
    role: 'img',
    'aria-label':
      kind === 'burst'
        ? 'Crafted Burst response strip'
        : 'Genuine Flood response strip',
  });
  for (const y of [V4_PLOT_TOP, (V4_PLOT_TOP + V4_PLOT_BOTTOM) / 2, V4_PLOT_BOTTOM]) {
    svg.append(
      svgEl('line', {
        x1: V4_PLOT_LEFT,
        y1: y,
        x2: V4_PLOT_RIGHT,
        y2: y,
        stroke: PAL.lineStrong,
        'stroke-width': 1,
        'stroke-opacity': 0.7,
      }),
    );
  }
  const axisText = (x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end'): SVGTextElement => {
    const t = svgEl('text', {
      x,
      y,
      'text-anchor': anchor,
      fill: PAL.dim,
      'font-family': 'var(--font-sans)',
      'font-size': 13.5,
    });
    t.textContent = text;
    return t;
  };
  svg.append(
    axisText(34, 23, 'High', 'end'),
    axisText(34, 120, 'Low', 'end'),
    axisText(175, 141, 'Round', 'middle'),
  );

  const loadValues = (x: number): number => {
    if (kind === 'burst') {
      const g = Math.exp(-(((x - 170) / 24) ** 2));
      return 0.18 + 0.24 * g;
    }
    return 0.14 + 0.62 * smooth((x - 92) / 76);
  };
  const linePoints: string[] = [];
  for (let x = V4_PLOT_LEFT; x <= V4_PLOT_RIGHT; x += 4) {
    linePoints.push(`${x === V4_PLOT_LEFT ? 'M' : 'L'}${fmt(x)} ${fmt(v4Y(loadValues(x)))}`);
  }
  const loadArea = svgEl('path', {
    d: `${linePoints.join(' ')} L${V4_PLOT_RIGHT} ${V4_PLOT_BOTTOM} L${V4_PLOT_LEFT} ${V4_PLOT_BOTTOM} Z`,
    fill: PAL.star,
    'fill-opacity': 0.16,
    stroke: 'none',
  });
  const loadLine = svgEl('path', {
    d: linePoints.join(' '),
    fill: 'none',
    stroke: PAL.star,
    'stroke-width': 1.4,
    'stroke-dasharray': '4 4',
    opacity: 0.75,
  });
  const curve = svgEl('path', {
    d: '',
    fill: 'none',
    stroke: PAL.aurora,
    'stroke-width': 2.5,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  svg.append(loadArea, loadLine, curve);
  return { svg, loadArea, loadLine, curve };
}

function mountDeltaTradeoff(_figure: HTMLElement, host: HTMLElement): void {
  const rangeId = `duadapt-v4-range-${Math.random().toString(36).slice(2, 8)}`;
  host.innerHTML = `
<div class="duadapt-viz-controls duadapt-v4-controls">
  <label for="${rangeId}" style="display:block;color:var(--color-ink);font-weight:500;margin-bottom:4px">Fixed sensitivity δ</label>
  <input id="${rangeId}" class="duadapt-v4-slider" type="range" min="0" max="8" step="1" value="4" aria-valuetext="Default δ = 1">
  <div aria-hidden="true" style="display:flex;justify-content:space-between;gap:8px;font-size:0.8125rem;color:var(--color-dim);margin-top:4px">
    <span>Low δ · Responsive</span>
    <span style="color:var(--color-mist)">Default δ = 1</span>
    <span>High δ · Damped</span>
  </div>
  <div style="margin-top:8px">
    <button type="button" class="duadapt-viz-btn" data-action="reset">Reset to δ = 1</button>
  </div>
</div>
<div class="duadapt-v4-gauge" role="img" aria-label="Qualitative gauge comparing mu_adjust with mu_target">
  <div style="display:flex;justify-content:space-between;gap:8px;font-size:0.8125rem;color:var(--color-mist);margin-bottom:6px">
    <span>μ_adjust</span><span>μ_target</span>
  </div>
  <div style="position:relative;height:10px;border-radius:999px;background:var(--color-panel-raised);border:1px solid var(--color-line)">
    <span data-v4-gauge-fill style="position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:var(--color-aurora);width:60%;display:block"></span>
    <span style="position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--color-star);left:60%;display:block"></span>
  </div>
  <p data-v4-gauge-state style="margin:6px 0 0;font-size:0.84rem;color:var(--color-mist)"></p>
</div>
<div class="duadapt-v4-strips">
  <div class="duadapt-v4-strip">
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
      <span style="color:var(--color-ink);font-weight:500">Crafted Burst</span>
      <span class="duadapt-v4-chip duadapt-v4-chip--warn" data-v4-chip="burst">Inflation Amplified</span>
    </div>
    <div data-v4-burst></div>
    <p style="margin:6px 0 0;font-size:0.8125rem;color:var(--color-dim)">Brief artificial spike, low sustained load.</p>
  </div>
  <div class="duadapt-v4-strip">
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
      <span style="color:var(--color-ink);font-weight:500">Genuine Flood</span>
      <span class="duadapt-v4-chip duadapt-v4-chip--ok" data-v4-chip="flood">Prompt Defense</span>
    </div>
    <div data-v4-flood></div>
    <p style="margin:6px 0 0;font-size:0.8125rem;color:var(--color-dim)">Real sustained congestion over the round.</p>
  </div>
</div>
<p data-v4-takeaway style="margin:10px 0 0;color:var(--color-mist);font-size:0.9rem"></p>
<div class="duadapt-viz-status" role="status" aria-live="polite"></div>`;

  const range = host.querySelector<HTMLInputElement>('.duadapt-v4-slider')!;
  const resetBtn = host.querySelector<HTMLButtonElement>('[data-action="reset"]')!;
  const gaugeFill = host.querySelector<HTMLElement>('[data-v4-gauge-fill]')!;
  const gaugeState = host.querySelector<HTMLElement>('[data-v4-gauge-state]')!;
  const gaugeEl = host.querySelector<HTMLElement>('.duadapt-v4-gauge')!;
  const burstHost = host.querySelector<HTMLElement>('[data-v4-burst]')!;
  const floodHost = host.querySelector<HTMLElement>('[data-v4-flood]')!;
  const burstChip = host.querySelector<HTMLElement>('[data-v4-chip="burst"]')!;
  const floodChip = host.querySelector<HTMLElement>('[data-v4-chip="flood"]')!;
  const takeawayEl = host.querySelector<HTMLElement>('[data-v4-takeaway]')!;
  const statusEl = host.querySelector<HTMLElement>('.duadapt-viz-status')!;

  const burstScene = buildV4Strip('burst');
  const floodScene = buildV4Strip('flood');
  burstHost.append(burstScene.svg);
  floodHost.append(floodScene.svg);

  const muTarget = 0.6;

  function deltaLabel(idx: number): string {
    if (idx === 0) return 'Low δ · Responsive';
    if (idx === 4) return 'Default δ = 1';
    if (idx === 8) return 'High δ · Damped';
    if (idx < 4) return `Responsive side (position ${idx} of 8)`;
    return `Damped side (position ${idx} of 8)`;
  }

  function burstCurve(idx: number): string {
    const pos = idx / 8;
    const amp = 0.66 - pos * 0.58;
    const pts: string[] = [];
    for (let x = V4_PLOT_LEFT; x <= V4_PLOT_RIGHT; x += 4) {
      const g = Math.exp(-(((x - 170) / 26) ** 2));
      const val = 0.18 + amp * g;
      pts.push(`${x === V4_PLOT_LEFT ? 'M' : 'L'}${fmt(x)} ${fmt(v4Y(val))}`);
    }
    return pts.join(' ');
  }

  function floodCurve(idx: number): string {
    const pos = idx / 8;
    const center = lerp(110, 232, pos);
    const width = lerp(26, 44, pos);
    const peak = lerp(0.68, 0.46, pos);
    const pts: string[] = [];
    for (let x = V4_PLOT_LEFT; x <= V4_PLOT_RIGHT; x += 4) {
      const val = 0.16 + peak * smooth((x - (center - width)) / (2 * width));
      pts.push(`${x === V4_PLOT_LEFT ? 'M' : 'L'}${fmt(x)} ${fmt(v4Y(val))}`);
    }
    return pts.join(' ');
  }

  function update(announceText = false): void {
    const idx = clamp(Number(range.value), 0, 8);
    range.setAttribute('aria-valuetext', deltaLabel(idx));
    const mu = 0.94 - (idx / 8) * 0.68;
    gaugeFill.style.width = `${(mu * 100).toFixed(1)}%`;
    let gaugeText: string;
    let gaugeTone: string;
    if (mu > muTarget + 0.06) {
      gaugeText = 'μ_adjust above μ_target → difficulty is raised aggressively.';
      gaugeTone = PAL.rose;
    } else if (mu < muTarget - 0.06) {
      gaugeText = 'μ_adjust below μ_target → difficulty adjustments are damped.';
      gaugeTone = PAL.aurora;
    } else {
      gaugeText = 'μ_adjust near μ_target → balanced adjustment.';
      gaugeTone = PAL.star;
    }
    gaugeFill.style.background = gaugeTone;
    gaugeState.textContent = gaugeText;
    gaugeEl.setAttribute(
      'aria-label',
      `Qualitative gauge comparing mu_adjust with mu_target at ${deltaLabel(idx)}: ${gaugeText}`,
    );

    // Crafted Burst strip
    const burstAmp = idx <= 3;
    burstScene.curve.setAttribute('d', burstCurve(idx));
    burstScene.curve.setAttribute('stroke', burstAmp ? PAL.rose : PAL.aurora);
    burstChip.textContent = burstAmp ? 'Inflation Amplified' : 'Burst Damped';
    burstChip.className = `duadapt-v4-chip ${burstAmp ? 'duadapt-v4-chip--warn' : 'duadapt-v4-chip--ok'}`;
    burstScene.svg.setAttribute(
      'aria-label',
      `Crafted Burst: brief artificial spike with low sustained load. At ${deltaLabel(idx)}, the difficulty response is ${
        burstAmp ? 'amplified, inflating difficulty' : 'damped, resisting the burst'
      }.`,
    );

    // Genuine Flood strip
    const floodSluggish = idx >= 5;
    floodScene.curve.setAttribute('d', floodCurve(idx));
    floodScene.curve.setAttribute('stroke', floodSluggish ? PAL.rose : PAL.aurora);
    floodChip.textContent = floodSluggish ? 'Sluggish Response' : 'Prompt Defense';
    floodChip.className = `duadapt-v4-chip ${floodSluggish ? 'duadapt-v4-chip--warn' : 'duadapt-v4-chip--ok'}`;
    floodScene.svg.setAttribute(
      'aria-label',
      `Genuine Flood: real sustained congestion. At ${deltaLabel(idx)}, the difficulty response is ${
        floodSluggish ? 'sluggish, lagging behind the flood' : 'prompt, defending service capacity'
      }.`,
    );

    let takeaway: string;
    if (idx < 4) {
      takeaway =
        'Low δ (responsive): prompt defense against a genuine flood, but crafted bursts are amplified.';
    } else if (idx > 4) {
      takeaway =
        'High δ (damped): crafted bursts are damped, but a genuine flood faces a sluggish response.';
    } else {
      takeaway =
        'Default δ = 1: damps the crafted burst enough while still defending promptly against a genuine flood.';
    }
    takeawayEl.textContent = takeaway;
    if (announceText) {
      announce(statusEl, `${deltaLabel(idx)}. ${takeaway}`);
    }
  }

  range.addEventListener('input', () => update(false));
  range.addEventListener('change', () => update(true));
  resetBtn.addEventListener('click', () => {
    range.value = '4';
    update(true);
  });

  update(false);
}

/* ==========================================================================
   V5 — ppo-loop: Conceptual Service-Telemetry & PPO Feedback Loop
   ========================================================================== */

interface V5NodeDef {
  id: string;
  label: string;
  desc: string;
  x: number;
  y: number;
  lx: number;
  ly: number;
  anchor: 'start' | 'middle' | 'end';
}

interface V5LayoutDef {
  viewBox: string;
  desktop: boolean;
  nodeR: number;
  haloR: number;
  fontSize: number;
  nodes: V5NodeDef[];
  bends: number[];
}

interface V5NodeEls {
  halo: SVGCircleElement;
  core: SVGCircleElement;
  dot: SVGCircleElement;
  label: SVGTextElement;
}

interface V5StaticDot {
  el: SVGCircleElement;
  edge: number;
}

interface V5Scene {
  svg: SVGSVGElement;
  edges: Cubic[];
  edgePaths: SVGPathElement[];
  nodes: V5NodeEls[];
  ringComet: RingComet;
  staticDots: V5StaticDot[];
}

const V5_NODE_DEFS: Array<{ id: string; label: string; desc: string }> = [
  {
    id: 'telemetry',
    label: 'Service Telemetry',
    desc: 'Aggregate queue and load signals only — zero client IPs.',
  },
  {
    id: 'ppo',
    label: 'PPO Policy',
    desc: 'Conceptual policy maps aggregate telemetry trends to a sensitivity adjustment.',
  },
  {
    id: 'delta',
    label: 'Sensitivity δ',
    desc: 'Sensitivity δ scales how strongly load changes move difficulty (higher δ damps, lower δ responds).',
  },
  {
    id: 'dua',
    label: 'Rate-Based DUA',
    desc: 'Rate-based rule updates suggested difficulty at round boundaries from μ_adjust vs μ_target.',
  },
  {
    id: 'onion',
    label: 'Onion Service',
    desc: 'Publishes suggested difficulty D_sug and observes the next round’s queue pressure.',
  },
];

const V5_LAYOUT_DESKTOP: V5LayoutDef = {
  viewBox: '0 0 640 245',
  desktop: true,
  nodeR: 12,
  haloR: 18,
  fontSize: 14,
  nodes: [
    { ...V5_NODE_DEFS[0]!, x: 104, y: 72, lx: 104, ly: 42, anchor: 'middle' },
    { ...V5_NODE_DEFS[1]!, x: 320, y: 54, lx: 320, ly: 26, anchor: 'middle' },
    { ...V5_NODE_DEFS[2]!, x: 536, y: 88, lx: 536, ly: 56, anchor: 'middle' },
    { ...V5_NODE_DEFS[3]!, x: 468, y: 190, lx: 468, ly: 226, anchor: 'middle' },
    { ...V5_NODE_DEFS[4]!, x: 176, y: 190, lx: 176, ly: 226, anchor: 'middle' },
  ],
  bends: [-16, -22, 20, -14, -16],
};

const V5_LAYOUT_MOBILE: V5LayoutDef = {
  viewBox: '0 0 330 350',
  desktop: false,
  nodeR: 10.5,
  haloR: 16,
  fontSize: 15,
  nodes: [
    { ...V5_NODE_DEFS[0]!, x: 86, y: 54, lx: 86, ly: 26, anchor: 'middle' },
    { ...V5_NODE_DEFS[1]!, x: 252, y: 118, lx: 224, ly: 123, anchor: 'end' },
    { ...V5_NODE_DEFS[2]!, x: 248, y: 234, lx: 248, ly: 262, anchor: 'middle' },
    { ...V5_NODE_DEFS[3]!, x: 150, y: 304, lx: 150, ly: 332, anchor: 'middle' },
    { ...V5_NODE_DEFS[4]!, x: 60, y: 214, lx: 88, ly: 219, anchor: 'start' },
  ],
  bends: [-18, 16, -12, -12, -16],
};

function buildV5Svg(def: V5LayoutDef): V5Scene {
  const svg = svgEl('svg', {
    class: `duadapt-viz-svg duadapt-v5-svg duadapt-v5-svg--${def.desktop ? 'desktop' : 'mobile'}`,
    viewBox: def.viewBox,
    role: 'img',
    'aria-label': 'Conceptual service telemetry and PPO feedback loop',
  });
  const edgeLayer = svgEl('g', {});
  const pulseLayer = svgEl('g', {});
  const staticLayer = svgEl('g', {});
  const nodeLayer = svgEl('g', {});
  svg.append(edgeLayer, pulseLayer, staticLayer, nodeLayer);

  const edges: Cubic[] = [];
  const edgePaths: SVGPathElement[] = [];
  for (let i = 0; i < def.nodes.length; i += 1) {
    const a = def.nodes[i]!;
    const b = def.nodes[(i + 1) % def.nodes.length]!;
    const curve = curveBetween({ x: a.x, y: a.y }, { x: b.x, y: b.y }, def.bends[i] ?? 0);
    edges.push(curve);
    const path = svgEl('path', {
      d: pathD(curve),
      fill: 'none',
      stroke: PAL.lineStrong,
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
      opacity: 0.9,
    });
    edgeLayer.append(path);
    edgePaths.push(path);
  }

  const ringComet = new RingComet(pulseLayer, 5);

  const staticDots: V5StaticDot[] = [];
  edges.forEach((curve, edgeIdx) => {
    for (let k = 0; k < 4; k += 1) {
      const local = 0.64 - k * 0.06;
      const pt = cubicPoint(curve, local);
      const el = svgEl('circle', {
        cx: fmt(pt.x),
        cy: fmt(pt.y),
        r: k === 0 ? 3.2 : Math.max(1.2, 2.5 - k * 0.4),
        fill: PAL.aurora,
        opacity: k === 0 ? 0.95 : Math.max(0.2, 0.7 - k * 0.16),
        'pointer-events': 'none',
        display: 'none',
      });
      staticLayer.append(el);
      staticDots.push({ el, edge: edgeIdx });
    }
  });

  const nodes: V5NodeEls[] = [];
  for (const n of def.nodes) {
    const g = svgEl('g', {});
    const halo = svgEl('circle', {
      cx: n.x,
      cy: n.y,
      r: def.haloR,
      fill: 'none',
      stroke: PAL.lineStrong,
      'stroke-width': 1,
    });
    const core = svgEl('circle', {
      cx: n.x,
      cy: n.y,
      r: def.nodeR,
      fill: PAL.deep,
      stroke: PAL.lineStrong,
      'stroke-width': 1.5,
    });
    const dot = svgEl('circle', { cx: n.x, cy: n.y, r: 2.6, fill: PAL.dim });
    const label = svgEl('text', {
      x: n.lx,
      y: n.ly,
      'text-anchor': n.anchor,
      fill: PAL.mist,
      'font-family': 'var(--font-sans)',
      'font-size': def.fontSize,
      'font-weight': 500,
      'letter-spacing': '-0.01em',
    });
    label.textContent = n.label;
    g.append(halo, core, dot, label);
    nodeLayer.append(g);
    nodes.push({ halo, core, dot, label });
  }

  return { svg, edges, edgePaths, nodes, ringComet, staticDots };
}

type V5Posture = 'Balanced' | 'Damped (↑δ)' | 'Responsive (↓δ)';

interface SimStateDetail {
  posture?: string;
  scenario?: string;
  round?: number;
}

function normalizePosture(value: string | undefined): V5Posture {
  if (value && value.includes('Damped')) return 'Damped (↑δ)';
  if (value && value.includes('Responsive')) return 'Responsive (↓δ)';
  return 'Balanced';
}

function mountPpoLoop(_figure: HTMLElement, host: HTMLElement): void {
  host.innerHTML = `
<div class="duadapt-viz-controls">
  <div class="duadapt-viz-actions" role="group" aria-label="Loop controls">
    <button type="button" class="duadapt-viz-btn duadapt-viz-btn--primary" data-action="play">Play</button>
  </div>
  <span class="duadapt-v5-sync" data-v5-sync style="align-self:flex-start;display:inline-flex;align-items:center;gap:6px;font-size:0.8125rem;color:var(--color-mist)">Synced Posture: <strong data-v5-posture style="color:var(--color-ink)">Balanced</strong></span>
</div>
<div data-v5-stage></div>
<div class="duadapt-v5-nodes" role="group" aria-label="Feedback loop nodes"></div>
<p class="duadapt-v5-desc" data-v5-desc aria-live="polite" style="margin:8px 0 0;font-size:0.9rem;color:var(--color-mist)"></p>
<div class="duadapt-viz-status" role="status" aria-live="polite"></div>`;

  const stage = host.querySelector<HTMLElement>('[data-v5-stage]')!;
  const desktop = buildV5Svg(V5_LAYOUT_DESKTOP);
  const mobile = buildV5Svg(V5_LAYOUT_MOBILE);
  stage.append(desktop.svg, mobile.svg);
  const scenes = [desktop, mobile];

  watchNarrow((narrow) => {
    desktop.svg.style.display = narrow ? 'none' : 'block';
    mobile.svg.style.display = narrow ? 'block' : 'none';
  });

  const playBtn = host.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  const postureEl = host.querySelector<HTMLElement>('[data-v5-posture]')!;
  const syncEl = host.querySelector<HTMLElement>('[data-v5-sync]')!;
  const nodesWrap = host.querySelector<HTMLElement>('.duadapt-v5-nodes')!;
  const descEl = host.querySelector<HTMLElement>('[data-v5-desc]')!;
  const statusEl = host.querySelector<HTMLElement>('.duadapt-viz-status')!;

  V5_NODE_DEFS.forEach((nodeDef, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'duadapt-v5-node-btn';
    btn.dataset.node = String(i);
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.textContent = nodeDef.label;
    nodesWrap.append(btn);
  });
  const nodeBtns = Array.from(nodesWrap.querySelectorAll<HTMLButtonElement>('.duadapt-v5-node-btn'));

  let posture: V5Posture = 'Balanced';
  let selected = 0;
  let u = 0.2;
  let visible = false;
  let userPaused = false;
  let hasAutoStarted = false;
  let raf = 0;
  let lastTs = 0;

  function edgeColor(i: number): string {
    if (posture === 'Damped (↑δ)' && (i === 1 || i === 2)) return PAL.rose;
    return i === 0 || i === 4 ? PAL.star : PAL.aurora;
  }

  function paintEdges(): void {
    for (const scene of scenes) {
      scene.edgePaths.forEach((path, i) => {
        const damping = posture === 'Damped (↑δ)' && (i === 1 || i === 2);
        path.setAttribute('stroke', damping ? PAL.rose : PAL.lineStrong);
        path.setAttribute('stroke-opacity', damping ? '0.5' : '0.9');
        path.setAttribute('stroke-width', damping ? '1.6' : '1.4');
      });
      for (const dot of scene.staticDots) {
        dot.el.setAttribute('fill', edgeColor(dot.edge));
      }
    }
  }

  function renderNodes(): void {
    for (const scene of scenes) {
      scene.nodes.forEach((node, i) => {
        const active = i === selected;
        node.halo.setAttribute('stroke', active ? PAL.star : PAL.lineStrong);
        node.halo.setAttribute('stroke-width', active ? '1.8' : '1');
        node.halo.setAttribute('opacity', active ? '0.95' : '1');
        node.core.setAttribute('stroke', active ? PAL.star : PAL.lineStrong);
        node.dot.setAttribute('fill', active ? PAL.star : PAL.dim);
        node.label.setAttribute('fill', active ? PAL.ink : PAL.mist);
      });
    }
    nodeBtns.forEach((btn, i) => btn.setAttribute('aria-pressed', i === selected ? 'true' : 'false'));
    descEl.textContent = V5_NODE_DEFS[selected]!.desc;
    const info = `Five-node conceptual feedback loop: Service Telemetry to PPO Policy to Sensitivity delta to Rate-Based DUA to Onion Service and back to Service Telemetry. Selected node: ${
      V5_NODE_DEFS[selected]!.label
    }. Synced posture: ${posture}. Conceptual / Illustrative Simulation (not experimental paper data).`;
    desktop.svg.setAttribute('aria-label', info);
    mobile.svg.setAttribute('aria-label', `${info} Compact vertical layout.`);
  }

  function renderStaticMotif(): void {
    for (const scene of scenes) {
      scene.ringComet.place(scene.edges, u, edgeColor, false);
      for (const dot of scene.staticDots) {
        dot.el.setAttribute('display', 'inline');
        dot.el.setAttribute('fill', edgeColor(dot.edge));
      }
    }
  }

  function renderMotion(): void {
    if (prefersReduced()) {
      renderStaticMotif();
      return;
    }
    for (const scene of scenes) {
      for (const dot of scene.staticDots) dot.el.setAttribute('display', 'none');
      scene.ringComet.place(scene.edges, u, edgeColor, true);
    }
  }

  function shouldPlay(): boolean {
    return visible && !userPaused && !prefersReduced() && !document.hidden;
  }

  function frame(ts: number): void {
    raf = 0;
    if (!shouldPlay()) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.06, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    u = (u + dt * 0.11) % 1;
    renderMotion();
    if (shouldPlay()) raf = requestAnimationFrame(frame);
  }

  function stopLoop(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  }

  function syncLoop(): void {
    if (shouldPlay()) {
      if (!raf) {
        lastTs = 0;
        raf = requestAnimationFrame(frame);
      }
    } else {
      stopLoop();
    }
  }

  function updatePlayLabel(): void {
    if (prefersReduced()) {
      playBtn.textContent = 'Play';
      playBtn.setAttribute('aria-label', 'Highlight next loop node (reduced motion: animations disabled)');
      return;
    }
    const playing = shouldPlay();
    playBtn.textContent = playing ? 'Pause' : 'Play';
    playBtn.setAttribute('aria-label', playing ? 'Pause feedback loop animation' : 'Play feedback loop animation');
  }

  function applySimState(detail: SimStateDetail): void {
    const next = normalizePosture(detail.posture);
    const changed = next !== posture;
    posture = next;
    postureEl.textContent = posture;
    syncEl.setAttribute('data-posture', posture);
    if (changed) {
      paintEdges();
      renderNodes();
      renderMotion();
    }
  }

  const onSimState = (event: Event): void => {
    const detail = (event as CustomEvent<SimStateDetail>).detail;
    if (detail) applySimState(detail);
  };
  window.addEventListener('duadapt:sim-state', onSimState);
  const initial = (window as unknown as { __duadaptSimState?: SimStateDetail }).__duadaptSimState;
  if (initial) applySimState(initial);

  nodeBtns.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      selected = i;
      renderNodes();
      announce(statusEl, `${V5_NODE_DEFS[i]!.label}: ${V5_NODE_DEFS[i]!.desc}`);
    });
  });

  playBtn.addEventListener('click', () => {
    if (prefersReduced()) {
      selected = (selected + 1) % V5_NODE_DEFS.length;
      renderNodes();
      renderMotion();
      updatePlayLabel();
      announce(
        statusEl,
        `Reduced motion: static highlight on ${V5_NODE_DEFS[selected]!.label}. ${V5_NODE_DEFS[selected]!.desc}`,
      );
      return;
    }
    if (shouldPlay()) {
      userPaused = true;
      stopLoop();
      announce(statusEl, 'Feedback loop animation paused.');
    } else {
      userPaused = false;
      syncLoop();
      renderMotion();
      announce(statusEl, 'Feedback loop animation playing.');
    }
    updatePlayLabel();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else syncLoop();
    updatePlayLabel();
  });

  onReducedChange((reduced) => {
    if (reduced) {
      stopLoop();
      renderStaticMotif();
    } else {
      renderMotion();
      syncLoop();
    }
    updatePlayLabel();
  });

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const vis = visibleEnough(entry, 0.25);
      if (vis === visible) return;
      visible = vis;
      if (visible) {
        if (!hasAutoStarted && !prefersReduced() && !userPaused) {
          hasAutoStarted = true;
        }
        syncLoop();
      } else {
        stopLoop();
      }
      updatePlayLabel();
    },
    { threshold: 0.25 },
  );
  observer.observe(_figure);

  paintEdges();
  renderNodes();
  if (prefersReduced()) {
    renderStaticMotif();
  } else {
    renderMotion();
  }
  updatePlayLabel();
}

/* ==========================================================================
   Public initializer
   ========================================================================== */

export function initDuadaptExplorable(root: ParentNode = document): void {
  const nodes: HTMLElement[] = [];
  if (root instanceof Element && root.matches('[data-duadapt-viz]')) {
    nodes.push(root as HTMLElement);
  }
  root.querySelectorAll<HTMLElement>('[data-duadapt-viz]').forEach((node) => nodes.push(node));

  for (const figure of nodes) {
    if (figure.dataset.duadaptVizReady === 'true') continue;
    const host = figure.querySelector<HTMLElement>('[data-viz-mount]');
    if (!host) continue;
    figure.dataset.duadaptVizReady = 'true';
    const key = figure.dataset.duadaptViz;
    if (key === 'tor-rendezvous') {
      mountTorRendezvous(figure, host);
    } else if (key === 'pow-queue') {
      mountPowQueue(figure, host);
    } else if (key === 'onionflation') {
      mountOnionflation(figure, host);
    } else if (key === 'delta-tradeoff') {
      mountDeltaTradeoff(figure, host);
    } else if (key === 'ppo-loop') {
      mountPpoLoop(figure, host);
    }
  }
}
