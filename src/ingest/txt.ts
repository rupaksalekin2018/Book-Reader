import type { BookDoc } from '../model/book';
import { ChapterBuilder, looksLikeChapterHeading } from './common';

/**
 * Plain text. Paragraphs are separated by blank lines; hard-wrapped lines inside a
 * paragraph (e.g. Project Gutenberg files) are joined back together.
 */
export function parsePlainText(text: string, title: string): BookDoc {
  const b = new ChapterBuilder(1);
  const normalized = text.replace(/\r\n?/g, '\n');
  const hasBlankLines = /\n\s*\n/.test(normalized);
  const paras = hasBlankLines ? normalized.split(/\n\s*\n+/) : normalized.split('\n');
  for (const raw of paras) {
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    // A heading line can sit directly above its paragraph.
    if (lines.length > 1 && looksLikeChapterHeading(lines[0]) && lines[0].length < 60) {
      b.add({ type: 'heading', level: 1, text: lines.shift()! });
    }
    const joined = lines.join(' ').replace(/(\p{L})- (\p{Ll})/gu, '$1$2');
    if (lines.length === 1 && looksLikeChapterHeading(joined)) b.add({ type: 'heading', level: 1, text: joined });
    else b.add({ type: 'paragraph', text: joined });
  }
  return { title, chapters: b.chapters };
}
