import {readdirSync, readFileSync, mkdirSync, writeFileSync, copyFileSync, rmSync, existsSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import MarkdownIt from 'markdown-it';
import {highlight} from './highlight.js';
import {renderDiagrams} from './mermaid.js';

const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'assets');
const ASSETS = ['deck.css', 'deck.js'];
// Inlined in each page's <head> (render-blocking), not copied: see assets/direction.js.
const DIRECTION_SCRIPT = readFileSync(join(ASSETS_DIR, 'direction.js'), 'utf8')
  .split(/\r?\n/)
  .filter((l) => l.trim() && !l.trim().startsWith('//'))
  .join('\n');

// Theming comes from tilesAndButtons, copied as-is (fix it there, not here).
export const THEME_DIR = dirname(fileURLToPath(import.meta.resolve('@tilesbuttons/theme/theme.js')));
const THEME_ASSETS = ['theme.css', 'theme.js'];
// Swipe detection comes from tilesAndButtons too (components/swipe.js, no dependencies), copied as-is.
export const BUTTON_DIR = dirname(fileURLToPath(import.meta.resolve('@tilesbuttons/components/swipe.js')));
const BUTTON_ASSETS = ['swipe.js'];
export const DECK_THEMES = ['auto', 'light', 'dark'];
export const SLIDE_THEMES = ['light', 'dark', 'inverse'];
export const NAV_STYLES = ['default', 'edges', 'hidden'];

/** The no-flash snippet from tilesAndButtons, without its comment line. */
function noFlashSnippet() {
  return readFileSync(join(THEME_DIR, 'no-flash.js'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith('//'))
    .join('');
}

const NOTES_MARKER = /^[ \t]*<!--\s*notes\s*-->[ \t]*\r?$/m;

const DIRECTIONS = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

const ARROWS = {up: '↑', down: '↓', left: '←', right: '→'};

/**
 * Split a markdown file into front matter fields and body.
 * Supports `key: value` lines and `# comments` between leading `---` fences.
 */
export function parseFrontMatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return {data: {}, body: text};

  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const clean = line.replace(/\s+#.*$/, '').trim();
    if (!clean || clean.startsWith('#')) continue;
    const i = clean.indexOf(':');
    if (i === -1) continue;
    data[clean.slice(0, i).trim()] = clean.slice(i + 1).trim();
  }
  return {data, body: text.slice(match[0].length)};
}

export const LINK_STYLES = ['html', 'pretty'];

/**
 * The start tile is index.html; every other tile is page<row>-<col>.html.
 * Pretty links (for hosts that strip `.html`, like Cloudflare Pages) drop the extension: the
 * start tile becomes the folder itself (an empty name, so `./`), the others `page<row>-<col>`.
 */
export function pageUrl(row, col, start = [0, 0], pretty = false) {
  const isStart = row === start[0] && col === start[1];
  if (pretty) return isStart ? '' : `page${row}-${col}`;
  return isStart ? 'index.html' : `page${row}-${col}.html`;
}

const printUrl = (pretty) => (pretty ? 'print' : 'print.html');

/** Read the optional deck.json next to the slides. Missing file means no settings. */
export function loadDeckConfig(srcDir) {
  const file = join(srcDir, 'deck.json');
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`deck.json: ${error.message}`);
  }
}

function parseTile(value, file) {
  const m = /^(\d+)-(\d+)$/.exec(value ?? '');
  if (!m) throw new Error(`${file}: invalid tile "${value}", expected row-col like 1-0`);
  return [Number(m[1]), Number(m[2])];
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
}

/** Read slides, place them on the grid. Explicit `tile` wins; others fill row 0 left to right. */
export function loadSlides(srcDir) {
  const files = readdirSync(srcDir).filter((f) => f.endsWith('.md')).sort();
  const md = new MarkdownIt({
    html: true,
    // Fenced code is highlighted at build time; '' makes markdown-it render unknown languages plain.
    highlight: (code, lang) => highlight(code, lang.split(/\s/)[0]) ?? '',
  }); // slides are the author's own content: inline HTML allowed
  // Mermaid fences become placeholders here and are rendered together once all slides are read.
  const diagrams = [];
  let currentFile = '';
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, i, options, env, self) => {
    const token = tokens[i];
    if (token.info.trim().split(/\s/)[0] !== 'mermaid') return fence(tokens, i, options, env, self);
    diagrams.push({file: currentFile, code: token.content});
    return `<!--mermaid-${diagrams.length - 1}-->\n`;
  };
  const taken = new Map();
  const slides = files.map((file) => {
    const {data, body} = parseFrontMatter(readFileSync(join(srcDir, file), 'utf8'));
    currentFile = file;
    // Everything after a line with only `<!-- notes -->` is the presenter notes.
    const [main, ...noteParts] = body.split(NOTES_MARKER);
    const html = md.render(main);
    const notes = noteParts.length ? md.render(noteParts.join('\n')) : '';
    const heading = /<h[1-6][^>]*>(.*?)<\/h[1-6]>/.exec(html)?.[1].replace(/<[^>]+>/g, '');
    if (data.theme !== undefined && !SLIDE_THEMES.includes(data.theme)) {
      throw new Error(`${file}: invalid theme "${data.theme}", expected one of ${SLIDE_THEMES.join(', ')}`);
    }
    if (data.nav !== undefined && !NAV_STYLES.includes(data.nav)) {
      throw new Error(`${file}: invalid nav "${data.nav}", expected one of ${NAV_STYLES.join(', ')}`);
    }
    return {file, data, html, notes, title: data.title ?? heading ?? file.replace(/\.md$/, '')};
  });

  if (diagrams.length) {
    const svgs = renderDiagrams(diagrams);
    for (const s of slides) s.html = s.html.replace(/<!--mermaid-(\d+)-->/g, (_, n) => svgs[Number(n)]);
  }

  for (const s of slides) {
    if (s.data.tile === undefined) continue;
    s.tile = parseTile(s.data.tile, s.file);
    const key = s.tile.join('-');
    if (taken.has(key)) throw new Error(`${s.file}: tile ${key} already used by ${taken.get(key)}`);
    taken.set(key, s.file);
  }

  let col = 0;
  for (const s of slides) {
    if (s.tile) continue;
    while (taken.has(`0-${col}`)) col++;
    s.tile = [0, col];
    taken.set(`0-${col}`, s.file);
  }

  return slides;
}

/** A label from front matter: trims surrounding quotes. */
function unquote(value) {
  return value.replace(/^(["'])(.*)\1$/, '$2');
}

/** Neighbor links for one slide, with custom labels from `nav-<direction>` front matter. */
function neighborsOf(slide, byTile, start, pretty) {
  const [row, col] = slide.tile;
  const neighbors = {};
  for (const [dir, [dr, dc]] of Object.entries(DIRECTIONS)) {
    const n = byTile.get(`${row + dr}-${col + dc}`);
    const label = slide.data[`nav-${dir}`];
    if (!n) {
      if (label !== undefined) throw new Error(`${slide.file}: nav-${dir} set, but there is no tile to the ${dir}`);
      continue;
    }
    neighbors[dir] = {url: pageUrl(...n.tile, start, pretty), title: n.title, label: label === undefined ? n.title : unquote(label)};
  }
  return neighbors;
}

/**
 * Resolve links in slide content at build time, so they stay right when slides move.
 * `[text](nav:right)` links to the neighbor on that side; `[text](tile:1-2)` links to that tile.
 * Empty link text becomes the label (nav:) or the tile title (tile:).
 */
function resolveContentLinks(slide, neighbors, byTile, start, pretty) {
  return slide.html.replace(/<a\b([^>]*?)\bhref="(nav|tile):([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (all, before, kind, target, after, inner) => {
    let url, label, extra = '';
    if (kind === 'nav') {
      const n = neighbors[target];
      if (!DIRECTIONS[target]) throw new Error(`${slide.file}: unknown direction "nav:${target}", expected up, down, left or right`);
      if (!n) throw new Error(`${slide.file}: nav:${target} link, but there is no tile to the ${target}`);
      ({url, label} = n);
      extra = ` data-dir="${target}"`;
    } else {
      const t = byTile.get(target);
      if (!t) throw new Error(`${slide.file}: tile:${target} link, but no slide sits on tile ${target}`);
      url = pageUrl(...t.tile, start, pretty);
      label = t.title;
    }
    return `<a${before}href="./${url}"${extra}${after}>${inner.trim() ? inner : escapeHtml(label)}</a>`;
  });
}

function navHtml(style, neighbors) {
  if (style === 'edges') {
    const links = Object.entries(neighbors)
      .map(
        ([dir, n]) =>
          `<a class="tile-link edge" data-dir="${dir}" data-surface="glass" href="./${n.url}" title="${escapeHtml(n.label)}" aria-label="${escapeHtml(n.label)}"><span class="edge-arrow" aria-hidden="true">${ARROWS[dir]}</span><span class="edge-label">${escapeHtml(n.label)}</span></a>`,
      )
      .join('\n      ');
    return `<nav class="edge-nav" aria-label="Slide navigation">
      ${links}
    </nav>`;
  }
  const links = Object.entries(neighbors)
    .map(
      ([dir, n]) =>
        `<a class="tile-link" data-dir="${dir}" href="./${n.url}" title="${escapeHtml(n.label)}">${ARROWS[dir]}<span>${escapeHtml(n.label)}</span></a>`,
    )
    .join('\n      ');
  // hidden: still in the page, so arrow keys work; the slide's own content shows the way.
  return `<nav class="pill-nav tiles-nav" data-surface="glass" aria-label="Slide navigation"${style === 'hidden' ? ' hidden' : ''}>
      ${links}
    </nav>`;
}

/**
 * The deck map, as plain HTML: every tile at its grid position, the current one marked.
 * Built into every page, so it works without JavaScript and needs no runtime data.
 */
function mapHtml(slides, current, start, pretty) {
  const hasNotes = Boolean(current.notes.trim());
  const minRow = Math.min(...slides.map((s) => s.tile[0]));
  const minCol = Math.min(...slides.map((s) => s.tile[1]));
  const cols = Math.max(...slides.map((s) => s.tile[1])) - minCol + 1;
  const tiles = slides
    .map((s) => {
      const [r, c] = s.tile;
      const isCurrent = s === current;
      const isStart = r === start[0] && c === start[1];
      const cls = ['map-tile', isCurrent ? 'is-current' : '', isStart ? 'is-start' : ''].filter(Boolean).join(' ');
      return `<a class="${cls}" data-row="${r}" data-col="${c}" style="grid-row:${r - minRow + 1};grid-column:${c - minCol + 1}" href="./${pageUrl(r, c, start, pretty)}" title="${escapeHtml(s.title)}"${isCurrent ? ' aria-current="page"' : ''}><span>${escapeHtml(s.title)}</span></a>`;
    })
    .join('\n        ');
  return `<div class="deck-controls">
      <a class="pill deck-button deck-home" data-surface="glass" href="./${pageUrl(...start, start, pretty)}" title="Go to the start page"><span aria-hidden="true">&#8962;</span> Home</a>
      <button class="pill deck-button deck-map-button" type="button" data-surface="glass" popovertarget="deck-map" title="Show the deck map (m)"><span aria-hidden="true">&#9638;</span> Map</button>
      <a class="pill deck-button deck-print" data-surface="glass" href="./${printUrl(pretty)}" title="Open the print page: all slides, one per page"><span aria-hidden="true">&#9113;</span> Print</a>${
        hasNotes
          ? `
      <button class="pill deck-button deck-notes-button" type="button" data-surface="glass" popovertarget="deck-notes" title="Show the presenter notes (n)"><span aria-hidden="true">&#9998;</span> Notes</button>`
          : ''
      }
    </div>${
      hasNotes
        ? `
    <aside class="deck-notes" id="deck-notes" popover data-surface="glass" aria-label="Presenter notes">
${current.notes}
    </aside>`
        : ''
    }
    <nav class="deck-map" id="deck-map" popover data-surface="glass" aria-label="Deck map">
      <div class="map-grid" style="--map-cols:${cols}">
        ${tiles}
      </div>
    </nav>`;
}

function renderPage({slide, html, neighbors, deckTitle, deckTheme, snippet, start, navStyle, map}) {
  const [row, col] = slide.tile;

  return `<!DOCTYPE html>
<html lang="en" data-theme="${deckTheme}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="tile" content="${row}-${col}" />
    <meta name="start" content="${start.join('-')}" />
    <title>${escapeHtml(slide.title)} · ${escapeHtml(deckTitle)}</title>
    <script>${snippet}</script>
    <script>${DIRECTION_SCRIPT}</script>
    <link rel="stylesheet" href="./assets/theme.css" />
    <link rel="stylesheet" href="./deck.css" />
    <script type="module" src="./assets/theme.js"></script>
    <script type="module" src="./deck.js"></script>
  </head>
  <body${navStyle === 'default' ? '' : ` data-nav="${navStyle}"`}${slide.data.theme ? ` data-theme="${slide.data.theme}"` : ''}>
    <tb-theme class="deck-theme" data-surface="glass" value="${deckTheme}"></tb-theme>
    ${map}
    <main class="slide">
${html}
    </main>
    ${navHtml(navStyle, neighbors)}
  </body>
</html>
`;
}

/**
 * print.html: every slide in grid order (row by row), one slide per printed page.
 * Always light, with no controls, so it prints well. Slide themes are not used here.
 */
function renderPrintPage({slides, byTile, start, deckTitle, pretty}) {
  const ordered = [...slides].sort((a, b) => a.tile[0] - b.tile[0] || a.tile[1] - b.tile[1]);
  const sections = ordered
    .map((slide) => {
      const html = resolveContentLinks(slide, neighborsOf(slide, byTile, start, pretty), byTile, start, pretty);
      return `    <section class="slide print-slide" data-tile="${slide.tile.join('-')}">
${html}
    </section>`;
    })
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Print · ${escapeHtml(deckTitle)}</title>
    <link rel="stylesheet" href="./assets/theme.css" />
    <link rel="stylesheet" href="./deck.css" />
  </head>
  <body class="print-deck">
    <p class="print-hint"><a href="./${pageUrl(...start, start, pretty)}">Back to the deck</a>. Use your browser's Print to save a PDF, landscape, background graphics on.</p>
    <main class="print-slides">
${sections}
    </main>
  </body>
</html>
`;
}

/** Build a deck from `src` (folder of .md slides) into `out`. Returns the sitemap. */
export function build({src, out, title, theme, links}) {
  const config = loadDeckConfig(src);
  title ??= config.title ?? 'tilesDeck';
  theme ??= config.theme ?? 'auto';
  if (!DECK_THEMES.includes(theme)) {
    throw new Error(`invalid deck theme "${theme}", expected one of ${DECK_THEMES.join(', ')}`);
  }
  links ??= config.links ?? 'html';
  if (!LINK_STYLES.includes(links)) {
    throw new Error(`invalid links "${links}", expected one of ${LINK_STYLES.join(', ')}`);
  }
  const pretty = links === 'pretty';
  const deckNav = config.nav ?? 'default';
  if (!NAV_STYLES.includes(deckNav)) {
    throw new Error(`deck.json: invalid nav "${deckNav}", expected one of ${NAV_STYLES.join(', ')}`);
  }
  const slides = loadSlides(src);
  const snippet = noFlashSnippet();
  const byTile = new Map(slides.map((s) => [s.tile.join('-'), s]));
  const start = parseTile(config.start ?? '0-0', 'deck.json start');
  if (!byTile.has(start.join('-'))) {
    throw new Error(`No slide at tile ${start.join('-')} (the deck start)`);
  }

  rmSync(out, {recursive: true, force: true});
  mkdirSync(out, {recursive: true});

  const sitemap = {title, start: start.join('-'), tiles: []};
  for (const slide of slides) {
    const [row, col] = slide.tile;
    const neighbors = neighborsOf(slide, byTile, start, pretty);
    const page = renderPage({
      slide,
      html: resolveContentLinks(slide, neighbors, byTile, start, pretty),
      neighbors,
      deckTitle: title,
      deckTheme: theme,
      snippet,
      start,
      navStyle: slide.data.nav ?? deckNav,
      map: mapHtml(slides, slide, start, pretty),
    });
    writeFileSync(join(out, pageUrl(row, col, start)), page);
    sitemap.tiles.push({row, col, url: pageUrl(row, col, start), title: slide.title, src: slide.file});
  }

  writeFileSync(join(out, 'print.html'), renderPrintPage({slides, byTile, start, deckTitle: title, pretty}));
  writeFileSync(join(out, 'sitemap.json'), JSON.stringify(sitemap, null, 2) + '\n');
  for (const asset of ASSETS) copyFileSync(join(ASSETS_DIR, asset), join(out, asset));
  mkdirSync(join(out, 'assets'));
  for (const asset of THEME_ASSETS) copyFileSync(join(THEME_DIR, asset), join(out, 'assets', asset));
  for (const asset of BUTTON_ASSETS) copyFileSync(join(BUTTON_DIR, asset), join(out, 'assets', asset));
  return sitemap;
}
