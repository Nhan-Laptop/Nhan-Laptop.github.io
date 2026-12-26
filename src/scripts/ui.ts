/* Site-wide progressive enhancement: mobile menu, lazy ⌘K search, reveals. */
import { setInertReason } from './inert';

/* Mobile menu */
const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const menu = document.getElementById('mobile-menu');
const backdrop = document.querySelector<HTMLElement>('[data-menu-backdrop]');
const menuOpen = () => toggle?.getAttribute('aria-expanded') === 'true';
function setMenu(open: boolean, refocus = false) {
  if (!toggle || !menu || !backdrop || open === menuOpen()) return;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  menu.hidden = backdrop.hidden = !open;
  document.documentElement.toggleAttribute('data-menu-open', open);
  document.querySelectorAll<HTMLElement>('#main, body > footer').forEach((el) => setInertReason(el, 'menu', open));
  if (refocus) toggle.focus({ preventScroll: true });
}
toggle?.addEventListener('click', () => setMenu(!menuOpen()));
backdrop?.addEventListener('click', () => setMenu(false, true));
// Search and pet controls open their own layer: step aside without taking focus from it.
document.querySelectorAll('[data-cmdk-open], [data-pet-header-trigger]').forEach((el) => el.addEventListener('click', () => setMenu(false)));
// Capture phase, so one Esc closes only the menu and not a page's own card underneath.
addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Escape' || !menuOpen() || document.querySelector('dialog[open]')) return;
    event.stopPropagation();
    event.stopImmediatePropagation();
    setMenu(false, true);
  },
  true,
);
matchMedia('(min-width: 48rem)').addEventListener('change', () => setMenu(false));
addEventListener('pageshow', (event) => {
  if (event.persisted) setMenu(false);
});

/* Top scrolled veil: only on fixed-background-free content pages (articles, archives). */
const contentKind = document.documentElement.dataset.pageKind;
if (contentKind === 'article' || contentKind === 'archive') {
  const syncScrolled = () => {
    const scrolled = window.scrollY > 28;
    const next = scrolled ? 'true' : 'false';
    if (document.documentElement.dataset.scrolled !== next) {
      document.documentElement.dataset.scrolled = next;
    }
  };
  syncScrolled();
  addEventListener('scroll', syncScrolled, { passive: true });
  addEventListener('pageshow', syncScrolled);
}

/* Reveal on scroll */
const reveal = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        e.target.classList.add('is-in');
        reveal.unobserve(e.target);
      }
    }
  },
  { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
);
document.querySelectorAll('[data-reveal], .split-word').forEach((el) => reveal.observe(el));

/* Lazy Star Atlas Command Palette (loaded on first hover, click, or ⌘K / / shortcut) */
const isApple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
const shortcutLabel = isApple ? '⌘K' : 'Ctrl K';
let palettePromise: Promise<typeof import('./command-palette')> | null = null;
let paletteBound = false;

const loadPalette = () => {
  if (!palettePromise) palettePromise = import('./command-palette');
  return palettePromise;
};

const openCommandPalette = async (initialText?: string, deferFocus = false) => {
  const { initCommandPalette } = await loadPalette();
  paletteBound = true;
  initCommandPalette()?.open(initialText, deferFocus);
};

document.querySelectorAll<HTMLButtonElement>('[data-cmdk-open]').forEach((btn) => {
  const kbd = btn.querySelector('kbd');
  if (kbd) kbd.textContent = shortcutLabel;
  btn.setAttribute('aria-keyshortcuts', isApple ? 'Meta+K /' : 'Control+K /');
  btn.addEventListener('pointerenter', () => void loadPalette(), { once: true });
  btn.addEventListener('click', () => {
    if (!paletteBound) void openCommandPalette();
  });
});

window.addEventListener('keydown', (event) => {
  if (paletteBound) return;
  const key = event.key.toLowerCase();
  if ((event.metaKey || event.ctrlKey) && key === 'k') {
    event.preventDefault();
    void openCommandPalette();
    return;
  }
  if (
    event.key === '/' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !(event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable]')
  ) {
    event.preventDefault();
    event.stopPropagation();
    void openCommandPalette('', true);
  }
});
