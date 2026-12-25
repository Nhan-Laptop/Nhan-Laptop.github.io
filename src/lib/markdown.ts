/**
 * Markdown pipeline for the posts/ folder.
 *
 * Ported from the former build.js so every article renders exactly as before:
 * frontmatter (with legacy inline `Date:` / `Tags:` / `Summary:` fallbacks),
 * HackMD syntax, marked + highlight.js + KaTeX, and local image dimensions.
 * New: heading ids and a table of contents.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Marked } from 'marked';
import { markedHighlight } from 'marked-highlight';
import hljs from 'highlight.js';
import katex from 'katex';
import markedKatex from 'marked-katex-extension';

export interface PostMeta {
  date: string;
  tags: string[];
  summary: string;
  status?: string;
  lang?: string;
}

export interface Heading {
  depth: number;
  id: string;
  text: string;
}

/* ------------------------------------------------------------------ metadata */

function parseYamlScalar(value = ''): string {
  const t = String(value).trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1);
  }
  return t;
}

function parseFrontmatter(markdown: string) {
  const match = markdown.match(/^\s*---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
  const meta = { found: false, date: '', tags: [] as string[], summary: '', status: '', lang: '' };
  if (!match) return meta;
  meta.found = true;
  let key = '';
  for (const line of match[1].split('\n')) {
    const keyMatch = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (keyMatch) {
      key = keyMatch[1].toLowerCase();
      const value = parseYamlScalar(keyMatch[2]);
      if (key === 'date') meta.date = value;
      if (key === 'summary') meta.summary = value;
      if (key === 'status') meta.status = value;
      if (key === 'lang') meta.lang = value.toLowerCase();
      if (key === 'tags' && /^\[.*\]$/.test(value)) {
        meta.tags = value.slice(1, -1).split(',').map(parseYamlScalar).filter(Boolean);
      }
      continue;
    }
    const item = line.match(/^\s*-\s*(.+)$/);
    if (key === 'tags' && item) meta.tags.push(parseYamlScalar(item[1]));
  }
  return meta;
}

export function parseMarkdownMetadata(markdown: string): PostMeta {
  const fm = parseFrontmatter(markdown);
  const dateMatch = markdown.match(/^\s*(?:\*\*)?Date:\s*(?:\*\*)?(.+)$/im);
  const tagsMatch = markdown.match(/^\s*(?:\*\*)?Tags:\s*(?:\*\*)?(.+)$/im);
  const summaryMatch = markdown.match(/^\s*(?:\*\*)?Summary:\s*(?:\*\*)?(.+)$/im);

  const rawDate = fm.date || (dateMatch ? dateMatch[1].trim() : '');
  const iso = rawDate.match(/\b(20\d{2}-\d{2}-\d{2})\b/);

  const inlineTags = tagsMatch ? tagsMatch[1].trim().match(/#[A-Za-z0-9_-]+/g) || [] : [];
  const tags = [...new Set((fm.tags.length ? fm.tags : inlineTags).map((t) => t.replace(/^#/, '').toLowerCase()))];

  const summary = fm.summary || (summaryMatch ? summaryMatch[1].trim() : '');
  return { date: iso ? iso[1] : '', tags, summary, status: fm.status || '', ...(fm.lang ? { lang: fm.lang } : {}) };
}

export function stripMetadataLines(markdown: string): string {
  return markdown
    .replace(/^\s*---\s*\n[\s\S]*?\n---\s*(?:\n|$)/, '')
    .replace(/^\s*(?:\*\*)?Date:\s*(?:\*\*)?.*\n?/gim, '')
    .replace(/^\s*(?:\*\*)?Tags:\s*(?:\*\*)?.*\n?/gim, '')
    .replace(/^\s*(?:\*\*)?Summary:\s*(?:\*\*)?.*\n?/gim, '')
    .replace(/\n{3,}/g, '\n\n');
}

const MATH_SYMBOLS: Record<string, string> = {
  '\\rightarrow': '→',
  '\\leftarrow': '←',
  '\\leftrightarrow': '↔',
  '\\gets': '←',
  '\\to': '→',
  '\\bullet': '·',
  '\\cdot': '·',
  '\\times': '×',
  '\\oplus': '⊕',
  '\\otimes': '⊗',
  '\\equiv': '≡',
  '\\leq': '≤',
  '\\geq': '≥',
  '\\neq': '≠',
  '\\le': '≤',
  '\\ge': '≥',
  '\\ne': '≠',
  '\\in': '∈',
  '\\notin': '∉',
  '\\subset': '⊂',
  '\\supset': '⊃',
  '\\approx': '≈',
  '\\sim': '∼',
  '\\propto': '∝',
  '\\infty': '∞',
  '\\sum': 'Σ',
  '\\prod': 'Π',
  '\\partial': '∂',
  '\\nabla': '∇',
  '\\forall': '∀',
  '\\exists': '∃',
  '\\ldots': '…',
  '\\cdots': '…',
  '\\dots': '…',
  '\\mod': ' mod ',
  '\\bmod': ' mod ',
  '\\pmod': ' mod ',
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\delta': 'δ',
  '\\epsilon': 'ε',
  '\\varepsilon': 'ε',
  '\\zeta': 'ζ',
  '\\eta': 'η',
  '\\theta': 'θ',
  '\\lambda': 'λ',
  '\\mu': 'μ',
  '\\nu': 'ν',
  '\\xi': 'ξ',
  '\\pi': 'π',
  '\\rho': 'ρ',
  '\\sigma': 'σ',
  '\\tau': 'τ',
  '\\phi': 'φ',
  '\\varphi': 'φ',
  '\\chi': 'χ',
  '\\psi': 'ψ',
  '\\omega': 'ω',
  '\\Gamma': 'Γ',
  '\\Delta': 'Δ',
  '\\Lambda': 'Λ',
  '\\Sigma': 'Σ',
  '\\Phi': 'Φ',
  '\\Psi': 'Ψ',
  '\\Omega': 'Ω',
};

const MATH_SYMBOL_RE = new RegExp(
  `(?:${Object.keys(MATH_SYMBOLS)
    .sort((a, b) => b.length - a.length)
    .map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})(?![A-Za-z])`,
  'g',
);

/** Turns a small LaTeX fragment into readable plain text (never emits raw TeX). */
function mathToText(expr: string): string {
  return expr
    .replace(/\\(?:left|right|big|Big|bigg|Bigg|displaystyle|textstyle)\b/g, ' ')
    .replace(/\\(?:mathbb|mathcal|mathfrak|mathscr|mathsf|mathtt|mathbf|mathrm|mathit|text|textbf|operatorname)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:mathbb|mathcal|mathfrak|mathscr|mathsf|mathtt|mathbf|mathrm|mathit|text|textbf|operatorname)\b/g, ' ')
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(MATH_SYMBOL_RE, (cmd) => MATH_SYMBOLS[cmd] ?? ' ')
    .replace(/\\(?:quad|qquad|,|;|:|!|\s)/g, ' ')
    .replace(/\\[A-Za-z]+\*?/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\\/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasMeaningfulText(line: string): boolean {
  const stripped = line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[*_`~|>#-]/g, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(stripped)) return false;
  if (/^(?:category|date|tags|summary)\s*:/i.test(stripped)) return false;
  return true;
}

export function extractDescription(markdown: string): string {
  let text = stripMetadataLines(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<details[\s\S]*?<\/details>/gi, ' ')
    .replace(/<summary>[\s\S]*?<\/summary>/gi, ' ')
    .replace(/^\s*:::[^\n]*$/gm, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\\\[[\s\S]*?\\\]/g, ' ');

  text = text
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, expr: string) => ` ${mathToText(expr)} `)
    .replace(/\$([^$\n]+)\$/g, (_, expr: string) => ` ${mathToText(expr)} `)
    .replace(/\$/g, ' ');

  const paragraph: string[] = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t) {
      if (paragraph.length) break;
      continue;
    }
    if (/^(#|>|!\[|\$\$|[-*+]\s+|\d+\.\s+|`|<|:::|\[[^\]]+\]:)/.test(t)) continue;
    if (/^(\*\*)?(Tags|Date|Summary):/i.test(t)) continue;
    if (/^[-*_=]{3,}$/.test(t)) continue;
    if (!hasMeaningfulText(t)) continue;
    if (t.endsWith(':') && t.length < 60) {
      if (paragraph.length) break;
      continue;
    }
    paragraph.push(t);
    if (paragraph.join(' ').length >= 180) break;
  }

  let description = paragraph
    .join(' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\\[A-Za-z]+\*?/g, ' ')
    .replace(/\$+/g, ' ')
    .replace(/\.{3,}/g, '…')
    .replace(/…+/g, '…')
    .replace(/[!?]{2,}/g, '')
    .replace(/\s+([,.;:!?…])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[:\s]+$/, '')
    .trim();

  if (!description) return '';
  if (description.length > 200) {
    description = `${description.slice(0, 199).replace(/[\s,;:.–-]+$/, '')}…`;
  }
  return description;
}

/* ------------------------------------------------------------------ HackMD */

export function preprocessHackmdMarkdown(input: string): string {
  let text = input.replace(/\r\n/g, '\n');

  // 1) HackMD line-number suffix: ```python! -> ```python
  text = text.replace(/^```([A-Za-z0-9_+\-]+)![ \t]*$/gm, '```$1');

  // 2) Mask fenced code blocks so literal `:::` inside code never triggers or
  //    terminates spoilers/callouts, while code inside spoilers survives intact.
  const fences: string[] = [];
  const sourceLines = text.split('\n');
  const maskedLines: string[] = [];
  for (let i = 0; i < sourceLines.length; i++) {
    const line = sourceLines[i];
    const trimmed = line.trim();
    const opener = trimmed.match(/^(`{3,}|~{3,})/);
    if (!opener || (opener[1][0] === '`' && trimmed.slice(opener[1].length).includes('`'))) {
      maskedLines.push(line);
      continue;
    }
    const char = opener[1][0];
    const len = opener[1].length;
    const closeRe = new RegExp(`^${char === '`' ? '`' : '~'}{${len},}[ \\t]*$`);
    let close = -1;
    for (let j = i + 1; j < sourceLines.length; j++) {
      if (closeRe.test(sourceLines[j].trim())) {
        close = j;
        break;
      }
    }
    if (close === -1) {
      // Unclosed fence: leave the lines untouched.
      maskedLines.push(line);
      continue;
    }
    const token = `@@FENCE_${fences.length}@@`;
    fences.push(sourceLines.slice(i, close + 1).join('\n'));
    maskedLines.push(token);
    i = close;
  }
  text = maskedLines.join('\n');

  // 3) :::spoiler -> <details> (full lines, horizontal whitespace only)
  text = text.replace(/^:::spoiler(?:[ \t]+([^\n]+))?[ \t]*\n([\s\S]*?)\n:::[ \t]*$/gm, (_, title, body) => {
    const safeTitle = (title || 'Bấm để xem chi tiết').trim();
    return `<details>\n<summary>${safeTitle}</summary>\n\n${body}\n\n</details>`;
  });

  // 4) :::info / :::warning / :::success / :::danger / :::note / :::tip -> labelled callouts
  const CALLOUT_LABELS: Record<string, string> = {
    note: 'NOTE',
    info: 'INFO',
    tip: 'TIP',
    warning: 'WARNING',
    danger: 'CAUTION',
    success: 'SUCCESS',
  };
  text = text.replace(/^:::(info|warning|success|danger|note|tip)[ \t]*\n([\s\S]*?)\n:::[ \t]*$/gm, (_, kind, body) => {
    const label = CALLOUT_LABELS[kind] || 'NOTE';
    return `<div class="callout callout-${kind}" role="note" data-callout="${label}">\n\n${body}\n\n</div>`;
  });

  // 5) Restore fenced code blocks verbatim.
  text = text.replace(/@@FENCE_(\d+)@@/g, (_, index) => fences[Number(index)]);

  // 6) Normalise inline LaTeX delimiters and wrap bare LaTeX block lines.
  const lines = text.split('\n');
  const out: string[] = [];
  let inCode = false;
  let inMath = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inCode = !inCode;
      out.push(line);
      continue;
    }
    if (inCode) {
      out.push(line);
      continue;
    }
    if (/^\$\$$/.test(trimmed)) {
      inMath = !inMath;
      out.push(line);
      continue;
    }
    if (inMath) {
      out.push(line);
      continue;
    }
    let normal = line.replace(/\\\((.+?)\\\)/g, (_, expr) => `$${expr}$`);
    // Wrap bare inline environments — but not ones already inside $…$ / $$…$$ on this line.
    normal = normal.replace(/\\begin\{([A-Za-z*]+)\}(.+?)\\end\{\1\}/g, (whole, env, body, offset: number, str: string) => {
      const dollarsBefore = (str.slice(0, offset).match(/(?<!\\)\$/g) || []).length;
      return dollarsBefore % 2 === 1 || /(?<!\\)\$\$/.test(str.slice(0, offset)) ? whole : `$\\begin{${env}}${body}\\end{${env}}$`;
    });
    const nt = normal.trim();
    const begin = nt.match(/^\\\\begin\{([^}]+)\}/);
    if (begin) {
      const env = begin[1];
      const block = [normal];
      let j = i;
      const endRe = new RegExp(`\\\\\\\\end\\{${env.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`);
      while (j + 1 < lines.length && !endRe.test(block[block.length - 1].trim())) {
        j += 1;
        block.push(lines[j].replace(/\\\((.+?)\\\)/g, (_, expr) => `$${expr}$`));
      }
      out.push('', '$$', ...block, '$$', '');
      i = j;
      continue;
    }
    if (/^\\\\fbox\{/.test(nt)) {
      out.push('', '$$', normal, '$$', '');
      continue;
    }
    out.push(normal);
  }

  let normalized = out.join('\n');
  const protectedBlocks: string[] = [];
  normalized = normalized.replace(/```[\s\S]*?```|\$\$[\s\S]*?\$\$/g, (block) => {
    const token = `@@BLOCK_${protectedBlocks.length}@@`;
    protectedBlocks.push(block);
    return token;
  });
  normalized = normalized.replace(
    /(^|\n)(\\begin\{([A-Za-z*]+)\}[\s\S]*?\\end\{\3\})(?=\n|$)/g,
    (_, prefix, block) => `${prefix}\n$$\n${block}\n$$\n`,
  );
  normalized = normalized.replace(/(^|\n)(\\fbox\{[\s\S]*?\})(?=\n|$)/g, (_, prefix, block) => `${prefix}\n$$\n${block}\n$$\n`);
  return normalized.replace(/@@BLOCK_(\d+)@@/g, (_, index) => protectedBlocks[Number(index)]);
}

/* ------------------------------------------------------------------ render */

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'section';
}

function stripTags(html: string) {
  return html
    .replace(/<annotation[\s\S]*?<\/annotation>/g, '')
    .replace(/<span class="katex-mathml">[\s\S]*?<\/span>(?=<span class="katex-html")/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function createMarked(headings: Heading[]) {
  const used = new Map<string, number>();
  const marked = new Marked({ gfm: true, breaks: false });
  marked.use(
    markedHighlight({
      langPrefix: 'hljs language-',
      highlight(code, lang) {
        if (lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang }).value;
        return hljs.highlightAuto(code).value;
      },
    }),
  );
  // nonStandard: also accept $$..$$ inside a paragraph and $x$ next to punctuation (common in HackMD notes).
  marked.use(markedKatex({ throwOnError: false, strict: 'ignore', output: 'htmlAndMathml', nonStandard: true, katex } as any));
  marked.use({
    renderer: {
      heading(this: any, token: any) {
        const inner = this.parser.parseInline(token.tokens);
        const plain = stripTags(inner);
        const base = slugify(plain);
        const n = used.get(base) || 0;
        used.set(base, n + 1);
        const id = n ? `${base}-${n}` : base;
        if (token.depth >= 2 && token.depth <= 3) headings.push({ depth: token.depth, id, text: plain });
        return `<h${token.depth} id="${id}"><a class="heading-anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${inner}</h${token.depth}>\n`;
      },
    },
  });
  return marked;
}

/* ------------------------------------------------------------------ images */

export function imageDimensions(buffer: Buffer): [number, number] | null {
  if (buffer.length >= 24 && buffer.subarray(1, 4).toString() === 'PNG') {
    return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
  }
  if (buffer.length < 30 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  const type = buffer.toString('ascii', 12, 16);
  if (type === 'VP8X') return [1 + buffer.readUIntLE(24, 3), 1 + buffer.readUIntLE(27, 3)];
  if (type === 'VP8 ') return [buffer.readUInt16LE(26) & 16383, buffer.readUInt16LE(28) & 16383];
  if (type === 'VP8L') {
    const bits = buffer.readUInt32LE(21);
    return [(bits & 16383) + 1, ((bits >>> 14) & 16383) + 1];
  }
  return null;
}

/** Adds lazy-loading and intrinsic sizes to local images (resolved inside public/). */
function enhanceImages(html: string, publicDir: string, postDir: string): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    let out = tag;
    if (!/\bloading=/.test(out)) out = out.replace('<img', '<img loading="lazy"');
    if (!/\bdecoding=/.test(out)) out = out.replace('<img', '<img decoding="async"');
    if (/\bwidth=/.test(out) && /\bheight=/.test(out)) return out;
    const src = out.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    if (!src || /^(?:[a-z]+:|\/\/)/i.test(src)) return out;
    try {
      const target = src.startsWith('/')
        ? path.join(publicDir, decodeURIComponent(src))
        : path.resolve(path.join(publicDir, 'posts', postDir), decodeURIComponent(src));
      if (!target.startsWith(publicDir + path.sep)) return out;
      const size = imageDimensions(readFileSync(target));
      if (!size) return out;
      if (!/\bwidth=/.test(out)) out = out.replace('<img', `<img width="${size[0]}"`);
      if (!/\bheight=/.test(out)) out = out.replace('<img', `<img height="${size[1]}"`);
    } catch {
      /* Missing assets are reported by the link test. */
    }
    return out;
  });
}

export interface RenderResult {
  html: string;
  headings: Heading[];
  title: string;
  words: number;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Server-render the code language bar + copy button (zero CLS, works without JS). */
function enhanceCodeBlocks(html: string): string {
  return html.replace(/<pre><code(?:\s+class="([^"]*)")?>([\s\S]*?)<\/code><\/pre>/g, (_match, classAttr: string | undefined, code: string) => {
    const classes = classAttr || '';
    const langMatch = classes.match(/(?:^|\s)language-([A-Za-z0-9_+-]+)/);
    const lang = langMatch ? langMatch[1] : 'text';
    const classOut = classes ? ` class="${classes}"` : '';
    const visual = lang.toLowerCase() === 'text' ? 'plain' : lang;
    return `<pre><div class="code-bar"><span class="code-lang">${escapeHtml(visual)}</span><button type="button" class="code-copy" aria-label="Copy ${escapeHtml(lang)} code">Copy</button></div><code${classOut}>${code}</code></pre>`;
  });
}

/** Render one post's raw Markdown. `postDir` is its folder below posts/, e.g. "ctf". */
export function renderPost(raw: string, publicDir: string, postDir: string): RenderResult {
  const headings: Heading[] = [];
  const marked = createMarked(headings);
  const body = preprocessHackmdMarkdown(stripMetadataLines(raw));
  const title = (raw.match(/^#\s+(.*)$/m) || [null, 'Untitled'])[1]!.trim();

  const warn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (/No character metrics/i.test(String(args[0] || ''))) return;
    warn(...args);
  };
  let html: string;
  try {
    html = (marked.parse(body) as string).replace(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>\s*/i, '');
  } finally {
    console.warn = warn;
  }
  html = enhanceCodeBlocks(enhanceImages(html, publicDir, postDir))
    .replace(/<table>/g, '<div class="table-wrap" role="region" aria-label="Scrollable table" tabindex="0"><table>')
    .replace(/<\/table>/g, '</table></div>');

  const words = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return { html, headings, title, words };
}
