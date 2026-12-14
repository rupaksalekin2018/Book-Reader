/**
 * Reading code aloud.
 *  natural:  "define gradient descent of X, y, learning rate equals 0.1" — names split into words,
 *            operators as words, brackets and punctuation mostly silent.
 *  verbatim: every symbol is spoken ("open paren", "colon") — for when exact syntax matters.
 */
export type CodeReading = 'natural' | 'verbatim' | 'brief' | 'skip';

const KEYWORDS: Record<string, string> = {
  def: 'define', fn: 'function', func: 'function', elif: 'else if', elsif: 'else if', const: 'constant', let: 'let', var: 'variable', impl: 'implement',
  struct: 'struct', enum: 'enum', async: 'async', await: 'await', lambda: 'lambda', pub: 'public', static: 'static', void: 'void', bool: 'boolean',
  int: 'int', str: 'string', len: 'length', np: 'numpy', pd: 'pandas', plt: 'plot', torch: 'torch', tf: 'tensorflow', args: 'args', kwargs: 'keyword args',
  self: 'self', this: 'this', ne: 'not equal', eq: 'equal', fmt: 'format', println: 'print line', printf: 'print f', cout: 'c out', std: 'standard',
  init: 'init', __init__: 'init', idx: 'index', i: 'i', j: 'j', k: 'k', x: 'x', y: 'y', z: 'z', n: 'n', lr: 'learning rate', num: 'number', grad: 'grad',
};

const NATURAL_OPS: [RegExp, string][] = [
  [/===/g, ' strictly equals '], [/!==/g, ' strictly not equals '], [/==/g, ' equals equals '], [/!=/g, ' not equals '], [/<=/g, ' less than or equal to '],
  [/>=/g, ' greater than or equal to '], [/->/g, ' returns '], [/=>/g, ' arrow '], [/\*\*/g, ' to the power '], [/\/\//g, ' floor divided by '],
  [/\+=/g, ' plus equals '], [/-=/g, ' minus equals '], [/\*=/g, ' times equals '], [/\/=/g, ' divided equals '], [/&&/g, ' and '], [/\|\|/g, ' or '],
  [/::/g, ' '], [/<</g, ' shift left '], [/>>/g, ' shift right '], [/\+\+/g, ' plus plus '], [/--/g, ' minus minus '],
  [/=/g, ' equals '], [/\+/g, ' plus '], [/(?<=\s|\w)-(?=\s|\w|\()/g, ' minus '], [/\*/g, ' times '], [/\//g, ' divided by '], [/%/g, ' mod '],
  [/</g, ' less than '], [/>/g, ' greater than '], [/@/g, ' matrix times '], [/!/g, ' not '], [/&/g, ' and '], [/\|/g, ' or '], [/\^/g, ' xor '], [/~/g, ' not '],
  [/←/g, ' gets '],
];

const VERBATIM: Record<string, string> = {
  '(': 'open paren', ')': 'close paren', '[': 'open bracket', ']': 'close bracket', '{': 'open brace', '}': 'close brace', ':': 'colon', ';': 'semicolon',
  ',': 'comma', '.': 'dot', '=': 'equals', '+': 'plus', '-': 'minus', '*': 'star', '/': 'slash', '\\': 'backslash', '%': 'percent', '<': 'less than',
  '>': 'greater than', '!': 'bang', '&': 'ampersand', '|': 'pipe', '^': 'caret', '~': 'tilde', '@': 'at', '#': 'hash', '$': 'dollar', '"': 'quote', "'": 'quote',
  '`': 'backtick', '?': 'question mark', '_': 'underscore', '←': 'gets',
};

const CONTROL = new Set(['for', 'if', 'while', 'switch', 'catch', 'return', 'elif', 'with', 'match', 'until', 'and', 'or', 'not', 'in', 'print']);

/** gradientDescent / gradient_descent / GRADIENT_DESCENT → "gradient descent". */
export function splitIdentifier(id: string): string {
  if (KEYWORDS[id] !== undefined) return KEYWORDS[id];
  return id
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .split(' ')
    .map((w) => KEYWORDS[w] ?? (w.length > 1 && w === w.toUpperCase() && !/\d/.test(w) ? w.split('').join(' ') : w.toLowerCase()))
    .join(' ');
}

function speakComment(line: string): string | null {
  const m = line.match(/^\s*(#|\/\/|--|%|;)\s?(.*)$/) ?? line.match(/^\s*\/\*+\s?(.*?)\*?\/?$/);
  return m ? `comment: ${m[m.length - 1].trim()}` : null;
}

export function codeLineToSpeech(line: string, mode: CodeReading = 'natural', lang?: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';
  if (lang === 'table') return trimmed.replace(/\s*\|\s*/g, ', ');
  if (mode === 'verbatim') {
    return trimmed
      .replace(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|\s+|./g, (tok) => {
        if (/^\s+$/.test(tok)) return ' ';
        if (/^[A-Za-z_]/.test(tok)) return ` ${splitIdentifier(tok)} `;
        if (/^\d/.test(tok)) return ` ${tok} `;
        return ` ${VERBATIM[tok] ?? tok} `;
      })
      .replace(/\s+/g, ' ')
      .trim();
  }
  const comment = speakComment(trimmed);
  if (comment) return comment;
  // Strings: read their words, say "string".
  let s = trimmed.replace(/(["'`])((?:\\.|(?!\1).)*)\1/g, (_, _q, body: string) => ` the string ${body.replace(/[^\w\s]/g, ' ')} `);
  // Trailing inline comments.
  s = s.replace(/\s(#|\/\/)\s?(.*)$/, (_, _c, c: string) => `, comment: ${c}`);
  // Calls: name( → "name of"
  s = s.replace(/([A-Za-z_][\w.]*)\s*\(\s*\)/g, (_, n: string) => ` call ${n} `);
  s = s.replace(/([A-Za-z_][\w]*)\s*\(/g, (_m, n: string) => (CONTROL.has(n) ? `${n} (` : `${n} of (`));
  s = s.replace(/\.T\b/g, ' transpose');
  // Attribute access: X.shape → "X shape"; numbers keep their dot.
  s = s.replace(/(?<=[A-Za-z_\])])\.(?=[A-Za-z_])/g, ' ');
  // Indexing x[1] → "x at 1"
  s = s.replace(/(?<=[\w)\]])\[/g, ' at [');
  for (const [re, w] of NATURAL_OPS) s = s.replace(re, w);
  s = s.replace(/\$([^$]*)\$/g, ' $1 '); // pseudocode maths: keep the content
  s = s.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (id) => ` ${splitIdentifier(id)} `);
  s = s.replace(/[()[\]{}]/g, ' ').replace(/[:;]\s*$/, '').replace(/;/g, ',').replace(/\s*,\s*/g, ', ').replace(/(,\s*)+/g, ', ').replace(/\s+/g, ' ').trim();
  return s.replace(/^,\s*/, '');
}

/** Short spoken summary used by the "brief" setting. */
export function codeBrief(code: string, lang?: string): string {
  const lines = code.split('\n').filter((l) => l.trim()).length;
  if (lang === 'table') return `A table with ${lines} rows.`;
  const name = lang && lang !== 'pseudocode' ? `${lang} code` : lang === 'pseudocode' ? 'pseudocode' : 'code';
  const defs = [...code.matchAll(/(?:def|function|fn|func|class|void|int|float|double|public\s+\w+)\s+([A-Za-z_]\w*)\s*\(/g)].map((m) => splitIdentifier(m[1]));
  return `A block of ${name}, ${lines} line${lines === 1 ? '' : 's'}${defs.length ? `, defining ${defs.slice(0, 3).join(', ')}` : ''}.`;
}
