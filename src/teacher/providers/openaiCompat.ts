import { ProviderError, type CompleteOptions, type LLMProvider } from './types';

/** Works with OpenAI and every server that speaks its chat API: Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Groq… */
export class OpenAICompatProvider implements LLMProvider {
  readonly id: string;
  private jsonMode = true;

  constructor(private baseUrl: string, private model: string, private apiKey?: string) {
    if (!baseUrl) throw new ProviderError('Set the server URL in Settings.');
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.id = `openai:${this.baseUrl}:${model}`;
  }

  async complete(system: string, user: string, opts: CompleteOptions = {}): Promise<string> {
    const body = (json: boolean) =>
      JSON.stringify({
        model: this.model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      });
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    if (this.baseUrl.includes('openrouter.ai')) headers['X-Title'] = 'Read With Me';

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/chat/completions`, { method: 'POST', headers, body: body(this.jsonMode && !!opts.json), signal: opts.signal });
      if (res.status === 400 && this.jsonMode && opts.json) {
        // Some servers don't support response_format: retry once without it and remember.
        this.jsonMode = false;
        res = await fetch(`${this.baseUrl}/chat/completions`, { method: 'POST', headers, body: body(false), signal: opts.signal });
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      const local = /localhost|127\.0\.0\.1|0\.0\.0\.0|\.local\b/.test(this.baseUrl);
      throw new ProviderError(
        `Could not connect to ${this.baseUrl}.`,
        local
          ? 'Make sure the local server is running and allows requests from this website (CORS). For Ollama: set OLLAMA_ORIGINS="*" before `ollama serve`. For LM Studio: turn on "Enable CORS".'
          : 'Check the URL, your internet connection, and that this provider allows browser requests (CORS).',
      );
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      if (res.status === 401 || res.status === 403) throw new ProviderError('The API key was rejected.', 'Check the key in Settings.');
      if (res.status === 404) throw new ProviderError(`Model or endpoint not found (${this.model}).`, 'Check the model name and that the URL ends with /v1.');
      throw new ProviderError(`Server error ${res.status}: ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content ?? '';
  }
}
