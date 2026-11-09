/// <reference lib="webworker" />
// Runs the Kokoro-82M text-to-speech model off the main thread (WebGPU when available, else WASM).
import { env } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';

// Use every CPU core when the page is cross-origin isolated (default is half of them).
const wasm = env.backends.onnx.wasm;
if (wasm && self.crossOriginIsolated) wasm.numThreads = Math.max(1, Math.min(8, navigator.hardwareConcurrency || 4));

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let ttsPromise: Promise<KokoroTTS> | null = null;
let device: 'webgpu' | 'wasm' = 'wasm';

type In = { type: 'load' } | { type: 'generate'; id: number; text: string; voice: string; speed: number };

async function load(): Promise<KokoroTTS> {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      const hasGpu = 'gpu' in navigator && !!(await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
      device = hasGpu ? 'webgpu' : 'wasm';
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
            postMessage({ type: 'status', state: 'loading', progress: total ? loaded / total : 0, text: `Downloading natural voice (${Math.round(total / 1e6)} MB, first time only)` });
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
