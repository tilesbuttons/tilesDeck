// Browser test: the deck map opens, moves and closes. Skipped without a Chromium.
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

function serve(root) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    try {
      const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
      res.writeHead(200, {'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`}).end(readFileSync(file));
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

let chromium;
try {
  ({chromium} = await import('playwright'));
} catch {
  // no playwright installed
}

const isOpen = (page) => page.evaluate(() => document.getElementById('deck-map').matches(':popover-open'));
// deck.js loads after the page, so wait for focus to land instead of reading it once.
const focusTile = (page, tile) =>
  page.waitForFunction((want) => `${document.activeElement?.dataset?.row}-${document.activeElement?.dataset?.col}` === want, tile);
const onMapButton = (page) => page.evaluate(() => document.activeElement?.classList.contains('deck-map-button'));

test('map opens, navigates and closes in the browser', async (t) => {
  if (!chromium) return t.skip('playwright is not installed');
  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return t.skip(`no Chromium available: ${error.message.split('\n')[0]}`);
  }
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-map-browser-'));
  const sitemap = build({src: FIXTURE, out});
  const server = await serve(out);
  const base = `http://127.0.0.1:${server.address().port}`;
  const home = sitemap.tiles.find((tile) => tile.row === 1 && tile.col === 1);
  try {
    const page = await browser.newPage();
    const open = async () => {
      await page.goto(`${base}/${home.url}`);
      await page.waitForLoadState('load');
      await page.waitForFunction(() => document.getElementById('deck-map'));
    };

    await t.test('opens with the button, focus on the current tile', async () => {
      await open();
      assert.equal(await isOpen(page), false);
      await page.click('.deck-map-button');
      assert.equal(await isOpen(page), true);
      await focusTile(page, '1-1');
    });

    await t.test('closes with Esc and focus returns to the Map button', async () => {
      await page.keyboard.press('Escape');
      assert.equal(await isOpen(page), false);
      assert.equal(await onMapButton(page), true);
    });

    await t.test('opens with m, arrows move between tiles without changing slide', async () => {
      await open();
      await page.keyboard.press('m');
      assert.equal(await isOpen(page), true);
      await focusTile(page, '1-1');
      await page.keyboard.press('ArrowRight');
      await focusTile(page, '1-2');
      await page.keyboard.press('ArrowLeft');
      await focusTile(page, '1-1');
      await page.keyboard.press('ArrowDown');
      await focusTile(page, '2-1');
      assert.equal(new URL(page.url()).pathname.endsWith(home.url), true);
    });

    await t.test('Enter on a tile lands on that slide', async () => {
      await page.keyboard.press('Enter');
      await page.waitForURL((url) => !url.pathname.endsWith(home.url));
      const target = sitemap.tiles.find((tile) => tile.row === 2 && tile.col === 1);
      assert.equal(new URL(page.url()).pathname.endsWith(target.url), true);
    });

    await t.test('closes by clicking outside', async () => {
      await open();
      await page.keyboard.press('m');
      assert.equal(await isOpen(page), true);
      await page.mouse.click(2, 2);
      assert.equal(await isOpen(page), false);
    });
  } finally {
    server.close();
    await browser.close();
  }
});
