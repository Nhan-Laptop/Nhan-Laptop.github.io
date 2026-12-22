// Checks the built site in dist/. Run `npm run build` first (or `npm run check`).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const postsDir = path.join(root, 'posts');
const origin = 'https://nhan-laptop.github.io';
// Same SITE_BASE the build used ('' for the root site, e.g. '/Nhan-Laptop.github.io' for a fork preview).
const base = (process.env.SITE_BASE || '/').replace(/\/$/, '');

async function walk(dir, ext) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(f, ext)));
    else if (e.name.endsWith(ext)) out.push(f);
  }
  return out;
}
const rel = (f, base) => path.relative(base, f).split(path.sep).join('/');
const encode = (p) => p.split('/').map(encodeURIComponent).join('/');
const read = (f) => fs.readFile(path.join(dist, f), 'utf8');
const manifest = async () => JSON.parse(await fs.readFile(path.join(postsDir, 'manifest.json'), 'utf8'));

// Source-level LaTeX mistakes left as the author wrote them (fixing them is a content edit).
// learning-MP-LWE.md: `\begin{array}` without a column spec, around line 195.
// writeup-grey-the-cat-ctf-final-2026.md:
//   1. a bare `&` inside \text{…} within an aligned block;
//   2. `\begin{array}` with a leading `\ ` column spec (around line 1245), previously
//      swallowed by the unclosed 8th :::spoiler and now rendered honestly.
const KNOWN_KATEX_ERRORS = { 'cryptography/learning-MP-LWE.md': 1, 'ctf/writeup-grey-the-cat-ctf-final-2026.md': 2 };

async function publishable() {
  const { drafts = [] } = await manifest();
  return (await walk(postsDir, '.md')).map((f) => rel(f, postsDir)).filter((f) => !drafts.includes(f) && !drafts.includes(path.basename(f)));
}

test('dist exists (run `npm run build` first)', async () => {
  await fs.access(path.join(dist, 'index.html'));
});

test('every local link, asset and poster in the built site resolves', async (t) => {
  const pages = await walk(dist, '.html');
  const missing = [];
  let checked = 0;
  for (const file of pages) {
    const html = await fs.readFile(file, 'utf8');
    const pageUrl = `${origin}${base}/${encode(rel(file, dist))}`;
    for (const tag of html.matchAll(/<(?:a|img|link|script|source|video)\b[^>]*>/gi)) {
      for (const attr of tag[0].matchAll(/\b(?:href|src|srcset|poster)=["']([^"']+)["']/gi)) {
        const value = attr[1].replace(/&amp;/g, '&').split(',')[0].trim().split(/\s+/)[0];
        if (value.startsWith('#') || value.startsWith('data:') || value.startsWith('mailto:')) continue;
        const url = new URL(value, pageUrl);
        if (url.origin !== origin) continue;
        const pathname = base && url.pathname.startsWith(`${base}/`) ? url.pathname.slice(base.length) : url.pathname;
        let target = path.join(dist, decodeURIComponent(pathname));
        checked++;
        try {
          if ((await fs.stat(target)).isDirectory()) target = path.join(target, 'index.html');
          await fs.access(target);
        } catch {
          missing.push(`${rel(file, dist)}: ${value}`);
        }
      }
    }
  }
  t.diagnostic(`${pages.length} pages, ${checked} local URLs`);
  assert.deepEqual(missing, [], missing.join('\n'));
  assert.ok(checked > 600, `only ${checked} local URLs audited`);
});

test('every publishable Markdown file builds at its historical URL with a canonical link', async () => {
  const files = await publishable();
  assert.ok(files.length >= 24);
  assert.ok(files.every((f) => f.includes('/')), 'publishable Markdown must live in a topic folder');
  for (const f of files) {
    const out = `posts/${f.replace(/\.md$/, '.html')}`;
    const html = await read(out);
    assert.ok(html.includes(`<link rel="canonical" href="${origin}${base}/${encode(out)}"`), `${out} canonical`);
    assert.ok(html.includes('id="markdownRoot"'), out);
    const errors = (html.match(/class="katex-error"/g) || []).length;
    assert.ok(errors <= (KNOWN_KATEX_ERRORS[f] || 0), `${out} has ${errors} KaTeX error(s)`);
  }
});

test('legacy archive and page URLs still exist', async () => {
  for (const f of [
    'index.html',
    'universe.html',
    'categories/index.html',
    'categories/writeup.html',
    'categories/learning.html',
    'categories/project.html',
    'categories/life.html',
    'tags/index.html',
    'posts/life/daily-semester-log.html',
    'rss.xml',
    '404.html',
  ]) {
    await fs.access(path.join(dist, f));
  }
});

test('the protected draft is not published or listed anywhere', async () => {
  const { drafts } = await manifest();
  const pages = await walk(dist, '.html');
  for (const draft of drafts) {
    const name = path.basename(draft, '.md');
    for (const p of pages) assert.ok(!rel(p, dist).includes(name), `${name} was built`);
    for (const listing of ['index.html', 'categories/life.html', 'categories/learning.html', 'tags/index.html', 'universe.html', 'rss.xml', 'search-index.json']) {
      assert.ok(!(await read(listing)).includes(name), `${name} listed in ${listing}`);
    }
  }
});

test('search-index.json covers all publishable posts, headings, categories, tags, and valid local URLs', async () => {
  const files = await publishable();
  const index = JSON.parse(await read('search-index.json'));
  assert.equal(index.posts.length, files.length + 1, 'all markdown posts plus semester log');
  assert.equal(index.categories.length, 4);
  assert.ok(index.tags.length > 10);
  let totalHeadings = 0;
  for (const post of index.posts) {
    assert.ok(post.title && post.date && post.category && post.href);
    const pathname = base && post.href.startsWith(`${base}/`) ? post.href.slice(base.length) : post.href;
    await fs.access(path.join(dist, decodeURIComponent(pathname)));
    totalHeadings += (post.headings || []).length;
  }
  assert.ok(totalHeadings > 50, `expected >50 headings in search-index.json, got ${totalHeadings}`);
});

test('every post appears in its category listing, the tag index, the universe map and RSS', async () => {
  const files = await publishable();
  const tags = await read('tags/index.html');
  const universe = await read('universe.html');
  const rss = await read('rss.xml');
  const prefixes = { writeup: 'writeup', learning: 'learning', project: 'project', life: 'life', daily: 'life' };
  for (const f of files) {
    const href = `${base}/posts/${encode(f.replace(/\.md$/, '.html'))}`;
    const cat = prefixes[path.basename(f).split('-')[0].toLowerCase()];
    assert.ok((await read(`categories/${cat}.html`)).includes(`href="${href}"`), `${href} missing from ${cat}`);
    assert.ok(tags.includes(`href="${href}"`), `${href} missing from tags`);
    assert.ok(universe.includes(JSON.stringify(href).slice(1, -1)), `${href} missing from universe`);
    assert.ok(rss.includes(href), `${href} missing from rss`);
  }
});

test('the five malware parts are interlinked and use dimensioned, lazy WebP diagrams', async () => {
  let images = 0;
  for (let part = 1; part <= 5; part++) {
    const html = await read(`posts/malware-binary/learning-Malware-for-beginner-part-${part}.html`);
    for (let other = 1; other <= 5; other++) {
      if (other !== part) assert.ok(html.includes(`learning-Malware-for-beginner-part-${other}.html"`), `part ${part} -> ${other}`);
    }
    const article = html.slice(html.indexOf('id="markdownRoot"'), html.indexOf('</article>'));
    for (const m of article.matchAll(/<img\b[^>]*>/g)) {
      images++;
      assert.match(m[0], /src="\.\.\/\.\.\/assets\/malware\/[^"']+\.webp"/);
      assert.match(m[0], /width="\d+"/);
      assert.match(m[0], /height="\d+"/);
      assert.match(m[0], /loading="lazy"/);
      assert.doesNotMatch(m[0], /alt="alt text"/);
    }
  }
  assert.equal(images, 24);
});

test('posts/ holds sources only — no generated HTML is committed beside Markdown', async () => {
  const html = await walk(postsDir, '.html');
  assert.deepEqual(html.map((f) => rel(f, root)), []);
  const config = await manifest();
  assert.ok(!Object.hasOwn(config, 'redirects'));
});

test('the homepage has one h1, every chapter, and the galaxy stage', async () => {
  const home = await read('index.html');
  assert.equal((home.match(/<h1[\s>]/g) || []).length, 1);
  for (const id of ['top', 'latest', 'building', 'writeups', 'learning', 'now']) assert.ok(home.includes(`id="${id}"`), id);
  assert.ok(home.includes('data-galaxy') && home.includes('/galaxy-poster.webp'));
  assert.ok(home.includes('/galaxy-poster-mobile.webp'));
  await fs.access(path.join(dist, 'galaxy-poster.webp'));
  await fs.access(path.join(dist, 'galaxy-poster-mobile.webp'));
  await fs.access(path.join(dist, 'og.jpg'));
});

/** Rules of the built stylesheets as { selector, body, media }, enough to check what survives minification. */
async function builtRules() {
  const css = (await Promise.all((await walk(path.join(dist, '_astro'), '.css')).map((f) => fs.readFile(f, 'utf8')))).join('\n');
  const rules = [];
  const parse = (text, media) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) return;
      let depth = 1;
      let end = open + 1;
      for (; depth && end < text.length; end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
      const selector = text.slice(i, open).split(';').pop().trim();
      const body = text.slice(open + 1, end - 1);
      if (/^@(media|layer|supports)/.test(selector)) parse(body, selector.startsWith('@media') ? `${media} ${selector}`.trim() : media);
      else rules.push({ selector, body, media });
      i = end;
    }
  };
  parse(css, '');
  return rules;
}
/** Value of the standard (unprefixed) backdrop-filter, or undefined when only the -webkit- twin is left. */
const backdrop = (body) => body.match(/(?:^|;)backdrop-filter:([^;]+)/)?.[1];

test('pet controls keep their backdrop blur in the built CSS, and lose it on phones', async () => {
  const rules = await builtRules();
  const blurs = (selector) =>
    rules
      .filter((r) => r.selector.split(',').includes(selector) && /backdrop-filter/.test(r.body))
      .map((r) => [r.media, backdrop(r.body)]);
  const popover = blurs('[data-pet-popover]');
  assert.ok(popover.some(([media, v]) => !media && v?.includes('blur(14px)')), `popover blur: ${JSON.stringify(popover)}`);
  assert.ok(popover.some(([media, v]) => /48rem/.test(media) && v === 'none'), `popover on phones: ${JSON.stringify(popover)}`);
  // The header trigger takes its material from .lg-capsule, which only blurs from 768px.
  const trigger = blurs('.lg-capsule').filter(([, v]) => v !== 'none');
  assert.ok(trigger.length === 1 && trigger[0][1]?.includes('blur(14px)') && /48rem/.test(trigger[0][0]), `trigger: ${JSON.stringify(trigger)}`);
});

test('the header glass survives the build, and the rest pill marks exactly the current item', async () => {
  const rules = await builtRules();
  for (const [selector, value] of [
    ['.lg-surface', 'blur(14px)'],
    ['.lg-nav[data-refract]>.lg-surface', 'lg-nav-filter'],
    ['.lg-nav[data-refract]>.lg-lens', 'lg-lens-filter'],
  ]) {
    assert.ok(rules.some((r) => r.selector.split(',').includes(selector) && backdrop(r.body)?.includes(value)), `${selector} -> ${value}`);
  }

  // Safari 16-17 need the -webkit- twin, everyone else the standard property.
  for (const r of rules.filter((r) => /backdrop-filter:/.test(r.body))) {
    assert.ok(backdrop(r.body) && r.body.includes('-webkit-backdrop-filter:'), `${r.selector}: one form of backdrop-filter was dropped`);
  }

  for (const file of await walk(dist, '.html')) {
    const html = await fs.readFile(file, 'utf8');
    const nav = html.match(/<nav aria-label="Primary"[\s\S]*?<\/nav>/)?.[0];
    assert.ok(nav, `${rel(file, dist)}: primary nav`);
    const hasCurrent = !['index.html', '404.html'].includes(rel(file, dist));
    assert.equal((html.match(/class="lg-rest"/g) || []).length, hasCurrent ? 1 : 0, `${rel(file, dist)}: rest pills`);
    assert.equal(/aria-current="page"[^>]*>\s*<span class="lg-rest"/.test(nav), hasCurrent, `${rel(file, dist)}: pill inside the current link`);
  }
});

test('page transitions are opted in inline and never see a duplicate name', async () => {
  const pages = await walk(dist, '.html');
  assert.ok(pages.length > 30, `only ${pages.length} page(s) checked`);
  for (const file of pages) {
    const html = await fs.readFile(file, 'utf8');
    const page = rel(file, dist);
    if (html.includes('data-header')) {
      const head = html.slice(0, html.indexOf('</head>'));
      assert.match(head, /<style>[^<]*@view-transition\{navigation:auto\}/, `${page}: from the external CSS Chrome drops most transitions`);
    }
    const names = [...html.matchAll(/style="view-transition-name: ([^";]+)/g)].map((m) => m[1]);
    assert.equal(new Set(names).size, names.length, `${page}: duplicate view-transition-name aborts the transition`);
  }
});

test('collapsible details and HackMD spoilers stay balanced and never swallow headings', async () => {
  const pages = (await walk(path.join(dist, 'posts'), '.html')).sort();
  let articles = 0;
  const detailsBlock = /<details\b[\s\S]*?<\/details>/g;
  const stripDetails = (html) => {
    let prev;
    let out = html;
    while (out !== prev) {
      prev = out;
      out = out.replace(detailsBlock, '');
    }
    return out;
  };
  for (const file of pages) {
    const html = await fs.readFile(file, 'utf8');
    const article = html.match(/<article\b[^>]*\bid="markdownRoot"[^>]*>([\s\S]*?)<\/article>/);
    if (!article) continue;
    articles++;
    const body = article[1];
    const page = rel(file, dist);
    const opens = (body.match(/<details\b/g) || []).length;
    const closes = (body.match(/<\/details>/g) || []).length;
    assert.equal(opens, closes, `${page}: unbalanced <details> (${opens} open, ${closes} close)`);
    for (const summary of body.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/g)) {
      assert.ok(!summary[1].includes('```'), `${page}: fence leaked into <summary>: ${summary[1].slice(0, 120)}`);
    }
    for (const block of body.matchAll(detailsBlock)) {
      assert.ok(!/<h2\b/i.test(block[0]), `${page}: <h2> swallowed inside <details>`);
      assert.ok(!/<h3\b/i.test(block[0]), `${page}: <h3> swallowed inside <details>`);
    }
  }
  assert.ok(articles > 20, `only ${articles} article(s) audited`);

  const writeup = await read('posts/ctf/writeup-grey-the-cat-ctf-final-2026.html');
  const article = writeup.match(/<article\b[^>]*\bid="markdownRoot"[^>]*>([\s\S]*?)<\/article>/);
  assert.ok(article, 'writeup article missing');
  const body = article[1];
  assert.equal((body.match(/<details\b/g) || []).length, 8, 'expected 8 <details> blocks');
  assert.equal((body.match(/<\/details>/g) || []).length, 8, 'expected 8 </details> tags');
  const outside = stripDetails(body);
  for (const id of ['fun-facts', 'half-bit-wonder', 'random-brainrot']) {
    assert.match(outside, new RegExp(`<h[1-6]\\b[^>]*\\bid="${id}"`), `heading #${id} must render outside <details>`);
  }
  assert.ok(!body.includes(':::spoiler'), 'literal :::spoiler leaked into article HTML');
});
