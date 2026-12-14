/**
 * Units of measurement → spoken words: "m/s^2" → "meters per second squared",
 * "mol^{-1}" → "per mole", "kg·m²/s²" → "kilogram meters squared per second squared".
 */

/** symbol → [singular, plural]. */
const BASE: Record<string, [string, string?]> = {
  m: ['meter'], g: ['gram'], s: ['second'], A: ['ampere'], K: ['kelvin', 'kelvin'], mol: ['mole'], cd: ['candela'],
  Hz: ['hertz', 'hertz'], N: ['newton'], Pa: ['pascal'], J: ['joule'], W: ['watt'], C: ['coulomb'], V: ['volt'], F: ['farad'],
  Ω: ['ohm'], ohm: ['ohm'], S: ['siemens', 'siemens'], Wb: ['weber'], T: ['tesla'], H: ['henry', 'henries'], lm: ['lumen'], lx: ['lux', 'lux'],
  Bq: ['becquerel'], Gy: ['gray'], Sv: ['sievert'], kat: ['katal'], L: ['liter'], l: ['liter'], eV: ['electron volt'], Da: ['dalton'], u: ['atomic mass unit'],
  min: ['minute'], h: ['hour'], hr: ['hour'], d: ['day'], yr: ['year'], bar: ['bar'], atm: ['atmosphere'], cal: ['calorie'], Wh: ['watt hour'],
  B: ['byte'], bit: ['bit'], b: ['bit'], bps: ['bit per second', 'bits per second'], FLOPS: ['FLOPS', 'FLOPS'], flops: ['FLOPS', 'FLOPS'],
  rad: ['radian'], sr: ['steradian'], deg: ['degree'], '°': ['degree'], Å: ['angstrom'], dB: ['decibel'], ppm: ['part per million', 'parts per million'],
  ppb: ['part per billion', 'parts per billion'], rpm: ['revolution per minute', 'revolutions per minute'], M: ['molar', 'molar'], '%': ['percent', 'percent'],
  '°C': ['degree Celsius', 'degrees Celsius'], '°F': ['degree Fahrenheit', 'degrees Fahrenheit'], '℃': ['degree Celsius', 'degrees Celsius'], pc: ['parsec'], ly: ['light year'], au: ['astronomical unit'],
};
const PREFIX: Record<string, string> = { Y: 'yotta', Z: 'zetta', E: 'exa', P: 'peta', T: 'tera', G: 'giga', M: 'mega', k: 'kilo', h: 'hecto', da: 'deca', d: 'deci', c: 'centi', m: 'milli', μ: 'micro', µ: 'micro', u: 'micro', n: 'nano', p: 'pico', f: 'femto', a: 'atto' };
/** Prefixes allowed for each unit (avoids reading "min" as "milli-inch"). */
const PREFIXABLE = new Set(['m', 'g', 's', 'A', 'K', 'mol', 'Hz', 'N', 'Pa', 'J', 'W', 'C', 'V', 'F', 'Ω', 'S', 'T', 'H', 'L', 'l', 'eV', 'Da', 'bar', 'cal', 'Wh', 'B', 'bit', 'b', 'M', 'Gy', 'Sv', 'Bq', 'rad']);

/** One unit symbol (with optional SI prefix) → [singular, plural], or null if it isn't a unit. */
export function unitWord(sym: string): [string, string] | null {
  const plural = (w: [string, string?]): [string, string] => [w[0], w[1] ?? (/(s|x|z)$/.test(w[0]) ? w[0] : `${w[0]}s`)];
  if (BASE[sym]) return plural(BASE[sym]);
  for (const p of Object.keys(PREFIX).sort((a, b) => b.length - a.length)) {
    if (sym.startsWith(p) && sym.length > p.length) {
      const rest = sym.slice(p.length);
      if (BASE[rest] && PREFIXABLE.has(rest)) {
        const [one, many] = plural(BASE[rest]);
        return [`${PREFIX[p]}${one}`, `${PREFIX[p]}${many}`];
      }
    }
  }
  return null;
}

const SUP: Record<string, string> = { '⁻': '-', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

function power(word: string, exp: number): string {
  const e = Math.abs(exp);
  if (e === 1) return word;
  if (e === 2) return `${word} squared`;
  if (e === 3) return `${word} cubed`;
  return `${word} to the ${e}th`;
}

/**
 * Speak a unit expression such as "m/s^2", "m s^{-1}", "kg·m²/s²", "mol^-1", "°C".
 * `plural`: the number before it isn't 1 ("9.8 meters", "1 meter").
 * Returns null if the text isn't made only of units.
 */
export function speakUnits(expr: string, plural = true): string | null {
  const s = expr
    .replace(/[{}]/g, '')
    .replace(/\\,|\\;|~|\\ /g, ' ')
    .replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${[...m].map((c) => SUP[c]).join('')}`)
    .replace(/\s*\^\s*/g, '^')
    .replace(/−/g, '-')
    .trim();
  if (!s) return null;
  // tokens: unit symbols, "/" (per), and separators (space, ·, ⋅, *, .)
  const re = /(\/)|([°℃%]?[A-Za-zΩμµÅ°%℃]+)(\^(-?\d+))?|([\s·⋅*.]+)/gy;
  const num: string[] = [];
  const den: string[] = [];
  let per = false;
  let m: RegExpExecArray | null;
  let pos = 0;
  while (pos < s.length && (m = re.exec(s))) {
    pos = re.lastIndex;
    if (m[1]) {
      per = true;
      continue;
    }
    if (m[5]) continue;
    const sym = m[2];
    const w = unitWord(sym);
    if (!w) return null;
    const exp = m[4] ? Number(m[4]) : 1;
    const negative = exp < 0;
    if (per || negative) den.push(power(w[0], exp));
    else num.push(power(num.length === 0 && plural ? w[1] : w[0], exp));
  }
  if (pos < s.length || (!num.length && !den.length)) return null;
  // Only the last word of the numerator takes the plural ("kilogram meters").
  if (num.length > 1 && plural) {
    for (let i = 0; i < num.length - 1; i++) num[i] = num[i].replace(/^(\S+?)s\b/, '$1');
    const lastSym = num[num.length - 1];
    if (!/s\b/.test(lastSym.split(' ')[0])) num[num.length - 1] = lastSym.replace(/^(\S+)/, '$1s');
  }
  return [num.join(' '), den.length ? `per ${den.join(' per ')}` : ''].filter(Boolean).join(' ');
}

/** Is this word one we should treat as a unit after a number? Ambiguous one-letter units need a number before them. */
export function looksLikeUnit(expr: string): boolean {
  return speakUnits(expr) !== null;
}
