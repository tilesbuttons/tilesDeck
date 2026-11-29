import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {build, BUTTON_DIR} from '../src/build.js';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'nav-deck');
const read = (dir, name) => readFileSync(join(dir, name), 'utf8');

function built() {
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-swipe-'));
  build({src: FIXTURE, out});
  return out;
}

test('swipe: the module is copied unchanged from tilesAndButtons into assets/', () => {
  assert.equal(read(built(), 'assets/swipe.js'), read(BUTTON_DIR, 'swipe.js'));
});

test('swipe: the page loads deck.js, which loads the module from assets/', () => {
  const out = built();
  assert.match(read(out, 'index.html'), /<script type="module" src=".\/deck.js"><\/script>/);
  assert.match(read(out, 'deck.js'), /import\('.\/assets\/swipe.js'\)/);
});

/**
 * Runs the built deck.js against a tiny fake page and sends it pointer events.
 * `links` are the page's a[data-dir] links; clicks are recorded.
 */
async function deckPage({mapOpen = false, selection = false} = {}) {
  const out = built();
  const clicks = [];
  const listeners = {};
  const links = Object.fromEntries(
    ['up', 'down', 'left', 'right'].map((dir) => [dir, {click: () => clicks.push(dir)}]),
  );
  const map = {matches: () => mapOpen, addEventListener() {}, querySelector: () => null};
  globalThis.Element = class {};
  globalThis.window = {addEventListener() {}};
  globalThis.addEventListener = () => {};
  globalThis.location = {href: 'http://x/index.html'};
  globalThis.getSelection = () => ({isCollapsed: !selection});
  globalThis.document = {
    documentElement: {style: {}, scrollHeight: 100, clientHeight: 100},
    getElementById: () => map,
    querySelector(sel) {
      const m = /a\[data-dir="(\w+)"\]/.exec(sel);
      return m ? links[m[1]] : null;
    },
    addEventListener(type, listener) {
      (listeners[type] ??= []).push(listener);
    },
  };
  await import(`${pathToFileURL(join(out, 'deck.js')).href}?${Math.random()}`);
  await new Promise((r) => setTimeout(r, 50)); // the dynamic import of swipe.js
  const send = (type, x, y, extra = {}) => {
    const e = {type, pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y, timeStamp: performance.now(), composedPath: () => [], ...extra};
    for (const l of listeners[type] ?? []) (l.handleEvent ?? l).call(l, e);
  };
  const swipe = (from, to, extra) => {
    send('pointerdown', ...from, extra);
    send('pointerup', ...to, extra);
  };
  return {clicks, swipe, listeners, documentElement: globalThis.document.documentElement};
}

test('swipe: a swipe follows the neighbor link on the opposite side, like content following the finger', async () => {
  const page = await deckPage();
  page.swipe([200, 100], [100, 100]); // swipe left: next to the right
  page.swipe([100, 100], [200, 100]);
  page.swipe([100, 200], [100, 100]); // swipe up: next below
  page.swipe([100, 100], [100, 200]);
  assert.deepEqual(page.clicks, ['right', 'left', 'down', 'up']);
});

test('swipe: listeners on the document are passive, and the page stays pinch-zoomable', async () => {
  const page = await deckPage();
  assert.deepEqual(Object.keys(page.listeners).filter((t) => t.startsWith('pointer')).sort(), ['pointercancel', 'pointerdown', 'pointerup']);
  assert.equal(page.documentElement.style.touchAction, 'pinch-zoom');
});

test('swipe: short moves, the open map and text selection do not navigate', async () => {
  const short = await deckPage();
  short.swipe([100, 100], [120, 100]);
  assert.deepEqual(short.clicks, []);

  const open = await deckPage({mapOpen: true});
  open.swipe([200, 100], [100, 100]);
  assert.deepEqual(open.clicks, []);

  const selecting = await deckPage({selection: true});
  selecting.swipe([200, 100], [100, 100]);
  assert.deepEqual(selecting.clicks, []);
});
