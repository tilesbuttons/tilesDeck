// Overflow check: open each built slide in a headless browser at a fixed view
// and list the ones whose page is taller than the view. Needs playwright + Chromium.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {join, normalize, extname, resolve, sep} from 'node:path';

export const VIEW = {width: 1280, height: 720};

const TYPES = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};

/** Serve a built deck folder on a random local port. Resolves to the server. */
export function serveDir(dir) {
  const root = resolve(dir);
  const server = createServer(async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      return res.writeHead(400).end('Bad request');
    }
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end();
    try {
      const body = await readFile(file);
      res.writeHead(200, {'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`}).end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/**
 * Check every slide in a built deck (`dir` holds sitemap.json).
 * Returns the slides taller than the view: [{url, title, src, height}].
 * Pass `browser` to reuse one; otherwise Chromium is launched and closed here.
 */
export async function findOverflow(dir, {browser, view = VIEW} = {}) {
  const sitemap = JSON.parse(readFileSync(join(dir, 'sitemap.json'), 'utf8'));
  let own;
  if (!browser) {
    const {chromium} = await import('playwright');
    browser = own = await chromium.launch();
  }
  const server = await serveDir(dir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const found = [];
  try {
    const page = await browser.newPage({viewport: view, reducedMotion: 'reduce'});
    for (const tile of sitemap.tiles) {
      await page.goto(`${base}/${tile.url}`);
      await page.waitForLoadState('load');
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      if (height > view.height) found.push({url: tile.url, title: tile.title, src: tile.src, height});
    }
    await page.close();
  } finally {
    server.close();
    if (own) await own.close();
  }
  return found;
}

/** One line per overflowing slide, for the console. */
export function formatOverflow(found, view = VIEW) {
  if (!found.length) return `No slide is taller than ${view.width}×${view.height}.`;
  return [
    `${found.length} slide(s) taller than ${view.width}×${view.height}:`,
    ...found.map((f) => `  ${f.src ?? f.url} "${f.title}": ${f.height}px`),
  ].join('\n');
}
