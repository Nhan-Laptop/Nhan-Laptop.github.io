/* DUAdapt — Conceptual / Illustrative Simulation (not experimental paper data).
   Pure TypeScript + SVG DOM generation, zero external dependencies.
   All axes and readouts are qualitative; no experimental paper metrics. */

const DISCLAIMER = 'Conceptual / Illustrative Simulation (not experimental paper data)';
const MAX_ROUND = 40;
const ROUNDS_PER_SECOND = 7;

type ScenarioKey = 'mixed' | 'burst' | 'flood' | 'maintenance';
type BandTone = 'rose' | 'star' | 'nebula';

interface Band {
  start: number;
  end: number;
  label: string;
  tone: BandTone;
}

interface Sample {
  round: number;
  pressure: number;
  high: number;
  low: number;
  adaptive: number;
  delta: number;
  stage: string;
}

interface ScenarioDef {
  key: ScenarioKey;
  label: string;
  bands: Band[];
  summaries: Record<string, string>;
  build: () => Sample[];
  stageOf: (round: number) => string;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const gauss = (x: number, center: number, width: number) => Math.exp(-(((x - center) / width) ** 2));
const smooth = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
const ramp = (x: number, start: number, end: number) => smooth((x - start) / (end - start));

/* ---------- Qualitative scenario trajectories ---------- */

function stageBurst(r: number): string {
  if (r < 8) return 'Baseline';
  if (r <= 17) return 'Inflation Burst';
  if (r <= 29) return 'Recovery';
  return 'Cool-down';
}

function buildBurst(): Sample[] {
  const out: Sample[] = [];
  let high = 0.16;
  for (let r = 0; r <= MAX_ROUND; r += 1) {
    if (r > 0) high = Math.max(0.16, high - 0.004);
    if (r === 9 || r === 12 || r === 15) high = Math.min(1, high + 0.25);
    const pressure = clamp01(
      0.12 + 0.34 * (gauss(r, 9, 0.75) + gauss(r, 12, 0.75) + gauss(r, 15, 0.75)),
    );
    const low = clamp01(0.12 + 0.02 * gauss(r, 12, 3));
    const adaptive = clamp01(0.15 + 0.02 * ramp(r, 0, 8) + 0.2 * gauss(r, 11, 2.4));
    const delta = clamp01(0.5 + 0.38 * ramp(r, 8, 14) - 0.12 * ramp(r, 26, 40));
    out.push({ round: r, pressure, high, low, adaptive, delta, stage: stageBurst(r) });
  }
  return out;
}

function stageFlood(r: number): string {
  if (r < 7) return 'Baseline';
  if (r <= 19) return 'Rising Flood';
  if (r <= 33) return 'Sustained Flood';
  return 'Cool-down';
}

function buildFlood(): Sample[] {
  const out: Sample[] = [];
  for (let r = 0; r <= MAX_ROUND; r += 1) {
    const pressure = clamp01(0.13 + 0.79 * ramp(r, 7, 18) - 0.66 * ramp(r, 33, 40));
    const high = clamp01(0.16 + 0.8 * ramp(r, 6, 18) - 0.06 * ramp(r, 35, 40));
    const low = clamp01(0.13 + 0.28 * ramp(r, 8, 40));
    const adaptive = clamp01(0.16 + 0.64 * ramp(r, 7, 22) - 0.3 * ramp(r, 33, 40));
    const delta = clamp01(0.5 - 0.28 * ramp(r, 6, 18) + 0.42 * ramp(r, 33, 40));
    out.push({ round: r, pressure, high, low, adaptive, delta, stage: stageFlood(r) });
  }
  return out;
}

function stageMixed(r: number): string {
  if (r <= 8) return 'Baseline';
  if (r <= 15) return 'Inflation Burst';
  if (r <= 20) return 'Recovery';
  if (r <= 33) return 'Sustained Flood';
  return 'Cool-down';
}

function buildMixed(): Sample[] {
  const out: Sample[] = [];
  for (let r = 0; r <= MAX_ROUND; r += 1) {
    const pressure = clamp01(
      0.14 +
        0.26 * (gauss(r, 10, 0.75) + gauss(r, 12, 0.75)) +
        0.76 * ramp(r, 20, 26) -
        0.7 * ramp(r, 33, 40),
    );
    const high = clamp01(
      0.16 +
        0.56 * ramp(r, 9, 12) -
        0.1 * ramp(r, 15, 20) +
        0.38 * ramp(r, 20, 28) -
        0.08 * ramp(r, 34, 40),
    );
    const low = clamp01(0.13 + 0.27 * ramp(r, 22, 40));
    const adaptive = clamp01(
      0.16 +
        0.16 * ramp(r, 9, 12) -
        0.12 * ramp(r, 15, 19) +
        0.62 * ramp(r, 20, 28) -
        0.34 * ramp(r, 34, 40),
    );
    const delta = clamp01(
      0.5 +
        0.34 * ramp(r, 8, 12) -
        0.18 * ramp(r, 15, 20) -
        0.4 * ramp(r, 20, 26) +
        0.45 * ramp(r, 33, 40),
    );
    out.push({ round: r, pressure, high, low, adaptive, delta, stage: stageMixed(r) });
  }
  return out;
}

function stageMaintenance(r: number): string {
  if (r < 6) return 'Baseline';
  if (r <= 12) return 'Initial Spike';
  if (r <= 24) return 'Relaxation';
  return 'Maintenance Drip';
}

function buildMaintenance(): Sample[] {
  const out: Sample[] = [];
  const pressureProbes = [14, 18, 22, 26, 30, 34, 38];
  const difficultyProbes = [15, 19, 23, 27, 31, 35, 39];
  for (let r = 0; r <= MAX_ROUND; r += 1) {
    let pressure = 0.12 + 0.3 * gauss(r, 9, 1.8);
    for (const probe of pressureProbes) pressure += 0.08 * gauss(r, probe, 0.7);
    pressure = clamp01(pressure);

    let high = 0.16 + 0.6 * ramp(r, 6, 11) - 0.22 * ramp(r, 12, 40);
    for (const probe of difficultyProbes) {
      if (r >= probe) high += 0.05 * Math.exp(-(r - probe) / 1.5);
    }
    high = clamp01(high);

    const low = clamp01(0.13 + 0.02 * gauss(r, 9, 2));

    let adaptive = 0.16 + 0.18 * ramp(r, 6, 10) - 0.17 * ramp(r, 11, 28);
    for (const probe of pressureProbes) {
      if (r >= probe) adaptive += 0.012 * Math.exp(-(r - probe) / 1.2);
    }
    adaptive = clamp01(adaptive);

    const delta = clamp01(0.5 + 0.35 * ramp(r, 7, 14) + 0.08 * ramp(r, 16, 28));
    out.push({ round: r, pressure, high, low, adaptive, delta, stage: stageMaintenance(r) });
  }
  return out;
}

const SCENARIOS: Record<ScenarioKey, ScenarioDef> = {
  mixed: {
    key: 'mixed',
    label: 'Mixed Regime',
    bands: [
      { start: 9, end: 15, label: 'Inflation Burst', tone: 'rose' },
      { start: 21, end: 33, label: 'Sustained Flood', tone: 'star' },
    ],
    stageOf: stageMixed,
    build: buildMixed,
    summaries: {
      Baseline: 'Calm baseline with balanced sensitivity.',
      'Inflation Burst':
        'Adaptive damps sensitivity (↑δ) and resists crafted spikes; static high sensitivity over-reacts.',
      Recovery: 'Brief calm; adaptive returns toward balanced sensitivity while static high stays inflated.',
      'Sustained Flood':
        'Adaptive lowers δ to respond promptly; static low lags and static high over-escalates.',
      'Cool-down':
        'Adaptive raises δ and relaxes difficulty smoothly; neither static extreme adapts across regimes.',
    },
  },
  burst: {
    key: 'burst',
    label: 'Inflation Burst',
    bands: [{ start: 8, end: 16, label: 'Inflation Burst', tone: 'rose' }],
    stageOf: stageBurst,
    build: buildBurst,
    summaries: {
      Baseline: 'Quiet baseline; all policies begin near similar suggested difficulty.',
      'Inflation Burst':
        'Crafted end-of-round spikes lift the over-sensitive static curve while sustained load stays low.',
      Recovery:
        'Adaptive raises δ to damp transient volatility; static high sensitivity stays inflated.',
      'Cool-down': 'Calm traffic returns; static high difficulty remains elevated and can burden clients.',
    },
  },
  flood: {
    key: 'flood',
    label: 'Sustained Flood',
    bands: [{ start: 8, end: 33, label: 'Sustained Flood', tone: 'star' }],
    stageOf: stageFlood,
    build: buildFlood,
    summaries: {
      Baseline: 'Quiet baseline before a genuine introduction flood begins.',
      'Rising Flood': 'Sustained queue pressure builds; adaptive lowers δ to respond promptly.',
      'Sustained Flood':
        'Static low sensitivity lags while adaptive ramps difficulty smoothly to protect service capacity.',
      'Cool-down': 'Load recedes; adaptive raises δ again and lets difficulty relax gradually.',
    },
  },
  maintenance: {
    key: 'maintenance',
    label: 'Maintenance Drip',
    bands: [
      { start: 6, end: 12, label: 'Initial Spike', tone: 'rose' },
      { start: 13, end: 40, label: 'Maintenance Drip', tone: 'nebula' },
    ],
    stageOf: stageMaintenance,
    build: buildMaintenance,
    summaries: {
      Baseline: 'Quiet baseline before an initial crafted spike.',
      'Initial Spike':
        'A brief spike lifts suggested difficulty; adaptive notes transient volatility without sustained congestion.',
      Relaxation: 'Low actual pressure lets adaptive raise δ and ease difficulty back toward baseline.',
      'Maintenance Drip':
        'Low-cost probes try to pin difficulty high; adaptive keeps δ damped and relaxes instead.',
    },
  },
};

const SCENARIO_ORDER: ScenarioKey[] = ['mixed', 'burst', 'flood', 'maintenance'];
const sampleCache = new Map<ScenarioKey, Sample[]>();

function getSamples(key: ScenarioKey): Sample[] {
  const cached = sampleCache.get(key);
  if (cached) return cached;
  const built = SCENARIOS[key].build();
  sampleCache.set(key, built);
  return built;
}

function normalizeScenario(value: string | undefined): ScenarioKey {
  return value === 'burst' || value === 'flood' || value === 'maintenance' || value === 'mixed'
    ? value
    : 'mixed';
}

/* ---------- SVG geometry (qualitative scales only) ---------- */

const X0 = 54;
const X1 = 660;
const PANEL1_TOP = 26;
const PANEL1_BOTTOM = 176;
const PANEL2_TOP = 12;
const PANEL2_BOTTOM = 124;

const xOf = (round: number) => X0 + (round / MAX_ROUND) * (X1 - X0);
const yDifficulty = (value: number) => PANEL1_BOTTOM - clamp01(value) * (PANEL1_BOTTOM - PANEL1_TOP);
const yTelemetry = (value: number) => PANEL2_BOTTOM - clamp01(value) * (PANEL2_BOTTOM - PANEL2_TOP);

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

/* ---------- Markup ---------- */

function buildMarkup(): string {
  return `
  <div class="duadapt-sim-head">
    <div class="duadapt-sim-title-row">
      <span class="duadapt-sim-kicker" data-sim-disclaimer>${DISCLAIMER}</span>
      <p class="duadapt-sim-heading">Static Sensitivity vs. Adaptive RL/PPO Control Loop</p>
    </div>
  </div>
  <div class="duadapt-sim-controls-wrap">
    <div class="duadapt-sim-pills" role="group" aria-label="Illustrative traffic scenario">
      ${SCENARIO_ORDER.map(
        (key) =>
          `<button type="button" class="duadapt-sim-pill" data-scenario="${key}" aria-pressed="${
            key === 'mixed' ? 'true' : 'false'
          }">${SCENARIOS[key].label}</button>`,
      ).join('')}
    </div>
    <div class="duadapt-sim-actions" role="group" aria-label="Playback controls">
      <button type="button" class="duadapt-sim-btn duadapt-sim-btn--primary" data-action="play">Replay</button>
      <button type="button" class="duadapt-sim-btn" data-action="step">Step</button>
      <button type="button" class="duadapt-sim-btn" data-action="reset">Reset</button>
      <span class="duadapt-sim-round" data-round-readout aria-live="off">Round 40 / 40</span>
    </div>
  </div>
  <div class="duadapt-sim-panels">
    <div class="duadapt-sim-chart">
      <div class="duadapt-sim-chart-title">Panel 1 — Illustrative Suggested Difficulty Response</div>
      <svg class="duadapt-sim-svg" data-chart="difficulty" viewBox="0 0 680 215" role="img" aria-label="">
        <rect class="duadapt-sim-plot-bg" x="54" y="26" width="606" height="150" rx="8"></rect>
        <g aria-hidden="true">
          <line class="duadapt-sim-grid-line" x1="54" y1="26" x2="660" y2="26"></line>
          <line class="duadapt-sim-grid-line" x1="54" y1="101" x2="660" y2="101"></line>
          <line class="duadapt-sim-grid-line" x1="54" y1="176" x2="660" y2="176"></line>
          <line class="duadapt-sim-grid-line" x1="205.5" y1="26" x2="205.5" y2="176"></line>
          <line class="duadapt-sim-grid-line" x1="357" y1="26" x2="357" y2="176"></line>
          <line class="duadapt-sim-grid-line" x1="508.5" y1="26" x2="508.5" y2="176"></line>
        </g>
        <g data-bands="difficulty"></g>
        <g aria-hidden="true">
          <text x="46" y="31" text-anchor="end">High</text>
          <text x="46" y="106" text-anchor="end">Mod</text>
          <text x="46" y="181" text-anchor="end">Low</text>
          <text x="54" y="200">Round 0</text>
          <text x="660" y="200" text-anchor="end">Round 40</text>
        </g>
        <line class="duadapt-sim-guide" data-guide="difficulty" x1="660" y1="26" x2="660" y2="176"></line>
        <path class="duadapt-curve duadapt-curve--low" data-curve="low" d=""></path>
        <path class="duadapt-curve duadapt-curve--high" data-curve="high" d=""></path>
        <path class="duadapt-curve duadapt-curve--adaptive" data-curve="adaptive" d=""></path>
        <circle class="duadapt-dot--adaptive" data-dot="adaptive" cx="660" cy="0" r="4.5"></circle>
      </svg>
      <div class="duadapt-sim-legend" aria-label="Legend for suggested difficulty chart">
        <span class="duadapt-sim-legend-item">
          <svg class="duadapt-sim-legend-swatch" viewBox="0 0 26 10" aria-hidden="true"><line class="duadapt-swatch--high" x1="1" y1="5" x2="25" y2="5"></line></svg>
          Static High Sensitivity (low δ)
        </span>
        <span class="duadapt-sim-legend-item">
          <svg class="duadapt-sim-legend-swatch" viewBox="0 0 26 10" aria-hidden="true"><line class="duadapt-swatch--low" x1="1" y1="5" x2="25" y2="5"></line></svg>
          Static Low Sensitivity (high δ)
        </span>
        <span class="duadapt-sim-legend-item">
          <svg class="duadapt-sim-legend-swatch" viewBox="0 0 26 10" aria-hidden="true"><line class="duadapt-swatch--adaptive" x1="1" y1="5" x2="25" y2="5"></line></svg>
          Adaptive RL/PPO Loop (dynamic δ)
        </span>
      </div>
    </div>
    <div class="duadapt-sim-chart">
      <div class="duadapt-sim-chart-title">Panel 2 — Service Telemetry Pressure &amp; Adaptive Sensitivity δ</div>
      <svg class="duadapt-sim-svg" data-chart="telemetry" viewBox="0 0 680 155" role="img" aria-label="">
        <defs>
          <linearGradient id="duadapt-pressure-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffd093" stop-opacity="0.34"></stop>
            <stop offset="100%" stop-color="#ffd093" stop-opacity="0.03"></stop>
          </linearGradient>
        </defs>
        <rect class="duadapt-sim-plot-bg" x="54" y="12" width="606" height="112" rx="8"></rect>
        <g aria-hidden="true">
          <line class="duadapt-sim-grid-line" x1="54" y1="12" x2="660" y2="12"></line>
          <line class="duadapt-sim-grid-line" x1="54" y1="68" x2="660" y2="68"></line>
          <line class="duadapt-sim-grid-line" x1="54" y1="124" x2="660" y2="124"></line>
          <line class="duadapt-sim-grid-line" x1="205.5" y1="12" x2="205.5" y2="124"></line>
          <line class="duadapt-sim-grid-line" x1="357" y1="12" x2="357" y2="124"></line>
          <line class="duadapt-sim-grid-line" x1="508.5" y1="12" x2="508.5" y2="124"></line>
        </g>
        <g aria-hidden="true">
          <text x="46" y="17" text-anchor="end">High</text>
          <text x="46" y="73" text-anchor="end">Mod</text>
          <text x="46" y="129" text-anchor="end">Low</text>
          <text x="54" y="144">Round 0</text>
          <text x="660" y="144" text-anchor="end">Round 40</text>
        </g>
        <line class="duadapt-sim-guide" data-guide="telemetry" x1="660" y1="12" x2="660" y2="124"></line>
        <path class="duadapt-area--pressure" data-curve="pressure" d=""></path>
        <path class="duadapt-curve duadapt-curve--delta" data-curve="delta" d=""></path>
        <circle class="duadapt-dot--delta" data-dot="delta" cx="660" cy="0" r="4.5"></circle>
      </svg>
      <div class="duadapt-sim-legend" aria-label="Legend for telemetry pressure and sensitivity chart">
        <span class="duadapt-sim-legend-item">
          <svg class="duadapt-sim-legend-swatch" viewBox="0 0 26 10" aria-hidden="true"><rect class="duadapt-swatch--area" x="1" y="1" width="24" height="8" rx="2"></rect></svg>
          Service Telemetry Pressure (Low → High)
        </span>
        <span class="duadapt-sim-legend-item">
          <svg class="duadapt-sim-legend-swatch" viewBox="0 0 26 10" aria-hidden="true"><line class="duadapt-swatch--delta" x1="1" y1="5" x2="25" y2="5"></line></svg>
          Adaptive Sensitivity δ (↑ Damped, ↓ Responsive)
        </span>
      </div>
    </div>
  </div>
  <dl class="duadapt-sim-readout" aria-label="Qualitative simulation readout">
    <div class="duadapt-sim-cell">
      <dt>Regime</dt>
      <dd data-readout="regime">Cool-down</dd>
    </div>
    <div class="duadapt-sim-cell">
      <dt>Telemetry Pressure</dt>
      <dd data-readout="pressure">Low</dd>
    </div>
    <div class="duadapt-sim-cell">
      <dt>Sensitivity <span class="duadapt-sym">δ</span> Posture</dt>
      <dd data-readout="posture">Damped (↑δ)</dd>
    </div>
    <div class="duadapt-sim-cell duadapt-sim-cell--summary">
      <dt>Behavior Summary</dt>
      <dd data-readout="summary"></dd>
    </div>
  </dl>`;
}

/* ---------- Path builders ---------- */

function buildLine(
  samples: Sample[],
  upto: number,
  pick: (sample: Sample) => number,
  yOf: (value: number) => number,
): string {
  const parts: string[] = [];
  const last = Math.min(upto, samples.length - 1);
  for (let i = 0; i <= last; i += 1) {
    const px = xOf(i).toFixed(1);
    const py = yOf(pick(samples[i])).toFixed(1);
    parts.push(`${i === 0 ? 'M' : 'L'}${px} ${py}`);
  }
  return parts.join(' ');
}

function buildArea(
  samples: Sample[],
  upto: number,
  pick: (sample: Sample) => number,
  yOf: (value: number) => number,
  baseline: number,
): string {
  const last = Math.min(upto, samples.length - 1);
  const parts: string[] = [`M${xOf(0).toFixed(1)} ${baseline.toFixed(1)}`];
  for (let i = 0; i <= last; i += 1) {
    parts.push(`L${xOf(i).toFixed(1)} ${yOf(pick(samples[i])).toFixed(1)}`);
  }
  parts.push(`L${xOf(last).toFixed(1)} ${baseline.toFixed(1)} Z`);
  return parts.join(' ');
}

/* ---------- Mount ---------- */

function mount(host: HTMLElement): void {
  host.dataset.duadaptReady = 'true';
  const state = {
    scenario: normalizeScenario(host.dataset.defaultScenario),
    round: MAX_ROUND,
    progress: MAX_ROUND,
    playing: false,
    raf: 0,
    lastTs: 0,
  };

  host.innerHTML = buildMarkup();

  const pills = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-scenario]'));
  const playBtn = host.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  const stepBtn = host.querySelector<HTMLButtonElement>('[data-action="step"]')!;
  const resetBtn = host.querySelector<HTMLButtonElement>('[data-action="reset"]')!;
  const roundReadout = host.querySelector<HTMLElement>('[data-round-readout]')!;
  const difficultySvg = host.querySelector<SVGSVGElement>('[data-chart="difficulty"]')!;
  const telemetrySvg = host.querySelector<SVGSVGElement>('[data-chart="telemetry"]')!;
  const bandsGroup = host.querySelector<SVGGElement>('[data-bands="difficulty"]')!;
  const curveLow = host.querySelector<SVGPathElement>('[data-curve="low"]')!;
  const curveHigh = host.querySelector<SVGPathElement>('[data-curve="high"]')!;
  const curveAdaptive = host.querySelector<SVGPathElement>('[data-curve="adaptive"]')!;
  const areaPressure = host.querySelector<SVGPathElement>('[data-curve="pressure"]')!;
  const curveDelta = host.querySelector<SVGPathElement>('[data-curve="delta"]')!;
  const dotAdaptive = host.querySelector<SVGCircleElement>('[data-dot="adaptive"]')!;
  const dotDelta = host.querySelector<SVGCircleElement>('[data-dot="delta"]')!;
  const guideDifficulty = host.querySelector<SVGLineElement>('[data-guide="difficulty"]')!;
  const guideTelemetry = host.querySelector<SVGLineElement>('[data-guide="telemetry"]')!;
  const readoutRegime = host.querySelector<HTMLElement>('[data-readout="regime"]')!;
  const readoutPressure = host.querySelector<HTMLElement>('[data-readout="pressure"]')!;
  const readoutPosture = host.querySelector<HTMLElement>('[data-readout="posture"]')!;
  const readoutSummary = host.querySelector<HTMLElement>('[data-readout="summary"]')!;

  const reduceQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  const prefersReduced = () => Boolean(reduceQuery?.matches);

  function renderBands(): void {
    const scenario = SCENARIOS[state.scenario];
    bandsGroup.replaceChildren();
    for (const band of scenario.bands) {
      const startX = xOf(band.start);
      const endX = xOf(band.end);
      const rect = svgEl('rect', {
        x: startX.toFixed(1),
        y: String(PANEL1_TOP),
        width: Math.max(1, endX - startX).toFixed(1),
        height: String(PANEL1_BOTTOM - PANEL1_TOP),
        rx: '6',
        class: `duadapt-sim-band--${band.tone}`,
      });
      const label = svgEl('text', {
        x: ((startX + endX) / 2).toFixed(1),
        y: String(PANEL1_TOP - 8),
        'text-anchor': 'middle',
        class: 'duadapt-sim-band-label',
      });
      label.textContent = band.label;
      bandsGroup.append(rect, label);
    }
    difficultySvg.setAttribute(
      'aria-label',
      `${scenario.label}: conceptual suggested difficulty trajectories comparing static high sensitivity, static low sensitivity, and the adaptive RL/PPO loop on a qualitative Low to High scale across rounds 0 to 40. Illustrative only, not experimental paper data.`,
    );
    telemetrySvg.setAttribute(
      'aria-label',
      `${scenario.label}: conceptual service telemetry pressure and adaptive sensitivity delta modulation on a qualitative Low to High scale across rounds 0 to 40. Illustrative only, not experimental paper data.`,
    );
  }

  function updatePills(): void {
    for (const pill of pills) {
      const active = pill.dataset.scenario === state.scenario;
      pill.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function render(): void {
    const scenario = SCENARIOS[state.scenario];
    const samples = getSamples(state.scenario);
    const upto = Math.min(Math.max(state.round, 0), MAX_ROUND);
    const sample = samples[upto]!;

    curveLow.setAttribute('d', buildLine(samples, upto, (s) => s.low, yDifficulty));
    curveHigh.setAttribute('d', buildLine(samples, upto, (s) => s.high, yDifficulty));
    curveAdaptive.setAttribute('d', buildLine(samples, upto, (s) => s.adaptive, yDifficulty));
    areaPressure.setAttribute('d', buildArea(samples, upto, (s) => s.pressure, yTelemetry, PANEL2_BOTTOM));
    curveDelta.setAttribute('d', buildLine(samples, upto, (s) => s.delta, yTelemetry));

    const cursorX = xOf(upto).toFixed(1);
    for (const guide of [guideDifficulty, guideTelemetry]) {
      guide.setAttribute('x1', cursorX);
      guide.setAttribute('x2', cursorX);
    }
    dotAdaptive.setAttribute('cx', cursorX);
    dotAdaptive.setAttribute('cy', yDifficulty(sample.adaptive).toFixed(1));
    dotDelta.setAttribute('cx', cursorX);
    dotDelta.setAttribute('cy', yTelemetry(sample.delta).toFixed(1));

    const pressureLabel =
      sample.pressure < 0.3 ? 'Low' : sample.pressure < 0.62 ? 'Elevated' : 'High';
    const postureLabel =
      sample.delta < 0.4
        ? 'Responsive (↓δ)'
        : sample.delta > 0.6
          ? 'Damped (↑δ)'
          : 'Balanced';

    readoutRegime.textContent = sample.stage;
    readoutPressure.textContent = pressureLabel;
    readoutPosture.textContent = postureLabel;
    readoutSummary.textContent = scenario.summaries[sample.stage] ?? '';
    roundReadout.textContent = `Round ${upto} / ${MAX_ROUND}`;

    const playLabel = state.playing ? 'Pause' : state.round >= MAX_ROUND ? 'Replay' : 'Play';
    playBtn.textContent = playLabel;
    playBtn.setAttribute(
      'aria-label',
      state.playing
        ? 'Pause simulation'
        : state.round >= MAX_ROUND
          ? 'Replay simulation from round 0'
          : 'Play simulation',
    );

    const simDetail = { posture: postureLabel, scenario: state.scenario, round: upto };
    (window as unknown as { __duadaptSimState?: typeof simDetail }).__duadaptSimState = simDetail;
    window.dispatchEvent(new CustomEvent('duadapt:sim-state', { detail: simDetail }));
  }

  function stopLoop(): void {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.playing = false;
    state.lastTs = 0;
  }

  function tick(timestamp: number): void {
    if (!state.playing) return;
    if (state.lastTs === 0) state.lastTs = timestamp;
    const deltaSeconds = Math.min(0.12, Math.max(0, (timestamp - state.lastTs) / 1000));
    state.lastTs = timestamp;
    state.progress = Math.min(MAX_ROUND, state.progress + deltaSeconds * ROUNDS_PER_SECOND);
    const nextRound = Math.floor(state.progress);
    if (nextRound !== state.round) {
      state.round = nextRound;
      render();
    }
    if (state.round >= MAX_ROUND) {
      state.playing = false;
      state.raf = 0;
      state.lastTs = 0;
      render();
      return;
    }
    state.raf = requestAnimationFrame(tick);
  }

  function playPause(): void {
    if (state.playing) {
      stopLoop();
      render();
      return;
    }
    if (prefersReduced()) {
      stopLoop();
      state.round = MAX_ROUND;
      state.progress = MAX_ROUND;
      render();
      return;
    }
    if (state.round >= MAX_ROUND) {
      state.round = 0;
      state.progress = 0;
      render();
    }
    state.playing = true;
    state.lastTs = 0;
    state.raf = requestAnimationFrame(tick);
    render();
  }

  function stepForward(): void {
    stopLoop();
    state.round = state.round >= MAX_ROUND ? Math.min(2, MAX_ROUND) : Math.min(MAX_ROUND, state.round + 2);
    state.progress = state.round;
    render();
  }

  function reset(): void {
    stopLoop();
    state.round = MAX_ROUND;
    state.progress = MAX_ROUND;
    render();
  }

  function selectScenario(key: ScenarioKey): void {
    stopLoop();
    state.scenario = key;
    state.round = MAX_ROUND;
    state.progress = MAX_ROUND;
    updatePills();
    renderBands();
    render();
  }

  for (const pill of pills) {
    pill.addEventListener('click', () => {
      selectScenario(normalizeScenario(pill.dataset.scenario));
    });
  }
  playBtn.addEventListener('click', playPause);
  stepBtn.addEventListener('click', stepForward);
  resetBtn.addEventListener('click', reset);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.playing) {
      stopLoop();
      render();
    }
  });

  reduceQuery?.addEventListener('change', (event) => {
    if (event.matches && state.playing) {
      stopLoop();
      render();
    }
  });

  updatePills();
  renderBands();
  render();
}

export function initDuadaptSim(root: ParentNode = document): void {
  const matchesSelf = root instanceof Element && root.matches('[data-duadapt-sim]');
  const nodes: HTMLElement[] = [];
  if (matchesSelf) nodes.push(root as HTMLElement);
  root.querySelectorAll<HTMLElement>('[data-duadapt-sim]').forEach((node) => nodes.push(node));
  for (const node of nodes) {
    if (node.dataset.duadaptReady === 'true') continue;
    mount(node);
  }
}
