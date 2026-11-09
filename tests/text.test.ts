import { describe, expect, it } from 'vitest';
import { findPhrase, segmentSentences, segmentWords, splitLong } from '../src/text/segment';
import { parseTeacherNotes, repairJson } from '../src/teacher/notes';

describe('segmentWords', () => {
  it('returns words with exact char offsets', () => {
    const t = "Dorothy's house was small, for the lumber—wood—was far.";
    const words = segmentWords(t);
    expect(words.map((w) => w.text)).toEqual(["Dorothy's", 'house', 'was', 'small', 'for', 'the', 'lumber', 'wood', 'was', 'far']);
    for (const w of words) expect(t.slice(w.start, w.end)).toBe(w.text);
  });
  it('keeps hyphenated words together', () => {
    expect(segmentWords('a well-known fact').map((w) => w.text)).toEqual(['a', 'well-known', 'fact']);
  });
  it('works for non-Latin scripts', () => {
    const words = segmentWords('আমি বই পড়ি।', 'bn');
    expect(words.length).toBeGreaterThanOrEqual(3);
  });
});

describe('segmentSentences', () => {
  it('splits sentences and does not split after Mr.', () => {
    const t = 'Mr. Smith came home. He was tired! Was he hungry?';
    const s = segmentSentences(t).map((x) => t.slice(x.start, x.end));
    expect(s).toEqual(['Mr. Smith came home.', 'He was tired!', 'Was he hungry?']);
  });
});

describe('splitLong', () => {
  it('splits at sentence boundaries under the limit', () => {
    const t = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    const parts = splitLong(t, 200);
    expect(parts.length).toBeGreaterThan(3);
    parts.forEach((p) => expect(p.length).toBeLessThanOrEqual(200));
    expect(parts.join(' ')).toBe(t);
  });
});

describe('findPhrase', () => {
  it('matches whole words, case-insensitive', () => {
    const t = 'The farmer went for a walk. For lumber.';
    expect(findPhrase(t, 'for')).toEqual({ start: 16, end: 19 });
    expect(findPhrase(t, 'cyclone')).toBeNull();
  });
  it('matches phrases across extra whitespace', () => {
    const t = 'a cyclone   cellar here';
    const r = findPhrase(t, 'cyclone cellar')!;
    expect(t.slice(r.start, r.end)).toBe('cyclone   cellar');
  });
  it('expands a lemma to the full word', () => {
    const t = 'The cyclones came.';
    const r = findPhrase(t, 'cyclone')!;
    expect(t.slice(r.start, r.end)).toBe('cyclones');
  });
});

describe('parseTeacherNotes', () => {
  it('parses clean JSON', () => {
    const n = parseTeacherNotes('{"vocab":[{"word":"cyclone","meaning":"tornado","mark":"circle"}],"keyIdeas":[],"connections":[]}');
    expect(n?.vocab[0]).toMatchObject({ word: 'cyclone', meaning: 'tornado', mark: 'circle' });
  });
  it('handles code fences, prose and trailing commas from small local models', () => {
    const raw = 'Sure! Here are the notes:\n```json\n{ "vocab": [ { "word": "lumber", "meaning": "wood", }, ], "checkQuestion": "Why?", }\n```';
    const n = parseTeacherNotes(raw);
    expect(n?.vocab[0].word).toBe('lumber');
    expect(n?.vocab[0].mark).toBe('underline');
    expect(n?.checkQuestion).toBe('Why?');
    expect(n?.keyIdeas).toEqual([]);
  });
  it('drops invalid items, accepts plain-string ideas and a single object instead of an array', () => {
    const n = parseTeacherNotes('{"vocab": {"word":"garret","meaning":"attic"}, "keyIdeas":[42, "plain string idea", {"text":"ok"}]}');
    expect(n?.vocab).toHaveLength(1);
    expect(n?.keyIdeas.map((k) => k.text)).toEqual(['plain string idea', 'ok']);
  });
  it('returns null for garbage', () => {
    expect(parseTeacherNotes('I cannot help with that')).toBeNull();
  });
  it('repairs unquoted keys', () => {
    expect(JSON.parse(repairJson('{vocab: []}'))).toEqual({ vocab: [] });
  });
});
