/* Article enhancements: reading progress, TOC scroll-spy, code copy, copy link, image lightbox. */

const article = document.querySelector<HTMLElement>('[data-article]');
const bar = document.querySelector<HTMLElement>('[data-progress]');
const isApple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
const copyFallbackLabel = isApple ? 'Press ⌘C' : 'Press Ctrl+C';

let toastTimer = 0;
function showToast(message: string) {
  let toast = document.getElementById('cmd-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'cmd-toast';
    toast.className = 'cmd-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast?.classList.remove('is-visible'), 2200);
}

/* 1. Perform all DOM writes FIRST (zero interleaved read-write forced reflows). */
if (article) {
  const copyStatus = document.createElement('span');
  copyStatus.className = 'sr-only';
  copyStatus.setAttribute('role', 'status');
  copyStatus.setAttribute('aria-live', 'polite');
  copyStatus.setAttribute('data-copy-status', '');
  document.body.append(copyStatus);

  // Copy buttons are server-rendered in markdown.ts; bind behavior only.
  article.querySelectorAll<HTMLButtonElement>('.code-bar .code-copy').forEach((btn) => {
    const code = btn.closest('pre')?.querySelector('code');
    if (!code) return;
    let resetTimer = 0;
    btn.addEventListener('click', async () => {
      window.clearTimeout(resetTimer);
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        btn.textContent = 'Copied';
        btn.setAttribute('data-copied', '');
        copyStatus.textContent = '';
        setTimeout(() => {
          copyStatus.textContent = 'Code copied';
        }, 30);
        resetTimer = window.setTimeout(() => {
          btn.textContent = 'Copy';
          btn.removeAttribute('data-copied');
          copyStatus.textContent = '';
        }, 1600);
      } catch {
        btn.textContent = copyFallbackLabel;
        resetTimer = window.setTimeout(() => {
          btn.textContent = 'Copy';
        }, 1800);
      }
    });
  });
}

/* Copy article link (reuses the shared toast + aria-live status). */
const copyLinkBtn = document.querySelector<HTMLButtonElement>('[data-copy-link]');
if (copyLinkBtn) {
  let resetTimer = 0;
  copyLinkBtn.addEventListener('click', async () => {
    const label = copyLinkBtn.querySelector<HTMLElement>('[data-copy-link-label]');
    const status = document.querySelector<HTMLElement>('[data-copy-status]');
    window.clearTimeout(resetTimer);
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyLinkBtn.setAttribute('data-copied', '');
      if (label) label.textContent = 'Copied';
      if (status) {
        status.textContent = '';
        setTimeout(() => {
          status.textContent = 'Article link copied';
        }, 30);
      }
      showToast('Article link copied.');
      resetTimer = window.setTimeout(() => {
        copyLinkBtn.removeAttribute('data-copied');
        if (label) label.textContent = 'Copy link';
        if (status) status.textContent = '';
      }, 1600);
    } catch {
      showToast('Could not copy link.');
    }
  });
}

/* Image lightbox: keyboard-operable, labelled dialog with close button and focus return */
const box = document.querySelector<HTMLDialogElement>('[data-lightbox]');
const boxClose = box?.querySelector<HTMLButtonElement>('[data-lightbox-close]');
let lastTrigger: HTMLElement | null = null;
const IMAGE_HREF_RE = /\.(?:png|webp|jpe?g|svg|gif)(?:[?#].*)?$/i;

function openLightbox(img: HTMLImageElement, trigger: HTMLElement = img) {
  if (!box) return;
  lastTrigger = trigger;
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
  if (!box) return;
  const target = e.target as HTMLElement;
  // Proof figures wrap their image in a raw-image link: open the lightbox instead of leaving the page.
  const proofAnchor = target.closest<HTMLAnchorElement>('figure.proof-figure a');
  if (proofAnchor) {
    const href = proofAnchor.getAttribute('href') || '';
    const proofImg = proofAnchor.querySelector('img');
    if (proofImg && IMAGE_HREF_RE.test(href)) {
      e.preventDefault();
      openLightbox(proofImg as HTMLImageElement, proofAnchor);
    }
    return;
  }
  const img = target.closest('img');
  if (!img || img.closest('a')) return;
  openLightbox(img as HTMLImageElement);
});

boxClose?.addEventListener('click', () => box?.close());

box?.addEventListener('click', (event) => {
  if (event.target === box) box.close();
});

box?.addEventListener('close', () => {
  const trigger = lastTrigger;
  lastTrigger = null;
  if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
});

/* 2. Batched geometry measurement + zero-reflow scroll handler for progress & TOC spy. */
const linkLists = new Map<string, HTMLElement[]>();
document.querySelectorAll<HTMLElement>('[data-toc-link]').forEach((a) => {
  const key = a.dataset.tocLink!;
  const list = linkLists.get(key);
  if (list) list.push(a);
  else linkLists.set(key, [a]);
});
const headings = [...linkLists.keys()].map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];

// Close the compact mobile/tablet TOC after jumping to a section.
document.querySelectorAll<HTMLAnchorElement>('[data-mobile-toc] a[href^="#"]').forEach((a) => {
  a.addEventListener('click', () => {
    const details = a.closest('details');
    if (details) details.open = false;
  });
});

let articleTop = 0;
let articleTotal = 1;
let headingTops: number[] = [];
let viewH = window.innerHeight;
let current = '';

function isHeadingHidden(heading: HTMLElement) {
  return Boolean(heading.closest('details:not([open])'));
}

function measure() {
  const y = window.scrollY;
  viewH = window.innerHeight;
  if (article) {
    const r = article.getBoundingClientRect();
    articleTop = r.top + y;
    articleTotal = Math.max(1, r.height - viewH * 0.6);
  }
  headingTops = headings.map((h) => (isHeadingHidden(h) ? Number.NaN : h.getBoundingClientRect().top + y));
}

function keepTocLinkVisible(next: HTMLElement) {
  const tocNav = next.closest<HTMLElement>('nav');
  if (!tocNav || tocNav.scrollHeight <= tocNav.clientHeight) return;
  const navRect = tocNav.getBoundingClientRect();
  const nextRect = next.getBoundingClientRect();
  const linkTop = nextRect.top - navRect.top + tocNav.scrollTop;
  const viewTop = tocNav.scrollTop;
  const viewBottom = viewTop + tocNav.clientHeight;
  const linkBottom = linkTop + nextRect.height;
  if (linkTop >= viewTop + 20 && linkBottom <= viewBottom - 20) return;
  const targetTop = Math.max(0, linkTop - tocNav.clientHeight / 2 + next.offsetHeight / 2);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  tocNav.scrollTo({ top: targetTop, behavior: reduced ? 'auto' : 'smooth' });
}

function updateOnScroll() {
  const y = window.scrollY;
  if (article && bar) {
    const p = Math.min(1, Math.max(0, (y - articleTop) / articleTotal));
    bar.style.transform = `scaleX(${p})`;
  }
  if (headings.length) {
    let id = '';
    if (y + viewH >= document.documentElement.scrollHeight - 4) {
      for (let i = headings.length - 1; i >= 0; i--) {
        if (Number.isFinite(headingTops[i]) && !isHeadingHidden(headings[i]!)) {
          id = headings[i]!.id;
          break;
        }
      }
    }
    if (!id) {
      const threshold = y + viewH * 0.3;
      for (let i = 0; i < headings.length; i++) {
        if (!Number.isFinite(headingTops[i]) || isHeadingHidden(headings[i]!)) continue;
        if (headingTops[i]! < threshold) id = headings[i]!.id;
      }
    }
    if (!id) {
      for (let i = 0; i < headings.length; i++) {
        if (Number.isFinite(headingTops[i]) && !isHeadingHidden(headings[i]!)) {
          id = headings[i]!.id;
          break;
        }
      }
    }
    if (id && id !== current) {
      const previous = linkLists.get(current) || [];
      for (const el of previous) {
        el.removeAttribute('data-active');
        el.removeAttribute('aria-current');
      }
      const nextLinks = linkLists.get(id) || [];
      for (const next of nextLinks) {
        next.setAttribute('data-active', '');
        next.setAttribute('aria-current', 'location');
        keepTocLinkVisible(next);
      }
      current = id;
    }
  }
}

/* Horizontal scroll fade affordance for display math, tables and code blocks. */
const scrollFadeEls = [
  ...document.querySelectorAll<HTMLElement>('.prose-galaxy .katex-display, .prose-galaxy .table-wrap, .prose-galaxy pre > code'),
];
function updateScrollFade(el: HTMLElement) {
  const max = el.scrollWidth - el.clientWidth;
  const right = max > 1 && el.scrollLeft < max - 2;
  const left = max > 1 && el.scrollLeft > 2;
  el.toggleAttribute('data-fade-right', right);
  el.toggleAttribute('data-fade-left', left);
}
function updateAllScrollFades() {
  for (const el of scrollFadeEls) updateScrollFade(el);
}
for (const el of scrollFadeEls) {
  el.addEventListener('scroll', () => updateScrollFade(el), { passive: true });
}

let measureRaf = 0;
const scheduleMeasure = () => {
  if (measureRaf) return;
  measureRaf = requestAnimationFrame(() => {
    measureRaf = 0;
    measure();
    updateOnScroll();
    updateAllScrollFades();
  });
};

scheduleMeasure();
addEventListener('scroll', updateOnScroll, { passive: true });
addEventListener('resize', scheduleMeasure, { passive: true });
if (document.fonts?.ready) void document.fonts.ready.then(scheduleMeasure);
if (article) {
  article.addEventListener('toggle', scheduleMeasure, true);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(scheduleMeasure).observe(article);
  }
}

/* Lazy-load DUAdapt interactive conceptual widgets only when present on the page. */
if (document.querySelector('[data-duadapt-sim]')) {
  void import('./duadapt-sim').then(({ initDuadaptSim }) => initDuadaptSim());
}
if (document.querySelector('[data-duadapt-viz]')) {
  void import('./duadapt-explorable').then(({ initDuadaptExplorable }) => initDuadaptExplorable());
}
