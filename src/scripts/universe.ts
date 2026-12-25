/* Universe map: posts as labelled stars on the galaxy's arms. */
import * as THREE from 'three';
import { GalaxyEngine, webglAvailable } from './galaxy/engine';
import { armPoint, rng } from './galaxy/model';
import { createStarDots, type Dot } from './star-dots';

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

/* Lay each topic along its own arm, oldest nearest the core. */
const byCat = new Map<string, Star[]>();
for (const p of posts) byCat.set(p.c, [...(byCat.get(p.c) || []), p]);
const positions = new Map<string, THREE.Vector3>();
for (const [cat, items] of byCat) {
  const sorted = [...items].sort((a, b) => a.d.localeCompare(b.d) || a.t.localeCompare(b.t));
  const R = rng(cat.length * 97 + 3);
  sorted.forEach((p, i) => {
    const r = 13 + (sorted.length === 1 ? 0.5 : i / (sorted.length - 1)) * 33;
    const [x, y, z] = armPoint(ARM[cat] ?? 0, r, (R.next() - 0.5) * 3, (R.next() - 0.5) * 0.6);
    positions.set(p.id, new THREE.Vector3(x, y, z));
  });
}

let engine: GalaxyEngine | null = null;
let current: Star | null = null;
let lastFocusedMarker: HTMLButtonElement | null = null;

/* Markers */
const markers = posts.map((p) => {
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
  layer.append(b);
  return { p, b, pos: positions.get(p.id)! };
});
const markerCache = markers.map(() => ({ show: false, x: 0, y: 0, z: 0 }));

const hidden = new Set<string>();
document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const k = btn.dataset.filter!;
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    on ? hidden.delete(k) : hidden.add(k);
    if (reduced) engine?.renderOnce();
  });
});

function select(p: Star | null, moveFocus = true) {
  const hadCurrent = current !== null;
  if (p) {
    const marker = markers.find((m) => m.p === p)?.b;
    if (marker) lastFocusedMarker = marker;
  }
  current = p;
  markers.forEach((m) => m.b.toggleAttribute('data-selected', m.p === p));
  if (!p) {
    card.hidden = true;
    engine?.focus(null);
    if (reduced) engine?.renderOnce();
    if (hadCurrent && moveFocus && lastFocusedMarker?.isConnected) {
      lastFocusedMarker.focus({ preventScroll: true });
    }
    lastFocusedMarker = null;
    return;
  }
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
  card.hidden = false;
  if (moveFocus) card.querySelector<HTMLButtonElement>('[data-card-close]')?.focus({ preventScroll: true });
  engine?.focus(positions.get(p.id)!, 24);
  if (reduced) engine?.renderOnce();
}
card.querySelector('[data-card-close]')?.addEventListener('click', () => select(null));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && current && !list.offsetParent) select(null);
});

function setList(open: boolean) {
  list.style.display = open ? 'block' : '';
  listToggle.setAttribute('aria-expanded', String(open));
  if (open) list.querySelector<HTMLElement>('a')?.focus();
}
listToggle.addEventListener('click', () => setList(listToggle.getAttribute('aria-expanded') !== 'true'));
document.querySelector('[data-list-close]')?.addEventListener('click', () => {
  setList(false);
  listToggle.focus();
});

if (!webglAvailable()) {
  setList(true);
} else {
  const tmp = new THREE.Vector3();
  const projX = new Float32Array(markers.length);
  const projY = new Float32Array(markers.length);
  const projScale = new Float32Array(markers.length);
  const projZ = new Int32Array(markers.length);
  const projShow = new Uint8Array(markers.length);

  const paintDots = createStarDots(document.querySelector<HTMLCanvasElement>('[data-dots]')!, !isMobile);
  const dots: Dot[] = markers.map((m) => ({ x: 0, y: 0, scale: 1, color: colors[m.p.c] || '#ffffff' }));
  const byDepth = markers.map((_, i) => i);
  const shownDots: Dot[] = [];
  // Cached: reading layout after the marker writes below would force a reflow every frame.
  let layerWidth = layer.clientWidth;
  let layerHeight = layer.clientHeight;
  new ResizeObserver(([entry]) => {
    layerWidth = entry.contentRect.width;
    layerHeight = entry.contentRect.height;
    if (reduced) engine?.renderOnce();
  }).observe(layer);

  const renderMarkers = (e: GalaxyEngine) => {
    const narrow = window.innerWidth < 700;
    const minY = narrow ? 344 : 16;
    const maxY = narrow ? Math.max(minY + 120, window.innerHeight - 82) : window.innerHeight - 16;
    const minX = 22;
    const maxX = Math.max(minX + 60, window.innerWidth - 22);

    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      const s = e.project(m.pos, tmp);
      const show = s.visible && !hidden.has(m.p.c);
      projShow[i] = show ? 1 : 0;
      if (!show) continue;
      const near = Math.max(0, Math.min(1, 1 - (s.depth - 20) / 140));
      projX[i] = narrow ? Math.min(maxX, Math.max(minX, s.x)) : s.x;
      projY[i] = narrow ? Math.min(maxY, Math.max(minY, s.y)) : s.y;
      projScale[i] = 0.75 + near * 0.5;
      projZ[i] = 1000 - Math.round(s.depth);
    }

    // On narrow mobile screens, gently separate colliding star markers so every 44px touch circle stays clear of its neighbours.
    if (narrow) {
      const minDist = 44;
      const minDistSq = minDist * minDist;
      for (let pass = 0; pass < 10; pass++) {
        for (let i = 0; i < markers.length; i++) {
          if (!projShow[i]) continue;
          for (let j = i + 1; j < markers.length; j++) {
            if (!projShow[j]) continue;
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
      const show = projShow[i] === 1;
      if (show !== c.show) {
        c.show = show;
        m.b.style.display = show ? '' : 'none';
      }
      if (!show) continue;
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

    byDepth.sort((a, b) => projZ[a] - projZ[b]);
    shownDots.length = 0;
    for (const i of byDepth) {
      if (!projShow[i]) continue;
      const d = dots[i];
      d.x = projX[i];
      d.y = projY[i];
      d.scale = projScale[i];
      shownDots.push(d);
    }
    paintDots(shownDots, layerWidth, layerHeight);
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
      onFrame: (e) => renderMarkers(e),
    });
    canvas.style.opacity = '1';
    if (reduced) {
      engine.renderOnce();
    } else {
      engine.start();
    }
    // Deep link: /universe.html#ctf/writeup-x
    const fromHash = decodeURIComponent(location.hash.slice(1));
    const target = posts.find((p) => p.id === fromHash);
    if (target) setTimeout(() => select(target, false), 600);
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

  requestAnimationFrame(startUniverse);
}
