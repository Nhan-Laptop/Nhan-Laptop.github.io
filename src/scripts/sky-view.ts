/* Pure Sky / Observatory View (Sky View) controller for / and /universe.html.
   Owns the html state attributes, targeted ref-counted inert regions, scroll lock,
   Esc / V shortcuts, transient exit pill + hint, and focus restoration. */
import { setInertReason } from './inert';

export interface SkyViewConfig {
  page: 'home' | 'universe';
  reduced: boolean;
  /** True when WebGL orbit/zoom is available in Sky View (or getter evaluated at entry). */
  interactive: boolean | (() => boolean);
  onEnter?: (scrollY0: number) => void;
  onExit?: () => void;
  /** Normalized wheel deltaY while Sky View is active (desktop WebGL zoom). */
  onWheelZoom?: (deltaY: number) => void;
}

let config: SkyViewConfig | null = null;
let active = false;
let scrollY0 = 0;
let snappingScroll = false;
let opener: HTMLElement | null = null;
let inertEls: Element[] = [];
let idleTimer = 0;
let hintTimer = 0;
let exitTimer = 0;
let exitPill: HTMLButtonElement | null = null;
let hintEl: HTMLElement | null = null;
let statusEl: HTMLElement | null = null;

const SCROLL_KEYS = new Set([' ', 'Spacebar', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown']);

export function isSkyView(): boolean {
  return document.documentElement.hasAttribute('data-sky-view');
}

function isInteractive(): boolean {
  if (!config) return false;
  return typeof config.interactive === 'function' ? config.interactive() : config.interactive;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]');
}

function isElementVisible(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected || el.hidden || (el as HTMLButtonElement).disabled) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function primaryTrigger(): HTMLButtonElement | null {
  const triggers = [...document.querySelectorAll<HTMLButtonElement>('[data-sky-view-trigger]')];
  return triggers.find((t) => !t.disabled && !t.hidden) ?? triggers[0] ?? null;
}

function canUseSkyView(): boolean {
  const trigger = primaryTrigger();
  return !!trigger && !trigger.disabled && !trigger.hidden;
}

function normalizeOpener(candidate: Element | null): HTMLElement | null {
  if (!(candidate instanceof HTMLElement)) return null;
  if (!candidate.isConnected) return null;
  if (candidate === document.body || candidate === document.documentElement) return null;
  if (candidate.closest('dialog, [data-sky-exit]')) return null;
  if (candidate.matches('input, textarea, select, [contenteditable]')) return null;
  return candidate;
}

function resolveRestoreFocus(): HTMLElement | null {
  if (opener && isElementVisible(opener)) return opener;
  const triggers = [...document.querySelectorAll<HTMLElement>('[data-sky-view-trigger]')];
  const visibleTrigger = triggers.find((t) => isElementVisible(t));
  if (visibleTrigger) return visibleTrigger;
  return document.querySelector<HTMLElement>('[data-cmdk-open]');
}

function setStatus(message: string): void {
  if (!statusEl) return;
  statusEl.textContent = message;
}

/* ------------------------------------------------------------- scroll lock */

function onLockWheel(e: WheelEvent): void {
  if (!isSkyView()) return;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('dialog[open]')) return;
  e.preventDefault();
  e.stopPropagation();
  hideHint();
  if (!isInteractive()) return;
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
  config?.onWheelZoom?.(dy);
}

function onLockTouchMove(e: TouchEvent): void {
  if (!isSkyView()) return;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('dialog[open]')) return;
  e.preventDefault();
  hideHint();
}

function onLockGesture(e: Event): void {
  if (!isSkyView()) return;
  e.preventDefault();
}

function onLockScrollKey(e: KeyboardEvent): void {
  if (!isSkyView()) return;
  if (!SCROLL_KEYS.has(e.key)) return;
  if (document.querySelector('dialog[open]')) return;
  if (isEditableTarget(e.target)) return;
  const target = e.target instanceof Element ? e.target : null;
  // Space activates the only visible control (Exit pill); keep its keyboard click working.
  if (target?.closest('button, a, [role="button"]') && (e.key === ' ' || e.key === 'Spacebar')) return;
  e.preventDefault();
}

function onLockScroll(): void {
  if (!isSkyView() || snappingScroll) return;
  if (Math.abs(window.scrollY - scrollY0) <= 1) return;
  snappingScroll = true;
  window.scrollTo(0, scrollY0);
  requestAnimationFrame(() => {
    snappingScroll = false;
  });
}

function attachScrollLock(): void {
  window.addEventListener('wheel', onLockWheel, { capture: true, passive: false });
  window.addEventListener('touchmove', onLockTouchMove, { capture: true, passive: false });
  window.addEventListener('gesturestart', onLockGesture, { capture: true, passive: false });
  window.addEventListener('gesturechange', onLockGesture, { capture: true, passive: false });
  window.addEventListener('keydown', onLockScrollKey, { capture: true });
  window.addEventListener('scroll', onLockScroll, { capture: true, passive: true });
}

function detachScrollLock(): void {
  window.removeEventListener('wheel', onLockWheel, { capture: true } as EventListenerOptions);
  window.removeEventListener('touchmove', onLockTouchMove, { capture: true } as EventListenerOptions);
  window.removeEventListener('gesturestart', onLockGesture, { capture: true } as EventListenerOptions);
  window.removeEventListener('gesturechange', onLockGesture, { capture: true } as EventListenerOptions);
  window.removeEventListener('keydown', onLockScrollKey, { capture: true } as EventListenerOptions);
  window.removeEventListener('scroll', onLockScroll, { capture: true } as EventListenerOptions);
}

/* ------------------------------------------------------- idle & hint chrome */

function scheduleIdle(): void {
  if (idleTimer) window.clearTimeout(idleTimer);
  idleTimer = 0;
  if (!active) return;
  idleTimer = window.setTimeout(() => {
    idleTimer = 0;
    if (active) exitPill?.setAttribute('data-idle', 'true');
  }, 3000);
}

function wakeIdle(): void {
  if (!active) return;
  exitPill?.removeAttribute('data-idle');
  scheduleIdle();
}

function showHint(): void {
  if (!hintEl || !config || config.reduced || !isInteractive()) return;
  const desktop = window.innerWidth >= 768 || window.matchMedia('(pointer: fine)').matches;
  hintEl.textContent = config.page === 'universe' && !desktop ? 'Drag to orbit · Pinch to zoom' : 'Drag to orbit · Scroll to zoom';
  hintEl.setAttribute('data-show', 'true');
  if (hintTimer) window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => {
    hintTimer = 0;
    hintEl?.removeAttribute('data-show');
  }, 2500);
}

function hideHint(): void {
  if (hintTimer) {
    window.clearTimeout(hintTimer);
    hintTimer = 0;
  }
  hintEl?.removeAttribute('data-show');
}

function attachChromeWatchers(): void {
  window.addEventListener('pointermove', wakeIdle, { passive: true });
  window.addEventListener('pointerdown', wakeIdle, { passive: true });
  window.addEventListener('touchstart', wakeIdle, { passive: true });
  window.addEventListener('keydown', wakeIdle);
  window.addEventListener('focusin', wakeIdle);
  window.addEventListener('pointerdown', hideHint, { capture: true, passive: true });
}

function detachChromeWatchers(): void {
  window.removeEventListener('pointermove', wakeIdle);
  window.removeEventListener('pointerdown', wakeIdle);
  window.removeEventListener('touchstart', wakeIdle);
  window.removeEventListener('keydown', wakeIdle);
  window.removeEventListener('focusin', wakeIdle);
  window.removeEventListener('pointerdown', hideHint, { capture: true } as EventListenerOptions);
  if (idleTimer) window.clearTimeout(idleTimer);
  idleTimer = 0;
}

/* ------------------------------------------------------------- inert/UI list */

function collectInertTargets(): Element[] {
  if (!config) return [];
  const selectors =
    config.page === 'home'
      ? [
          'header[data-header]',
          'main#main > section[data-chapter]',
          'main#main > [data-hud]',
          'main#main > nav[aria-label="Chapters"]',
          'body > footer',
          '[data-pet-root]',
          '[data-pet-dock]',
          '[data-pet-popover]',
          '[data-pet-header-trigger]',
          '[data-sky-view-trigger]',
          'a[href="#main"]',
        ]
      : [
          'header[data-header]',
          '[data-universe-top]',
          '[data-universe-bottom]',
          '[data-markers]',
          'svg[data-reticle]',
          '#star-card',
          '#star-list',
          '[data-pet-root]',
          '[data-pet-dock]',
          '[data-pet-popover]',
          '[data-pet-header-trigger]',
          '[data-sky-view-trigger]',
          'a[href="#main"]',
        ];
  const els: Element[] = [];
  for (const selector of selectors) {
    document.querySelectorAll(selector).forEach((el) => {
      if (!els.includes(el)) els.push(el);
    });
  }
  return els;
}

function syncTriggers(activeNow: boolean): void {
  document.querySelectorAll<HTMLButtonElement>('[data-sky-view-trigger]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(activeNow));
    btn.setAttribute('aria-label', activeNow ? 'Exit pure sky view (V)' : 'Enter pure sky view (V)');
    btn.title = activeNow ? 'Exit pure sky view (V)' : 'Pure sky view (V)';
  });
}

function dispatchChange(activeNow: boolean): void {
  window.dispatchEvent(new CustomEvent('skyviewchange', { detail: { active: activeNow, page: config?.page } }));
}

/* ------------------------------------------------------------- enter / exit */

export function enterSkyView(openerEl?: HTMLElement | null): void {
  if (!config || active || isSkyView()) return;
  if (!canUseSkyView()) return;

  const mobileMenuOpen = document.documentElement.hasAttribute('data-menu-open');
  if (mobileMenuOpen) {
    document.querySelector<HTMLButtonElement>('[data-menu-toggle][aria-expanded="true"]')?.click();
  }

  const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  opener = normalizeOpener(openerEl ?? null) ?? normalizeOpener(activeEl) ?? primaryTrigger();

  scrollY0 = window.scrollY;
  active = true;
  if (exitTimer) {
    window.clearTimeout(exitTimer);
    exitTimer = 0;
  }
  document.documentElement.removeAttribute('data-sky-exiting');
  document.documentElement.setAttribute('data-sky-view', 'true');
  syncTriggers(true);

  if (exitPill) {
    exitPill.hidden = false;
    exitPill.removeAttribute('data-idle');
  }
  hideHint();

  inertEls = collectInertTargets();
  for (const el of inertEls) setInertReason(el, 'sky-view', true);

  attachScrollLock();
  attachChromeWatchers();
  wakeIdle();

  config.onEnter?.(scrollY0);
  showHint();
  dispatchChange(true);

  const exitBtn = exitPill ?? document.querySelector<HTMLButtonElement>('[data-sky-exit]');
  if (exitBtn) {
    if (exitBtn.hidden) exitBtn.hidden = false;
    exitBtn.focus({ preventScroll: true });
  }

  if (config.reduced || !isInteractive()) {
    setStatus('Pure sky view active. Press Escape or Exit view to return.');
  } else if (config.page === 'universe' && window.innerWidth < 768 && !window.matchMedia('(pointer: fine)').matches) {
    setStatus('Pure sky view active. Drag to orbit, pinch to zoom, or tap Exit view to exit.');
  } else {
    setStatus('Pure sky view active. Drag to orbit, scroll to zoom, or press Escape to exit.');
  }
}

function performExit(restoreFocus: boolean): void {
  if (!config || !active) return;
  active = false;
  detachScrollLock();
  detachChromeWatchers();
  hideHint();
  if (exitTimer) {
    window.clearTimeout(exitTimer);
    exitTimer = 0;
  }

  document.documentElement.removeAttribute('data-sky-view');
  if (restoreFocus && !config.reduced) {
    document.documentElement.setAttribute('data-sky-exiting', 'true');
    exitTimer = window.setTimeout(() => {
      exitTimer = 0;
      document.documentElement.removeAttribute('data-sky-exiting');
    }, 240);
  } else {
    document.documentElement.removeAttribute('data-sky-exiting');
  }

  if (exitPill) {
    exitPill.hidden = true;
    exitPill.removeAttribute('data-idle');
  }
  syncTriggers(false);

  for (const el of inertEls) setInertReason(el, 'sky-view', false);
  inertEls = [];

  if (window.scrollY !== scrollY0) window.scrollTo(0, scrollY0);

  config.onExit?.();
  dispatchChange(false);

  if (restoreFocus) {
    const target = resolveRestoreFocus();
    target?.focus({ preventScroll: true });
    setStatus('Returned to reading view.');
  }
  opener = null;
}

export function exitSkyView(): void {
  performExit(true);
}

export function toggleSkyView(openerEl?: HTMLElement | null): void {
  if (isSkyView()) exitSkyView();
  else enterSkyView(openerEl);
}

/* ------------------------------------------------------------- init & keys */

function onToggleClick(this: HTMLButtonElement, e: Event): void {
  e.preventDefault();
  toggleSkyView(this);
}

function onVKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.repeat || e.isComposing) return;
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
  if (e.key.toLowerCase() !== 'v') return;
  if (document.designMode === 'on') return;
  if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
  if (document.querySelector('dialog[open]')) return;
  if (document.documentElement.hasAttribute('data-menu-open')) return;
  if (document.querySelector('[data-list-toggle][aria-expanded="true"]')) return;
  if (!isSkyView() && !canUseSkyView()) return;
  e.preventDefault();
  toggleSkyView();
}

function onTabKey(e: KeyboardEvent): void {
  if (e.key !== 'Tab' || !isSkyView()) return;
  if (document.querySelector('dialog[open]')) return;
  const exitBtn = exitPill ?? document.querySelector<HTMLButtonElement>('[data-sky-exit]');
  if (!exitBtn) return;
  e.preventDefault();
  exitBtn.focus({ preventScroll: true });
}

function onEscKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return;
  if (e.defaultPrevented || e.cancelBubble) return;
  if (document.querySelector('dialog[open]')) return;
  if (document.documentElement.hasAttribute('data-menu-open')) return;
  const popover = document.querySelector<HTMLElement>('#pet-popover:not([hidden])');
  if (popover && isElementVisible(popover)) return;
  if (document.querySelector('[data-list-toggle][aria-expanded="true"]')) return;
  if (!isSkyView()) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  exitSkyView();
}

export function initSkyView(nextConfig: SkyViewConfig): void {
  config = nextConfig;
  exitPill = document.querySelector<HTMLButtonElement>('[data-sky-exit]');
  hintEl = document.querySelector<HTMLElement>('[data-sky-hint]');
  statusEl = document.querySelector<HTMLElement>('[data-sky-status]');
  if (!statusEl) {
    statusEl = document.createElement('p');
    statusEl.className = 'sr-only';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    statusEl.setAttribute('data-sky-status', '');
    document.body.append(statusEl);
  }

  document.querySelectorAll<HTMLButtonElement>('[data-sky-view-trigger]').forEach((btn) => {
    if (btn.dataset.skyViewBound === 'true') return;
    btn.dataset.skyViewBound = 'true';
    btn.addEventListener('click', onToggleClick);
  });
  if (exitPill && exitPill.dataset.skyViewBound !== 'true') {
    exitPill.dataset.skyViewBound = 'true';
    exitPill.addEventListener('click', () => exitSkyView());
  }

  window.addEventListener('keydown', onVKey, { capture: true });
  window.addEventListener('keydown', onTabKey, { capture: true });
  window.addEventListener('keydown', onEscKey, { capture: true });
  window.addEventListener('pagehide', () => {
    if (isSkyView()) performExit(false);
  });
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    if (isSkyView()) performExit(false);
    else document.documentElement.removeAttribute('data-sky-exiting');
  });
}
