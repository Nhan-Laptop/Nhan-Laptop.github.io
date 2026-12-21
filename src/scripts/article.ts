/* Article enhancements: reading progress, TOC scroll-spy, code copy, image lightbox. */

const article = document.querySelector<HTMLElement>('[data-article]');
const bar = document.querySelector<HTMLElement>('[data-progress]');

/* 1. Perform all DOM writes FIRST (zero interleaved read-write forced reflows). */
if (article) {
  const copyStatus = document.createElement('span');
  copyStatus.className = 'sr-only';
  copyStatus.setAttribute('role', 'status');
  copyStatus.setAttribute('aria-live', 'polite');
  copyStatus.setAttribute('data-copy-status', '');
  document.body.append(copyStatus);

  article.querySelectorAll('pre > code').forEach((code) => {
    const pre = code.parentElement!;
    const lang = [...code.classList].find((c) => c.startsWith('language-'))?.slice(9) || 'text';
    const codeBar = document.createElement('div');
    codeBar.className = 'code-bar';
    const label = document.createElement('span');
    label.textContent = lang;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'code-copy';
    btn.textContent = 'Copy';
    btn.setAttribute('aria-label', `Copy ${lang} code`);
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        btn.textContent = 'Copied';
        btn.setAttribute('data-copied', '');
        copyStatus.textContent = '';
        setTimeout(() => {
          copyStatus.textContent = 'Code copied';
        }, 30);
        setTimeout(() => {
          btn.textContent = 'Copy';
          btn.removeAttribute('data-copied');
          copyStatus.textContent = '';
        }, 1600);
      } catch {
        btn.textContent = 'Press ⌘C';
      }
    });
    codeBar.append(label, btn);
    pre.prepend(codeBar);
  });
}

/* Image lightbox: keyboard-operable, labelled dialog with close button and focus return */
const box = document.querySelector<HTMLDialogElement>('[data-lightbox]');
const boxClose = box?.querySelector<HTMLButtonElement>('[data-lightbox-close]');
let lastTrigger: HTMLElement | null = null;

function openLightbox(img: HTMLImageElement) {
  if (!box) return;
  lastTrigger = img;
  let boxImg = box.querySelector('img');
  if (!boxImg) {
    boxImg = document.createElement('img');
    boxImg.className = 'max-h-[92vh] w-auto object-contain';
    box.append(boxImg);
  }
  boxImg.src = img.currentSrc || img.src;
  boxImg.alt = img.alt || '';
  box.showModal();
}

article?.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
  if (img.closest('a')) return;
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.setAttribute('aria-haspopup', 'dialog');
  if (!img.hasAttribute('aria-label')) {
    img.setAttribute('aria-label', img.alt ? `Zoom image: ${img.alt}` : 'Zoom image');
  }
  img.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openLightbox(img);
    }
  });
});

article?.addEventListener('click', (e) => {
  const img = (e.target as HTMLElement).closest('img');
  if (!img || !box || img.closest('a')) return;
  openLightbox(img as HTMLImageElement);
});

boxClose?.addEventListener('click', () => box?.close());

box?.addEventListener('click', (event) => {
  if (event.target === box) box.close();
});

box?.addEventListener('close', () => {
  const trigger = lastTrigger;
  lastTrigger = null;
  if (trigger && trigger.isConnected) trigger.focus();
});

/* 2. Batched geometry measurement + zero-reflow scroll handler for progress & TOC spy. */
const links = new Map<string, HTMLElement>();
document.querySelectorAll<HTMLElement>('[data-toc-link]').forEach((a) => links.set(a.dataset.tocLink!, a));
const headings = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];

let articleTop = 0;
let articleTotal = 1;
let headingTops: number[] = [];
let viewH = window.innerHeight;
let current = '';

function measure() {
  const y = window.scrollY;
  viewH = window.innerHeight;
  if (article) {
    const r = article.getBoundingClientRect();
    articleTop = r.top + y;
    articleTotal = Math.max(1, r.height - viewH * 0.6);
  }
  headingTops = headings.map((h) => h.getBoundingClientRect().top + y);
}

function updateOnScroll() {
  const y = window.scrollY;
  if (article && bar) {
    const p = Math.min(1, Math.max(0, (y - articleTop) / articleTotal));
    bar.style.transform = `scaleX(${p})`;
  }
  if (headings.length) {
    const threshold = y + viewH * 0.3;
    let id = headings[0]!.id;
    for (let i = 0; i < headings.length; i++) {
      if (headingTops[i]! < threshold) id = headings[i]!.id;
    }
    if (id !== current) {
      const previous = links.get(current);
      previous?.removeAttribute('data-active');
      previous?.removeAttribute('aria-current');
      const next = links.get(id);
      next?.setAttribute('data-active', '');
      next?.setAttribute('aria-current', 'location');
      current = id;
    }
  }
}

let measureRaf = 0;
const scheduleMeasure = () => {
  if (measureRaf) return;
  measureRaf = requestAnimationFrame(() => {
    measureRaf = 0;
    measure();
    updateOnScroll();
  });
};

scheduleMeasure();
addEventListener('scroll', updateOnScroll, { passive: true });
addEventListener('resize', scheduleMeasure, { passive: true });
if (document.fonts?.ready) void document.fonts.ready.then(scheduleMeasure);

/* Lazy-load DUAdapt interactive conceptual widgets only when present on the page. */
if (document.querySelector('[data-duadapt-sim]')) {
  void import('./duadapt-sim').then(({ initDuadaptSim }) => initDuadaptSim());
}
if (document.querySelector('[data-duadapt-viz]')) {
  void import('./duadapt-explorable').then(({ initDuadaptExplorable }) => initDuadaptExplorable());
}
