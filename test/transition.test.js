// Browser test: every arrow-key move gets the matching slide-* view transition type.
// `pagereveal` fires before first render, so the direction handler must be render-blocking
// (inline in <head>), not in the deferred deck.js (issue #84). Skipped without a Chromium.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join, dirname, extname, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../src/build.js';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'nav-deck');
const TYPES = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};

// Arrow key → the transition type the move must get (content slides opposite to the key).
const EXPECTED = {ArrowUp: 'slide-down', ArrowDown: 'slide-up', ArrowLeft: 'slide-right', ArrowRight: 'slide-left'};
const BACK = {ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp', ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft'};

// Runs before any page script: logs the view transition types of each pagereveal.
const PROBE = () => {
  window.addEventListener('pagereveal', (event) => {
    setTimeout(() => {
      const log = JSON.parse(sessionStorage.getItem('reveals') ?? '[]');
      log.push({url: location.pathname.split('/').pop(), types: event.viewTransition ? [...event.viewTransition.types] : null});
      sessionStorage.setItem('reveals', JSON.stringify(log));
    }, 0);
  });
};

/** With `cloudflare`, `.html` URLs get a 308 to the pretty URL and `/name` is served from `name.html`. */
function serve(root, {cloudflare = false} = {}) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    // A late deck.js is what made the old handler miss `pagereveal`; keep it late on purpose.
    if (path.endsWith('/deck.js')) await new Promise((done) => setTimeout(done, 300));
    if (cloudflare && path.endsWith('.html')) {
      return res.writeHead(308, {location: path.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '') || '/'}).end();
    }
    try {
      let file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
      if (cloudflare && !extname(file)) file += '.html';
      const body = readFileSync(file);
      res.writeHead(200, {'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`}).end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Walk home → each branch → home with arrow keys; return [{key, url, types}] per move. */
export async function walk(page, base, keys = Object.keys(EXPECTED), home = 'index.html') {
  await page.addInitScript(PROBE);
  await page.goto(`${base}/${home}`);
  await page.waitForLoadState('load');
  const moves = [];
  const press = async (key) => {
    const before = await page.evaluate(() => JSON.parse(sessionStorage.getItem('reveals') ?? '[]').length);
    await page.keyboard.press(key);
    await page.waitForFunction((n) => JSON.parse(sessionStorage.getItem('reveals') ?? '[]').length > n, before);
    const log = await page.evaluate(() => JSON.parse(sessionStorage.getItem('reveals')));
    moves.push({key, ...log.at(-1)});
    await page.waitForLoadState('load'); // deck.js (key handler) is ready on the new page
    await page.waitForTimeout(500); // let the slide animation end; a move mid-animation can skip the transition
  };
  for (const key of keys) {
    await press(key);
    await press(BACK[key]);
  }
  return moves;
}

let chromium;
try {
  ({chromium} = await import('playwright'));
} catch {
  // no playwright installed
}

test('every arrow-key move gets its slide-* transition type', async (t) => {
  if (!chromium) return t.skip('playwright is not installed');
  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return t.skip(`no Chromium available: ${error.message.split('\n')[0]}`);
  }
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-transition-'));
  build({src: FIXTURE, out});
  const server = await serve(out);
  try {
    const page = await browser.newPage();
    const moves = await walk(page, `http://127.0.0.1:${server.address().port}`);
    assert.equal(moves.length, 8);
    // Chromium now and then skips a cross-document transition outright (no viewTransition at
    // all, types null); that is not our handler, so those moves are ignored. A missed handler
    // shows as an empty type list, which fails below.
    const played = moves.filter((m) => m.types);
    assert.ok(played.length >= 4, `too few transitions played: ${JSON.stringify(moves)}`);
    for (const m of played) {
      assert.deepEqual(m.types, [EXPECTED[m.key]], `${m.key} to ${m.url} got ${JSON.stringify(m.types)}`);
    }
  } finally {
    server.close();
    await browser.close();
  }
});

// Cloudflare Pages drops `.html` with a 308. A pretty-link build must keep the direction types
// and must not abort the transition with an InvalidStateError (issue #222).
test('pretty links behind Cloudflare-style 308 redirects: right slide-* type, no page errors', async (t) => {
  if (!chromium) return t.skip('playwright is not installed');
  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return t.skip(`no Chromium available: ${error.message.split('\n')[0]}`);
  }
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-transition-pretty-'));
  build({src: FIXTURE, out, links: 'pretty'});
  const server = await serve(out, {cloudflare: true});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const moves = await walk(page, `http://127.0.0.1:${server.address().port}`, Object.keys(EXPECTED), '');
    assert.equal(moves.length, 8);
    const played = moves.filter((m) => m.types);
    // Chromium sometimes skips a cross-document transition and reports it as an uncaught
    // "ViewTransition opt-in disabled" (also on plain .html links, no redirect involved). Only
    // those, and no more than the moves it skipped, are tolerated; anything else is a failure.
    assert.deepEqual(errors.filter((e) => !e.includes('ViewTransition opt-in disabled')), []);
    assert.ok(errors.length <= moves.length - played.length, `page errors without a skipped transition: ${JSON.stringify({errors, moves})}`);
    assert.ok(played.length >= 4, `too few transitions played: ${JSON.stringify(moves)}`);
    for (const m of played) {
      assert.deepEqual(m.types, [EXPECTED[m.key]], `${m.key} to ${m.url} got ${JSON.stringify(m.types)}`);
    }
  } finally {
    server.close();
    await browser.close();
  }
});
