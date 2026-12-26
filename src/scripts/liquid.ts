/* Liquid Glass nav (>= 1024px): refraction maps, and the lens that follows a press or drag.
   Without this script the nav is plain links on frosted glass. */

const DRAG_START = 6; // px of travel that turns a press into a drag
const TOLERANCE = 28; // px above/below the nav where a drag may still be released

const nav = document.querySelector<HTMLElement>('.lg-nav');
const lens = nav?.querySelector<HTMLElement>('.lg-lens');

/** Rounded-rect glass: convex squircle bezel + Snell refraction, optional centre magnification. */
function glassMap(w: number, h: number, { bezel, thickness, zoom = 1 }: { bezel: number; thickness: number; zoom?: number }) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const vx = new Float32Array(w * h);
  const vy = new Float32Array(w * h);
  const r = Math.min(w, h) / 2;
  const height = (t: number) => Math.pow(1 - Math.pow(1 - t, 4), 0.25);
  const bend = (t: number) => {
    const slope = ((height(Math.min(1, t + 0.002)) - height(Math.max(0.001, t - 0.002))) / 0.004) * (thickness / bezel);
    const i = Math.atan(slope);
    return height(t) * thickness * Math.tan(i - Math.asin(Math.sin(i) / 1.5));
  };
  let max = 0.001;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2;
      const py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r);
      const qy = Math.abs(py) - (h / 2 - r);
      // Inward distance from the edge, and the outward normal.
      const corner = qx > 0 && qy > 0;
      const l = corner ? Math.hypot(qx, qy) : Math.max(qx, qy);
      const d = r - l;
      if (d <= 0) continue;
      const nx = (corner ? qx / l : qx > qy ? 1 : 0) * Math.sign(px);
      const ny = (corner ? qy / l : qx > qy ? 0 : 1) * Math.sign(py);
      const m = d < bezel ? bend(Math.max(0.02, d / bezel)) : 0;
      const k = y * w + x;
      vx[k] = -nx * m - px * (1 - 1 / zoom); // convex glass pulls samples inward
      vy[k] = -ny * m - py * (1 - 1 / zoom);
      max = Math.max(max, Math.abs(vx[k]), Math.abs(vy[k]));
    }
  }
  for (let k = 0; k < w * h; k++) {
    img.data.set([128 + (vx[k] / max) * 127, 128 + (vy[k] / max) * 127, 128, 255], k * 4);
  }
  ctx.putImageData(img, 0, 0);
  // feDisplacementMap offsets by scale * (channel - 0.5), so full range needs scale = 2 * max.
  return { url: canvas.toDataURL(), scale: 2 * max };
}

async function applyMap(id: string, w: number, h: number, optics: Parameters<typeof glassMap>[2]) {
  const map = glassMap(Math.round(w), Math.round(h), optics);
  const preload = new Image();
  preload.src = map.url;
  await preload.decode();
  const filter = document.getElementById(id)!;
  const image = filter.querySelector('feImage')!;
  for (const el of [filter, image]) {
    el.setAttribute('width', String(w));
    el.setAttribute('height', String(h));
  }
  image.setAttribute('href', map.url);
  filter.querySelectorAll<SVGElement>('feDisplacementMap').forEach((el) => {
    el.setAttribute('scale', String(map.scale * Number(el.dataset.ca || 1)));
  });
}

function initLiquid(nav: HTMLElement, lens: HTMLElement) {
  const links = [...nav.querySelectorAll('a')];
  const current = links.find((a) => a.hasAttribute('aria-current'));

  const wide = matchMedia('(min-width: 64rem)');
  const calm = [
    '(prefers-reduced-motion: reduce)',
    '(prefers-reduced-transparency: reduce)',
    '(prefers-contrast: more)',
    '(forced-colors: active)',
  ].map((q) => matchMedia(q));
  // @supports cannot be trusted: Safari and Firefox parse url() here and then paint nothing.
  const { userAgentData } = navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } };
  const canRefract = !!userAgentData?.brands.some((b) => b.brand === 'Chromium');

  let enabled = false;
  let size = '';
  let mapped = false;
  let lensW = 0;

  /** Fit the lens and redraw the maps, only when the nav really changed size. */
  async function fit() {
    const { width, height } = nav.getBoundingClientRect();
    const next = `${width}x${height}`;
    if (!enabled || !width || next === size) return;
    size = next;
    lensW = Math.round(Math.max(...links.map((a) => a.offsetWidth)) * 1.3);
    const lensH = Math.round(height * 1.2);
    Object.assign(lens.style, { width: `${lensW}px`, height: `${lensH}px`, top: `${(height - lensH) / 2}px` });
    if (!canRefract) return;
    await Promise.all([
      applyMap('lg-nav-filter', width, height, { bezel: 20, thickness: 30 }),
      applyMap('lg-lens-filter', lensW, lensH, { bezel: 22, thickness: 22, zoom: 1.12 }),
    ]);
    mapped = true;
    nav.toggleAttribute('data-refract', enabled);
  }

  /* Spring: the lens follows its target and stretches with speed. */
  let x = 0;
  let vx = 0;
  let tx = 0;
  let p = 0; // how far the lens has formed, 0..1
  let vp = 0;
  let tp = 0;
  let raf = 0;
  let last = 0;
  let press: { id: number; x: number; y: number; dragged: boolean } | null = null;
  let swallowCtrl: AbortController | null = null;

  function step(now: number) {
    const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
    last = now;
    vx += (420 * (tx - x) - 32 * vx) * dt;
    x += vx * dt;
    vp += (520 * (tp - p) - 34 * vp) * dt;
    p += vp * dt;
    const stretch = Math.min(0.2, Math.abs(vx) / 3500);
    const base = 0.78 + 0.22 * p;
    lens.style.transform = `translateX(${x - lensW / 2}px) scale(${base * (1 + stretch)}, ${base * (1 - stretch / 2)})`;
    lens.style.opacity = String(Math.max(0, Math.min(1, p * 1.6)));

    const arrived = Math.abs(tx - x) < 0.5 && Math.abs(vx) < 8;
    if (arrived && !press) {
      tp = 0; // let the lens melt away
      if (p < 0.01) return rest();
    } else if (arrived && Math.abs(tp - p) < 0.005 && Math.abs(vp) < 0.05) {
      // Held still under the pointer: stay visible, stop working.
      raf = 0;
      lens.style.willChange = '';
      return;
    }
    raf = requestAnimationFrame(step);
  }
  function wake() {
    nav.setAttribute('data-lens', '');
    if (raf) return;
    lens.style.willChange = 'transform';
    last = performance.now();
    raf = requestAnimationFrame(step);
  }
  function rest() {
    cancelAnimationFrame(raf);
    raf = 0;
    x = vx = p = vp = tp = 0;
    if (press) {
      try {
        if (nav.hasPointerCapture?.(press.id)) nav.releasePointerCapture(press.id);
      } catch {
        /* capture may already be released */
      }
    }
    press = null;
    nav.removeAttribute('data-lens');
    lens.style.transform = '';
    lens.style.opacity = '';
    lens.style.willChange = '';
    if (swallowCtrl) {
      swallowCtrl.abort();
      swallowCtrl = null;
    }
    if (swallowTimer) {
      window.clearTimeout(swallowTimer);
      swallowTimer = 0;
    }
  }

  const centre = (a: HTMLElement) => a.offsetLeft + a.offsetWidth / 2;
  const localX = (e: PointerEvent) => {
    const at = e.clientX - nav.getBoundingClientRect().left;
    return Math.max(centre(links[0]), Math.min(centre(links[links.length - 1]), at));
  };
  // Distance to a link's box, not its centre: the links differ in width.
  const gap = (a: HTMLElement, at: number) => Math.abs(centre(a) - at) - a.offsetWidth / 2;
  const nearest = (at: number) => links.reduce((a, b) => (gap(b, at) < gap(a, at) ? b : a));

  function cancel() {
    press = null;
    if (current) tx = centre(current);
    else {
      tx = x;
      vx = 0;
    }
    wake();
  }

  let swallowTimer = 0;
  /** Eat the click that ends a drag, and no later one. Touch browsers may send it in a later task. */
  function swallowClick() {
    if (swallowCtrl) swallowCtrl.abort();
    if (swallowTimer) {
      window.clearTimeout(swallowTimer);
      swallowTimer = 0;
    }
    const done = new AbortController();
    swallowCtrl = done;
    const clear = () => {
      done.abort();
      if (swallowCtrl === done) swallowCtrl = null;
      if (swallowTimer) {
        window.clearTimeout(swallowTimer);
        swallowTimer = 0;
      }
    };
    const once = { capture: true, signal: done.signal };
    addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        clear();
      },
      once,
    );
    addEventListener('pointerdown', clear, once);
    swallowTimer = window.setTimeout(clear, 400);
  }

  nav.addEventListener('pointerdown', (e) => {
    if (!enabled || !size || press || !e.isPrimary || e.button !== 0) return;
    if (document.documentElement.hasAttribute('data-sky-view')) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false };
    if (!raf) x = current ? centre(current) : localX(e);
    tx = localX(e);
    tp = 1;
    wake();
  });
  addEventListener('pointermove', (e) => {
    if (press?.id !== e.pointerId) return;
    if (!press.dragged) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) <= DRAG_START) return;
      press.dragged = true;
      nav.setPointerCapture(e.pointerId);
    }
    tx = localX(e);
    wake();
  });
  addEventListener('pointerup', (e) => {
    if (press?.id !== e.pointerId) return;
    if (!press.dragged) {
      // A plain click: the link navigates by itself.
      press = null;
      tx = centre(nearest(localX(e)));
      return wake();
    }
    swallowClick();
    const box = nav.getBoundingClientRect();
    const inside =
      e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top - TOLERANCE && e.clientY <= box.bottom + TOLERANCE;
    if (!inside) return cancel();
    const link = nearest(localX(e));
    press = null;
    if (document.documentElement.hasAttribute('data-sky-view')) return;
    tx = centre(link);
    wake();
    if (link.pathname !== location.pathname) location.assign(link.href);
  });
  addEventListener('pointercancel', (e) => {
    if (press?.id === e.pointerId) cancel();
  });
  document.addEventListener('visibilitychange', () => document.hidden && rest());
  addEventListener('pageshow', (e) => e.persisted && rest());

  function sync() {
    enabled =
      wide.matches &&
      !calm.some((q) => q.matches) &&
      !document.documentElement.hasAttribute('data-sky-view');
    if (enabled) {
      nav.toggleAttribute('data-refract', mapped);
      void fit();
    } else {
      rest();
      nav.removeAttribute('data-refract');
    }
  }
  for (const q of [wide, ...calm]) q.addEventListener('change', sync);
  window.addEventListener('skyviewchange', sync);
  let timer = 0;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void fit(), 120);
  }).observe(nav);
  sync();
}

if (nav && lens) {
  const start = () => ('requestIdleCallback' in window ? requestIdleCallback(() => initLiquid(nav, lens), { timeout: 1000 }) : setTimeout(() => initLiquid(nav, lens), 200));
  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });
}
