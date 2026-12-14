// Downloads the Kokoro-82M voice model from Hugging Face into public/models/, so the app can
// serve it from its own site (no Hugging Face needed at runtime, works on locked-down networks).
//
//   npm run models             # small model (86 MB, downloaded first) + 92 MB fallback + 13 voices
//   npm run models -- --full   # also the full-quality GPU model (326 MB)
//
// Files already downloaded (with the right size) are skipped.
import { createWriteStream, existsSync, mkdirSync, statSync, copyFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const REPO = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const REVISION = '1939ad2a8e416c0acfeecc08a694d14ef25f2231';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'models', REPO);
const full = process.argv.includes('--full');

/** Voices offered in the app (src/tts/kokoro.ts). */
const VOICES = ['af_heart', 'af_bella', 'af_nicole', 'af_sarah', 'af_aoede', 'af_kore', 'am_michael', 'am_fenrir', 'am_puck', 'bf_emma', 'bf_isabella', 'bm_george', 'bm_fable'];

// Smallest first: the app loads model_q8f16 (86 MB) by default; model_quantized (92 MB) is its fallback.
const files = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_q8f16.onnx', 'onnx/model_quantized.onnx', ...(full ? ['onnx/model.onnx'] : [])];

async function remoteSizes() {
  const res = await fetch(`https://huggingface.co/api/models/${REPO}/tree/${REVISION}?recursive=true`);
  if (!res.ok) throw new Error(`Hugging Face API ${res.status}`);
  return new Map((await res.json()).filter((f) => f.type === 'file').map((f) => [f.path, f.size]));
}

async function download(path, size) {
  const dest = join(out, path);
  if (existsSync(dest) && (!size || statSync(dest).size === size)) return console.log(`✓ ${path} (already here)`);
  mkdirSync(dirname(dest), { recursive: true });
  const url = `https://huggingface.co/${REPO}/resolve/${REVISION}/${path}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const tmp = `${dest}.part`;
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
      if (size && statSync(tmp).size !== size) throw new Error(`size ${statSync(tmp).size} != ${size}`);
      renameSync(tmp, dest);
      return console.log(`↓ ${path} (${(statSync(dest).size / 1e6).toFixed(1)} MB)`);
    } catch (e) {
      console.warn(`  ${path}: attempt ${attempt} failed (${e.message})`);
      if (attempt === 3) throw e;
    }
  }
}

const sizes = await remoteSizes();
for (const f of files) await download(f, sizes.get(f));

// Voice style files ship inside the kokoro-js package; copy them instead of downloading.
const voiceSrc = join(root, 'node_modules', 'kokoro-js', 'voices');
mkdirSync(join(out, 'voices'), { recursive: true });
for (const v of VOICES) {
  const src = join(voiceSrc, `${v}.bin`);
  if (existsSync(src)) copyFileSync(src, join(out, 'voices', `${v}.bin`));
  else await download(`voices/${v}.bin`, sizes.get(`voices/${v}.bin`));
}
console.log(`✓ ${VOICES.length} voices\nModel ready in ${out}`);
