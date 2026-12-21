---
date: 2026-12-14
status: "Accepted · ACM AsiaCCS '27 (Cycle 1 · Revised Version)"
summary: "Adapting Tor Onion Service client-puzzle sensitivity from service telemetry using Reinforcement Learning (PPO) to resist difficulty inflation — theoretical background and conceptual overview."
tags:
  - tor
  - onion-services
  - dos
  - client-puzzles
  - reinforcement-learning
  - ppo
  - research
---

# DUAdapt: Adapting Puzzle Sensitivity from Service Telemetry to Resist Difficulty Inflation in Tor Onion Services

:::info
**Pre-publication notice.** The revised version of this work was accepted at **ACM AsiaCCS '27 (Cycle 1)** on December 14, 2026. This page currently presents only the theoretical background and a conceptual/illustrative overview of the approach. The full paper, exact algorithm, and artifacts will be released upon official publication.
:::

## Part 1 — Problem Context & Sensitivity Dilemma

### Problem Context

A denial-of-service (DoS) attack attempts to make a system unavailable to its intended users by exhausting its bandwidth, memory, or processing capacity; a distributed variant (DDoS) originates from many coordinated sources, often a botnet. In the Tor network, packets are relayed anonymously and source IP addresses cannot be attributed: source-based filtering is ineffective, per-client rate limiting is limited, CAPTCHA arrives only after a rendezvous circuit exists, and WAF or bot-detection signals are unavailable or privacy-sensitive. Introduction-flooding attacks abuse the rendezvous protocol by forcing an onion service to process a flood of introduction requests and establish excessive rendezvous circuits, exhausting service resources.

Tor mitigates this with **Proof-of-Work (PoW) client puzzles**. The service publishes puzzle parameters in its descriptor, clients solve a computational puzzle before sending an introduction, and the service verifies the solution cheaply before placing valid requests in a priority queue ordered by puzzle difficulty. The mechanism preserves anonymity because the service never learns client identities, locations, or reputation—only evidence of computational work. A **Difficulty Update Algorithm (DUA)** then adjusts the suggested difficulty dynamically. Because difficulty updates are global for all clients, the update mechanism itself becomes an attack surface: the **ONIONFLATION** attack manipulates the legacy symptom-based DUA into inflating suggested difficulty for every client through four strategies — **End-rush**, **Temporary-turmoil**, **Choking**, and **Maintenance** — even when there is no genuine sustained congestion. The real design question is therefore not "PoW or no PoW", but how to update difficulty so it resists real congestion without allowing artificial inflation.

The **rate-based DUA** replaces queue-symptom checks with the service's actual handled dequeue rate, governed by a single sensitivity parameter δ:

$$\mu_{\text{adjust}}[n] = \frac{\text{rend}_{\text{handled}}[n]}{T_{\text{round}} \cdot \delta}, \qquad D_{\text{sug}}[n+1] = \frac{\mu_{\text{adjust}}[n]}{\mu_{\text{target}}} \cdot \bar{D}_{\text{handled}}[n]$$

Here $\text{rend}_{\text{handled}}[n]$ is the number of requests handled during round $n$, $T_{\text{round}}$ is the round duration, $\mu_{\text{target}}$ is the target dequeue rate, and $\bar{D}_{\text{handled}}[n]$ is the average difficulty of handled requests.

:::info
**Full theoretical background & interactive walkthrough.** Step-by-step Tor Rendezvous, PoW Priority Queue, and the 4-attack ONIONFLATION interactive diagrams are covered in [Onions Got Puzzled — Full Theoretical Background & Interactive Walkthrough](../security-protocols/learning-onion.html).
:::

### The Fixed Sensitivity (δ) Trade-Off

Rate-based DUA removes many symptom-triggered manipulations, but it still depends on one fixed sensitivity parameter $\delta$. That creates an unavoidable trade-off:

- A **high $\delta$** (damped sensitivity) resists fake inflation bursts and keeps difficulty stable, but it also slows the response to genuine sustained congestion, leaving service pressure elevated longer.
- A **low $\delta$** (responsive sensitivity) reacts promptly to real flooding, but it also amplifies transient volatility and makes artificial difficulty inflation easier during brief crafted bursts.

Because traffic conditions change over time, no single static $\delta$ simultaneously suppresses inflation bursts and responds promptly to genuine sustained congestion. This motivates adapting $\delta$ dynamically from the service's own telemetry.

<figure class="duadapt-viz duadapt-viz--bench" data-duadapt-viz="delta-tradeoff" role="region" aria-label="Interactive bench diagram: fixed sensitivity delta trade-off shown on simultaneous Crafted Burst and Genuine Flood response strips">
  <div class="duadapt-viz-head">
    <div class="duadapt-viz-meta">
      <span class="duadapt-viz-fig">Fig. 1</span>
      <span class="duadapt-viz-disclaimer">Conceptual / Illustrative Simulation (not experimental paper data)</span>
    </div>
    <p class="duadapt-viz-title">Rate-Based DUA — Fixed Sensitivity (δ) Trade-Off</p>
    <p class="duadapt-viz-bridge">Drag a single fixed δ and watch the seesaw: damping crafted bursts slows the response to genuine floods.</p>
  </div>
  <div class="duadapt-viz-mount" data-viz-mount>
    <div class="duadapt-viz-stage duadapt-viz-fallback">
      <svg class="duadapt-viz-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 258" role="img" aria-label="Bench sketch of the fixed sensitivity delta trade-off with two side-by-side panels: Crafted Burst, where low delta amplifies inflation and high delta damps the burst, and Genuine Flood, where low delta responds promptly and high delta responds sluggishly.">
        <rect x="0.5" y="0.5" width="419" height="257" rx="16" fill="#060913" stroke="rgb(224 232 255 / 0.24)" stroke-width="1"></rect>
        <rect x="10" y="14" width="196" height="184" rx="14" fill="#0c1020" stroke="rgb(224 232 255 / 0.24)"></rect>
        <text x="20" y="37" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffa6c0">Crafted Burst</text>
        <rect x="48" y="50" width="146" height="72" rx="8" fill="#060913" stroke="rgb(224 232 255 / 0.16)"></rect>
        <g font-family="'JetBrains Mono Variable', ui-monospace, monospace" font-size="16" fill="#959eb8" text-anchor="end">
          <text x="44" y="63">High</text>
          <text x="44" y="115">Low</text>
        </g>
        <rect x="104" y="56" width="44" height="60" rx="4" fill="#ffa6c0" fill-opacity="0.1"></rect>
        <path d="M 54 112 C 76 112 88 111 98 108 C 108 104 112 62 124 60 C 136 62 140 104 150 108 C 162 112 176 112 188 112" fill="none" stroke="#ffa6c0" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"></path>
        <path d="M 54 114 C 76 114 90 112 102 105 C 112 98 118 92 126 92 C 134 92 142 104 152 110 C 164 114 176 114 188 114" fill="none" stroke="#88f2c8" stroke-width="2.2" stroke-linecap="round"></path>
        <rect x="20" y="130" width="176" height="26" rx="13" fill="#ffa6c0" fill-opacity="0.1" stroke="#ffa6c0" stroke-opacity="0.45"></rect>
        <text x="108" y="148" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#ffa6c0">low δ: amplified</text>
        <rect x="20" y="162" width="176" height="26" rx="13" fill="#88f2c8" fill-opacity="0.1" stroke="#88f2c8" stroke-opacity="0.45"></rect>
        <text x="108" y="180" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#88f2c8">high δ: damped</text>
        <rect x="214" y="14" width="196" height="184" rx="14" fill="#0c1020" stroke="rgb(224 232 255 / 0.24)"></rect>
        <text x="224" y="37" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#88f2c8">Genuine Flood</text>
        <rect x="252" y="50" width="146" height="72" rx="8" fill="#060913" stroke="rgb(224 232 255 / 0.16)"></rect>
        <g font-family="'JetBrains Mono Variable', ui-monospace, monospace" font-size="16" fill="#959eb8" text-anchor="end">
          <text x="248" y="63">High</text>
          <text x="248" y="115">Low</text>
        </g>
        <rect x="274" y="58" width="116" height="52" rx="6" fill="#ffd093" fill-opacity="0.12" stroke="#ffd093" stroke-opacity="0.35"></rect>
        <path d="M 258 114 C 272 114 280 110 286 82 C 290 66 300 60 318 60 C 342 60 370 62 390 62" fill="none" stroke="#88f2c8" stroke-width="2.2" stroke-linecap="round"></path>
        <path d="M 258 116 C 280 116 300 115 316 111 C 332 107 338 92 352 84 C 364 78 378 78 390 78" fill="none" stroke="#ffa6c0" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"></path>
        <rect x="224" y="130" width="176" height="26" rx="13" fill="#88f2c8" fill-opacity="0.1" stroke="#88f2c8" stroke-opacity="0.45"></rect>
        <text x="312" y="148" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#88f2c8">low δ: prompt</text>
        <rect x="224" y="162" width="176" height="26" rx="13" fill="#ffa6c0" fill-opacity="0.1" stroke="#ffa6c0" stroke-opacity="0.45"></rect>
        <text x="312" y="180" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#ffa6c0">high δ: sluggish</text>
        <text x="210" y="222" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffd093">Low δ ↔ Default δ = 1 ↔ High δ</text>
        <text x="210" y="246" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">One fixed δ: damp bursts or answer floods</text>
      </svg>
    </div>
  </div>
</figure>

## Part 2 — Conceptual Approach: Telemetry-Driven Adaptation with RL (PPO)

DUAdapt keeps the rate-based DUA as the underlying actuator and asks a sequential decision-making question: **can the sensitivity parameter $\delta$ be adapted round by round from internal service telemetry instead of being fixed in advance?** This section describes the idea at a conceptual level only. Implementation specifics, reward formulation, and evaluation are intentionally omitted until publication.

### Observation / State (Service Telemetry)

The policy operates on anonymity-preserving, aggregate service telemetry already internal to the onion service. It never requires client identities, IP addresses, or network-layer attribution. Conceptually, the observation covers three kinds of signals:

- **Queue pressure and processing utilization:** aggregate indicators of how hard the service is working, such as queue occupancy and processing load relative to sustainable capacity.
- **Difficulty dynamics and volatility:** how the suggested difficulty and handled-request difficulty have been moving, including short-lived spikes versus sustained trends.
- **Service-health and accessibility degradation indicators:** signs that legitimate clients are waiting longer or failing to complete introductions, capturing the user-facing cost of over-aggressive difficulty.

Together these signals describe the consequences of recent difficulty choices without revealing who sent any request.

### The Policy Agent (Proximal Policy Optimization — PPO)

DUAdapt models sensitivity adaptation as a sequential control problem and uses a learned policy trained with **Proximal Policy Optimization (PPO)**. PPO fits this setting because its clipped, trust-region-style objective limits how far each policy update can move, encouraging bounded, smooth changes rather than abrupt jumps.

In practice, this means the agent can steer $\delta$ gradually between two conceptual postures:

- a **responsive** posture (smaller $\delta$) when telemetry indicates genuine sustained congestion, and
- a **damped** posture (larger $\delta$) when short-lived volatility looks like crafted inflation rather than real load.

Smooth, conservative policy updates help avoid destabilizing the suggested puzzle difficulty that legitimate clients must solve. The exact policy representation, state encoding, reward terms, and training hyperparameters remain part of the unpublished implementation.

### Action and Feedback Loop

Each round, the policy selects an adjustment to the sensitivity parameter $\delta$ and passes it into the rate-based DUA, which computes the next suggested difficulty from the handled-request statistics. The new difficulty is published through the service descriptor and changes how clients solve puzzles. In the following round, the service observes the resulting telemetry (queue pressure, difficulty dynamics, and accessibility degradation) and feeds it back to the policy. Over repeated rounds, the loop aims to balance two goals: protecting service capacity under genuine flooding while avoiding artificial difficulty inflation during bursts. The exact reward design is not disclosed here.

### Conceptual Control Loop

The diagram below summarizes the closed loop at a conceptual level: telemetry drives a PPO policy, the policy modulates $\delta$, the rate-based DUA translates $\delta$ and handled-request statistics into a new suggested difficulty, and the onion service's next-round behavior produces fresh telemetry.

<figure class="duadapt-viz duadapt-viz--minimal" data-duadapt-viz="ppo-loop" role="region" aria-label="Interactive star-chart diagram: conceptual service telemetry and PPO feedback loop cycling through Service Telemetry, PPO Policy, Sensitivity delta, Rate-Based DUA, and Onion Service">
  <div class="duadapt-viz-head">
    <div class="duadapt-viz-meta">
      <span class="duadapt-viz-fig">Fig. 2</span>
      <span class="duadapt-viz-disclaimer">Conceptual / Illustrative Simulation (not experimental paper data)</span>
    </div>
    <p class="duadapt-viz-title">Conceptual Service-Telemetry &amp; PPO Feedback Loop</p>
    <p class="duadapt-viz-bridge">Aggregate, anonymity-preserving telemetry continuously guides PPO sensitivity adjustments without exposing client identities.</p>
  </div>
  <div class="duadapt-viz-mount" data-viz-mount>
    <div class="duadapt-viz-stage duadapt-viz-fallback">
      <svg class="duadapt-viz-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 256" role="img" aria-label="Star-chart sketch of a five-node feedback cycle: Service Telemetry feeds PPO Policy, which sets Sensitivity delta, which drives Rate-Based DUA, which updates Onion Service, which produces the next round of Service Telemetry.">
        <defs>
          <marker id="duadapt-v5-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#bcc4d8"></path>
          </marker>
        </defs>
        <rect x="0.5" y="0.5" width="419" height="255" rx="16" fill="#060913" stroke="rgb(224 232 255 / 0.24)" stroke-width="1"></rect>
        <g fill="none" stroke="#bcc4d8" stroke-width="1.6" stroke-linecap="round" marker-end="url(#duadapt-v5-arrow)">
          <path d="M 106 66 C 152 42 228 42 270 64"></path>
          <path d="M 306 84 C 332 96 348 112 358 126"></path>
          <path d="M 358 156 C 344 172 322 184 304 189"></path>
          <path d="M 268 190 C 220 166 142 166 104 178"></path>
          <path d="M 70 176 C 42 150 44 106 74 86"></path>
        </g>
        <g>
          <circle cx="188" cy="46" r="4" fill="#ffd093"></circle>
          <circle cx="200" cy="49" r="2.5" fill="#ffd093" opacity="0.55"></circle>
          <circle cx="334" cy="96" r="4" fill="#88f2c8"></circle>
          <circle cx="338" cy="108" r="2.5" fill="#88f2c8" opacity="0.55"></circle>
          <circle cx="336" cy="170" r="4" fill="#88f2c8"></circle>
          <circle cx="326" cy="180" r="2.5" fill="#88f2c8" opacity="0.55"></circle>
          <circle cx="190" cy="169" r="4" fill="#ffa6c0"></circle>
          <circle cx="178" cy="165" r="2.5" fill="#ffa6c0" opacity="0.55"></circle>
          <circle cx="52" cy="128" r="4" fill="#ffd093"></circle>
          <circle cx="49" cy="140" r="2.5" fill="#ffd093" opacity="0.55"></circle>
        </g>
        <g>
          <circle cx="88" cy="76" r="21" fill="none" stroke="#b0c0ff" stroke-opacity="0.34" stroke-width="1.5"></circle>
          <circle cx="88" cy="76" r="14" fill="#0c1020" stroke="#b0c0ff" stroke-width="1.6"></circle>
          <circle cx="88" cy="76" r="4.5" fill="#b0c0ff"></circle>
        </g>
        <g>
          <circle cx="288" cy="76" r="21" fill="none" stroke="#88f2c8" stroke-opacity="0.34" stroke-width="1.5"></circle>
          <circle cx="288" cy="76" r="14" fill="#0c1020" stroke="#88f2c8" stroke-width="1.6"></circle>
          <circle cx="288" cy="76" r="4.5" fill="#88f2c8"></circle>
        </g>
        <g>
          <circle cx="368" cy="142" r="21" fill="none" stroke="#ffd093" stroke-opacity="0.34" stroke-width="1.5"></circle>
          <circle cx="368" cy="142" r="14" fill="#0c1020" stroke="#ffd093" stroke-width="1.6"></circle>
          <circle cx="368" cy="142" r="4.5" fill="#ffd093"></circle>
        </g>
        <g>
          <circle cx="288" cy="194" r="21" fill="none" stroke="#88f2c8" stroke-opacity="0.34" stroke-width="1.5"></circle>
          <circle cx="288" cy="194" r="14" fill="#0c1020" stroke="#88f2c8" stroke-width="1.6"></circle>
          <circle cx="288" cy="194" r="4.5" fill="#88f2c8"></circle>
        </g>
        <g>
          <circle cx="86" cy="184" r="21" fill="none" stroke="#b0c0ff" stroke-opacity="0.34" stroke-width="1.5"></circle>
          <circle cx="86" cy="184" r="14" fill="#0c1020" stroke="#b0c0ff" stroke-width="1.6"></circle>
          <circle cx="86" cy="184" r="4.5" fill="#b0c0ff"></circle>
        </g>
        <g font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="500" fill="#f4f6fc" text-anchor="middle">
          <text x="88" y="26">Service Telemetry</text>
          <text x="288" y="26">PPO Policy</text>
          <text x="362" y="178">Sensitivity δ</text>
          <text x="288" y="234">Rate-Based DUA</text>
          <text x="86" y="224">Onion Service</text>
        </g>
        <text x="215" y="128" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#959eb8">per-round feedback</text>
      </svg>
    </div>
  </div>
</figure>

### Interactive Conceptual Simulation

The widget below is a **conceptual, illustrative simulation** built to build intuition about the static-$\delta$ trade-off and adaptive sensitivity modulation. It uses qualitative scales (Low / Moderate / High) and illustrative rounds 0 → 40; it does **not** represent experimental results, measurements, or benchmark numbers from the paper.

<div class="duadapt-sim" data-duadapt-sim data-default-scenario="mixed" role="region" aria-label="Conceptual simulation comparing static puzzle sensitivity and adaptive RL/PPO control">
  <div class="duadapt-sim-head">
    <div class="duadapt-sim-title-row">
      <span class="duadapt-sim-kicker">Conceptual / Illustrative Simulation (not experimental paper data)</span>
      <p class="duadapt-sim-heading">Static Sensitivity vs. Adaptive RL/PPO Control Loop</p>
    </div>
  </div>
  <div class="duadapt-sim-fallback">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280" role="img" aria-label="Static illustrative sketch of the Mixed Regime: conceptual suggested-difficulty trajectories for static high sensitivity, static low sensitivity, and an adaptive RL/PPO loop across illustrative rounds 0 to 40. Not experimental paper data." style="display:block;width:100%;height:auto;max-width:100%">
      <rect x="0.5" y="0.5" width="399" height="279" rx="14" fill="#0c1020" stroke="rgb(224 232 255 / 0.24)" stroke-width="1"></rect>
      <text x="16" y="21" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="13.5" font-weight="600" fill="#f4f6fc">Mixed Regime — Illustrative Sketch</text>
      <text x="384" y="21" text-anchor="end" font-family="'JetBrains Mono Variable', ui-monospace, monospace" font-size="9.5" fill="#959eb8">Round 0 → 40</text>
      <text x="16" y="36" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="9.5" fill="#bcc4d8">Conceptual trajectories only; not experimental paper data.</text>
      <rect x="108.8" y="56" width="68.8" height="140" fill="#ffa6c0" opacity="0.08"></rect>
      <rect x="229.2" y="56" width="86" height="140" fill="#b0c0ff" opacity="0.09"></rect>
      <text x="143.2" y="51" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="9" fill="#ffa6c0">Inflation Burst</text>
      <text x="272.2" y="51" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="9" fill="#b0c0ff">Sustained Flood</text>
      <g stroke="rgb(224 232 255 / 0.12)" stroke-width="1">
        <line x1="40" y1="66" x2="384" y2="66"></line>
        <line x1="40" y1="126" x2="384" y2="126"></line>
        <line x1="40" y1="186" x2="384" y2="186"></line>
      </g>
      <line x1="40" y1="56" x2="40" y2="196" stroke="rgb(224 232 255 / 0.18)" stroke-width="1"></line>
      <g font-family="'JetBrains Mono Variable', ui-monospace, monospace" font-size="9.5" fill="#959eb8">
        <text x="34" y="69" text-anchor="end">High</text>
        <text x="34" y="129" text-anchor="end">Mod</text>
        <text x="34" y="189" text-anchor="end">Low</text>
        <text x="40" y="212">0</text>
        <text x="212" y="212" text-anchor="middle">20</text>
        <text x="384" y="212" text-anchor="end">40</text>
      </g>
      <path d="M 40 171.6 C 41.4 171.6, 45.7 171.6, 48.6 171.5 C 51.5 171.4, 54.3 171.3, 57.2 171.2 C 60.1 171.1, 62.9 170.9, 65.8 170.8 C 68.7 170.7, 71.5 170.5, 74.4 170.4 C 77.3 170.3, 80.1 170.1, 83 170 C 85.9 169.9, 88.7 169.7, 91.6 169.6 C 94.5 169.5, 97.3 169.4, 100.2 169.3 C 103.1 169.2, 105.9 170.8, 108.8 169.2 C 111.7 167.6, 114.5 165.0, 117.4 159.5 C 120.3 154.0, 123.1 144.8, 126 136.3 C 128.9 127.8, 131.7 117.0, 134.6 108.5 C 137.5 100.0, 140.3 90.8, 143.2 85.3 C 146.1 79.8, 148.9 76.5, 151.8 75.6 C 154.7 74.7, 157.5 77.9, 160.4 80 C 163.3 82.1, 166.1 85.9, 169 88 C 171.9 90.1, 174.7 91.1, 177.6 92.4 C 180.5 93.8, 183.3 93.9, 186.2 96.1 C 189.1 98.3, 191.9 101.9, 194.8 105.5 C 197.7 109.1, 200.5 113.6, 203.4 117.6 C 206.3 121.6, 209.1 126.1, 212 129.7 C 214.9 133.3, 217.7 136.9, 220.6 139.1 C 223.5 141.3, 226.3 143.0, 229.2 142.8 C 232.1 142.6, 234.9 140.8, 237.8 138 C 240.7 135.2, 243.5 130.6, 246.4 126 C 249.3 121.4, 252.1 115.6, 255 110.4 C 257.9 105.2, 260.7 99.4, 263.6 94.8 C 266.5 90.2, 269.3 85.6, 272.2 82.8 C 275.1 80.0, 277.9 78.9, 280.8 78 C 283.7 77.1, 286.5 77.8, 289.4 77.6 C 292.3 77.4, 295.1 77.1, 298 76.8 C 300.9 76.5, 303.7 76.2, 306.6 76 C 309.5 75.8, 312.3 75.0, 315.2 75.6 C 318.1 76.1, 320.9 77.3, 323.8 79.3 C 326.7 81.3, 329.5 84.8, 332.4 87.6 C 335.3 90.4, 338.1 93.9, 341 95.9 C 343.9 97.9, 346.7 98.6, 349.6 99.6 C 352.5 100.6, 355.3 100.7, 358.2 101.9 C 361.1 103.1, 363.9 105.2, 366.8 106.8 C 369.7 108.4, 372.5 110.6, 375.4 111.8 C 378.3 113.0, 382.6 113.6, 384 114" fill="none" stroke="#ffa6c0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="6 4"></path>
      <path d="M 40 174 C 41.4 174.0, 45.7 174.0, 48.6 173.9 C 51.5 173.8, 54.3 173.7, 57.2 173.6 C 60.1 173.5, 62.9 173.3, 65.8 173.2 C 68.7 173.1, 71.5 172.9, 74.4 172.8 C 77.3 172.7, 80.1 172.5, 83 172.4 C 85.9 172.3, 88.7 172.1, 91.6 172 C 94.5 171.9, 97.3 171.8, 100.2 171.7 C 103.1 171.6, 105.9 171.6, 108.8 171.6 C 111.7 171.6, 114.5 171.5, 117.4 171.4 C 120.3 171.3, 123.1 171.0, 126 170.8 C 128.9 170.6, 131.7 170.4, 134.6 170.1 C 137.5 169.8, 140.3 169.5, 143.2 169.2 C 146.1 168.9, 148.9 168.6, 151.8 168.3 C 154.7 168.0, 157.5 167.8, 160.4 167.6 C 163.3 167.4, 166.1 167.1, 169 167 C 171.9 166.9, 174.7 166.9, 177.6 166.8 C 180.5 166.7, 183.3 166.7, 186.2 166.5 C 189.1 166.3, 191.9 166.2, 194.8 165.9 C 197.7 165.7, 200.5 165.3, 203.4 165 C 206.3 164.7, 209.1 164.3, 212 164.1 C 214.9 163.8, 217.7 163.7, 220.6 163.5 C 223.5 163.3, 226.3 163.4, 229.2 163.2 C 232.1 163.0, 234.9 162.8, 237.8 162.1 C 240.7 161.4, 243.5 160.3, 246.4 159.1 C 249.3 157.8, 252.1 156.2, 255 154.6 C 257.9 153.0, 260.7 151.2, 263.6 149.3 C 266.5 147.4, 269.3 145.4, 272.2 143.4 C 275.1 141.4, 277.9 139.4, 280.8 137.5 C 283.7 135.6, 286.5 133.8, 289.4 132.2 C 292.3 130.6, 295.1 128.9, 298 127.7 C 300.9 126.5, 303.7 125.4, 306.6 124.7 C 309.5 124.0, 312.3 123.7, 315.2 123.6 C 318.1 123.5, 320.9 123.7, 323.8 123.9 C 326.7 124.1, 329.5 124.4, 332.4 124.7 C 335.3 125.0, 338.1 125.5, 341 125.9 C 343.9 126.3, 346.7 126.8, 349.6 127.2 C 352.5 127.6, 355.3 128.1, 358.2 128.5 C 361.1 128.9, 363.9 129.4, 366.8 129.7 C 369.7 130.0, 372.5 130.3, 375.4 130.5 C 378.3 130.7, 382.6 130.8, 384 130.8" fill="none" stroke="#b0c0ff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 4.5"></path>
      <path d="M 40 172.8 C 41.4 172.8, 45.7 172.7, 48.6 172.7 C 51.5 172.7, 54.3 172.6, 57.2 172.6 C 60.1 172.6, 62.9 172.5, 65.8 172.4 C 68.7 172.3, 71.5 172.3, 74.4 172.2 C 77.3 172.1, 80.1 172.1, 83 172 C 85.9 171.9, 88.7 171.9, 91.6 171.8 C 94.5 171.8, 97.3 171.7, 100.2 171.7 C 103.1 171.7, 105.9 172.6, 108.8 171.6 C 111.7 170.6, 114.5 167.6, 117.4 165.6 C 120.3 163.6, 123.1 160.7, 126 159.6 C 128.9 158.5, 131.7 159.4, 134.6 159.2 C 137.5 159.0, 140.3 158.7, 143.2 158.4 C 146.1 158.1, 148.9 157.8, 151.8 157.6 C 154.7 157.4, 157.5 157.2, 160.4 157.2 C 163.3 157.2, 166.1 157.4, 169 157.7 C 171.9 158.0, 174.7 158.5, 177.6 159.1 C 180.5 159.7, 183.3 160.3, 186.2 161 C 189.1 161.7, 191.9 162.5, 194.8 163.2 C 197.7 163.9, 200.5 164.7, 203.4 165.4 C 206.3 166.1, 209.1 166.8, 212 167.3 C 214.9 167.9, 217.7 168.4, 220.6 168.7 C 223.5 169.0, 226.3 169.8, 229.2 169.2 C 232.1 168.6, 234.9 167.5, 237.8 165.1 C 240.7 162.7, 243.5 158.8, 246.4 154.9 C 249.3 151.0, 252.1 146.0, 255 141.6 C 257.9 137.2, 260.7 132.2, 263.6 128.3 C 266.5 124.4, 269.3 120.5, 272.2 118.1 C 275.1 115.7, 277.9 114.8, 280.8 114 C 283.7 113.2, 286.5 113.7, 289.4 113.3 C 292.3 112.9, 295.1 112.2, 298 111.6 C 300.9 111.0, 303.7 110.3, 306.6 109.9 C 309.5 109.5, 312.3 108.3, 315.2 109.2 C 318.1 110.1, 320.9 112.0, 323.8 115.2 C 326.7 118.4, 329.5 124.0, 332.4 128.4 C 335.3 132.8, 338.1 138.4, 341 141.6 C 343.9 144.8, 346.7 146.2, 349.6 147.6 C 352.5 149.0, 355.3 148.8, 358.2 150.2 C 361.1 151.6, 363.9 154.1, 366.8 156 C 369.7 157.9, 372.5 160.4, 375.4 161.8 C 378.3 163.2, 382.6 164.0, 384 164.4" fill="none" stroke="#88f2c8" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.18"></path>
      <path d="M 40 172.8 C 41.4 172.8, 45.7 172.7, 48.6 172.7 C 51.5 172.7, 54.3 172.6, 57.2 172.6 C 60.1 172.6, 62.9 172.5, 65.8 172.4 C 68.7 172.3, 71.5 172.3, 74.4 172.2 C 77.3 172.1, 80.1 172.1, 83 172 C 85.9 171.9, 88.7 171.9, 91.6 171.8 C 94.5 171.8, 97.3 171.7, 100.2 171.7 C 103.1 171.7, 105.9 172.6, 108.8 171.6 C 111.7 170.6, 114.5 167.6, 117.4 165.6 C 120.3 163.6, 123.1 160.7, 126 159.6 C 128.9 158.5, 131.7 159.4, 134.6 159.2 C 137.5 159.0, 140.3 158.7, 143.2 158.4 C 146.1 158.1, 148.9 157.8, 151.8 157.6 C 154.7 157.4, 157.5 157.2, 160.4 157.2 C 163.3 157.2, 166.1 157.4, 169 157.7 C 171.9 158.0, 174.7 158.5, 177.6 159.1 C 180.5 159.7, 183.3 160.3, 186.2 161 C 189.1 161.7, 191.9 162.5, 194.8 163.2 C 197.7 163.9, 200.5 164.7, 203.4 165.4 C 206.3 166.1, 209.1 166.8, 212 167.3 C 214.9 167.9, 217.7 168.4, 220.6 168.7 C 223.5 169.0, 226.3 169.8, 229.2 169.2 C 232.1 168.6, 234.9 167.5, 237.8 165.1 C 240.7 162.7, 243.5 158.8, 246.4 154.9 C 249.3 151.0, 252.1 146.0, 255 141.6 C 257.9 137.2, 260.7 132.2, 263.6 128.3 C 266.5 124.4, 269.3 120.5, 272.2 118.1 C 275.1 115.7, 277.9 114.8, 280.8 114 C 283.7 113.2, 286.5 113.7, 289.4 113.3 C 292.3 112.9, 295.1 112.2, 298 111.6 C 300.9 111.0, 303.7 110.3, 306.6 109.9 C 309.5 109.5, 312.3 108.3, 315.2 109.2 C 318.1 110.1, 320.9 112.0, 323.8 115.2 C 326.7 118.4, 329.5 124.0, 332.4 128.4 C 335.3 132.8, 338.1 138.4, 341 141.6 C 343.9 144.8, 346.7 146.2, 349.6 147.6 C 352.5 149.0, 355.3 148.8, 358.2 150.2 C 361.1 151.6, 363.9 154.1, 366.8 156 C 369.7 157.9, 372.5 160.4, 375.4 161.8 C 378.3 163.2, 382.6 164.0, 384 164.4" fill="none" stroke="#88f2c8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></path>
      <line x1="16" y1="229" x2="38" y2="229" stroke="#ffa6c0" stroke-width="2.2" stroke-dasharray="5 3"></line>
      <text x="44" y="232" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="9.5" fill="#bcc4d8">Static High Sensitivity (low δ)</text>
      <line x1="16" y1="245" x2="38" y2="245" stroke="#b0c0ff" stroke-width="2.2" stroke-dasharray="1 4"></line>
      <text x="44" y="248" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="9.5" fill="#bcc4d8">Static Low Sensitivity (high δ)</text>
      <line x1="16" y1="261" x2="38" y2="261" stroke="#88f2c8" stroke-width="2.2"></line>
      <text x="44" y="264" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="9.5" fill="#bcc4d8">Adaptive RL/PPO Loop (dynamic δ)</text>
    </svg>
  </div>
</div>

## References

1. **Tor Project.** [Tor Onion Service Introduction Protocol (including Proof-of-Work)](https://spec.torproject.org/intro/index.html).
2. **Lee et al.** [Onions Got Puzzled: On the Challenges of Mitigating Denial-of-Service Problems in Tor Onion Services](https://www.usenix.org/conference/usenixsecurity25/presentation/lee). USENIX Security '25.
3. **Schulman et al.** [Proximal Policy Optimization Algorithms](https://arxiv.org/abs/1707.06347) (arXiv:1707.06347).
