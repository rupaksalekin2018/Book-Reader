export interface WordToken {
  /** Index of this word within the block. */
  i: number;
  text: string;
  start: number;
  end: number;
}

export interface SentenceSpan {
  start: number;
  end: number;
}

type SegmenterCtor = new (
  locale?: string,
  opts?: { granularity: 'word' | 'sentence' },
) => { segment(s: string): Iterable<{ segment: string; index: number; isWordLike?: boolean }> };

const Seg: SegmenterCtor | undefined = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;

/** Words (letters/numbers) with char offsets. Uses Intl.Segmenter for any language. */
export function segmentWords(text: string, lang = 'en'): WordToken[] {
  const out: WordToken[] = [];
  if (Seg) {
    for (const s of new Seg(lang, { granularity: 'word' }).segment(text)) {
      if (s.isWordLike) out.push({ i: out.length, text: s.segment, start: s.index, end: s.index + s.segment.length });
    }
    // Keep apostrophes/hyphens inside words ("don't", "well-known") as one token.
    return mergeJoined(text, out);
  }
  const re = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ i: out.length, text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

function mergeJoined(text: string, words: WordToken[]): WordToken[] {
  const merged: WordToken[] = [];
  for (const w of words) {
    const prev = merged[merged.length - 1];
    const gap = prev ? text.slice(prev.end, w.start) : '';
    if (prev && (gap === "'" || gap === '’' || gap === '-')) {
      prev.end = w.end;
      prev.text = text.slice(prev.start, prev.end);
    } else {
      merged.push({ ...w });
    }
  }
  merged.forEach((w, i) => (w.i = i));
  return merged;
}

const ABBREV = /\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|vs|etc|e\.g|i\.e|Fig|Figs|Eq|Eqs|Sec|Tab|Ref|Refs|cf|al|approx|resp|No)\.$/i;
/** An initial like the "A." in "A. Cauchy" (not a sentence end). */
const INITIAL = /(^|[\s([])\p{Lu}\.$/u;

/** Sentence spans with char offsets. */
export function segmentSentences(text: string, lang = 'en'): SentenceSpan[] {
  let spans: SentenceSpan[] = [];
  if (Seg) {
    for (const s of new Seg(lang, { granularity: 'sentence' }).segment(text)) {
      spans.push({ start: s.index, end: s.index + s.segment.length });
    }
  } else {
    const re = /[^.!?。！？]+(?:[.!?。！？]+["'”’)\]]*|$)\s*/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) && m[0]) spans.push({ start: m.index, end: m.index + m[0].length });
  }
  // Merge splits after common abbreviations ("Mr. Smith").
  const merged: SentenceSpan[] = [];
  for (const s of spans) {
    const prev = merged[merged.length - 1];
    const before = prev ? text.slice(prev.start, prev.end).trimEnd() : '';
    if (prev && (ABBREV.test(before) || INITIAL.test(before))) prev.end = s.end;
    else merged.push({ ...s });
  }
  spans = merged.filter((s) => text.slice(s.start, s.end).trim().length > 0);
  // Trim trailing whitespace from each span.
  for (const s of spans) while (s.end > s.start && /\s/.test(text[s.end - 1])) s.end--;
  return spans.length ? spans : [{ start: 0, end: text.length }];
}

/** Split very long text into chunks at sentence boundaries (for TTS and the AI). */
export function splitLong(text: string, max = 1200, lang = 'en'): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = '';
  for (const s of segmentSentences(text, lang)) {
    const piece = text.slice(s.start, s.end);
    if (cur && cur.length + piece.length + 1 > max) {
      out.push(cur.trim());
      cur = '';
    }
    cur += (cur ? ' ' : '') + piece.trim();
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Find a word/phrase inside text (case-insensitive, on word boundaries). */
export function findPhrase(text: string, phrase: string, from = 0): { start: number; end: number } | null {
  const p = phrase.trim();
  if (!p) return null;
  const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'iu');
  const m = re.exec(text.slice(from));
  if (m) return { start: from + m.index, end: from + m.index + m[0].length };
  // Fall back to a plain substring match (e.g. the model gave a lemma: "cyclones" vs "cyclone").
  const idx = text.toLowerCase().indexOf(p.toLowerCase(), from);
  if (idx === -1) return null;
  let start = idx;
  let end = idx + p.length;
  while (start > 0 && /[\p{L}\p{N}]/u.test(text[start - 1])) start--;
  while (end < text.length && /[\p{L}\p{N}]/u.test(text[end])) end++;
  return { start, end };
}
