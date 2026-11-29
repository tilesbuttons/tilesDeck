import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../src/build.js';
import {highlight} from '../src/highlight.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function deckWith(markdown) {
  const src = mkdtempSync(join(tmpdir(), 'tilesdeck-hl-src-'));
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-hl-out-'));
  writeFileSync(join(src, '01-code.md'), markdown);
  build({src, out});
  return readFileSync(join(out, 'index.html'), 'utf8');
}

test('css block is highlighted with dual-theme variables', () => {
  const page = deckWith('# Code\n\n```css\na { color: red; }\n```\n');
  assert.match(page, /<pre class="shiki[^"]*"/);
  assert.match(page, /--shiki-light:#[0-9a-f]+;--shiki-dark:#[0-9a-f]+/i);
  // Colors live in variables only: no fixed token color that would ignore the scheme.
  assert.doesNotMatch(page, /style="color:/);
  assert.match(page, />color</);
});

test('html block is highlighted', () => {
  const page = deckWith('# Code\n\n```html\n<p class="x">Hi</p>\n```\n');
  assert.match(page, /<pre class="shiki/);
  assert.match(page, /--shiki-light/);
  assert.match(page, /&#x3C;|&lt;/); // angle brackets escaped inside tokens
});

test('js, json and sh are known languages', () => {
  for (const lang of ['js', 'json', 'sh']) {
    assert.ok(highlight('x', lang), `${lang} should highlight`);
  }
});

test('unknown language renders plain, escaped, without Shiki markup', () => {
  const page = deckWith('# Code\n\n```klingon\nqapla <b>\n```\n');
  assert.match(page, /<pre><code class="language-klingon">qapla &lt;b&gt;/);
  assert.doesNotMatch(page, /shiki/);
});

test('fence without a language renders plain', () => {
  const page = deckWith('# Code\n\n```\nplain\n```\n');
  assert.match(page, /<pre><code>plain/);
});

test('output ships no Shiki JavaScript and deck.css switches with light-dark()', () => {
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-hl-'));
  build({src: join(root, 'slides'), out});
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.js')), ['deck.js']);
  const css = readFileSync(join(out, 'deck.css'), 'utf8');
  assert.match(css, /pre\.shiki span\s*{\s*color:\s*light-dark\(var\(--shiki-light\),\s*var\(--shiki-dark\)\)/);
  for (const f of ['deck.js', 'assets/theme.js']) assert.doesNotMatch(readFileSync(join(out, f), 'utf8'), /shiki/i);
});
