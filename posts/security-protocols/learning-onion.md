---
date: 2026-07-13
summary: A survey-style note on DoS against Tor onion services and why client puzzles are a fragile mitigation under anonymity constraints.
tags:
  - tor
  - onion-services
  - dos
  - client-puzzles
---

# Onions Got Puzzled: On the Challenges of Mitigating Denial-of-Service Problems in Tor Onion Services

> Nhan_laptop 
---

>In this blog, I will present the concept of DoS, its impact on Onion Services, and several experimental testbeds for this attack. 

>Main resources: https://www.usenix.org/conference/usenixsecurity25/presentation/lee

## Motivations and Overview.

As we know, in the Tor network, we cannot identify the source IP due to sender anonymity. Therefore, if a denial-of-service (DoS) attack occurs, how can we prevent it?

In 2023, given the persistent risks of DoS attacks on Tor onion services and the technical difficulties in applying traditional DoS defenses, the Tor community officially recommended the adoption of client puzzles in August 2023 to mitigate specific types of DoS attacks, including introduction-flooding attacks.

However, there are essential vulnerabilities in the current client puzzle solution for Tor onion services.

Attacks on the current client puzzle mechanism in the Tor network are cheaper and more efficient than similar attacks on normal networks.

What has happened, and why did it occur? This appears to contradict the expected security level of the Tor network.

## **Denial-of-service attack (DoS)**

resource: 

- https://www.cloudflare.com/learning/ddos/glossary/denial-of-service/
- https://en.wikipedia.org/wiki/Denial-of-service_attack

## Concept

![image](https://hackmd.io/_uploads/rJsPBFqhWe.png)


A denial-of-service (DoS) attack is a form of cyberattack in which a malicious actor attempts to render a computer system or device unavailable to its intended users by disrupting its normal operation. Such attacks typically operate by overwhelming the target with a high volume of requests, thereby preventing legitimate traffic from being processed and resulting in a denial of service to additional users. A DoS attack is generally characterized by being launched from a single source.

![image](https://hackmd.io/_uploads/Sy0qHFchWe.png)


A distributed denial-of-service (DDoS) attack is a variant of DoS in which the attack originates from multiple distributed sources, often coordinated through a botnet.

 

### Method

Some attacks we usually meet. 

#### **Buffer overflow attacks**

![image](https://hackmd.io/_uploads/SybhBKcnWe.png)


A buffer overflow occurs when a program writes more data to a memory buffer than it can hold, spilling over into adjacent memory, causing crashes or allowing code execution. As a DoS attack, this technique **floods a system with excessive data to consume memory, causing software instability or system failure**

#### Flood attacks
![image](https://hackmd.io/_uploads/B1Z6HK5nZx.png)


Flood attacks in Denial-of-Service (DoS) are **cyberattacks that overwhelm a target system (server, network, or application) with an excessive volume of traffic, rendering it unavailable to legitimate users**. By saturating bandwidth or consuming system resources, these attacks force services to become slow or completely unresponsive

### **ICMP flood**

![image](https://hackmd.io/_uploads/S1fy8Yc3Zl.png)



An ICMP flood, commonly known as a **ping flood**, is a type of Denial-of-Service (DoS) or Distributed Denial-of-Service (DDoS) attack in which an attacker attempts to overwhelm a target device with an immense volume of ICMP Echo Request packets (pings). 

The goal is to exhaust the target’s bandwidth and processing resources, making it unable to respond to legitimate network traffic.

Variations and Related Attacks: 

- **Smurf Attack:** A specific, older type of attack where the attacker sends ICMP packets with a **spoofed** (faked) source IP address (the victim's IP) to a network broadcast address. All devices on that network respond to the victim, magnifying the attack.
- **Ping of Death:** Attackers send oversized ICMP packets (>65,535 bytes). When reassembled, this causes a buffer overflow, which can freeze or crash older operating systems

### SYN flood

![image](https://hackmd.io/_uploads/r1xQx8Y5hWx.png)


A SYN flood is a type of Denial-of-Service (DDoS) attack that exploits the TCP three-way handshake to overwhelm server resources. Attackers send numerous SYN (synchronization) requests, often with spoofed IP addresses, but never send the final ACK (acknowledgment) packet, leaving connections "half-open". This consumes server capacity, preventing legitimate users from connecting

### DoS Mitigation Techniques

![image](https://hackmd.io/_uploads/r11fIF92Zg.png)


There are several techniques to prevent ( we cannot clearly protect our services from this attacks)  the above attacks, such as: 

- **Use Cloud-Based Mitigation Centers:** Services like Cloudflare, AWS Shield, or Akamai can absorb large-scale volumetric attacks by filtering traffic through distributed data centers.
- **Rate Limiting:** Restrict the number of requests a server accepts over a specific time window, which helps mitigate brute force and API-targeting DoS attempts.
- **Web Application Firewall (WAF):** Deploy a WAF to filter malicious HTTP traffic and protect against application-layer attacks (Layer 7).
- **Anycast Network Diffusion:** Utilize network providers that use Anycast to spread attack traffic across multiple servers, preventing a single server from becoming overwhelmed.
- **Identify and Filter Traffic:** Use tools to analyze traffic patterns in real-time, identifying abnormal requests or "bad traffic" to block.
- **Reduce the Attack Surface:** Limit exposure by hiding origin servers behind CDNs or load balancers, restricting direct access to critical infrastructure

## Tor Network - Onion Services

### The basic architecture of Tor Network

Tor is a distributed overlay network designed to anonymize low-latency TCP-based applications such as web browsing, secure shell, and instant messaging. The network is built of a number of servers, called **relays** (also called “onion routers” or “ORs” in some older documentation).

To connect to the network, a client needs to download an up-to-date signed directory of the relays on the network. These directory documents are generated and signed by a set of semi-trusted **directory authority** servers, and are cached by the relays themselves. (If a client does not yet have a directory, it finds a cache by looking at a list of stable cache locations, distributed along with its source code.)

When you want to access a regular website (the clear web) through Tor, your data does not travel directly. Instead, it is wrapped in three layers of encryption, like three layers of an onion, and passes through a “circuit” consisting of three randomly selected relay nodes:

- **Guard Node (Entry Node):** This is the first relay. It knows your real IP address, but it is blind to the content you are sending and does not know where you want to go, because the data is encrypted.
- **Middle Node:** This relay receives data from the Guard Node and forwards it onward. It does not know who you are, does not know your IP address, and also does not know the final destination. It only knows the relay before it and the relay after it.
- **Exit Node:** This is the last relay. It removes the final layer of encryption and sends your request to the destination website (for example, facebook.com). The destination website will think that the Exit Node is you, and it will have no knowledge of your real IP address.

![image](https://hackmd.io/_uploads/ryR7Ltq2We.png)


In short, the core idea of the Tor network is to distribute trust. No single node in the network has the full picture of both who you are and what you are doing

### Onion Services

If the ordinary Tor network helps users remain anonymous when accessing the web, then Onion Services (formerly called Hidden Services) take it one step further: they keep both the user and the service provider anonymous.

These are the websites with the `.onion` domain. Unlike regular websites, they are not hosted on any fixed IP address that everyone can see.

**The Rendezvous Protocol** — how the client and server find each other:

Because neither side knows the other’s IP address, how do they connect? Tor creates a kind of “shady matchmaking” mechanism in six steps. This is the part that our project (OnionFlation) is attacking:



- **Setting up Introduction Points (IPs):** The Onion Service (the server) selects several random nodes on the Tor network to act as its “ambassadors.” The server builds Tor circuits to these nodes and says, “If anyone wants to find me, send a message through here.”
- **Publishing the Descriptor:** The server creates a descriptor containing the list of these Introduction Points (and, if it is under attack, a proof-of-work requirement as well!). The server signs it and uploads it to the directory servers.
- **Client lookup:** When you enter a `.onion` address in your browser, the Tor client downloads that descriptor to learn which Introduction Points it should contact.
- **Creating a Rendezvous Point (RP):** The client randomly selects a node on the Tor network to serve as the “meeting point.” It builds a circuit to that node and gives it a secret value called a rendezvous cookie.
- **Sending the Introduction (Introduction Phase — THIS IS WHERE WE ATTACK):** The client builds a circuit to the server’s Introduction Point and sends an Introduce message. This message contains the location of the rendezvous point (RP), the secret cookie, and, importantly, the result of your proof-of-work computation.
- **Rendezvous:** The server receives the introduction through the Introduction Point and verifies that the proof of work is valid. If everything checks out, the server builds a circuit to the rendezvous point chosen by the client and presents the secret cookie. The two sides connect successfully and begin exchanging end-to-end encrypted data through this rendezvous point.

<figure class="duadapt-viz duadapt-viz--minimal" data-duadapt-viz="tor-rendezvous" role="region" aria-label="Interactive diagram: Tor six-step rendezvous topology and introduction flooding at Step 5">
  <div class="duadapt-viz-head">
    <div class="duadapt-viz-meta">
      <span class="duadapt-viz-fig">Fig. 1</span>
    </div>
    <p class="duadapt-viz-title">Tor 6-Step Rendezvous &amp; Introduction Flooding</p>
    <p class="duadapt-viz-bridge">Trace how an anonymous client meets an onion service across six hops—and why Step 5 becomes the introduction-flooding bottleneck.</p>
  </div>
  <div class="duadapt-viz-mount" data-viz-mount>
    <div class="duadapt-viz-stage duadapt-viz-fallback">
      <svg class="duadapt-viz-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 292" role="img" aria-label="Star-chart sketch of the Tor rendezvous topology with seven nodes: Client, Guard, Middle, IP, Directory, RP, and Onion Service, highlighting a Step 5 introduction-flood path from IP to Onion Service while an honest path waits.">
        <defs>
          <marker id="duadapt-v1-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#bcc4d8"></path>
          </marker>
          <marker id="duadapt-v1-arrow-rose" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#ffa6c0"></path>
          </marker>
        </defs>
        <rect x="0.5" y="0.5" width="419" height="291" rx="16" fill="#060913" stroke="rgb(224 232 255 / 0.24)" stroke-width="1"></rect>
        <g fill="none" stroke="#b0c0ff" stroke-width="1.5" stroke-linecap="round">
          <path d="M 54 132 C 68 110 84 88 96 74" stroke-opacity="0.5" marker-end="url(#duadapt-v1-arrow)"></path>
          <path d="M 104 84 C 100 130 100 170 104 192" stroke-opacity="0.5"></path>
          <path d="M 118 202 C 150 158 180 102 198 78" stroke-opacity="0.5" marker-end="url(#duadapt-v1-arrow)"></path>
          <path d="M 128 218 C 188 206 262 176 304 150" stroke-opacity="0.3"></path>
          <path d="M 352 78 C 326 150 280 200 234 212" stroke-opacity="0.3"></path>
          <path d="M 342 60 C 300 52 252 52 230 58" stroke="#ffd093" stroke-opacity="0.6" marker-end="url(#duadapt-v1-arrow)"></path>
          <path d="M 352 80 C 346 104 338 122 330 132" stroke="#88f2c8" stroke-opacity="0.75" marker-end="url(#duadapt-v1-arrow)"></path>
        </g>
        <path d="M 230 70 C 264 86 304 86 340 74" fill="none" stroke="#ffa6c0" stroke-width="2.2" stroke-dasharray="4 5" stroke-linecap="round" marker-end="url(#duadapt-v1-arrow-rose)"></path>
        <g fill="#ffa6c0">
          <circle cx="250" cy="79" r="3.2"></circle>
          <circle cx="270" cy="83" r="3.2"></circle>
          <circle cx="290" cy="84" r="3.2"></circle>
          <circle cx="310" cy="82" r="3.2"></circle>
          <circle cx="326" cy="78" r="3.2"></circle>
        </g>
        <text x="288" y="108" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffa6c0">Step 5 flood</text>
        <g>
          <circle cx="42" cy="144" r="21" fill="none" stroke="#b0c0ff" stroke-opacity="0.32" stroke-width="1.5"></circle>
          <circle cx="42" cy="144" r="14" fill="#0c1020" stroke="#b0c0ff" stroke-width="1.6"></circle>
          <circle cx="42" cy="144" r="4.5" fill="#b0c0ff"></circle>
        </g>
        <g>
          <circle cx="104" cy="62" r="21" fill="none" stroke="#b0c0ff" stroke-opacity="0.32" stroke-width="1.5"></circle>
          <circle cx="104" cy="62" r="14" fill="#0c1020" stroke="#b0c0ff" stroke-width="1.6"></circle>
          <circle cx="104" cy="62" r="4.5" fill="#b0c0ff"></circle>
        </g>
        <g>
          <circle cx="104" cy="214" r="21" fill="none" stroke="#b0c0ff" stroke-opacity="0.32" stroke-width="1.5"></circle>
          <circle cx="104" cy="214" r="14" fill="#0c1020" stroke="#b0c0ff" stroke-width="1.6"></circle>
          <circle cx="104" cy="214" r="4.5" fill="#b0c0ff"></circle>
        </g>
        <g>
          <circle cx="214" cy="62" r="21" fill="none" stroke="#ffd093" stroke-opacity="0.36" stroke-width="1.5"></circle>
          <circle cx="214" cy="62" r="14" fill="#0c1020" stroke="#ffd093" stroke-width="1.6"></circle>
          <circle cx="214" cy="62" r="4.5" fill="#ffd093"></circle>
        </g>
        <g>
          <circle cx="214" cy="214" r="21" fill="none" stroke="#959eb8" stroke-opacity="0.34" stroke-width="1.5"></circle>
          <circle cx="214" cy="214" r="14" fill="#0c1020" stroke="#959eb8" stroke-width="1.6"></circle>
          <circle cx="214" cy="214" r="4.5" fill="#959eb8"></circle>
        </g>
        <g>
          <circle cx="318" cy="142" r="21" fill="none" stroke="#88f2c8" stroke-opacity="0.34" stroke-width="1.5"></circle>
          <circle cx="318" cy="142" r="14" fill="#0c1020" stroke="#88f2c8" stroke-width="1.6"></circle>
          <circle cx="318" cy="142" r="4.5" fill="#88f2c8"></circle>
        </g>
        <g>
          <circle cx="362" cy="62" r="21" fill="none" stroke="#ffd093" stroke-opacity="0.36" stroke-width="1.5"></circle>
          <circle cx="362" cy="62" r="14" fill="#0c1020" stroke="#ffd093" stroke-width="1.6"></circle>
          <circle cx="362" cy="62" r="4.5" fill="#ffd093"></circle>
        </g>
        <g font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="500" fill="#f4f6fc" text-anchor="middle">
          <text x="42" y="188">Client</text>
          <text x="104" y="34">Guard</text>
          <text x="104" y="258">Middle</text>
          <text x="214" y="34">IP</text>
          <text x="214" y="258">Directory</text>
          <text x="318" y="186">RP</text>
          <text x="362" y="34">Onion Service</text>
        </g>
        <text x="210" y="282" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="500" fill="#ffa6c0">Step 5: introduce flood → Step 6: rendezvous</text>
      </svg>
    </div>
  </div>
</figure>

### Challenges of the Rendezvous Protocol 

The rendezvous protocol is a core component of Tor onion services. It allows both the client and the onion service to remain anonymous: the client does not learn the real network location of the service, and the service does not learn the real IP address of the client. However, this anonymity-first design also creates a major security challenge: if the service cannot identify who is sending requests, how can it defend itself against DoS or DDoS attacks?

In conventional Internet services, DoS/DDoS mitigation often relies on identifying, filtering, or challenging suspicious traffic sources. These techniques are difficult to apply to Tor onion services because the service only receives introduction requests through Tor relays and cannot directly attribute them to real clients. In particular, introduction-flooding attacks abuse the rendezvous protocol by forcing the onion service to process a large number of introduction requests and establish excessive rendezvous circuits, which can exhaust the service’s resources.

This creates several limitations:

![image](https://hackmd.io/_uploads/ryySvGi0Zl.png)

- **Source-based filtering is ineffective:** the service cannot distinguish attackers from legitimate anonymous users.
- **Rate limiting is limited:** introduction points can limit total request rates, but the onion service cannot easily rate-limit per real client.
- **Replication and scaling are difficult:** adding more onion service instances must preserve receiver anonymity and cannot always react quickly to sudden attack traffic.
- **CAPTCHA is too late:** the service can only show a CAPTCHA after a rendezvous circuit has been established, meaning the expensive introduction step has already happened.
- **WAF and bot detection are less reliable:** many signals used by normal web defenses, such as IP reputation, browser fingerprinting, or user identity, are unavailable or privacy-sensitive in Tor.

### The mitigation for DOS attack 

Because traditional DoS mitigation techniques are difficult to apply to Tor onion services, Tor adopts a different approach: **Proof-of-Work (PoW)**, also known as a **client puzzle**. The main idea is not to identify whether a client is legitimate or malicious, because doing so would break Tor’s anonymity model. Instead, the system forces every client to spend a small amount of computational work before its introduction request is prioritized.

This mechanism helps reduce the asymmetry between attackers and defenders. In a normal DoS attack, an attacker can cheaply generate a large number of requests, while the service must spend significantly more resources to process them. With client puzzles, each request requires computational effort from the client. A legitimate user only solves a small number of puzzles, so the overhead is acceptable. In contrast, an attacker who wants to send thousands of introduction requests must solve thousands of puzzles, making the attack much more expensive.

In Tor onion services, the mitigation works as follows:


1. **The onion service publishes puzzle parameters**
   
   The onion service periodically publishes a descriptor through Tor directory servers. This descriptor contains information such as a puzzle seed, a service-specific identity string, and the suggested puzzle difficulty.

2. **The client solves a puzzle before sending an introduction request**
   
   Before contacting the onion service, the client downloads the descriptor and solves a cryptographic puzzle based on the published parameters. The higher the suggested difficulty is, the more computation the client must perform.

3. **The introduction request carries the puzzle solution**
   
   After solving the puzzle, the client attaches the puzzle solution to its introduction request and sends it through an Introduction Point.

4. **The onion service verifies the solution**
   
   When the onion service receives the request, it verifies the puzzle solution. Verification is much cheaper than solving the puzzle, so the service can check many solutions with relatively low cost.

5. **Requests are placed into a priority queue**
   
   Valid requests are inserted into a priority queue. Requests with higher puzzle difficulty receive higher priority. This means that during congestion, clients who spend more computational work are handled first.

6. **The service adjusts puzzle difficulty dynamically**
   
   The onion service uses a Difficulty Update Algorithm (DUA) to change the suggested puzzle difficulty based on the queue status. If the system detects congestion, the difficulty increases. If the queue becomes nearly empty, the difficulty decreases.

The benefit of this approach is that it preserves anonymity. The onion service does not need to know the client’s IP address, identity, location, or reputation. It only checks whether the client has performed enough computational work. This makes PoW more compatible with Tor than IP blocking, CAPTCHA, cloud firewalls, or traditional rate limiting.

<figure class="duadapt-viz duadapt-viz--bench" data-duadapt-viz="pow-queue" role="region" aria-label="Interactive diagram: Proof-of-Work asymmetry between a legitimate client and a flooding attacker, cheap verification gate, and congestion-aware priority queue">
  <div class="duadapt-viz-head">
    <div class="duadapt-viz-meta">
      <span class="duadapt-viz-fig">Fig. 2</span>
    </div>
    <p class="duadapt-viz-title">Proof-of-Work Asymmetry &amp; Priority Queue</p>
    <p class="duadapt-viz-bridge">Every request pays computational work before cheap verification; under congestion, higher puzzle effort rises to the head of the priority queue.</p>
  </div>
  <div class="duadapt-viz-mount" data-viz-mount>
    <div class="duadapt-viz-stage duadapt-viz-fallback">
      <svg class="duadapt-viz-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 256" role="img" aria-label="Bench sketch showing a legitimate client solving one puzzle and a flooding attacker paying N puzzles, both reaching a cheap verification gate, then entering a six-slot priority queue sorted so higher puzzle effort sits closest to the onion service.">
        <defs>
          <marker id="duadapt-v2-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#bcc4d8"></path>
          </marker>
        </defs>
        <rect x="0.5" y="0.5" width="419" height="255" rx="16" fill="#060913" stroke="rgb(224 232 255 / 0.24)" stroke-width="1"></rect>
        <text x="18" y="34" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#88f2c8">Legitimate Client</text>
        <rect x="18" y="46" width="86" height="10" rx="5" fill="#88f2c8" fill-opacity="0.85"></rect>
        <text x="114" y="57" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">1 puzzle</text>
        <text x="18" y="94" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffa6c0">Flooding Attacker</text>
        <rect x="18" y="104" width="86" height="42" rx="6" fill="#ffa6c0" fill-opacity="0.16" stroke="#ffa6c0" stroke-opacity="0.5"></rect>
        <g fill="#ffa6c0" fill-opacity="0.82">
          <rect x="25" y="111" width="72" height="4" rx="2"></rect>
          <rect x="25" y="119" width="72" height="4" rx="2"></rect>
          <rect x="25" y="127" width="72" height="4" rx="2"></rect>
          <rect x="25" y="135" width="72" height="4" rx="2"></rect>
        </g>
        <text x="114" y="131" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">N puzzles</text>
        <g fill="none" stroke="#bcc4d8" stroke-width="1.6" stroke-linecap="round" marker-end="url(#duadapt-v2-arrow)">
          <path d="M 182 54 C 194 56 204 62 212 72"></path>
          <path d="M 182 122 C 194 120 204 112 212 104"></path>
          <path d="M 264 118 L 264 158"></path>
        </g>
        <rect x="214" y="52" width="100" height="64" rx="14" fill="#0c1020" stroke="#ffd093" stroke-opacity="0.6" stroke-width="1.4"></rect>
        <text x="264" y="79" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffd093">Verify Gate</text>
        <text x="264" y="101" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#f4f6fc">✓ cheap</text>
        <text x="18" y="160" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="500" fill="#bcc4d8">Priority Queue</text>
        <g>
          <rect x="14" y="176" width="40" height="44" rx="10" fill="#0c1020" stroke="#ffa6c0" stroke-opacity="0.5"></rect>
          <rect x="58" y="176" width="40" height="44" rx="10" fill="#0c1020" stroke="#ffa6c0" stroke-opacity="0.5"></rect>
          <rect x="102" y="176" width="40" height="44" rx="10" fill="#0c1020" stroke="#ffa6c0" stroke-opacity="0.5"></rect>
          <rect x="146" y="176" width="40" height="44" rx="10" fill="#0c1020" stroke="#88f2c8" stroke-opacity="0.55"></rect>
          <rect x="190" y="176" width="40" height="44" rx="10" fill="#0c1020" stroke="#88f2c8" stroke-opacity="0.55"></rect>
          <rect x="234" y="176" width="40" height="44" rx="10" fill="#0c1020" stroke="#ffd093" stroke-opacity="0.65"></rect>
        </g>
        <g font-family="'JetBrains Mono Variable', ui-monospace, monospace" font-size="16" text-anchor="middle">
          <text x="34" y="204" fill="#ffa6c0">^</text>
          <text x="78" y="204" fill="#ffa6c0">^^</text>
          <text x="122" y="204" fill="#ffa6c0">^</text>
          <text x="166" y="204" fill="#88f2c8">^^</text>
          <text x="210" y="204" fill="#88f2c8">^^^</text>
          <text x="254" y="204" fill="#ffd093">^^^</text>
        </g>
        <path d="M 278 198 L 310 198" fill="none" stroke="#bcc4d8" stroke-width="1.6" stroke-linecap="round" marker-end="url(#duadapt-v2-arrow)"></path>
        <rect x="316" y="176" width="88" height="44" rx="10" fill="#12172c" stroke="#88f2c8" stroke-opacity="0.55"></rect>
        <text x="360" y="194" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="500" fill="#f4f6fc">Onion</text>
        <text x="360" y="212" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="500" fill="#f4f6fc">Service</text>
        <text x="210" y="244" text-anchor="middle" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">Higher puzzle effort → higher priority under congestion</text>
      </svg>
    </div>
  </div>
</figure>

Although client puzzles are currently the most practical DoS mitigation for Tor onion services, recent research shows that the difficulty update mechanism itself can become a new attack surface. The ONIONFLATION attack manipulates the service into increasing the suggested puzzle difficulty for all clients, even when the service is not truly congested. As a result, legitimate clients are forced to solve unnecessarily difficult puzzles, causing long waiting times or timeouts.

Therefore, the problem is not simply “using PoW or not.” The real challenge is designing a difficulty update algorithm that can balance two goals: resisting real congestion attacks and avoiding artificial difficulty inflation.


## Difficulty Update Algorithm (DUA)

### Current Onion Puzzle Design
Overview of the client puzzle mechanism in Tor
onion services: 
![image](https://hackmd.io/_uploads/r1r99GsCZg.png)
Illustration of the current difficulty update algorithm: 
![image](https://hackmd.io/_uploads/SJk-oGjRZx.png)

#### state

$D_{sug}[n]$: The suggested puzzle difficulty at round n.

$D_{\text{max-trim}}[n]$: The highest puzzle difficulty of trimmed requests during round n
- Trimming can occur when requests that are too
old (i.e., enqueued more than 15 seconds earlier) are dequeued.
- The queue reaches its capacity (i.e., 16,384 or 17,500 requests, depending on the configuration)
$\rightarrow$ the service discards half of the queue.

$\sum{D_{enqueued}[n]}$: The sum of all puzzle difficulties of enqueued requests during round n.

$rend_{handled}[n]$: The number of handled requests during round n.

$flag_{congestion}$: A flag which is set if the priority queue is filled with a certain number of requests (i.e., 16 or 63 requests, depending on the configuration).
- It is unset at the start of each round.

### decision



\begin{array}{l}
\text{at the end of each update round, the service} \\
1:\ \textbf{if}\ D_{max-trim}[n] > D_{sug}[n]\ \textbf{then} \\
\qquad \text{increases the suggested difficulty} \\
2:\ \textbf{else if}\ flag_{congestion}\ \textbf{then} \\
3:\qquad \textbf{if}\ \text{at least one request remains whose puzzle difficulty is} \\
\qquad D_{sug}[n]\ \text{or high}\ \textbf{then} \\
4:\qquad\qquad \text{increases the suggested difficulty} \\
5:\qquad \textbf{end if} \\
6:\ \textbf{else if}\ \text{the current number of requests in the queue is below a} \\
\qquad \text{threshold (i.e., 16 or 63 requests, depending on the configura-} \\
\qquad \text{tion)}\ \textbf{then} \\
7:\qquad \text{decreases the suggested difficulty} \\
8:\ \textbf{else} \\
9:\qquad \text{maintains the suggested difficulty} \\
10:\ \textbf{end if} \\[8pt]
\textbf{increase:} \\
D_{sug}[n+1]
\leftarrow
\max\!\left(
\frac{\sum D_{enqueued}[n]}
     {rend_{handled}[n]},
D_{sug}[n] + 1
\right)
\\[10pt]
\textbf{decrease:} \\
D_{sug}[n+1]
\leftarrow
\frac{2}{3}\times D_{sug}[n]
\end{array}

## The ONIONFLATION Attack

The weakness comes from the design of the current DUA. By following the algorithm, we can observe several important issues:
![image](https://hackmd.io/_uploads/r1UQW7oC-x.png)

- **The DUA only updates the difficulty at the end of each update round.**  
  This means the onion service does not react immediately to the real-time condition of the queue. Instead, it waits until the end of a round and then decides whether to increase, decrease, or maintain the suggested difficulty.

- **The congestion flag can be triggered by a small number of requests.**  
  In the current design, `flag_congestion` can be turned on when the priority queue reaches a certain threshold. An attacker can exploit this by sending carefully timed requests to make the service believe that congestion is happening.

- **The DUA only observes symptoms of congestion, not the real cause.**  
  The algorithm checks queue status, such as whether requests remain in the queue or whether requests are trimmed. However, it cannot know whether the queue state was caused by a real DoS attack or by a small burst of manipulated requests.

- **The suggested difficulty is global for all clients.**  
  Once the onion service increases the suggested puzzle difficulty, the new value is announced through directory servers and applied to all clients. Therefore, a successful attacker can make every legitimate client solve harder puzzles.


The ONIONFLATION attack consists of four main strategies:
- End-rush attack. 
- Temporary-turmoil attack.
- Choking attack.
- Maintenance attack.




### 1. **End-rush attack**

   In this strategy, the attacker waits until the end of an update round and then sends a small burst of high-difficulty introduction requests. The purpose is to leave at least one high-difficulty request unhandled when the round ends. Since the DUA sees both `flag_congestion` and a remaining valuable request in the queue, it increases the suggested puzzle difficulty for the next round.

   This attack is dangerous because it requires only a small number of carefully timed requests. The attacker does not need to flood the service continuously. Instead, the attacker only needs to send requests near the update time.


### 2. **Temporary-turmoil attack**

   This strategy exploits the formula used when the DUA increases the suggested difficulty. The attacker sends many relatively low-difficulty requests to fill the priority queue and trigger queue trimming. When the queue is trimmed, many requests are discarded, but their difficulty values may still affect the calculation of the next difficulty level.

   As a result, the DUA may compute a much higher suggested difficulty than what the attacker actually paid for. This causes an artificial inflation of the puzzle difficulty.

### 3. **Choking attack**

   After the difficulty has been inflated, the attacker can further reduce the service capacity. The attacker sends high-difficulty requests and leaves the corresponding rendezvous connections half-open. Since high-difficulty requests receive higher priority, the service spends its limited capacity on attacker-controlled requests.

   This makes legitimate clients unable to establish rendezvous circuits, even if they are honest users.

### 4. **Maintenance attack**

   Once the suggested difficulty has been inflated, the attacker needs to keep it high. Surprisingly, this can be done cheaply by sending only a small number of zero-difficulty requests. The current DUA may decide to maintain the difficulty if the queue is not almost empty, without considering whether the remaining requests actually have meaningful difficulty.

   Therefore, the attacker can maintain the inflated difficulty with very low computational cost.

<figure class="duadapt-viz duadapt-viz--centerpiece" data-duadapt-viz="onionflation" role="region" aria-label="Interactive centerpiece diagram: four ONIONFLATION attack strategies that exploit legacy DUA symptoms to inflate suggested puzzle difficulty">
  <div class="duadapt-viz-head">
    <div class="duadapt-viz-meta">
      <span class="duadapt-viz-fig">Fig. 3</span>
      <span class="duadapt-viz-disclaimer">Conceptual / Illustrative Simulation (not experimental paper data)</span>
    </div>
    <p class="duadapt-viz-title">ONIONFLATION — 4 Symptom-Exploiting Attack Strategies</p>
    <p class="duadapt-viz-bridge">Explore how crafted request timing and queue symptoms artificially inflate suggested difficulty D_sug[n] in the legacy DUA.</p>
  </div>
  <div class="duadapt-viz-mount" data-viz-mount>
    <div class="duadapt-viz-stage duadapt-viz-fallback">
      <svg class="duadapt-viz-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 252" role="img" aria-label="Centerpiece sketch of four ONIONFLATION strategies: End-rush bursts at round end, Temporary-turmoil queue trimming that inflates the difficulty sum, Choking with high-difficulty half-open circuits, and Maintenance with cheap probes keeping difficulty high.">
        <rect x="0.5" y="0.5" width="419" height="251" rx="16" fill="#060913" stroke="rgb(224 232 255 / 0.24)" stroke-width="1"></rect>
        <rect x="12" y="16" width="193" height="108" rx="14" fill="#0c1020" stroke="rgb(224 232 255 / 0.24)"></rect>
        <text x="24" y="42" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffa6c0">1. End-rush</text>
        <line x1="24" y1="76" x2="190" y2="76" stroke="rgb(224 232 255 / 0.24)" stroke-width="1.5" stroke-linecap="round"></line>
        <line x1="174" y1="58" x2="174" y2="88" stroke="#ffa6c0" stroke-width="2" stroke-linecap="round"></line>
        <g fill="#ffa6c0">
          <circle cx="146" cy="76" r="3.5"></circle>
          <circle cx="156" cy="76" r="3.5"></circle>
          <circle cx="166" cy="76" r="3.5"></circle>
        </g>
        <text x="24" y="109" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">burst at round end</text>
        <rect x="215" y="16" width="193" height="108" rx="14" fill="#0c1020" stroke="rgb(224 232 255 / 0.24)"></rect>
        <text x="227" y="42" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffa6c0">2. Temporary-turmoil</text>
        <g fill="#ffa6c0" fill-opacity="0.75">
          <rect x="227" y="62" width="26" height="20" rx="5"></rect>
          <rect x="258" y="62" width="26" height="20" rx="5"></rect>
          <rect x="289" y="62" width="26" height="20" rx="5"></rect>
        </g>
        <rect x="320" y="62" width="26" height="20" rx="5" fill="none" stroke="#bcc4d8" stroke-dasharray="4 4"></rect>
        <rect x="351" y="62" width="26" height="20" rx="5" fill="none" stroke="#bcc4d8" stroke-dasharray="4 4"></rect>
        <line x1="344" y1="54" x2="392" y2="92" stroke="#ffa6c0" stroke-width="2" stroke-linecap="round"></line>
        <text x="227" y="109" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">trim inflates ΣD</text>
        <rect x="12" y="134" width="193" height="108" rx="14" fill="#0c1020" stroke="rgb(224 232 255 / 0.24)"></rect>
        <text x="24" y="160" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffa6c0">3. Choking</text>
        <rect x="24" y="174" width="64" height="10" rx="5" fill="#88f2c8" fill-opacity="0.55" stroke="#88f2c8" stroke-opacity="0.7"></rect>
        <rect x="94" y="174" width="64" height="10" rx="5" fill="none" stroke="#ffa6c0" stroke-dasharray="4 4"></rect>
        <line x1="24" y1="194" x2="150" y2="194" stroke="rgb(224 232 255 / 0.18)" stroke-width="1.5" stroke-dasharray="3 5"></line>
        <text x="24" y="227" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">half-open circuits</text>
        <rect x="215" y="134" width="193" height="108" rx="14" fill="#0c1020" stroke="rgb(224 232 255 / 0.24)"></rect>
        <text x="227" y="160" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#ffa6c0">4. Maintenance</text>
        <line x1="227" y1="178" x2="392" y2="178" stroke="#ffa6c0" stroke-width="2" stroke-linecap="round"></line>
        <g fill="#bcc4d8">
          <circle cx="240" cy="194" r="3.2"></circle>
          <circle cx="270" cy="194" r="3.2"></circle>
          <circle cx="300" cy="194" r="3.2"></circle>
          <circle cx="330" cy="194" r="3.2"></circle>
          <circle cx="360" cy="194" r="3.2"></circle>
        </g>
        <text x="227" y="227" font-family="'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#bcc4d8">probes keep D high</text>
      </svg>
    </div>
  </div>
</figure>

## The Suggestion Update in DUA Algorithm
![image](https://hackmd.io/_uploads/BJoQE7sAbl.png)

The new DUA algorithm changes how the onion service updates the suggested puzzle difficulty. The main idea is simple: instead of checking small signs of congestion, such as whether the queue is almost full or whether some requests are still waiting, the new algorithm looks at the overall dequeue rate.

In other words, it focuses on this question:

> How many requests did the service actually handle during this round?

If the service is handling more requests than the target rate, the puzzle difficulty should increase. If the service is handling fewer requests than the target rate, the puzzle difficulty should decrease. This makes the update process more direct and more stable than the old DUA.

#### Main Parameters

The new DUA uses the following values:

* **Target dequeue rate `μ_target`**
  This is the ideal number of requests that the onion service wants to process in one second. For example, the service may want to handle around 100 requests per second.

* **Adjusting parameter `δ`**
  This value controls how sensitive the algorithm is. The default value is 1. If `δ > 1`, the algorithm reacts more slowly to traffic increases. This helps reduce the chance of fake difficulty inflation, but it may also make the system slower to respond to real congestion.

* **Suggested puzzle difficulty `D_sug[n]`**
  This is the puzzle difficulty suggested to clients in the current round `n`.

* **Total handled difficulty `ΣD_handled[n]`**
  This is the sum of the puzzle difficulties of all requests that were successfully handled during round `n`.

* **Number of handled requests `rend_handled[n]`**
  This is the number of requests that the onion service actually processed during round `n`.

#### Step 1: Calculate the adjusted processing rate

First, the algorithm calculates the adjusted dequeue rate:

$$\mu_{\text{adjust}}[n] = \frac{\text{rend}_{\text{handled}}[n]}{T_{\text{round}} \cdot \delta}$$

Here, `T_round` is the duration of one update round.

This value shows how many requests were processed per second, after applying the sensitivity parameter `δ`. If `δ` is larger, `μ_adjust` becomes smaller. As a result, the algorithm becomes less sensitive and will not increase the puzzle difficulty too aggressively.

#### Step 2: Calculate the average handled difficulty

Next, the algorithm calculates the average difficulty of the handled requests:

$$\bar{D}_{\text{handled}}[n] = \frac{\sum D_{\text{handled}}[n]}{\text{rend}_{\text{handled}}[n]}$$

This value means: on average, how difficult were the puzzles that clients solved in the last round?

The algorithm uses this average value as the base for the next difficulty. This helps the difficulty change smoothly instead of jumping too suddenly.

#### Step 3: Handle the initial flooding case

There is one special case:

$$\begin{aligned} &\text{if }\bar{D}_{\text{handled}}[n] = 0 \text{ and}\\ &\quad \mu_{\text{adjust}}[n] > \mu_{\text{target}}\\ &\quad \implies D_{\text{sug}}[n+1] = 8 \end{aligned}$$

This happens when the current puzzle difficulty is still 0, but the service is already processing more requests than the target rate.

In this case, the algorithm immediately sets the next suggested difficulty to 8. This is faster than increasing slowly from 0 to 1, then 2, then 3. The value 8 acts like an early brake, helping the service react quickly when a flooding attack starts.

#### Step 4: Update the next suggested difficulty

In the normal case, the next suggested difficulty is calculated as:

$$D_{\text{sug}}[n+1] = \frac{\mu_{\text{adjust}}[n]}{\mu_{\text{target}}} \cdot \bar{D}_{\text{handled}}[n]$$

This is the most important part of the new DUA.

The ratio `μ_adjust[n] / μ_target` decides whether the difficulty should go up or down:

* If `μ_adjust[n] > μ_target`, the service is handling more requests than expected, so the next puzzle difficulty increases.
* If `μ_adjust[n] < μ_target`, the service is handling fewer requests than expected, so the next puzzle difficulty decreases.
* If `μ_adjust[n]` is close to `μ_target`, the difficulty stays almost the same.

The algorithm then multiplies this ratio by `D̄_handled[n]`. This means the new difficulty is based on the average difficulty of requests that were actually processed, not just on temporary queue symptoms.

#### Why this update is better

The old DUA reacts to specific queue symptoms, such as congestion flags, remaining requests, or queue trimming. Attackers can exploit these signs by sending requests at carefully chosen times.

The new DUA is harder to trick because it focuses on the actual processing rate of the service. It does not only ask whether the queue looks busy. Instead, it asks how much work the service really handled during the round.

Because of this, short bursts of fake traffic are less likely to make the service increase the puzzle difficulty too much. At the same time, the service can still increase the difficulty when there is real flooding traffic.

:::info
**Continue to DUAdapt (Accepted · ACM AsiaCCS '27).** Even the rate-based DUA still depends on a single fixed sensitivity parameter $\delta$. See [DUAdapt: Adapting Puzzle Sensitivity from Service Telemetry](../projects/project-duadapt.html) for the fixed-$\delta$ trade-off explorer and our conceptual RL/PPO adaptation overview.
:::

 

> Thanks for reading. 


## References 


1. **Tor Project.** [Tor Onion Service Introduction Protocol (including Proof-of-Work)](https://spec.torproject.org/intro/index.html).
2. **Lee et al.** [Onions Got Puzzled: On the Challenges of Mitigating Denial-of-Service Problems in Tor Onion Services](https://www.usenix.org/system/files/usenixsecurity25-lee.pdf). USENIX Security '25.
