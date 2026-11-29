import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
import {fileURLToPath} from 'node:url';

const serve = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'serve.js');

function get(port, path, headers = false) {
  return new Promise((resolve, reject) => {
    // A raw path keeps %2f and bad encodings as sent.
    request({host: '127.0.0.1', port, path, method: 'GET'}, (res) => {
      res.resume();
      res.on('end', () => resolve(headers ? {status: res.statusCode, type: res.headers['content-type'], location: res.headers.location} : res.statusCode));
    }).on('error', reject).end();
  });
}

test('serve: pages load, escapes get 403, bad encoding gets 400', async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'tilesdeck-serve-'));
  const dist = join(base, 'dist');
  mkdirSync(dist);
  mkdirSync(join(base, 'dist-old'));
  writeFileSync(join(dist, 'index.html'), '<p>ok</p>');
  writeFileSync(join(base, 'secret.txt'), 'secret');
  writeFileSync(join(base, 'dist-old', 'secret.txt'), 'secret');

  const port = 18000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [serve, dist, String(port)], {stdio: ['ignore', 'pipe', 'inherit']});
  t.after(() => child.kill());
  await new Promise((resolve) => child.stdout.once('data', resolve));

  assert.equal(await get(port, '/'), 200);
  assert.equal(await get(port, '/..%2fsecret.txt'), 403);
  assert.equal(await get(port, '/..%2fdist-old%2fsecret.txt'), 403);
  assert.equal(await get(port, '/%'), 400);
  assert.equal(await get(port, '/'), 200);
});

test('serve: images and fonts get their own type with no charset, text keeps utf-8', async (t) => {
  const dist = mkdtempSync(join(tmpdir(), 'tilesdeck-serve-types-'));
  const files = {'a.png': 'image/png', 'a.jpg': 'image/jpeg', 'a.jpeg': 'image/jpeg', 'a.webp': 'image/webp', 'a.ico': 'image/x-icon', 'a.woff2': 'font/woff2'};
  for (const name of Object.keys(files)) writeFileSync(join(dist, name), 'x');
  writeFileSync(join(dist, 'a.html'), '<p>ok</p>');
  writeFileSync(join(dist, 'a.svg'), '<svg/>');
  writeFileSync(join(dist, 'a.bin'), 'x');

  const port = 19000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [serve, dist, String(port)], {stdio: ['ignore', 'pipe', 'inherit']});
  t.after(() => child.kill());
  await new Promise((resolve) => child.stdout.once('data', resolve));

  for (const [name, type] of Object.entries(files)) assert.equal((await get(port, `/${name}`, true)).type, type, name);
  assert.equal((await get(port, '/a.html', true)).type, 'text/html; charset=utf-8');
  assert.equal((await get(port, '/a.svg', true)).type, 'image/svg+xml; charset=utf-8');
  assert.equal((await get(port, '/a.bin', true)).type, 'application/octet-stream');
});

test('serve: /name comes from name.html; --cloudflare redirects .html to the pretty URL with 308', async (t) => {
  const dist = mkdtempSync(join(tmpdir(), 'tilesdeck-serve-pretty-'));
  writeFileSync(join(dist, 'index.html'), '<p>home</p>');
  writeFileSync(join(dist, 'page0-1.html'), '<p>one</p>');

  const start = async (extra) => {
    const port = 20000 + Math.floor(Math.random() * 1000);
    const child = spawn(process.execPath, [serve, dist, String(port), ...extra], {stdio: ['ignore', 'pipe', 'inherit']});
    t.after(() => child.kill());
    await new Promise((resolve) => child.stdout.once('data', resolve));
    return port;
  };

  const plain = await start([]);
  assert.equal((await get(plain, '/page0-1', true)).status, 200);
  assert.equal((await get(plain, '/page0-1', true)).type, 'text/html; charset=utf-8');
  assert.equal((await get(plain, '/page0-1.html', true)).status, 200);
  assert.equal(await get(plain, '/nope'), 404);

  const cf = await start(['--cloudflare']);
  assert.equal((await get(cf, '/page0-1', true)).status, 200);
  const moved = await get(cf, '/page0-1.html', true);
  assert.equal(moved.status, 308);
  assert.equal(moved.location, '/page0-1');
  assert.equal((await get(cf, '/index.html', true)).location, '/');
  assert.equal((await get(cf, '/', true)).status, 200);
});
