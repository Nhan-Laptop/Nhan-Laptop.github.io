/* Universe map: posts as constellation stars on the galaxy's arms. */
import * as THREE from 'three';
import { GalaxyEngine, webglAvailable } from './galaxy/engine';
import { armPoint, rng } from './galaxy/model';
import type { UniverseEdge } from './galaxy/universe-layer';
import { initSkyView, isSkyView } from './sky-view';

type Star = { id: string; t: string; h: string; c: string; d: string; s: string; g: string[]; m: number };
const raw = JSON.parse(document.querySelector('[data-stars]')?.textContent || '{"posts":[],"colors":{}}');
const posts: Star[] = raw.posts;
const colors: Record<string, string> = raw.colors;
const ARM: Record<string, number> = { learning: 0, writeup: 1, project: 2, life: 3 };

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = window.innerWidth < 700 || (matchMedia('(pointer: coarse)').matches && window.innerWidth < 820);
const canvas = document.querySelector<HTMLCanvasElement>('[data-galaxy]')!;
const layer = document.querySelector<HTMLElement>('[data-markers]')!;
const card = document.querySelector<HTMLElement>('[data-card]')!;
const list = document.querySelector<HTMLElement>('[data-list]')!;
const listToggle = document.querySelector<HTMLButtonElement>('[data-list-toggle]')!;
const reticle = document.querySelector<SVGSVGElement>('[data-reticle]')!;
const reticleOrb = reticle.querySelector<SVGGElement>('[data-reticle-orb]')!;
const reticleTether = reticle.querySelector<SVGLineElement>('[data-reticle-tether]')!;
const reticleAnchor = reticle.querySelector<SVGCircleElement>('[data-reticle-anchor]')!;
const hudRotor = document.querySelector<SVGGElement>('[data-compass-rotor]');
const hudText = document.querySelector<HTMLElement>('[data-hud-text]');

/* Lay each topic along its own arm, oldest nearest the core. */
const byCat = new Map<string, Star[]>();
for (const p of posts) byCat.set(p.c, [...(byCat.get(p.c) || []), p]);
const positions = new Map<string, THREE.Vector3>();
const radii = new Map<string, number>();
const indexOf = new Map(posts.map((p, i) => [p.id, i]));
for (const [cat, items] of byCat) {
  const sorted = [...items].sort((a, b) => a.d.localeCompare(b.d) || a.t.localeCompare(b.t));
  const R = rng(cat.length * 97 + 3);
  sorted.forEach((p, i) => {
    const r = 13 + (sorted.length === 1 ? 0.5 : i / (sorted.length - 1)) * 33;
    const [x, y, z] = armPoint(ARM[cat] ?? 0, r, (R.next() - 0.5) * 3, (R.next() - 0.5) * 0.6);
    positions.set(p.id, new THREE.Vector3(x, y, z));
    radii.set(p.id, r);
  });
}

/* ------------------------------------------------------- constellation graph
 * Derived client-side from the embedded post JSON: consecutive series parts are primary
 * edges; posts sharing >= 2 tags plus up to 2 strongest topic neighbours each are secondary. */
const graphEdges: { a: number; b: number; series: boolean }[] = [];
const edgeKeys = new Set<string>();
const edgeKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const addEdge = (a: number, b: number, series: boolean) => {
  if (a === b) return false;
  const k = edgeKey(a, b);
  if (edgeKeys.has(k)) return false;
  edgeKeys.add(k);
  graphEdges.push({ a, b, series });
  return true;
};

const seriesGroups = new Map<string, { part: number; idx: number }[]>();
posts.forEach((p, i) => {
  const m = p.id.match(/^(.*)-part-(\d+)$/i);
  if (!m) return;
  const group = seriesGroups.get(m[1]) || [];
  group.push({ part: Number(m[2]), idx: i });
  seriesGroups.set(m[1], group);
});
for (const items of seriesGroups.values()) {
  items.sort((a, b) => a.part - b.part);
  for (let i = 1; i < items.length; i++) addEdge(items[i - 1].idx, items[i].idx, true);
}

const tagSets = posts.map((p) => new Set(p.g.map((t) => t.trim().toLowerCase()).filter(Boolean)));
const candidates: { a: number; b: number; shared: number }[] = [];
for (let a = 0; a < posts.length; a++) {
  if (!tagSets[a].size) continue;
  for (let b = a + 1; b < posts.length; b++) {
    if (!tagSets[b].size) continue;
    let shared = 0;
    for (const t of tagSets[a]) if (tagSets[b].has(t)) shared++;
    if (shared > 0) candidates.push({ a, b, shared });
  }
}
candidates.sort((x, y) => y.shared - x.shared || x.a - y.a || x.b - y.b);
const MAX_TOPIC_EDGES = 28;
const topicDeg = new Int16Array(posts.length);
let secondaryEdges = 0;
for (const c of candidates) {
  if (secondaryEdges >= MAX_TOPIC_EDGES || c.shared < 2) break;
  if (addEdge(c.a, c.b, false)) {
    topicDeg[c.a]++;
    topicDeg[c.b]++;
    secondaryEdges++;
  }
}
for (let a = 0; a < posts.length && secondaryEdges < MAX_TOPIC_EDGES; a++) {
  while (topicDeg[a] < 2 && secondaryEdges < MAX_TOPIC_EDGES) {
    let best = -1;
    let bestShared = 0;
    for (const c of candidates) {
      if (c.a !== a && c.b !== a) continue;
      const other = c.a === a ? c.b : c.a;
      if (edgeKeys.has(edgeKey(a, other))) continue;
      if (c.shared > bestShared) {
        best = other;
        bestShared = c.shared;
      }
    }
    if (best < 0) break;
    if (!addEdge(a, best, false)) break;
    topicDeg[a]++;
    topicDeg[best]++;
    secondaryEdges++;
  }
}
const neighbors: number[][] = posts.map(() => []);
for (const e of graphEdges) {
  neighbors[e.a].push(e.b);
  neighbors[e.b].push(e.a);
}

const flatPositions = new Float32Array(posts.length * 3);
const flatColors = new Float32Array(posts.length * 3);
const tmpColor = new THREE.Color();
posts.forEach((p, i) => {
  const v = positions.get(p.id)!;
  flatPositions[i * 3] = v.x;
  flatPositions[i * 3 + 1] = v.y;
  flatPositions[i * 3 + 2] = v.z;
  tmpColor.set(colors[p.c] || '#ffffff');
  flatColors[i * 3] = tmpColor.r;
  flatColors[i * 3 + 1] = tmpColor.g;
  flatColors[i * 3 + 2] = tmpColor.b;
});
const engineEdges: UniverseEdge[] = graphEdges.map((e) => ({ a: e.a, b: e.b, kind: e.series ? 'series' : 'tag' }));

let engine: GalaxyEngine | null = null;
let current: Star | null = null;
let currentIndex = -1;
let hovered: number | null = null;
let lastFocusedMarker: HTMLButtonElement | null = null;
let cardRect: DOMRect | null = null;

const readHashId = () => {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return location.hash.slice(1);
  }
};
function syncHash(id: string | null) {
  const cur = readHashId();
  if (id) {
    if (cur !== id) history.replaceState(null, '', '#' + id);
  } else if (location.hash) {
    history.replaceState(null, '', location.pathname + location.search);
  }
}

/* Markers: invisible 44px hit targets + focus rings + hover labels; WebGL draws the light. */
const markers = posts.map((p, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'star-marker';
  b.style.display = 'none'; // until its star is on screen
  b.style.setProperty('--c', colors[p.c] || '#fff');
  b.setAttribute('aria-label', p.t);
  const label = document.createElement('span');
  label.className = 'star-label';
  label.textContent = p.t;
  b.append(label);
  b.addEventListener('click', () => select(p));
  b.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') setHover(i);
  });
  b.addEventListener('pointerleave', () => setHover(null));
  b.addEventListener('focus', () => {
    if (b.matches(':focus-visible')) setHover(i);
  });
  b.addEventListener('blur', () => setHover(null));
  layer.append(b);
  return { p, b, pos: positions.get(p.id)! };
});
const markerCache = markers.map(() => ({ show: false, vis: true, x: 0, y: 0, z: 0 }));

const hidden = new Set<string>();
const visArray = new Float32Array(posts.length).fill(1);
function applyFilters() {
  for (let i = 0; i < posts.length; i++) visArray[i] = hidden.has(posts[i].c) ? 0 : 1;
  engine?.setUniverseVisibility(visArray);
  if (hovered !== null && hidden.has(posts[hovered].c)) setHover(null);
  if (current && hidden.has(current.c)) select(null, false);
  if (reduced) engine?.renderOnce();
}
document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const k = btn.dataset.filter!;
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    if (on) hidden.delete(k);
    else hidden.add(k);
    applyFilters();
  });
});

function setHover(i: number | null) {
  if (i === hovered) return;
  hovered = i;
  engine?.setUniverseHover(i);
  if (reduced) engine?.renderOnce();
}

function measureCard() {
  cardRect = card.hidden ? null : card.getBoundingClientRect();
}

function setCardContent(p: Star) {
  const cat = card.querySelector<HTMLElement>('[data-card-cat]')!;
  cat.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = 'dot size-1.5';
  dot.style.color = colors[p.c];
  cat.append(dot, document.createTextNode(p.c));
  cat.style.color = colors[p.c];
  card.querySelector('[data-card-title]')!.textContent = p.t;
  card.querySelector('[data-card-summary]')!.textContent = p.s;
  card.querySelector('[data-card-meta]')!.textContent = `${p.d} · ${p.m} min${p.g.length ? ' · #' + p.g.slice(0, 3).join(' #') : ''}`;
  card.querySelector<HTMLAnchorElement>('[data-card-link]')!.href = p.h;
}

function select(p: Star | null, moveFocus = true) {
  const hadCurrent = current !== null;
  if (p) {
    const marker = markers.find((m) => m.p === p)?.b;
    if (marker) lastFocusedMarker = marker;
  }
  current = p;
  currentIndex = p ? (indexOf.get(p.id) ?? -1) : -1;
  markers.forEach((m) => m.b.toggleAttribute('data-selected', m.p === p));
  setHover(null);
  if (!p) {
    card.hidden = true;
    cardRect = null;
    reticle.removeAttribute('data-active');
    engine?.setUniverseFocus(null);
    engine?.focus(null);
    syncHash(null);
    if (reduced) engine?.renderOnce();
    if (hadCurrent && moveFocus && lastFocusedMarker?.isConnected) {
      lastFocusedMarker.focus({ preventScroll: true });
    }
    lastFocusedMarker = null;
    return;
  }
  setCardContent(p);
  card.hidden = false;
  measureCard();
  reticle.style.color = colors[p.c] || '';
  engine?.setUniverseFocus(currentIndex);
  engine?.focus(positions.get(p.id)!, 24);
  syncHash(p.id);
  if (moveFocus) card.querySelector<HTMLButtonElement>('[data-card-close]')?.focus({ preventScroll: true });
  if (reduced) engine?.renderOnce();
}
card.querySelector('[data-card-close]')?.addEventListener('click', () => select(null));

function setList(open: boolean) {
  list.style.display = open ? 'block' : '';
  listToggle.setAttribute('aria-expanded', String(open));
  if (open) list.querySelector<HTMLElement>('a')?.focus();
}
listToggle.addEventListener('click', () => setList(listToggle.getAttribute('aria-expanded') !== 'true'));
document.querySelector('[data-list-close]')?.addEventListener('click', () => {
  setList(false);
  listToggle.focus({ preventScroll: true });
});
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('dialog[open]')) return;
  if (listToggle.getAttribute('aria-expanded') === 'true') {
    setList(false);
    listToggle.focus({ preventScroll: true });
    return;
  }
  if (current) select(null);
});

const syncFromHash = () => {
  const id = readHashId();
  const target = posts.find((p) => p.id === id) || null;
  if (target === current) return;
  select(target, false);
};
addEventListener('hashchange', syncFromHash);
addEventListener('popstate', syncFromHash);

const hasWebgl = webglAvailable();
const viewTrigger = document.querySelector<HTMLButtonElement>('[data-sky-view-trigger]');
if (!hasWebgl) {
  if (viewTrigger) {
    viewTrigger.hidden = true;
    viewTrigger.disabled = true;
  }
  setList(true);
} else {
  const tmp = new THREE.Vector3();
  const projX = new Float32Array(markers.length);
  const projY = new Float32Array(markers.length);
  const projZ = new Int32Array(markers.length);
  const projShow = new Uint8Array(markers.length);
  // Cached: reading layout after the marker writes below would force a reflow every frame.
  let layerWidth = layer.clientWidth;
  let layerHeight = layer.clientHeight;
  new ResizeObserver(([entry]) => {
    layerWidth = entry.contentRect.width;
    layerHeight = entry.contentRect.height;
    if (current) measureCard();
    if (reduced) engine?.renderOnce();
  }).observe(layer);
  new ResizeObserver(() => {
    if (current) measureCard();
  }).observe(card);

  let hudLastText = '';
  let hudLastMode = '';
  let lastRotorDeg = -999;
  let reticleX = -1;
  let reticleY = -1;
  let tetherKey = '';

  const updateReticle = () => {
    if (currentIndex < 0 || projShow[currentIndex] !== 1 || layerWidth < 1024) {
      reticle.removeAttribute('data-active');
      return;
    }
    const x = projX[currentIndex];
    const y = projY[currentIndex];
    if (!cardRect) measureCard();
    if (!cardRect) {
      reticle.removeAttribute('data-active');
      return;
    }
    if (Math.abs(x - reticleX) > 0.25 || Math.abs(y - reticleY) > 0.25) {
      reticleX = x;
      reticleY = y;
      reticleOrb.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    }
    const ax = cardRect.left;
    const ay = Math.min(cardRect.bottom - 36, Math.max(cardRect.top + 36, y));
    const dx = ax - x;
    const dy = ay - y;
    const len = Math.hypot(dx, dy);
    let sx = x;
    let sy = y;
    if (len > 28) {
      sx = x + (dx / len) * 28;
      sy = y + (dy / len) * 28;
    }
    const key = `${sx.toFixed(1)},${sy.toFixed(1)},${ax.toFixed(1)},${ay.toFixed(1)}`;
    if (key !== tetherKey) {
      tetherKey = key;
      reticleTether.setAttribute('x1', sx.toFixed(1));
      reticleTether.setAttribute('y1', sy.toFixed(1));
      reticleTether.setAttribute('x2', ax.toFixed(1));
      reticleTether.setAttribute('y2', ay.toFixed(1));
      reticleAnchor.setAttribute('cx', ax.toFixed(1));
      reticleAnchor.setAttribute('cy', ay.toFixed(1));
    }
    reticle.setAttribute('data-active', '');
  };

  const updateHud = (e: GalaxyEngine) => {
    if (!hudText || !hudRotor) return;
    const az = e.viewAzimuth;
    const el = e.viewElevation;
    const azDeg = ((((az * 180) / Math.PI) % 360) + 360) % 360;
    if (Math.abs(azDeg - lastRotorDeg) > 0.15) {
      lastRotorDeg = azDeg;
      hudRotor.setAttribute('transform', `rotate(${azDeg.toFixed(1)} 16 16)`);
    }
    const active = hovered !== null ? hovered : currentIndex;
    let text: string;
    let mode: string;
    if (active >= 0) {
      const p = posts[active];
      text = `ARM · ${p.c.toUpperCase()} · ${(radii.get(p.id) ?? 0).toFixed(1)} KLY · ${neighbors[active].length} LINKED`;
      mode = `star:${active}`;
    } else {
      const azInt = Math.round(azDeg) % 360;
      const elInt = Math.round((el * 180) / Math.PI);
      text = `AZ ${String(azInt).padStart(3, '0')}° · EL ${String(elInt).padStart(2, '0')}°`;
      mode = 'browse';
    }
    if (text !== hudLastText) {
      const modeChanged = mode !== hudLastMode;
      hudLastText = text;
      hudLastMode = mode;
      hudText.textContent = text;
      if (!reduced && modeChanged) {
        hudText.animate(
          [
            { opacity: 0, transform: 'translateY(2px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 180, easing: 'ease-out' },
        );
      }
    }
  };

  const renderMarkers = (e: GalaxyEngine) => {
    if (isSkyView()) return;
    const narrow = layerWidth < 700;
    const minY = narrow ? 344 : 16;
    const maxY = narrow ? Math.max(minY + 120, layerHeight - 82) : layerHeight - 16;
    const minX = 22;
    const maxX = Math.max(minX + 60, layerWidth - 22);

    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      const s = e.project(m.pos, tmp);
      const onScreen = s.visible;
      projShow[i] = onScreen ? 1 : 0;
      if (!onScreen) continue;
      projX[i] = narrow ? Math.min(maxX, Math.max(minX, s.x)) : s.x;
      projY[i] = narrow ? Math.min(maxY, Math.max(minY, s.y)) : s.y;
      projZ[i] = 1000 - Math.round(s.depth);
    }

    // On narrow mobile screens, gently separate colliding star markers so every 44px touch circle stays clear of its neighbours.
    if (narrow) {
      const minDist = 44;
      const minDistSq = minDist * minDist;
      for (let pass = 0; pass < 10; pass++) {
        for (let i = 0; i < markers.length; i++) {
          if (!projShow[i] || hidden.has(markers[i].p.c)) continue;
          for (let j = i + 1; j < markers.length; j++) {
            if (!projShow[j] || hidden.has(markers[j].p.c)) continue;
            let dx = projX[j] - projX[i];
            let dy = projY[j] - projY[i];
            const d2 = dx * dx + dy * dy;
            if (d2 >= minDistSq) continue;
            const d = Math.sqrt(d2) || 0.01;
            const push = (minDist - d) * 0.52;
            dx = (dx / d) * push;
            dy = (dy / d) * push;
            projX[i] = Math.min(maxX, Math.max(minX, projX[i] - dx));
            projY[i] = Math.min(maxY, Math.max(minY, projY[i] - dy));
            projX[j] = Math.min(maxX, Math.max(minX, projX[j] + dx));
            projY[j] = Math.min(maxY, Math.max(minY, projY[j] + dy));
          }
        }
      }
    }

    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      const c = markerCache[i];
      const onScreen = projShow[i] === 1;
      if (onScreen !== c.show) {
        c.show = onScreen;
        m.b.style.display = onScreen ? '' : 'none';
      }
      const visCat = !hidden.has(m.p.c);
      if (visCat !== c.vis) {
        c.vis = visCat;
        m.b.style.opacity = visCat ? '1' : '0';
        m.b.style.pointerEvents = visCat ? '' : 'none';
        m.b.toggleAttribute('data-filtered', !visCat);
        if (visCat) m.b.removeAttribute('tabindex');
        else m.b.tabIndex = -1;
      }
      if (!onScreen) continue;
      const x = projX[i];
      const y = projY[i];
      const z = projZ[i];
      if (Math.abs(x - c.x) >= 0.25 || Math.abs(y - c.y) >= 0.25 || z !== c.z) {
        c.x = x;
        c.y = y;
        c.z = z;
        m.b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        m.b.style.zIndex = String(z);
      }
    }

    updateReticle();
    updateHud(e);
  };

  const startUniverse = () => {
    engine = new GalaxyEngine(canvas, {
      poses: [{ target: [0, 0, 0], dist: isMobile ? 138 : 105, azimuth: 0.3, elevation: 0.95, shiftY: isMobile ? 0.22 : 0 }],
      quality: reduced || isMobile ? 'low' : 'auto',
      reducedMotion: reduced,
      interactive: !reduced,
      zoom: !reduced,
      spin: 0.015,
      planets: 'universe',
      explorers: 'universe',
      mist: 'universe',
      shootingStar: false,
      universe: {
        positions: flatPositions,
        colors: flatColors,
        edges: engineEdges,
        reducedMotion: reduced,
      },
      onFrame: (e) => renderMarkers(e),
    });
    engine.setUniverseVisibility(visArray);
    if (isSkyView()) {
      engine.setSkyView(true);
      if (!reduced) engine.setZoomEnabled(true);
    }
    // Deep link: /universe.html#ctf/writeup-x (or a hash selection that landed before boot).
    const fromHash = readHashId();
    const target = posts.find((p) => p.id === fromHash);
    if (target && target !== current) {
      setTimeout(() => select(target, false), 600);
    } else if (current && currentIndex >= 0) {
      engine.setUniverseFocus(currentIndex);
      engine.focus(positions.get(current.id)!, 24);
    }
    canvas.style.opacity = '1';
    if (reduced) {
      engine.renderOnce();
    } else {
      engine.start();
    }
  };

  document.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!engine) return;
      const z = b.dataset.zoom;
      if (z === 'in') engine.zoomBy(0.75);
      else if (z === 'out') engine.zoomBy(1.33);
      else {
        engine.resetView();
        select(null);
      }
      if (reduced) engine.renderOnce();
    }),
  );
  if (reduced) {
    let resizeRaf = 0;
    addEventListener(
      'resize',
      () => {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = 0;
          engine?.renderOnce();
        });
      },
      { passive: true },
    );
  }
  addEventListener('pagehide', (event) => {
    if (event.persisted) {
      engine?.stop();
    } else {
      engine?.dispose();
      engine = null;
    }
  });
  addEventListener('pageshow', (event) => {
    if (event.persisted && engine && !reduced) engine.start();
  });

  initSkyView({
    page: 'universe',
    reduced,
    interactive: !reduced,
    onEnter() {
      if (listToggle.getAttribute('aria-expanded') === 'true') setList(false);
      setHover(null);
      if (engine) {
        engine.setSkyView(true);
        if (!reduced) engine.setZoomEnabled(true);
        else engine.renderOnce();
      }
    },
    onExit() {
      if (!engine) return;
      engine.setSkyView(false);
      if (current) measureCard();
      if (reduced) engine.renderOnce();
      else renderMarkers(engine);
    },
    onWheelZoom(deltaY) {
      engine?.zoomBy(Math.exp(deltaY * 0.0012));
    },
  });

  requestAnimationFrame(startUniverse);
}
