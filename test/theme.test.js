import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build, THEME_DIR} from '../src/build.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => mkdtempSync(join(tmpdir(), 'tilesdeck-'));
const read = (dir, name) => readFileSync(join(dir, name), 'utf8');

test('theme: assets are copied unchanged from tilesAndButtons', () => {
  const out = tmp();
  build({src: join(root, 'slides'), out});
  for (const f of ['theme.css', 'theme.js']) {
    assert.equal(read(out, `assets/${f}`), read(THEME_DIR, f), f);
  }
});

test('theme: every page has the no-flash snippet before stylesheets, and a <tb-theme>', () => {
  const out = tmp();
  build({src: join(root, 'slides'), out});
  const snippet = read(THEME_DIR, 'no-flash.js')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith('//'))
    .join('');
  for (const name of readdirSync(out).filter((f) => f.endsWith('.html') && f !== 'print.html')) {
    const html = read(out, name);
    const at = html.indexOf(`<script>${snippet}</script>`);
    assert.ok(at > -1, `${name}: snippet missing`);
    assert.ok(at < html.indexOf('<link rel="stylesheet"'), `${name}: snippet must come before stylesheets`);
    assert.ok(html.indexOf('assets/theme.css') < html.indexOf('deck.css'), `${name}: theme.css before deck.css`);
    assert.match(html, /<tb-theme class="deck-theme" data-surface="glass" value="auto"><\/tb-theme>/, `${name}: control missing`);
    assert.match(html, /<html lang="en" data-theme="auto">/, `${name}: deck default missing`);
  }
});

test('theme: front matter theme sets data-theme on the slide body; omitted = deck default', () => {
  const src = tmp();
  writeFileSync(join(src, 'a.md'), '# A');
  writeFileSync(join(src, 'b.md'), '---\ntheme: inverse\n---\n# B');
  writeFileSync(join(src, 'c.md'), '---\ntheme: dark\n---\n# C');
  const out = join(tmp(), 'dist');
  build({src, out});
  assert.match(read(out, 'index.html'), /<body>/);
  assert.match(read(out, 'page0-1.html'), /<body data-theme="inverse">/);
  assert.match(read(out, 'page0-2.html'), /<body data-theme="dark">/);
});

test('theme: sample deck has an inverse slide', () => {
  const out = tmp();
  build({src: join(root, 'slides'), out});
  assert.match(read(out, 'page1-1.html'), /<body data-theme="inverse">/);
});

test('theme: invalid slide theme fails the build with a clear message', () => {
  const src = tmp();
  writeFileSync(join(src, 'a.md'), '---\ntheme: purple\n---\n# A');
  assert.throws(
    () => build({src, out: join(tmp(), 'dist')}),
    /a\.md: invalid theme "purple", expected one of light, dark, inverse/,
  );
});

test('theme: deck default via build option; invalid deck theme fails', () => {
  const out = tmp();
  build({src: join(root, 'slides'), out, theme: 'dark'});
  assert.match(read(out, 'index.html'), /<html lang="en" data-theme="dark">/);
  assert.match(read(out, 'index.html'), /<tb-theme class="deck-theme" data-surface="glass" value="dark">/);
  assert.throws(() => build({src: join(root, 'slides'), out: tmp(), theme: 'inverse'}), /invalid deck theme "inverse"/);
});
