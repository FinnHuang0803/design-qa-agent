# Alex Sample: design system (sample)

A short, made-up design system for the sample site in `sample-site/`. It exists so the agent has real rules to read, including rules with exceptions and one deliberate gap.

It is not the design system used for the recorded results. That one is private, and longer. This file keeps the same section numbers (2, 3, 4.2.2, 7.x) so that `spec-rules.json`, `test-set.json` and the scorer work for both.

If you replace this file with your own design system, update `spec-rules.json` (the rule table) and `roleOf` in `lib/tools.mjs` (which element has which role) as well.

## 1. About the site

- A static, single-person portfolio. One page is included: About.
- Everything runs in the browser; there is no backend.

## 2. Global visual rules

### Colours

- Flat, solid colours. No gradients.
- The light theme is the default. A button in the navigation bar switches to the dark theme, and the choice is remembered.
- Dark mode uses the same tokens with other values. Never write a colour value directly in a component: use the token.

The tokens:

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F5F3EF` | `#161514` | page background |
| `--surface` | `#ECE9E4` | `#1F1E1C` | secondary buttons, image placeholder |
| `--line` | `#DEDAD3` | `#2C2A27` | borders and dividers |
| `--nav-selected` | `#E4E0D9` | `#2B2926` | background of the selected navigation item |
| `--ink` | `#242424` | `#E6E6E6` | primary text, fill of the primary button |
| `--ink-2` | `#575757` | `#B0B0B0` | secondary text |
| `--ink-3` | `#696969` | `#8C8C8C` | tertiary text |
| `--accent` | `#E14D0A` | `#FF7A3D` | shapes and focus rings |
| `--accent-text` | `#CB3D00` | `#FF7A3D` | orange text |

How to use them:

- Text is primary, secondary or tertiary (`--ink`, `--ink-2`, `--ink-3`). Orange text uses `--accent-text`.
- `--accent` is for shapes. In the light theme it reaches only 3.6:1 on the page background, so it is never used for text.
- Every text colour has a contrast of at least 4.5:1 with its background, in both themes.
- Focus rings are 2px wide, in `--accent`, 2px away from the element.
- Borders and dividers use `--line`.
- Changing the theme changes colours only, never sizes or layout.
- Colour is never the only sign of a state: the selected navigation item also has a pill and a heavier weight.
- Images without a file show a plain `--surface` block.
- **Accent touches; nothing else is orange:** the About section labels (Skills, Recognition, Education) use `--accent-text`.
- Similar components look the same on every page.

### Typography

- Display face: **Cal Sans**, weight 400 only. For the name in the navigation bar, page titles, section headings and large statements.
- Text face: **Inter**. For everything else.
- Text is left-aligned, except in the closing section, which is centred.
- No text is set in capitals only.
- Both faces are self-hosted.

| Role | Face | Size / line height | Weight | Colour |
|---|---|---|---|---|
| Name in the navigation bar | Cal Sans | 24 / 24 | 400 | primary |
| Navigation item | Inter | 15 / 23 | 450, selected 500 | secondary, selected primary |
| Page title | Cal Sans | 96 / 1.04 | 400 | primary |
| Section heading | Cal Sans | 42 / 1.1, minor 32 / 1.1 | 400 | primary |
| Lead paragraph | Inter | 18 / 28.8 | 420 | secondary |
| Body | Inter | 16 / 25.6 | 420 | primary or secondary |
| Section label, meta | Inter | 13–15 / 1.5 | 420–450 | tertiary |
| Button label | Inter | 14 / 20 | 500 | see the page |

- Emphasis inside body text uses `<strong>`: same size as its paragraph, weight 540, primary colour.
- Inter has no Chinese characters, so Chinese text uses a small subset of Noto Sans TC.
- Chinese text is set heavier than the Latin text beside it, because its strokes look thinner: **550** inside the buttons (next to Inter 500) and **480** in the footer (next to Inter 420).
- Footer text has weight 420.

### Spacing

Give every idea room. Sizes below are for a 1440px wide window; the ranges are for smaller ones.

- The navigation bar is 64px high.
- The first section fills the first screen.
- Space after every section: 144px (80–144px on smaller screens).
- Content is at most 1280px wide, with a side gutter of 40px (20–40px).
- Gaps inside grids and lists: 32px (20–32px).
- The footer is 245px high (176–245px).
- Page title 44–96px, major heading 28–42px, minor heading 24–32px.

## 3. Navigation bar and footer

- The navigation bar stays at the top of every page. Left: the name, as a link. Right: Work, Lab, About, then the theme button.
- The selected navigation item has a pill behind it: 36px high, 14px padding left and right, in `--nav-selected`.
- The theme button is 40 by 40px, with a 20px icon in the secondary colour.
- Below 480px wide, the navigation items have 10px padding left and right.
- A "Skip to content" link appears when a keyboard user reaches it.
- Footer, left: "Alex Sample · Made with Claude Code", with a middle dot.
- Footer, right, in this order: GitHub, Blog, Résumé, 中文履歷.
- Footer text and links: Inter 15, tertiary.

## 4. Components

### 4.2 Labels

### 4.2.2 Outline capsule

- 26px high, 10px padding left and right, transparent, with a 1px `--line` border. Inter 13, weight 500, secondary.
- Capsules are 8px apart.

## 7. About page

From top to bottom: intro, How I work, Skills, Recognition, Education, closing.

### 7.2a Skills

- Two groups of outline capsules (§4.2.2). Each group has a label: Inter 15, weight 450, tertiary.

### 7.9 Text styles on this page

- Place line above the name: Inter 15, weight 450, tertiary. Below the name: the lead paragraph.
- Buttons: Résumé ↗ is primary (`--ink` fill, `--bg` text). 中文履歷 ↗ and Email are secondary (`--surface` fill, `--ink` text).
- How I work: three points, each with a title in Inter 18, weight 500, and a body in Inter 15, secondary.
- Recognition and Education entries: first line Inter 18, weight 500, primary; second line Inter 15, secondary; years Inter 15, tertiary.
- The closing line uses the page title style.

### 7.10 Note

- The last line of the page says that it is a sample. Inter 13, tertiary.
