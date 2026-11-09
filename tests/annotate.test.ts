import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flatten } from '../src/model/book';
import { Annotator, sanitizeNotes } from '../src/teacher/annotate';

const blocks = flatten({ title: 'T', chapters: [{ title: 'c', blocks: [{ type: 'paragraph', text: 'The cyclone lifted the house into the air, mighty and loud.' }] }] });

afterEach(() => vi.unstubAllGlobals());

describe('sanitizeNotes', () => {
  it('drops words that are not in the paragraph, duplicates and known words, and applies limits', () => {
    const n = sanitizeNotes(
      {
        vocab: [
          { word: 'cyclone', meaning: 'tornado', mark: 'circle' },
          { word: 'Cyclone', meaning: 'dup', mark: 'underline' },
          { word: 'unicorn', meaning: 'not here', mark: 'underline' },
          { word: 'mighty', meaning: 'strong', mark: 'underline' },
        ],
        keyIdeas: [{ text: 'a' }, { text: 'b' }],
        connections: [],
      },
      blocks[0].text,
      'light',
      new Set(['mighty']),
    );
    expect(n.vocab.map((v) => v.word)).toEqual(['cyclone']);
    expect(n.keyIdeas).toEqual([]);
  });
});

describe('Annotator with an OpenAI-compatible (e.g. Ollama) model', () => {
  it('calls /chat/completions and turns the reply into notes', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '```json\n{"vocab":[{"word":"cyclone","meaning":"tornado","emoji":"🌪️"}]}\n```' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const a = new Annotator('book', 'T', blocks, { provider: { kind: 'openai-compatible', baseUrl: 'http://localhost:11434/v1/', model: 'llama3.2' }, mode: 'language', density: 'normal', explainLang: 'Bangla' });
    const n = await a.get(0);
    expect(n.vocab[0]).toMatchObject({ word: 'cyclone', meaning: 'tornado' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/v1/chat/completions');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('llama3.2');
    expect(body.messages[0].content).toContain('Bangla');
    expect(body.messages[1].content).toContain('The cyclone lifted');
    // cached: a second annotator with the same settings doesn't call the model again
    const b = new Annotator('book', 'T', blocks, { provider: { kind: 'openai-compatible', baseUrl: 'http://localhost:11434/v1/', model: 'llama3.2' }, mode: 'language', density: 'normal', explainLang: 'Bangla' });
    await b.get(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports a helpful error when a local server is unreachable and keeps reading', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    const a = new Annotator('book2', 'T', blocks, { provider: { kind: 'openai-compatible', baseUrl: 'http://localhost:1234/v1', model: 'x' }, mode: 'study', density: 'normal', explainLang: 'English' });
    const errors: Error[] = [];
    a.onError = (e) => errors.push(e);
    const n = await a.get(0);
    expect(n.vocab).toEqual([]);
    expect(errors[0].message).toContain('Could not connect');
    expect((errors[0] as Error & { hint?: string }).hint).toContain('CORS');
  });

  it('does nothing in "just read" mode', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const a = new Annotator('book3', 'T', blocks, { provider: { kind: 'openai-compatible', baseUrl: 'http://x/v1', model: 'm' }, mode: 'read', density: 'normal', explainLang: 'English' });
    expect((await a.get(0)).vocab).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
});
