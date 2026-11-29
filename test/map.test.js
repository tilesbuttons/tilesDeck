import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, readdirSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../src/build.js';

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, 'fixtures', 'nav-deck');
const tmp = () => mkdtempSync(join(tmpdir(), 'tilesdeck-map-'));

function built() {
  const out = tmp();
  const sitemap = build({src: FIXTURE, out});
  return {out, sitemap};
}

const tilesIn = (html) => [...html.matchAll(/<a class="map-tile([^"]*)" data-row="(\d+)" data-col="(\d+)" style="([^"]*)" href="\.\/([^"]+)"/g)];

test('map: every page carries the whole map as plain HTML, with its own tile marked', () => {
  const {out, sitemap} = built();
  for (const t of sitemap.tiles) {
    const html = readFileSync(join(out, t.url), 'utf8');
    const tiles = tilesIn(html);
    assert.equal(tiles.length, sitemap.tiles.length, `${t.url}: one map tile per slide`);
    const current = html.match(/<a class="map-tile[^"]*"[^>]*aria-current="page"/g);
    assert.equal(current.length, 1);
    assert.match(current[0], new RegExp(`data-row="${t.row}" data-col="${t.col}"`));
    for (const [, , , , , href] of tiles) assert.ok(existsSync(join(out, href)), `${t.url}: map link ${href} exists`);
  }
});

test('map: tiles sit at their grid positions, relative to the top-left tile', () => {
  const {out} = built();
  const tiles = tilesIn(readFileSync(join(out, 'index.html'), 'utf8'));
  const style = (row, col) => tiles.find((t) => t[2] === String(row) && t[3] === String(col))[4];
  assert.equal(style(0, 1), 'grid-row:1;grid-column:2'); // north: top middle
  assert.equal(style(1, 0), 'grid-row:2;grid-column:1'); // west
  assert.equal(style(2, 2), 'grid-row:3;grid-column:3'); // corner
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /--map-cols:3/);
});

test('map: the start tile is marked and Home links to it', () => {
  const {out} = built();
  for (const file of readdirSync(out).filter((f) => f.endsWith('.html') && f !== 'print.html')) {
    const html = readFileSync(join(out, file), 'utf8');
    assert.match(html, /class="pill deck-button deck-home"[^>]*href="\.\/index.html"/);
    assert.match(html, /class="map-tile[^"]*is-start[^"]*" data-row="1" data-col="1"/);
  }
});

test('map: opens with the native popover, so it needs no JavaScript; button is labeled', () => {
  const {out} = built();
  const html = readFileSync(join(out, 'page0-1.html'), 'utf8');
  assert.match(html, /<button class="pill deck-button deck-map-button" type="button"[^>]*popovertarget="deck-map"[^>]*>[\s\S]*Map<\/button>/);
  assert.match(html, /<nav class="deck-map" id="deck-map" popover[^>]*aria-label="Deck map">/);
  assert.match(html, /class="pill deck-button deck-home"[\s\S]*Home<\/a>/);
});

test('map: default deck (start 0-0) gets Home at index.html', () => {
  const out = tmp();
  build({src: join(here, '..', 'slides'), out});
  const html = readFileSync(join(out, 'page1-1.html'), 'utf8');
  assert.match(html, /deck-home"[^>]*href="\.\/index.html"/);
  assert.match(html, /class="map-tile[^"]*is-start[^"]*" data-row="0" data-col="0"/);
});
