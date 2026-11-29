# tilesDeck

Markdown to interactive HTML decks, built on [tilesAndButtons](https://github.com/tilesbuttons/tilesAndButtons).

## Quick start

```sh
npm install
npm run build
npm run serve
```

Open http://localhost:8080/. Live demo (the sample deck in `slides/`): https://tilesbuttons.github.io/tilesDeck/

## Depends on tilesAndButtons

tilesDeck uses `@tilesbuttons/theme` and `@tilesbuttons/components`, installed from npm. You do not need the tilesAndButtons repository to build a deck.

[Contributing](CONTRIBUTING.md), [security](SECURITY.md), MIT license ([LICENSE](LICENSE)).

## Usage

Requires Node 22+.

```sh
npm install
npm run build     # slides/*.md → dist/
npm run serve     # preview at http://localhost:8080/ (transitions need http, not file://)
npm test
npm run check:overflow   # after build: lists slides taller than 1280×720
```

Custom folders, title, and default theme: `node bin/build.js my-slides out --title "Q4 Plan" --theme dark` (`auto` follows the viewer's OS setting and is the default; `light`, `dark`).

### Decks in other projects

A deck is a folder of slides (`*.md`, optional `deck.json`); tilesDeck compiles it. From this folder:

```sh
node bin/build.js <deck folder> <out folder> --title "<Title>"
```

Monorepo only: in the maintainers' main repository a project's own deck lives in `projects/<project>/decks/<name>/`, and the same commands are run from the monorepo root with the `projects/tilesDeck/` prefix (`node projects/tilesDeck/bin/build.js ...`).

Check any built deck for slides taller than the screen: `node bin/check-overflow.js <built dir>` (warns only; `--strict` exits 1). It needs Playwright's Chromium (`npx playwright install chromium`).

`dist/` is git-ignored (in the monorepo also `projects/*/decks/*/dist/`). The standard deck has 6 slides: problem, principle, live demo, how it works, tradeoffs, gaps and next.

### Front matter fields

| Field | Example | Meaning |
|-------|---------|---------|
| `tile` | `1-0` | Grid position as row-col. `0-0` is the start page unless `deck.json` sets `start`. Omitted: placed in row 0, left to right, in file-name order. |
| `title` | `The pipeline` | Page title and neighbor link label. Omitted: first heading, else the file name. |
| `theme` | `inverse` | `inverse` (dark slide in a light deck, light in a dark one), `light`, or `dark`. Omitted: the deck default. Any other value fails the build. |

### Start page anywhere on the grid

By default `0-0` is the start page (`index.html`). To start elsewhere, set `start` in `deck.json` next to the slides:

```json
{ "start": "1-1" }
```

That tile becomes `index.html`. If a tile `0-0` also exists, it is built as `page0-0.html`. A deck can branch in all four directions from home:

```
          0-1 north
1-0 west  1-1 HOME   1-2 east
          2-1 south
```

Neighbor links, arrow keys, and `sitemap.json` (which records `"start"`) use the real grid. The build fails if no slide sits on the start tile. `deck.json` may also set `title` and `theme`; the command-line flags win.

### Links for hosts that strip `.html`

By default links end in `.html`, so a built deck works from disk. Cloudflare Pages (and similar hosts) redirect `page0-1.html` to `/page0-1` with a 308, which breaks the slide transitions. For those hosts set `"links": "pretty"` in `deck.json` or pass `--links pretty`: slide, map, Start and print links then have no `.html` (the start page links to `./`). `node bin/serve.js dist 8080` serves `/name` from `name.html`; add `--cloudflare` to also redirect `.html` to the pretty URL with a 308, as Pages does, to try pretty links locally.

### Navigation styles

Set `nav` in a slide's front matter, or deck-wide in `deck.json` (a slide's own value wins).

| `nav` | Look |
|-------|------|
| `default` | Neighbor links in a bar at the bottom. |
| `edges` | One arrow on each side (top, right, bottom, left) pointing at that neighbor. |
| `hidden` | No visible navigation. The slide's own content shows the way, or the viewer uses arrow keys. |

Arrow keys work in every style, and so does swiping on a touch screen: the content follows the finger, so swiping left goes to the neighbor on the right. Swipes are ignored while the map is open, while text is selected, and on controls and code blocks. When a slide is taller than the screen, vertical scrolling stays with the browser (only left and right swipes navigate); otherwise up and down swipes navigate too. The detection is `swipe.js` ([docs](https://github.com/tilesbuttons/tilesAndButtons/blob/main/components/README.md#gestures)) from tilesAndButtons, copied to `dist/assets/` like the theme files; without it (or without JavaScript) keys and links still work. Links are plain `<a>` tags, so they work without JavaScript. In `hidden` the links stay in the page (not shown), so keys still work.

**Custom labels.** `nav-up`, `nav-down`, `nav-left`, `nav-right` replace the neighbor's title in the link. The build fails if there is no tile on that side.

**Links in slide content.** The build resolves these, so they stay right when slides move:

- `[text](nav:right)` links to the neighbor on that side (`up`, `down`, `left`, `right`). Empty text (`[](nav:right)`) uses the label.
- `[text](tile:1-2)` links to that tile. Empty text uses the tile's title.

Example, a home slide with edge arrows and links in the middle:

```markdown
---
tile: 1-1
nav: edges
nav-up: Problem one
nav-right: See it work
---

# Home

[Read about it](nav:up) or [](nav:right).
```

A working deck is in `test/fixtures/nav-deck/`.

### Map and Home buttons

Every slide has a **Home** button and a **Map** button in the top-left corner.

- **Home** goes to the start tile (see `start` above).
- **Map** opens a small menu with the whole deck: each tile at its grid position, with its title. The current tile is highlighted and the start tile has a house mark. Click a tile to go there.

The build writes the map into every page as plain HTML, with the current tile marked on each page. Moving or adding a slide only needs a rebuild (about 60 ms). The map works without JavaScript: it opens with the browser's native `popover`, so Esc closes it, clicking outside closes it, and focus returns to the Map button. The small script only adds keys: `m` opens and closes the map, and inside the open map the arrow keys move between tiles. The map and the buttons honor `prefers-reduced-motion` (they have no animation).

### Presenter notes

Write notes under a line that holds only `<!-- notes -->`. Everything below it is notes, in markdown.

```md
# The pipeline

Slide text.

<!-- notes -->
Say the number first. Then show the demo.
```

A slide with notes gets a **Notes** button next to Map. It opens the notes in a native `popover`, so Esc closes it. The `n` key opens and closes it too. Slides without notes have no button. Notes are in the page but hidden, and they are hidden again in print.

### Print and PDF

The build also writes `print.html`. It holds every slide in grid order, row by row, one slide per printed page. Every slide has a **Print** button next to Map that opens it. Use the browser's Print and pick landscape. The page is always light and has no controls. Slide themes do not apply there.

### Theme

Theming comes from [tilesAndButtons/theme](https://github.com/tilesbuttons/tilesAndButtons/blob/main/theme/README.md); the build copies `theme.css` and `theme.js` into `dist/assets/` unchanged (fix theming there, not here). Each slide has a theme control (Auto / Light / Dark) in the top-right corner. The viewer's choice applies to the whole deck, persists across slides, and is applied before the first paint, so navigating doesn't flash. Deck colors are set on the shared `--tb-*` tokens in `src/assets/deck.css`. Arrow keys inside the control change the theme instead of the slide.

The slide nav and the theme control are glass surfaces over soft backdrop glows. Slides may contain inline HTML (they're the author's own content), so you can use the framework's attributes inside a slide, for example `<div data-surface="glass">…</div>`, `data-theme="inverse"`, or `data-space="larger"`, and the `showcase` block (colored shapes behind glass) as in `slides/05-glass.md`.

Navigation: arrow keys, or the neighbor links at the bottom of each slide (which also work without JavaScript). Moving right slides content left, moving down slides it up; `prefers-reduced-motion` turns animations off.

### Code highlighting

Fenced code blocks are highlighted at build time with [Shiki](https://shiki.style) (`src/highlight.js`). Nothing is added to the pages at runtime: no Shiki JavaScript, only `<span>` tokens and CSS.

To highlight code on a slide, write a fenced block and name the language after the opening backticks. In the slide's Markdown:

````markdown
```css
a { color: red; }
```
````

On the slide it shows as a highlighted block:

```css
a { color: red; }
```

- Languages: `css`, `html`, `js` (also `javascript`, `mjs`), `json`, `sh` (also `bash`, `shell`, `zsh`). Any other or missing language renders as a plain block.
- Light and dark: each token carries both colors as CSS variables (`--shiki-light`, `--shiki-dark`, from the `github-light` and `github-dark` themes). `deck.css` picks one with `light-dark()`, so the code follows the resolved color scheme of the slide it sits in: the deck theme control, a slide's `theme:` front matter, and `data-theme="inverse"` sections all flip correctly. The block background is the deck's own `--deck-code-bg`.
- Size: code is 0.8em of body text. A block never exceeds the slide width; a long line scrolls inside its block, never the page. Keep snippets short.
- Not supported: line highlighting, diffs, copy buttons.

### Deploying to GitHub Pages (maintainers)

Monorepo only: the workflow `.github/workflows/tilesdeck-pages.yml` lives in the maintainers' main repository, not in this folder. It tests and builds on every PR and push touching this folder. Deploying needs:

1. **Settings → Pages → Source: GitHub Actions.** Note: Pages on a private repo requires a paid GitHub plan, and the published site is public.
2. **Settings → Secrets and variables → Actions → Variables:** add `PAGES_ENABLED` = `true`. Until then the deploy job is skipped, so `main` stays green.
3. Optional: **Settings → Environments → github-pages → Required reviewers** to approve each deploy.
4. Re-run the workflow (Actions → tilesDeck → Pages → Run workflow).

## Scope

A small CLI turns markdown into a deck: one static HTML page per slide, laid out on the tilesAndButtons tile grid, navigated with direction-aware View Transitions. The first real application of the framework; anything the deck needs that is generic (navigation, overview, popovers, tokens) goes into tilesAndButtons, not here.

## How it works

```
slides (*.md) + deck.json  ──►  tilesdeck build  ──►  dist/
                                                       index.html        (tile 0-0)
                                                       page0-1.html …    (one per slide)
                                                       sitemap.json
                                                       manifest.webmanifest, sw.js
```

- **Build time:** markdown parsing and visualization run in Node. Output is plain HTML + CSS + framework components.
- **Run time:** only tilesAndButtons, no markdown or rendering libraries in the browser.

## Slide positions: metadata, not syntax

Grid placement is data, so content and layout stay separate.

**Per-slide metadata** (front matter at the top of each slide file):

```markdown
---
tile: 1-0          # row-col on the grid
title: Architecture
theme: inverse
---

# Architecture
…
```

**External config** (`deck.json`, next to the slides) sets deck-wide values. A slide's own front matter wins for `nav`.

```json
{
  "title": "Q4 Plan",
  "theme": "dark",
  "nav": "edges",
  "start": "1-1"
}
```

Positions come only from each slide's `tile` field. Slides without `tile` are placed left to right in file-name order.

Source layout: **one markdown file per slide** (decided 2026-11-07). A single-file mode may come later if needed.

## Mermaid diagrams

A fenced `mermaid` block becomes inline SVG at build time. No Mermaid script ships in `dist/`.

````
```mermaid
flowchart LR
  Push --> Test --> Build --> Pages
```
````

The build renders each diagram twice, light and dark, in headless Chromium. The slide theme picks one. An invalid diagram fails the build and names the slide file. Run `npx playwright install chromium` once before building. Set `TILESDECK_CHROMIUM` to use another Chromium binary.

## Features

**MVP** (approved 2026-11-07):
- Arrow keys and on-screen direction links (done); swipe navigation on touch screens (done); theming through `data-theme` / `data-space` tokens (done).
- Overview mode: map menu on every slide (done, see above); a full-screen zoomed overview may follow.
- Presenter notes in a `popover`.
- Print / PDF via print stylesheet.

**Later:**
- Presenter view in a second window.
- Prerender neighboring tiles via Speculation Rules.
- Installable + offline via the framework's service worker.
- Single-file export for emailing decks (print-to-PDF covers this for now).

## Build-time libraries (candidates, all MIT)

| Need | Candidate | Notes |
|------|-----------|-------|
| Markdown parsing | markdown-it | Fast, plugin ecosystem; micromark if strict CommonMark matters |
| Front matter | gray-matter, or a 20-line parser | Prefer in-house if trivial |
| Code highlighting | Shiki | Highlights at build time, zero runtime JS |
| Math | KaTeX | Rendered to static HTML at build time |
| Diagrams | Mermaid | Pre-render to SVG at build time (decided; needs a headless browser in the build) |

## Decisions (2026-11-07)

- Slide source: one markdown file per slide, optional `deck.json` for positions.
- Mermaid: pre-rendered to SVG at build time; no diagram library in the browser.
- Single-file export: later, not in the MVP.
## Releasing

Releases are made from the maintainers' main repository. Open a PR here. Maintainers handle changesets and versions.

## How this repo is synced

This repository is a snapshot of the `projects/tilesDeck/` folder in the maintainers' main repository. Changes are made there and copied here, so the history here is short. Pull requests are welcome here; the maintainers carry accepted ones into the main repository, and the next snapshot brings them back.
