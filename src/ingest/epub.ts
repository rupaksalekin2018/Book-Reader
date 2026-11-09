import JSZip from 'jszip';
import type { BookDoc, Chapter } from '../model/book';
import { ChapterBuilder, type Progress } from './common';
import { htmlToBlocks } from './html';

function resolvePath(base: string, rel: string): string {
  const parts = (base.includes('/') ? base.slice(0, base.lastIndexOf('/') + 1) : '').concat(decodeURIComponent(rel.split('#')[0])).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.' && p !== '') out.push(p);
  }
  return out.join('/');
}

export async function parseEpub(data: ArrayBuffer, fallbackTitle: string, progress?: Progress): Promise<BookDoc> {
  const zip = await JSZip.loadAsync(data);
  const container = await zip.file('META-INF/container.xml')?.async('string');
  if (!container) throw new Error('Not a valid EPUB (missing META-INF/container.xml)');
  const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
  const opfPath = xml(container).querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath) throw new Error('EPUB has no package file');
  const opf = xml((await zip.file(opfPath)?.async('string')) ?? '');

  const meta = (tag: string) => opf.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim();
  const manifest = new Map<string, { href: string; type: string }>();
  for (const it of Array.from(opf.getElementsByTagNameNS('*', 'item'))) {
    manifest.set(it.getAttribute('id') ?? '', { href: it.getAttribute('href') ?? '', type: it.getAttribute('media-type') ?? '' });
  }
  const spine = Array.from(opf.getElementsByTagNameNS('*', 'itemref')).map((r) => r.getAttribute('idref') ?? '');

  const chapters: Chapter[] = [];
  for (let i = 0; i < spine.length; i++) {
    const item = manifest.get(spine[i]);
    if (!item || !/html|xml/.test(item.type)) continue;
    progress?.(`Reading chapter ${i + 1} of ${spine.length}`, i / spine.length);
    const path = resolvePath(opfPath, item.href);
    const html = await zip.file(path)?.async('string');
    if (!html) continue;
    let doc = new DOMParser().parseFromString(html, 'application/xhtml+xml');
    if (doc.getElementsByTagName('parsererror').length) doc = new DOMParser().parseFromString(html, 'text/html');
    const b = new ChapterBuilder(0); // one chapter per spine item
    b.newChapter('');
    htmlToBlocks(doc.body ?? doc.documentElement, b);
    const blocks = b.chapters.flatMap((c) => c.blocks);
    if (!blocks.length) continue;
    const heading = blocks.find((x) => x.type === 'heading');
    chapters.push({ title: heading?.text ?? doc.title ?? `Section ${chapters.length + 1}`, blocks });
  }
  return { title: meta('title') || fallbackTitle, author: meta('creator'), lang: meta('language'), chapters };
}
