import { db, hash } from '../db';
import type { FlatBlock } from '../model/book';
import { findPhrase } from '../text/segment';
import { EMPTY_NOTES, parseTeacherNotes, type TeacherNotes } from './notes';
import { DENSITY_LIMITS, systemPrompt, userPrompt, type Density, type TeachMode } from './prompts';
import { AnthropicProvider } from './providers/anthropic';
import { dictionaryNotes } from './providers/dictionary';
import { GeminiProvider } from './providers/gemini';
import { OpenAICompatProvider } from './providers/openaiCompat';
import { DEFAULT_MODELS, ProviderError, type LLMProvider, type ProviderConfig } from './providers/types';
import { WebLLMProvider } from './providers/webllm';

export function createProvider(cfg: ProviderConfig): LLMProvider | null {
  const model = cfg.model?.trim() || DEFAULT_MODELS[cfg.kind];
  switch (cfg.kind) {
    case 'anthropic':
      return new AnthropicProvider(cfg.apiKey?.trim() ?? '', model, cfg.baseUrl?.trim());
    case 'openai-compatible':
      return new OpenAICompatProvider(cfg.baseUrl?.trim() ?? '', model, cfg.apiKey?.trim());
    case 'gemini':
      return new GeminiProvider(cfg.apiKey?.trim() ?? '', model);
    case 'webllm':
      return new WebLLMProvider(model);
    default:
      return null;
  }
}

export interface AnnotatorSettings {
  provider: ProviderConfig;
  mode: TeachMode;
  density: Density;
  explainLang: string;
}

/** Keep only notes whose words really occur in the paragraph, and respect the density limits. */
export function sanitizeNotes(n: TeacherNotes, text: string, density: Density, known: Set<string>): TeacherNotes {
  const lim = DENSITY_LIMITS[density];
  const seen = new Set<string>();
  const vocab = n.vocab
    .filter((v) => v.word.trim() && v.meaning.trim() && findPhrase(text, v.word))
    .filter((v) => {
      const k = v.word.toLowerCase();
      if (seen.has(k) || known.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, Math.max(lim.vocab, 1));
  return {
    vocab,
    keyIdeas: n.keyIdeas.filter((k) => k.text.trim()).slice(0, lim.ideas),
    connections: n.connections.filter((c) => c.from.trim() && c.to.trim() && findPhrase(text, c.from)).slice(0, lim.connections),
    checkQuestion: n.checkQuestion?.trim() || undefined,
  };
}

/**
 * Produces teacher notes for each paragraph of a book: cached in IndexedDB,
 * fetched one at a time (local models dislike parallel requests) and prefetched ahead.
 */
export class Annotator {
  private memo = new Map<number, Promise<TeacherNotes>>();
  private queue: Promise<unknown> = Promise.resolve();
  private provider: LLMProvider | null = null;
  private providerError: Error | null = null;
  readonly known = new Set<string>();
  onError?: (e: Error) => void;

  constructor(
    private bookId: string,
    private bookTitle: string,
    private blocks: FlatBlock[],
    private s: AnnotatorSettings,
  ) {
    if (s.mode !== 'read' && s.provider.kind !== 'dictionary') {
      try {
        this.provider = createProvider(s.provider);
      } catch (e) {
        this.providerError = e as Error;
      }
    }
  }

  get enabled() {
    return this.s.mode !== 'read';
  }

  private cacheKey(text: string) {
    const p = this.s.provider;
    const who = p.kind === 'dictionary' ? 'dict' : this.provider?.id ?? p.kind;
    return hash([who, this.s.mode, this.s.density, this.s.explainLang, text].join('|'));
  }

  /** Notes for one block (never rejects: on failure it reports the error and returns empty notes). */
  get(index: number): Promise<TeacherNotes> {
    if (!this.enabled) return Promise.resolve(EMPTY_NOTES);
    const block = this.blocks[index];
    if (!block || block.type === 'code' || block.text.length < 25) return Promise.resolve(block?.notes ?? EMPTY_NOTES);
    let p = this.memo.get(index);
    if (!p) {
      p = this.load(block).then((n) => {
        n.vocab.forEach((v) => this.known.add(v.word.toLowerCase()));
        db.bookNotes.put({ bookId: this.bookId, block: index, notes: n }).catch(() => {});
        return n;
      });
      p.catch(() => this.memo.delete(index));
      this.memo.set(index, p);
    }
    return p;
  }

  prefetch(from: number, count = 2) {
    for (let i = from; i < Math.min(this.blocks.length, from + count); i++) void this.get(i);
  }

  private async load(block: FlatBlock): Promise<TeacherNotes> {
    if (block.notes) return block.notes; // built-in notes (sample book)
    const key = this.cacheKey(block.text);
    const cached = await db.notesCache.get(key).catch(() => undefined);
    if (cached) return cached.notes;

    const run = async (): Promise<TeacherNotes> => {
      const limit = DENSITY_LIMITS[this.s.density];
      if (this.s.provider.kind === 'dictionary') return dictionaryNotes(block.text, this.known, limit.vocab);
      if (this.providerError) throw this.providerError;
      if (!this.provider) return EMPTY_NOTES;
      const prev = this.blocks[block.index - 1];
      const sys = systemPrompt(this.s.mode as 'language' | 'study', this.s.density, this.s.explainLang);
      const user = userPrompt({ bookTitle: this.bookTitle, paragraph: block.text, previous: prev?.chapterIndex === block.chapterIndex ? prev.text : undefined, known: [...this.known] });
      let raw = await this.provider.complete(sys, user, { json: true });
      let parsed = parseTeacherNotes(raw);
      if (!parsed) {
        raw = await this.provider.complete(sys, `${user}\n\nYour last answer was not valid JSON. Reply with the JSON object only.`, { json: true });
        parsed = parseTeacherNotes(raw);
      }
      return parsed ?? EMPTY_NOTES;
    };

    const job = this.queue.then(run, run);
    this.queue = job.catch(() => undefined);
    try {
      const notes = sanitizeNotes(await job, block.text, this.s.density, this.known);
      db.notesCache.put({ key, notes, createdAt: Date.now() }).catch(() => {});
      return notes;
    } catch (e) {
      const err = e instanceof Error ? e : new ProviderError(String(e));
      this.onError?.(err);
      return EMPTY_NOTES;
    }
  }
}

/** One-shot check used by the "Test connection" button. */
export async function testProvider(cfg: ProviderConfig): Promise<string> {
  if (cfg.kind === 'dictionary') {
    const n = await dictionaryNotes('The cyclone destroyed the farmhouse completely.', new Set(), 1);
    return n.vocab.length ? `Dictionary works: "${n.vocab[0].word}" = ${n.vocab[0].meaning}` : 'The dictionary service did not answer. Check your internet connection.';
  }
  const p = createProvider(cfg);
  if (!p) return 'No provider selected.';
  const raw = await p.complete(
    systemPrompt('language', 'light', 'English'),
    userPrompt({ bookTitle: 'Test', paragraph: 'The cyclone lifted the little farmhouse high into the air.', known: [] }),
    { json: true },
  );
  const n = parseTeacherNotes(raw);
  if (!n) return `Connected, but the model did not return valid JSON. Reply started with: ${raw.slice(0, 120)}`;
  return n.vocab.length ? `It works! The teacher wrote: "${n.vocab[0].word} = ${n.vocab[0].meaning}"` : 'Connected. The model answered with valid notes.';
}
