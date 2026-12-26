/* Homepage: scroll-driven flight through the galaxy. */
import type { GalaxyEngine, Pose } from './galaxy/engine';
import type Lenis from 'lenis';
import { initMobileSky, type MobileSkyController } from './mobile-sky';
import { initSkyView, isSkyView } from './sky-view';

// One camera pose per chapter (data-chapter sections, in order).
const POSES: Pose[] = [
  { target: [0, 0, 0], dist: 112, azimuth: 0.35, elevation: 0.62, shift: 0.22 }, // hello — the whole spiral
  { target: [0, 0, 0], dist: 84, azimuth: 1.1, elevation: 1.05, shift: -0.22 }, // latest — tilt toward face-on
  { target: [14, 0, 9], dist: 40, azimuth: 1.7, elevation: 0.42, shift: 0.2 }, // building — close to an arm
  { target: [0, 0, 0], dist: 30, azimuth: 2.35, elevation: 0.0, shift: 0 }, // writeups — inside the disk, the band
  { target: [0, 0, 0], dist: 22, azimuth: 3.1, elevation: 0.36, shift: -0.18 }, // learning — the bulge
  { target: [0, 0, 0], dist: 175, azimuth: 3.7, elevation: 1.28, shift: 0 }, // now — far out
];
const PORTRAIT_POSE: Pose = { target: [0, 0, 0], dist: 126, azimuth: 0.35, elevation: 0.62, shift: 0, shiftY: 0.18 };

const params = new URLSearchParams(location.search);
const posterMode = params.has('poster'); // scripts/render-poster.cjs
const posterVariant = params.get('variant');
const reduced = posterMode || matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobileSky = !posterMode && (window.innerWidth < 700 || (matchMedia('(pointer: coarse)').matches && window.innerWidth < 820));
const canvas = document.querySelector<HTMLCanvasElement>('[data-galaxy]');
const mobileSkyCanvas = document.querySelector<HTMLCanvasElement>('[data-mobile-sky]');
const posterImg = document.querySelector<HTMLElement>('[data-poster]');
const sections = [...document.querySelectorAll<HTMLElement>('[data-chapter]')];
const rail = [...document.querySelectorAll<HTMLElement>('[data-rail]')];
const hud = document.querySelector<HTMLElement>('[data-hud]');
const hudChapter = document.querySelector<HTMLElement>('[data-hud-chapter]');
const hudLabel = document.querySelector<HTMLElement>('[data-hud-label]');
const hudDistance = document.querySelector<HTMLElement>('[data-hud-distance]');
const hudHint = document.querySelector<HTMLElement>('[data-hud-hint]');
const labels = rail.map((r) => r.getAttribute('aria-label') || '');

/* Cached chapter geometry — measured outside the scroll/rAF hot path. */
let viewHeight = innerHeight;
let docHeight = document.documentElement.scrollHeight;
let chapterTops: number[] = [];
let chapterHeights: number[] = [];

function measureChapters() {
  viewHeight = innerHeight;
  docHeight = document.documentElement.scrollHeight;
  chapterTops.length = sections.length;
  chapterHeights.length = sections.length;
  const y = window.scrollY;
  for (let i = 0; i < sections.length; i++) {
    const r = sections[i].getBoundingClientRect();
    chapterTops[i] = r.top + y;
    chapterHeights[i] = r.height;
  }
}

/** Chapter i holds its pose for most of its height, then eases into i+1 near the end. */
function scrollProgress(): number {
  const mid = viewHeight * 0.55;
  const y = window.scrollY;
  let p = 0;
  for (let i = 0; i < sections.length; i++) {
    const top = chapterTops[i] - y;
    if (top <= mid) {
      const height = chapterHeights[i] || 1;
      const f = Math.min(1, Math.max(0, (mid - top) / height));
      const t = Math.min(1, Math.max(0, (f - 0.55) / 0.45));
      p = i + (i < sections.length - 1 ? t : 0);
    }
  }
  return p;
}

let lastChapter = -1;
function updateChrome(p: number) {
  const i = Math.min(sections.length - 1, Math.round(p));
  if (i !== lastChapter) {
    lastChapter = i;
    rail.forEach((r, k) => {
      r.toggleAttribute('data-active', k === i);
      if (k === i) r.setAttribute('aria-current', 'location');
      else r.removeAttribute('aria-current');
    });
    if (hudChapter) hudChapter.textContent = String(i + 1).padStart(2, '0');
    if (hudLabel) hudLabel.textContent = labels[i] || '';
    if (hudHint) hudHint.style.opacity = i === 0 ? '1' : '0';
  }
}

let lastFaded: boolean | null = null;
function updateHudFade() {
  if (!hud) return;
  const faded = window.scrollY + viewHeight >= docHeight - 240;
  if (faded !== lastFaded) {
    lastFaded = faded;
    hud.dataset.hudFaded = faded ? 'true' : 'false';
  }
}

/* ---------------------------------------------------------------- lifecycle */

let disposed = false;
let engine: GalaxyEngine | null = null;
let mobileSky: MobileSkyController | null = null;
let lenis: Lenis | null = null;
let lastLyText = '';

async function bootWebGL() {
  if (!canvas) return;
  let mod: typeof import('./galaxy/engine');
  try {
    mod = await import('./galaxy/engine');
  } catch (err) {
    console.warn('Galaxy unavailable, keeping the poster.', err);
    return;
  }
  if (disposed) return;
  const { GalaxyEngine: Engine, webglAvailable } = mod;
  if (!webglAvailable()) return; // the poster stays
  let instance: GalaxyEngine;
  const portraitPoster = posterMode && posterVariant === 'mobile';
  try {
    instance = new Engine(canvas, {
      poses: portraitPoster ? [PORTRAIT_POSE] : POSES,
      quality: posterMode ? 'high' : 'auto',
      preserveDrawingBuffer: posterMode,
      reducedMotion: reduced,
      interactive: true,
      spin: 0.040,
      planets: 'home',
      explorers: portraitPoster ? 'none' : 'home',
      mist: portraitPoster ? 'portrait' : 'home',
      shootingStar: !posterMode,
      onFrame: (e) => {
        const ly = Math.round((e.camera.position.length() * 1000) / 100) * 100;
        if (!Number.isFinite(ly) || ly <= 0) return;
        const text = ly.toLocaleString('en-US');
        if (hudDistance && text !== lastLyText) {
          lastLyText = text;
          hudDistance.textContent = text;
        }
        if (hud && hud.dataset.hudReady !== 'true') hud.dataset.hudReady = 'true';
      },
    });
  } catch (err) {
    console.warn('Galaxy unavailable, keeping the poster.', err);
    return;
  }
  engine = instance;
  instance.progress = posterMode ? Number(new URLSearchParams(location.search).get('pose') || 0) : scrollProgress();
  if (!posterMode && isSkyView()) {
    instance.progress = scrollProgress();
    instance.setSkyView(true);
    instance.setZoomEnabled(true);
  }
  instance.renderOnce();
  if (posterMode) {
    for (let i = 0; i < 4; i++) instance.renderOnce();
    canvas.style.transition = 'none';
    canvas.style.opacity = '1';
    (window as any).__posterReady = true;
    return;
  }
  canvas.style.opacity = '1';
  if (posterImg) setTimeout(() => { posterImg.style.opacity = '0'; }, 400);
  instance.start();
}

async function boot() {
  if (disposed) return;
  if (posterMode) {
    // scripts/render-poster.cjs always boots high-tier WebGL.
    await bootWebGL();
    return;
  }
  if (reduced) {
    // No Three.js, no Lenis: a static ethereal sky repaint only.
    if (isMobileSky && mobileSkyCanvas) {
      mobileSky = initMobileSky(mobileSkyCanvas, { reduced: true });
      if (isSkyView()) mobileSky.setScrollOverride(skyScrollY0);
    }
    return;
  }
  if (isMobileSky) {
    // Mobile: lightweight Canvas 2D starlight over the portrait poster, native touch scrolling.
    if (mobileSkyCanvas) {
      mobileSky = initMobileSky(mobileSkyCanvas, { reduced: false });
      if (isSkyView()) mobileSky.setScrollOverride(skyScrollY0);
    }
    return;
  }
  await bootWebGL();
}

/* Single desktop rAF loop: drives Lenis + engine.progress, paused when hidden. */
const desktopLoop = !posterMode && !reduced && !isMobileSky;
let scrollRaf = 0;

function tick(time: number) {
  scrollRaf = 0;
  if (disposed || document.hidden || !desktopLoop) return;
  if (!isSkyView()) {
    lenis?.raf(time);
    if (engine) engine.progress = scrollProgress();
  }
  scrollRaf = requestAnimationFrame(tick);
}

function startLoop() {
  if (scrollRaf || disposed || document.hidden || !desktopLoop) return;
  scrollRaf = requestAnimationFrame(tick);
}

function onLoopVisibility() {
  if (document.hidden) {
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
  } else {
    startLoop();
  }
}

if (desktopLoop) {
  void (async () => {
    try {
      const { default: LenisCtor } = await import('lenis');
      if (disposed || !desktopLoop) return;
      lenis = new LenisCtor({ duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4), anchors: { offset: 0 } });
      if (isSkyView()) lenis.stop();
    } catch (err) {
      console.warn('Smooth scroll unavailable.', err);
    }
  })();
  startLoop();
  document.addEventListener('visibilitychange', onLoopVisibility);
}

/* ---------------------------------------------------------------- listeners */

let measureRaf = 0;
const onResize = () => {
  if (measureRaf) return;
  measureRaf = requestAnimationFrame(() => {
    measureRaf = 0;
    measureChapters();
    updateChrome(scrollProgress());
    updateHudFade();
  });
};
const onScroll = () => {
  updateChrome(scrollProgress());
  updateHudFade();
};
const onLoad = () => {
  measureChapters();
  onScroll();
};
const onPageHide = (event: PageTransitionEvent) => {
  if (event.persisted) {
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
    engine?.stop();
    return;
  }
  disposed = true;
  if (scrollRaf) cancelAnimationFrame(scrollRaf);
  scrollRaf = 0;
  if (measureRaf) cancelAnimationFrame(measureRaf);
  measureRaf = 0;
  removeEventListener('resize', onResize);
  removeEventListener('scroll', onScroll);
  removeEventListener('load', onLoad);
  document.removeEventListener('visibilitychange', onLoopVisibility);
  lenis?.destroy();
  lenis = null;
  engine?.dispose();
  engine = null;
  mobileSky?.dispose();
  mobileSky = null;
};
const onPageShow = (event: PageTransitionEvent) => {
  if (!event.persisted || disposed) return;
  measureChapters();
  onScroll();
  if (desktopLoop) {
    startLoop();
    engine?.start();
  }
};

initSkyView({
  page: 'home',
  reduced,
  interactive: () => Boolean(engine) && !reduced && !isMobileSky,
  onEnter(scrollY0) {
    lenis?.stop();
    if (engine) {
      engine.progress = scrollProgress();
      engine.setSkyView(true);
      engine.setZoomEnabled(true);
    }
    mobileSky?.setScrollOverride(scrollY0);
  },
  onExit() {
    engine?.setZoomEnabled(false);
    engine?.setSkyView(false);
    engine?.resetViewSmooth();
    if (engine) engine.progress = scrollProgress();
    mobileSky?.setScrollOverride(null);
    lenis?.start();
    updateChrome(scrollProgress());
    updateHudFade();
  },
  onWheelZoom(deltaY) {
    engine?.zoomBy(Math.exp(deltaY * 0.0012));
  },
});

measureChapters();
addEventListener('resize', onResize, { passive: true });
addEventListener('scroll', onScroll, { passive: true });
addEventListener('load', onLoad);
addEventListener('pagehide', onPageHide);
addEventListener('pageshow', onPageShow);
onScroll();
if (document.fonts?.ready) {
  void document.fonts.ready.then(() => {
    if (disposed) return;
    measureChapters();
    onScroll();
  });
}

// Wait for first paint so the hero text renders cleanly before starting canvas/GPU work.
if (posterMode) {
  void boot();
} else if ('requestIdleCallback' in window) {
  (window as any).requestIdleCallback(() => void boot(), { timeout: isMobileSky ? 1600 : 600 });
} else {
  setTimeout(() => void boot(), isMobileSky ? 450 : 200);
}
