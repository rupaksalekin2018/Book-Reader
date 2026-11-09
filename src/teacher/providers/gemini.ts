import { ProviderError, type CompleteOptions, type LLMProvider } from './types';

export class GeminiProvider implements LLMProvider {
  readonly id: string;
  constructor(private apiKey: string, private model: string) {
    if (!apiKey) throw new ProviderError('Add your Google AI Studio (Gemini) API key in Settings.');
    this.id = `gemini:${model}`;
  }

  async complete(system: string, user: string, opts: CompleteOptions = {}): Promise<string> {
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: 0.3, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
        }),
        signal: opts.signal,
      });
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      throw new ProviderError('Could not reach the Gemini API.', 'Check your internet connection.');
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      if (res.status === 400 && /API key/i.test(t)) throw new ProviderError('Your Gemini API key was rejected.');
      throw new ProviderError(`Gemini error ${res.status}: ${t.slice(0, 200)}`);
    }
    const data = await res.json();
    return (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  }
}
