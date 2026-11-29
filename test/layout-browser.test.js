// Browser test: headings clear the Home/Map and theme buttons, and the overflow check
// lists slides taller than 1280×720. Skipped without a Chromium.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../src/build.js';
import {findOverflow, formatOverflow, serveDir} from '../src/overflow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, 'fixtures', 'overflow-deck');
const THEMING = join(HERE, '..', '..', 'tilesAndButtons', 'decks', 'theming');
const WIDTHS = [360, 768, 1280, 1920];

let chromium;
try {
  ({chromium} = await import('playwright'));
} catch {
  // no playwright installed
}

/** Gap in px between the lowest fixed button and the slide's first heading (negative = overlap). */
const clearance = (page) =>
  page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.deck-controls, .deck-theme')].map((el) => el.getBoundingClientRect().bottom);
    const heading = document.querySelector('.slide :is(h1, h2, h3)').getBoundingClientRect().top;
    return heading - Math.max(...buttons);
  });

async function headingGaps(browser, dir, url) {
  const server = await serveDir(dir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const gaps = {};
  try {
    for (const width of WIDTHS) {
      const page = await browser.newPage({viewport: {width, height: 720}});
      await page.goto(`${base}/${url}`);
      await page.waitForLoadState('load');
      await page.waitForFunction(() => customElements.get('tb-theme'));
      gaps[width] = await clearance(page);
      await page.close();
    }
  } finally {
    server.close();
  }
  return gaps;
}

test('slide layout in the browser', async (t) => {
  if (!chromium) return t.skip('playwright is not installed');
  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return t.skip(`no Chromium available: ${error.message.split('\n')[0]}`);
  }
  try {
    const out = mkdtempSync(join(tmpdir(), 'tilesdeck-layout-'));
    const sitemap = build({src: FIXTURE, out});

    await t.test('first heading clears the Home/Map and theme buttons at every width', async () => {
      for (const tile of sitemap.tiles) {
        const gaps = await headingGaps(browser, out, tile.url);
        for (const [width, gap] of Object.entries(gaps)) assert.ok(gap >= 4, `${tile.title} at ${width}px: heading is ${gap}px from the buttons`);
      }
    });

    await t.test('the overflow check lists only the tall slide', async () => {
      const found = await findOverflow(out, {browser});
      assert.deepEqual(found.map((f) => f.title), ['Tall']);
      assert.ok(found[0].height > 720);
      assert.match(formatOverflow(found), /1 slide\(s\) taller than 1280×720:\n {2}tall\.md "Tall": \d+px/);
      assert.equal(formatOverflow([]), 'No slide is taller than 1280×720.');
    });

    await t.test('theming deck demo slide heading clears the buttons', async (st) => {
      if (!existsSync(THEMING)) return st.skip('monorepo only: ../tilesAndButtons/decks/theming is not in this folder');
      const themingOut = mkdtempSync(join(tmpdir(), 'tilesdeck-theming-'));
      const themingMap = build({src: THEMING, out: themingOut});
      const demo = themingMap.tiles.find((tile) => tile.src === 'right-2-demo.md');
      const gaps = await headingGaps(browser, themingOut, demo.url);
      for (const [width, gap] of Object.entries(gaps)) assert.ok(gap >= 4, `at ${width}px the heading is ${gap}px from the buttons`);
      // Report, do not fail: real decks may overflow on purpose.
      st.diagnostic(formatOverflow(await findOverflow(themingOut, {browser})));
    });
  } finally {
    await browser.close();
  }
});
