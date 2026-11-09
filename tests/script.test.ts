import { describe, expect, it } from 'vitest';
import { buildScript, vocabRanges } from '../src/player/script';
import type { TeacherNotes } from '../src/teacher/notes';

const text = 'There was no garret at all. A cyclone came. It was mighty.';
const notes: TeacherNotes = {
  vocab: [
    { word: 'mighty', meaning: 'strong', mark: 'underline' },
    { word: 'garret', meaning: 'attic', mark: 'underline' },
    { word: 'cyclone', meaning: 'tornado', say: 'A cyclone is a tornado.', mark: 'circle' },
  ],
  keyIdeas: [{ text: 'A storm arrives' }],
  connections: [{ from: 'cyclone', to: 'garret', note: 'no attic to hide in' }],
};

describe('buildScript', () => {
  it('reads each sentence, then explains the words in it, then sums up', () => {
    const steps = buildScript(text, notes, { explainAloud: true });
    const summary = steps.map((s) => (s.kind === 'read' ? `read:${text.slice(s.start, s.end)}` : `${s.ref.kind}:${s.ref.index}`));
    expect(summary).toEqual(['read:There was no garret at all.', 'vocab:1', 'read:A cyclone came.', 'vocab:2', 'read:It was mighty.', 'vocab:0', 'idea:0', 'conn:0']);
    const explainCyclone = steps.find((s) => s.kind === 'explain' && s.ref.index === 2);
    expect(explainCyclone && 'say' in explainCyclone && explainCyclone.say).toBe('A cyclone is a tornado.');
  });
  it('only reads when explanations are off', () => {
    expect(buildScript(text, notes, { explainAloud: false }).every((s) => s.kind === 'read')).toBe(true);
  });
  it('gives each vocab word its own range, skipping missing words', () => {
    const r = vocabRanges('for the lumber, for', { vocab: [{ word: 'for', meaning: 'because', mark: 'circle' }, { word: 'nope', meaning: 'x', mark: 'underline' }], keyIdeas: [], connections: [] });
    expect(r).toEqual([{ start: 0, end: 3 }, null]);
  });
});
