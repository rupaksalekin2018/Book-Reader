import type Anthropic from '@anthropic-ai/sdk';
import { ProviderError, type CompleteOptions, type LLMProvider } from './types';

/** Models that accept the server-side refusal fallback ("default" routing). */
const FALLBACK_MODELS = /^claude-(opus-5-5|opus-5|fable-5-1|sonnet-5-5)$/;
/** Models that accept output_config.effort. */
const EFFORT_MODELS = /^claude-(opus|sonnet|haiku|fable|mythos)-5/;

export class AnthropicProvider implements LLMProvider {
  readonly id: string;
  private client: Promise<{ client: Anthropic; SDK: typeof Anthropic }>;

  constructor(apiKey: string, private model: string, baseURL?: string) {
    if (!apiKey) throw new ProviderError('Add your Anthropic API key in Settings.');
    this.id = `anthropic:${model}`;
    // Loaded on first use to keep the app small. The key is the user's own and stays in
    // their browser, so direct browser access is intended here.
    this.client = import('@anthropic-ai/sdk').then(({ default: SDK }) => ({
      SDK,
      client: new SDK({ apiKey, baseURL: baseURL || undefined, dangerouslyAllowBrowser: true }),
    }));
  }

  async complete(system: string, user: string, opts: CompleteOptions = {}): Promise<string> {
    const { client, SDK: Anthropic } = await this.client;
    const useFallback = FALLBACK_MODELS.test(this.model);
    try {
      const res = await client.beta.messages.create(
        {
          model: this.model,
          max_tokens: 8000,
          system,
          messages: [{ role: 'user', content: user }],
          // Margin notes for one paragraph are a quick task; keep it fast while reading.
          ...(EFFORT_MODELS.test(this.model) ? { output_config: { effort: 'low' as const } } : {}),
          ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        },
        { signal: opts.signal },
      );
      if (res.stop_reason === 'refusal') throw new ProviderError('Claude declined to annotate this passage.');
      return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new ProviderError('Your Anthropic API key was rejected.', 'Check the key in Settings.');
      if (e instanceof Anthropic.NotFoundError) throw new ProviderError(`Model "${this.model}" was not found.`, 'Check the model name in Settings.');
      if (e instanceof Anthropic.RateLimitError) throw new ProviderError('Anthropic rate limit reached. Try again in a moment.');
      if (e instanceof Anthropic.APIConnectionError) throw new ProviderError('Could not reach the Anthropic API.', 'Check your internet connection.');
      if (e instanceof Anthropic.APIError) throw new ProviderError(`Anthropic API error ${e.status ?? ''}: ${e.message}`);
      throw e;
    }
  }
}
