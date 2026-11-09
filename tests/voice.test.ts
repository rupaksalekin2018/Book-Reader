import { describe, expect, it } from 'vitest';
import { phraseChunks, wordSchedule } from '../src/tts/audioClip';

describe('phraseChunks', () => {
  it('keeps short sentences whole', () => {
    expect(phraseChunks('A short sentence.')).toEqual([{ start: 0, end: 17 }]);
  });
  it('splits long sentences at clause punctuation, covering all the text', () => {
    const t = "Dorothy lived in the midst of the great Kansas prairies, with Uncle Henry, who was a farmer, and Aunt Em, who was the farmer's wife.";
    const c = phraseChunks(t);
    expect(c.length).toBeGreaterThan(1);
    c.forEach((x) => expect(x.end - x.start).toBeLessThanOrEqual(150));
    expect(c.map((x) => t.slice(x.start, x.end).trim()).join(' ')).toBe(t);
    expect(t.slice(c[0].start, c[0].end)).toMatch(/[,]$|\w$/);
  });
  it('falls back to spaces when there is no punctuation', () => {
    const t = Array.from({ length: 60 }, () => 'word').join(' ');
    const c = phraseChunks(t, 50);
    expect(c.length).toBeGreaterThan(3);
    expect(c.map((x) => t.slice(x.start, x.end).trim()).join(' ')).toBe(t);
  });
});

describe('wordSchedule', () => {
  it('spreads words over the voiced part of the clip in order', () => {
    const s = wordSchedule('Hello there, my friend.', 'en', [0.2, 2.2]);
    expect(s.map((x) => x.char)).toEqual([0, 6, 13, 16]);
    expect(s[0].at).toBeCloseTo(0.2);
    for (let i = 1; i < s.length; i++) expect(s[i].at).toBeGreaterThan(s[i - 1].at);
    expect(s.at(-1)!.at).toBeLessThan(2.2);
    // the comma adds a pause before "my"
    expect(s[2].at - s[1].at).toBeGreaterThan(s[3].at - s[2].at);
  });
});
