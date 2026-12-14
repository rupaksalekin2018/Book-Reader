/// <reference lib="webworker" />
// Runs the Kokoro-82M text-to-speech model off the main thread (WebGPU when available, else WASM).
import { env } from '@huggingface/transformers';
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
let device: 'webgpu' | 'wasm' = 'wasm';

type In = { type: 'config'; localBase: string } | { type: 'load' } | { type: 'generate'; id: number; text: string; voice: string; speed: number };

/** Where this site serves its own copy of the model (see scripts/fetch-models.mjs), e.g. https://site/models/. */
let localBase = '';
let source: 'this site' | 'Hugging Face' = 'Hugging Face';
const HF_VOICES = `https://huggingface.co/${MODEL}/resolve/main/voices/`;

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
  const haveVoices = !!localBase && (await hosted(`${base}voices/af_heart.bin`));
  env.allowLocalModels = haveModel;
  env.localModelPath = localBase;
  env.allowRemoteModels = !haveModel;
  source = haveModel ? 'this site' : 'Hugging Face';
  if (haveVoices) {
    const realFetch = self.fetch.bind(self);
    self.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return realFetch(url.startsWith(HF_VOICES) ? `${base}voices/${url.slice(HF_VOICES.length)}` : input, init);
    }) as typeof fetch;
  }
}

async function load(): Promise<KokoroTTS> {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      const hasGpu = 'gpu' in navigator && !!(await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
      device = hasGpu ? 'webgpu' : 'wasm';
      await chooseSource(device === 'webgpu' ? 'onnx/model.onnx' : 'onnx/model_quantized.onnx');
      const files = new Map<string, { loaded: number; total: number }>();
      return KokoroTTS.from_pretrained(MODEL, {
        // fp32 is the recommended precision on WebGPU; q8 keeps the download small (~90 MB) on CPU.
        dtype: device === 'webgpu' ? 'fp32' : 'q8',
        device,
        progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
          if (p.status === 'progress' && p.file && p.total) {
            files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
            let loaded = 0;
            let total = 0;
            files.forEach((f) => ((loaded += f.loaded), (total += f.total)));
            postMessage({ type: 'status', state: 'loading', progress: total ? loaded / total : 0, text: `Downloading natural voice from ${source} (${Math.round(total / 1e6)} MB, first time only)` });
          }
        },
      });
    })();
    ttsPromise.then(
      () => postMessage({ type: 'status', state: 'ready', text: `Natural voice ready (${device === 'webgpu' ? 'GPU' : 'CPU'})` }),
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
    localBase = m.localBase;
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
