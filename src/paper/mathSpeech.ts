/**
 * Turns LaTeX (and Unicode math from PDFs) into natural spoken English, the way a teacher would
 * read an equation aloud: "theta sub t plus 1 equals theta sub t minus eta times the gradient of
 * L of theta sub t".
 *
 * Small recursive-descent reader over a token stream. It covers what papers use most; anything
 * unknown is read by name so nothing is silently dropped.
 */

const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(' ');
const GREEK_WORDS: Record<string, string> = {};
for (const g of GREEK) {
  GREEK_WORDS[g] = g;
  GREEK_WORDS[g[0].toUpperCase() + g.slice(1)] = `capital ${g}`;
}
Object.assign(GREEK_WORDS, { varepsilon: 'epsilon', vartheta: 'theta', varphi: 'phi', varrho: 'rho', varsigma: 'sigma', varpi: 'pi', ell: 'ell', hbar: 'h bar', imath: 'i', jmath: 'j' });

const SYMBOLS: Record<string, string> = {
  // relations
  leq: 'is less than or equal to', le: 'is less than or equal to', geq: 'is greater than or equal to', ge: 'is greater than or equal to',
  neq: 'is not equal to', ne: 'is not equal to', approx: 'is approximately', sim: 'is distributed as', simeq: 'is approximately equal to', cong: 'is congruent to',
  equiv: 'is equivalent to', propto: 'is proportional to', ll: 'is much less than', gg: 'is much greater than', coloneqq: 'is defined as', triangleq: 'is defined as', doteq: 'approaches',
  in: 'in', notin: 'not in', ni: 'contains', subset: 'is a subset of', subseteq: 'is a subset of or equal to', supset: 'is a superset of', supseteq: 'is a superset of or equal to',
  mid: 'given', parallel: 'is parallel to', perp: 'is perpendicular to', models: 'models', vdash: 'proves',
  to: 'to', rightarrow: 'to', longrightarrow: 'to', leftarrow: 'gets', gets: 'gets', Rightarrow: 'implies', implies: 'implies', Leftarrow: 'is implied by',
  iff: 'if and only if', Leftrightarrow: 'if and only if', leftrightarrow: 'corresponds to', mapsto: 'maps to', uparrow: 'up', downarrow: 'down',
  // operators
  cdot: 'times', times: 'times', div: 'divided by', pm: 'plus or minus', mp: 'minus or plus', ast: 'star', star: 'star', circ: 'composed with', bullet: 'dot',
  otimes: 'tensor', oplus: 'direct sum', odot: 'element-wise times', cup: 'union', cap: 'intersection', setminus: 'minus', wedge: 'and', land: 'and', vee: 'or', lor: 'or',
  neg: 'not', lnot: 'not', forall: 'for all', exists: 'there exists', nexists: 'there does not exist', emptyset: 'the empty set', varnothing: 'the empty set',
  infty: 'infinity', partial: 'partial', nabla: 'the gradient of', prime: 'prime', dagger: 'dagger', top: 'transpose', intercal: 'transpose', perp_: 'perp',
  ldots: 'dot dot dot', cdots: 'dot dot dot', dots: 'dot dot dot', vdots: 'dot dot dot', ddots: 'dot dot dot', therefore: 'therefore', because: 'because',
  angle: 'angle', triangle: 'triangle', degree: 'degrees', aleph: 'aleph', Re: 'the real part of', Im: 'the imaginary part of', wp: 'p',
  langle: '', rangle: '', lvert: '', rvert: '', lVert: '', rVert: '', vert: '', Vert: '', lfloor: 'the floor of', rfloor: '', lceil: 'the ceiling of', rceil: '',
};

const FUNCTIONS = 'sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln lg exp det dim ker deg gcd lcm hom arg Pr tr rank diag sgn sign softmax sigmoid relu ReLU'.split(' ');
const BIG_OPS: Record<string, string> = {
  sum: 'the sum', prod: 'the product', coprod: 'the coproduct', int: 'the integral', iint: 'the double integral', iiint: 'the triple integral', oint: 'the contour integral',
  bigcup: 'the union', bigcap: 'the intersection', bigoplus: 'the direct sum', bigotimes: 'the tensor product', bigvee: 'the join', bigwedge: 'the meet',
};
const LIMIT_OPS: Record<string, string> = { lim: 'the limit', limsup: 'the limit superior', liminf: 'the limit inferior', max: 'the max', min: 'the min', sup: 'the supremum', inf: 'the infimum', argmax: 'the arg max', argmin: 'the arg min' };
const ACCENT: Record<string, [string, 'before' | 'after']> = {
  hat: ['hat', 'after'], widehat: ['hat', 'after'], bar: ['bar', 'after'], overline: ['bar', 'after'], tilde: ['tilde', 'after'], widetilde: ['tilde', 'after'],
  vec: ['vector', 'before'], overrightarrow: ['vector', 'before'], dot: ['dot', 'after'], ddot: ['double dot', 'after'], check: ['check', 'after'], breve: ['breve', 'after'],
  underline: ['underlined', 'after'], acute: ['acute', 'after'], grave: ['grave', 'after'],
};
const FONTS: Record<string, string> = { mathbf: 'bold', boldsymbol: 'bold', bm: 'bold', mathcal: 'script', mathscr: 'script', mathfrak: 'fraktur', mathsf: '', mathit: '', mathrm: '', mathtt: '', mathnormal: '' };
const BLACKBOARD: Record<string, string> = { R: 'the real numbers', N: 'the natural numbers', Z: 'the integers', Q: 'the rational numbers', C: 'the complex numbers', E: 'the expectation', P: 'the probability', I: 'the indicator', F: 'the field F' };
const CHARS: Record<string, string> = {
  '+': 'plus', '-': 'minus', '=': 'equals', '<': 'is less than', '>': 'is greater than', '/': 'over', '!': 'factorial', ',': ',', ';': ';', ':': 'such that',
  '|': '', '*': 'star', "'": 'prime', '.': '.', '?': '?', '~': '', '[': '', ']': '', '(': '', ')': '',
};

type Tok = { t: 'cmd'; v: string } | { t: 'char'; v: string } | { t: 'open' } | { t: 'close' } | { t: 'sup' } | { t: 'sub' } | { t: 'amp' } | { t: 'nl' };

function tokenize(tex: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(tex.slice(i));
      if (!m) continue;
      i += m[0].length - 1;
      if (m[1] === '\\') out.push({ t: 'nl' });
      else if (/^[,;:! >]$/.test(m[1]) || m[1] === ' ') continue; // spacing
      else if (m[1] === '{' || m[1] === '}') out.push({ t: 'char', v: m[1] === '{' ? '(' : ')' });
      else if (m[1] === '|') out.push({ t: 'cmd', v: 'Vert' });
      else out.push({ t: 'cmd', v: m[1] });
    } else if (c === '{') out.push({ t: 'open' });
    else if (c === '}') out.push({ t: 'close' });
    else if (c === '^') out.push({ t: 'sup' });
    else if (c === '_') out.push({ t: 'sub' });
    else if (c === '&') out.push({ t: 'amp' });
    else if (/\s/.test(c)) continue;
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

class Reader {
  i = 0;
  constructor(private toks: Tok[]) {}

  peek() {
    return this.toks[this.i];
  }

  /** One argument: a {group} or a single token. */
  arg(): string[] {
    const t = this.toks[this.i];
    if (!t) return [];
    if (t.t === 'open') {
      this.i++;
      const words = this.seq(['close']);
      this.i++;
      return words;
    }
    return this.atom(true);
  }

  /** If the next {group} is only letters ("softmax"), returns it as one word. */
  wordGroup(): string | null {
    if (this.toks[this.i]?.t !== 'open') return null;
    let j = this.i + 1;
    let w = '';
    while (this.toks[j]?.t === 'char' && /[a-zA-Z]/.test((this.toks[j] as { v: string }).v)) w += (this.toks[j++] as { v: string }).v;
    if (this.toks[j]?.t !== 'close' || w.length < 2) return null;
    this.i = j + 1;
    return w;
  }

  /** "(...)" as a unit: "the quantity ..., squared" when a power follows. */
  paren(close: (t: Tok) => boolean, skipClose: number): string[] {
    const inner: string[] = [];
    while (this.i < this.toks.length && !close(this.toks[this.i])) {
      const before = this.i;
      inner.push(...this.atom());
      if (this.i === before) this.i++;
    }
    this.i += skipClose;
    const sc = this.scripts();
    if (sc.sup || sc.sub) return ['the quantity', ...inner, ',', ...this.scriptWords(sc)];
    return inner;
  }

  /** f(x), \phi(x), \mathcal{L}(\theta) → "... of ...". */
  ofIfCall(words: string[]): string[] {
    const n = this.peek();
    return n?.t === 'char' && n.v === '(' ? [...words, 'of'] : words;
  }

  /** Raw text of a {group} (for \text{...}, \operatorname{...}, environment names). */
  rawArg(): string {
    const t = this.toks[this.i];
    if (t?.t !== 'open') {
      this.i++;
      return t && 'v' in t ? t.v : '';
    }
    this.i++;
    let depth = 1;
    let s = '';
    while (this.i < this.toks.length) {
      const x = this.toks[this.i++];
      if (x.t === 'open') depth++;
      else if (x.t === 'close' && --depth === 0) break;
      else if (x.t === 'char') s += x.v;
      else if (x.t === 'cmd') s += ` ${x.v} `;
    }
    return s;
  }

  optional(): string[] | null {
    const t = this.toks[this.i];
    if (t?.t === 'char' && t.v === '[') {
      this.i++;
      const words = this.seq(['char]']);
      this.i++;
      return words;
    }
    return null;
  }

  /** Sub/superscripts after a base. */
  scripts(): { sub?: string[]; sup?: string[] } {
    const r: { sub?: string[]; sup?: string[] } = {};
    for (;;) {
      const t = this.peek();
      if (t?.t === 'sub') {
        this.i++;
        r.sub = this.arg();
      } else if (t?.t === 'sup') {
        this.i++;
        r.sup = this.arg();
      } else if (t?.t === 'char' && t.v === "'") {
        this.i++;
        r.sup = [...(r.sup ?? []), 'prime'];
      } else return r;
    }
  }

  seq(stop: string[]): string[] {
    const out: string[] = [];
    while (this.i < this.toks.length) {
      const t = this.toks[this.i];
      const key = t.t === 'char' ? `char${t.v}` : t.t === 'cmd' ? `cmd${t.v}` : t.t;
      if (stop.includes(key) || stop.includes(t.t)) break;
      const before = this.i;
      out.push(...this.atom());
      if (this.i === before) this.i++;
    }
    return out;
  }

  atom(noScripts = false): string[] {
    const t = this.toks[this.i++];
    if (!t) return [];
    let base: string[] = [];
    let isFunc = false;
    switch (t.t) {
      case 'open': {
        base = this.seq(['close']);
        this.i++;
        break;
      }
      case 'close':
      case 'amp':
        return [];
      case 'nl':
        return ['.'];
      case 'sup':
      case 'sub':
        return this.arg();
      case 'char': {
        if (/\d/.test(t.v)) {
          let num = t.v;
          while (this.peek()?.t === 'char' && /[\d.]/.test((this.peek() as { v: string }).v)) num += (this.toks[this.i++] as { v: string }).v;
          base = [num.replace(/\.$/, '')];
        } else if (/[a-zA-Z]/.test(t.v)) {
          base = [t.v];
          isFunc = true;
        } else if (t.v === '(' || t.v === '[') {
          const closer = t.v === '(' ? ')' : ']';
          return this.paren((x) => x.t === 'char' && x.v === closer, 1);
        } else base = [CHARS[t.v] ?? t.v];
        break;
      }
      case 'cmd':
        return this.command(t.v);
    }
    if (noScripts) return base;
    const sc = this.scripts();
    const words = [...base, ...this.scriptWords(sc)];
    // f(x) → "f of x"
    const next = this.peek();
    if (isFunc && next?.t === 'char' && next.v === '(' && !sc.sup) words.push('of');
    return words;
  }

  scriptWords({ sub, sup }: { sub?: string[]; sup?: string[] }): string[] {
    const out: string[] = [];
    if (sub?.length) out.push('sub', ...sub);
    if (sup?.length) {
      const s = sup.join(' ');
      if (s === '2') out.push('squared');
      else if (s === '3') out.push('cubed');
      else if (s === 'transpose' || s === 'T' || s === 'top') out.push('transpose');
      else if (s === 'minus 1') out.push('inverse');
      else if (s === 'prime' || s === 'prime prime' || s === 'star' || s === 'dagger') out.push(s);
      else if (s === 'minus transpose') out.push('inverse transpose');
      else if (sup.length === 1) out.push('to the', /^\d+$/.test(s) ? `${s}th` : s);
      else out.push('to the power', ...sup, ',');
    }
    return out;
  }

  limits(): { sub?: string[]; sup?: string[] } {
    return this.scripts();
  }

  command(name: string): string[] {
    if (name in GREEK_WORDS) return this.ofIfCall([GREEK_WORDS[name], ...this.scriptWords(this.scripts())]);
    if (name in BIG_OPS) {
      const { sub, sup } = this.limits();
      const w = [BIG_OPS[name]];
      if (sub && sup) w.push('from', ...sub, 'to', ...sup);
      else if (sub) w.push('over', ...sub);
      w.push('of');
      return w;
    }
    if (name in LIMIT_OPS || name === 'operatorname') {
      let label = LIMIT_OPS[name];
      if (name === 'operatorname') {
        const raw = this.rawArg().replace(/\s+/g, ' ').trim().replace(/\s*,\s*/g, ' ');
        const key = raw.replace(/\s+/g, '').toLowerCase();
        label = LIMIT_OPS[key] ?? raw;
        if (!(key in LIMIT_OPS)) return this.ofIfCall([label, ...this.scriptWords(this.scripts())]);
      }
      const { sub } = this.limits();
      const w = [label];
      if (sub) w.push(name === 'lim' || name === 'limsup' || name === 'liminf' ? 'as' : 'over', ...sub);
      w.push('of');
      return w;
    }
    if (FUNCTIONS.includes(name)) {
      const sc = this.scripts();
      const w = [name === 'ln' ? 'natural log' : name === 'exp' ? 'exp' : name === 'Pr' ? 'the probability' : name === 'tr' ? 'the trace' : name === 'det' ? 'the determinant' : name];
      if (sc.sub) w.push('base', ...sc.sub);
      if (sc.sup) w.push(...this.scriptWords({ sup: sc.sup }));
      w.push('of');
      return w;
    }
    if (name in SYMBOLS) {
      const w = SYMBOLS[name] ? [SYMBOLS[name]] : [];
      if (name === 'lVert' || name === 'Vert') return this.norm();
      return [...w, ...this.scriptWords(this.scripts())];
    }
    if (name in ACCENT) {
      const [word, pos] = ACCENT[name];
      const inner = this.arg();
      return [...(pos === 'before' ? [word, ...inner] : [...inner, word]), ...this.scriptWords(this.scripts())];
    }
    if (name in FONTS) {
      const style = FONTS[name];
      const word = this.wordGroup();
      const inner = word ? [word] : this.arg();
      return this.ofIfCall([...(style && !word ? [style] : []), ...inner, ...this.scriptWords(this.scripts())]);
    }
    switch (name) {
      case 'mathbb':
      case 'mathds':
      case 'bbm': {
        const letter = this.rawArg().trim();
        const sc = this.scripts();
        if (letter === 'E' || letter === 'P') {
          // 𝔼_{x~p}[f(x)] → "the expectation over x distributed as p, of f of x"
          const over = sc.sub ? ['over', ...sc.sub.map((w) => (w === 'is distributed as' ? 'distributed as' : w)), ','] : [];
          return [BLACKBOARD[letter], ...over, 'of'];
        }
        // ℝ^d reads better as "R d" than "the real numbers to the d"
        if (sc.sup && BLACKBOARD[letter]) return [letter, ...sc.sup];
        return [BLACKBOARD[letter] ?? `blackboard ${letter}`, ...this.scriptWords(sc)];
      }
      case 'frac':
      case 'dfrac':
      case 'tfrac':
      case 'cfrac': {
        const num = this.arg();
        const den = this.arg();
        const sc = this.scriptWords(this.scripts());
        if (num.join(' ') === '1' && den.length === 1 && /^\d+$/.test(den[0])) return [`one ${ORDINAL[den[0]] ?? `over ${den[0]}`}`, ...sc];
        if (num.length <= 2 && den.length <= 2) return [...num, 'over', ...den, ...sc];
        return ['the fraction', ...num, ', over', ...den, ', end fraction', ...sc];
      }
      case 'binom':
      case 'tbinom':
      case 'dbinom': {
        const n = this.arg();
        const k = this.arg();
        return [...n, 'choose', ...k];
      }
      case 'sqrt': {
        const root = this.optional();
        const inner = this.arg();
        const sc = this.scriptWords(this.scripts());
        if (root) return ['the', `${root.join(' ')}${root.join(' ') === '3' ? 'rd' : 'th'}`, 'root of', ...inner, ...(inner.length > 1 ? [','] : []), ...sc];
        return ['the square root of', ...inner, ...(inner.length > 1 ? [','] : []), ...sc];
      }
      case 'text':
      case 'textrm':
      case 'textit':
      case 'textbf':
      case 'mbox':
      case 'textnormal':
      case 'texttt':
        return [this.rawArg().replace(/\s+/g, ' ').trim(), ...this.scriptWords(this.scripts())];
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
      case 'middle': {
        // the delimiter after \left/\right
        const d = this.peek();
        if (d) this.i++;
        if (name === 'left' && d?.t === 'cmd' && (d.v === 'lVert' || d.v === 'Vert')) return this.norm('right');
        if (name === 'left' && d?.t === 'char' && d.v === '|') return ['the absolute value of'];
        if (name === 'left' && d?.t === 'char' && (d.v === '(' || d.v === '[')) return this.paren((x) => x.t === 'cmd' && x.v === 'right', 2);
        if (name === 'right') return this.scriptWords(this.scripts());
        if (name === 'middle' && d?.t === 'char' && d.v === '|') return ['given'];
        return [];
      }
      case 'begin': {
        const env = this.rawArg().trim().replace('*', '');
        return this.environment(env);
      }
      case 'end':
        this.rawArg();
        return [];
      case 'quad':
      case 'qquad':
        return [','];
      case 'label':
      case 'tag':
      case 'nonumber':
      case 'notag':
      case 'displaystyle':
      case 'textstyle':
      case 'scriptstyle':
      case 'limits':
      case 'nolimits':
      case 'mathstrut':
      case 'phantom':
      case 'hphantom':
      case 'vphantom':
        if (['label', 'tag', 'phantom', 'hphantom', 'vphantom'].includes(name)) this.rawArg();
        return [];
      case 'overbrace':
      case 'underbrace': {
        const inner = this.arg();
        const sc = this.scripts();
        return [...inner, ...(sc.sub || sc.sup ? [', which is', ...(sc.sub ?? sc.sup ?? []), ','] : [])];
      }
      case 'stackrel':
      case 'overset': {
        const over = this.arg();
        const base = this.arg();
        return [...base, ...(over.length ? ['(', ...over, ')'] : [])];
      }
      case 'not': {
        const next = this.atom();
        return ['not', ...next];
      }
      case 'pmod':
        return ['modulo', ...this.arg()];
      case 'bmod':
      case 'mod':
        return ['mod'];
      case 'dots':
      case 'cdots':
        return ['dot dot dot'];
      default:
        // Unknown command: say its name so nothing is silently lost.
        return [name.replace(/([a-z])([A-Z])/g, '$1 $2'), ...this.scriptWords(this.scripts())];
    }
  }

  norm(close: 'right' | 'plain' = 'plain'): string[] {
    const inner: string[] = [];
    while (this.i < this.toks.length) {
      const t = this.toks[this.i];
      if (t.t === 'cmd' && (t.v === 'rVert' || t.v === 'Vert')) {
        this.i++;
        break;
      }
      if (close === 'right' && t.t === 'cmd' && t.v === 'right') {
        this.i += 2;
        break;
      }
      const before = this.i;
      inner.push(...this.atom());
      if (this.i === before) this.i++;
    }
    return ['the norm of', ...inner, ',', ...this.scriptWords(this.scripts())];
  }

  environment(env: string): string[] {
    const rows: string[][] = [[]];
    let cell: string[] = [];
    const cells: string[][][] = [[]];
    while (this.i < this.toks.length) {
      const t = this.toks[this.i];
      if (t.t === 'cmd' && t.v === 'end') {
        this.i++;
        this.rawArg();
        break;
      }
      if (t.t === 'amp') {
        this.i++;
        cells[cells.length - 1].push(cell);
        cell = [];
        continue;
      }
      if (t.t === 'nl') {
        this.i++;
        cells[cells.length - 1].push(cell);
        cell = [];
        cells.push([]);
        continue;
      }
      const before = this.i;
      cell.push(...this.atom());
      if (this.i === before) this.i++;
    }
    cells[cells.length - 1].push(cell);
    void rows;
    const filled = cells.map((r) => r.filter((c) => c.length)).filter((r) => r.length);
    if (/matrix$/.test(env) || env === 'array') {
      return [`the ${filled.length} by ${Math.max(...filled.map((r) => r.length), 1)} matrix with rows:`, ...filled.flatMap((r, i) => [...r.flatMap((c, j) => [...c, j < r.length - 1 ? ',' : '']), i < filled.length - 1 ? ';' : '']), ', end matrix'];
    }
    if (env === 'cases' || env === 'dcases') {
      return ['cases:', ...filled.flatMap((r) => [...r[0], ...(r[1] ? ['if', ...r[1].filter((w) => w !== 'if')] : []), ';'])];
    }
    // aligned / gathered / split: read row by row
    return filled.flatMap((r, i) => [...r.flat(), i < filled.length - 1 ? '.' : '']);
  }
}

const ORDINAL: Record<string, string> = { '2': 'half', '3': 'third', '4': 'quarter', '5': 'fifth', '6': 'sixth', '8': 'eighth', '10': 'tenth' };

/** LaTeX → spoken English. */
export function latexToSpeech(tex: string, macros?: Record<string, string>): string {
  const toks = tokenize(expandMacros(tex, macros));
  const r = new Reader(toks);
  const words = r.seq([]);
  return tidy(words.join(' '));
}

function tidy(s: string): string {
  return s
    .replace(/\s+([,.;])/g, '$1')
    .replace(/([,.;])(?:\s*[,.;])+/g, '$1')
    .replace(/\bof(\s+of)+\b/g, 'of')
    .replace(/\bof\s*([,.;]|$)/g, '$1')
    .replace(/^[,.;\s]+|[,;\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- Unicode math (from PDFs)

const UNICODE: Record<string, string> = {
  '∑': ' the sum of ', '∏': ' the product of ', '∫': ' the integral of ', '∮': ' the contour integral of ', '√': ' the square root of ', '∂': ' partial ', '∇': ' the gradient of ',
  '∞': ' infinity ', '≤': ' is less than or equal to ', '≥': ' is greater than or equal to ', '≠': ' is not equal to ', '≈': ' is approximately ', '≡': ' is equivalent to ',
  '∝': ' is proportional to ', '∈': ' in ', '∉': ' not in ', '⊂': ' subset of ', '⊆': ' subset of or equal to ', '∪': ' union ', '∩': ' intersection ', '∀': ' for all ',
  '∃': ' there exists ', '→': ' to ', '←': ' gets ', '⇒': ' implies ', '⇔': ' if and only if ', '↦': ' maps to ', '×': ' times ', '·': ' times ', '⋅': ' times ', '÷': ' divided by ',
  '±': ' plus or minus ', '∓': ' minus or plus ', '−': ' minus ', '∼': ' is distributed as ', '⊗': ' tensor ', '⊕': ' direct sum ', '⊙': ' element-wise times ', '∘': ' composed with ',
  '‖': ' norm ', '⟨': ' ', '⟩': ' ', '…': ' dot dot dot ', '⋯': ' dot dot dot ', '∅': ' the empty set ', 'ℝ': ' the real numbers ', 'ℕ': ' the natural numbers ', 'ℤ': ' the integers ',
  'ℚ': ' the rationals ', 'ℂ': ' the complex numbers ', '𝔼': ' the expectation ', 'ℓ': ' ell ', '′': ' prime ', '″': ' double prime ', '⊤': ' transpose ', 'ᵀ': ' transpose ',
  '²': ' squared ', '³': ' cubed ', '⁻¹': ' inverse ', '=': ' equals ', '+': ' plus ', '<': ' is less than ', '>': ' is greater than ',
};
const GREEK_CHARS = 'αβγδεζηθικλμνξοπρστυφχψω';
const GREEK_UPPER = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
const SUB_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUB_LETTERS: Record<string, string> = { 'ₐ': 'a', 'ₑ': 'e', 'ₕ': 'h', 'ᵢ': 'i', 'ⱼ': 'j', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₒ': 'o', 'ₚ': 'p', 'ᵣ': 'r', 'ₛ': 's', 'ₜ': 't', 'ᵤ': 'u', 'ᵥ': 'v', 'ₓ': 'x' };
const SUP_LETTERS: Record<string, string> = { 'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ⁱ': 'i', 'ʲ': 'j', 'ᵏ': 'k', 'ᵐ': 'm', 'ⁿ': 'n', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ˣ': 'x' };

/** Characters that make a run of text "math" when they appear in normal prose. */
export const MATH_CHAR_RE = /[∑∏∫∮√∂∇∞≤≥≠≈≡∝∈∉⊂⊆∪∩∀∃→⇒⇔↦×·⋅÷±∓∼⊗⊕⊙∘‖⟨⟩ℝℕℤℚℂ𝔼ℓ′⊤ᵀ²³⁻¹₀₁₂₃₄₅₆₇₈₉αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓᵃᵇᶜᵈᵉⁱʲᵏᵐⁿᵖʳˢᵗˣ]/u;

export function unicodeMathToSpeech(text: string): string {
  let s = '';
  for (const ch of text.replace(/⁻¹/g, '⁻¹')) {
    if (ch in UNICODE) s += UNICODE[ch];
    else if (GREEK_CHARS.includes(ch)) s += ` ${GREEK[GREEK_CHARS.indexOf(ch)]} `;
    else if (GREEK_UPPER.includes(ch)) s += ` capital ${GREEK[GREEK_UPPER.indexOf(ch)]} `;
    else if (SUB_DIGITS.includes(ch)) s += ` sub ${SUB_DIGITS.indexOf(ch)} `;
    else if (SUP_DIGITS.includes(ch)) s += ` to the ${SUP_DIGITS.indexOf(ch)} `;
    else if (ch in SUB_LETTERS) s += ` sub ${SUB_LETTERS[ch]} `;
    else if (ch in SUP_LETTERS) s += ` to the ${SUP_LETTERS[ch]} `;
    else s += ch;
  }
  return s.replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
}
