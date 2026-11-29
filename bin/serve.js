#!/usr/bin/env node
// Minimal static server for previewing a built deck. View transitions need http(s), not file://.
// Like Cloudflare Pages, `/name` is served from `name.html`.
// Usage: node bin/serve.js [dir] [port] [--cloudflare]
// --cloudflare also redirects `/name.html` to `/name` and `/index.html` to `/` (308), the way
// Pages does, to test pretty links locally.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join, normalize, extname, resolve, sep} from 'node:path';

const args = process.argv.slice(2);
const cloudflare = args.includes('--cloudflare');
const [dir = 'dist', port = 8080] = args.filter((a) => a !== '--cloudflare');
const root = resolve(dir);
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
// Only text types get a charset. Images and fonts are binary.
const isText = (type) => type.startsWith('text/') || type === 'application/json' || type === 'image/svg+xml';

createServer(async (req, res) => {
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    return res.writeHead(400).end('Bad request');
  }
  const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
  if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end();
  if (cloudflare && path.endsWith('.html')) {
    const pretty = path.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
    return res.writeHead(308, {location: (pretty || '/') + new URL(req.url, 'http://x').search}).end();
  }
  try {
    let body;
    try {
      body = await readFile(file);
    } catch (error) {
      // /name is served from name.html, like Cloudflare Pages.
      if (extname(file) || path.endsWith('/')) throw error;
      body = await readFile(`${file}.html`);
      return res.writeHead(200, {'content-type': 'text/html; charset=utf-8'}).end(body);
    }
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    res.writeHead(200, {'content-type': isText(type) ? `${type}; charset=utf-8` : type}).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, () => console.log(`Serving ${dir}/ at http://localhost:${port}/`));
