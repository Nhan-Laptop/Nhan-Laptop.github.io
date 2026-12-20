# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary readers:** CTF players, cryptography learners, security students, and engineers reading long-form bilingual (Vietnamese and English) technical notes, competition writeups, and malware analysis series.
- **Secondary visitors:** Peers, recruiters, and collaborators exploring research prototypes (`pi-ctf-solver`, verifier-guided RAG for crypto) and personal logs.

## Product Purpose

Personal technical blog and security log of Nguyen Trong Nhan (`https://nhan-laptop.github.io`), publishing reproducible CTF writeups, cryptography and protocol study notes (lattices, NTT, HE/BFV, IBE/HIBE, PKEET, PRNG, mTLS, onion routing), a 5-part Malware for Beginners series, tool prototypes, and travel/semester logs. Success means fast, legible long-form technical reading paired with a memorable, deeply atmospheric cosmic identity that never obstructs reading.

## Positioning

A technical security notebook presented as an interactive astronomical observatory: every published post is a navigable star along spiral arms in `/universe.html`, searchable instantly via the Star Atlas `⌘K` command palette, and accompanied by an unobtrusive MIT-licensed free-roaming 2D pixel pet.

## Operating Context

- Built with **Astro 7**, **Tailwind CSS 4**, **Three.js**, **Lenis**, `marked`, `highlight.js`, and **KaTeX**.
- Deployed as static HTML to GitHub Pages via `.github/workflows/deploy.yml` on push to `main` (supporting sub-path fork previews via `SITE_BASE`).
- Markdown sources live in topic folders under `posts/` (`cryptography/`, `ctf/`, `malware-binary/`, `security-protocols/`, `tools/`, `projects/`, `life/`), with self-hosted media in `public/assets/`.

## Capabilities and Constraints

- **Stable historical URLs (`build.format: 'preserve'`):** `posts/<topic>/<basename>.html`, `posts/life/daily-semester-log.html`, `categories/{index,writeup,learning,project,life}.html`, `tags/index.html`, `universe.html`, `rss.xml`, `search-index.json`.
- **Protected draft:** `posts/life-the-first-viasm-with-crypto.md` is excluded via `posts/manifest.json` and must never be modified, moved, or published without explicit approval.
- **Author integrity:** Never rewrite author body prose or mathematical derivations in Markdown posts to satisfy linters or build checks.
- **No-JS & Reduced Motion:** Core reading, navigation, poster fallback, and the `/universe.html` accessible star list must remain fully functional without JavaScript; `prefers-reduced-motion: reduce` must eliminate continuous animation loops.
- **Self-hosted assets only:** Fonts (Inter Tight, JetBrains Mono, Newsreader italic with Vietnamese subsets) via Fontsource; pixel pet sprites vendored locally from `tonybaloney/vscode-pets` (MIT, excluding license-restricted `cat`).

## Brand Commitments

- **Identity to preserve:** Deep-space ethereal cosmic observatory, 3D spiral galaxy stage, `/universe.html` interactive star map, Star Atlas `⌘K` command palette, 2-line brand lockup (`nhan / security log`), and free-roaming 2D pixel pet.
- **Anti-reference:** Generic flat SaaS landing-page templates, vanity stat-card strips, and opaque black boxes that flatten or obscure the galaxy backdrop.

## Evidence on Hand

- 27 published entries (26 Markdown posts + hand-written `daily-semester-log.astro`), verified by `tests/site.test.mjs`.
- Real project dashboard screenshot (`public/assets/pi-ctf/dashboard.webp`), 24 WebP malware diagrams (`public/assets/malware/`), PKEET LaTeX/PDF assets, self-hosted portrait (`public/self.webp`), and real engine-rendered `public/galaxy-poster.webp` + `public/og.jpg`.
- No external analytics, testimonials, or marketing claims; never invent metrics or placeholder imagery.

## Product Principles

1. **Atmosphere and legibility coexist:** Depth and cosmic wonder frame the writing without sacrificing WCAG AA contrast or comfortable reading rhythm.
2. **Reading comes first on articles:** Long bilingual Vietnamese/English technical posts with code and LaTeX math prioritize 65–75ch line measure, crisp diacritics, zero mobile page overflow, and keyboard-accessible tools.
3. **Earn every megabyte and frame:** Desktop hardware gets smooth interactive WebGL; mobile homepages and reduced-motion sessions stay instant, cool, and lightweight without losing cosmic character.
4. **Preserve author voice and URLs:** Every refinement enhances presentation, metadata cleanliness, and performance without breaking historical routes or altering article body prose.

## Accessibility & Inclusion

- Target **WCAG 2.1 AA** across desktop, tablet, and mobile: `>= 4.5:1` normal text contrast (`>= 3:1` large text), `>= 44×44px` primary touch targets (strict `>= 24×24px` WCAG 2.5.8 floor), logical heading order (`h1 → h2 → h3`), full keyboard access for search, navigation, TOC, image lightbox, and pet controls, and full `prefers-reduced-motion` + no-JS graceful degradation.
