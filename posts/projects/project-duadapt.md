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

## Part 1 — Problem Background & Theoretical Context

### Denial of Service and Tor Onion Services

A denial-of-service (DoS) attack attempts to make a system unavailable to its intended users by exhausting its bandwidth, memory, or processing capacity. A distributed variant (DDoS) originates from many coordinated sources, often a botnet. Familiar vectors include buffer-overflow attacks, where excess data spills into adjacent memory and crashes a program (or enables code execution), and flood attacks such as ICMP echo-request floods ("ping floods", including Smurf amplification and oversized Ping-of-Death packets) and TCP SYN floods that leave many half-open connections. For a broader introductory taxonomy of these attacks and their conventional mitigations, see [Onions Got Puzzled](../security-protocols/learning-onion.html).

In conventional Internet services, DoS mitigation often relies on identifying, filtering, challenging, or absorbing suspicious traffic through cloud-based mitigation centers, rate limiting, web application firewalls, Anycast diffusion, traffic analysis, or reducing the attack surface. In the Tor network, packets are relayed anonymously and source IP addresses cannot be attributed; the same techniques therefore do not transfer cleanly to onion services.

Tor is a distributed overlay network built from relays. A client obtains a signed directory of relays from semi-trusted directory authorities, then builds a three-hop circuit of layered encryption: a **guard (entry) node** that knows the client's IP address but not the destination, a **middle node** that knows only its neighbors, and an **exit node** that reaches the destination without learning the client's address. Trust is distributed so that no single relay sees both who the user is and what the user does.

### Onion Services and the Rendezvous Protocol

Onion services (formerly "hidden services") are `.onion` sites that preserve the anonymity of both the client and the service provider; neither side learns the other's network location. Because neither party knows the other's IP address, they meet through the six-step rendezvous protocol:

1. **Setting up Introduction Points (IPs).** The onion service selects several relays as introduction points, builds circuits to them, and asks them to relay introductions.
2. **Publishing the descriptor.** The service creates a signed descriptor listing its introduction points, plus (when under attack) a proof-of-work requirement, and uploads it to the directory servers.
3. **Client lookup.** The client fetches the descriptor to learn which introduction points to contact.
4. **Creating a Rendezvous Point (RP).** The client picks a relay as the meeting point, builds a circuit to it, and shares a secret rendezvous cookie.
5. **Sending the introduction.** The client sends an Introduce message to the service's introduction point containing the RP location, the secret cookie, and the result of its proof-of-work computation. **This is the step targeted by introduction-flooding attacks.**
6. **Rendezvous.** The service receives the introduction, verifies the proof of work, builds a circuit to the RP, presents the cookie, and the two sides exchange end-to-end encrypted data.

The anonymity-first design creates a sharp defense challenge. The service cannot distinguish attackers from legitimate anonymous users, so:

- **Source-based filtering is ineffective.** The service sees requests arriving through Tor, not real client addresses.
- **Rate limiting is limited.** Introduction points can cap total request rates, but the service cannot easily rate-limit per real client.
- **Replication and scaling are difficult.** Adding onion service instances must preserve receiver anonymity and cannot always react quickly to sudden attack traffic.
- **CAPTCHA is too late.** A CAPTCHA can only be shown after a rendezvous circuit exists, meaning the expensive introduction work has already happened.
- **WAF and bot detection are less reliable.** IP reputation, browser fingerprinting, and user identity are unavailable or privacy-sensitive in Tor.

Introduction-flooding attacks abuse this protocol by forcing the onion service to process a flood of introduction requests and establish excessive rendezvous circuits, exhausting service resources.

### Proof-of-Work Client Puzzles

Because traditional DoS mitigation is difficult to apply under anonymity, Tor adopted **Proof-of-Work (PoW)**, also called **client puzzles**. The goal is not to classify clients as legitimate or malicious (which would weaken anonymity), but to make each request cost computational work before it is prioritized. A legitimate client solves a small number of puzzles; an attacker sending thousands of introduction requests must solve thousands of puzzles, reducing the attacker-defender asymmetry.

The mechanism works in six steps:

1. **The onion service publishes puzzle parameters.** The descriptor includes a puzzle seed, a service-specific identity string, and a suggested puzzle difficulty.
2. **The client solves a puzzle before sending an introduction request.** The client downloads the descriptor and solves a cryptographic puzzle based on the published parameters; higher suggested difficulty means more computation.
3. **The introduction request carries the puzzle solution.** The client attaches the solution to its introduction request and sends it through an introduction point.
4. **The onion service verifies the solution.** Verification is much cheaper than solving, so the service can check many solutions at relatively low cost.
5. **Requests are placed into a priority queue.** Valid requests enter a priority queue, and higher-difficulty requests receive higher priority during congestion.
6. **The service adjusts puzzle difficulty dynamically.** A **Difficulty Update Algorithm (DUA)** changes the suggested difficulty according to queue status: congestion raises it, while a nearly empty queue lowers it.

This preserves anonymity: the service never needs the client's IP address, identity, location, or reputation, only evidence of computational work. However, the difficulty update mechanism itself can become an attack surface. The **ONIONFLATION** attack manipulates the service into inflating the suggested difficulty for all clients even when there is no genuine sustained congestion, forcing legitimate clients to solve unnecessarily hard puzzles or time out. The real design problem is therefore not "PoW or no PoW", but how to build a difficulty update algorithm that resists real congestion without allowing artificial difficulty inflation.

### The Current Difficulty Update Algorithm (DUA)

The current DUA tracks the following state at update round $n$:

- $D_{\text{sug}}[n]$: the suggested puzzle difficulty at round $n$.
- $D_{\text{max-trim}}[n]$: the highest puzzle difficulty among requests trimmed during round $n$. Trimming occurs when requests older than a timeout (for example, enqueued more than 15 seconds earlier) are dequeued, or when the queue reaches capacity (for example, 16,384 or 17,500 requests depending on configuration) and the service discards half of the queue.
- $\sum D_{\text{enqueued}}[n]$: the sum of the puzzle difficulties of requests enqueued during round $n$.
- $\text{rend}_{\text{handled}}[n]$: the number of requests handled during round $n$.
- $\text{flag}_{\text{congestion}}$: a flag set when the priority queue contains a certain number of requests (for example, 16 or 63 depending on configuration). It is unset at the start of each round.

At the end of each update round, the service applies the following 10-step decision procedure:

```text
 1: if D_max-trim[n] > D_sug[n] then
 2:     increase the suggested difficulty
 3: else if flag_congestion then
 4:     if at least one request remains whose puzzle difficulty is D_sug[n] or higher then
 5:         increase the suggested difficulty
 6:     end if
 7: else if the current number of requests in the queue is below a threshold (16 or 63) then
 8:     decrease the suggested difficulty
 9: else
10:     maintain the suggested difficulty
    end if
```

The difficulty updates use:

**Increase:**

$$D_{\text{sug}}[n+1] \leftarrow \max\!\left(\frac{\sum D_{\text{enqueued}}[n]}{\text{rend}_{\text{handled}}[n]},\; D_{\text{sug}}[n] + 1\right)$$

**Decrease:**

$$D_{\text{sug}}[n+1] \leftarrow \frac{2}{3} \times D_{\text{sug}}[n]$$

### The ONIONFLATION Attack

Several design weaknesses make the current DUA exploitable:

- **It updates only at the end of each update round.** The service does not react to real-time queue conditions; it waits until the end of a round to decide whether to increase, decrease, or maintain difficulty.
- **The congestion flag can be triggered by a small number of requests.** An attacker can time a few requests to make the service believe congestion is occurring.
- **It observes symptoms of congestion, not the real cause.** It checks whether requests remain or are trimmed, but cannot tell whether the queue state came from a genuine DoS attack or a small manipulated burst.
- **The suggested difficulty is global for all clients.** Once increased, the new value is published through directory servers and applies to every client, so a successful attacker makes legitimate clients solve harder puzzles.

ONIONFLATION combines four strategies:

#### 1. End-rush attack

The attacker waits until the end of an update round and sends a small burst of high-difficulty introduction requests, aiming to leave at least one high-difficulty request unhandled when the round ends. The DUA sees both $\text{flag}_{\text{congestion}}$ and a remaining valuable request, so it increases the suggested difficulty for the next round. Only a few carefully timed requests are needed; no continuous flood is required.

#### 2. Temporary-turmoil attack

This strategy exploits the formula used when the DUA increases difficulty. The attacker sends many relatively low-difficulty requests to fill the priority queue and trigger trimming. When the queue is trimmed, many requests are discarded, but their difficulty values can still influence the calculation of the next difficulty level. The DUA may therefore compute a much higher suggested difficulty than the attacker actually paid for, causing artificial inflation.

#### 3. Choking attack

After difficulty has been inflated, the attacker sends high-difficulty requests and leaves their rendezvous connections half-open. Because high-difficulty requests receive higher priority, the service spends limited capacity on attacker-controlled requests, preventing legitimate clients from establishing rendezvous circuits.

#### 4. Maintenance attack

Once the suggested difficulty has been inflated, the attacker keeps it high cheaply by sending only a small number of zero-difficulty requests. The current DUA may maintain the difficulty whenever the queue is not almost empty, without considering whether the remaining requests carry meaningful difficulty. The inflated difficulty is therefore sustained at very low computational cost.

### The Rate-Based DUA

The revised DUA changes how the onion service updates suggested difficulty. Instead of reacting to small queue symptoms such as a nearly full queue or a few waiting requests, it looks at the overall dequeue rate: **how many requests did the service actually handle during this round?**

If the service is handling more requests than the target rate, difficulty should increase. If it is handling fewer requests than the target rate, difficulty should decrease. This makes the update more direct and stable than the old symptom-based DUA.

#### Main Parameters

- **Target dequeue rate $\mu_{\text{target}}$:** the ideal number of requests the onion service wants to process per second (for example, a service might target around 100 requests per second).
- **Adjusting parameter $\delta$:** controls sensitivity. The default value is 1. If $\delta > 1$, the algorithm reacts more slowly to traffic increases, reducing the chance of fake difficulty inflation but also slowing response to genuine congestion.
- **Suggested puzzle difficulty $D_{\text{sug}}[n]$:** the difficulty suggested to clients in round $n$.
- **Total handled difficulty $\sum D_{\text{handled}}[n]$:** the sum of puzzle difficulties of all requests successfully handled during round $n$.
- **Number of handled requests $\text{rend}_{\text{handled}}[n]$:** the number of requests the service actually processed during round $n$.
- **Round duration $T_{\text{round}}$:** the length of one update round.

#### Step 1: Calculate the adjusted processing rate

First, the algorithm calculates the adjusted dequeue rate:

$$\mu_{\text{adjust}}[n] = \frac{\text{rend}_{\text{handled}}[n]}{T_{\text{round}} \cdot \delta}$$

This value shows how many requests were processed per second after applying $\delta$. A larger $\delta$ makes $\mu_{\text{adjust}}$ smaller, so the algorithm becomes less sensitive and does not raise difficulty too aggressively.

#### Step 2: Calculate the average handled difficulty

Next, the algorithm calculates the average difficulty of handled requests:

$$\bar{D}_{\text{handled}}[n] = \frac{\sum D_{\text{handled}}[n]}{\text{rend}_{\text{handled}}[n]}$$

This is the average difficulty of puzzles solved by clients in the last round. Using it as the base for the next difficulty makes updates smoother instead of jumping suddenly.

#### Step 3: Handle the initial flooding case

There is one special case:

$$\begin{aligned} &\text{if }\bar{D}_{\text{handled}}[n] = 0 \text{ and}\\ &\quad \mu_{\text{adjust}}[n] > \mu_{\text{target}}\\ &\quad \implies D_{\text{sug}}[n+1] = 8 \end{aligned}$$

This happens when current difficulty is still 0 but the service is already processing more than the target rate. Setting the next suggested difficulty directly to 8 acts as an early brake, reacting faster than stepping slowly from 0 to 1, then 2, and so on.

#### Step 4: Update the next suggested difficulty

In the normal case, the next suggested difficulty is:

$$D_{\text{sug}}[n+1] = \frac{\mu_{\text{adjust}}[n]}{\mu_{\text{target}}} \cdot \bar{D}_{\text{handled}}[n]$$

The ratio $\mu_{\text{adjust}}[n] / \mu_{\text{target}}$ decides whether difficulty should rise or fall:

- If $\mu_{\text{adjust}}[n] > \mu_{\text{target}}$, the service is handling more requests than expected and the next puzzle difficulty increases.
- If $\mu_{\text{adjust}}[n] < \mu_{\text{target}}$, the service is handling fewer requests than expected and the next puzzle difficulty decreases.
- If $\mu_{\text{adjust}}[n]$ is close to $\mu_{\text{target}}$, difficulty stays almost the same.

Multiplying this ratio by $\bar{D}_{\text{handled}}[n]$ bases the new difficulty on the average difficulty of requests actually processed rather than temporary queue symptoms. Short bursts of fake traffic are less likely to inflate difficulty too much, while genuine flooding can still push difficulty up when needed.

### The Fixed Sensitivity (δ) Trade-Off

Rate-based DUA removes many symptom-triggered manipulations, but it still depends on one fixed sensitivity parameter $\delta$. That creates an unavoidable trade-off:

- A **high $\delta$** (damped sensitivity) resists fake inflation bursts and keeps difficulty stable, but it also slows the response to genuine sustained congestion, leaving service pressure elevated longer.
- A **low $\delta$** (responsive sensitivity) reacts promptly to real flooding, but it also amplifies transient volatility and makes artificial difficulty inflation easier during brief crafted bursts.

Because traffic conditions change over time, no single static $\delta$ simultaneously suppresses inflation bursts and responds promptly to genuine sustained congestion. This motivates adapting $\delta$ dynamically from the service's own telemetry.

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

<figure class="duadapt-loop-figure">
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 260" role="img" aria-label="Conceptual closed control loop: anonymity-preserving service telemetry feeds a PPO policy agent, which selects puzzle sensitivity delta, which drives the rate-based difficulty update algorithm, which updates the onion service and produces the next round of telemetry." style="display:block;width:100%;height:auto;max-width:100%">
  <defs>
    <marker id="duadapt-loop-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#bcc4d8"></path>
    </marker>
  </defs>
  <rect x="14" y="49" width="190" height="54" rx="14" fill="#12172c" stroke="#b0c0ff" stroke-opacity="0.55" stroke-width="1.5"></rect>
  <rect x="265" y="49" width="190" height="54" rx="14" fill="#12172c" stroke="#88f2c8" stroke-opacity="0.55" stroke-width="1.5"></rect>
  <rect x="516" y="49" width="190" height="54" rx="14" fill="#12172c" stroke="#ffd093" stroke-opacity="0.55" stroke-width="1.5"></rect>
  <rect x="516" y="163" width="190" height="54" rx="14" fill="#12172c" stroke="#b0c0ff" stroke-opacity="0.55" stroke-width="1.5"></rect>
  <rect x="14" y="163" width="190" height="54" rx="14" fill="#12172c" stroke="#ffd093" stroke-opacity="0.55" stroke-width="1.5"></rect>
  <g font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-weight="600" font-size="20" text-anchor="middle" fill="#f4f6fc">
    <text x="109" y="82">Service Telemetry</text>
    <text x="360" y="82">PPO Policy</text>
    <text x="611" y="82">Sensitivity δ</text>
    <text x="611" y="196">Rate-Based DUA</text>
    <text x="109" y="196">Onion Service</text>
  </g>
  <text x="360" y="140" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" text-anchor="middle" fill="#bcc4d8">per-round feedback loop</text>
  <g fill="none" stroke="#bcc4d8" stroke-width="2" stroke-linecap="round" marker-end="url(#duadapt-loop-arrow)">
    <path d="M 212 76 L 259 76"></path>
    <path d="M 463 76 L 510 76"></path>
    <path d="M 611 111 L 611 154"></path>
    <path d="M 508 190 L 214 190"></path>
    <path d="M 109 155 L 109 112"></path>
  </g>
</svg>
<figcaption>Conceptual service-telemetry and PPO feedback loop. Illustrative only, not experimental paper data.</figcaption>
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

1. **Tor Project.** *Tor Onion Service Introduction Protocol (including Proof-of-Work).* <https://spec.torproject.org/intro/index.html>
2. **Lee et al.** *Onions Got Puzzled: On the Challenges of Mitigating Denial-of-Service Problems in Tor Onion Services.* USENIX Security '25. <https://www.usenix.org/conference/usenixsecurity25/presentation/lee>
3. **Schulman et al.** *Proximal Policy Optimization Algorithms.* arXiv:1707.06347. <https://arxiv.org/abs/1707.06347>
