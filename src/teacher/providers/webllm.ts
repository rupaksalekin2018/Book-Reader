import { ProviderError, type CompleteOptions, type LLMProvider } from './types';

type Engine = { chat: { completions: { create: (req: unknown) => Promise<{ choices: { message: { content: string | null } }[] }> } } };

const engines = new Map<string, Promise<Engine>>();
type LoadListener = (text: string, progress: number) => void;
const listeners = new Set<LoadListener>();
export const onWebLLMProgress = (fn: LoadListener) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const WEBLLM_MODELS = [
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 1.5B (≈1 GB, good balance)' },
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B (≈0.9 GB, fastest)' },
  { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 3B (≈2 GB, smarter)' },
  { id: 'Phi-3.5-mini-instruct-q4f16_1-MLC', label: 'Phi 3.5 mini (≈2.2 GB)' },
  { id: 'gemma-2-2b-it-q4f16_1-MLC', label: 'Gemma 2 2B (≈1.5 GB)' },
];

/** Runs an open-source model fully inside the browser with WebGPU. Nothing to install. */
export class WebLLMProvider implements LLMProvider {
  readonly id: string;
  constructor(private model: string) {
    this.id = `webllm:${model}`;
  }

  static supported(): boolean {
    return typeof navigator !== 'undefined' && 'gpu' in navigator;
  }

  private engine(): Promise<Engine> {
    if (!WebLLMProvider.supported()) throw new ProviderError('This browser has no WebGPU, so in-browser models cannot run.', 'Use Chrome or Edge on a computer, or pick another AI option.');
    let e = engines.get(this.model);
    if (!e) {
      e = import('@mlc-ai/web-llm').then((m) =>
        m.CreateMLCEngine(this.model, {
          initProgressCallback: (r: { text: string; progress: number }) => listeners.forEach((l) => l(r.text, r.progress)),
        }) as unknown as Promise<Engine>,
      );
      e.catch(() => engines.delete(this.model));
      engines.set(this.model, e);
    }
    return e;
  }

  async complete(system: string, user: string, opts: CompleteOptions = {}): Promise<string> {
    const engine = await this.engine();
    const r = await engine.chat.completions.create({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.3,
      max_tokens: 900,
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    });
    return r.choices[0]?.message?.content ?? '';
  }
}
