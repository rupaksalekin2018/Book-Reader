import type { Block, BookDoc, Chapter } from '../model/book';
import type { Progress } from './common';
import { MATH_CHAR_RE } from '../paper/mathSpeech';
import { ocrImage } from './ocr';

interface Line {
  text: string;
  x: number;
  y: number;
  h: number;
  w: number;
  /** Set in a monospace font (code). */
  mono?: boolean;
}

const MONO_FONT = /mono|courier|consol|menlo|typewriter|cmtt|inconsolata|sourcecode|firacode|lmtt|nimbusmon/i;

/** Is this line a displayed equation? Returns its "(n)" number if it has one. */
export function mathLine(text: string): { math: boolean; body: string; number?: string } {
  const m = text.match(/^(.*?\S)\s*\((\d+[a-z]?)\)$/);
  const body = m ? m[1] : text;
  const chars = body.replace(/\s/g, '');
  if (chars.length < 3 || body.length > 160) return { math: false, body };
  const symbols = (body.match(new RegExp(MATH_CHAR_RE.source, 'gu')) ?? []).length + (body.match(/[=+−×/^_|<>]/g) ?? []).length;
  const words = (body.match(/\b[a-zA-Z]{4,}\b/g) ?? []).length;
  const math = (!!m && /[=≤≥<>≈∝]/.test(body) && words <= 4) || (symbols / chars.length > 0.18 && words <= 3 && /[=≤≥<>≈∝∑∫]/.test(body));
  return { math, body, number: m?.[2] };
}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function itemsToLines(items: { str: string; transform: number[]; height: number; width: number; hasEOL?: boolean; fontName?: string }[], styles: Record<string, { fontFamily?: string }> = {}): Line[] {
  const isMono = (f?: string) => !!f && (styles[f]?.fontFamily === 'monospace' || MONO_FONT.test(f) || MONO_FONT.test(styles[f]?.fontFamily ?? ''));
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const it of items) {
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.height || it.transform[3] || 10);
    if (!cur || Math.abs(cur.y - y) > Math.max(cur.h, h) * 0.5) {
      if (cur && cur.text.trim()) lines.push(cur);
      cur = { text: it.str, x, y, h, w: it.width, mono: it.str.trim() ? isMono(it.fontName) : undefined };
    } else {
      const gap = x - (cur.x + cur.w);
      const needsSpace = gap > h * 0.15 && !cur.text.endsWith(' ') && !it.str.startsWith(' ');
      cur.text += (needsSpace ? ' ' : '') + it.str;
      if (it.str.trim()) cur.mono = (cur.mono ?? true) && isMono(it.fontName);
      cur.w = Math.max(cur.w, x + it.width - cur.x);
      cur.h = Math.max(cur.h, h);
    }
    if (it.hasEOL && cur) {
      if (cur.text.trim()) lines.push(cur);
      cur = null;
    }
  }
  if (cur && cur.text.trim()) lines.push(cur);
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
}

const norm = (s: string) => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();

export async function parsePdf(data: ArrayBuffer, title: string, progress?: Progress, ocrLang = 'eng', opts: { paper?: boolean } = {}): Promise<BookDoc> {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const meta = await pdf.getMetadata().catch(() => null);
  const info = (meta?.info ?? {}) as { Title?: string; Author?: string };

  const pages: Line[][] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    progress?.(`Reading page ${p} of ${pdf.numPages}`, p / pdf.numPages);
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    let lines = itemsToLines(
      tc.items.filter((i): i is typeof i & { str: string; transform: number[]; height: number; width: number; fontName: string } => 'str' in i),
      tc.styles as Record<string, { fontFamily?: string }>,
    );
    const chars = lines.reduce((n, l) => n + l.text.length, 0);
    if (chars < 20 && typeof document !== 'undefined') {
      // Scanned page: render it and run OCR.
      progress?.(`OCR page ${p} of ${pdf.numPages} (scanned)`, p / pdf.numPages);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      const text = await ocrImage(canvas, ocrLang, progress);
      lines = [];
      const paras = text.split(/\n\s*\n/);
      let y = 10000;
      for (const para of paras) {
        const t = para.replace(/-\n(\p{Ll})/gu, '$1').replace(/\s*\n\s*/g, ' ').trim();
        if (!t) continue;
        lines.push({ text: t, x: 0, y, h: 10, w: 500 });
        y -= 40; // big gap = paragraph break
      }
    }
    pages.push(lines);
    page.cleanup();
  }

  // Remove running headers/footers and bare page numbers.
  const edgeCounts = new Map<string, number>();
  for (const lines of pages) {
    for (const l of [...lines.slice(0, 2), ...lines.slice(-2)]) edgeCounts.set(norm(l.text), (edgeCounts.get(norm(l.text)) ?? 0) + 1);
  }
  const repeated = (l: Line) => pages.length >= 3 && (edgeCounts.get(norm(l.text)) ?? 0) >= Math.max(3, pages.length * 0.3);
  for (let i = 0; i < pages.length; i++) {
    const lines = pages[i];
    pages[i] = lines.filter((l, idx) => {
      const edge = idx < 2 || idx >= lines.length - 2;
      if (edge && /^[\divxlc\s\-–—.|/]+$/i.test(l.text) && l.text.length < 12) return false;
      if (edge && repeated(l)) return false;
      return true;
    });
  }

  const allLines = pages.flat();
  const bodyH = median(allLines.map((l) => l.h)) || 10;
  const blocks: Block[] = [];
  let para = '';
  let code: string[] = [];
  let codeMinX = Infinity;
  const flushCode = () => {
    if (code.length) blocks.push({ type: 'code', text: code.join('\n').replace(/\s+$/, '') });
    code = [];
    codeMinX = Infinity;
  };
  const flush = () => {
    flushCode();
    if (para.trim()) blocks.push({ type: 'paragraph', text: para.trim() });
    para = '';
  };
  const append = (t: string) => {
    if (!para) para = t;
    else if (/[\p{L}]-$/u.test(para) && /^\p{Ll}/u.test(t)) para = para.slice(0, -1) + t;
    else para += ' ' + t;
  };

  for (const lines of pages) {
    const gaps: number[] = [];
    for (let i = 1; i < lines.length; i++) {
      const g = lines[i - 1].y - lines[i].y;
      if (g > 0) gaps.push(g);
    }
    const lineGap = median(gaps) || bodyH * 1.2;
    const minX = Math.min(...lines.map((l) => l.x));
    const maxRight = Math.max(...lines.map((l) => l.x + l.w));
    lines.forEach((l, i) => {
      const isHeading = l.h > bodyH * 1.3 && l.text.length < 90;
      if (isHeading) {
        flush();
        const prev = blocks[blocks.length - 1];
        if (prev?.type === 'heading' && i > 0 && lines[i - 1].h > bodyH * 1.3) prev.text += ' ' + l.text;
        else blocks.push({ type: 'heading', level: l.h > bodyH * 1.8 ? 1 : 2, text: l.text });
        return;
      }
      if (opts.paper) {
        if (l.mono) {
          if (para.trim()) {
            blocks.push({ type: 'paragraph', text: para.trim() });
            para = '';
          }
          // Keep indentation: estimate leading spaces from the x offset.
          codeMinX = Math.min(codeMinX, l.x);
          const indent = Math.max(0, Math.round((l.x - codeMinX) / (l.h * 0.6)));
          code.push(' '.repeat(indent) + l.text);
          return;
        }
        flushCode();
        const eq = mathLine(l.text);
        if (eq.math) {
          flush();
          blocks.push({ type: 'math', format: 'text', text: eq.body, number: eq.number });
          return;
        }
      }
      if (i > 0) {
        const prev = lines[i - 1];
        const gap = prev.y - l.y;
        const prevShort = prev.x + prev.w < maxRight - bodyH * 3;
        const indented = l.x > minX + bodyH * 0.8;
        const endsSentence = /[.!?:"”’)]$/.test(prev.text);
        if (gap > lineGap * 1.45 || gap < 0 || (indented && endsSentence) || (prevShort && endsSentence)) flush();
      }
      append(l.text);
    });
    // Keep a sentence that runs over onto the next page in one paragraph.
    if (/[.!?"”’)]$/.test(para.trim())) flush();
  }
  flush();

  // Chapters: split at headings, or every 10 pages if the PDF has none.
  const chapters: Chapter[] = [];
  const headings = blocks.filter((b) => b.type === 'heading');
  if (headings.length >= 2) {
    for (const b of blocks) {
      if (b.type === 'heading' && (b.level === 1 || headings.every((h) => h.level !== 1))) chapters.push({ title: b.text, blocks: [] });
      if (!chapters.length) chapters.push({ title: 'Start', blocks: [] });
      chapters[chapters.length - 1].blocks.push(b);
    }
  } else {
    const per = Math.max(20, Math.ceil(blocks.length / Math.max(1, Math.ceil(pdf.numPages / 10))));
    for (let i = 0; i < blocks.length; i += per) chapters.push({ title: `Part ${chapters.length + 1}`, blocks: blocks.slice(i, i + per) });
  }
  await pdf.loadingTask.destroy();
  return { title: info.Title?.trim() || title, author: info.Author?.trim() || undefined, chapters };
}
