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

import { voicedRange } from '../src/tts/audioClip';
import { keptSilence, pauseMs } from '../src/tts/engine';

/** Minimal AudioBuffer stand-in: silence, speech from 0.3 s to 1.2 s, silence until 1.6 s. */
function fakeClip(sampleRate = 24000) {
  const data = new Float32Array(Math.round(1.6 * sampleRate));
  for (let i = Math.round(0.3 * sampleRate); i < Math.round(1.2 * sampleRate); i++) data[i] = Math.sin(i / 7) * 0.3;
  return { sampleRate, duration: data.length / sampleRate, getChannelData: () => data } as unknown as AudioBuffer;
}

describe('pauses', () => {
  it('finds where speech starts and ends inside a clip', () => {
    const [a, b] = voicedRange(fakeClip());
    expect(a).toBeCloseTo(0.3, 1);
    expect(b).toBeCloseTo(1.2, 1);
  });
  it('treats an all-silent clip as one whole clip', () => {
    const silent = { sampleRate: 24000, duration: 1, getChannelData: () => new Float32Array(24000) } as unknown as AudioBuffer;
    expect(voicedRange(silent)).toEqual([0, 1]);
  });
  it('zero pause keeps only a sliver of silence and no punctuation pauses', () => {
    expect(keptSilence('natural')).toBeUndefined();
    expect(keptSilence('short')).toBeGreaterThan(keptSilence('zero')!);
    expect(keptSilence('zero')).toBeLessThanOrEqual(0.05);
    expect(pauseMs('. ', 'natural')).toBeGreaterThan(0);
    expect(pauseMs('. ', 'short')).toBeLessThan(pauseMs('. ', 'natural'));
    expect(pauseMs('. ', 'zero')).toBe(0);
    expect(pauseMs(', ', 'zero')).toBe(0);
  });
});
