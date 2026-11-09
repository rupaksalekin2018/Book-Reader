import type { BookDoc } from '../model/book';
import { baseName, decodeText, normalizeDoc, type IngestInput, type Progress } from './common';
import { parsePlainText } from './txt';
import { parseMarkdown } from './md';
import { parseHtmlString } from './html';
import { rtfToText } from './rtf';

export type { IngestInput, Progress };

export const ACCEPTED_EXTENSIONS = ['.pdf', '.epub', '.docx', '.txt', '.md', '.markdown', '.html', '.htm', '.xhtml', '.pptx', '.odt', '.odp', '.rtf', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tif', '.tiff'];

export function detectFormat(name: string, type = ''): string {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  if (ext) return ext === 'markdown' ? 'md' : ext === 'htm' || ext === 'xhtml' ? 'html' : ext === 'jpeg' ? 'jpg' : ext === 'tif' ? 'tiff' : ext;
  if (type.includes('pdf')) return 'pdf';
  if (type.includes('epub')) return 'epub';
  if (type.includes('html')) return 'html';
  if (type.startsWith('image/')) return type.slice(6);
  return 'txt';
}

export interface IngestOptions {
  progress?: Progress;
  ocrLang?: string;
}

/** Parse any supported file into the common BookDoc model. */
export async function ingest(input: IngestInput, opts: IngestOptions = {}): Promise<{ doc: BookDoc; format: string }> {
  const format = detectFormat(input.name, input.type);
  const title = baseName(input.name);
  const { progress, ocrLang = 'eng' } = opts;
  let doc: BookDoc;
  switch (format) {
    case 'pdf':
      doc = await (await import('./pdf')).parsePdf(input.data, title, progress, ocrLang);
      break;
    case 'epub':
      doc = await (await import('./epub')).parseEpub(input.data, title, progress);
      break;
    case 'docx':
      doc = await (await import('./docx')).parseDocx(input.data, title);
      break;
    case 'pptx':
      doc = await (await import('./office')).parsePptx(input.data, title);
      break;
    case 'odt':
    case 'odp':
      doc = await (await import('./office')).parseOdf(input.data, title);
      break;
    case 'md':
      doc = parseMarkdown(decodeText(input.data), title);
      break;
    case 'html':
      doc = parseHtmlString(decodeText(input.data), title);
      break;
    case 'rtf':
      doc = parsePlainText(rtfToText(decodeText(input.data)), title);
      break;
    case 'png':
    case 'jpg':
    case 'webp':
    case 'bmp':
    case 'gif':
    case 'tiff': {
      progress?.('Recognising text in the image (OCR)…');
      const { ocrImage } = await import('./ocr');
      const text = await ocrImage(new Blob([input.data], { type: input.type || `image/${format}` }), ocrLang, progress);
      doc = parsePlainText(text, title);
      break;
    }
    default:
      doc = parsePlainText(decodeText(input.data), title);
  }
  return { doc: normalizeDoc(doc), format };
}

export function ingestText(text: string, title = 'Pasted text'): BookDoc {
  const looksMd = /^#{1,6}\s|\n#{1,6}\s/.test(text);
  return normalizeDoc(looksMd ? parseMarkdown(text, title) : parsePlainText(text, title));
}
