// Browser test: presenter notes open with the n key and the button. Skipped without a Chromium.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join, extname, normalize} from 'node:path';
import {build} from '../src/build.js';

const TYPES = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json'};

function serve(root) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    try {
      const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
      const body = readFileSync(file);
      res.writeHead(200, {'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`}).end(body);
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

test('notes open and close by key and button; slides without notes have no control', async (t) => {
  if (!chromium) return t.skip('playwright is not installed');
  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return t.skip(`no Chromium available: ${error.message.split('\n')[0]}`);
  }
  const src = mkdtempSync(join(tmpdir(), 'tilesdeck-notes-src-'));
  writeFileSync(join(src, 'a.md'), '# A\n\n<!-- notes -->\nSecret note.\n');
  writeFileSync(join(src, 'b.md'), '# B\n');
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-notes-'));
  build({src, out});
  const server = await serve(out);
  const base = `http://127.0.0.1:${server.address().port}`;
  const isOpen = (page) => page.evaluate(() => document.getElementById('deck-notes').matches(':popover-open'));
  try {
    const page = await browser.newPage();
    await page.goto(`${base}/index.html`);
    await page.waitForLoadState('load');
    await page.waitForFunction(() => document.getElementById('deck-notes'));
    assert.equal(await isOpen(page), false);
    assert.equal(await page.locator('#deck-notes').isVisible(), false);
    await page.keyboard.press('n');
    assert.equal(await isOpen(page), true);
    assert.match(await page.locator('#deck-notes').innerText(), /Secret note/);
    await page.keyboard.press('Escape');
    assert.equal(await isOpen(page), false);
    await page.locator('.deck-notes-button').click();
    assert.equal(await isOpen(page), true);
    await page.keyboard.press('n');
    assert.equal(await isOpen(page), false);

    await page.emulateMedia({media: 'print'});
    await page.evaluate(() => document.getElementById('deck-notes').showPopover());
    assert.equal(await page.locator('#deck-notes').isVisible(), false);

    await page.goto(`${base}/page0-1.html`);
    await page.waitForLoadState('load');
    assert.equal(await page.locator('.deck-notes-button').count(), 0);
    await page.keyboard.press('n');
    assert.equal(await page.locator('#deck-notes').count(), 0);
  } finally {
    await browser.close();
    server.close();
  }
});
