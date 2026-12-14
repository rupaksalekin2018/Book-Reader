/**
 * Turns LaTeX (and Unicode math from PDFs) into natural spoken English, the way a scientist
 * reads an equation aloud:
 *   \frac{\partial^2 u}{\partial t^2} = c^2 \nabla^2 u
 *     → "the second partial derivative of u with respect to t equals c squared times the Laplacian of u"
 *   N_A = 6.022 \times 10^{23}\,\mathrm{mol^{-1}}
 *     → "N sub A equals 6.022 times 10 to the 23rd per mole"
 *   x \sim \mathcal{N}(\mu, \sigma^2)
 *     → "x is distributed as the normal distribution with mean mu and variance sigma squared"
 *
 * A small recursive-descent reader over a token stream. It looks at structure (fractions that are
 * derivatives, |...| pairs, sets, intervals, units after numbers) rather than reading symbol by
 * symbol. Anything unknown is read by name so nothing is silently dropped.
 */
import { ordinal } from './sciText';
import { speakUnits } from './units';

const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(' ');
const GREEK_WORDS: Record<string, string> = {};
for (const g of GREEK) {
  GREEK_WORDS[g] = g;
  GREEK_WORDS[g[0].toUpperCase() + g.slice(1)] = `capital ${g}`;
}
// Δ is read "delta" (a change in something); var-forms read like the plain letter.
Object.assign(GREEK_WORDS, { Delta: 'delta', varepsilon: 'epsilon', vartheta: 'theta', varphi: 'phi', varrho: 'rho', varsigma: 'sigma', varpi: 'pi', varkappa: 'kappa', ell: 'ell', hbar: 'h bar', imath: 'i', jmath: 'j', aleph: 'aleph' });

const SYMBOLS: Record<string, string> = {
  // relations
  leq: 'is less than or equal to', le: 'is less than or equal to', leqslant: 'is less than or equal to', geq: 'is greater than or equal to', ge: 'is greater than or equal to', geqslant: 'is greater than or equal to',
  neq: 'is not equal to', ne: 'is not equal to', approx: 'is approximately', sim: 'is distributed as', simeq: 'is approximately equal to', cong: 'is congruent to', asymp: 'is asymptotic to',
  equiv: 'is equivalent to', propto: 'is proportional to', ll: 'is much less than', gg: 'is much greater than', coloneqq: 'is defined as', triangleq: 'is defined as', defeq: 'is defined as', doteq: 'approaches',
  in: 'in', notin: 'is not in', ni: 'contains', subset: 'is a subset of', subseteq: 'is a subset of', subsetneq: 'is a proper subset of', supset: 'is a superset of', supseteq: 'is a superset of',
  mid: 'given', parallel: 'is parallel to', perp: 'is perpendicular to', models: 'models', vdash: 'proves',
  to: 'goes to', rightarrow: 'goes to', longrightarrow: 'goes to', leftarrow: 'gets', gets: 'gets', Rightarrow: 'implies', implies: 'implies', Longrightarrow: 'implies', Leftarrow: 'is implied by',
  iff: 'if and only if', Leftrightarrow: 'if and only if', leftrightarrow: 'corresponds to', mapsto: 'maps to', uparrow: 'increases', downarrow: 'decreases', rightleftharpoons: 'is in equilibrium with',
  // operators
  cdot: 'times', times: 'times', div: 'divided by', pm: 'plus or minus', mp: 'minus or plus', ast: 'star', star: 'star', circ: 'composed with', bullet: 'dot',
  otimes: 'tensor', oplus: 'direct sum', odot: 'element-wise times', cup: 'union', cap: 'intersection', setminus: 'minus', wedge: 'and', land: 'and', vee: 'or', lor: 'or',
  neg: 'not', lnot: 'not', forall: 'for all', exists: 'there exists', nexists: 'there is no', emptyset: 'the empty set', varnothing: 'the empty set',
  infty: 'infinity', succ: 'succeeds', prec: 'precedes', succeq: 'is greater than or equal to, in the semidefinite order,', preceq: 'is less than or equal to, in the semidefinite order,', partial: 'partial', prime: 'prime', dagger: 'dagger', top: 'transpose', intercal: 'transpose',
  ldots: 'dot dot dot', cdots: 'dot dot dot', dots: 'dot dot dot', vdots: 'dot dot dot', ddots: 'dot dot dot', therefore: 'therefore', because: 'because',
  angle: 'the angle', triangle: 'triangle', degree: 'degrees', Re: 'the real part of', Im: 'the imaginary part of', wp: 'p', square: 'square', Box: 'the d’Alembertian of',
  rangle: '', rvert: '', rVert: '', rfloor: '', rceil: '', rbrace: '', vert: '',
};

/** Named functions: what to say, and whether "of" follows. */
const FUNCTIONS: Record<string, string> = {
  sin: 'sine', cos: 'cosine', tan: 'tangent', cot: 'cotangent', sec: 'secant', csc: 'cosecant',
  arcsin: 'arc sine', arccos: 'arc cosine', arctan: 'arc tangent', sinh: 'hyperbolic sine', cosh: 'hyperbolic cosine', tanh: 'hyperbolic tangent', coth: 'hyperbolic cotangent',
  log: 'log', lg: 'log', ln: 'the natural log', det: 'the determinant', dim: 'the dimension', ker: 'the kernel', deg: 'the degree', gcd: 'the greatest common divisor', lcm: 'the least common multiple',
  hom: 'hom', arg: 'the argument', Pr: 'the probability', tr: 'the trace', Tr: 'the trace', rank: 'the rank', diag: 'diag', sgn: 'the sign', sign: 'the sign',
  var: 'the variance', Var: 'the variance', cov: 'the covariance', Cov: 'the covariance', corr: 'the correlation', Corr: 'the correlation', std: 'the standard deviation', Std: 'the standard deviation',
  softmax: 'softmax', sigmoid: 'sigmoid', relu: 'relu', ReLU: 'relu', GELU: 'gelu', erf: 'the error function', KL: 'the K L divergence', MSE: 'the mean squared error', E: 'the expectation', P: 'the probability',
  Span: 'the span', span: 'the span', supp: 'the support', vol: 'the volume', proj: 'the projection', poly: 'poly',
};
const BIG_OPS: Record<string, string> = {
  sum: 'the sum', prod: 'the product', coprod: 'the coproduct', int: 'the integral', iint: 'the double integral', iiint: 'the triple integral', oint: 'the contour integral',
  bigcup: 'the union', bigcap: 'the intersection', bigoplus: 'the direct sum', bigotimes: 'the tensor product', bigvee: 'the join', bigwedge: 'the meet',
};
const LIMIT_OPS: Record<string, string> = { lim: 'the limit', limsup: 'the limit superior', liminf: 'the limit inferior', max: 'the maximum', min: 'the minimum', sup: 'the supremum', inf: 'the infimum', argmax: 'the arg max', argmin: 'the arg min' };
const SHORT_LIMIT_WORD: Record<string, string> = { max: 'max', min: 'min', sup: 'sup', inf: 'inf', lim: 'lim' };
const ACCENT: Record<string, [string, 'before' | 'after']> = {
  hat: ['hat', 'after'], widehat: ['hat', 'after'], bar: ['bar', 'after'], overline: ['bar', 'after'], tilde: ['tilde', 'after'], widetilde: ['tilde', 'after'],
  vec: ['vector', 'before'], overrightarrow: ['vector', 'before'], dot: ['dot', 'after'], ddot: ['double dot', 'after'], check: ['check', 'after'], breve: ['breve', 'after'],
  underline: ['', 'after'], acute: ['acute', 'after'], grave: ['grave', 'after'], mathring: ['ring', 'after'],
};
const PLAIN_FONTS = new Set(['mathsf', 'mathit', 'mathrm', 'mathtt', 'mathnormal', 'textrm', 'text', 'textit', 'textbf', 'textsf', 'texttt', 'mbox', 'textnormal', 'operatorname']);
const BLACKBOARD: Record<string, string> = { R: 'the real numbers', N: 'the natural numbers', Z: 'the integers', Q: 'the rational numbers', C: 'the complex numbers', E: 'the expectation', P: 'the probability', I: 'the indicator', '1': 'the indicator', F: 'the field F', S: 'the sphere', H: 'the quaternions' };
const ORDINAL_WORDS = ['', '', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const FRACTION_WORDS: Record<string, [string, string]> = { '2': ['half', 'halves'], '3': ['third', 'thirds'], '4': ['quarter', 'quarters'], '5': ['fifth', 'fifths'], '6': ['sixth', 'sixths'], '7': ['seventh', 'sevenths'], '8': ['eighth', 'eighths'], '9': ['ninth', 'ninths'], '10': ['tenth', 'tenths'] };
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const OPERATOR_WORDS = new Set(['plus', 'minus', 'times', 'over', 'equals', 'divided by', 'plus or minus']);

type Tok = { t: 'cmd'; v: string } | { t: 'char'; v: string } | { t: 'raw'; v: string } | { t: 'open' } | { t: 'close' } | { t: 'sup' } | { t: 'sub' } | { t: 'amp' } | { t: 'nl' };

/** Commands whose {argument} is text, units or a formula: kept verbatim (spaces matter: "m s" ≠ "ms"). */
const RAW_ARGS: Record<string, number> = { text: 1, textrm: 1, textit: 1, textbf: 1, textsf: 1, texttt: 1, mbox: 1, textnormal: 1, mathrm: 1, operatorname: 1, si: 1, unit: 1, num: 1, ce: 1, pu: 1, SI: 2, qty: 2 };

function braceEnd(s: string, open: number): number {
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    if (s[j] === '\\') {
      j++;
      continue;
    }
    if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return j;
  }
  return s.length;
}

function tokenize(tex: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(tex.slice(i));
      if (!m) continue;
      i += m[0].length - 1;
      if (RAW_ARGS[m[1]]) {
        out.push({ t: 'cmd', v: m[1] });
        let j = i + 1;
        for (let a = 0; a < RAW_ARGS[m[1]]; a++) {
          while (j < tex.length && /\s/.test(tex[j])) j++;
          if (tex[j] !== '{') break;
          const end = braceEnd(tex, j);
          out.push({ t: 'open' }, { t: 'raw', v: tex.slice(j + 1, end) }, { t: 'close' });
          j = end + 1;
        }
        i = j - 1;
        continue;
      }
      if (m[1] === '\\') out.push({ t: 'nl' });
      else if (/^[,;:! >]$/.test(m[1]) || m[1] === ' ') continue; // spacing
      else if (m[1] === '{') out.push({ t: 'cmd', v: 'lbrace' });
      else if (m[1] === '}') out.push({ t: 'cmd', v: 'rbrace' });
      else if (m[1] === '|') out.push({ t: 'cmd', v: 'Vert' });
      else if (m[1] === '%' || m[1] === '$' || m[1] === '#' || m[1] === '&' || m[1] === '_') out.push({ t: 'char', v: m[1] });
      else out.push({ t: 'cmd', v: m[1] });
    } else if (c === '{') out.push({ t: 'open' });
    else if (c === '}') out.push({ t: 'close' });
    else if (c === '^') out.push({ t: 'sup' });
    else if (c === '_') out.push({ t: 'sub' });
    else if (c === '&') out.push({ t: 'amp' });
    else if (c === '~') continue;
    else if (/\s/.test(c)) continue;
    else if (c === '−') out.push({ t: 'char', v: '-' });
    else out.push({ t: 'char', v: c });
  }
  return out;
}

/** Expand the paper's own macros (\R → \mathbb{R}, \loss → \mathcal{L}, \norm[1]{...}). */
export function expandMacros(tex: string, macros: Record<string, string> = {}): string {
  let s = tex;
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    for (const [name, def] of Object.entries(macros)) {
      const re = new RegExp(`${name.replace(/\\/g, '\\\\')}(?![a-zA-Z])`, 'g');
      if (!re.test(s)) continue;
      changed = true;
      const nargs = Math.max(0, ...[...def.matchAll(/#(\d)/g)].map((m) => Number(m[1])));
      // Wrap multi-token definitions in braces so scripts apply to the whole thing; keep single commands bare.
      const single = /^\\[a-zA-Z]+(\{[^{}]*(\{[^{}]*\}[^{}]*)*\})?$/.test(def.trim());
      if (!nargs) s = s.replace(re, () => (single || !def.includes('\\') ? def : `{${def}}`));
      else
        s = s.replace(new RegExp(`${name.replace(/\\/g, '\\\\')}(?![a-zA-Z])((?:\\s*\\{[^{}]*(?:\\{[^{}]*\\}[^{}]*)*\\})+)`, 'g'), (_m, argsStr: string) => {
          const args = [...argsStr.matchAll(/\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g)].map((a) => a[1]);
          return `{${def.replace(/#(\d)/g, (_x, n) => args[Number(n) - 1] ?? '')}}`;
        });
    }
    if (!changed) break;
  }
  return s;
}

/** Rebuild LaTeX source from tokens (used for \text, units and analysis). */
function raw(toks: Tok[]): string {
  return toks
    .map((x) => (x.t === 'char' || x.t === 'raw' ? x.v : x.t === 'cmd' ? `\\${x.v} ` : x.t === 'open' ? '{' : x.t === 'close' ? '}' : x.t === 'sup' ? '^' : x.t === 'sub' ? '_' : x.t === 'amp' ? '&' : '\\\\'))
    .join('');
}

/** Letters usually used as function names (f(x), p(x), y(t)); others before "(" multiply. */
const FUNCTION_LETTERS = /^[fghpqrsuvwxyzFGHLPQRSUVWXYZTE]$/;

/** Words after which a following "the …" phrase is a product ("2 times the sum…"). */
const VALUE_END = /(^|\s)([A-Za-z]|[0-9.]+|squared|cubed|transpose|inverse|prime|star|hat|bar|tilde|dot|alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|infinity|end matrix|[a-z]+ [A-Za-z])$/;
const CONNECTOR = /(^|\s)(of|is|equals|plus|minus|times|over|to|from|as|and|or|in|by|with|given|that|than|sub|power|the|a|an|if|for|all|such|maps|gets|implies|approaches|choose|then|where|mod|modulo|not|base|superscript)$/;

const isChar = (t: Tok | undefined, v?: string): t is { t: 'char'; v: string } => !!t && t.t === 'char' && (v === undefined || t.v === v);
const isCmd = (t: Tok | undefined, v?: string | string[]): t is { t: 'cmd'; v: string } => !!t && t.t === 'cmd' && (v === undefined || (Array.isArray(v) ? v.includes(t.v) : t.v === v));
const isInt = (s: string) => /^-?\d+$/.test(s);
const complexity = (w: string[]) => w.filter((x) => x && x !== ',').length;
const hasOperator = (w: string[]) => w.some((x) => OPERATOR_WORDS.has(x) || /^(plus|minus|times|over)\b/.test(x));

/** How a superscript is spoken after its base. */
function powerWords(sup: string[], supRaw: string, baseIsNumber: boolean): string[] {
  const r = supRaw.replace(/\s+/g, '').replace(/^\{(.*)\}$/, '$1');
  const s = sup.join(' ');
  if (r === '2') return ['squared'];
  if (r === '3') return ['cubed'];
  if (/^\\(top|intercal)$/.test(r) || r === 'T' || r === '\\mathsf{T}' || r === '\\mathrm{T}') return ['transpose'];
  if (r === '-1') return ['inverse'];
  if (r === '-T' || r === '-\\top') return ['inverse transpose'];
  if (r === '+') return ['pseudo-inverse'];
  if (/^('|\\prime)+$/.test(r) || /^prime( prime)*$/.test(s)) return [s];
  if (/^(\*|\\ast|\\star)$/.test(r)) return ['star'];
  if (r === '\\dagger' || r === 'H') return [r === 'H' ? 'Hermitian' : 'dagger'];
  if (r === '\\circ') return ['degrees'];
  if (/^\(.+\)$/.test(r)) return ['superscript', ...sup];
  if (isInt(r)) return r.startsWith('-') ? ['to the minus', r.slice(1)] : ['to the', ordinal(r)];
  if (baseIsNumber && /^-?\d+(\.\d+)?$/.test(r)) return ['to the', r.replace('-', 'minus ')];
  if (complexity(sup) === 1) return ['to the', ...sup];
  // e^{-kt} → "e to the minus k t"; e^{-x^2} → "e to the minus x squared"
  if ((sup[0] === 'minus' || sup[0] === 'negative') && !hasOperator(sup.slice(1))) return ['to the minus', ...sup.slice(1), ','];
  if (hasOperator(sup)) return ['to the power of', ...sup, ','];
  return ['to the', ...sup, ','];
}

interface Ctx {
  /** Inside {...} of a set: ":" and \mid read "such that". */
  inSet?: boolean;
  /** Inside a limit's subscript: \to reads "approaches". */
  inLimit?: boolean;
  /** Inside the brackets of a function call: ";" reads "parameterized by". */
  inArgs?: boolean;
}

class Reader {
  i = 0;
  /** Last word produced (for context: "in [0, 1]" → interval, "-5" at start → "negative"). */
  prev = '';
  integrals = 0;
  constructor(private toks: Tok[], private ctx: Ctx = {}) {}

  peek(k = 0) {
    return this.toks[this.i + k];
  }

  /** Read a slice of tokens with a fresh reader. */
  sub(toks: Tok[], ctx: Ctx = this.ctx): string[] {
    const r = new Reader(toks, ctx);
    return r.seq(() => false);
  }

  /** Tokens of the next argument: a {group} or one token. Advances past it. */
  takeArg(): Tok[] {
    const t = this.toks[this.i];
    if (!t) return [];
    if (t.t !== 'open') {
      this.i++;
      // A command keeps its own {argument} (e.g. \mathrm{x} as a subscript).
      if (t.t === 'cmd' && this.peek()?.t === 'open' && !(t.v in GREEK_WORDS) && !(t.v in SYMBOLS)) return [t, ...this.takeArg()];
      return [t];
    }
    let depth = 0;
    const start = this.i;
    for (; this.i < this.toks.length; this.i++) {
      const x = this.toks[this.i];
      if (x.t === 'open') depth++;
      else if (x.t === 'close' && --depth === 0) {
        this.i++;
        return this.toks.slice(start + 1, this.i - 1);
      }
    }
    return this.toks.slice(start + 1);
  }

  /** Tokens up to (not including) the matching closer, honouring nesting of the same pair. */
  takeUntil(isClose: (t: Tok) => boolean, isOpen?: (t: Tok) => boolean): Tok[] {
    const start = this.i;
    let depth = 0;
    let braces = 0;
    for (; this.i < this.toks.length; this.i++) {
      const x = this.toks[this.i];
      if (x.t === 'open') braces++;
      else if (x.t === 'close') braces--;
      else if (braces === 0 && isOpen?.(x) && this.i !== start) depth++;
      else if (braces === 0 && isClose(x)) {
        if (depth === 0) {
          const inner = this.toks.slice(start, this.i);
          this.i++;
          return inner;
        }
        depth--;
      }
    }
    return this.toks.slice(start);
  }

  /** Sub/superscripts after a base, as token slices. */
  scriptToks(): { sub?: Tok[]; sup?: Tok[] } {
    const r: { sub?: Tok[]; sup?: Tok[] } = {};
    for (;;) {
      const t = this.peek();
      if (t?.t === 'sub') {
        this.i++;
        r.sub = this.takeArg();
      } else if (t?.t === 'sup') {
        this.i++;
        r.sup = this.takeArg();
      } else if (isChar(t, "'")) {
        this.i++;
        r.sup = [...(r.sup ?? []), { t: 'cmd', v: 'prime' }];
      } else return r;
    }
  }

  /** Spoken scripts for an ordinary base. */
  scriptWords(sc: { sub?: Tok[]; sup?: Tok[] }, baseIsNumber = false): string[] {
    const out: string[] = [];
    if (sc.sub?.length) {
      const w = this.sub(sc.sub);
      const rawSub = raw(sc.sub);
      const isText = /\\(text|mathrm|textrm|operatorname|mathit|textsf|mathsf)/.test(rawSub);
      const r = rawSub.replace(/\\(text|mathrm|textrm|operatorname|mathit|textsf|mathsf)\s*/g, '').replace(/[{}\s]/g, '');
      // A_{:,j} → "column j of", A_{i,:} → "row i of" (the base is said after, see sliceOf)
      const col = r.match(/^:,(.+)$/);
      const row = r.match(/^(.+),:$/);
      if (col || row) {
        this.slice = col ? ['column', ...this.sub(tokenize(col[1]))] : ['row', ...this.sub(tokenize(row![1]))];
        if (sc.sup?.length) out.push(...powerWords(this.sub(sc.sup), raw(sc.sup), baseIsNumber));
        return out;
      }
      // x_{max}, x_{\text{train}}, d_{\text{in}} → "x max", "x train", "d in"; L_{CE} → "L C E"; x_i → "x sub i"
      if (/^[A-Z]{2,4}$/.test(r)) out.push(r.split('').join(' '));
      else if (/^[A-Za-z]{2,}$/.test(r) && (isText || !/^[a-z]{2}$/.test(r))) out.push(splitCamel(r));
      else if (/^\\?(max|min)$/.test(r)) out.push(r.replace('\\', ''));
      else out.push('sub', ...w);
    }
    if (sc.sup?.length) out.push(...powerWords(this.sub(sc.sup), raw(sc.sup), baseIsNumber));
    return out;
  }

  /** Set by a matrix slice subscript: "column j" → said before the base ("column j of A"). */
  slice: string[] | null = null;
  /** The words of the last atom (to spot "vector x · vector y"). */
  prevPhrase = '';

  push(out: string[], words: string[]) {
    const first = words.find((w) => w && w !== ',');
    const before = out.filter((w) => w && w !== ',').at(-1);
    if (first && before && /^(the |e to the|vector |matrix |big O)/.test(first) && out.at(-1) !== ',' && VALUE_END.test(before) && !CONNECTOR.test(before)) out.push('times');
    for (const w of words) if (w) out.push(w);
    const last = out.filter((w) => w && w !== ',').at(-1);
    if (last) this.prev = last;
    const firstNew = words.find((w) => w && w !== ',');
    if (firstNew) this.prevPhrase = words.filter((w) => w && w !== ',').join(' ');
  }

  seq(stop: (t: Tok) => boolean): string[] {
    const out: string[] = [];
    while (this.i < this.toks.length) {
      const t = this.toks[this.i];
      if (stop(t)) break;
      const before = this.i;
      this.push(out, this.atom());
      if (this.i === before) this.i++;
    }
    return out;
  }

  atom(): string[] {
    const t = this.toks[this.i++];
    if (!t) return [];
    switch (t.t) {
      case 'open': {
        this.i--;
        const inner = this.sub(this.takeArg());
        const sc = this.scriptToks();
        if (sc.sup && complexity(inner) > 1) return ['the quantity', ...inner, ',', ...this.scriptWords(sc)];
        return [...inner, ...this.scriptWords(sc)];
      }
      case 'close':
      case 'amp':
        return [];
      case 'nl':
        return ['.'];
      case 'sup':
      case 'sub':
        return this.sub(this.takeArg());
      case 'char':
        return this.char(t.v);
      case 'raw':
        return [latexToSpeech(t.v)];
      case 'cmd':
        return this.command(t.v);
    }
  }

  // ------------------------------------------------------------ characters

  char(c: string): string[] {
    if (/\d/.test(c)) return this.number(c);
    if (/[a-zA-Z]/.test(c)) {
      // integrand differential: "... d x" at the end of an integral
      const after = this.peek(1);
      if (c === 'd' && this.integrals > 0 && isChar(this.peek()) && /^[a-zA-Z]$/.test((this.peek() as { v: string }).v) && !(isChar(after) && /[a-zA-Z0-9(]/.test(after.v)) && after?.t !== 'sup' && after?.t !== 'sub') {
        const v = (this.toks[this.i++] as { v: string }).v;
        this.integrals--;
        return [',', 'd', v, ','];
      }
      // O(n²) → "big O of n squared"
      if (c === 'O' && isChar(this.peek(), '(')) return ['big O of'];
      // D_{KL}(p ‖ q) → "the K L divergence between p and q"
      if (c === 'D' && this.peek()?.t === 'sub' && /^\{?\\?(mathrm|text|operatorname)?\s*\{?KL\}?\}?$/.test(raw(this.toks.slice(this.i + 1, this.i + 1 + Math.max(1, this.groupLengthAt(this.i + 1) + 2))).replace(/\s/g, ''))) {
        this.i++;
        this.takeArg();
        if (isChar(this.peek(), '(')) return this.divergence();
        return ['the K L divergence'];
      }
      const sc = this.scriptToks();
      let words = [c, ...this.scriptWords(sc)];
      if (this.slice) {
        words = [...this.slice, 'of', c];
        this.slice = null;
      }
      // f(x), p(x), y(t) are functions; a(b+c), k(x−1), 2(…) are products.
      if (isChar(this.peek(), '(') && !FUNCTION_LETTERS.test(c) && !sc.sup && !this.parenHasComma()) return [...words, 'times'];
      return this.ofIfCall(words, sc);
    }
    switch (c) {
      case '(':
      case '[':
        return this.bracket(c);
      case '|':
        // p(x | z): a lone bar inside a function's brackets means "given"
        if (!this.hasClosingBar()) return ['given'];
        return this.delimited((x) => isChar(x, '|'), 'the absolute value of');
      case '-': {
        const unary = !this.prev || /^(equals|is|plus|minus|times|over|to|of|from|,|\(|and|than|in|as|power|the|sub)$/.test(this.prev) || this.prev.endsWith(' to') || this.prev.endsWith(' of') || this.prev.endsWith(' than');
        return [unary && isChar(this.peek()) && /\d/.test((this.peek() as { v: string }).v) ? 'negative' : 'minus'];
      }
      case '+':
        return ['plus'];
      case '=':
        return ['equals'];
      case '<':
        return [isChar(this.peek(), '=') ? (this.i++, 'is less than or equal to') : 'is less than'];
      case '>':
        return [isChar(this.peek(), '=') ? (this.i++, 'is greater than or equal to') : 'is greater than'];
      case '/':
        return ['over'];
      case '!':
        return ['factorial'];
      case ',':
        return [','];
      case ';':
        // p(y | x; θ) → "…, parameterized by theta"
        return this.ctx.inArgs ? [', parameterized by'] : [';'];
      case '.':
        return ['.'];
      case ':':
        if (this.ctx.inSet) return ['such that'];
        if (isChar(this.peek(), '=')) return (this.i++, ['is defined as']);
        // f: X → Y  → "f maps X to Y"
        if (this.toks.slice(this.i).some((x) => isCmd(x, ['to', 'rightarrow', 'longrightarrow']))) {
          this.mapsTo = true;
          return ['maps'];
        }
        return [','];
      case '*':
        return ['star'];
      case "'":
        return ['prime'];
      case '%':
        return ['percent'];
      case ')':
      case ']':
        return [];
      default:
        return [c];
    }
  }

  mapsTo = false;

  /** Does the ( … ) starting at the next token contain a top-level comma? (k(x, y) is a function.) */
  parenHasComma(): boolean {
    let depth = 0;
    for (let j = this.i; j < this.toks.length; j++) {
      const x = this.toks[j];
      if (isChar(x, '(') || x.t === 'open') depth++;
      else if (isChar(x, ')') || x.t === 'close') {
        if (--depth === 0) return false;
      } else if (depth === 1 && isChar(x, ',')) return true;
    }
    return false;
  }

  /** 6.022, 1{,}000 and what follows a number: units, "times 10 to the ...", "degrees Celsius". */
  number(first: string): string[] {
    let num = first;
    for (;;) {
      const t = this.peek();
      if (isChar(t) && /[\d.]/.test(t.v) && !(t.v === '.' && !/\d/.test((this.peek(1) as { v?: string })?.v ?? ''))) {
        num += t.v;
        this.i++;
      } else if (t?.t === 'open' && isChar(this.peek(1), ',') && this.peek(2)?.t === 'close' && /\d/.test((this.peek(3) as { v?: string })?.v ?? '')) {
        this.i += 3; // 1{,}000
      } else break;
    }
    const words: string[] = [num];
    const sc = this.scriptToks();
    // 25^\circ C, 90^\circ
    if (sc.sup && /^\\circ\s*$/.test(raw(sc.sup))) {
      const unit = this.peekUnit(true);
      if (unit && /^[CF]$/.test(unit.text)) {
        this.i = unit.end;
        return [num, unit.text === 'C' ? 'degrees Celsius' : 'degrees Fahrenheit'];
      }
      return [num, 'degrees'];
    }
    words.push(...this.scriptWords(sc, true));
    const plural = Number(num) !== 1;
    const unit = this.peekUnit(plural);
    if (unit) {
      this.i = unit.end;
      words.push(unit.spoken);
    }
    return words;
  }

  /** A unit right after a number: \mathrm{m/s^2}, \text{ m s}^{-1}, \,\mathrm{K}. */
  peekUnit(plural: boolean): { spoken: string; text: string; end: number } | null {
    const save = this.i;
    const t = this.peek();
    if (!isCmd(t, ['mathrm', 'text', 'textrm', 'mathit', 'operatorname', 'mbox', 'unit', 'si'])) return null;
    this.i++;
    const body = raw(this.takeArg()).replace(/\\,|\\;|\\ /g, ' ');
    const sc = this.scriptToks();
    const text = `${body}${sc.sup ? `^${raw(sc.sup).replace(/[{}\s]/g, '')}` : ''}`.trim();
    const end = this.i;
    this.i = save;
    const spoken = speakUnits(siunitx(text), plural);
    return spoken ? { spoken, text, end } : null;
  }

  ofIfCall(words: string[], sc?: { sub?: Tok[]; sup?: Tok[] }): string[] {
    const n = this.peek();
    const primeOnly = !sc?.sup || /^(\\prime\s*)+$/.test(raw(sc.sup).trim());
    return isChar(n, '(') && primeOnly ? [...words, 'of'] : words;
  }

  /** ( ... ) and [ ... ]: grouping, intervals, function arguments. */
  bracket(open: '(' | '['): string[] {
    const inner = this.takeUntil((x) => isChar(x, ')') || isChar(x, ']'), (x) => isChar(x, '(') || isChar(x, '['));
    const closer = this.toks[this.i - 1];
    const topCommas = splitTop(inner, (x) => isChar(x, ','));
    // "x ∈ [0, 1]" → "the interval from 0 to 1"
    if (topCommas.length === 2 && /^(in|is not in|from)$/.test(this.prev)) {
      const [a, b] = topCommas.map((p) => this.sub(p));
      const kind = open === '[' && isChar(closer, ']') ? 'the closed interval' : open === '(' && isChar(closer, ')') ? 'the open interval' : 'the interval';
      return [kind, 'from', ...a, 'to', ...b];
    }
    const isCall = this.prev === 'of' || this.prev.endsWith(' of');
    const args = topCommas.map((p) => this.sub(p, isCall ? { ...this.ctx, inArgs: true } : this.ctx));
    // f(a, b) → "f of a and b"; f(a, b, c) → "f of a, b and c"
    const words = isCall && args.length > 1 ? joinAnd(args) : args.reduce<string[]>((acc, w, k) => (k ? [...acc, ',', ...w] : w), []);
    const sc = this.scriptToks();
    if (isCall && !sc.sup && !sc.sub) return [...words, ...this.thenTimes(complexity(words) > 2)];
    // a(b + c), 2(x − 1), Xᵀ(Xθ − y): a product with a grouped sum → "times the quantity …"
    if (!sc.sup && !sc.sub && hasOperator(words) && topCommas.length === 1) {
      if (this.prev === 'times') return ['the quantity', ...words, ','];
      if (VALUE_END.test(this.prev) && !CONNECTOR.test(this.prev)) return ['times', 'the quantity', ...words, ','];
      // (a + b)(a − b), (a + b) x: the group is multiplied by what follows
      const n = this.peek();
      const nv = isChar(n) ? n.v : '';
      if (nv === '(' || /^[a-zA-Z0-9]$/.test(nv) || isCmd(n, Object.keys(GREEK_WORDS))) return ['the quantity', ...words, ',', ...(nv === '(' ? ['times'] : [])];
    }
    if ((sc.sup || sc.sub) && (complexity(words) > 1 || this.prev === 'of' || this.prev.endsWith(' of'))) return ['the quantity', ...words, ',', ...this.scriptWords(sc)];
    return [...words, ...this.scriptWords(sc)];
  }

  /** |x| and similar paired delimiters. */
  delimited(isClose: (t: Tok) => boolean, lead: string): string[] {
    const inner = this.sub(this.takeUntil(isClose));
    const sc = this.scriptToks();
    return [lead, ...inner, ',', ...this.scriptWords(sc)];
  }

  norm(isClose: (t: Tok) => boolean): string[] {
    const inner = this.sub(this.takeUntil(isClose));
    const sc = this.scriptToks();
    const pr = sc.sub ? raw(sc.sub).replace(/[{}\s]/g, '').replace(/\\(mathrm|text)/g, '') : '';
    const p = pr === 'F' ? 'Frobenius' : pr === '*' || pr === '\\ast' ? 'nuclear' : pr === 'op' ? 'operator' : sc.sub ? this.sub(sc.sub).join(' ') : '';
    const squared = sc.sup && raw(sc.sup).replace(/[{}\s]/g, '') === '2';
    const lead = `the ${squared ? 'squared ' : ''}${p ? `${p === 'infinity' ? 'infinity' : p} ` : ''}norm of`;
    const extra = sc.sup && !squared ? powerWords(this.sub(sc.sup), raw(sc.sup), false) : [];
    return [lead, ...inner, ',', ...extra];
  }

  // ------------------------------------------------------------ commands

  command(name: string): string[] {
    if (name in GREEK_WORDS) {
      const sc = this.scriptToks();
      return this.ofIfCall([GREEK_WORDS[name], ...this.scriptWords(sc)], sc);
    }
    if (name in BIG_OPS) {
      const sc = this.scriptToks();
      const w = [BIG_OPS[name]];
      const lo = sc.sub ? this.sub(sc.sub, { ...this.ctx, inLimit: true }) : [];
      const hi = sc.sup ? this.sub(sc.sup) : [];
      if (lo.length && hi.length) w.push('from', ...lo, 'to', ...hi);
      else if (lo.length) w.push('over', ...lo);
      w.push('of');
      if (name.endsWith('int')) this.integrals++;
      return w;
    }
    if (name in LIMIT_OPS) {
      // x_{\max} as a label: just "max"
      const n = this.peek();
      if (!n || n.t === 'close' || (n.t !== 'sub' && name in SHORT_LIMIT_WORD && !isChar(n, '('))) return [SHORT_LIMIT_WORD[name] ?? LIMIT_OPS[name]];
      const sc = this.scriptToks();
      const w = [LIMIT_OPS[name]];
      if (sc.sub) w.push(name.startsWith('lim') ? 'as' : 'over', ...this.sub(sc.sub, { ...this.ctx, inLimit: true }));
      w.push('of');
      return w;
    }
    if (name === 'KL' && isChar(this.peek(), '(')) return this.divergence();
    if (name in FUNCTIONS) return this.func(FUNCTIONS[name], name);
    if (name === 'exp') {
      if (isChar(this.peek(), '(')) {
        this.i++;
        const inner = this.sub(this.takeUntil((x) => isChar(x, ')'), (x) => isChar(x, '(')));
        return complexity(inner) <= 4 ? ['e to the', ...inner, ','] : ['the exponential of', ...inner, ','];
      }
      return ['the exponential of'];
    }
    if (name === 'nabla') {
      const sc = this.scriptToks();
      if (sc.sup && raw(sc.sup).replace(/[{}\s]/g, '') === '2') return ['the Laplacian of'];
      if (isCmd(this.peek(), 'cdot')) return (this.i++, ['the divergence of']);
      if (isCmd(this.peek(), 'times')) return (this.i++, ['the curl of']);
      if (sc.sub) return ['the gradient with respect to', ...this.sub(sc.sub), 'of'];
      return ['the gradient of'];
    }
    if (name === 'partial') {
      const sc = this.scriptToks();
      if (sc.sub) return ['the partial derivative with respect to', ...this.sub(sc.sub), 'of'];
      return ['partial', ...this.scriptWords(sc)];
    }
    if (name === 'to' || name === 'rightarrow' || name === 'longrightarrow') {
      if (this.mapsTo) return (this.mapsTo = false), ['to'];
      return [this.ctx.inLimit ? 'approaches' : 'goes to'];
    }
    if (name === 'mid') return [this.ctx.inSet ? 'such that' : 'given'];
    if ((name === 'cdot' || name === 'times') && /^vector /.test(this.prevPhrase) && isCmd(this.peek(), ['mathbf', 'boldsymbol', 'bm', 'vec'])) return [name === 'cdot' ? 'dot' : 'cross'];
    if ((name === 'succeq' || name === 'succ') && isChar(this.peek(), '0')) return (this.i++, [name === 'succeq' ? 'is positive semidefinite' : 'is positive definite']);
    if ((name === 'preceq' || name === 'prec') && isChar(this.peek(), '0')) return (this.i++, [name === 'preceq' ? 'is negative semidefinite' : 'is negative definite']);
    if (name in SYMBOLS) return [SYMBOLS[name], ...this.scriptWords(this.scriptToks())];
    if (name in ACCENT) {
      const [word, pos] = ACCENT[name];
      const inner = this.sub(this.takeArg());
      const sc = this.scriptToks();
      return this.ofIfCall([...(pos === 'before' ? [word, ...inner] : [...inner, word]), ...this.scriptWords(sc)], sc);
    }
    switch (name) {
      case 'mathbf':
      case 'boldsymbol':
      case 'bm':
      case 'mathbfit': {
        const r = raw(this.peek()?.t === 'open' ? this.toks.slice(this.i + 1, this.i + 1 + this.groupLength()) : [this.peek()!]).trim();
        const inner = this.sub(this.takeArg());
        const sc = this.scriptToks();
        let lead: string[];
        if (r === '0') lead = ['the zero vector'];
        else if (r === '1') lead = ['the vector of ones'];
        else if (r === 'I') lead = ['the identity matrix'];
        else if (/^[a-z]$|^\\(alpha|beta|gamma|delta|epsilon|theta|mu|nu|xi|pi|sigma|tau|phi|psi|omega|eta|lambda)\s*$/.test(r)) lead = ['vector', ...inner];
        else if (/^[A-Z]$|^\\(Sigma|Lambda|Phi|Psi|Omega|Gamma|Delta|Theta)\s*$/.test(r)) lead = ['matrix', ...inner];
        else lead = ['bold', ...inner];
        return this.ofIfCall([...lead, ...this.scriptWords(sc)], sc);
      }
      case 'mathcal':
      case 'mathscr': {
        const letter = raw(this.takeArg()).trim();
        // Common distributions and big-O
        if (letter === 'N' && isChar(this.peek(), '(')) return this.distribution('the normal distribution', ['with mean', 'and variance']);
        if (letter === 'U' && isChar(this.peek(), '(')) return this.distribution('the uniform distribution', ['from', 'to']);
        if (letter === 'O' || letter === 'o') return [letter === 'O' ? 'big O of' : 'little o of'];
        const sc = this.scriptToks();
        return this.ofIfCall([`script ${letter}`, ...this.scriptWords(sc)], sc);
      }
      case 'mathfrak': {
        const letter = raw(this.takeArg()).trim();
        return [`fraktur ${letter}`, ...this.scriptWords(this.scriptToks())];
      }
      case 'mathbb':
      case 'mathds':
      case 'bbm': {
        const letter = raw(this.takeArg()).trim();
        const sc = this.scriptToks();
        if (letter === 'E' || letter === 'P') {
          const over = sc.sub ? ['over', ...this.sub(sc.sub).map((w) => (w === 'is distributed as' ? 'distributed as' : w)), ','] : [];
          return [BLACKBOARD[letter], ...over, 'of'];
        }
        if (sc.sup && BLACKBOARD[letter]) return [letter, ...this.sub(sc.sup).map((w) => (w === 'times' ? 'by' : w))]; // ℝ^{m×n} → "R m by n"
        if ((letter === '1' || letter === 'I') && (isChar(this.peek(), '[') || isChar(this.peek(), '(') || isCmd(this.peek(), 'left'))) {
          if (isCmd(this.peek(), 'left')) this.i++;
          const open = (this.toks[this.i++] as { v: string }).v;
          const cond = this.sub(this.takeUntil((x) => isChar(x, open === '[' ? ']' : ')'), (x) => isChar(x, open)));
          return ['the indicator that', ...cond, ','];
        }
        return [BLACKBOARD[letter] ?? `blackboard ${letter}`, ...this.scriptWords(sc)];
      }
      case 'frac':
      case 'dfrac':
      case 'tfrac':
      case 'cfrac':
        return this.fraction();
      case 'binom':
      case 'tbinom':
      case 'dbinom': {
        const n = this.sub(this.takeArg());
        const k = this.sub(this.takeArg());
        return [...n, 'choose', ...k];
      }
      case 'sqrt': {
        let root: string[] | null = null;
        if (isChar(this.peek(), '[')) {
          this.i++;
          root = this.sub(this.takeUntil((x) => isChar(x, ']')));
        }
        const inner = this.sub(this.takeArg());
        const sc = this.scriptWords(this.scriptToks());
        const tail = complexity(inner) > 2 ? [','] : [];
        const r = root?.join(' ');
        if (r === '3') return ['the cube root of', ...inner, ...tail, ...sc];
        if (r) return [`the ${isInt(r) ? ordinal(r) : `${r}th`} root of`, ...inner, ...tail, ...sc];
        return ['the square root of', ...inner, ...tail, ...sc];
      }
      case 'left':
      case 'right':
      case 'big':
      case 'Big':
      case 'bigg':
      case 'Bigg':
      case 'bigl':
      case 'bigr':
      case 'Bigl':
      case 'Bigr':
      case 'biggl':
      case 'biggr':
      case 'Biggl':
      case 'Biggr':
      case 'middle': {
        const d = this.peek();
        if (!d) return [];
        if (name === 'right' || name.endsWith('r')) {
          this.i++;
          return [];
        }
        if (name === 'middle') {
          this.i++;
          return [isChar(d, '|') || isCmd(d, 'vert') ? (this.ctx.inSet ? 'such that' : 'given') : ''];
        }
        // \left( ... \right) — let the delimiter handle itself; the matching \right is skipped above.
        if (isChar(d, '.')) {
          this.i++;
          return [];
        }
        return [];
      }
      case 'lvert':
      case 'vert':
        return this.delimited((x) => isCmd(x, ['rvert', 'vert']) || isChar(x, '|'), 'the absolute value of');
      case 'lVert':
      case 'Vert':
        if (!this.hasClosingNorm()) return ['and'];
        return this.norm((x) => isCmd(x, ['rVert', 'Vert']));
      case 'langle': {
        const parts = splitTop(this.takeUntil((x) => isCmd(x, 'rangle'), (x) => isCmd(x, 'langle')), (x) => isChar(x, ',') || isChar(x, '|') || isCmd(x, 'mid'));
        const sc = this.scriptWords(this.scriptToks());
        if (parts.length === 2) return ['the inner product of', ...this.sub(parts[0]), 'and', ...this.sub(parts[1]), ',', ...sc];
        return ['the average of', ...this.sub(parts.flat()), ',', ...sc];
      }
      case 'lfloor':
        return this.delimited((x) => isCmd(x, 'rfloor'), 'the floor of');
      case 'lceil':
        return this.delimited((x) => isCmd(x, 'rceil'), 'the ceiling of');
      case 'lbrace': {
        const inner = this.takeUntil((x) => isCmd(x, 'rbrace'), (x) => isCmd(x, 'lbrace'));
        const cond = splitTop(inner, (x) => isChar(x, ':') || isCmd(x, 'mid') || isChar(x, '|'));
        const scT = this.scriptToks();
        if (scT.sub && cond.length < 2) {
          // {(x_i, y_i)}_{i=1}^N → "the set of x sub i, y sub i, for i from 1 to N"
          const lo = this.sub(scT.sub);
          const k = lo.indexOf('equals');
          const range = k > 0 ? [...lo.slice(0, k), 'from', ...lo.slice(k + 1)] : lo;
          return ['the set of', ...this.sub(inner), ', for', ...range, ...(scT.sup ? ['to', ...this.sub(scT.sup)] : []), ','];
        }
        const sc = this.scriptWords(scT);
        if (cond.length === 2) return ['the set of', ...this.sub(cond[0]), 'such that', ...this.sub(cond[1], { ...this.ctx, inSet: true }), ',', ...sc];
        return ['the set containing', ...this.sub(inner), ',', ...sc];
      }
      case 'text':
      case 'textrm':
      case 'textit':
      case 'textbf':
      case 'textsf':
      case 'texttt':
      case 'mbox':
      case 'textnormal':
      case 'mathrm':
      case 'mathit':
      case 'mathsf':
      case 'mathtt':
      case 'mathnormal':
      case 'operatorname':
      case 'operatornamewithlimits': {
        const body = raw(this.takeArg()).replace(/\\[,;: ]/g, ' ').replace(/\\([a-zA-Z]+)\s*/g, (_m, c: string) => (c in GREEK_WORDS ? ` ${GREEK_WORDS[c]} ` : ` ${c} `)).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
        const key = body.replace(/\s+/g, '');
        if (PLAIN_FONTS.has(name) && (key in LIMIT_OPS || key.toLowerCase() in LIMIT_OPS)) {
          const op = key in LIMIT_OPS ? key : key.toLowerCase();
          if (this.peek()?.t !== 'sub') return [SHORT_LIMIT_WORD[op] ?? LIMIT_OPS[op]];
          const sc = this.scriptToks();
          return [LIMIT_OPS[op], 'over', ...this.sub(sc.sub!, { ...this.ctx, inLimit: true }), 'of'];
        }
        if (key === 'KL' && isChar(this.peek(), '(')) return this.divergence();
        if (key in FUNCTIONS) return this.func(FUNCTIONS[key], key);
        const sc = this.scriptToks();
        // single letters stay letters; ALLCAPS abbreviations are spelled; words are read as words
        if (TEXT_WORDS[key]) return [TEXT_WORDS[key]];
        const said = /^[A-Z]{2,4}$/.test(key) ? key.split('').join(' ') : splitCamel(body);
        return this.ofIfCall([said, ...this.scriptWords(sc)], sc);
      }
      case 'SI':
      case 'qty':
      case 'SIrange': {
        const value = raw(this.takeArg());
        const unit = siunitx(raw(this.takeArg()));
        const n = siNumber(value);
        return [n, speakUnits(unit, Number(value) !== 1) ?? unit];
      }
      case 'si':
      case 'unit': {
        const u = siunitx(raw(this.takeArg()));
        return [speakUnits(u, true) ?? u];
      }
      case 'num':
        return [siNumber(raw(this.takeArg()))];
      case 'ce':
      case 'pu':
        return [chemistry(raw(this.takeArg()))];
      case 'begin': {
        const env = raw(this.takeArg()).trim().replace('*', '');
        if (isChar(this.peek(), '[') || this.peek()?.t === 'open') {
          // array/alignat column spec: skip
          if (env === 'array' || env === 'alignat' || env === 'aligned' || env.endsWith('matrix')) {
            if (this.peek()?.t === 'open' && (env === 'array' || env === 'alignat')) this.takeArg();
          }
        }
        return this.environment(env);
      }
      case 'end':
        this.takeArg();
        return [];
      case 'quad':
      case 'qquad':
        return [','];
      case 'label':
      case 'tag':
      case 'phantom':
      case 'hphantom':
      case 'vphantom':
        this.takeArg();
        return [];
      case 'nonumber':
      case 'notag':
      case 'displaystyle':
      case 'textstyle':
      case 'scriptstyle':
      case 'limits':
      case 'nolimits':
      case 'mathstrut':
      case 'strut':
      case 'hfill':
      case 'rangle':
      case 'rbrace':
      case 'rVert':
      case 'rvert':
      case 'rfloor':
      case 'rceil':
        return [];
      case 'overbrace':
      case 'underbrace': {
        const inner = this.sub(this.takeArg());
        const sc = this.scriptToks();
        const label = sc.sub ?? sc.sup;
        return [...inner, ...(label ? [', which is', ...this.sub(label), ','] : [])];
      }
      case 'stackrel':
      case 'overset':
      case 'underset': {
        const over = this.sub(this.takeArg());
        const base = this.sub(this.takeArg());
        const r = over.join(' ');
        if (base[0] === 'equals' && /^(def|Δ|delta|:|\.)$/.test(r)) return ['is defined as'];
        if (base[0] === 'equals' && r === '!') return ['must equal'];
        return [...base, ...(over.length ? [`(${r})`] : [])];
      }
      case 'not': {
        const next = this.atom();
        if (next[0]?.startsWith('is ')) return [`is not ${next[0].slice(3)}`, ...next.slice(1)];
        return ['not', ...next];
      }
      case 'pmod':
        return ['modulo', ...this.sub(this.takeArg())];
      case 'bmod':
      case 'mod':
        return ['mod'];
      case 'circ':
        return ['composed with'];
      case 'cdotp':
        return ['dot'];
      default:
        // Unknown command: say its name so nothing is silently lost.
        return [name.replace(/([a-z])([A-Z])/g, '$1 $2'), ...this.scriptWords(this.scriptToks())];
    }
  }

  groupLengthAt(at: number): number {
    const save = this.i;
    this.i = at;
    const n = this.groupLength();
    this.i = save;
    return n;
  }

  /** After a function's (arguments): a value right after is multiplied ("softmax(…) V" → ", times V"). */
  thenTimes(pause: boolean): string[] {
    const n = this.peek();
    // "f(x) dx" inside an integral: the differential follows, not a product
    if (this.integrals > 0 && isChar(n, 'd')) return [];
    const value = (isChar(n) && /[a-zA-Z0-9(]/.test(n.v)) || isCmd(n, [...Object.keys(GREEK_WORDS), 'mathbf', 'boldsymbol', 'mathcal', 'sqrt', 'frac', 'hat', 'bar', 'tilde']);
    const ends = !n || n.t === 'close' || n.t === 'nl' || n.t === 'amp' || (isChar(n) && /[.,;)\]]/.test(n.v));
    return value ? [',', 'times'] : pause && !ends ? [','] : [];
  }

  /** Is there a matching "|" before this bracket level closes? (otherwise "|" means "given") */
  hasClosingBar(): boolean {
    let depth = 0;
    for (let j = this.i; j < this.toks.length; j++) {
      const x = this.toks[j];
      if (isChar(x, '(') || isChar(x, '[') || x.t === 'open') depth++;
      else if (isChar(x, ')') || isChar(x, ']') || x.t === 'close') {
        if (--depth < 0) return false;
      } else if (depth === 0 && isChar(x, '|')) return true;
    }
    return this.ctx.inArgs ? false : true;
  }

  /** Same for ‖: D(p ‖ q) has a single ‖ inside the brackets. */
  hasClosingNorm(): boolean {
    let depth = 0;
    for (let j = this.i; j < this.toks.length; j++) {
      const x = this.toks[j];
      if (isChar(x, '(') || isChar(x, '[') || x.t === 'open') depth++;
      else if (isChar(x, ')') || isChar(x, ']') || x.t === 'close') {
        if (--depth < 0) return false;
      } else if (depth === 0 && isCmd(x, ['Vert', 'rVert'])) return true;
    }
    return !this.ctx.inArgs;
  }

  /** KL(p ‖ q) → "the K L divergence between p and q". */
  divergence(): string[] {
    this.i++; // (
    const inner = this.takeUntil((x) => isChar(x, ')'), (x) => isChar(x, '('));
    const parts = splitTop(inner, (x) => isCmd(x, ['Vert', 'parallel', 'mid']) || isChar(x, '|') || isChar(x, ','));
    if (parts.length === 2) return ['the K L divergence between', ...this.sub(parts[0], { ...this.ctx, inArgs: true }), 'and', ...this.sub(parts[1], { ...this.ctx, inArgs: true }), ','];
    return ['the K L divergence of', ...this.sub(inner), ','];
  }

  groupLength(): number {
    let depth = 0;
    for (let j = this.i; j < this.toks.length; j++) {
      const x = this.toks[j];
      if (x.t === 'open') depth++;
      else if (x.t === 'close' && --depth === 0) return j - this.i - 1;
    }
    return 0;
  }

  /** sin, log_2, sin^2, \det ... followed by "of". */
  func(word: string, name: string): string[] {
    // \arg\max_θ, \arg\min_θ → "the arg max over theta of"
    if (name === 'arg' && isCmd(this.peek(), ['max', 'min'])) {
      const op = (this.toks[this.i++] as { v: string }).v;
      const sc0 = this.scriptToks();
      return [`the arg ${op}`, ...(sc0.sub ? ['over', ...this.sub(sc0.sub)] : []), 'of'];
    }
    const sc = this.scriptToks();
    const w = [word];
    if (sc.sub) {
      if (name === 'log' || name === 'lg') w.push('base', ...this.sub(sc.sub));
      else w.push('sub', ...this.sub(sc.sub));
    }
    if (sc.sup) {
      const r = raw(sc.sup).replace(/[{}\s]/g, '');
      w.push(...(r === '-1' && /^(sine|cosine|tangent)$/.test(word) ? ['inverse'] : powerWords(this.sub(sc.sup), raw(sc.sup), false).filter((x) => x !== ',')));
    }
    // "the variance of X", "sine of theta"
    w.push('of');
    if (isChar(this.peek(), '(') || isChar(this.peek(), '[')) {
      const open = (this.toks[this.i++] as { v: string }).v;
      const inner = this.takeUntil((x) => isChar(x, open === '(' ? ')' : ']'), (x) => isChar(x, open));
      const parts = splitTop(inner, (x) => isChar(x, ','));
      const words = joinAnd(parts.map((p) => this.sub(p, { ...this.ctx, inArgs: true })));
      const after = this.scriptToks();
      if (after.sup) return ['the quantity', ...w, ...words, ',', ...this.scriptWords(after)];
      if (after.sub) return [...w, ...words, ',', ...this.scriptWords(after)];
      return [...w, ...words, ...this.thenTimes(complexity(words) > 2)];
    }
    return w;
  }

  /** \mathcal{N}(a, b) → "the normal distribution with mean a and variance b". */
  distribution(name: string, labels: [string, string]): string[] {
    this.i++; // (
    const parts = splitTop(this.takeUntil((x) => isChar(x, ')'), (x) => isChar(x, '(')), (x) => isChar(x, ',') || isChar(x, ';'));
    if (parts.length === 2) {
      const second = this.sub(parts[1]);
      // 𝒩(0, I), 𝒩(μ, Σ): a matrix second argument is a covariance
      const matrix = /^(matrix |the identity|capital sigma|[A-Z]$)/.test(second.join(' ')) || /^(I|\\Sigma|\\mathbf\{?I|\\boldsymbol\{?\\Sigma)/.test(raw(parts[1]).trim());
      return [name, labels[0], ...this.sub(parts[0]), matrix && labels[1] === 'and variance' ? 'and covariance' : labels[1], ...second, ','];
    }
    return [name, 'with', ...this.sub(parts.flat()), ','];
  }

  /** Fractions: derivatives, simple numbers, and "a over b" phrased by complexity. */
  fraction(): string[] {
    const numT = this.takeArg();
    const denT = this.takeArg();
    const deriv = derivative(numT, denT);
    if (deriv) {
      const sc = this.scriptWords(this.scriptToks());
      const kind = `${deriv.order > 1 ? `${ORDINAL_WORDS[deriv.order] ?? `${ordinal(String(deriv.order))}`} ` : ''}${deriv.partial ? 'partial ' : ''}derivative`;
      if (!deriv.of.length) return [`the ${kind} with respect to`, ...this.sub(deriv.wrt), 'of', ...sc];
      return [`the ${kind} of`, ...this.sub(deriv.of), 'with respect to', ...this.sub(deriv.wrt), ...(sc.length ? [',', ...sc] : [])];
    }
    const num = this.sub(numT);
    const den = this.sub(denT);
    const sc = this.scriptWords(this.scriptToks());
    const n = num.join(' ');
    const d = den.join(' ');
    if (isInt(n) && isInt(d) && Number(n) >= 1 && Number(n) <= 10 && FRACTION_WORDS[d]) {
      const word = FRACTION_WORDS[d][Number(n) === 1 ? 0 : 1];
      return [`${NUMBER_WORDS[Number(n)]} ${word}`, ...sc];
    }
    // Products like "2 sigma squared" read fine without grouping; sums and differences need it.
    const cn = hasOperator(num) || complexity(num) > 4;
    const cd = hasOperator(den) || complexity(den) > 4;
    const denPhrase = /^(the |e to the)/.test(den[0] ?? ''); // "over the square root of …"
    const numPhrase = /^the /.test(num[0] ?? '');
    if (sc.length) return ['the fraction', ...num, ', over', ...den, ',', ...sc];
    if (!cn && (!cd || denPhrase)) return [...num, 'over', ...den, ...(denPhrase && complexity(den) > 3 ? [','] : [])];
    if (cn && (!cd || denPhrase)) return [...num, ', all over', ...den, ','];
    if (!cn && cd) return [...num, 'over the quantity', ...den, ','];
    if (numPhrase) return [...num, ', all over the quantity', ...den, ','];
    return ['the fraction', ...num, ', over', ...den, ','];
  }

  environment(env: string): string[] {
    const cells: string[][][] = [[]];
    let cell: Tok[] = [];
    const flush = () => {
      cells[cells.length - 1].push(this.sub(cell));
      cell = [];
    };
    let depth = 0;
    while (this.i < this.toks.length) {
      const t = this.toks[this.i];
      if (isCmd(t, 'begin')) depth++;
      if (isCmd(t, 'end')) {
        if (depth === 0) {
          this.i++;
          this.takeArg();
          break;
        }
        depth--;
      }
      this.i++;
      if (depth === 0 && t.t === 'amp') flush();
      else if (depth === 0 && t.t === 'nl') {
        flush();
        cells.push([]);
      } else cell.push(t);
    }
    flush();
    const filled = cells.map((r) => r.filter((c) => c.length)).filter((r) => r.length);
    if (/matrix$/.test(env) || env === 'array') {
      const rows = filled.length;
      const cols = Math.max(...filled.map((r) => r.length), 1);
      const det = env === 'vmatrix' ? 'the determinant of ' : '';
      return [`${det}the ${rows} by ${cols} matrix with rows:`, ...filled.flatMap((r, i) => [...r.flatMap((c, j) => [...c, j < r.length - 1 ? ',' : '']), i < filled.length - 1 ? ';' : '']), ', end matrix'];
    }
    if (env === 'cases' || env === 'dcases') {
      return ['the cases:', ...filled.flatMap((r, i) => [...r[0], ...(r[1] ? (r[1][0] === 'otherwise' || r[1][0] === 'else' ? [r[1][0]] : ['if', ...r[1].filter((w) => w !== 'if')]) : []), i < filled.length - 1 ? ';' : ''])];
    }
    // aligned / gathered / split: read row by row; continuation rows start with "equals …"
    return filled.flatMap((r, i) => [...r.flat(), i < filled.length - 1 ? (r.flat()[0] === 'equals' || filled[i + 1]?.flat()[0] === 'equals' ? ',' : '.') : '']);
  }
}

/** "LayerNorm" → "layer norm", "MultiHead" → "multi head"; keeps short ALLCAPS as letters. */
function splitCamel(w: string): string {
  if (/^[A-Z]{2,4}$/.test(w)) return w.split('').join(' ');
  return w
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(' ')
    .map((x) => (/^[A-Z]{2,4}$/.test(x) ? x.split('').join(' ') : x.toLowerCase()))
    .join(' ');
}

/** [a], [a, b], [a, b, c] → "a", "a and b", "a, b and c". */
function joinAnd(items: string[][]): string[] {
  if (items.length <= 1) return items[0] ?? [];
  return items.flatMap((w, k) => (k === 0 ? w : k === items.length - 1 ? ['and', ...w] : [',', ...w]));
}

/** Words inside \text{} that have a standard spoken form. */
const TEXT_WORDS: Record<string, string> = { 's.t.': 'subject to', 'st': 'subject to', 'subjectto': 'subject to', 'i.e.': 'that is', 'e.g.': 'for example', 'w.r.t.': 'with respect to', 'iff': 'if and only if', 'otherwise': 'otherwise', 'and': 'and', 'for': 'for', 'if': 'if', 'where': 'where' };

/** Split tokens at top-level separators (outside braces/brackets). */
function splitTop(toks: Tok[], isSep: (t: Tok) => boolean): Tok[][] {
  const parts: Tok[][] = [[]];
  let depth = 0;
  for (const t of toks) {
    if (t.t === 'open' || isChar(t, '(') || isChar(t, '[') || isCmd(t, ['langle', 'lbrace', 'left'])) depth++;
    else if (t.t === 'close' || isChar(t, ')') || isChar(t, ']') || isCmd(t, ['rangle', 'rbrace', 'right'])) depth--;
    if (depth === 0 && isSep(t)) parts.push([]);
    else parts[parts.length - 1].push(t);
  }
  return parts.filter((p) => p.length);
}

/** \frac{d^2 y}{dx^2}, \frac{\partial f}{\partial x}, \frac{d}{dt} — or null. */
function derivative(num: Tok[], den: Tok[]): { order: number; partial: boolean; of: Tok[]; wrt: Tok[] } | null {
  const lead = (toks: Tok[]) => {
    const t = toks[0];
    if (isChar(t, 'd') || isCmd(t, 'mathrm') || isCmd(t, 'partial') || isCmd(t, 'text')) {
      let k = 1;
      const partial = isCmd(t, 'partial');
      if (isCmd(t, 'mathrm') || isCmd(t, 'text')) {
        // \mathrm{d}
        const d = toks[2];
        if (toks[1]?.t !== 'open' || !(isChar(d, 'd') || (d?.t === 'raw' && d.v.trim() === 'd')) || toks[3]?.t !== 'close') return null;
        k = 4;
      }
      let order = 1;
      if (toks[k]?.t === 'sup') {
        const o = toks[k + 1];
        if (isChar(o) && /\d/.test(o.v)) order = Number(o.v);
        else if (o?.t === 'open' && isChar(toks[k + 2]) && /\d/.test((toks[k + 2] as { v: string }).v)) {
          order = Number((toks[k + 2] as { v: string }).v);
          k += 2;
        }
        k += 2;
      }
      return { partial, order, rest: toks.slice(k) };
    }
    return null;
  };
  const a = lead(num);
  const b = lead(den);
  if (!a || !b || a.partial !== b.partial) return null;
  // denominator: d x^2 → variable x (drop the power)
  let wrt = b.rest;
  const supAt = wrt.findIndex((t) => t.t === 'sup');
  if (supAt > 0) wrt = wrt.slice(0, supAt);
  if (!wrt.length) return null;
  return { order: a.order, partial: a.partial, of: a.rest, wrt };
}

/** siunitx unit macros → plain unit text: \meter\per\second\squared → "m/s^2". */
export function siunitx(u: string): string {
  const MAP: Record<string, string> = {
    meter: 'm', metre: 'm', gram: 'g', second: 's', ampere: 'A', kelvin: 'K', mole: 'mol', candela: 'cd', hertz: 'Hz', newton: 'N', pascal: 'Pa', joule: 'J', watt: 'W',
    coulomb: 'C', volt: 'V', farad: 'F', ohm: 'Ω', siemens: 'S', weber: 'Wb', tesla: 'T', henry: 'H', litre: 'L', liter: 'L', electronvolt: 'eV', dalton: 'Da', minute: 'min',
    hour: 'h', day: 'd', degreeCelsius: '°C', celsius: '°C', percent: '%', radian: 'rad', degree: '°', bar: 'bar', angstrom: 'Å', decibel: 'dB', byte: 'B', bit: 'bit', molar: 'M',
  };
  const PRE: Record<string, string> = { kilo: 'k', mega: 'M', giga: 'G', tera: 'T', milli: 'm', micro: 'µ', nano: 'n', pico: 'p', femto: 'f', centi: 'c', deci: 'd' };
  if (!/\\[a-zA-Z]/.test(u)) return u.replace(/\\,|~/g, ' ').replace(/[{}]/g, '').replace(/\.\s*/g, ' ').trim();
  const parts: string[] = [];
  let per = false;
  let prefix = '';
  for (const m of u.matchAll(/\\([a-zA-Z]+)|\^\{?(-?\d+)\}?/g)) {
    const [, cmd, pow] = m;
    if (pow) {
      parts[parts.length - 1] += `^${pow}`;
      continue;
    }
    if (cmd === 'per') per = true;
    else if (cmd === 'squared') parts[parts.length - 1] += '^2';
    else if (cmd === 'cubed') parts[parts.length - 1] += '^3';
    else if (cmd === 'square') prefix = prefix + '';
    else if (PRE[cmd]) prefix = PRE[cmd];
    else if (MAP[cmd]) {
      parts.push(`${per ? '/' : ''}${prefix}${MAP[cmd]}`);
      prefix = '';
      per = false;
    }
  }
  return parts.join(' ').replace(/ \//g, '/');
}

/** \num{1.2e-3} → "1.2 times 10 to the minus 3". */
function siNumber(v: string): string {
  const m = v.replace(/[{}\s]/g, '').match(/^([+-]?[\d.]+)(?:[eE]([+-]?\d+))?$/);
  if (!m) return v;
  if (!m[2]) return m[1];
  const e = m[2].replace('+', '');
  return `${m[1]} times 10 to the ${e.startsWith('-') ? `minus ${e.slice(1)}` : ordinal(e)}`;
}

/** \ce{H2O} → "H 2 O"; \ce{2H2 + O2 -> 2H2O} → "2 H 2 plus O 2 yields 2 H 2 O". */
function chemistry(f: string): string {
  return f
    .replace(/<=>|<->/g, ' is in equilibrium with ')
    .replace(/->|→/g, ' yields ')
    .replace(/\^\{?(\d*)([+-])\}?/g, (_m, n: string, s: string) => ` ${n} ${s === '+' ? 'plus' : 'minus'} `)
    .replace(/\s\+\s/g, ' plus ')
    .replace(/([A-Z][a-z]?)(\d+)/g, '$1 $2 ')
    .replace(/(\d)([A-Z])/g, '$1 $2')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z])/g, '$1 $2')
    .replace(/[{}()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** LaTeX → spoken English. */
export function latexToSpeech(tex: string, macros?: Record<string, string>): string {
  const r = new Reader(tokenize(expandMacros(tex, macros)));
  return tidy(r.seq(() => false).join(' '));
}

function tidy(s: string): string {
  return s
    .replace(/\s+([,.;])/g, '$1')
    // ", ." → "." (keep the strongest stop)
    .replace(/[,.;](?:\s*[,.;])+/g, (m) => (m.includes('.') ? '.' : m.includes(';') ? ';' : ','))
    .replace(/\bof(\s+of)+\b/g, 'of')
    .replace(/\bof\s*([,.;]|$)/g, '$1')
    .replace(/\bthe the\b/g, 'the')
    .replace(/(\w) (\1) (?=times)/g, '$1 $2 ')
    .replace(/^[,.;\s]+|[,;\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- Unicode math (from PDFs)

const UNICODE: Record<string, string> = {
  '∑': ' the sum of ', '∏': ' the product of ', '∫': ' the integral of ', '∮': ' the contour integral of ', '√': ' the square root of ', '∂': ' partial ', '∇': ' the gradient of ',
  '∞': ' infinity ', '≤': ' is less than or equal to ', '≥': ' is greater than or equal to ', '≠': ' is not equal to ', '≈': ' is approximately ', '≡': ' is equivalent to ',
  '∝': ' is proportional to ', '∈': ' in ', '∉': ' is not in ', '⊂': ' is a subset of ', '⊆': ' is a subset of ', '∪': ' union ', '∩': ' intersection ', '∀': ' for all ',
  '∃': ' there exists ', '→': ' goes to ', '←': ' gets ', '⇒': ' implies ', '⇔': ' if and only if ', '↦': ' maps to ', '×': ' times ', '·': ' times ', '⋅': ' times ', '÷': ' divided by ',
  '±': ' plus or minus ', '∓': ' minus or plus ', '−': ' minus ', '∼': ' is distributed as ', '⊗': ' tensor ', '⊕': ' direct sum ', '⊙': ' times, element-wise, ', '∘': ' composed with ',
  '‖': ' norm ', '⟨': ' ', '⟩': ' ', '…': ' dot dot dot ', '⋯': ' dot dot dot ', '∅': ' the empty set ', 'ℝ': ' the real numbers ', 'ℕ': ' the natural numbers ', 'ℤ': ' the integers ',
  'ℚ': ' the rationals ', 'ℂ': ' the complex numbers ', '𝔼': ' the expectation ', 'ℓ': ' ell ', '′': ' prime ', '″': ' double prime ', '⊤': ' transpose ', 'ᵀ': ' transpose ', '°': ' degrees ',
  '²': ' squared ', '³': ' cubed ', '=': ' equals ', '+': ' plus ', '<': ' is less than ', '>': ' is greater than ', 'ħ': ' h bar ', 'Å': ' angstroms ',
};
const GREEK_CHARS = 'αβγδεζηθικλμνξοπρστυφχψω';
const GREEK_UPPER = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
const SUB_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUB_LETTERS: Record<string, string> = { 'ₐ': 'a', 'ₑ': 'e', 'ₕ': 'h', 'ᵢ': 'i', 'ⱼ': 'j', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₒ': 'o', 'ₚ': 'p', 'ᵣ': 'r', 'ₛ': 's', 'ₜ': 't', 'ᵤ': 'u', 'ᵥ': 'v', 'ₓ': 'x' };
const SUP_LETTERS: Record<string, string> = { 'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ⁱ': 'i', 'ʲ': 'j', 'ᵏ': 'k', 'ᵐ': 'm', 'ⁿ': 'n', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ˣ': 'x' };

/** Characters that make a run of text "math" when they appear in normal prose. */
export const MATH_CHAR_RE = /[∑∏∫∮√∂∇∞≤≥≠≈≡∝∈∉⊂⊆∪∩∀∃→⇒⇔↦×·⋅÷±∓∼⊗⊕⊙∘‖⟨⟩ℝℕℤℚℂ𝔼ℓ′⊤ᵀ²³⁻¹₀₁₂₃₄₅₆₇₈₉αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓᵃᵇᶜᵈᵉⁱʲᵏᵐⁿᵖʳˢᵗˣħ]/u;

export function unicodeMathToSpeech(text: string): string {
  let s = '';
  // Superscript runs: x⁻¹ → inverse, 10⁻³ → "to the minus 3", x¹⁰ → "to the 10th"
  const t = text.replace(/⁻¹(?![⁰¹²³⁴⁵⁶⁷⁸⁹])/g, ' inverse ').replace(/([⁻]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]{2,}|[⁴⁵⁶⁷⁸⁹⁰¹]|⁻[²³])/g, (_m, neg: string, digits: string) => {
    const n = [...digits].map((c) => SUP_DIGITS.indexOf(c)).join('');
    return neg ? ` to the minus ${n} ` : ` to the ${ordinal(n)} `;
  });
  for (const ch of t) {
    if (ch in UNICODE) s += UNICODE[ch];
    else if (GREEK_CHARS.includes(ch)) s += ` ${GREEK[GREEK_CHARS.indexOf(ch)]} `;
    else if (GREEK_UPPER.includes(ch)) s += ch === 'Δ' ? ' delta ' : ` capital ${GREEK[GREEK_UPPER.indexOf(ch)]} `;
    else if (SUB_DIGITS.includes(ch)) s += ` sub ${SUB_DIGITS.indexOf(ch)} `;
    else if (ch in SUB_LETTERS) s += ` sub ${SUB_LETTERS[ch]} `;
    else if (ch in SUP_LETTERS) s += ` to the ${SUP_LETTERS[ch]} `;
    else s += ch;
  }
  return s
    .replace(/(\w)\(/g, '$1 of (')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;])/g, '$1')
    .trim();
}
