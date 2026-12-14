import { AudioClipEngine, audioContext } from './audioClip';
import type { VoiceStatus } from './engine';

/** A curated set of the best Kokoro voices (grades from the model card). */
export const KOKORO_VOICES: { id: string; label: string }[] = [
  { id: 'af_heart', label: '❤️ Heart (US, female, warmest)' },
  { id: 'af_bella', label: 'Bella (US, female, lively)' },
  { id: 'af_nicole', label: 'Nicole (US, female, soft/whisper)' },
  { id: 'af_sarah', label: 'Sarah (US, female)' },
  { id: 'af_aoede', label: 'Aoede (US, female)' },
  { id: 'af_kore', label: 'Kore (US, female)' },
  { id: 'am_michael', label: 'Michael (US, male, calm teacher)' },
  { id: 'am_fenrir', label: 'Fenrir (US, male)' },
  { id: 'am_puck', label: 'Puck (US, male, playful)' },
  { id: 'bf_emma', label: 'Emma (UK, female)' },
  { id: 'bf_isabella', label: 'Isabella (UK, female)' },
  { id: 'bm_george', label: 'George (UK, male)' },
  { id: 'bm_fable', label: 'Fable (UK, male, storyteller)' },
];

type Out =
  | { type: 'status'; state: VoiceStatus['state']; text: string; progress?: number }
  | { type: 'audio'; id: number; samples: Float32Array; sampleRate: number }
  | { type: 'error'; id: number; message: string };

let worker: Worker | null = null;
const pending = new Map<number, { resolve: (b: AudioBuffer) => void; reject: (e: Error) => void }>();
const statusListeners = new Set<(s: VoiceStatus) => void>();
let lastStatus: VoiceStatus | null = null;
let nextId = 1;
export type KokoroQuality = 'small' | 'full';
let quality: KokoroQuality = 'small';

/** small = 86 MB model on the CPU (default, downloads first); full = 326 MB model on the GPU. */
export function setKokoroQuality(q: KokoroQuality) {
  if (q === quality) return;
  quality = q;
  worker?.postMessage({ type: 'config', quality: q });
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' });
    // Model files hosted with the app (scripts/fetch-models.mjs puts them in public/models/).
    worker.postMessage({ type: 'config', localBase: new URL('models/', document.baseURI).href, quality });
    worker.onmessage = (e: MessageEvent<Out>) => {
      const m = e.data;
      if (m.type === 'status') {
        lastStatus = { state: m.state, text: m.text, progress: m.progress };
        statusListeners.forEach((l) => l(lastStatus!));
        if (m.state === 'error') pending.forEach((p) => p.reject(new Error(m.text)));
        return;
      }
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.type === 'error') return p.reject(new Error(m.message));
      const buf = audioContext().createBuffer(1, m.samples.length, m.sampleRate);
      buf.copyToChannel(m.samples as Float32Array<ArrayBuffer>, 0);
      p.resolve(buf);
    };
    worker.onerror = (e) => {
      const err = new Error(e.message || 'The natural voice could not start in this browser.');
      pending.forEach((p) => p.reject(err));
      pending.clear();
    };
  }
  return worker;
}

export function onKokoroStatus(fn: (s: VoiceStatus) => void) {
  statusListeners.add(fn);
  if (lastStatus) fn(lastStatus);
  return () => {
    statusListeners.delete(fn);
  };
}

/** Start downloading the model early (e.g. when the user picks this voice). */
export function preloadKokoro(q: KokoroQuality = quality) {
  setKokoroQuality(q);
  getWorker().postMessage({ type: 'load' });
}

/**
 * Kokoro-82M: a small open-source (Apache-2.0) neural voice that sounds close to a
 * human narrator. Runs fully in the browser; nothing is sent to a server.
 * kokoro-js speaks English (US and UK voices); other languages use the browser voice.
 */
export class KokoroEngine extends AudioClipEngine {
  readonly name = 'kokoro';
  protected languages = ['en'];

  constructor(q: KokoroQuality = 'small') {
    super();
    setKokoroQuality(q);
  }

  protected synth(text: string, voice: string | undefined, rate: number): Promise<AudioBuffer> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      getWorker().postMessage({ type: 'generate', id, text, voice: voice || 'af_heart', speed: Math.min(2, Math.max(0.5, rate)) });
    });
  }
}
