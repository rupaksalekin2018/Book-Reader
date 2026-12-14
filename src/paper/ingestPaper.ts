/**
 * Opening a scientific paper. The best route depends on what the reader has:
 *  - LaTeX source (.tex, or arXiv "Download source" .tar.gz / .gz / .zip): exact equations and code.
 *  - arXiv HTML pages (.html): maths carries its LaTeX in alttext, so equations stay exact.
 *  - Markdown with $...$ / $$...$$ maths and ``` code.
 *  - PDF: best effort — monospace lines become code, maths-like lines become equations.
 *  - Anything else: the normal importers, shown in Paper Mode.
 */
import { ingest, type IngestInput, type IngestOptions } from '../ingest';
import { baseName, decodeText, normalizeDoc } from '../ingest/common';
import { parseHtmlString } from '../ingest/html';
import { parseMarkdown } from '../ingest/md';
import type { Block, BookDoc } from '../model/book';
import { extractSources } from './archive';
import { parseLatex } from './latex';

function asPaper(doc: BookDoc, source: NonNullable<BookDoc['paper']>['source']): BookDoc {
  return { ...doc, kind: 'paper', paper: { ...doc.paper, source } };
}

/** Markdown with LaTeX maths. Maths is protected from the Markdown parser (underscores, asterisks). */
export function parsePaperMarkdown(src: string, title: string): BookDoc {
  const display: string[] = [];
  const inline: string[] = [];
  const protectedSrc = src
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m: string) => `\n\n@@MATH${display.push(m.trim()) - 1}@@\n\n`)
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `\n\n@@MATH${display.push(m.trim()) - 1}@@\n\n`)
    .replace(/(?<![\\$])\$([^$\n]+?)\$/g, (_, m: string) => `@@IM${inline.push(m) - 1}@@`)
    .replace(/\\\((.+?)\\\)/g, (_, m: string) => `@@IM${inline.push(m) - 1}@@`);
  const doc = parseMarkdown(protectedSrc, title);
  const restore = (t: string) => t.replace(/@@IM(\d+)@@/g, (_, i) => `$${inline[Number(i)]}$`).replace(/@@MATH(\d+)@@/g, (_, i) => `$${display[Number(i)]}$`);
  for (const ch of doc.chapters) {
    ch.blocks = ch.blocks.map((b): Block => {
      const only = b.text.trim().match(/^@@MATH(\d+)@@$/);
      if (only && b.type !== 'code') return { type: 'math', format: 'tex', text: display[Number(only[1])] };
      return { ...b, text: restore(b.text) };
    });
    ch.title = restore(ch.title);
  }
  doc.title = restore(doc.title);
  return doc;
}

/** arXiv HTML (LaTeXML): <math alttext="..."> carries the original LaTeX. */
export function parsePaperHtml(html: string, title: string): BookDoc {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  for (const m of Array.from(dom.querySelectorAll('math'))) {
    const tex = (m.getAttribute('alttext') ?? m.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? m.textContent ?? '').trim();
    const block = m.getAttribute('display') === 'block';
    m.replaceWith(dom.createTextNode(block ? ` @@MATH${encodeURIComponent(tex)}@@ ` : `$${tex}$`));
  }
  // Equation numbers live in a sibling cell: "(1)".
  for (const tag of Array.from(dom.querySelectorAll('.ltx_tag_equation'))) tag.textContent = ` @@EQN${(tag.textContent ?? '').replace(/[()\s]/g, '')}@@ `;
  const langs = Array.from(dom.querySelectorAll('pre')).map((pre) => (`${pre.className} ${pre.querySelector('code')?.className ?? ''}`.match(/language-([\w+#-]+)/)?.[1]));
  const doc = parseHtmlString(dom.documentElement.outerHTML, title);
  let codeIdx = 0;
  for (const ch of doc.chapters) {
    const out: Block[] = [];
    for (const b of ch.blocks) {
      if (b.type === 'code') {
        out.push({ ...b, lang: langs[codeIdx++] });
        continue;
      }
      const num = b.text.match(/@@EQN([^@]*)@@/)?.[1];
      for (const p of b.text.split(/(@@MATH[^@]*@@)/)) {
        const m = p.match(/^@@MATH([^@]*)@@$/);
        if (m) out.push({ type: 'math', format: 'tex', text: decodeURIComponent(m[1]), number: num || undefined });
        else {
          const text = p.replace(/@@EQN[^@]*@@/g, '').replace(/^[\s,]+|[\s,]+$/g, '');
          if (text) out.push({ ...b, text });
        }
      }
    }
    ch.blocks = out;
  }
  return doc;
}

export async function ingestPaper(input: IngestInput, opts: IngestOptions = {}): Promise<{ doc: BookDoc; format: string }> {
  const name = input.name.toLowerCase();
  const title = baseName(input.name.replace(/\.tar(\.gz)?$/i, ''));
  const ext = name.match(/\.(tar\.gz|tgz|gz|tar|zip|tex|ltx|md|markdown|html?|xhtml|pdf)$/)?.[1];

  if (ext === 'tex' || ext === 'ltx') return { doc: parseLatex({ [input.name]: decodeText(input.data) }, title), format: 'latex' };
  if (ext === 'tar.gz' || ext === 'tgz' || ext === 'gz' || ext === 'tar' || ext === 'zip') {
    opts.progress?.('Unpacking the source files…');
    const files = await extractSources(input.data);
    if (files && Object.keys(files).some((f) => /\.tex$/i.test(f))) {
      const doc = parseLatex(files, title);
      const arxiv = input.name.match(/(\d{4}\.\d{4,5})(v\d+)?/)?.[1];
      if (arxiv) doc.paper = { ...doc.paper, arxivId: arxiv };
      return { doc, format: 'latex' };
    }
    if (ext !== 'zip') throw new Error('No LaTeX (.tex) file found in this archive.');
  }
  if (ext === 'md' || ext === 'markdown') return { doc: asPaper(normalizeDoc(parsePaperMarkdown(decodeText(input.data), title)), 'markdown'), format: 'md' };
  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') return { doc: asPaper(normalizeDoc(parsePaperHtml(decodeText(input.data), title)), 'html'), format: 'html' };
  if (ext === 'pdf') {
    const { parsePdf } = await import('../ingest/pdf');
    const doc = await parsePdf(input.data, title, opts.progress, opts.ocrLang, { paper: true });
    return { doc: asPaper(normalizeDoc(doc), 'pdf'), format: 'pdf' };
  }
  const r = await ingest(input, opts);
  return { doc: asPaper(r.doc, 'other'), format: r.format };
}

export { PAPER_EXTENSIONS } from './extensions';
