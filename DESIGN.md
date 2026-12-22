---
name: Nhan Security Log — Ethereal Deep-Space Observatory
description: Bilingual security, cryptography, and CTF notebook framed as a luminous deep-space observatory with interactive 3D galaxy navigation, Star Atlas search, and a free-roaming pixel pet.
colors:
  void: "#020309"
  deep: "#060913"
  panel: "#0c1020"
  panel-raised: "#12172c"
  ink: "#f4f6fc"
  mist: "#bcc4d8"
  dim: "#959eb8"
  line: "rgb(224 232 255 / 0.12)"
  line-strong: "rgb(224 232 255 / 0.24)"
  glass: "rgb(10 14 28 / 0.78)"
  lens: "rgb(255 255 255 / 0.035)"
  star: "#ffd093"
  nebula: "#b0c0ff"
  aurora: "#88f2c8"
  rose: "#ffa6c0"
typography:
  display:
    fontFamily: "'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.65rem, 1.4rem + 4.2vw, 5.15rem)"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.032em"
  headline:
    fontFamily: "'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.1rem, 1.45rem + 2.4vw, 3.6rem)"
    fontWeight: 500
    lineHeight: 1.08
    letterSpacing: "-0.03em"
  editorial-accent:
    fontFamily: "'Newsreader Variable', ui-serif, Georgia, serif"
    fontWeight: 400
    letterSpacing: "-0.005em"
  body:
    fontFamily: "'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.76
    letterSpacing: "0em"
  mono-label:
    fontFamily: "'JetBrains Mono Variable', ui-monospace, 'SFMono-Regular', monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.08em"
  math:
    fontFamily: "'KaTeX_Main', 'Times New Roman', serif"
    fontWeight: 400
rounded:
  sm: "12px"
  md: "16px"
  lg: "28px"
  pill: "9999px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "24px"
  lg: "48px"
  xl: "80px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.void}"
    rounded: "{rounded.pill}"
    padding: "0 22px"
    height: "48px"
  button-ghost:
    backgroundColor: "rgb(8 11 22 / 0.72)"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 22px"
    height: "48px"
  chip-default:
    backgroundColor: "rgb(12 16 32 / 0.72)"
    textColor: "{colors.mist}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "36px"
  chip-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.void}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "36px"
  observatory-glass:
    backgroundColor: "rgb(10 14 28 / 0.78)"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "28px"
---

# Design System: Nhan Security Log — Ethereal Deep-Space Observatory

## Overview

**Creative North Star: "The Ethereal Deep-Space Observatory"**

The site is a quiet midnight observatory built for reading dense cryptography, malware, and CTF notes while feeling suspended beside a luminous spiral galaxy. Deep void surfaces recede so starlight, mathematical typography, and astronomical glass instruments hold the eye without visual clutter.

Depth comes from atmospheric translucency and soft starlight rims rather than hard boxed walls or generic SaaS metric cards. Every refinement protects the openness of the spiral sky while guaranteeing crisp WCAG AA legibility, comfortable bilingual reading measure, and effortless navigation across desktop, tablet, and phone.

**Key Characteristics:**
- Luminous procedural Three.js Milky Way on desktop and a lightweight twinkling portrait nebula sky on mobile.
- Feathered local scrims behind standalone copy so the surrounding galaxy stays open and glowing.
- Tinted astronomical glass (`12–16px` blur, hairline starlight border) that frames content without feeling heavy or opaque.
- Bilingual Vietnamese + English precision typography paired with crisp monospace code/telemetry and KaTeX mathematics.
- Consistent category-star chromatic coding across articles, archives, `⌘K` search, and `/universe.html` spiral arms.

## Colors

A dark astronomical palette anchored in velvet obsidian with four celestial category accents tuned for high contrast on deep space.

### Primary
- **Starlight Gold** (`#ffd093`): Primary warm focus and emphasis color — active focus rings, italic hero highlights, CTF writeups arm, thrown pet star, and active chapter indicator.

### Secondary
- **Nebula Periwinkle** (`#b0c0ff`): Learning notes category accent, active TOC and technical link highlight, and cool silhouette glow.

### Tertiary
- **Aurora Mint** (`#88f2c8`): Projects category accent and quiet status indicator.
- **Dust Rose** (`#ffa6c0`): Life category accent and playful pixel-pet heart feedback.

### Neutral
- **Obsidian Void** (`#020309`): Canonical canvas and HTML root ground behind the galaxy and starfield.
- **Deep Space** (`#060913`): Article reading stage and inset media ground.
- **Instrument Panel** (`#0c1020`): Floating glass controls, search trigger, chips, and code blocks.
- **Raised Panel** (`#12172c`): Hover elevation for interactive pills and list rows.
- **Starlight Ink** (`#f4f6fc`): Primary headings and foreground text (`19.1:1` on Void, `17.5:1` on Panel).
- **Atmospheric Mist** (`#bcc4d8`): Secondary prose and summaries (`11.8:1` on Void).
- **Quiet Dim** (`#959eb8`): Metadata, timestamps, and tertiary labels (`7.7:1` on Void; never used without dark backing over bright galaxy arms).
- **Hairline Starlight** (`rgb(224 232 255 / 0.12)`): Delicate structural borders and dividers.
- **Strong Rim** (`rgb(224 232 255 / 0.24)`): Interactive control borders and active glass rims.
- **Header Glass** (`--color-glass`, `rgb(10 14 28 / 0.78)`): Tint of every header capsule. Keeps Mist at `>= 4.5:1` even over pure white; do not lower it.
- **Lens Fill** (`--color-lens`, `rgb(255 255 255 / 0.035)`): Fill of the nav lens. Mist under the lens over white is `5.2:1`; a brighter fill eats that margin.

### Named Rules
**The Local-Scrim Rule.** Never darken the entire desktop viewport to fix headline contrast. Wrap standalone copy floating over the galaxy in a soft radial feathered scrim (`.cosmic-scrim`) that guarantees `>= 4.5:1` contrast directly behind the text while fading smoothly to `transparent` so the spiral arms remain luminous.

**The Single-Token Rule.** All component surfaces, borders, badges, and interactive states draw from `@theme` CSS tokens (`global.css`); avoid ad-hoc hardcoded hex values in pages or scripts.

## Typography

**Display & Body Font:** `Inter Tight Variable` (self-hosted via Fontsource with full Vietnamese subset)
**Editorial Accent Font:** `Newsreader Variable` italic (self-hosted with Vietnamese subset; reserved sparingly for poetic English phrases)
**Code & Telemetry Font:** `JetBrains Mono Variable` (self-hosted with Vietnamese subset)

**Character:** Tight, contemporary geometric sans headings balanced by generous, unhurried body prose, crisp technical monospace for code and coordinates, and sparing italic serif touches that give the observatory a literary voice.

### Hierarchy
- **Display (Hero H1)** (`500`, `clamp(2.65rem, 1.4rem + 4.2vw, 5.15rem)`, `1.05`, tracking `-0.032em`): Homepage opening headline only; single DOM text source (never duplicated with `.sr-only` clones).
- **Headline (Chapter H2)** (`500`, `clamp(2.1rem, 1.45rem + 2.4vw, 3.6rem)`, `1.08`, tracking `-0.03em`): Unified single scale for all homepage chapter headings.
- **Article Title (H1)** (`500`, `clamp(2rem, 1.35rem + 2.4vw, 3.4rem)`, `1.14`, tracking `-0.022em`): Tuned for Vietnamese stacked diacritics without vertical collision.
- **Prose Headings (H2–H4)** (`500`, `1.3` line-height): Spacious vertical clearance for Vietnamese tone marks (`ệ`, `ổ`, `ữ`) and inline math.
- **Body Prose** (`400`, `18px` desktop / `17px` mobile, `1.76` line-height, `--prose-measure: 60ch` → **65–75 characters/line**): Optimized for long technical reading while allowing code blocks, tables, and display KaTeX to use full container width.
- **Mono Telemetry & Metadata** (`400`, `>= 12px`, `0.08em` tracking): Dates, reading time, tags, HUD coordinates, and code blocks; no micro-labels under `12px`.

### Named Rules
**The Single-Text-Source Rule.** Animated headings split words inline within one DOM text node — never duplicate heading text via an `.sr-only` sibling + `aria-hidden` visual clone.

**The Vietnamese Breathing Rule.** Any heading that may render Vietnamese stacked diacritics uses `line-height >= 1.14` (display/article H1) or `>= 1.28` (prose H2–H4) and tracking no tighter than `-0.024em`.

## Layout

A centered `.shell` container (`max-width: 1240px`, fluid `padding-inline: clamp(16px, 4vw, 40px)`) frames all editorial and archive content while leaving an open right gutter on wide screens (`>= 1420px`) for unobtrusive instrument rails.

- **Homepage chapters:** 6 camera-flight sections sized at `76–88svh` (`Hero ~92svh`) with balanced vertical rhythm — eliminating `500–944px` empty gaps while giving each galaxy pose room to breathe.
- **Article layout:** Two-column desktop reading grid (`lg+`) pairing a `65–75ch` prose lane with a sticky right-hand TOC (`256px`); single column on `< 1024px` with zero horizontal page overflow (`inline` and `display` KaTeX, code blocks, and tables all contain scroll internally).
- **Navigation breakpoints:** Three floating capsules (Brand, Nav, Search) with no bar behind them in any scroll state on desktop (`>= 1024px`); single cohesive full-width top bar on tablet/mobile (`< 1024px`) with `44×44px` touch targets.
- **Z-Index Ladder (normative):**
  - `-10`: Far-field backdrop (Three.js galaxy, mobile sky canvas, CSS starfield)
  - `0` (trapped inside `fixed inset-0` wrapper): `/universe.html` star markers (`1000 - depth`)
  - `10`: Main content sections and footer
  - `20`: Pixel pet free-roaming overlay (`pointer-events: none`; sprite hitbox `auto`)
  - `30`: Homepage bottom HUD (`.js`/WebGL-gated) & `/universe.html` top/bottom chrome
  - `35`: Pixel pet wide-desktop vertical dock (`>= 1420px` and viewport height `>= 680px`)
  - `40`: Homepage chapter rail & `/universe.html` selected-star card
  - `45`: `/universe.html` accessible star list overlay
  - `50`: Fixed header, mobile menu drawer, and compact pixel pet popover (`< 1420px`)
  - `60`: Article reading progress bar (`3px`)
  - `100`: Focus-visible skip-to-content link
  - `120`: Command toast
  - Top Layer (`showModal()`): `⌘K` Command Palette and Article Image Lightbox dialogs

## Elevation & Depth

Depth is expressed through **telescopic glass translucency** and subtle top-edge starlight highlights rather than heavy drop shadows or solid opaque walls.

### Glass & Shadow Vocabulary
- **Observatory Glass (`.glass`)**: `linear-gradient(168deg, rgb(14 18 34 / 0.80) 0%, rgb(6 9 18 / 0.88) 100%)`, `1px solid var(--color-line)`, `backdrop-filter: blur(14px) saturate(135%)`, `inset 0 1px 0 rgb(255 255 255 / 0.09)`, `0 20px 56px -20px rgb(0 0 0 / 0.72)`.
- **Instrument Pill (`.hud-pill`)**: `rgb(6 9 19 / 0.82)`, `1px solid var(--color-line)`, `backdrop-filter: blur(12px) saturate(130%)`.
- **Header Glass (`.lg-surface`, `.lg-capsule`)**: `--color-glass`, `blur(14px) saturate(135%)`, `inset 0 1px 0` highlight and a masked `1px` specular rim, monochrome and bright on two opposite corners. Below `768px` there is no backdrop blur anywhere in the header or on the pet controls; the bar fill rises to `0.98` and buttons to `0.95` instead.
- **Refracting Glass (nav capsule, `>= 1024px`, Chromium)**: the same tint over an SVG displacement filter that bends the page at the capsule's edge. Only the nav and its lens carry an SVG filter. Other browsers get Header Glass.
- **Feathered Local Scrim (`.cosmic-scrim`)**: Radial dark-void mist behind standalone copy over the galaxy (`rgb(2 3 9 / 0.84)` center fading smoothly to `transparent`), zero hard box edges.

### Named Rules
**The Translucent-Observatory Rule.** Keep glass blur light (`12–16px`) and translucent so the starfield subtly breathes behind surfaces, reserving higher opacity (`0.84–0.90`) strictly for interactive modals and badges needing guaranteed text contrast. One exception: the refracting nav capsule blurs by about `2px`, because a heavier blur would hide the bending that makes it read as glass.

**The Open-Ancestor Rule.** No ancestor of the nav glass (`header`, `.shell`, `<nav>`) may carry `backdrop-filter`, `filter`, `opacity`, `mask`, `clip-path`, `mix-blend-mode` or `view-transition-name` at `>= 1024px`; any of them cuts the glass off from the page. Put new material on a sibling layer.

## Shapes

Generous pill capsules (`9999px`) for interactive buttons, chips, navigation, and compact pet rails; softly rounded instrument cards (`24–28px`) for editorial containers; subtle `12–16px` corners for inset code blocks and media frames.

## Components

### Buttons
Tactile pill controls with uniform `48px` height for page CTAs and `44px` circular icon controls for utility instruments.
- **Primary (`.btn-primary`):** Starlight Ink (`#f4f6fc`) fill, Void (`#020309`) text, `9999px` radius, `48px` height, subtle `-1px` hover lift.
- **Ghost (`.btn-ghost`):** Translucent void (`rgb(8 11 22 / 0.72)`), `1px solid var(--color-line-strong)`, Starlight Ink text, `48px` height.
- **Circular Instrument (`44×44px`):** Used uniformly for `/universe.html` zoom controls, modal close buttons, mobile header triggers, and pixel pet dock/popover controls.
- **Focus state:** Global `2px solid var(--color-star)` with `3px` offset (`:focus-visible`).

### Chips & Badges
Compact pill filters and metadata counters (`>= 12px` mono/sans) with guaranteed `>= 4.5:1` contrast in both resting and active states.
- **Active filter chip:** `#f4f6fc` fill with `#020309` label and `rgb(2 3 9 / 0.86)` count (`>= 15:1` contrast).
- **Card count badge:** Deep void backing (`rgb(2 3 9 / 0.84)`), `1px solid var(--color-line-strong)`, Mist text (`>= 10:1` contrast).

### Navigation
- **Desktop (`>= 1024px`):** Three `52px` glass capsules: Brand (`nhan / security log`, two lines), Nav, and Search (`⌘K`), plus the conditional pet trigger (`< 1420px`). Link targets inside the nav stay `44px`. The gaps between capsules let clicks through to the page.
- **Current item:** a quiet `11%` white pill rendered inside the current link; it slides between pages. Home and 404 have none.
- **Nav lens (the one authored motion moment, `>= 1024px`):** pressing or dragging the nav raises a lens that magnifies the label with slight colour fringes, follows the pointer on a spring (damping ratio about `0.78`), and is not rendered at rest. Releasing on or within `28px` above/below the nav opens the nearest link; releasing elsewhere cancels. Off under reduced motion, reduced transparency, more contrast and forced colors.
- **Tablet & Mobile (`< 1024px`):** Cohesive full-width frosted observatory bar uniting brand, links (`md–lg`), and `44×44px` action buttons (`Pet`, `Search`, `Menu`) with the specular rim and a press response but no lens, eliminating stray actions outside the bar.

### Signature Components
- **Star Atlas (`⌘K` Command Palette):** Native `<dialog>` search/navigation launcher with scope tabs, recent history, keyboard arrows/Ctrl-N/P, and accessible `>= 32px` close/clear controls.
- **Phone menu:** The two bars morph into an X (340ms); a `void/70` dim (no blur) covers the locked page. Closes on Esc, a tap outside, or the button, and focus returns to the button.
- **Slim controls on touch:** Chips stay `32px` tall and text links keep their size; an invisible `44px` box (`.chip`, `.tap`) takes the tap, and `.chip-row` opens to a `12px` row gap so boxes never overlap.
- **Universe Map (`/universe.html`):** Interactive 3D spiral galaxy where each post is a category-colored star (`44×44px` invisible hit target around the luminous star dot), filterable by arm, with a full accessible star list fallback.
- **Free-Roaming 2D Pixel Pet (`PixelPet.astro`):** MIT-licensed vendored sprites (`fox`, `akita`, `crab`, `rubber-duck`) roaming freely in 2D (`z-index: 20`, `pointer-events: none` overlay), controlled via a wide-desktop right-margin vertical rail (`>= 1420px`, height `>= 680px`) or header trigger + transient popover (`< 1420px`), with `>= 4.5:1` backed `zZz` sleep tag and static frame-0 freeze under reduced motion.

## Do's and Don'ts

### Do:
- **Do** use `.cosmic-scrim` behind standalone text floating over the galaxy so contrast always exceeds `4.5:1` while keeping the surrounding sky open.
- **Do** keep article body paragraphs at `65–75ch` (`--prose-measure: 60ch`) and guard both inline and display KaTeX against mobile horizontal overflow.
- **Do** pause every animation loop (`GalaxyEngine`, `Lenis`, `mobile-sky`, `PixelPet`) when `document.hidden` is true or `prefers-reduced-motion: reduce` is active.
- **Do** give every interactive control keyboard access, clear `aria-label` / `aria-current`, and `>= 44×44px` hit areas on touch viewports.

### Don't:
- **Don't** add vanity hero stat-bars, pulsing `animate-ping` dots on static copy, decorative em-dash chains in UI chrome, or labels smaller than `12px`.
- **Don't** flatten the galaxy behind an opaque wall or inject decorative placeholder images into archive pages just to chase generic SaaS linter scores.
- **Don't** duplicate heading text in the DOM (`sr-only` + visual clone) or nest cards inside cards.
- **Don't** alter author body prose, math formulas, historical URLs, or the protected draft `posts/life-the-first-viasm-with-crypto.md`.
