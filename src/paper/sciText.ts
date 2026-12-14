/**
 * Science-aware reading of ordinary prose: finds the bits a text-to-speech voice would read
 * badly and says how to read them, e.g.
 *   "6.02e23"        → "6.02 times 10 to the 23rd"
 *   "1.6×10⁻¹⁹ C"    → "1.6 times 10 to the minus 19 coulombs"
 *   "9.8 m/s²"       → "9.8 meters per second squared"
 *   "37 °C"          → "37 degrees Celsius"
 *   "10–20 nm"       → "10 to 20 nanometers"
 *   "±5 %"           → "plus or minus 5 percent"
 *   "Fig. 3, Eq. (2)" → "Figure 3, Equation 2";  "i.e." → "that is";  "p < 0.05" → "p less than 0.05"
 * Each match is replaced as a whole on screen-highlight terms (see parts.ts).
 */
import { speakUnits } from './units';

export interface Sub {
  start: number;
  end: number;
  spoken: string;
}

const SUPERS: Record<string, string> = { '⁻': '-', '⁺': '+', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const fromSup = (s: string) => [...s].map((c) => SUPERS[c] ?? c).join('');

export function ordinal(n: string): string {
  const v = Math.abs(Number(n));
  const suffix = v % 100 >= 11 && v % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[v % 10] ?? 'th';
  return `${n.replace('-', '')}${suffix}`;
}

/** "10 to the 23rd", "10 to the minus 19", "10 squared". */
export function tenToThe(exp: string): string {
  const e = exp.replace(/^\+/, '').replace(/−/g, '-');
  if (e.startsWith('-')) return `10 to the minus ${e.slice(1)}`;
  if (e === '2') return '10 squared';
  if (e === '3') return '10 cubed';
  return `10 to the ${ordinal(e)}`;
}

const NUM = String.raw`[−-]?\d+(?:[.,]\d+)?`;
const EXP = String.raw`[−+-]?\d+`;
const SUPEXP = '[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+';
const UNIT_CHARS = String.raw`[A-Za-zΩμµÅ°℃%][A-Za-zΩμµÅ°℃%0-9⁻⁰¹²³⁴⁵⁶⁷⁸⁹^·⋅/\-−{}]*`;

const ABBREVIATIONS: [RegExp, string | ((m: RegExpExecArray) => string)][] = [
  [/\b(Figs?)\.\s?(?=\(?\d)/g, (m) => (m[1] === 'Figs' ? 'Figures ' : 'Figure ')],
  [/\b(Eqs?)\.\s?(?=\(?\d)/g, (m) => (m[1] === 'Eqs' ? 'Equations ' : 'Equation ')],
  [/\b(Tabs?)\.\s?(?=\(?\d)/g, (m) => (m[1] === 'Tabs' ? 'Tables ' : 'Table ')],
  [/\b(Secs?)\.\s?(?=\(?\d)/g, (m) => (m[1] === 'Secs' ? 'Sections ' : 'Section ')],
  [/\b(Refs?)\.\s?(?=\[?\d)/g, (m) => (m[1] === 'Refs' ? 'References ' : 'Reference ')],
  [/\b(Thm|Prop|Lem|Def|Alg|App|Ch)\.\s?(?=\d)/g, (m) => ({ Thm: 'Theorem ', Prop: 'Proposition ', Lem: 'Lemma ', Def: 'Definition ', Alg: 'Algorithm ', App: 'Appendix ', Ch: 'Chapter ' })[m[1]]!],
  [/\bNo\.\s?(?=\d)/g, 'number '],
  [/\bi\.\s?e\.,?/g, 'that is,'],
  [/\be\.\s?g\.,?/g, 'for example,'],
  [/\bet al\./g, 'et al'],
  [/\bcf\./g, 'compare'],
  [/\bvs?\./g, 'versus'],
  [/\bw\.r\.t\./g, 'with respect to'],
  [/\bi\.i\.d\./g, 'i i d'],
  [/\bresp\./g, 'respectively'],
  [/\bapprox\./g, 'approximately'],
  [/\betc\./g, 'etcetera'],
  [/\ba\.k\.a\./g, 'also known as'],
  [/\bs\.t\./g, 'such that'],
];

/** Words that can follow a measurement without making it an adjective ("5 mg of", "10 nm in"). */
const NOT_NOUNS = new Set('of in at for and or per to with from on by is are was were be been being than as after before during each into over under while when which that this the a an we it its or nor but so if then also only respectively total'.split(' '));

/** A unit at the very start of `text` (e.g. after inline maths "$3 \times 10^8$ m/s"). */
export function leadingUnit(text: string, plural = true): { len: number; spoken: string } | null {
  const m = new RegExp(`^(\\s?)(${UNIT_CHARS}(?:\\s${UNIT_CHARS})*)`).exec(text);
  if (!m) return null;
  const words = m[2].split(/\s/);
  for (let n = words.length; n > 0; n--) {
    const cand = words.slice(0, n).join(' ').replace(/[.,;:)]+$/, '');
    // single letters like "a", "s", "m" are too ambiguous here unless clearly a unit expression
    if (/^[A-Za-z]$/.test(cand) && !/^[KLgms]$/.test(cand)) continue;
    const spoken = speakUnits(cand, plural);
    if (spoken) return { len: m[1].length + cand.length, spoken };
  }
  return null;
}

/** "n^2" → "n squared", "2^k" → "2 to the k", "n^{-1}" → "n to the minus 1". */
function caretPowers(s: string): string {
  return s
    .replace(/([A-Za-z0-9]+)\^\{?([-−]?[\dA-Za-z]+)\}?/g, (_m, b: string, e: string) => {
      const x = e.replace('−', '-');
      if (x === '2') return `${b} squared`;
      if (x === '3') return `${b} cubed`;
      if (x.startsWith('-')) return `${b} to the minus ${x.slice(1)}`;
      return `${b} to the ${/^\d+$/.test(x) ? ordinal(x) : x}`;
    })
    .replace(/\*/g, ' times ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Speech substitutions for a piece of prose, in order, non-overlapping. */
export function scienceSubs(text: string): Sub[] {
  const subs: Sub[] = [];
  const add = (start: number, end: number, spoken: string) => {
    if (subs.some((s) => start < s.end && s.start < end)) return;
    subs.push({ start, end, spoken });
  };
  const unitAfter = (rest: string, plural: boolean): { len: number; spoken: string } | null => {
    // Try the longest run of unit-looking text first, shrinking word by word.
    const m = new RegExp(`^(\\s?)(${UNIT_CHARS}(?:\\s${UNIT_CHARS})*)`).exec(rest);
    if (!m) return null;
    const words = m[2].split(/\s/);
    for (let n = words.length; n > 0; n--) {
      const cand = words.slice(0, n).join(' ').replace(/[.,;:)]+$/, '');
      const spoken = speakUnits(cand, plural);
      if (spoken) return { len: m[1].length + cand.length, spoken };
    }
    return null;
  };
  let m: RegExpExecArray | null;

  // 1. Scientific notation: 1.6×10⁻¹⁹, 3 × 10^8, 6.02e23, 1E-5, 10^-3, 10⁻⁹ — with an optional unit.
  const sci = new RegExp(String.raw`(?<![\w.])(?:(${NUM})\s?[×x✕·*]\s?10(?:\^\{?(${EXP})\}?|(${SUPEXP}))|(${NUM})[eE](${EXP})|10(?:\^\{?(${EXP})\}?|(${SUPEXP})))(?![\w.])`, 'g');
  while ((m = sci.exec(text))) {
    const mant = m[1] ?? m[4];
    const exp = m[2] ?? (m[3] ? fromSup(m[3]) : undefined) ?? m[5] ?? m[6] ?? (m[7] ? fromSup(m[7]) : undefined);
    if (!exp) continue;
    // "1e-4" is just "10 to the minus 4"
    let spoken = mant && !/^[−-]?1(\.0+)?$/.test(mant) ? `${mant.replace('−', 'minus ')} times ${tenToThe(exp)}` : `${mant?.startsWith('-') || mant?.startsWith('−') ? 'minus ' : ''}${tenToThe(exp)}`;
    let end = m.index + m[0].length;
    const unit = unitAfter(text.slice(end), true);
    if (unit && /^\s/.test(text.slice(end)) === /^\s/.test(text.slice(end, end + 1))) {
      spoken += ` ${unit.spoken}`;
      end += unit.len;
    }
    add(m.index, end, spoken);
  }

  // 1b. ML sizes and dimensions: "7B parameters", "2T tokens", "1.5M images", "3×3 convolutions", "224 × 224".
  const counts = /(?<![\w.])(\d+(?:\.\d+)?)([KMBT])(?![A-Za-z0-9])/g;
  const SCALE: Record<string, string> = { K: 'thousand', M: 'million', B: 'billion', T: 'trillion' };
  while ((m = counts.exec(text))) {
    // "300K" right before a unit-ish context could be kelvin; counts are followed by a noun or end of phrase.
    const next = text.slice(m.index + m[0].length).match(/^[\s-]*([A-Za-z]+)/)?.[1] ?? '';
    if (m[2] === 'K' && /^(temperature|degrees?)$/i.test(next)) continue;
    add(m.index, m.index + m[0].length, `${m[1]} ${SCALE[m[2]]}`);
  }
  const dims = /(?<![\w.])(\d+)\s?[×x✕]\s?(\d+)(?:\s?[×x✕]\s?(\d+))?(?![\w.^])/g;
  while ((m = dims.exec(text))) {
    if (m[2] === '10' && /^\^|^[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/.test(text.slice(m.index + m[0].length))) continue; // scientific notation
    add(m.index, m.index + m[0].length, `${m[1]} by ${m[2]}${m[3] ? ` by ${m[3]}` : ''}`);
  }

  // 1c. Big-O and powers written in plain text: "O(n^2)", "O(n log n)", "n^2", "2^k".
  const bigO = /\b([OΘΩo])\(([^()]{1,40})\)/g;
  const OWORD: Record<string, string> = { O: 'big O of', Θ: 'big theta of', Ω: 'big omega of', o: 'little o of' };
  while ((m = bigO.exec(text))) add(m.index, m.index + m[0].length, `${OWORD[m[1]]} ${caretPowers(m[2])}`);
  const caret = /(?<![\w])([A-Za-z]|\d+)\^(\{?[-−]?[\dA-Za-z]+\}?)(?![\w])/g;
  while ((m = caret.exec(text))) {
    if (m[1] === '10') continue;
    add(m.index, m.index + m[0].length, caretPowers(m[0]));
  }

  // 2. Ranges and numbers with units: "10–20 nm", "±5 %", "37 °C", "9.8 m/s²", "250 mL".
  const numUnit = new RegExp(String.raw`(±\s?)?(?<![\w.])(${NUM})(?:\s?([–—-]|to)\s?(${NUM}))?(?=\s?[A-Za-zΩμµÅ°℃%])`, 'g');
  while ((m = numUnit.exec(text))) {
    const after = m.index + m[0].length;
    const last = m[4] ?? m[2];
    // "a 2 meter rod", "10–20 nanometer particles": a number used as an adjective takes the singular.
    const probe = unitAfter(text.slice(after), true);
    const nextWord = probe ? text.slice(after + probe.len).match(/^\s+([a-z]+)/)?.[1] : undefined;
    // Plural noun after the measurement ("nanometer particles"), or "a"/"an" before it ("a 2 meter rod").
    const pluralNoun = !!nextWord && nextWord.length > 3 && /[^su]s$/.test(nextWord) && !NOT_NOUNS.has(nextWord);
    const adjective = /\b(a|an)\s+$/i.test(text.slice(Math.max(0, m.index - 4), m.index)) || pluralNoun;
    const unit = unitAfter(text.slice(after), !adjective && Math.abs(Number(last.replace(',', '.').replace('−', '-'))) !== 1);
    if (!unit) continue;
    // one-letter units only right after a number (avoid "2 A" in "Figure 2 A"? accept), skip years like "1990s"
    if (/^\d{4}$/.test(m[2]) && /^s\b/.test(text.slice(after))) continue;
    const pm = m[1] ? 'plus or minus ' : '';
    const range = m[4] ? ` to ${m[4]}` : '';
    add(m.index, after + unit.len, `${pm}${m[2].replace('−', 'minus ')}${range} ${unit.spoken}`);
  }

  // 3. Plain ranges "10–20" and "±" on its own.
  const range = new RegExp(String.raw`(?<![\w.])(${NUM})\s?[–—]\s?(${NUM})(?![\w.])`, 'g');
  while ((m = range.exec(text))) add(m.index, m.index + m[0].length, `${m[1]} to ${m[2]}`);
  const pm = /±\s?/g;
  while ((m = pm.exec(text))) add(m.index, m.index + m[0].length, 'plus or minus ');

  // 4. Comparisons between symbols and numbers: "p < 0.05", "n ≥ 10".
  const cmp = /(?<=[\w)]\s?)([<>≤≥≈≠])(?=\s?[\d−-])/g;
  const CMP: Record<string, string> = { '<': 'less than', '>': 'greater than', '≤': 'less than or equal to', '≥': 'greater than or equal to', '≈': 'approximately', '≠': 'not equal to' };
  while ((m = cmp.exec(text))) add(m.index, m.index + 1, CMP[m[1]]);

  // 5. Abbreviations.
  for (const [re, rep] of ABBREVIATIONS) {
    re.lastIndex = 0;
    while ((m = re.exec(text))) add(m.index, m.index + m[0].length, typeof rep === 'string' ? rep : rep(m));
  }
  return subs.sort((a, b) => a.start - b.start);
}
