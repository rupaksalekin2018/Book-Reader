/**
 * LaTeX source → BookDoc for Paper Mode.
 *
 * Not a TeX engine: a pragmatic reader for typical papers (arXiv sources). It keeps equations as
 * LaTeX (rendered by KaTeX, read aloud by mathSpeech), keeps code listings verbatim, numbers
 * sections/equations/figures so \ref and \eqref resolve, and turns the rest into clean prose.
 *
 * Inline math stays inside paragraph text as `$...$`; citations become `⟦c:1,2⟧` tokens
 * (shown as [1, 2], silent when read aloud). See paper/parts.ts.
 */
import type { Block, BookDoc, Chapter, PaperMeta } from '../model/book';
import { siunitx } from './mathSpeech';

const SUPER: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const toSuper = (s: string) => [...s].map((c) => SUPER[c] ?? c).join('');
/** siunitx → readable text: 1.2e-3 → "1.2×10⁻³", m/s^2 → "m/s²". */
const siNum = (v: string) => v.trim().replace(/^([+-]?[\d.]+)[eE]([+-]?\d+)$/, (_m, a: string, e: string) => `${a}×10${toSuper(e.replace('+', ''))}`);
const siUnit = (u: string) => siunitx(u).replace(/\^\{?(-?\d+)\}?/g, (_m, e: string) => toSuper(e));

export type TexFiles = Record<string, string>;

// ---------------------------------------------------------------- brace helpers

/** Reads a {...} group starting at s[i] (skipping spaces). Returns content and index after it. */
export function readGroup(s: string, i: number): { content: string; end: number } | null {
  while (i < s.length && /\s/.test(s[i])) i++;
  if (s[i] !== '{') return null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') {
      j++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return { content: s.slice(i + 1, j), end: j + 1 };
  }
  return { content: s.slice(i + 1), end: s.length };
}

/** Reads an optional [...] argument. */
function readOptional(s: string, i: number): { content: string; end: number } | null {
  let k = i;
  while (k < s.length && s[k] === ' ') k++;
  if (s[k] !== '[') return null;
  let depth = 0;
  for (let j = k; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}') depth--;
    else if (s[j] === ']' && depth === 0) return { content: s.slice(k + 1, j), end: j + 1 };
  }
  return null;
}

/** Replace every \name{arg} (optionally \name[opt]{arg}) using fn. */
function replaceCommand(s: string, name: string, fn: (arg: string, opt?: string) => string, args = 1): string {
  const re = new RegExp(`\\\\${name}(?![a-zA-Z])\\*?`, 'g');
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let i = m.index + m[0].length;
    const opt = readOptional(s, i);
    if (opt) i = opt.end;
    const groups: string[] = [];
    for (let a = 0; a < args; a++) {
      const g = readGroup(s, i);
      if (!g) break;
      groups.push(g.content);
      i = g.end;
    }
    if (groups.length < args) continue;
    out += s.slice(last, m.index) + fn(groups.length > 1 ? groups.join('\u0001') : (groups[0] ?? ''), opt?.content);
    last = i;
    re.lastIndex = i;
  }
  return out + s.slice(last);
}

/** Replace \name[opt]{arg} for any command matching namesRe; fn also gets the text right after it. */
function replaceCmds(s: string, namesRe: string, fn: (name: string, star: string, opt: string | undefined, arg: string, after: string) => string): string {
  const re = new RegExp(`\\\\(${namesRe})(\\*?)(?![a-zA-Z])`, 'g');
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let i = m.index + m[0].length;
    const opt = readOptional(s, i);
    if (opt) i = opt.end;
    const g = readGroup(s, i);
    if (!g) continue;
    out += s.slice(last, m.index) + fn(m[1], m[2], opt?.content, g.content, s.slice(g.end, g.end + 160));
    last = g.end;
    re.lastIndex = g.end;
  }
  return out + s.slice(last);
}

export function stripComments(s: string): string {
  return s
    .split('\n')
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '\\') {
          i++;
          continue;
        }
        if (line[i] === '%') return line.slice(0, i);
      }
      return line;
    })
    .join('\n');
}

// ---------------------------------------------------------------- files, macros, metadata

/** The main .tex file of a source archive: the one with \documentclass (largest if several). */
export function findMainTex(files: TexFiles): string | null {
  const tex = Object.keys(files).filter((f) => /\.tex$/i.test(f));
  const withClass = tex.filter((f) => /\\documentclass/.test(files[f]) && /\\begin\{document\}/.test(files[f]));
  const pool = withClass.length ? withClass : tex;
  if (!pool.length) return null;
  return pool.sort((a, b) => files[b].length - files[a].length)[0];
}

function resolveInputs(src: string, files: TexFiles, dir: string, depth = 0): string {
  if (depth > 8) return src;
  return src.replace(/\\(?:input|include|subfile)\s*\{([^}]+)\}/g, (_, name: string) => {
    const n = name.trim();
    const candidates = [n, `${n}.tex`, `${dir}${n}`, `${dir}${n}.tex`];
    const key = candidates.find((c) => c in files) ?? Object.keys(files).find((f) => f.endsWith(`/${n}`) || f.endsWith(`/${n}.tex`));
    return key ? `\n${resolveInputs(stripComments(files[key]), files, dir, depth + 1)}\n` : '';
  });
}

/** \newcommand, \renewcommand, \def and \DeclareMathOperator definitions (for KaTeX and speech). */
export function collectMacros(src: string): Record<string, string> {
  const macros: Record<string, string> = {};
  const defRe = /\\(?:re)?newcommand\*?\s*(?:\{\s*(\\[a-zA-Z]+)\s*\}|(\\[a-zA-Z]+))/g;
  let m: RegExpExecArray | null;
  while ((m = defRe.exec(src))) {
    let i = m.index + m[0].length;
    const nargs = readOptional(src, i);
    if (nargs) i = nargs.end;
    const dflt = readOptional(src, i);
    if (dflt) i = dflt.end;
    const body = readGroup(src, i);
    if (body) macros[m[1] ?? m[2]] = body.content.trim();
  }
  const plainDef = /\\def\s*(\\[a-zA-Z]+)\s*\{/g;
  while ((m = plainDef.exec(src))) {
    const body = readGroup(src, m.index + m[0].length - 1);
    if (body) macros[m[1]] = body.content.trim();
  }
  const op = /\\DeclareMathOperator\*?\s*\{\s*(\\[a-zA-Z]+)\s*\}/g;
  while ((m = op.exec(src))) {
    const body = readGroup(src, m.index + m[0].length);
    if (body) macros[m[1]] = `\\operatorname{${body.content.trim()}}`;
  }
  return macros;
}

// ---------------------------------------------------------------- inline text clean-up

const ACCENTS: Record<string, Record<string, string>> = {
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', c: 'ć', n: 'ń', s: 'ś', z: 'ź' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È' },
  '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û' },
  '~': { a: 'ã', n: 'ñ', o: 'õ', N: 'Ñ' },
  c: { c: 'ç', C: 'Ç' },
  v: { c: 'č', s: 'š', z: 'ž', r: 'ř', e: 'ě', C: 'Č', S: 'Š', Z: 'Ž' },
};

interface Ctx {
  labels: Record<string, string>;
  cites: Map<string, number>;
}

/** Inline LaTeX → readable text, keeping inline math as $...$ and citations as ⟦c:n⟧. */
export function cleanInline(text: string, ctx: Ctx): string {
  let s = text.replace(/\\\$/g, '\uFF04'); // literal dollar → fullwidth (so it isn't math)
  s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => `$${m}$`);
  // Protect inline math from the text clean-up below.
  const maths: string[] = [];
  s = s.replace(/\$([^$]+)\$/g, (_, m: string) => `\u0002${maths.push(m.replace(/\\label\{[^}]*\}/g, '').trim()) - 1}\u0003`);

  s = s.replace(/\\verb(.)([\s\S]*?)\1/g, (_, __, v) => v);
  // siunitx and chemistry in running text
  s = replaceCommand(s, '(?:SI|qty)', (args) => {
    const [v, u] = args.split('\u0001');
    return `${siNum(v)} ${siUnit(u ?? '')}`;
  }, 2);
  s = replaceCommand(s, '(?:si|unit)', (u) => siUnit(u));
  s = replaceCommand(s, 'num', (v) => siNum(v));
  s = replaceCommand(s, '(?:ce|pu)', (f) => `\u0002${maths.push(`\\ce{${f}}`) - 1}\u0003`);
  s = replaceCommand(s, '(?:cite|citep|citet|citealp|citealt|citeauthor|citeyear|parencite|textcite|autocite)', (keys) => {
    const nums = keys
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .map((k) => {
        if (!ctx.cites.has(k)) ctx.cites.set(k, ctx.cites.size + 1);
        return ctx.cites.get(k)!;
      });
    return nums.length ? `⟦c:${nums.join(',')}⟧` : '';
  });
  s = replaceCommand(s, 'eqref', (k) => `(${ctx.labels[k.trim()] ?? '?'})`);
  s = replaceCommand(s, '(?:ref|autoref|cref|Cref|pageref)', (k) => ctx.labels[k.trim()] ?? '?');
  s = replaceCommand(s, 'label', () => '');
  s = replaceCommand(s, 'footnote', (t) => ` (${t})`);
  s = replaceCommand(s, 'href', (args) => args.split('\u0001')[1] ?? '', 2);
  s = replaceCommand(s, 'url', (u) => u);
  s = s.replace(/\\(['`"^~])\{?([a-zA-Z])\}?/g, (_m, a: string, ch: string) => ACCENTS[a]?.[ch] ?? ch);
  s = s.replace(/\\([cv])\{([a-zA-Z])\}/g, (_m, a: string, ch: string) => ACCENTS[a]?.[ch] ?? ch);
  s = s
    .replace(/\\(?:LaTeX)\b\{?\}?/g, 'LaTeX')
    .replace(/\\(?:TeX)\b\{?\}?/g, 'TeX')
    .replace(/\\(?:ldots|dots|textellipsis)\b\{?\}?/g, '…')
    .replace(/\\(?:etal)\b/g, 'et al.')
    .replace(/\\(?:ie)\b/g, 'i.e.')
    .replace(/\\(?:eg)\b/g, 'e.g.')
    .replace(/\\(?:textendash)\b/g, '–')
    .replace(/\\(?:textemdash)\b/g, '—')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/``/g, '“')
    .replace(/''/g, '”')
    .replace(/(^|[^\\])~/g, '$1 ')
    .replace(/\\[%&#_{}]/g, (m) => m[1])
    .replace(/\\\\(\[[^\]]*\])?/g, ' ')
    .replace(/\\(?:newline|linebreak|noindent|centering|raggedright|clearpage|newpage|medskip|smallskip|bigskip|vfill|hfill|par|indent)\b/g, ' ');
  // Formatting commands: keep their argument.
  for (let pass = 0; pass < 4; pass++) {
    s = s.replace(/\\(?:vspace|hspace|vskip|hskip)\*?\{[^}]*\}/g, ' ');
    s = replaceCommand(s, '[a-zA-Z]+', (arg) => arg);
  }
  s = s.replace(/\\[a-zA-Z]+\*?/g, '').replace(/[{}]/g, '');
  s = s.replace(/\u0002(\d+)\u0003/g, (_, i) => `$${maths[Number(i)]}$`);
  return s.replace(/\s+/g, ' ').replace(/\s+([.,;:!?)])/g, '$1').trim();
}

// ---------------------------------------------------------------- the parser

const MATH_ENVS = ['equation', 'align', 'gather', 'multline', 'eqnarray', 'flalign', 'alignat', 'displaymath', 'math'];
const CODE_ENVS = ['verbatim', 'Verbatim', 'lstlisting', 'minted', 'BVerbatim', 'spverbatim', 'codebox'];
const THEOREMS = ['theorem', 'lemma', 'proposition', 'corollary', 'definition', 'remark', 'example', 'assumption', 'conjecture', 'claim', 'observation', 'note', 'fact'];

type Pending =
  | { kind: 'heading'; level: number; title: string; numbered: boolean; label?: string }
  | { kind: 'math'; tex: string; numbered: boolean; label?: string }
  | { kind: 'code'; code: string; lang?: string }
  | { kind: 'caption'; what: 'Figure' | 'Table' | 'Algorithm'; caption: string; label?: string; rows?: string[] }
  | { kind: 'theorem'; name: string; title?: string; label?: string }
  | { kind: 'raw'; text: string; type: Block['type'] };

function mathEnvToTex(env: string, body: string): string {
  let b = body.replace(/\\label\{[^}]*\}/g, '').replace(/\\(?:nonumber|notag)\b/g, '').trim();
  const base = env.replace('*', '');
  if (base === 'eqnarray') b = b.replace(/&\s*([=<>]|\\[a-z]+)\s*&/g, '&$1 ');
  if (['align', 'eqnarray', 'flalign', 'alignat'].includes(base)) return `\\begin{aligned}${base === 'alignat' ? b.replace(/^\{\d+\}/, '') : b}\\end{aligned}`;
  if (['gather', 'multline'].includes(base) && /\\\\/.test(b)) return `\\begin{gathered}${b}\\end{gathered}`;
  return b;
}

function algorithmToCode(body: string): string {
  return body
    .replace(/\\caption\{[^}]*\}|\\label\{[^}]*\}|\\begin\{algorithmic\}(\[[^\]]*\])?|\\end\{algorithmic\}/g, '')
    .replace(/\\(?:Require|REQUIRE)\b/g, '\nInput:')
    .replace(/\\(?:Ensure|ENSURE)\b/g, '\nOutput:')
    .replace(/\\(?:State|STATE)\b/g, '\n')
    .replace(/\\(?:If|IF)\{([^}]*)\}/g, '\nif $1 then')
    .replace(/\\(?:ElsIf|ELSIF)\{([^}]*)\}/g, '\nelse if $1 then')
    .replace(/\\(?:Else|ELSE)\b/g, '\nelse')
    .replace(/\\(?:EndIf|ENDIF|EndFor|ENDFOR|EndWhile|ENDWHILE|EndFunction|EndProcedure)\b/g, '\nend')
    .replace(/\\(?:For|FOR|ForAll|FORALL)\{([^}]*)\}/g, '\nfor $1 do')
    .replace(/\\(?:While|WHILE)\{([^}]*)\}/g, '\nwhile $1 do')
    .replace(/\\(?:Repeat|REPEAT)\b/g, '\nrepeat')
    .replace(/\\(?:Until|UNTIL)\{([^}]*)\}/g, '\nuntil $1')
    .replace(/\\(?:Return|RETURN)\b/g, '\nreturn')
    .replace(/\\(?:Function|Procedure)\{([^}]*)\}\{([^}]*)\}/g, '\nfunction $1($2)')
    .replace(/\\(?:Comment|COMMENT)\{([^}]*)\}/g, '  # $1')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function tableRows(body: string): string[] {
  const tab = body.match(/\\begin\{tabular[x*]?\}(?:\{[^}]*\})+([\s\S]*?)\\end\{tabular[x*]?\}/);
  if (!tab) return [];
  return tab[1]
    .replace(/\\(?:hline|toprule|midrule|bottomrule|cline\{[^}]*\}|cmidrule(?:\([^)]*\))?\{[^}]*\})/g, '')
    .split(/\\\\/)
    .map((r) => r.split('&').map((c) => c.trim()).join(' | '))
    .filter((r) => r.replace(/[|\s]/g, ''));
}

export function parseLatex(files: TexFiles, fallbackTitle = 'Paper'): BookDoc {
  const main = findMainTex(files);
  if (!main) throw new Error('No .tex file found');
  const dir = main.includes('/') ? main.slice(0, main.lastIndexOf('/') + 1) : '';
  const src = resolveInputs(stripComments(files[main]), files, dir);
  const macros = collectMacros(src);

  const preambleEnd = src.indexOf('\\begin{document}');
  const preamble = preambleEnd >= 0 ? src.slice(0, preambleEnd) : '';
  let body = preambleEnd >= 0 ? src.slice(preambleEnd + '\\begin{document}'.length) : src;
  body = body.replace(/\\end\{document\}[\s\S]*$/, '');

  const meta: PaperMeta = { macros, source: 'latex' };
  const titleArg = (s: string, cmd: string) => {
    const i = s.search(new RegExp(`\\\\${cmd}(?![a-zA-Z])`));
    if (i < 0) return null;
    let j = i + cmd.length + 1;
    const opt = readOptional(s, j);
    if (opt) j = opt.end;
    return readGroup(s, j)?.content ?? null;
  };
  const ctx: Ctx = { labels: {}, cites: new Map() };
  const rawTitle = titleArg(preamble + body, 'title');
  const title = rawTitle ? cleanInline(rawTitle.replace(/\\thanks\{[^}]*\}/g, ''), ctx) : fallbackTitle;
  const rawAuthor = titleArg(preamble + body, 'author');
  if (rawAuthor) {
    meta.authors = rawAuthor
      .replace(/\\thanks\{[^}]*\}|\\footnote\{[^}]*\}|\\(?:inst|IEEEauthorrefmark)\{[^}]*\}|\$[^$]*\$|\\texttt\{[^}]*\}|\\href\{[^}]*\}\{[^}]*\}/g, '')
      .split(/\\and\b|\\AND\b|,|\\\\/)
      .map((a) => cleanInline(a, ctx))
      .map((a) => a.replace(/\s+\d+$/, '').trim())
      .filter((a) => a && a.length < 60 && !/@|university|institute|department|lab\b|inc\.|school|college/i.test(a))
      .slice(0, 30);
  }
  const yearMatch = (preamble + body).match(/\\date\{[^}]*?((?:19|20)\d\d)[^}]*\}/);
  if (yearMatch) meta.year = yearMatch[1];

  // Everything below swaps structures for placeholders "\u0000<n>\u0000" on their own paragraphs.
  const pending: Pending[] = [];
  const hold = (p: Pending) => `\n\n\u0000${pending.push(p) - 1}\u0000\n\n`;

  // 1. Code first: its content must stay untouched.
  for (const env of CODE_ENVS) {
    const re = new RegExp(`\\\\begin\\{${env}\\}(\\[[^\\]]*\\])?(\\{[^}]*\\})?([\\s\\S]*?)\\\\end\\{${env}\\}`, 'g');
    body = body.replace(re, (_, opt: string | undefined, arg: string | undefined, code: string) => {
      const lang = (env === 'minted' ? arg?.slice(1, -1) : opt?.match(/language\s*=\s*\{?([\w+#-]+)/i)?.[1])?.toLowerCase();
      return hold({ kind: 'code', code: code.replace(/^\n+|\s+$/g, ''), lang });
    });
  }
  body = body.replace(/\\begin\{(algorithm\*?|algorithmic)\}([\s\S]*?)\\end\{\1\}/g, (_, _env: string, inner: string) => {
    const cap = inner.match(/\\caption\{([^}]*)\}/)?.[1];
    const label = inner.match(/\\label\{([^}]*)\}/)?.[1];
    return (cap ? hold({ kind: 'caption', what: 'Algorithm', caption: cap, label }) : '') + hold({ kind: 'code', code: algorithmToCode(inner), lang: 'pseudocode' });
  });

  // 2. Display maths.
  for (const env of MATH_ENVS) {
    const re = new RegExp(`\\\\begin\\{(${env}\\*?)\\}([\\s\\S]*?)\\\\end\\{\\1\\}`, 'g');
    body = body.replace(re, (_, e: string, inner: string) => {
      const label = inner.match(/\\label\{([^}]*)\}/)?.[1];
      const numbered = !e.endsWith('*') && !['displaymath', 'math'].includes(e) && !/\\(nonumber|notag)\b/.test(inner) ? true : false;
      return hold({ kind: 'math', tex: mathEnvToTex(e, inner), numbered, label });
    });
  }
  body = body.replace(/\\\[([\s\S]*?)\\\]/g, (_, m: string) => hold({ kind: 'math', tex: m.trim(), numbered: false }));
  body = body.replace(/\$\$([\s\S]*?)\$\$/g, (_, m: string) => hold({ kind: 'math', tex: m.trim(), numbered: false }));

  // 3. Floats: keep captions (and table rows).
  body = body.replace(/\\begin\{(figure\*?|wrapfigure|table\*?|wraptable|subfigure)\}([\s\S]*?)\\end\{\1\}/g, (_, env: string, inner: string) => {
    const what = env.startsWith('table') || env === 'wraptable' ? 'Table' : 'Figure';
    const caps = [...inner.matchAll(/\\caption(?:\[[^\]]*\])?\{/g)].map((m) => readGroup(inner, m.index! + m[0].length - 1)?.content ?? '');
    const label = inner.match(/\\label\{([^}]*)\}/)?.[1];
    return hold({ kind: 'caption', what, caption: caps.join(' ') || '', label, rows: what === 'Table' ? tableRows(inner) : undefined });
  });
  body = body.replace(/\\begin\{(tikzpicture|picture|center|minipage)\}(\[[^\]]*\])?(\{[^}]*\})?/g, '\n\n').replace(/\\end\{(tikzpicture|picture|center|minipage)\}/g, '\n\n');
  body = body.replace(/\\includegraphics(\[[^\]]*\])?\{[^}]*\}/g, '');

  // 4. Abstract, theorems, proofs, lists, bibliography.
  body = body.replace(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/, (_, a: string) => {
    meta.abstract = cleanInline(a.replace(/\u0000\d+\u0000/g, ''), ctx);
    return hold({ kind: 'heading', level: 1, title: 'Abstract', numbered: false }) + a;
  });
  for (const t of THEOREMS) {
    const re = new RegExp(`\\\\begin\\{${t}\\*?\\}(\\[[^\\]]*\\])?`, 'g');
    body = body.replace(re, (m: string, opt: string | undefined, offset: number, str: string) => {
      const after = str.slice(offset + m.length, offset + m.length + 200);
      return hold({ kind: 'theorem', name: t[0].toUpperCase() + t.slice(1), title: opt?.slice(1, -1), label: after.match(/^\s*\\label\{([^}]*)\}/)?.[1] });
    });
    body = body.replace(new RegExp(`\\\\end\\{${t}\\*?\\}`, 'g'), '\n\n');
  }
  body = body.replace(/\\begin\{proof\}(\[[^\]]*\])?/g, (_, opt?: string) => hold({ kind: 'raw', type: 'heading', text: opt ? opt.slice(1, -1) : 'Proof' })).replace(/\\end\{proof\}/g, ' ∎\n\n');
  body = body.replace(/\\begin\{(?:itemize|enumerate|description|compactitem|inparaenum)\}(\[[^\]]*\])?/g, '\n\n').replace(/\\end\{(?:itemize|enumerate|description|compactitem|inparaenum)\}/g, '\n\n');
  body = body.replace(/\\item(?:\s*\[([^\]]*)\])?/g, (_, label?: string) => `\n\n\u0004${label ? `${label}: ` : ''}`);
  const bib = body.match(/\\begin\{thebibliography\}(\{[^}]*\})?([\s\S]*?)\\end\{thebibliography\}/);
  body = body.replace(/\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}/, '');
  body = body.replace(/\\(?:bibliography|bibliographystyle|printbibliography|addbibresource)\s*(\{[^}]*\})?/g, '');
  body = body.replace(/\\(?:maketitle|tableofcontents|listoffigures|listoftables)\b/g, '');
  // Front matter is in meta already: drop these commands with their arguments.
  body = replaceCmds(body, 'title|author|date|thanks|affiliation|affil|address|email|keywords|institute|icmltitle\\w*|icmlauthor\\w*|icmlaffiliation|icmlcorrespondingauthor', () => '');
  body = body.replace(/^\s*\{[^{}]*\}\s*$/gm, '');

  // 5. Sectioning.
  let appendix = false;
  body = body.replace(/\\appendix\b/g, () => {
    appendix = true;
    return '\n\n\u0000APPENDIX\u0000\n\n';
  });
  const levels: Record<string, number> = { part: 1, chapter: 1, section: 1, subsection: 2, subsubsection: 3, paragraph: 4, subparagraph: 4 };
  body = replaceCmds(body, 'part|chapter|section|subsection|subsubsection|paragraph|subparagraph', (cmd, star, _opt, title, after) =>
    hold({ kind: 'heading', level: levels[cmd], title, numbered: !star && levels[cmd] <= 3, label: after.match(/^\s*\\label\{([^}]*)\}/)?.[1] }),
  );
  body = body.replace(/\\label\{[^}]*\}/g, '');

  // 6. Number everything in document order, so \ref/\eqref resolve (including forward refs).
  const order = [...body.matchAll(/\u0000(\d+|APPENDIX)\u0000/g)].map((m) => m[1]);
  const sec = [0, 0, 0];
  let eq = 0;
  let fig = 0;
  let tab = 0;
  let alg = 0;
  let thm = 0;
  let inAppendix = false;
  const numbers = new Map<number, string>();
  for (const o of order) {
    if (o === 'APPENDIX') {
      inAppendix = true;
      sec[0] = 0;
      continue;
    }
    const p = pending[Number(o)];
    let num: string | undefined;
    if (p.kind === 'heading' && p.numbered) {
      const l = p.level - 1;
      sec[l]++;
      for (let x = l + 1; x < 3; x++) sec[x] = 0;
      const first = inAppendix ? String.fromCharCode(64 + sec[0]) : String(sec[0]);
      num = [first, ...sec.slice(1, l + 1)].join('.');
    } else if (p.kind === 'math' && p.numbered) num = String(++eq);
    else if (p.kind === 'caption') num = String(p.what === 'Table' ? ++tab : p.what === 'Algorithm' ? ++alg : ++fig);
    else if (p.kind === 'theorem') num = String(++thm);
    if (num) {
      numbers.set(Number(o), num);
      if ('label' in p && p.label) ctx.labels[p.label] = num;
    }
  }
  void appendix;

  // 7. Assemble blocks.
  const chapters: Chapter[] = [];
  let cur: Chapter = { title: '', blocks: [] };
  chapters.push(cur);
  const push = (b: Block) => cur.blocks.push(b);
  const pushParagraph = (raw: string) => {
    const isItem = raw.trimStart().startsWith('\u0004');
    const text = cleanInline(raw.replace(/\u0004/g, ''), ctx);
    if (text) push({ type: isItem ? 'list' : 'paragraph', text });
  };
  for (const chunk of body.split(/\n\s*\n/)) {
    if (!chunk.trim()) continue;
    for (const piece of chunk.split(/(\u0000(?:\d+|APPENDIX)\u0000)/)) {
      const m = piece.match(/^\u0000(\d+|APPENDIX)\u0000$/);
      if (!m) {
        if (piece.trim()) pushParagraph(piece);
        continue;
      }
      if (m[1] === 'APPENDIX') {
        cur = { title: 'Appendix', blocks: [] };
        chapters.push(cur);
        push({ type: 'heading', level: 1, text: 'Appendix' });
        continue;
      }
      const idx = Number(m[1]);
      const p = pending[idx];
      const num = numbers.get(idx);
      switch (p.kind) {
        case 'heading': {
          const text = cleanInline(p.title, ctx);
          const full = num ? `${num} ${text}` : text;
          if (p.level === 1 && (cur.blocks.some((b) => b.type !== 'heading') || cur.title)) {
            cur = { title: full, blocks: [] };
            chapters.push(cur);
          } else if (p.level === 1) cur.title = full;
          push({ type: 'heading', level: p.level, text: full, number: num });
          break;
        }
        case 'math':
          if (p.tex.trim()) push({ type: 'math', format: 'tex', text: p.tex.trim(), number: num });
          break;
        case 'code':
          if (p.code.trim()) push({ type: 'code', text: p.code, lang: p.lang });
          break;
        case 'caption': {
          const cap = cleanInline(p.caption, ctx);
          push({ type: 'quote', text: `${p.what} ${num}${cap ? `: ${cap}` : ''}`, number: num });
          if (p.rows?.length) push({ type: 'code', text: p.rows.map((r) => cleanInline(r, ctx)).join('\n'), lang: 'table' });
          break;
        }
        case 'theorem':
          push({ type: 'heading', level: 4, text: `${p.name} ${num}${p.title ? ` (${cleanInline(p.title, ctx)})` : ''}.`, number: num });
          break;
        case 'raw':
          push({ type: p.type, text: p.type === 'heading' ? `${cleanInline(p.text, ctx)}.` : cleanInline(p.text, ctx), level: 4 });
          break;
      }
    }
  }

  // References: keep the bibliography (cited order first) so exports can include it.
  if (bib) {
    const items = [...bib[2].matchAll(/\\bibitem(?:\[[^\]]*\])?\{([^}]*)\}([\s\S]*?)(?=\\bibitem|$)/g)];
    if (items.length) {
      const refs: Chapter = { title: 'References', blocks: [{ type: 'heading', level: 1, text: 'References' }] };
      for (const [, key, text] of items) {
        const n = ctx.cites.get(key.trim());
        refs.blocks.push({ type: 'list', text: `[${n ?? '–'}] ${cleanInline(text.replace(/\\newblock/g, ' '), ctx)}` });
      }
      chapters.push(refs);
    }
  }

  return { title, author: meta.authors?.join(', '), lang: 'en', chapters: chapters.filter((c) => c.blocks.length), kind: 'paper', paper: meta };
}
