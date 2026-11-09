import type { BookDoc, Chapter } from '../model/book';
import { ChapterBuilder } from './common';

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'NAV', 'FOOTER', 'HEADER', 'ASIDE', 'FORM', 'BUTTON', 'svg', 'SVG', 'IFRAME', 'TEMPLATE', 'HEAD']);
const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'DT', 'DD', 'FIGCAPTION', 'TD', 'TH', 'CAPTION']);

function hasBlockChild(el: Element): boolean {
  for (const c of Array.from(el.children)) if (BLOCK_TAGS.has(c.tagName.toUpperCase()) || c.tagName.toUpperCase() === 'DIV') return true;
  return false;
}

/** Walks an HTML document and emits blocks into the builder. */
export function htmlToBlocks(root: Element | Document, b: ChapterBuilder) {
  const visit = (el: Element) => {
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag) || SKIP.has(el.tagName)) return;
    if (/^H[1-6]$/.test(tag)) {
      b.add({ type: 'heading', level: Number(tag[1]), text: el.textContent ?? '' });
      return;
    }
    if (tag === 'PRE') return b.add({ type: 'code', text: el.textContent ?? '' });
    if (tag === 'BLOCKQUOTE' && !hasBlockChild(el)) return b.add({ type: 'quote', text: el.textContent ?? '' });
    if (tag === 'LI' && !hasBlockChild(el)) return b.add({ type: 'list', text: el.textContent ?? '' });
    if (tag === 'TR') {
      const cells = Array.from(el.children).map((c) => (c.textContent ?? '').trim()).filter(Boolean);
      if (cells.length) b.add({ type: 'paragraph', text: cells.join(', ') });
      return;
    }
    if ((BLOCK_TAGS.has(tag) || tag === 'DIV' || tag === 'SECTION' || tag === 'BODY' || tag === 'ARTICLE' || tag === 'MAIN') && !hasBlockChild(el)) {
      const t = el.textContent ?? '';
      if (t.trim()) b.add({ type: tag === 'BLOCKQUOTE' ? 'quote' : 'paragraph', text: t });
      return;
    }
    // Mixed content: text directly inside a container next to block children.
    let loose = '';
    const flush = () => {
      if (loose.trim()) b.add({ type: 'paragraph', text: loose });
      loose = '';
    };
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3) loose += node.textContent;
      else if (node.nodeType === 1) {
        const ce = node as Element;
        const ct = ce.tagName.toUpperCase();
        if (BLOCK_TAGS.has(ct) || ['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'UL', 'OL', 'DL', 'TABLE', 'TBODY', 'THEAD', 'TR', 'BLOCKQUOTE', 'PRE', 'FIGURE', 'BODY', 'CENTER'].includes(ct) || SKIP.has(ct)) {
          flush();
          visit(ce);
        } else if (ct === 'BR') loose += ' ';
        else loose += ce.textContent ?? '';
      }
    }
    flush();
  };
  const start = root instanceof Document ? root.body ?? root.documentElement : root;
  if (start) visit(start);
}

export function parseHtmlString(html: string, title: string): BookDoc {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const main = doc.querySelector('article, main, [role=main]') ?? doc.body;
  const b = new ChapterBuilder(2);
  htmlToBlocks(main ?? doc, b);
  return { title: doc.title?.trim() || title, lang: doc.documentElement.lang || undefined, chapters: b.chapters as Chapter[] };
}
