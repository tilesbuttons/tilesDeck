// Child process for src/mermaid.js. Reads JSON [{id, code}] on stdin, writes JSON on stdout.
import {readFileSync} from 'node:fs';
import process from 'node:process';
import {fileURLToPath} from 'node:url';

const MERMAID_JS = fileURLToPath(import.meta.resolve('mermaid/dist/mermaid.min.js'));
const items = JSON.parse(readFileSync(0, 'utf8'));

const {chromium} = await import('playwright');
const browser = await chromium.launch({executablePath: process.env.TILESDECK_CHROMIUM || undefined});
const results = [];
try {
  const page = await browser.newPage();
  await page.setContent('<!DOCTYPE html><html><body></body></html>');
  await page.addScriptTag({path: MERMAID_JS});
  for (const {id, code} of items) {
    const out = await page.evaluate(
      async ({id, code}) => {
        const svgs = {};
        for (const [name, theme] of [['light', 'default'], ['dark', 'dark']]) {
          window.mermaid.initialize({startOnLoad: false, theme, securityLevel: 'strict'});
          try {
            svgs[name] = (await window.mermaid.render(`mmd-${id}-${name}`, code)).svg;
          } catch (error) {
            document.querySelectorAll('[id^="dmmd-"]').forEach((el) => el.remove());
            return {error: String(error?.message ?? error).split('\n')[0]};
          }
        }
        return svgs;
      },
      {id, code},
    );
    results.push(out);
  }
} finally {
  await browser.close();
}
process.stdout.write(JSON.stringify(results));
