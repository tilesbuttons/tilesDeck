import {spawnSync} from 'node:child_process';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const RENDERER = join(dirname(fileURLToPath(import.meta.url)), 'mermaid-render.mjs');

/**
 * Render diagrams to inline SVG in a headless browser, in one run.
 * `diagrams` is [{file, code}]. Returns one HTML string per diagram, with a light and a dark SVG.
 * Throws with the slide file name when a diagram is invalid.
 */
export function renderDiagrams(diagrams) {
  const input = diagrams.map(({code}, id) => ({id, code}));
  const run = spawnSync(process.execPath, [RENDERER], {input: JSON.stringify(input), encoding: 'utf8', maxBuffer: 1 << 28});
  if (run.status !== 0) {
    throw new Error(`mermaid: could not render diagrams (${(run.stderr || '').trim().split('\n')[0] || `exit ${run.status}`})`);
  }
  return JSON.parse(run.stdout).map((out, i) => {
    if (out.error) throw new Error(`${diagrams[i].file}: invalid mermaid diagram: ${out.error}`);
    return `<figure class="mermaid-diagram"><div class="mermaid-light">${out.light}</div><div class="mermaid-dark">${out.dark}</div></figure>`;
  });
}
