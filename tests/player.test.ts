import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { flatten, type BookDoc } from '../src/model/book';
import { LessonPlayer, type PlayerState } from '../src/player/lessonPlayer';
import { Annotator } from '../src/teacher/annotate';
import { segmentWords } from '../src/text/segment';
import type { SpeakRequest, SpeechEngine } from '../src/tts/engine';

/** Speaks instantly, reporting every word, and records what was said. */
class MockEngine implements SpeechEngine {
  readonly name = 'mock';
  said: string[] = [];
  requests: SpeakRequest[] = [];
  async speak(req: SpeakRequest) {
    this.said.push(req.text);
    this.requests.push(req);
    for (const w of segmentWords(req.text)) req.onWord?.(w.start);
    await new Promise((r) => setTimeout(r, 1));
    return 'done' as const;
  }
  cancel() {}
}

const doc: BookDoc = {
  title: 'Test',
  chapters: [
    {
      title: 'One',
      blocks: [
        { type: 'paragraph', text: 'Their house was small, for the lumber was far away. They lived there.', notes: { vocab: [{ word: 'lumber', meaning: 'wood', say: 'Lumber means wood.', mark: 'underline' }], keyIdeas: [], connections: [], checkQuestion: 'Why was the house small?' } },
        { type: 'paragraph', text: 'Then a storm came over the prairie very suddenly.', notes: { vocab: [], keyIdeas: [], connections: [] } },
      ],
    },
  ],
};

function setup(onBlockEnd?: () => boolean, extra: Partial<{ pauses: 'natural' | 'short' | 'zero'; pauseMs: number }> = {}) {
  const blocks = flatten(doc);
  const engine = new MockEngine();
  const annotator = new Annotator('b1', 'Test', blocks, { provider: { kind: 'dictionary' }, mode: 'language', density: 'normal', explainLang: 'English' });
  const states: PlayerState[] = [];
  const player = new LessonPlayer({
    engine,
    blocks,
    annotator,
    settings: () => ({ rate: 1, explainAloud: true, pauseMs: 0, ...extra }),
    onState: (s) => states.push(s),
    onBlockEnd,
  });
  return { player, engine, states };
}

const finished = (states: PlayerState[]) => states.some((s) => s.phase === 'finished');

describe('LessonPlayer', () => {
  it('reads sentences and stops to explain like a teacher', async () => {
    const { player, engine, states } = setup();
    player.play();
    await vi.waitFor(() => expect(finished(states)).toBe(true), { timeout: 3000 });
    expect(engine.said).toEqual(['Their house was small, for the lumber was far away.', 'Lumber means wood.', 'They lived there.', 'Then a storm came over the prairie very suddenly.']);
    expect(states.some((s) => s.explaining?.kind === 'vocab' && s.explaining.index === 0)).toBe(true);
    // the highlighted word advanced through block 0
    expect(new Set(states.filter((s) => s.block === 0).map((s) => s.charIndex)).size).toBeGreaterThan(5);
  });

  it('pauses after a block when onBlockEnd asks (recap) and resumes', async () => {
    const { player, engine, states } = setup(() => true);
    player.play();
    await vi.waitFor(() => expect(states.at(-1)?.phase).toBe('paused-for-recap'));
    expect(player.state.block).toBe(1);
    expect(engine.said).toHaveLength(3);
    player.play();
    await vi.waitFor(() => expect(finished(states)).toBe(true));
    expect(engine.said.at(-1)).toContain('storm');
  });

  it('resumes from the clicked word', async () => {
    const { player, engine, states } = setup();
    const text = doc.chapters[0].blocks[0].text;
    player.seek(0, text.indexOf('lumber'), true);
    await vi.waitFor(() => expect(finished(states)).toBe(true));
    expect(engine.said[0]).toBe('lumber was far away.');
  });

  it('zero pause skips the thinking pause and the gap between paragraphs', async () => {
    const time = async (pauses: 'natural' | 'zero') => {
      const { player, engine, states } = setup(undefined, { pauses, pauseMs: 400 });
      const t0 = Date.now();
      player.play();
      await vi.waitFor(() => expect(finished(states)).toBe(true), { timeout: 5000 });
      return { ms: Date.now() - t0, engine };
    };
    const natural = await time('natural');
    const zero = await time('zero');
    // natural: 400 ms before + 240 ms after the explanation + 250 ms between paragraphs
    expect(natural.ms).toBeGreaterThan(800);
    expect(zero.ms).toBeLessThan(300);
    expect(zero.engine.requests.every((r) => r.pauses === 'zero')).toBe(true);
  });
});
