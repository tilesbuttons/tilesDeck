// Browser test: on the space deck's live demo, a card's step control resizes that card's
// caption, chips and button, and leaves the other cards alone. Skipped without a Chromium.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../src/build.js';
import {serveDir} from '../src/overflow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SPACE_DECK = join(HERE, '..', '..', 'tilesAndButtons', 'decks', 'space');

let chromium;
try {
  ({chromium} = await import('playwright'));
} catch {
  // no playwright installed
}

/** Computed font sizes in px of one pane's card, caption, chips and button. */
const sizes = (page, pane) =>
  page.evaluate((index) => {
    const card = document.querySelectorAll('#demo .pane')[index].querySelector('.card');
    const px = (el) => parseFloat(getComputedStyle(el).fontSize);
    return {
      card: px(card),
      caption: px(card.querySelector('.caption')),
      chips: px(card.querySelector('.chips span')),
      button: px(card.querySelector('button')),
    };
  }, pane);

const label = (page, pane) => page.locator('#demo .pane .meta').nth(pane).innerText();

test('space demo: one card changes, the others stay', async (t) => {
  if (!existsSync(SPACE_DECK)) return t.skip('monorepo only: ../tilesAndButtons/decks/space is not in this folder');
  if (!chromium) return t.skip('playwright is not installed');
  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return t.skip(`no Chromium available: ${error.message.split('\n')[0]}`);
  }
  const out = mkdtempSync(join(tmpdir(), 'tilesdeck-space-demo-'));
  const sitemap = build({src: SPACE_DECK, out});
  const demo = sitemap.tiles.find((tile) => tile.title === 'Live demo');
  const server = await serveDir(out);
  try {
    const page = await browser.newPage({viewport: {width: 1280, height: 720}});
    await page.goto(`http://127.0.0.1:${server.address().port}/${demo.url}`);
    await page.waitForFunction(() => customElements.get('tb-space') && document.querySelector('#demo .meta')?.textContent);

    await t.test('the placements start at smaller, same and larger', async () => {
      const [side, main, detail] = [await sizes(page, 0), await sizes(page, 1), await sizes(page, 2)];
      assert.ok(side.card < main.card && main.card < detail.card);
      assert.ok(Math.abs(main.card / side.card - 1.2) < 0.01);
    });

    await t.test('a step on one card resizes its parts and leaves the others', async () => {
      const before = [await sizes(page, 0), await sizes(page, 1), await sizes(page, 2)];
      await page.locator('#demo .pane').nth(1).getByRole('button', {name: 'larger'}).click();
      const after = [await sizes(page, 0), await sizes(page, 1), await sizes(page, 2)];
      for (const part of ['card', 'caption', 'chips', 'button']) {
        assert.ok(Math.abs(after[1][part] / before[1][part] - 1.2) < 0.01, `${part} grows one step`);
      }
      assert.deepEqual(after[0], before[0]);
      assert.deepEqual(after[2], before[2]);
    });

    await t.test('labels show px and the ratio to the parent, also after A+ and A-', async () => {
      const check = async () => {
        for (const pane of [0, 1, 2]) {
          const s = await sizes(page, pane);
          const text = await label(page, pane);
          const parent = await page.evaluate((i) => parseFloat(getComputedStyle(document.querySelectorAll('#demo .pane')[i]).fontSize), pane);
          const card = new RegExp(`Card ${Math.round(s.card * 10) / 10} px · ×${(s.card / parent).toFixed(2)} of parent`);
          const caption = new RegExp(`Caption ${Math.round(s.caption * 10) / 10} px · ×${(s.caption / s.card).toFixed(2)} of parent`);
          assert.match(text, card);
          assert.match(text, caption);
        }
      };
      await check();
      const first = await sizes(page, 0);
      await page.locator('#demo tb-space').getByRole('button').last().click();
      assert.ok((await sizes(page, 0)).card > first.card, 'A+ grows the cards');
      await check();
      await page.locator('#demo tb-space').getByRole('button').first().click();
      await page.locator('#demo tb-space').getByRole('button').first().click();
      assert.ok((await sizes(page, 0)).card < first.card, 'A- shrinks the cards');
      await check();
    });

    await t.test('the card flashes, unless reduced motion is on', async () => {
      const flashes = () => page.evaluate(() => document.querySelectorAll('#demo .card.flash').length);
      await page.waitForFunction(() => !document.querySelector('#demo .card.flash'));
      await page.locator('#demo .pane').nth(2).getByRole('button', {name: 'same'}).click();
      assert.equal(await flashes(), 1);
      await page.emulateMedia({reducedMotion: 'reduce'});
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#demo .meta')?.textContent);
      await page.locator('#demo .pane').nth(2).getByRole('button', {name: 'smaller'}).click();
      assert.equal(await flashes(), 0);
      assert.match(await label(page, 2), /Card [\d.]+ px/);
    });
  } finally {
    server.close();
    await browser.close();
  }
});
