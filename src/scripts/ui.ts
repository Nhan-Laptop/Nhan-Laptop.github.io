/* Site-wide progressive enhancement: header state, mobile menu, lazy ⌘K search, reveals. */

const header = document.querySelector<HTMLElement>('[data-header]');
const onScroll = () => header?.toggleAttribute('data-scrolled', window.scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
requestAnimationFrame(onScroll);

/* Mobile menu */
const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const menu = document.getElementById('mobile-menu');
toggle?.addEventListener('click', () => {
  const open = toggle.getAttribute('aria-expanded') !== 'true';
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  if (menu) menu.hidden = !open;
  header?.toggleAttribute('data-scrolled', open || window.scrollY > 24);
});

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
