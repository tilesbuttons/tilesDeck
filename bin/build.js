#!/usr/bin/env node
// Usage: node bin/build.js [slidesDir] [outDir] [--title "Deck title"] [--theme auto|light|dark] [--links html|pretty]
import {resolve} from 'node:path';
import {build} from '../src/build.js';

const args = process.argv.slice(2);
const titleAt = args.indexOf('--title');
const title = titleAt === -1 ? undefined : args.splice(titleAt, 2)[1];
const themeAt = args.indexOf('--theme');
const theme = themeAt === -1 ? undefined : args.splice(themeAt, 2)[1];
const linksAt = args.indexOf('--links');
const links = linksAt === -1 ? undefined : args.splice(linksAt, 2)[1];
const [src = 'slides', out = 'dist'] = args;

const start = performance.now();
try {
  const sitemap = build({src: resolve(src), out: resolve(out), title, theme, links});
  const ms = (performance.now() - start).toFixed(0);
  console.log(`Built ${sitemap.tiles.length} slides → ${out}/ in ${ms} ms`);
} catch (error) {
  console.error(`Build failed: ${error.message}`);
  process.exit(1);
}
