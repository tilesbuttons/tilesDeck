import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../src/build.js';

const here = dirname(fileURLToPath(import.meta.url));
export const FIXTURE = join(here, 'fixtures', 'nav-deck');
const tmp = () => mkdtempSync(join(tmpdir(), 'tilesdeck-nav-'));
const read = (out, file) => readFileSync(join(out, file), 'utf8');

function built() {
  const out = tmp();
  build({src: FIXTURE, out});
  return out;
}

test('nav default: bottom links, unchanged markup', () => {
  const html = read(built(), 'page0-1.html');
  assert.match(html, /<body>/);
  assert.match(html, /<nav class="pill-nav tiles-nav" data-surface="glass" aria-label="Slide navigation">/);
  assert.match(html, /class="tile-link" data-dir="down" href=".\/index.html" title="Home"/);
});

test('nav edges: one arrow per side, each pointing to its neighbor, with custom labels', () => {
  const html = read(built(), 'index.html');
  assert.match(html, /<body data-nav="edges">/);
  assert.match(html, /<nav class="edge-nav"/);
  assert.match(html, /data-dir="up"[^>]*href=".\/page0-1.html"[^>]*aria-label="Problem one"/);
  assert.match(html, /data-dir="right"[^>]*href=".\/page1-2.html"[^>]*aria-label="See it work"/);
  assert.match(html, /data-dir="down"[^>]*href=".\/page2-1.html"[^>]*aria-label="Problem three"/);
  assert.match(html, /data-dir="left"[^>]*href=".\/page1-0.html"[^>]*aria-label="Problem four"/);
  assert.doesNotMatch(html, /class="tiles-nav"/);
});

test('nav edges without custom labels use the neighbor title', () => {
  const html = read(built(), 'page2-1.html');
  assert.match(html, /<nav class="edge-nav"/);
  assert.match(html, /data-dir="up"[^>]*href=".\/index.html"[^>]*aria-label="Home"/);
});

test('nav hidden: no visible nav, but links stay in the page for arrow keys', () => {
  const html = read(built(), 'page1-2.html');
  assert.match(html, /<body data-nav="hidden">/);
  assert.match(html, /<nav class="pill-nav tiles-nav"[^>]* hidden>/);
  assert.match(html, /data-dir="left" href=".\/index.html"/);
});

test('content links are resolved by the build, not hard-coded', () => {
  const html = read(built(), 'index.html');
  assert.match(html, /<a href=".\/page0-1.html" data-dir="up">Read about it<\/a>/);
  assert.match(html, /<a href=".\/page1-2.html" data-dir="right">See it work<\/a>/); // empty text: custom label
  assert.match(html, /<a href=".\/page2-2.html">Jump to the corner<\/a>/);
  assert.doesNotMatch(html, /nav:|tile:/);
  assert.match(read(built(), 'page1-2.html'), /<a href=".\/index.html" data-dir="left">Back home<\/a>/);
});

test('content links follow slides when they move', () => {
  const src = tmp();
  writeFileSync(join(src, 'a.md'), '---\ntile: 0-0\n---\n# A\n\n[](tile:5-5) and [go](nav:right)');
  writeFileSync(join(src, 'b.md'), '---\ntile: 0-1\ntitle: Bee\n---\n# B');
  writeFileSync(join(src, 'c.md'), '---\ntile: 5-5\n---\n# Far');
  const out = tmp();
  build({src, out});
  const html = read(out, 'index.html');
  assert.match(html, /<a href=".\/page5-5.html">Far<\/a>/);
  assert.match(html, /<a href=".\/page0-1.html" data-dir="right">go<\/a>/);
});

test('deck.json nav sets the deck default; a slide can override it', () => {
  const src = tmp();
  writeFileSync(join(src, 'deck.json'), '{"nav": "edges"}');
  writeFileSync(join(src, 'a.md'), '# A');
  writeFileSync(join(src, 'b.md'), '---\nnav: default\n---\n# B');
  const out = tmp();
  build({src, out});
  assert.match(read(out, 'index.html'), /<body data-nav="edges">/);
  assert.match(read(out, 'page0-1.html'), /<body>/);
});

test('bad nav input fails the build with a clear message', () => {
  const run = (files, config) => {
    const src = tmp();
    if (config) writeFileSync(join(src, 'deck.json'), JSON.stringify(config));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(src, name), text);
    return () => build({src, out: tmp()});
  };
  assert.throws(run({'a.md': '---\nnav: sideways\n---\n# A'}), /invalid nav "sideways"/);
  assert.throws(run({'a.md': '# A'}, {nav: 'spiral'}), /deck.json: invalid nav/);
  assert.throws(run({'a.md': '---\nnav-up: Nowhere\n---\n# A'}), /no tile to the up/);
  assert.throws(run({'a.md': '[x](nav:down)'}), /no tile to the down/);
  assert.throws(run({'a.md': '[x](nav:north)'}), /unknown direction/);
  assert.throws(run({'a.md': '[x](tile:9-9)'}), /no slide sits on tile 9-9/);
});
