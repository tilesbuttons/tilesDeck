import {createHighlighterCoreSync} from 'shiki/core';
import {createJavaScriptRegexEngine} from 'shiki/engine/javascript';
import css from 'shiki/langs/css.mjs';
import html from 'shiki/langs/html.mjs';
import javascript from 'shiki/langs/javascript.mjs';
import json from 'shiki/langs/json.mjs';
import shellscript from 'shiki/langs/shellscript.mjs';
import githubLight from 'shiki/themes/github-light.mjs';
import githubDark from 'shiki/themes/github-dark.mjs';

/** Fence info words that map to a bundled grammar. Anything else renders plain. */
const ALIASES = {
  css: 'css',
  html: 'html',
  js: 'javascript',
  javascript: 'javascript',
  mjs: 'javascript',
  json: 'json',
  sh: 'shellscript',
  bash: 'shellscript',
  shell: 'shellscript',
  zsh: 'shellscript',
};

// Built once, synchronously (JS regex engine, no WASM), so builds stay fast.
const highlighter = createHighlighterCoreSync({
  themes: [githubLight, githubDark],
  langs: [...css, ...html, ...javascript, ...json, ...shellscript],
  engine: createJavaScriptRegexEngine(),
});

/**
 * Highlight code at build time. Returns `<pre class="shiki">` HTML whose tokens carry
 * `--shiki-light` / `--shiki-dark` variables (no fixed colors); deck.css picks one with
 * light-dark(), so the block follows the scheme of the slide it sits in.
 * Returns null for an unknown language so the caller can render it plain.
 */
export function highlight(code, lang) {
  const id = ALIASES[String(lang ?? '').trim().toLowerCase()];
  if (!id) return null;
  return highlighter.codeToHtml(code, {
    lang: id,
    themes: {light: 'github-light', dark: 'github-dark'},
    defaultColor: false,
  });
}
