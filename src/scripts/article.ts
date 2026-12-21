/* Article enhancements: reading progress, TOC scroll-spy, code copy, image lightbox. */

const article = document.querySelector<HTMLElement>('[data-article]');
const bar = document.querySelector<HTMLElement>('[data-progress]');

function progress() {
  if (!article || !bar) return;
  const r = article.getBoundingClientRect();
  const total = r.height - innerHeight * 0.6;
  const p = Math.min(1, Math.max(0, -r.top / Math.max(1, total)));
  bar.style.transform = `scaleX(${p})`;
}
addEventListener('scroll', progress, { passive: true });
addEventListener('resize', progress);
progress();

/* TOC scroll-spy */
const links = new Map<string, HTMLElement>();
document.querySelectorAll<HTMLElement>('[data-toc-link]').forEach((a) => links.set(a.dataset.tocLink!, a));
if (links.size) {
  const headings = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
  let current = '';
  const spy = () => {
    let id = headings[0]?.id || '';
    for (const h of headings) if (h.getBoundingClientRect().top < innerHeight * 0.3) id = h.id;
    if (id === current) return;
    const previous = links.get(current);
    previous?.removeAttribute('data-active');
    previous?.removeAttribute('aria-current');
    const next = links.get(id);
    next?.setAttribute('data-active', '');
    next?.setAttribute('aria-current', 'location');
    current = id;
  };
  addEventListener('scroll', spy, { passive: true });
  spy();
}

/* Code blocks: language label + copy button + polite live announcement */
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
    const bar = document.createElement('div');
    bar.className = 'code-bar';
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
    bar.append(label, btn);
    pre.prepend(bar);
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

/* DUAdapt conceptual simulation: lazy-load only on pages that embed the widget. */
if (document.querySelector('[data-duadapt-sim]')) {
  void import('./duadapt-sim').then(({ initDuadaptSim }) => initDuadaptSim());
}

/* DUAdapt explorable observatory visuals: lazy-load only on pages that embed the figures. */
if (document.querySelector('[data-duadapt-viz]')) {
  void import('./duadapt-explorable').then(({ initDuadaptExplorable }) => initDuadaptExplorable());
}
