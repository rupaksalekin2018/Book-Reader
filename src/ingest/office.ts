import JSZip from 'jszip';
import type { BookDoc, Chapter } from '../model/book';
import { ChapterBuilder } from './common';

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const byLocal = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name));

/** PowerPoint: one chapter per slide, one block per text paragraph. Speaker notes included. */
export async function parsePptx(data: ArrayBuffer, title: string): Promise<BookDoc> {
  const zip = await JSZip.loadAsync(data);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));
  const chapters: Chapter[] = [];
  for (const f of slideFiles) {
    const n = Number(f.match(/(\d+)\.xml$/)![1]);
    const doc = xml(await zip.file(f)!.async('string'));
    const paras = byLocal(doc, 'p').map((p) => byLocal(p, 't').map((t) => t.textContent ?? '').join('')).filter((t) => t.trim());
    const notesXml = await zip.file(`ppt/notesSlides/notesSlide${n}.xml`)?.async('string');
    const notes = notesXml ? byLocal(xml(notesXml), 'p').map((p) => byLocal(p, 't').map((t) => t.textContent ?? '').join('')).filter((t) => t.trim() && !/^\d+$/.test(t.trim())) : [];
    if (!paras.length && !notes.length) continue;
    const [first, ...rest] = paras;
    chapters.push({
      title: `Slide ${n}${first ? `: ${first.slice(0, 60)}` : ''}`,
      blocks: [
        ...(first ? [{ type: 'heading' as const, level: 2, text: first }] : []),
        ...rest.map((text) => ({ type: 'paragraph' as const, text })),
        ...notes.map((text) => ({ type: 'quote' as const, text })),
      ],
    });
  }
  return { title, chapters };
}

/** OpenDocument text (ODT) and presentations (ODP). */
export async function parseOdf(data: ArrayBuffer, title: string): Promise<BookDoc> {
  const zip = await JSZip.loadAsync(data);
  const content = await zip.file('content.xml')?.async('string');
  if (!content) throw new Error('Not a valid OpenDocument file');
  const doc = xml(content);
  const pages = byLocal(doc, 'page');
  if (pages.length) {
    const chapters: Chapter[] = pages.map((pg, i) => ({
      title: pg.getAttribute('draw:name') || `Slide ${i + 1}`,
      blocks: byLocal(pg, 'p').map((p) => ({ type: 'paragraph' as const, text: p.textContent ?? '' })),
    }));
    return { title, chapters };
  }
  const b = new ChapterBuilder(1);
  const body = byLocal(doc, 'text')[0] ?? doc.documentElement;
  const walk = (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (c.localName === 'h') b.add({ type: 'heading', level: Number(c.getAttribute('text:outline-level') ?? 1), text: c.textContent ?? '' });
      else if (c.localName === 'p') b.add({ type: 'paragraph', text: c.textContent ?? '' });
      else if (c.localName === 'list-item') walkList(c);
      else walk(c);
    }
  };
  const walkList = (el: Element) => {
    for (const p of byLocal(el, 'p')) b.add({ type: 'list', text: p.textContent ?? '' });
  };
  walk(body);
  return { title, chapters: b.chapters };
}
