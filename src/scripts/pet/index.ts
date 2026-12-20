import { isPetId, nextPetId, PET_CATALOG } from './catalog';
import { clamp, PixelPetEngine, randomRange } from './engine';
import type {
  Bounds,
  EngineSnapshot,
  PetId,
  PetPrefs,
  SpriteSlot,
} from './types';

const STORAGE_KEY = 'nhan_atlas_pet_v1';

interface PetAssetCache {
  ready: Promise<void>;
  images: HTMLImageElement[];
  full: boolean;
}

function loadPrefs(): PetPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: true, petId: 'fox' };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { enabled: true, petId: 'fox' };
    const record = parsed as Record<string, unknown>;
    const prefs: PetPrefs = {
      enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
      petId: isPetId(record.petId) ? record.petId : 'fox',
    };
    if (
      typeof record.x === 'number' &&
      Number.isFinite(record.x) &&
      typeof record.y === 'number' &&
      Number.isFinite(record.y)
    ) {
      prefs.x = record.x;
      prefs.y = record.y;
    }
    return prefs;
  } catch {
    return { enabled: true, petId: 'fox' };
  }
}

function bootPet(): void {
  if (new URLSearchParams(window.location.search).has('poster')) {
    document
      .querySelectorAll<HTMLElement>(
        '[data-pet-root], [data-pet-dock], [data-pet-header-trigger], [data-pet-popover]',
      )
      .forEach((el) => {
        el.hidden = true;
        el.setAttribute('aria-hidden', 'true');
        el.style.display = 'none';
      });
    return;
  }

  const rootQuery = document.querySelector<HTMLElement>('[data-pet-root]');
  const actorQuery = document.querySelector<HTMLElement>('[data-pet-actor]');
  const flip = document.querySelector<HTMLElement>('[data-pet-flip]');
  const motion = document.querySelector<HTMLElement>('[data-pet-motion]');
  const spriteQuery = document.querySelector<HTMLImageElement>('[data-pet-sprite]');
  const zzz = document.querySelector<HTMLElement>('[data-pet-zzz]');
  const star = document.querySelector<HTMLElement>('[data-pet-star]');
  const fx = document.querySelector<HTMLElement>('[data-pet-fx]');
  const dock = document.querySelector<HTMLElement>('[data-pet-dock]');
  const headerTrigger = document.querySelector<HTMLElement>('[data-pet-header-trigger]');
  const popover = document.querySelector<HTMLElement>('[data-pet-popover]');

  if (!rootQuery || !actorQuery || !spriteQuery) return;
  const root: HTMLElement = rootQuery;
  const actor: HTMLElement = actorQuery;
  const sprite: HTMLImageElement = spriteQuery;
  sprite.alt = '';
  sprite.draggable = false;

  const toggles = [...document.querySelectorAll<HTMLButtonElement>('[data-pet-toggle]')];
  const switches = [...document.querySelectorAll<HTMLButtonElement>('[data-pet-switch]')];
  const throwButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-pet-throw]')];

  const prefs = loadPrefs();
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = motionQuery.matches;

  const staticFrames = new Map<PetId, string>();
  const idleImages = new Map<PetId, HTMLImageElement | null>();
  const idleLoads = new Map<PetId, Promise<HTMLImageElement | null>>();
  const assetCache = new Map<PetId, PetAssetCache>();
  let lastSpriteSrc = '';
  let lastEnabled: string | null = null;
  let lastReduced: string | null = null;
  let lastState: EngineSnapshot['state'] | null = null;
  let lastPetId: PetId | null = null;
  let lastDragging: string | null = null;
  let lastSleepFallback: string | null = null;
  let lastActorTransform: string | null = null;
  let lastFlipTransform: string | null = null;
  let lastMotionTransform: string | null = null;
  let lastStarTransform: string | null = null;
  let lastStarHidden: boolean | null = null;
  let lastZzzHidden: boolean | null = null;
  let lastChromeHidden: boolean | null = null;
  let actorW = 72;
  let actorH = 58;
  let currentBounds: Bounds = { minX: 44, maxX: 1000, minY: 148, maxY: 700 };
  let safeBottom = 0;
  let rafId = 0;
  let lastFrame = 0;
  let resizeRaf = 0;
  let currentSnapshot: EngineSnapshot;
  let reducedStarActive = false;
  let reducedStarTimer = 0;

  const isUniversePage =
    /\/universe\.html$/.test(window.location.pathname) ||
    Boolean(document.querySelector('[data-list-toggle]'));
  const isHomePage =
    !isUniversePage &&
    Boolean(document.querySelector('[data-chapter]')) &&
    Boolean(document.querySelector('canvas[data-galaxy]'));

  function measureSafeBottom(): number {
    const value = window.getComputedStyle(root).getPropertyValue('--pet-safe-bottom');
    return parseFloat(value) || 0;
  }

  function computeBounds(): Bounds {
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const rootStyle = window.getComputedStyle(document.documentElement);
    const headerH = parseFloat(rootStyle.getPropertyValue('--header-h')) || 72;
    const minX = 44;
    const maxX = Math.max(minX, vw - 44);
    const minY = headerH + 76;
    const maxY = Math.max(minY, vh - 24 - safeBottom);
    return { minX, maxX, minY, maxY };
  }

  function measureActor(): void {
    const fallbackW = document.documentElement.clientWidth < 640 ? 60 : 72;
    const fallbackH = document.documentElement.clientWidth < 640 ? 48 : 58;
    actorW = actor.offsetWidth || fallbackW;
    actorH = actor.offsetHeight || fallbackH;
  }

  safeBottom = measureSafeBottom();
  currentBounds = computeBounds();
  measureActor();

  let engine: PixelPetEngine = new PixelPetEngine({
    bounds: currentBounds,
    initialPosition:
      typeof prefs.x === 'number' && typeof prefs.y === 'number'
        ? { x: prefs.x, y: prefs.y }
        : null,
    onCatch: (x, y) => spawnSparkle(x, y),
  });
  engine.setReducedMotion(reduced);
  currentSnapshot = engine.getSnapshot();

  function savePrefs(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Storage can be unavailable in private/sandboxed contexts.
    }
  }

  function captureFrame(img: HTMLImageElement, fallback: string): string {
    try {
      const w = img.naturalWidth || 0;
      const h = img.naturalHeight || 0;
      if (!w || !h) return fallback;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return fallback;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0);
      const data = canvas.toDataURL('image/png');
      return data.startsWith('data:image/png') ? data : fallback;
    } catch {
      return fallback;
    }
  }

  function loadIdleImage(petId: PetId): Promise<HTMLImageElement | null> {
    if (idleImages.has(petId)) return Promise.resolve(idleImages.get(petId) ?? null);
    const inflight = idleLoads.get(petId);
    if (inflight) return inflight;
    const entry = PET_CATALOG[petId];
    const img = new Image();
    img.decoding = 'async';
    img.draggable = false;
    const load = new Promise<HTMLImageElement | null>((resolve) => {
      const finish = (ok: boolean) => {
        idleImages.set(petId, ok ? img : null);
        idleLoads.delete(petId);
        if (reduced && prefs.petId === petId) {
          staticFrames.set(petId, ok ? captureFrame(img, entry.icon) : entry.icon);
          applySprite(engine.getActiveSpriteSlot());
        }
        resolve(ok ? img : null);
      };
      img.addEventListener('load', () => finish(true), { once: true });
      img.addEventListener('error', () => finish(false), { once: true });
      img.src = entry.sprites.idle;
    });
    idleLoads.set(petId, load);
    return load;
  }

  function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.draggable = false;
      const finish = () => resolve(img);
      img.addEventListener('load', finish, { once: true });
      img.addEventListener('error', finish, { once: true });
      img.src = url;
    });
  }

  function ensureStaticFrame(petId: PetId): string {
    const existing = staticFrames.get(petId);
    if (existing) return existing;
    const entry = PET_CATALOG[petId];
    if (!idleImages.has(petId)) {
      void loadIdleImage(petId);
      return entry.icon;
    }
    const img = idleImages.get(petId);
    const frame = img ? captureFrame(img, entry.icon) : entry.icon;
    staticFrames.set(petId, frame);
    return frame;
  }

  function loadRemainingSprites(petId: PetId, cache: PetAssetCache): Promise<void> {
    if (cache.full) return cache.ready;
    cache.full = true;
    const entry = PET_CATALOG[petId];
    const urls = [...new Set(Object.values(entry.sprites))].filter(
      (url) => url !== entry.sprites.idle,
    );
    const loads = urls.map((url) =>
      loadImage(url).then((img) => {
        cache.images.push(img);
      }),
    );
    cache.ready = Promise.all([cache.ready, ...loads]).then(() => undefined);
    return cache.ready;
  }

  function preloadPet(petId: PetId): PetAssetCache {
    const existing = assetCache.get(petId);
    if (existing) {
      if (!reduced && !existing.full) void loadRemainingSprites(petId, existing);
      return existing;
    }
    const cache: PetAssetCache = {
      ready: Promise.resolve(),
      images: [],
      full: false,
    };
    assetCache.set(petId, cache);
    cache.ready = loadIdleImage(petId).then((img) => {
      if (img) cache.images.push(img);
    });
    if (!reduced) void loadRemainingSprites(petId, cache);
    return cache;
  }

  function applySprite(slot: SpriteSlot): void {
    const entry = PET_CATALOG[prefs.petId];
    const next = reduced
      ? staticFrames.get(prefs.petId) ?? entry.icon
      : entry.sprites[slot];
    if (next !== lastSpriteSrc) {
      lastSpriteSrc = next;
      sprite.src = next;
    }
  }

  function setZzzHidden(hidden: boolean): void {
    if (!zzz || hidden === lastZzzHidden) return;
    lastZzzHidden = hidden;
    zzz.hidden = hidden;
  }

  function setStarHidden(hidden: boolean): void {
    if (!star || hidden === lastStarHidden) return;
    lastStarHidden = hidden;
    star.hidden = hidden;
  }

  function setStarTransform(transform: string): void {
    if (!star || transform === lastStarTransform) return;
    lastStarTransform = transform;
    star.style.transform = transform;
  }

  function render(snapshot: EngineSnapshot): void {
    currentSnapshot = snapshot;
    const entry = PET_CATALOG[prefs.petId];

    const enabledValue = String(prefs.enabled);
    if (enabledValue !== lastEnabled) {
      lastEnabled = enabledValue;
      root.dataset.petEnabled = enabledValue;
    }
    const reducedValue = String(reduced);
    if (reducedValue !== lastReduced) {
      lastReduced = reducedValue;
      root.dataset.petReduced = reducedValue;
    }
    if (snapshot.state !== lastState) {
      lastState = snapshot.state;
      actor.dataset.petState = snapshot.state;
    }
    if (prefs.petId !== lastPetId) {
      lastPetId = prefs.petId;
      actor.dataset.petId = prefs.petId;
    }
    const draggingValue = String(snapshot.dragging);
    if (draggingValue !== lastDragging) {
      lastDragging = draggingValue;
      actor.dataset.petDragging = draggingValue;
    }
    const sleepFallbackValue = String(snapshot.state === 'sleep' && !entry.hasNativeSleep);
    if (sleepFallbackValue !== lastSleepFallback) {
      lastSleepFallback = sleepFallbackValue;
      actor.dataset.petSleepFallback = sleepFallbackValue;
    }

    const tx = snapshot.x - actorW / 2;
    const ty = snapshot.y - actorH;
    const actorTransform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    if (actorTransform !== lastActorTransform) {
      lastActorTransform = actorTransform;
      actor.style.transform = actorTransform;
    }
    if (flip) {
      const flipTransform = `scaleX(${snapshot.facing})`;
      if (flipTransform !== lastFlipTransform) {
        lastFlipTransform = flipTransform;
        flip.style.transform = flipTransform;
      }
    }
    if (motion) {
      const visualTilt = snapshot.dragTiltDeg * snapshot.facing;
      const motionTransform = `translate3d(0, ${snapshot.jumpOffsetY.toFixed(2)}px, 0) rotate(${visualTilt.toFixed(2)}deg)`;
      if (motionTransform !== lastMotionTransform) {
        lastMotionTransform = motionTransform;
        motion.style.transform = motionTransform;
      }
    }

    applySprite(snapshot.spriteSlot);

    if (zzz) {
      setZzzHidden(!(snapshot.zzz && prefs.enabled));
    }

    if (star) {
      if (!reduced && prefs.enabled && snapshot.projectile.active) {
        setStarHidden(false);
        setStarTransform(
          `translate3d(${snapshot.projectile.x.toFixed(1)}px, ${snapshot.projectile.y.toFixed(1)}px, 0) rotate(${snapshot.projectile.rotation.toFixed(1)}deg)`,
        );
      } else if (!reducedStarActive) {
        setStarHidden(true);
      }
    }
  }

  function syncControls(): void {
    const entry = PET_CATALOG[prefs.petId];
    const toggleLabel = prefs.enabled ? 'Pause pixel pet' : 'Resume pixel pet';
    toggles.forEach((btn) => {
      if (!btn.hasAttribute('data-pause')) btn.setAttribute('data-pause', '');
      btn.setAttribute('aria-pressed', String(prefs.enabled));
      btn.setAttribute('aria-label', toggleLabel);
      btn.title = toggleLabel;
    });
    switches.forEach((btn) => {
      const label = `Switch pet (current: ${entry.label})`;
      btn.setAttribute('aria-label', label);
      btn.title = label;
    });
    throwButtons.forEach((btn) => {
      btn.setAttribute('aria-label', 'Throw star for pixel pet');
      if (!btn.title) btn.title = 'Throw star';
    });
    document
      .querySelectorAll<HTMLImageElement>('[data-pet-switch-icon], [data-pet-trigger-icon]')
      .forEach((img) => {
        if (img.getAttribute('src') !== entry.icon) img.src = entry.icon;
        img.alt = '';
        img.draggable = false;
      });
  }

  function clearTransientFx(): void {
    fx?.replaceChildren();
  }

  function clearReducedFeedback(): void {
    if (reducedStarTimer) {
      window.clearTimeout(reducedStarTimer);
      reducedStarTimer = 0;
    }
    reducedStarActive = false;
  }

  function previewStar(targetX?: number, targetY?: number): void {
    if (!star) return;
    const b = currentBounds;
    const x = clamp(
      targetX ?? randomRange(b.minX + 16, b.maxX - 16),
      b.minX,
      b.maxX,
    );
    const y = clamp(
      targetY ?? randomRange(b.minY + 16, b.maxY - 16),
      b.minY,
      b.maxY,
    );
    clearReducedFeedback();
    reducedStarActive = true;
    setStarHidden(false);
    setStarTransform(`translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(0deg)`);
    reducedStarTimer = window.setTimeout(() => {
      reducedStarTimer = 0;
      reducedStarActive = false;
      if (star && !currentSnapshot.projectile.active) setStarHidden(true);
    }, 720);
  }

  function spawnHearts(x: number, y: number): void {
    if (!fx || reduced || !prefs.enabled) return;
    const count = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i += 1) {
      const span = document.createElement('span');
      span.className = 'pet-fx-heart';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = '♥';
      span.style.left = `${(x + (Math.random() - 0.5) * 30).toFixed(1)}px`;
      span.style.top = `${(y + (Math.random() - 0.5) * 10).toFixed(1)}px`;
      span.style.setProperty('--pet-drift', `${((Math.random() - 0.5) * 20).toFixed(1)}px`);
      span.style.setProperty('--pet-rise', `${(-(32 + Math.random() * 16)).toFixed(1)}px`);
      span.style.color = i % 2 === 0 ? 'var(--color-rose)' : 'var(--color-star)';
      span.style.animationDelay = `${i * 55}ms`;
      const remove = () => span.remove();
      span.addEventListener('animationend', remove, { once: true });
      window.setTimeout(remove, 1300 + i * 60);
      fx.append(span);
    }
  }

  function spawnSparkle(x: number, y: number): void {
    if (!fx || reduced || !prefs.enabled) return;
    const count = 7;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const dist = 16 + Math.random() * 22;
      const span = document.createElement('span');
      span.className = 'pet-fx-sparkle';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = i % 2 === 0 ? '✦' : '✧';
      span.style.left = `${x.toFixed(1)}px`;
      span.style.top = `${y.toFixed(1)}px`;
      span.style.setProperty('--pet-dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
      span.style.setProperty('--pet-dy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
      span.style.color = i % 2 === 0 ? 'var(--color-star)' : 'var(--color-rose)';
      const remove = () => span.remove();
      span.addEventListener('animationend', remove, { once: true });
      window.setTimeout(remove, 1100);
      fx.append(span);
    }
  }

  function stopLoop(): void {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    lastFrame = 0;
  }

  function frame(now: number): void {
    rafId = 0;
    if (!prefs.enabled || reduced || document.hidden || pointerDragging) return;
    // Gently throttle checks while completely stationary (idle/sleep, no active projectile/celebration).
    const stationary =
      (currentSnapshot.state === 'idle' || currentSnapshot.state === 'sleep') &&
      !currentSnapshot.projectile.active &&
      !currentSnapshot.celebrating &&
      Math.abs(currentSnapshot.jumpOffsetY) < 0.01;
    if (stationary && lastFrame && now - lastFrame < 100) {
      rafId = requestAnimationFrame(frame);
      return;
    }
    const dt = lastFrame ? (now - lastFrame) / 1000 : 1 / 60;
    lastFrame = now;
    const snapshot = engine.update(Math.min(dt, 0.05));
    render(snapshot);
    rafId = requestAnimationFrame(frame);
  }

  function startLoop(): void {
    if (rafId || pointerDragging || !prefs.enabled || reduced || document.hidden) return;
    lastFrame = 0;
    rafId = requestAnimationFrame(frame);
  }

  function persistPosition(): void {
    prefs.x = currentSnapshot.x;
    prefs.y = currentSnapshot.y;
    savePrefs();
  }

  function setEnabled(next: boolean): void {
    if (prefs.enabled === next) return;
    prefs.enabled = next;
    if (next) {
      actor.hidden = false;
      measureActor();
      render(engine.getSnapshot());
      if (!reduced) startLoop();
    } else {
      prefs.x = currentSnapshot.x;
      prefs.y = currentSnapshot.y;
      actor.hidden = true;
      stopLoop();
      clearReducedFeedback();
      clearTransientFx();
      setStarHidden(true);
      setZzzHidden(true);
      render(engine.getSnapshot());
    }
    savePrefs();
    syncControls();
  }

  function switchPet(): void {
    const next = nextPetId(prefs.petId);
    prefs.petId = next;
    savePrefs();
    preloadPet(next);
    if (reduced) ensureStaticFrame(next);
    syncControls();
    render(engine.getSnapshot());
  }

  function throwStarTo(targetX?: number, targetY?: number): void {
    const b = currentBounds;
    const x =
      targetX !== undefined && Number.isFinite(targetX)
        ? clamp(targetX, b.minX, b.maxX)
        : undefined;
    const y =
      targetY !== undefined && Number.isFinite(targetY)
        ? clamp(targetY, b.minY, b.maxY)
        : undefined;
    if (reduced) {
      previewStar(x, y);
      return;
    }
    if (!prefs.enabled) setEnabled(true);
    engine.throwStar(x, y);
    render(engine.getSnapshot());
    startLoop();
  }

  /* Modal / overlay awareness */
  function isVisible(el: HTMLElement | null): boolean {
    if (!el || el.hidden) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function isModalOpen(): boolean {
    for (const dialog of document.querySelectorAll<HTMLElement>('dialog[open]')) {
      if (isVisible(dialog)) return true;
    }
    if (isVisible(document.getElementById('mobile-menu'))) return true;
    if (isVisible(document.getElementById('star-list'))) return true;
    return false;
  }

  function isOverlayOpen(): boolean {
    if (isModalOpen()) return true;
    return isVisible(document.querySelector<HTMLElement>('[data-card]'));
  }

  function closePopover(): void {
    if (!popover || popover.hidden) return;
    popover.hidden = true;
    headerTrigger?.setAttribute('aria-expanded', 'false');
  }

  function setPopover(open: boolean): void {
    if (!popover || !headerTrigger) return;
    popover.hidden = !open;
    headerTrigger.setAttribute('aria-expanded', String(open));
  }

  function syncChrome(): void {
    const hidden = isOverlayOpen();
    if (hidden !== lastChromeHidden) {
      lastChromeHidden = hidden;
      if (dock) dock.dataset.petChromeHidden = hidden ? 'true' : 'false';
    }
    if (hidden) closePopover();
  }

  const chromeObserver = new MutationObserver(() => syncChrome());
  document.querySelectorAll('dialog').forEach((el) => {
    chromeObserver.observe(el, {
      attributes: true,
      attributeFilter: ['open'],
    });
  });
  document.querySelectorAll('#mobile-menu, [data-card], #star-list').forEach((el) => {
    chromeObserver.observe(el, {
      attributes: true,
      attributeFilter: ['hidden', 'style', 'class'],
    });
  });

  /* Pointer interactions on the pet actor */
  let pointerId: number | null = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let grabOffsetX = 0;
  let grabOffsetY = 0;
  let pointerDragging = false;

  actor.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !prefs.enabled || pointerId !== null) return;
    pointerId = e.pointerId;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
    pointerDragging = false;
    grabOffsetX = e.clientX - currentSnapshot.x;
    grabOffsetY = e.clientY - currentSnapshot.y;
    actor.setPointerCapture?.(e.pointerId);
    e.stopPropagation();
  });

  actor.addEventListener('pointermove', (e) => {
    if (pointerId !== e.pointerId) return;
    if (!pointerDragging) {
      const dist = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
      if (dist < 6) return;
      pointerDragging = true;
      stopLoop();
      engine.beginDrag();
    }
    engine.moveDrag(e.clientX - grabOffsetX, e.clientY - grabOffsetY, e.timeStamp);
    render(engine.getSnapshot());
    e.stopPropagation();
  });

  function releaseActiveDrag(): boolean {
    if (!pointerDragging) return false;
    pointerDragging = false;
    engine.endDrag();
    const snapshot = engine.getSnapshot();
    prefs.x = snapshot.x;
    prefs.y = snapshot.y;
    savePrefs();
    render(snapshot);
    if (prefs.enabled && !reduced && !document.hidden) startLoop();
    return true;
  }

  function finishPointer(e: PointerEvent, cancelled: boolean): void {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    try {
      if (actor.hasPointerCapture?.(e.pointerId)) actor.releasePointerCapture(e.pointerId);
    } catch {
      // Capture may already be released by the browser.
    }
    e.stopPropagation();

    if (releaseActiveDrag()) return;

    if (!cancelled && prefs.enabled && !reduced) {
      engine.triggerHappyHop();
      const snapshot = engine.getSnapshot();
      render(snapshot);
      spawnHearts(snapshot.x, snapshot.y - 28);
      startLoop();
    }
  }

  actor.addEventListener('pointerup', (e) => finishPointer(e, false));
  actor.addEventListener('pointercancel', (e) => finishPointer(e, true));

  function cancelActiveDrag(): void {
    const activeId = pointerId;
    pointerId = null;
    if (activeId !== null) {
      try {
        if (actor.hasPointerCapture?.(activeId)) actor.releasePointerCapture(activeId);
      } catch {
        // Capture may already be released by the browser.
      }
    }
    releaseActiveDrag();
  }

  actor.addEventListener('lostpointercapture', (e) => {
    if (pointerId !== e.pointerId) return;
    cancelActiveDrag();
  });

  window.addEventListener('blur', () => {
    cancelActiveDrag();
  });

  actor.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!prefs.enabled) return;
    const target = engine.pickAwayTarget();
    throwStarTo(target.x, target.y);
  });

  /* Background double-click throw, with strict guards */
  let canvasPointerActive = false;
  let canvasPointerId = -1;
  let canvasStartX = 0;
  let canvasStartY = 0;
  let canvasSequenceDrag = 0;
  let lastCanvasPointerUp = 0;

  document.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.closest('canvas[data-galaxy]')) return;
      const now = performance.now();
      if (now - lastCanvasPointerUp > 700) canvasSequenceDrag = 0;
      canvasPointerActive = true;
      canvasPointerId = e.pointerId;
      canvasStartX = e.clientX;
      canvasStartY = e.clientY;
    },
    true,
  );

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!canvasPointerActive || e.pointerId !== canvasPointerId) return;
      const dist = Math.hypot(e.clientX - canvasStartX, e.clientY - canvasStartY);
      if (dist > canvasSequenceDrag) canvasSequenceDrag = dist;
    },
    true,
  );

  document.addEventListener(
    'pointerup',
    (e) => {
      if (!canvasPointerActive || e.pointerId !== canvasPointerId) return;
      const dist = Math.hypot(e.clientX - canvasStartX, e.clientY - canvasStartY);
      if (dist > canvasSequenceDrag) canvasSequenceDrag = dist;
      canvasPointerActive = false;
      canvasPointerId = -1;
      lastCanvasPointerUp = performance.now();
    },
    true,
  );

  document.addEventListener(
    'pointercancel',
    (e) => {
      if (!canvasPointerActive || e.pointerId !== canvasPointerId) return;
      canvasPointerActive = false;
      canvasPointerId = -1;
      lastCanvasPointerUp = performance.now();
    },
    true,
  );

  const GUARD_SELECTOR = [
    'a',
    'button',
    'input',
    'textarea',
    'select',
    'label',
    'summary',
    'details',
    '[contenteditable]',
    '[role="button"]',
    '[role="option"]',
    'pre',
    'code',
    '.code-bar',
    '.code-copy',
    'img',
    'video',
    'dialog',
    '[data-lightbox]',
    '[data-cmdk]',
    '[data-markers]',
    '.star-marker',
    '[data-card]',
    '[data-list]',
    '[data-filter]',
    '[data-zoom]',
    '[data-toc]',
    '[data-article]',
    '#markdownRoot',
    '.prose-galaxy',
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'li',
    'blockquote',
    'td',
    'th',
    'figcaption',
    'time',
    '.heading-anchor',
    'header',
    'footer',
    'nav',
    '[data-pet-root]',
    '[data-pet-actor]',
    '[data-pet-fx]',
    '[data-pet-star]',
    '[data-pet-zzz]',
    '[data-pet-dock]',
    '[data-pet-popover]',
    '[data-pet-header-trigger]',
  ].join(', ');

  document.addEventListener('dblclick', (e) => {
    if (e.defaultPrevented || e.button !== 0) return;
    if (!prefs.enabled || reduced) return;
    if (isModalOpen()) return;
    if (window.getSelection()?.toString().trim()) return;

    const target = e.target instanceof Element ? e.target : null;
    if (!target || target.closest(GUARD_SELECTOR)) return;

    const canvas = target.closest('canvas');
    if (canvas) {
      if (!canvas.matches('canvas[data-galaxy]') || !isHomePage) return;
      if (canvasSequenceDrag >= 4) {
        canvasSequenceDrag = 0;
        return;
      }
      canvasSequenceDrag = 0;
    }

    throwStarTo(e.clientX, e.clientY);
  });

  /* Controls, dock, popover */
  toggles.forEach((btn) => {
    btn.addEventListener('click', () => setEnabled(!prefs.enabled));
  });
  switches.forEach((btn) => {
    btn.addEventListener('click', () => switchPet());
  });
  throwButtons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      throwStarTo();
    });
  });

  headerTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!popover) return;
    if (popover.hidden && isOverlayOpen()) return;
    setPopover(popover.hidden);
  });

  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (
      popover &&
      !popover.hidden &&
      target &&
      !target.closest('[data-pet-popover], [data-pet-header-trigger]')
    ) {
      closePopover();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popover && !popover.hidden) {
      closePopover();
      headerTrigger?.focus();
    }
  });

  window.addEventListener('scroll', () => closePopover(), { passive: true });

  /* Resize: rAF-throttled clamp */
  window.addEventListener(
    'resize',
    () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        safeBottom = measureSafeBottom();
        currentBounds = computeBounds();
        engine.clampToBounds(currentBounds);
        measureActor();
        render(engine.getSnapshot());
        startLoop();
      });
    },
    { passive: true },
  );

  /* Reduced motion */
  motionQuery.addEventListener('change', (event) => {
    reduced = event.matches;
    engine.setReducedMotion(reduced);
    if (reduced) {
      stopLoop();
      clearReducedFeedback();
      clearTransientFx();
      setStarHidden(true);
      ensureStaticFrame(prefs.petId);
      render(engine.getSnapshot());
    } else {
      preloadPet(prefs.petId);
      render(engine.getSnapshot());
      if (prefs.enabled) startLoop();
    }
  });

  /* Close the compact popover when crossing into wide-desktop rail mode */
  const dockModeQuery = window.matchMedia('(min-width: 1420px) and (min-height: 680px)');
  dockModeQuery.addEventListener('change', (event) => {
    if (event.matches) closePopover();
  });

  /* Visibility */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
    } else if (prefs.enabled && !reduced) {
      startLoop();
    }
  });

  /* Cross-document View Transitions & reload persistence */
  window.addEventListener('pagehide', () => persistPosition());
  window.addEventListener('pageswap', () => {
    persistPosition();
    stopLoop();
    root.hidden = true;
    if (dock) dock.hidden = true;
    if (popover) popover.hidden = true;
    headerTrigger?.setAttribute('aria-expanded', 'false');
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    root.hidden = false;
    if (dock) dock.hidden = false;
    syncChrome();
    if (prefs.enabled && !reduced) startLoop();
  });

  /* Initial wiring */
  actor.hidden = !prefs.enabled;
  preloadPet(prefs.petId);
  if (reduced) ensureStaticFrame(prefs.petId);
  syncControls();
  render(engine.getSnapshot());
  syncChrome();
  if (prefs.enabled && !reduced) startLoop();
}

bootPet();
