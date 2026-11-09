import type { Progress } from './common';

type TWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;
let workerPromise: Promise<TWorker> | null = null;
let workerLang = '';

/** Lazily creates one shared Tesseract worker (language data is fetched from the CDN once, then cached). */
async function getWorker(lang: string, progress?: Progress): Promise<TWorker> {
  if (workerPromise && workerLang === lang) return workerPromise;
  if (workerPromise) (await workerPromise).terminate();
  workerLang = lang;
  const { createWorker } = await import('tesseract.js');
  workerPromise = createWorker(lang, 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status && m.status.startsWith('loading')) progress?.(`OCR: ${m.status}`, m.progress);
    },
  });
  return workerPromise;
}

/** Recognise text in an image (canvas, blob, data URL). Returns paragraphs separated by blank lines. */
export async function ocrImage(image: HTMLCanvasElement | Blob | string, lang = 'eng', progress?: Progress): Promise<string> {
  const w = await getWorker(lang, progress);
  const { data } = await w.recognize(image as never);
  return data.text ?? '';
}
