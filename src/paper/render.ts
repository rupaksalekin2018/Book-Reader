import katex from 'katex';
// Chemistry: \ce{H2O}, \ce{2H2 + O2 -> 2H2O}, \pu{...}
import 'katex/contrib/mhchem';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import julia from 'highlight.js/lib/languages/julia';
import matlab from 'highlight.js/lib/languages/matlab';
import python from 'highlight.js/lib/languages/python';
import rlang from 'highlight.js/lib/languages/r';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';

const LANGS = { bash, c, cpp, go, java, javascript, json, julia, matlab, python, r: rlang, rust, sql, typescript };
for (const [name, def] of Object.entries(LANGS)) hljs.registerLanguage(name, def);
const ALIASES: Record<string, string> = { py: 'python', python3: 'python', js: 'javascript', ts: 'typescript', sh: 'bash', shell: 'bash', 'c++': 'cpp', m: 'matlab', octave: 'matlab', jl: 'julia' };

const texCache = new Map<string, string>();

/** LaTeX → HTML (KaTeX). Never throws: unknown macros are shown in red instead. */
export function renderTex(tex: string, display: boolean, macros?: Record<string, string>, output: 'htmlAndMathml' | 'mathml' = 'htmlAndMathml'): string {
  const key = `${display ? 'D' : 'I'}${output}|${tex}`;
  let html = texCache.get(key);
  if (html === undefined) {
    html = katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, macros: { ...(macros ?? {}) }, output });
    if (texCache.size > 2000) texCache.clear();
    texCache.set(key, html);
  }
  return html;
}

export function normalizeLang(lang?: string): string | undefined {
  if (!lang) return undefined;
  const l = lang.toLowerCase();
  return ALIASES[l] ?? (l in LANGS ? l : undefined);
}

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Highlight code line by line (so the current line can be marked while it's read). */
export function highlightLines(code: string, lang?: string): { html: string[]; language?: string } {
  const lines = code.split('\n');
  let language = normalizeLang(lang);
  if (!language && lang !== 'pseudocode' && lang !== 'table' && code.length > 20) {
    const auto = hljs.highlightAuto(code, Object.keys(LANGS));
    if (auto.relevance >= 5) language = auto.language;
  }
  if (!language) return { html: lines.map(escapeHtml), language: lang };
  return { html: lines.map((l) => hljs.highlight(l, { language: language!, ignoreIllegals: true }).value), language };
}
