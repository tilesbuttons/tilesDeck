import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build, parseFrontMatter} from '../src/build.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => mkdtempSync(join(tmpdir(), 'tilesdeck-'));
const FIXTURE = join(root, 'test', 'fixtures', 'nav-deck');

test('front matter: fields, comments, and body', () => {
  const {data, body} = parseFrontMatter('---\ntile: 1-0   # row-col\ntitle: Hi\n---\n# Body\n');
  assert.deepEqual(data, {tile: '1-0', title: 'Hi'});
  assert.equal(body, '# Body\n');
});

test('front matter: absent means empty data', () => {
  assert.deepEqual(parseFrontMatter('# Just markdown').data, {});
});

test('sample deck: one page per slide, sitemap matches front matter', () => {
  const out = tmp();
  const sitemap = build({src: join(root, 'slides'), out});

  const pages = readdirSync(out).filter((f) => f.endsWith('.html')).sort();
  assert.deepEqual(pages, ['index.html', 'page0-1.html', 'page0-2.html', 'page1-0.html', 'page1-1.html', 'print.html']);
  assert.equal(sitemap.tiles.length, 5);

  const onDisk = JSON.parse(readFileSync(join(out, 'sitemap.json'), 'utf8'));
  assert.deepEqual(onDisk, sitemap);
  assert.deepEqual(
    sitemap.tiles.map((t) => [t.src, `${t.row}-${t.col}`]),
    [
      ['01-intro.md', '0-0'],
      ['02-how.md', '0-1'],
      ['03-grid.md', '1-0'],
      ['04-pipeline.md', '1-1'],
      ['05-glass.md', '0-2'],
    ],
  );
});

test('sample deck: every neighbor link resolves, every slide is reachable', () => {
  const out = tmp();
  build({src: join(root, 'slides'), out});

  const seen = new Set(['index.html']);
  const queue = ['index.html'];
  while (queue.length) {
    const html = readFileSync(join(out, queue.shift()), 'utf8');
    for (const [, href] of html.matchAll(/class="tile-link"[^>]*href="\.\/([^"]+)"/g)) {
      assert.ok(existsSync(join(out, href)), `missing link target ${href}`);
      if (!seen.has(href)) {
        seen.add(href);
        queue.push(href);
      }
    }
  }
  assert.equal(seen.size, 5);
});

test('output has no runtime dependencies', () => {
  const out = tmp();
  build({src: join(root, 'slides'), out});
  assert.deepEqual(readdirSync(out).sort(), [
    'assets',
    'deck.css',
    'deck.js',
    'index.html',
    'page0-1.html',
    'page0-2.html',
    'page1-0.html',
    'page1-1.html',
    'print.html',
    'sitemap.json',
  ]);
  assert.deepEqual(readdirSync(join(out, 'assets')).sort(), ['swipe.js', 'theme.css', 'theme.js']);
  for (const file of ['deck.js', 'assets/theme.js']) {
    const js = readFileSync(join(out, file), 'utf8');
    assert.doesNotMatch(js, /^\s*import\b/m, `${file} must not import anything`);
  }
});

test('slides without tile fill row 0 left to right; duplicates fail', () => {
  const src = tmp();
  writeFileSync(join(src, 'a.md'), '# A');
  writeFileSync(join(src, 'b.md'), '# B');
  writeFileSync(join(src, 'c.md'), '---\ntile: 1-0\n---\n# C');
  const sitemap = build({src, out: join(tmp(), 'dist')});
  assert.deepEqual(
    sitemap.tiles.map((t) => [t.title, t.url]),
    [
      ['A', 'index.html'],
      ['B', 'page0-1.html'],
      ['C', 'page1-0.html'],
    ],
  );

  const dup = tmp();
  mkdirSync(dup, {recursive: true});
  writeFileSync(join(dup, 'a.md'), '---\ntile: 0-0\n---\n# A');
  writeFileSync(join(dup, 'b.md'), '---\ntile: 0-0\n---\n# B');
  assert.throws(() => build({src: dup, out: join(tmp(), 'dist')}), /already used/);
});

function fourWayDeck(config) {
  const src = tmp();
  writeFileSync(join(src, 'deck.json'), JSON.stringify(config));
  const tiles = {'1-1': 'Home', '0-1': 'North', '2-1': 'South', '1-0': 'West', '1-2': 'East'};
  for (const [tile, name] of Object.entries(tiles)) {
    writeFileSync(join(src, `${name.toLowerCase()}.md`), `---\ntile: ${tile}\n---\n# ${name}`);
  }
  return src;
}

test('start: any tile can be the start page, with links in all four directions', () => {
  const out = join(tmp(), 'dist');
  const sitemap = build({src: fourWayDeck({start: '1-1'}), out});
  assert.equal(sitemap.start, '1-1');
  assert.equal(sitemap.tiles.find((t) => t.title === 'Home').url, 'index.html');
  assert.equal(sitemap.tiles.find((t) => t.title === 'North').url, 'page0-1.html');

  const home = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(home, /<meta name="start" content="1-1"/);
  assert.match(home, /data-dir="up" href=".\/page0-1.html"/);
  assert.match(home, /data-dir="down" href=".\/page2-1.html"/);
  assert.match(home, /data-dir="left" href=".\/page1-0.html"/);
  assert.match(home, /data-dir="right" href=".\/page1-2.html"/);
  // Links back to the start point at index.html.
  assert.match(readFileSync(join(out, 'page0-1.html'), 'utf8'), /data-dir="down" href=".\/index.html"/);
  assert.ok(!existsSync(join(out, 'page1-1.html')));
});

test('start: missing start tile fails; no start keeps 0-0 as index.html', () => {
  assert.throws(() => build({src: fourWayDeck({start: '5-5'}), out: join(tmp(), 'dist')}), /No slide at tile 5-5/);
  assert.throws(() => build({src: fourWayDeck({start: 'x'}), out: join(tmp(), 'dist')}), /invalid tile/);
  const sitemap = build({src: join(root, 'slides'), out: join(tmp(), 'dist')});
  assert.equal(sitemap.start, '0-0');
  assert.equal(sitemap.tiles.find((t) => t.row === 0 && t.col === 0).url, 'index.html');
});

function titledDeck(config) {
  const src = tmp();
  writeFileSync(join(src, 'deck.json'), config);
  writeFileSync(join(src, 'a.md'), '# A');
  return src;
}

test('deck.json: title and theme are used by the build', () => {
  const src = titledDeck('{"title": "Q4 Plan", "theme": "dark"}');
  const out = join(tmp(), 'dist');
  const sitemap = build({src, out});
  assert.equal(sitemap.title, 'Q4 Plan');
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(html, /<html lang="en" data-theme="dark">/);
  assert.match(html, /<title>A · Q4 Plan<\/title>/);
});

test('deck.json: the title and theme options win', () => {
  const src = titledDeck('{"title": "Q4 Plan", "theme": "dark"}');
  const out = join(tmp(), 'dist');
  const sitemap = build({src, out, title: 'Flag title', theme: 'light'});
  assert.equal(sitemap.title, 'Flag title');
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<html lang="en" data-theme="light">/);
});

test('deck.json: invalid JSON fails the build with a deck.json message', () => {
  const src = titledDeck('{"title": ');
  assert.throws(() => build({src, out: join(tmp(), 'dist')}), /^Error: deck\.json: /);
});

test('notes: text after the notes marker becomes a popover and a button', () => {
  const src = tmp();
  writeFileSync(join(src, 'a.md'), '# A\n\nBody.\n\n<!-- notes -->\nSay **this** first.\n');
  writeFileSync(join(src, 'b.md'), '# B\n\nNo notes.\n');
  const out = join(tmp(), 'dist');
  build({src, out});
  const a = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(a, /<aside class="deck-notes" id="deck-notes" popover[^>]*>[\s\S]*Say <strong>this<\/strong> first\./);
  assert.match(a, /popovertarget="deck-notes"/);
  assert.doesNotMatch(a.split('<aside class="deck-notes"')[0], /Say /);
  const slideHtml = a.slice(a.indexOf('<main class="slide">'));
  assert.doesNotMatch(slideHtml.split('</main>')[0], /Say |notes/);
  const b = readFileSync(join(out, 'page0-1.html'), 'utf8');
  assert.doesNotMatch(b, /deck-notes|popovertarget="deck-notes"/);
});

test('notes: the stylesheet hides notes in print', () => {
  const css = readFileSync(join(root, 'src', 'assets', 'deck.css'), 'utf8');
  assert.match(css, /@media print\s*{[^}]*\.deck-notes/);
});

test('print: print.html holds every slide in grid order, without controls', () => {
  const out = tmp();
  const sitemap = build({src: join(root, 'slides'), out});
  const html = readFileSync(join(out, 'print.html'), 'utf8');
  const tiles = [...html.matchAll(/<section class="slide print-slide" data-tile="([\d-]+)"/g)].map((m) => m[1]);
  const expected = sitemap.tiles.map((t) => [t.row, t.col]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((t) => t.join('-'));
  assert.deepEqual(tiles, expected);
  assert.equal(tiles.length, sitemap.tiles.length);
  assert.doesNotMatch(html, /deck-controls|tiles-nav|edge-nav|<tb-theme|deck\.js/);
  assert.match(html, /<html lang="en" data-theme="light">/);
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(index, /class="pill deck-button deck-print"[^>]*href="\.\/print\.html"/);
});

test('print: the stylesheet breaks pages per slide and hides controls', () => {
  const css = readFileSync(join(root, 'src', 'assets', 'deck.css'), 'utf8');
  assert.match(css, /@media print[\s\S]*break-after: page/);
  assert.match(css, /@media print[\s\S]*\.deck-controls/);
  assert.match(css, /size: landscape/);
});

test('mermaid: a diagram becomes inline SVG and no Mermaid script ships', (t) => {
  const out = tmp();
  try {
    build({src: join(root, 'slides'), out});
  } catch (error) {
    if (/could not render diagrams/.test(error.message)) return t.skip(error.message);
    throw error;
  }
  const page = readFileSync(join(out, 'page1-1.html'), 'utf8');
  assert.match(page, /<figure class="mermaid-diagram">[\s\S]*<svg[\s\S]*<\/svg>/);
  assert.doesNotMatch(page, /<pre><code class="language-mermaid/);
  for (const f of readdirSync(out, {recursive: true})) {
    if (/\.(js|html)$/.test(f)) assert.doesNotMatch(readFileSync(join(out, f), 'utf8'), /mermaid\.(min\.)?js|mermaid\.initialize/);
  }
});

test('mermaid: an invalid diagram fails the build with the slide name', (t) => {
  const src = tmp();
  writeFileSync(join(src, '01-bad.md'), '# Bad\n\n```mermaid\nflowchart LR\n  A -->\n```\n');
  try {
    build({src, out: tmp()});
  } catch (error) {
    if (/could not render diagrams/.test(error.message)) return t.skip(error.message);
    assert.match(error.message, /01-bad\.md: invalid mermaid diagram/);
    return;
  }
  assert.fail('expected the build to throw');
});

test('mermaid: slides without diagrams do not start a browser', () => {
  const src = tmp();
  writeFileSync(join(src, '01-a.md'), '# A\n\n```js\nconst a = 1;\n```\n');
  assert.doesNotThrow(() => build({src, out: tmp()}));
});

test('links: pretty drops .html from slide, map, home, print and content links; default keeps it', () => {
  const html = join(mkdtempSync(join(tmpdir(), 'tilesdeck-links-html-')), 'out');
  const pretty = join(mkdtempSync(join(tmpdir(), 'tilesdeck-links-pretty-')), 'out');
  build({src: FIXTURE, out: html});
  build({src: FIXTURE, out: pretty, links: 'pretty'});
  const hrefs = (dir, file) => [...readFileSync(join(dir, file), 'utf8').matchAll(/href="(\.\/[^"]*)"/g)].map((m) => m[1]).filter((h) => !h.startsWith('./assets/') && !h.endsWith('.css'));
  for (const file of ['index.html', 'page0-1.html', 'print.html']) {
    assert.ok(hrefs(html, file).every((h) => h.endsWith('.html')), `default ${file}: ${hrefs(html, file)}`);
    const links = hrefs(pretty, file);
    assert.ok(links.length > 0);
    assert.ok(links.every((h) => !h.includes('.html')), `pretty ${file}: ${links}`);
  }
  assert.match(readFileSync(join(pretty, 'index.html'), 'utf8'), /class="pill deck-button deck-print"[^>]*href=".\/print"/);
  assert.match(readFileSync(join(pretty, 'page0-1.html'), 'utf8'), /class="pill deck-button deck-home"[^>]*href=".\/"/);
  assert.match(readFileSync(join(pretty, 'index.html'), 'utf8'), /data-dir="up"[^>]*href=".\/page0-1"/);
  assert.throws(() => build({src: FIXTURE, out: pretty, links: 'fancy'}), /invalid links "fancy"/);
});
