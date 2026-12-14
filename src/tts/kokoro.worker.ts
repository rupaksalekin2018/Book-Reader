/// <reference lib="webworker" />
// Runs the Kokoro-82M text-to-speech model off the main thread (WebGPU when available, else WASM).
import { AutoTokenizer, env, StyleTextToSpeech2Model } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
// Serve ONNX Runtime's loader and WASM from this site instead of the jsDelivr CDN.
import ortMjsUrl from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';
import ortWasmUrl from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';

// Use every CPU core when the page is cross-origin isolated (default is half of them).
const wasm = env.backends.onnx.wasm;
if (wasm) wasm.wasmPaths = { mjs: new URL(ortMjsUrl, self.location.href).href, wasm: new URL(ortWasmUrl, self.location.href).href };
if (wasm && self.crossOriginIsolated) wasm.numThreads = Math.max(1, Math.min(8, navigator.hardwareConcurrency || 4));

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let ttsPromise: Promise<KokoroTTS> | null = null;
let modelLabel = '';

/**
 * small: the smallest Kokoro file (model_q8f16.onnx, 86 MB) on the CPU, everywhere. Downloaded first by default.
 * full:  the full-precision model (326 MB) on the GPU when there is one (else the 92 MB CPU model).
 */
export type Quality = 'small' | 'full';
let quality: Quality = 'small';

type In = { type: 'config'; localBase?: string; quality?: Quality } | { type: 'load' } | { type: 'generate'; id: number; text: string; voice: string; speed: number };

/** Where this site serves its own copy of the model (see scripts/fetch-models.mjs), e.g. https://site/models/. */
let localBase = '';
let source: 'this site' | 'Hugging Face' = 'Hugging Face';
const HF_VOICES = `https://huggingface.co/${MODEL}/resolve/main/voices/`;
let voicesRedirected = false;

/** True if the file is really there (a missing file can come back as the app's index.html). */
async function hosted(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

/**
 * Prefer the copy of the model hosted with the app; fall back to Hugging Face for anything missing.
 * kokoro-js fetches voices from a fixed Hugging Face URL, so those requests are redirected here.
 */
async function chooseSource(modelFile: string) {
  const base = `${localBase}${MODEL}/`;
  const haveModel = !!localBase && (await hosted(`${base}${modelFile}`));
  env.allowLocalModels = haveModel;
  env.localModelPath = localBase;
  env.allowRemoteModels = !haveModel;
  source = haveModel ? 'this site' : 'Hugging Face';
  if (voicesRedirected || !localBase || !(await hosted(`${base}voices/af_heart.bin`))) return;
  voicesRedirected = true;
  const realFetch = self.fetch.bind(self);
  self.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return realFetch(url.startsWith(HF_VOICES) ? `${base}voices/${url.slice(HF_VOICES.length)}` : input, init);
  }) as typeof fetch;
}

function progressCallback() {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status === 'progress' && p.file && p.total) {
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
      let loaded = 0;
      let total = 0;
      files.forEach((f) => ((loaded += f.loaded), (total += f.total)));
      postMessage({ type: 'status', state: 'loading', progress: total ? loaded / total : 0, text: `Downloading natural voice from ${source} (${Math.round(total / 1e6)} MB, first time only)` });
    }
  };
}

/** Load a specific model file (e.g. "model_q8f16") — transformers.js has no dtype name for every variant. */
async function loadFile(fileName: string, dev: 'webgpu' | 'wasm'): Promise<KokoroTTS> {
  await chooseSource(`onnx/${fileName}.onnx`);
  const progress_callback = progressCallback();
  const [model, tokenizer] = await Promise.all([
    StyleTextToSpeech2Model.from_pretrained(MODEL, { dtype: 'fp32', device: dev, model_file_name: fileName, progress_callback }),
    AutoTokenizer.from_pretrained(MODEL, { progress_callback }),
  ]);
  return new KokoroTTS(model as never, tokenizer);
}

async function load(): Promise<KokoroTTS> {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      if (quality === 'full') {
        const hasGpu = 'gpu' in navigator && !!(await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
        if (hasGpu) {
          try {
            modelLabel = 'full quality, GPU';
            return await loadFile('model', 'webgpu');
          } catch {
            /* fall through to the CPU model */
          }
        }
        modelLabel = 'CPU';
        return loadFile('model_quantized', 'wasm');
      }
      // Smallest download first: 86 MB. If this variant can't run here, use the 92 MB 8-bit model.
      try {
        modelLabel = 'small 86 MB model, CPU';
        return await loadFile('model_q8f16', 'wasm');
      } catch (e) {
        console.warn('Small Kokoro model failed, using the 92 MB one:', e);
        modelLabel = '92 MB model, CPU';
        return loadFile('model_quantized', 'wasm');
      }
    })();
    ttsPromise.then(
      () => postMessage({ type: 'status', state: 'ready', text: `Natural voice ready (${modelLabel})` }),
      (e) => {
        ttsPromise = null;
        postMessage({ type: 'status', state: 'error', text: String(e?.message ?? e) });
      },
    );
  }
  return ttsPromise;
}

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  if (m.type === 'config') {
    if (m.localBase) localBase = m.localBase;
    if (m.quality && m.quality !== quality) {
      quality = m.quality;
      ttsPromise = null; // the next request loads the other model
    }
    return;
  }
  if (m.type === 'load') {
    load().catch(() => {});
    return;
  }
  try {
    const tts = await load();
    const audio = await tts.generate(m.text, { voice: m.voice as never, speed: m.speed });
    const samples = audio.audio as Float32Array;
    postMessage({ type: 'audio', id: m.id, samples, sampleRate: audio.sampling_rate }, { transfer: [samples.buffer] });
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String((err as Error)?.message ?? err) });
  }
};
