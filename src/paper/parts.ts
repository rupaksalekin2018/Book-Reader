/**
 * Paper text = prose + inline maths + citations. This splits a block into display parts and
 * builds the text that is spoken, with a map from spoken characters back to what is on screen,
 * so the highlight can follow the voice through words, equations and code lines.
 */
import type { Block } from '../model/book';
import { segmentSentences } from '../text/segment';
import { codeBrief, codeLineToSpeech, type CodeReading } from './codeSpeech';
import { latexToSpeech, MATH_CHAR_RE, unicodeMathToSpeech } from './mathSpeech';
import { leadingUnit, scienceSubs } from './sciText';

export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'math'; tex: string }
  | { kind: 'umath'; text: string }
  /** Prose read differently from how it's written: "9.8 m/s²" → "9.8 meters per second squared". */
  | { kind: 'say'; text: string; spoken: string }
  | { kind: 'cite'; nums: string };

/** Split paragraph text into prose, $inline math$, Unicode-math runs (from PDFs) and ⟦c:1,2⟧ citations. */
export function splitParts(text: string): Part[] {
  const parts: Part[] = [];
  const pushProse = (t: string) => {
    if (t) parts.push({ kind: 'text', text: t });
  };
  /** Prose: science-aware substitutions first (units, scientific notation, abbreviations), then maths symbols. */
  const pushText = (t: string) => {
    let pos = 0;
    for (const sub of scienceSubs(t)) {
      pushSymbols(t.slice(pos, sub.start));
      parts.push({ kind: 'say', text: t.slice(sub.start, sub.end), spoken: sub.spoken });
      pos = sub.end;
    }
    pushSymbols(t.slice(pos));
  };
  const pushSymbols = (t: string) => {
    if (!t) return;
    // Runs of words containing maths symbols (e.g. "θ ∈ ℝᵈ") become one maths part.
    const re = /\S+/g;
    let last = 0;
    let runStart = -1;
    let runEnd = -1;
    let m: RegExpExecArray | null;
    const flush = () => {
      if (runStart < 0) return;
      if (runStart > last) pushProse(t.slice(last, runStart));
      parts.push({ kind: 'umath', text: t.slice(runStart, runEnd) });
      last = runEnd;
      runStart = -1;
    };
    while ((m = re.exec(t))) {
      const isMath = MATH_CHAR_RE.test(m[0]) || (runStart >= 0 && /^[=+\-−<>()\d.,/]+$/.test(m[0]));
      if (isMath) {
        if (runStart < 0) runStart = m.index;
        runEnd = m.index + m[0].length;
      } else flush();
    }
    flush();
    if (last < t.length) pushProse(t.slice(last));
  };
  const re = /\$([^$]+)\$|⟦c:([^⟧]+)⟧/g;
  let last = 0;
  let m: RegExpExecArray | null;
  /** "$3 \times 10^8$ m/s": the unit after a maths number is read as a unit. */
  const unitAfterMath = (t: string, tex: string | undefined) => {
    if (!tex || !/(\d|\})\s*$/.test(tex)) return t;
    const u = leadingUnit(t, true);
    if (!u || !/^\s/.test(t)) return t;
    parts.push({ kind: 'say', text: t.slice(0, u.len), spoken: ` ${u.spoken}` });
    return t.slice(u.len);
  };
  let prevTex: string | undefined;
  while ((m = re.exec(text))) {
    pushText(unitAfterMath(text.slice(last, m.index), prevTex));
    if (m[1] !== undefined) parts.push({ kind: 'math', tex: m[1] });
    else parts.push({ kind: 'cite', nums: m[2] });
    prevTex = m[1];
    last = m.index + m[0].length;
  }
  pushText(unitAfterMath(text.slice(last), prevTex));
  return parts;
}

/** Plain readable text of a block (inline math as LaTeX, citations as [n]) — for notes and exports. */
export function plainText(text: string): string {
  return text.replace(/⟦c:([^⟧]+)⟧/g, (_, n: string) => `[${n.replace(/,/g, ', ')}]`);
}

/** What a span of spoken text points at on screen. */
export interface Seg {
  from: number;
  to: number;
  /** Paragraph part index; -1 = the whole block (display equations). */
  part: number;
  /** For text parts: char offset in the part where this segment starts. */
  offset?: number;
  /** For code: line index. */
  line?: number;
}

export interface Utterance {
  text: string;
  segs: Seg[];
}

export interface SpeechOptions {
  math: 'spoken' | 'brief' | 'skip';
  code: CodeReading;
  macros?: Record<string, string>;
}

export type Target = { kind: 'word'; part: number; char: number } | { kind: 'part'; part: number } | { kind: 'line'; line: number } | { kind: 'block' };

export function mathSpeech(tex: string, opts: SpeechOptions, format: 'tex' | 'text' = 'tex'): string {
  if (opts.math === 'brief') return 'an equation';
  return format === 'text' ? unicodeMathToSpeech(tex) : latexToSpeech(tex, opts.macros);
}

/** The utterances (sentences, equation, code lines) to speak for one block. */
export function blockUtterances(block: Block, opts: SpeechOptions): Utterance[] {
  if (block.type === 'math') {
    if (opts.math === 'skip') return [];
    const prefix = block.number ? `Equation ${block.number}: ` : '';
    const text = `${prefix}${mathSpeech(block.text, opts, block.format)}`;
    return [{ text, segs: [{ from: 0, to: text.length, part: -1 }] }];
  }
  if (block.type === 'code') {
    if (opts.code === 'skip') return [];
    if (opts.code === 'brief') {
      const text = codeBrief(block.text, block.lang);
      return [{ text, segs: [{ from: 0, to: text.length, part: -1 }] }];
    }
    return block.text
      .split('\n')
      .map((line, i) => ({ line: i, text: block.lang === 'pseudocode' ? pseudoLine(line, opts) : codeLineToSpeech(line, opts.code, block.lang) }))
      .filter((l) => l.text)
      .map((l) => ({ text: l.text, segs: [{ from: 0, to: l.text.length, part: -1, line: l.line }] }));
  }
  // Prose: concatenate parts, then cut into sentences.
  const parts = splitParts(block.text);
  let speech = '';
  const segs: Seg[] = [];
  parts.forEach((p, i) => {
    if (p.kind === 'cite') {
      // Citations are silent; drop the space before them so "small [1]." reads "small."
      const trimmed = speech.replace(/\s+$/, '');
      const last = segs[segs.length - 1];
      if (last && trimmed.length < speech.length) last.to = Math.min(last.to, trimmed.length);
      speech = trimmed;
      return;
    }
    let said = '';
    if (p.kind === 'text') said = p.text;
    else if (p.kind === 'math') said = opts.math === 'skip' ? '' : inlineMath(mathSpeech(p.tex, { ...opts, math: opts.math === 'brief' ? 'spoken' : opts.math }), speech);
    else if (p.kind === 'umath') said = unicodeMathToSpeech(p.text);
    else if (p.kind === 'say') said = p.spoken;
    if (!said) return;
    if (p.kind === 'math' || p.kind === 'umath') {
      // Pad spoken maths with spaces only where the prose doesn't already have them.
      const next = parts[i + 1];
      if (speech && !/\s$/.test(speech)) said = ` ${said}`;
      if (next?.kind === 'text' && /^[^\s.,;:!?)\-–]/.test(next.text)) said = `${said} `;
    }
    segs.push({ from: speech.length, to: speech.length + said.length, part: i, offset: p.kind === 'text' ? 0 : undefined });
    speech += said;
  });
  if (!speech.trim()) return [];
  return segmentSentences(speech).map(({ start, end }) => ({
    text: speech.slice(start, end),
    segs: segs
      .filter((sg) => sg.to > start && sg.from < end)
      .map((sg) => ({ ...sg, from: Math.max(0, sg.from - start), to: Math.min(end, sg.to) - start, offset: sg.offset !== undefined ? sg.offset + Math.max(0, start - sg.from) : undefined })),
  }));
}

/**
 * Inline maths inside a sentence reads like part of the sentence:
 *  - "The gradient $\\nabla L$" → "The gradient of L" (don't repeat the word the prose just said)
 *  - "with $\\eta > 0$" → "with eta greater than 0" (no "is" inside a phrase)
 */
function inlineMath(said: string, before: string): string {
  let s = said;
  const lastWord = before.trim().split(/\s+/).at(-1)?.toLowerCase().replace(/[^a-z]/g, '');
  if (lastWord) {
    const m = s.match(/^the ([a-z]+)\b\s*/);
    if (m && m[1] === lastWord) s = s.slice(m[0].length);
  }
  // Only after a short left side ("eta greater than 0"); full statements keep "is".
  return s.replace(/\bis (less than|greater than|approximately|not equal to|much less than|much greater than|proportional to|equal to)\b/, (m, rel: string, offset: number) =>
    s.slice(0, offset).trim().split(/\s+/).filter(Boolean).length <= 2 ? rel : m,
  );
}

function pseudoLine(line: string, opts: SpeechOptions): string {
  // Pseudocode mixes words and $maths$: read the maths properly.
  return line
    .replace(/\$([^$]+)\$/g, (_, t: string) => ` ${latexToSpeech(t, opts.macros)} `)
    .replace(/←/g, ' gets ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Where on screen is spoken character `c` of an utterance. */
export function targetAt(u: Utterance, c: number): Target {
  let seg = u.segs[0];
  for (const s of u.segs) if (s.from <= c) seg = s;
  if (!seg) return { kind: 'block' };
  if (seg.line !== undefined) return { kind: 'line', line: seg.line };
  if (seg.part < 0) return { kind: 'block' };
  if (seg.offset !== undefined) return { kind: 'word', part: seg.part, char: seg.offset + (c - seg.from) };
  return { kind: 'part', part: seg.part };
}
