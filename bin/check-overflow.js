#!/usr/bin/env node
// Lists built slides taller than a 1280×720 view. Warns only; --strict exits 1 when any overflow.
// Usage: node bin/check-overflow.js [builtDeckDir] [--strict]
import {resolve} from 'node:path';
import {findOverflow, formatOverflow} from '../src/overflow.js';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const [dir = 'dist'] = args.filter((a) => a !== '--strict');

try {
  const found = await findOverflow(resolve(dir));
  console.log(formatOverflow(found));
  if (strict && found.length) process.exit(1);
} catch (error) {
  console.error(`Overflow check failed: ${error.message.split('\n')[0]}`);
  process.exit(2);
}
