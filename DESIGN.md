# ElevenLabs — Style Reference

> Warm cream editorial with whispered headlines. A Bauhaus studio notebook — eggshell paper, black ink, a single violet and orange spark for product moments.

**Theme:** light

ElevenLabs runs on a warm-white minimalism: an off-white eggshell canvas (#fdfcfc) holding black type and a single layer of warm taupe surfaces (#f5f3f1). The brand voice is quiet and confident — whisper-weight Waldenburg at 300 carves display headlines with extreme tightness (-0.02em), while Inter at 400/500 carries everything else with calm neutrality. Two accent sparks — vivid violet #0447ff and vivid orange #ff4704 — only ignite inside product visuals (audio spheres, product icons), never as UI chrome. Components stay flat or barely elevated with hairline 1px borders, generous 20px radii on cards, and fully-pilled 9999px buttons. The system feels like a Bauhaus studio on cream paper: restrained, editorial, and technically precise.

## Tokens — Colors

| Name         | Value     | Token                  | Role                                                                                                                                              |
| ------------ | --------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eggshell     | `#fdfcfc` | `--color-eggshell`     | Page canvas, button surfaces, card surfaces — warm off-white rather than clinical white avoids digital glare and gives the site a paper-like calm |
| Warm Taupe   | `#f5f3f1` | `--color-warm-taupe`   | Section bands, feature cards, and secondary surface level — one step deeper than eggshell, creates quiet separation without borders               |
| Stone        | `#ebe8e4` | `--color-stone`        | Hairline borders, dividers, icon plate backgrounds — warm gray that sits between taupe and mid-gray without feeling cold                          |
| Ink          | `#000000` | `--color-ink`          | Primary text, filled buttons, nav, links — pure black anchors the otherwise warm palette and creates the system's only hard contrast              |
| Graphite     | `#44403b` | `--color-graphite`     | Strong secondary text, section labels — barely-warm dark gray for text that needs weight without true-black harshness                             |
| Smoke        | `#777169` | `--color-smoke`        | Body text, muted descriptions, caption labels — mid warm-gray; the dominant readable-but-quiet voice across cards and feature copy                |
| Ash          | `#a59f97` | `--color-ash`          | Faintest helper text, tertiary descriptions — the softest gray, used when text should feel like a footnote                                        |
| Violet Spark | `#0447ff` | `--color-violet-spark` | Product visual accent — appears inside audio sphere illustrations and decorative product icons only; never used for UI chrome                     |
| Ember Orange | `#ff4704` | `--color-ember-orange` | Product visual accent — second sphere color and product icon highlight; paired with Violet Spark inside artwork, never in buttons or links        |

## Tokens — Typography

### Waldenburg — Display and heading type only. Used at 48/36/32px with weight 300 — the ultra-light weight is anti-convention; most sites use 600-700, this whisper-weight creates authority through restraint. Tight -0.02em tracking pulls letters closer at large sizes. Substitute: "Inter" weight 300, or "Söhne" light as a premium alternative. · `--font-waldenburg`

- **Substitute:** Inter (300) or Söhne Light
- **Weights:** 300
- **Sizes:** 32px, 36px, 48px
- **Line height:** 1.08–1.17
- **Letter spacing:** -0.96px at 48px, -0.72px at 36px, -0.64px at 32px (-0.0200em throughout)
- **OpenType features:** `"ss01" on if available`
- **Role:** Display and heading type only. Used at 48/36/32px with weight 300 — the ultra-light weight is anti-convention; most sites use 600-700, this whisper-weight creates authority through restraint. Tight -0.02em tracking pulls letters closer at large sizes. Substitute: "Inter" weight 300, or "Söhne" light as a premium alternative.

### Inter — Everything outside display: body, nav, buttons, links, captions, inputs, cards. Weight 400 is the default; weight 500 reserved for buttons and emphasized links. Sizes span 10–20px with relaxed line-heights (1.47–1.6) that give paragraphs breathing room. Slight +0.01em tracking (0.0100em) at 14–16px sizes adds legibility at small sizes. · `--font-inter`

- **Substitute:** Inter or system-ui
- **Weights:** 400, 500
- **Sizes:** 10px, 12px, 13px, 14px, 15px, 16px, 18px, 20px
- **Line height:** 1.20–2.06
- **Letter spacing:** 0.0100em at 14/15/16px sizes, normal elsewhere
- **Role:** Everything outside display: body, nav, buttons, links, captions, inputs, cards. Weight 400 is the default; weight 500 reserved for buttons and emphasized links. Sizes span 10–20px with relaxed line-heights (1.47–1.6) that give paragraphs breathing room. Slight +0.01em tracking (0.0100em) at 14–16px sizes adds legibility at small sizes.

### Geist Mono — Code-adjacent or technical micro-copy at 13px — used sparingly (freq=28) for technical labels or metadata. Single weight, generous 1.69 line-height. · `--font-geist-mono`

- **Substitute:** JetBrains Mono or IBM Plex Mono
- **Weights:** 400
- **Sizes:** 13px
- **Line height:** 1.69
- **Role:** Code-adjacent or technical micro-copy at 13px — used sparingly (freq=28) for technical labels or metadata. Single weight, generous 1.69 line-height.

### Type Scale

| Role       | Size | Line Height | Letter Spacing | Token               |
| ---------- | ---- | ----------- | -------------- | ------------------- |
| caption    | 10px | 1.6         | —              | `--text-caption`    |
| body-sm    | 14px | 1.5         | 0.14px         | `--text-body-sm`    |
| body       | 16px | 1.5         | 0.16px         | `--text-body`       |
| subheading | 18px | 1.6         | —              | `--text-subheading` |
| body-lg    | 20px | 1.35        | —              | `--text-body-lg`    |
| heading-sm | 32px | 1.13        | -0.64px        | `--text-heading-sm` |
| heading    | 36px | 1.17        | -0.72px        | `--text-heading`    |
| display    | 48px | 1.08        | -0.96px        | `--text-display`    |

## Tokens — Spacing & Shapes

**Base unit:** 4px

**Density:** comfortable

### Spacing Scale

| Name | Value | Token           |
| ---- | ----- | --------------- |
| 4    | 4px   | `--spacing-4`   |
| 8    | 8px   | `--spacing-8`   |
| 12   | 12px  | `--spacing-12`  |
| 16   | 16px  | `--spacing-16`  |
| 20   | 20px  | `--spacing-20`  |
| 24   | 24px  | `--spacing-24`  |
| 28   | 28px  | `--spacing-28`  |
| 32   | 32px  | `--spacing-32`  |
| 36   | 36px  | `--spacing-36`  |
| 40   | 40px  | `--spacing-40`  |
| 48   | 48px  | `--spacing-48`  |
| 56   | 56px  | `--spacing-56`  |
| 64   | 64px  | `--spacing-64`  |
| 72   | 72px  | `--spacing-72`  |
| 96   | 96px  | `--spacing-96`  |
| 160  | 160px | `--spacing-160` |

### Border Radius

| Element        | Value  |
| -------------- | ------ |
| tags           | 9999px |
| cards          | 20px   |
| inputs         | 4px    |
| buttons        | 9999px |
| large-cards    | 24px   |
| small-elements | 4-10px |

### Shadows

| Name     | Value                                                          | Token               |
| -------- | -------------------------------------------------------------- | ------------------- |
| subtle   | `rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0...` | `--shadow-subtle`   |
| subtle-2 | `rgba(0, 0, 0, 0.075) 0px 0px 0px 0.5px inset`                 | `--shadow-subtle-2` |
| subtle-3 | `rgba(0, 0, 0, 0.1) 0px 0px 0px 0.5px inset`                   | `--shadow-subtle-3` |
| subtle-4 | `rgba(0, 0, 0, 0.1) 0px 0px 0px 1px inset`                     | `--shadow-subtle-4` |
| subtle-5 | `rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0...` | `--shadow-subtle-5` |
| subtle-6 | `rgba(255, 255, 255, 0.6) 0px 0px 0px 1px inset`               | `--shadow-subtle-6` |
| subtle-7 | `rgb(235, 232, 228) 0px 0px 0px 0.5px inset`                   | `--shadow-subtle-7` |

### Layout

- **Page max-width:** 1280px
- **Section gap:** 96-125px
- **Card padding:** 32px
- **Element gap:** 8-16px

## Components

### Filled Pill Button

**Role:** Primary action

Black (#000000) fill, white text, 9999px radius, 16px horizontal padding, Inter 14px/500. 1px solid #e5e5e5 border (legacy support). Used for 'Sign up', 'Create an AI agent', 'Learn more'. The pill shape is the system's most recognizable component.

### Outline Pill Button

**Role:** Secondary action

White (#fdfcfc) fill, black text, 9999px radius, 14px horizontal padding, Inter 14px/500. 1px solid #e5e5e5 border. Used for 'Contact sales', 'Log in'. Lower visual weight than the filled variant — pairs beside it without competing.

### Ghost Link Button

**Role:** Tertiary navigation or in-text action

Transparent fill, black text, 9999px radius, Inter 14px/500. 1px solid #e5e5e5 border. Used for nav items and inline actions. No visible fill until hover.

### Feature Card (Taupe)

**Role:** Feature showcase panel

#f5f3f1 warm taupe fill, 20px radius, 32px horizontal padding, no shadow, no border. The dominant card pattern (22 occurrences). Flat, quiet, sits on the canvas without elevation.

### White Card with Whisper Shadow

**Role:** Elevated content card

White (#fdfcfc) fill, 20px radius, 16px all-side padding, three-layer whisper shadow (1px hard edge + 1px blur + 4px blur at 4% opacity). Used sparingly — only when a card needs to sit above other content with subtle separation.

### Large Feature Card

**Role:** Hero feature block

#f5f3f1 fill, 24px radius (slightly larger than standard 20px), generous internal padding. Used for flagship feature showcases that need more visual breathing room.

### Tab Pill

**Role:** Product switcher in feature panels

White fill, black text, 9999px radius, 1px border. Active state marked by a small colored dot (orange for ElevenCreative, teal for ElevenAgents, gray for ElevenAPI). Tabs sit inline above the card content.

### Hairline Divider

**Role:** Section separation

1px solid #ebe8e4 stone-colored line. Preferred over whitespace when sections need explicit separation. Used 54 times across the page — the most common border pattern.

### Audio Sphere Visual

**Role:** Product showcase graphic

Large circular gradient sphere (roughly 200px diameter) with soft radial gradients blending violet #0447ff, orange #ff4704, pink, and warm tones. Centered play-button overlay. No hard edges — these are the system's signature visual and appear 3x in a carousel row.

### Logo Wordmark

**Role:** Brand identity

Black text reading 'ElevenLabs' in Inter bold/semibold. Consistent across header and footer. No icon mark — the wordmark alone carries the brand.

### Top Nav Bar

**Role:** Primary navigation

Transparent on eggshell canvas, 50px height. Logo left, nav links center-left (Inter 14px), auth buttons right (outline 'Log in' + filled 'Sign up'). No background fill — the nav is invisible until scroll.

### Trust Logo Grid

**Role:** Social proof section

6-column grid of partner logos (Twilio, Disney, KPN, NVIDIA, Meta, etc.) rendered in grayscale at low contrast. Logos sit on the eggshell canvas with generous padding — not boxed in cards. 'Read all stories' outline button top-right.

## Do's and Don'ts

### Do

- Use Waldenburg at weight 300 for all display headlines 32px+; never apply bold or semibold weights to it — the whisper-weight is the brand's signature restraint.
- Set all buttons, tags, and tab pills to 9999px radius; the pill shape is non-negotiable and defines the system's most recognizable component.
- Use #000000 filled buttons paired with #fdfcfc outline buttons as the only button hierarchy — do not introduce colored CTA fills.
- Reserve #0447ff violet and #ff4704 orange exclusively for product visuals (audio spheres, product icons, illustration accents); never apply them to UI text, borders, or interactive elements.
- Use 1px solid #ebe8e4 hairline borders for section separation; prefer borders over drop shadows for the flat editorial feel.
- Apply -0.02em letter-spacing on all Waldenburg headlines at 32px+ and +0.01em tracking on Inter body at 14–16px — the opposite tracking directions create a deliberate contrast between display and body.
- Stack surfaces as eggshell → taupe → stone; never use pure white or pure gray — warmth is the system's defining tonal quality.

### Don't

- Do not bold or semibold Waldenburg — the weight-300 whisper is the brand's most distinctive choice and bolding destroys it.
- Do not use violet #0447ff or orange #ff4704 for buttons, links, badges, or any interactive UI element; these colors are decoration-only.
- Do not add heavy drop shadows; the system uses near-invisible 1px shadows only — no blurred elevation effects.
- Do not introduce new accent colors beyond the two product-visual sparks; the palette is intentionally 97% achromatic.
- Do not use sharp corners (<8px) on cards or feature panels; the 20–24px radii are a signature.
- Do not use pure white #ffffff for backgrounds; always use #fdfcfc eggshell to maintain the warm paper-like canvas.
- Do not use display-weight fonts (anything heavier than Waldenburg 300) for body copy; Inter 400/500 owns everything below 24px.

## Surfaces

| Level | Name            | Value     | Purpose                                                                                           |
| ----- | --------------- | --------- | ------------------------------------------------------------------------------------------------- |
| 1     | Eggshell Canvas | `#fdfcfc` | Base page background — warm off-white that reads as paper, not screen                             |
| 2     | Warm Taupe      | `#f5f3f1` | Section bands and card surfaces that need to sit one step above the canvas without a border       |
| 3     | Stone Plate     | `#ebe8e4` | Icon plates, subtle elevated backgrounds — slightly deeper than taupe for small isolated elements |

## Elevation

- **Buttons and elevated cards:** `rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0px 1px 1px 0px, rgba(0, 0, 0, 0.04) 0px 2px 4px 0px`
- **Inset borders / focus halos:** `rgba(0, 0, 0, 0.075) 0px 0px 0px 0.5px inset`

## Imagery

Product visuals dominate the imagery language: large soft-edged audio sphere gradients (200px+ circles with radial violet-to-orange-to-pink blends) serve as the hero graphic. Logos in the trust section appear in low-contrast grayscale against the eggshell canvas. Photography is minimal — no lifestyle or product photography detected. Iconography is sparse and monochrome (black outlined or filled icons, no chromatic icons). The visual system feels more like a design publication than a product catalog — editorial restraint over marketing spectacle.

## Layout

Full-width sections flow vertically in a single max-width 1280px centered column with 64px outer gutters. Hero is asymmetric: left-aligned headline at 48px Waldenburg, right-aligned body description, with two pill buttons stacked below the headline. Below the hero, a large feature panel with tab navigation spans the full content width. Sections alternate between eggshell canvas and taupe band backgrounds with 96–125px vertical gaps. Footer is a compact single band. Navigation is a minimal top bar — no sticky behavior, no mega-menu. Content rhythm is editorial: generous whitespace, one major visual per section, no card grids below the trust section.

## Agent Prompt Guide

**Quick Color Reference**

- text: #000000 (primary), #777169 (body), #a59f97 (caption)
- background: #fdfcfc (canvas), #f5f3f1 (card surface)
- border: #ebe8e4 (hairline), #e5e5e5 (button border)
- accent: #0447ff (violet spark — product visuals only)
- accent: #ff4704 (ember orange — product visuals only)
- primary action: #000000 (filled action)

**3-5 Example Component Prompts**

1. Create a hero headline: 'Bringing technology to life' at 48px Waldenburg weight 300, color #000000, letter-spacing -0.96px, line-height 1.08. Left-aligned on #fdfcfc canvas.

2. Create a primary button: 'Sign up' — 9999px radius, #000000 fill, white text, Inter 14px/500, 16px horizontal padding, 1px solid #e5e5e5 border.

3. Create a secondary button: 'Contact sales' — 9999px radius, #fdfcfc fill, #000000 text, Inter 14px/500, 14px horizontal padding, 1px solid #e5e5e5 border.

4. Create a feature card: #f5f3f1 fill, 20px radius, 32px horizontal padding, no shadow. Title at 36px Waldenburg 300, description at 16px Inter 400 in #777169.

5. Create an audio sphere visual: 200px circle with radial-gradient blending #0447ff, #ff4704, and pink, no hard edge. Center play icon in white circle 48px diameter.

## Similar Brands

- **Linear** — Same whisper-weight display headlines paired with monochrome UI and pill-shaped buttons; both achieve authority through typographic restraint rather than color.
- **Vercel** — Same near-white warm canvas with stark black text and pill buttons; both use minimal color and let typography carry the brand.
- **Stripe** — Same editorial restraint with hairline borders, generous whitespace, and accent colors reserved for illustrations rather than UI chrome.
- **Notion** — Same warm off-white palette with taupe secondary surfaces and pill-shaped interactive elements; both feel like paper rather than glass.
- **Framer** — Same Bauhaus-influenced minimalism with whisper-weight headlines and a 97% achromatic palette that lets single accent colors feel significant.

## Quick Start

### CSS Custom Properties

```css
:root {
  /* Colors */
  --color-eggshell: #fdfcfc;
  --color-warm-taupe: #f5f3f1;
  --color-stone: #ebe8e4;
  --color-ink: #000000;
  --color-graphite: #44403b;
  --color-smoke: #777169;
  --color-ash: #a59f97;
  --color-violet-spark: #0447ff;
  --color-ember-orange: #ff4704;

  /* Typography — Font Families */
  --font-waldenburg:
    'Waldenburg', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
    'Segoe UI', Roboto, sans-serif;
  --font-inter:
    'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
    'Segoe UI', Roboto, sans-serif;
  --font-geist-mono:
    'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    monospace;

  /* Typography — Scale */
  --text-caption: 10px;
  --leading-caption: 1.6;
  --text-body-sm: 14px;
  --leading-body-sm: 1.5;
  --tracking-body-sm: 0.14px;
  --text-body: 16px;
  --leading-body: 1.5;
  --tracking-body: 0.16px;
  --text-subheading: 18px;
  --leading-subheading: 1.6;
  --text-body-lg: 20px;
  --leading-body-lg: 1.35;
  --text-heading-sm: 32px;
  --leading-heading-sm: 1.13;
  --tracking-heading-sm: -0.64px;
  --text-heading: 36px;
  --leading-heading: 1.17;
  --tracking-heading: -0.72px;
  --text-display: 48px;
  --leading-display: 1.08;
  --tracking-display: -0.96px;

  /* Typography — Weights */
  --font-weight-light: 300;
  --font-weight-regular: 400;
  --font-weight-medium: 500;

  /* Spacing */
  --spacing-unit: 4px;
  --spacing-4: 4px;
  --spacing-8: 8px;
  --spacing-12: 12px;
  --spacing-16: 16px;
  --spacing-20: 20px;
  --spacing-24: 24px;
  --spacing-28: 28px;
  --spacing-32: 32px;
  --spacing-36: 36px;
  --spacing-40: 40px;
  --spacing-48: 48px;
  --spacing-56: 56px;
  --spacing-64: 64px;
  --spacing-72: 72px;
  --spacing-96: 96px;
  --spacing-160: 160px;

  /* Layout */
  --page-max-width: 1280px;
  --section-gap: 96-125px;
  --card-padding: 32px;
  --element-gap: 8-16px;

  /* Border Radius */
  --radius-md: 4px;
  --radius-lg: 10px;
  --radius-2xl: 16px;
  --radius-2xl-2: 20px;
  --radius-3xl: 24px;
  --radius-3xl-2: 28px;
  --radius-full: 9999px;

  /* Named Radii */
  --radius-tags: 9999px;
  --radius-cards: 20px;
  --radius-inputs: 4px;
  --radius-buttons: 9999px;
  --radius-large-cards: 24px;
  --radius-small-elements: 4-10px;

  /* Shadows */
  --shadow-subtle:
    rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0px 1px 1px 0px,
    rgba(0, 0, 0, 0.04) 0px 2px 4px 0px;
  --shadow-subtle-2: rgba(0, 0, 0, 0.075) 0px 0px 0px 0.5px inset;
  --shadow-subtle-3: rgba(0, 0, 0, 0.1) 0px 0px 0px 0.5px inset;
  --shadow-subtle-4: rgba(0, 0, 0, 0.1) 0px 0px 0px 1px inset;
  --shadow-subtle-5:
    rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0px 2px 4px 0px;
  --shadow-subtle-6: rgba(255, 255, 255, 0.6) 0px 0px 0px 1px inset;
  --shadow-subtle-7: rgb(235, 232, 228) 0px 0px 0px 0.5px inset;

  /* Surfaces */
  --surface-eggshell-canvas: #fdfcfc;
  --surface-warm-taupe: #f5f3f1;
  --surface-stone-plate: #ebe8e4;
}
```

### Tailwind v4

```css
@theme {
  /* Colors */
  --color-eggshell: #fdfcfc;
  --color-warm-taupe: #f5f3f1;
  --color-stone: #ebe8e4;
  --color-ink: #000000;
  --color-graphite: #44403b;
  --color-smoke: #777169;
  --color-ash: #a59f97;
  --color-violet-spark: #0447ff;
  --color-ember-orange: #ff4704;

  /* Typography */
  --font-waldenburg:
    'Waldenburg', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
    'Segoe UI', Roboto, sans-serif;
  --font-inter:
    'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
    'Segoe UI', Roboto, sans-serif;
  --font-geist-mono:
    'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    monospace;

  /* Typography — Scale */
  --text-caption: 10px;
  --leading-caption: 1.6;
  --text-body-sm: 14px;
  --leading-body-sm: 1.5;
  --tracking-body-sm: 0.14px;
  --text-body: 16px;
  --leading-body: 1.5;
  --tracking-body: 0.16px;
  --text-subheading: 18px;
  --leading-subheading: 1.6;
  --text-body-lg: 20px;
  --leading-body-lg: 1.35;
  --text-heading-sm: 32px;
  --leading-heading-sm: 1.13;
  --tracking-heading-sm: -0.64px;
  --text-heading: 36px;
  --leading-heading: 1.17;
  --tracking-heading: -0.72px;
  --text-display: 48px;
  --leading-display: 1.08;
  --tracking-display: -0.96px;

  /* Spacing */
  --spacing-4: 4px;
  --spacing-8: 8px;
  --spacing-12: 12px;
  --spacing-16: 16px;
  --spacing-20: 20px;
  --spacing-24: 24px;
  --spacing-28: 28px;
  --spacing-32: 32px;
  --spacing-36: 36px;
  --spacing-40: 40px;
  --spacing-48: 48px;
  --spacing-56: 56px;
  --spacing-64: 64px;
  --spacing-72: 72px;
  --spacing-96: 96px;
  --spacing-160: 160px;

  /* Border Radius */
  --radius-md: 4px;
  --radius-lg: 10px;
  --radius-2xl: 16px;
  --radius-2xl-2: 20px;
  --radius-3xl: 24px;
  --radius-3xl-2: 28px;
  --radius-full: 9999px;

  /* Shadows */
  --shadow-subtle:
    rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0px 1px 1px 0px,
    rgba(0, 0, 0, 0.04) 0px 2px 4px 0px;
  --shadow-subtle-2: rgba(0, 0, 0, 0.075) 0px 0px 0px 0.5px inset;
  --shadow-subtle-3: rgba(0, 0, 0, 0.1) 0px 0px 0px 0.5px inset;
  --shadow-subtle-4: rgba(0, 0, 0, 0.1) 0px 0px 0px 1px inset;
  --shadow-subtle-5:
    rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0px 2px 4px 0px;
  --shadow-subtle-6: rgba(255, 255, 255, 0.6) 0px 0px 0px 1px inset;
  --shadow-subtle-7: rgb(235, 232, 228) 0px 0px 0px 0.5px inset;
}
```

---

# Trackly design record

This is a design record, not approval. The workflow gate covers the revision it binds. The ElevenLabs reference above is preserved as the visual source; Trackly's adaptation decisions live in [`docs/ui-design-system.md`](docs/ui-design-system.md) and are implemented in [`src/styles.css`](src/styles.css).

## Project design context

### Frontends

| Frontend                         | Stack                                             | Coverage                            |
| -------------------------------- | ------------------------------------------------- | ----------------------------------- |
| Web app (`src/`)                 | React 19.2.5, TanStack Start 1.167.39, Vite 8.0.8 | Documented here; TIM-19 target      |
| Android shell (`mobile/`)        | Capacitor 8.6.0 WebView of the same web build     | Shares this record                  |
| Browser extension (`extension/`) | Vanilla JS, CSS, HTML side panel                  | Separate frontend; not covered here |

### Detected stack

| Area                      | Detected                                                                                              | Evidence                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Framework and version     | React 19.2.5, TanStack Start 1.167.39, Vite 8.0.8 (installed versions)                                | `package.json`, `node_modules`, `vite.config.ts`                                              |
| Router                    | TanStack Router 1.168.21, file-based routes                                                           | `src/router.tsx`, `src/routeTree.gen.ts`, `src/routes/`                                       |
| Language                  | TypeScript 5.9.3                                                                                      | `package.json`, `tsconfig.json`                                                               |
| Styling and tokens        | Tailwind CSS 4.2.2 via `@tailwindcss/vite`; CSS custom properties; `tw-animate-css`                   | `src/styles.css`, `vite.config.ts`, `package.json`                                            |
| Component library         | shadcn/ui (`radix-vega`), `radix-ui` 1.4.3, local primitives                                          | `components.json`, `src/components/ui/`, `package.json`                                       |
| Animation                 | `motion` 12.40.0 plus a shared CSS motion scale                                                       | `package.json`, `src/styles.css`, `src/components/time-tracker/dashboard/InputSection.tsx`    |
| Icons and assets          | `lucide-react` 0.577.0, `@tabler/icons-react` 3.41.1                                                  | `package.json`, `components.json`, `extension/icons/`, `public/`                              |
| Fonts                     | `@fontsource-variable` Inter, Roboto, DM Sans, Nunito, Work Sans; five `data-font` presets            | `package.json`, `src/styles.css`                                                              |
| Data and state            | TanStack Query, TanStack Form, `zod`; encrypted IndexedDB offline stores                              | `package.json`, `src/lib/time-tracker/offline-db.ts`, `src/lib/time-tracker/offline-store.ts` |
| Testing and visual checks | Vitest 3.2.4, Testing Library, `fake-indexeddb` 6.2.5, Playwright 1.60.0; no visual-regression tool   | `package.json`, `vitest.config.ts`, `e2e/offline.e2e.ts`                                      |
| Accessibility tooling     | Partial: ARIA roles, live regions, and focus styles in components; no axe or `eslint-plugin-jsx-a11y` | offline components, `eslint.config.js`, `package.json`                                        |
| Android shell             | Capacitor 8.6.0 WebView of the web build                                                              | `mobile/package.json`, `mobile/android/`                                                      |

Design implications:

- Reuse the tokens in `src/styles.css` and the shadcn primitives in `src/components/ui/`; do not introduce a second visual layer for offline work.
- The offline surfaces already reuse the Editorial hierarchy through `SyncStatusPill`, `OfflineBanner`, `SyncIssuesDrawer`, `OfflineSaveErrorDialog`, `OfflineSignInGate`, and `OfflineAwareErrorComponent`.
- Use the shared motion scale (`--duration-*`, `--ease-*`) or CSS transitions; keep the reduced-motion path.
- Installed versions come from `node_modules`. The Android WebView version varies by device and must be recorded in QA.

### Motion standards

These are the defaults for every surface. Apply them with `motion` or CSS and respect `prefers-reduced-motion` without hiding content.

| Rule                 | Standard                   |
| -------------------- | -------------------------- |
| Entrances            | ease-out                   |
| Dropdowns            | 150-250ms                  |
| List rows            | 30ms stagger               |
| Press                | scale 0.97                 |
| Moving knobs         | stretch 12%                |
| Details settling     | stagger                    |
| Object movement      | arcs                       |
| Success confirmation | pulse                      |
| Moves                | ease-in-out                |
| Popovers             | start at 0.95              |
| Enter and exit       | from and to the trigger    |
| Everyday UI          | no bounce                  |
| Help surfaces        | no tween while open        |
| Exits                | 20% shorter than entrances |
| State changes        | overlap old and new        |
| Reveals and color    | masks                      |
| Icons                | crossfade with slight blur |
| Past bounds          | rubber band                |
| Shared elements      | reuse the same `layoutId`  |

Evidenced position and deviations:

- The app scale is already close to the defaults: dropdowns open at 250ms and close at 150ms, modals open at 250ms and close at 150ms, and popovers start at `--scale-medium: 0.97` (`src/styles.css` L255-318).
- The landing page keeps its own identity: `--landing-ease: cubic-bezier(0.2, 0, 0, 1)` at 140/360/620ms (`src/styles.css` L24-36). This is a deliberate marketing-surface deviation; do not copy it into app surfaces.
- Reconcile two small deviations in new work: `--duration-stagger: 40ms` versus the 30ms default, and `active:scale-95` / `active:scale-[0.99]` in `FeedbackForm.tsx` and the performance cards versus the 0.97 press default.
- `--ease-bounce` exists for rare celebrations. Everyday UI must not bounce.
- `prefers-reduced-motion` is handled globally (`src/styles.css` L688-692, L716-726, L913-923, L926-936): animations and transitions are removed or shortened, while content stays visible.

## Design assessment

| Area                    | State    | Evidence                                                                                                 | Gap                                                                                  |
| ----------------------- | -------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Design tokens and theme | existing | `src/styles.css`, [`docs/ui-design-system.md`](docs/ui-design-system.md) section 2                       | Dark mode is a documented Trackly adaptation; three documents hold related decisions |
| Typography              | existing | Five `data-font` presets, `docs/ui-design-system.md` sections 2.5-2.6                                    | None material                                                                        |
| Color and contrast      | partial  | `docs/ui-design-system.md` section 4.2; status colours in `.superdesign/design-system.md`                | Accent-as-text remains low contrast; `ash` is footnote-only                          |
| Spacing and layout      | existing | Radius, elevation, and spacing tokens in `src/styles.css`                                                | Project baseline says 40px touch targets; offline controls use `min-h-11` (44px)     |
| Component library       | existing | `components.json`, `src/components/ui/`, `radix-ui`                                                      | No component catalog or Storybook                                                    |
| Component states        | partial  | `SyncStatusPill`, `SyncIssuesDrawer`, dialogs implement focus, disabled, busy, empty, and error states   | No documented state matrix for the shared primitives                                 |
| Responsive behavior     | partial  | `sm:` and `lg:` in `Navbar.tsx` and `SyncStatusPill.tsx`; breakpoints in `.superdesign/design-system.md` | Breakpoints are not consolidated in the design record                                |
| Motion                  | existing | Shared `--duration-*` / `--ease-*` scale and reduced-motion rules in `src/styles.css`                    | 40ms stagger and 0.95/0.99 press scales deviate from the defaults                    |
| Content and microcopy   | existing | Offline copy in `OfflineBanner`, `OfflineSignInGate`, `SyncIssuesDrawer`, `useSignOut`                   | Review new strings for the same plain, specific tone                                 |
| Accessibility           | partial  | `aria-live`, `role="status"`, `role="alertdialog"`, focus-visible rings, 44px targets                    | No automated axe or `jsx-a11y` check; contrast deviation remains                     |
| Design documentation    | partial  | This record, `docs/ui-design-system.md`, `.superdesign/design-system.md`                                 | Decisions are split across three files                                               |

## Improvement plan

| Priority | Step                                                                  | Why                                                                                  | Verification                                                                                          |
| -------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 1        | Adopt one motion and press standard for app surfaces                  | New offline controls should not invent timings or press scales                       | Compare against the table above; confirm reduced motion still works                                   |
| 2        | Add automated accessibility checks                                    | Offline flows rely on manual review and carry payroll consequences                   | Add axe or `eslint-plugin-jsx-a11y` and run it in `pnpm lint` / CI                                    |
| 3        | Consolidate the breakpoint and touch-target policy                    | 40px and 44px baselines coexist                                                      | Document one policy and apply it from 360px up                                                        |
| 4        | Document the state matrix for Button, Dialog, Drawer, and status pill | States are implemented ad hoc                                                        | Review each primitive against default, hover, focus, active, disabled, loading, empty, error, success |
| 5        | Converge the design documents                                         | `DESIGN.md`, `docs/ui-design-system.md`, and `.superdesign/design-system.md` overlap | Link sections or merge; confirm no conflicting guidance                                               |

## Offline time tracking reliability (TIM-19)

- Spec: [`context-spec.md`](.harness/tim-19-offline-reliability/context-spec.md), workflow: none yet
- Requirements in scope: REQ-1 to REQ-9; revision 2026-12-03

### Users and goal

- The surface serves a signed-in member whose connection drops during work. They must keep tracking, know that their work is saved locally, and trust that accepted records appear once after reconnecting. Payroll depends on the captured times; shared-device users depend on isolation between accounts.
- Observable success signal from the spec: after reconnect, each accepted capture produces one server entry with the owner, timestamps, and selections intact, and the member can review or discard anything the server rejected. No metric is invented here.

### Directions considered

| Direction                                                            | Gain                                             | Loss                                                                                    | Who bears the cost   | Fit                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------- |
| Keep the existing Editorial offline surfaces (recommended, proposed) | Consistent with the app, already wired, low risk | The sync pill shares the nav with the "Workspace live" chip and needs a clear hierarchy | Members              | High: matches the current implementation and the approved spec |
| Add a dedicated offline dashboard or full-screen offline mode        | Stronger offline clarity                         | New navigation and layout that duplicate the tracker; outside the approved scope        | Members and the team | Low                                                            |
| Use transient toasts only                                            | Less persistent chrome                           | Status and rejected work become undiscoverable; payroll trust suffers                   | Payroll and members  | Low                                                            |

### Chosen direction

Keep the current Editorial hierarchy and visual language: a persistent `SyncStatusPill` in the app nav, an `OfflineBanner` on `/app`, and a `SyncIssuesDrawer` for pending and rejected work. Status is always conveyed by text and icon, never colour alone. No new component, token, or motion identity is introduced.

### Layout and components

- `SyncStatusPill` (`src/components/time-tracker/offline/SyncStatusPill.tsx`, mounted in `src/components/time-tracker/Navbar.tsx`):
  - Online and synced: `Cloud` icon, "Synced", eggshell surface, smoke text.
  - Online with pending work: `RefreshCw` icon, "N pending".
  - Offline: `CloudOff` icon, "Offline" or "Offline · N pending", warm-taupe surface.
  - Attention: `AlertTriangle` icon, "N need review", destructive tint.
  - Below 640px the label compacts to a count, `!`, or "Off"; the target is at least 44px; the button has an accessible name and opens `SyncIssuesDrawer`.
- `OfflineBanner` (`src/components/time-tracker/offline/OfflineBanner.tsx`, rendered by `src/routes/app.tsx`): offline notice, "Back online. Refreshing your workspace...", and a stale-catalog line after seven days from `isCatalogStale`. It is hidden when online unless the app booted offline.
- `SyncIssuesDrawer` (`src/components/time-tracker/offline/SyncIssuesDrawer.tsx`): sections for "Needs review", "Check the time", and "Waiting to sync"; empty copy "Nothing waiting."; actions Retry, Send corrected time, Discard with an inline permanent-discard confirmation, and Sync now when online. Each item can show a support ID.
- `OfflineSaveErrorDialog` (`src/components/time-tracker/offline/OfflineSaveErrorDialog.tsx`): blocking `alertdialog` for a local storage write failure, with Close and Try again; the draft stays available.
- `OfflineSignInGate` (`src/components/time-tracker/offline/OfflineSignInGate.tsx`): separate copy for an expired snapshot and a missing snapshot, plus the pending-change count and Try again / Sign in.
- `OfflineAwareErrorComponent` (`src/components/time-tracker/offline/OnlineRequired.tsx`, set as the router default error component in `src/router.tsx`): "Online required" for screens that are not kept offline.
- `useSignOut` (`src/components/time-tracker/offline/useSignOut.tsx`): unsynced-work warning with the count, Cancel, Export, and Sign out anyway; sign-out wipes local data.
- Cached reads: own timesheet data comes from the persisted Query cache and `pendingDisplay` entries (`src/lib/time-tracker/offline-cache.ts`, `src/lib/time-tracker/pending-entries.ts`); cached catalogs remain usable for capture.

Microcopy stays plain and specific, for example "Your work is saved on this device and syncs when you reconnect." Avoid blame, "oops", and vague failure messages.

### States and responsive behavior

- Default, hover, focus, active, disabled, loading, empty, error, and success:
  - Focus uses the shared `focus-visible:ring` treatment.
  - Busy actions disable the affected control and show progress through the existing button states.
  - Empty queue reads "Nothing waiting."
  - Local write failure opens `OfflineSaveErrorDialog`; server rejection appears under "Needs review"; success is "Synced" after acknowledgement.
- Responsive:
  - Below 640px: compact status pill, full-width banner, and stacked drawer content.
  - 640-1023px: header and mobile nav, with the pill in the header.
  - 1024px and up: sidebar plus the nav pill. The "Workspace live" chip is `lg` and up.
  - Offline controls use `min-h-11` (44px) and the layout supports 360px width without horizontal page scroll.
- Motion: status changes are text swaps, not looping animation; the drawer and dialogs use the shared 250ms open / 150ms close panel motion; reduced motion follows the global CSS rules. Do not add a repeated pulse to the pill or banner.

### Accessibility

- Keyboard path: the pill is a button; the drawer and dialogs trap and restore focus through their primitives; Retry, Send corrected time, Discard, Keep, and Sync now are reachable in reading order; the inline discard confirmation keeps focus in context.
- Names and announcements: `aria-label="Sync status: {label}. Open sync details."`, a polite `aria-live` live region for the status label, `role="status"` for banners and gates, and `role="alertdialog"` for blocking errors and sign-out.
- Contrast: status is text plus icon, not colour alone; destructive tint is reserved for review items; follow the accent-as-text guidance in `docs/ui-design-system.md` section 4.2 and do not use `ash` for essential copy.
- Known limits: no automated accessibility tooling; screen-reader announcement cadence for rapidly changing counts must be checked in QA.

### Assets and references

- Icons from `lucide-react`: `AlertTriangle`, `Cloud`, `CloudOff`, `RefreshCw`, `Clock`, `Download`.
- Primitives from `src/components/ui/`: `Button`, `Dialog`, `Drawer`; toast feedback comes from `src/lib/toast.ts`.
- Decisions: [`docs/ui-design-system.md`](docs/ui-design-system.md), [`.superdesign/design-system.md`](.superdesign/design-system.md), and the reference above.

Open questions:

| Question                                                     | Impact | Recommended answer                                                                    |
| ------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------- |
| Should the pill render for a member with no offline data?    | 2      | No. Keep returning `null` so the nav has no status chrome without saved offline work. |
| Should the nav keep both "Workspace live" and the sync pill? | 2      | Yes. They answer different questions: workspace presence versus locally saved work.   |
| Should the Android shell add a native offline indicator?     | 3      | No. Reuse the web pill and banner, then verify them in the WebView.                   |

### Design acceptance checks

- [REQ-1] After an offline timer and manual entry, both stay visible as pending with their original times and selections. A simulated storage failure shows `OfflineSaveErrorDialog` with Try again and keeps the draft.
- [REQ-2] The pill reports "Synced" only after acknowledgement, and no duplicate row is visible for a retried mutation.
- [REQ-3] A rejected timer start and its dependent stop appear under "Needs review" with the rejection reason. Retry keeps the same mutation identity, Discard requires the inline confirmation, and an unrelated pending item can still sync.
- [REQ-4] With queued work, reconnect while on the own timesheet. The nav pill and `SyncIssuesDrawer` show the outcome without returning to the tracker; a failed reachability check leaves the work queued.
- [REQ-5] After capture and reload offline, the pill reads "Offline · N pending" (or the compact count), and the polite live region announces the label.
- [REQ-6] Offline boot shows `OfflineBanner` and no onboarding redirect. A missing or expired snapshot shows `OfflineSignInGate` with the matching copy and the pending count.
- [REQ-7] The own timesheet renders cached entries, cached selections remain usable for capture, and analytics shows the "Online required" card.
- [REQ-8] Sign-out with unsynced work shows the count and Cancel / Export / Sign out anyway. After sign-out, a second account sees none of the first account's tracker, entries, or queue.
- [REQ-9] An Android WebView relaunch shows the cached tracker with the offline status. Online timer start/stop, manual entry, and timesheet reads still pass on the same revision.
