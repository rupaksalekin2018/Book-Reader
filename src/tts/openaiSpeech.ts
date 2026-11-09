import { AudioClipEngine, audioContext } from './audioClip';

export interface SpeechServerPreset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  voice: string;
  needsKey: boolean;
  help?: string;
}

/** Servers that implement OpenAI's POST /v1/audio/speech. */
export const SPEECH_PRESETS: SpeechServerPreset[] = [
  {
    id: 'kokoro-fastapi',
    label: 'Kokoro-FastAPI (local, free, many languages)',
    baseUrl: 'http://localhost:8880/v1',
    model: 'kokoro',
    voice: 'af_heart',
    needsKey: false,
    help: 'Run: docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu (or -gpu with an NVIDIA card). Voices can be mixed, e.g. af_heart+af_bella.',
  },
  { id: 'openai', label: 'OpenAI TTS', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini-tts', voice: 'alloy', needsKey: true },
  { id: 'custom', label: 'Other OpenAI-compatible speech server (Orpheus, Chatterbox, openedai-speech/Piper, LocalAI…)', baseUrl: '', model: 'tts-1', voice: 'alloy', needsKey: false },
];

/** Any server speaking OpenAI's /audio/speech API, e.g. Kokoro-FastAPI on your own computer. */
export class OpenAISpeechEngine extends AudioClipEngine {
  readonly name = 'openai-speech';

  constructor(private baseUrl: string, private model: string, private apiKey?: string) {
    super();
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  protected async synth(text: string, voice: string | undefined, rate: number): Promise<AudioBuffer> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/audio/speech`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: this.model, input: text, voice: voice || 'alloy', speed: rate, response_format: 'mp3' }),
      });
    } catch {
      throw new Error(`Could not reach the speech server at ${this.baseUrl}. Is it running, and does it allow requests from this site (CORS)?`);
    }
    if (!res.ok) throw new Error(`Speech server error ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
    return audioContext().decodeAudioData(await res.arrayBuffer());
  }
}
