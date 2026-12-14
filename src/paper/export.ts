/**
 * Export a paper with everything the reader made: their notes, highlights (quotes), AI
 * explanations, and the paper itself with its equations and code.
 *
 *  notes.md        notes grouped by section (Obsidian/Notion friendly, maths as $...$)
 *  paper.md        the whole paper as Markdown with LaTeX maths and fenced code
 *  paper.html      a printable page (equations as MathML, no internet needed) → "Save as PDF"
 *  notes.json      full backup (paper + notes), can be re-imported later
 *  flashcards.csv  quote/equation → note (Anki, Quizlet)
 *  reference.bib   BibTeX entry for the paper
 */
import JSZip from 'jszip';
import type { UserNote } from '../db';
import { flatten, type Block, type BookDoc, type FlatBlock } from '../model/book';
import { plainText, splitParts } from './parts';
import { escapeHtml, renderTex } from './render';

export interface ExportData {
  doc: BookDoc;
  notes: UserNote[];
}

const LABELS: Record<string, string> = { idea: '💡 Idea', question: '❓ Question', important: '⭐ Important', todo: '✅ To do' };

function sectionOf(blocks: FlatBlock[], doc: BookDoc, index: number): string {
  if (index < 0) return 'Whole paper';
  const b = blocks[index];
  return b ? doc.chapters[b.chapterIndex]?.title || 'Untitled section' : 'Untitled section';
}

function quoteMarkdown(n: UserNote): string {
  if (!n.quote) return '';
  if (n.quoteKind === 'math') return `$$\n${n.quote}\n$$\n\n`;
  if (n.quoteKind === 'code') return `\`\`\`\n${n.quote}\n\`\`\`\n\n`;
  return `${n.quote
    .split('\n')
    .map((l) => `> ${plainText(l)}`)
    .join('\n')}\n\n`;
}

export function blockToMarkdown(b: Block): string {
  switch (b.type) {
    case 'heading':
      return `${'#'.repeat(Math.min(6, (b.level ?? 1) + 1))} ${plainText(b.text)}`;
    case 'list':
      return `- ${plainText(b.text)}`;
    case 'quote':
      return `> ${plainText(b.text)}`;
    case 'math':
      return b.format === 'text' ? `> **Equation${b.number ? ` (${b.number})` : ''}:** ${b.text}` : `$$\n${b.text}${b.number ? ` \\tag{${b.number}}` : ''}\n$$`;
    case 'code':
      return `\`\`\`${b.lang && b.lang !== 'table' ? b.lang : ''}\n${b.text}\n\`\`\``;
    default:
      return plainText(b.text);
  }
}

export function frontMatter(doc: BookDoc): string {
  const p = doc.paper ?? {};
  const lines = [`# ${doc.title}`, ''];
  if (p.authors?.length) lines.push(`**Authors:** ${p.authors.join(', ')}  `);
  if (p.year) lines.push(`**Year:** ${p.year}  `);
  if (p.arxivId) lines.push(`**arXiv:** [${p.arxivId}](https://arxiv.org/abs/${p.arxivId})  `);
  lines.push(`**Exported:** ${new Date().toISOString().slice(0, 10)} from Read With Me`, '');
  return lines.join('\n');
}

/** Notes grouped by section, in reading order. */
export function notesMarkdown({ doc, notes }: ExportData): string {
  const blocks = flatten(doc);
  const out = [frontMatter(doc)];
  const summary = notes.find((n) => n.block === -1 && n.kind === 'note');
  if (summary?.text.trim()) out.push('## My summary', '', summary.text.trim(), '');
  const rest = notes.filter((n) => n !== summary).sort((a, b) => a.block - b.block || a.createdAt - b.createdAt);
  if (!rest.length) out.push('_No notes yet._', '');
  let section = '';
  for (const n of rest) {
    const s = sectionOf(blocks, doc, n.block);
    if (s !== section) {
      out.push(`## ${plainText(s)}`, '');
      section = s;
    }
    const head = n.kind === 'ai' ? '### 🧑‍🏫 AI explanation' : `### ${n.label ? LABELS[n.label] : '📝 Note'}`;
    out.push(head, '', quoteMarkdown(n) + n.text.trim(), '');
  }
  const eqs = blocks.filter((b) => b.type === 'math' && b.format !== 'text');
  if (eqs.length) {
    out.push('## All equations', '');
    for (const e of eqs) out.push(`${e.number ? `**(${e.number})**` : ''}`, '', `$$\n${e.text}\n$$`, '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** The whole paper as Markdown (with the reader's notes as call-outs after their block). */
export function paperMarkdown({ doc, notes }: ExportData, withNotes = true): string {
  const blocks = flatten(doc);
  const byBlock = new Map<number, UserNote[]>();
  for (const n of notes) byBlock.set(n.block, [...(byBlock.get(n.block) ?? []), n]);
  const out = [frontMatter(doc)];
  for (const b of blocks) {
    out.push(blockToMarkdown(b), '');
    if (withNotes)
      for (const n of byBlock.get(b.index) ?? []) {
        const tag = n.kind === 'ai' ? '🧑‍🏫 AI explanation' : n.label ? LABELS[n.label] : '📝 My note';
        out.push(`> [!note] ${tag}`, ...`${n.quote && n.quoteKind === 'text' ? `“${n.quote}” — ` : ''}${n.text.trim()}`.split('\n').map((l) => `> ${l}`), '');
      }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** Inline paper text → HTML with MathML maths. */
function inlineHtml(text: string, macros?: Record<string, string>): string {
  return splitParts(text)
    .map((p) => (p.kind === 'math' ? renderTex(p.tex, false, macros, 'mathml') : p.kind === 'cite' ? `<sup>[${escapeHtml(p.nums)}]</sup>` : escapeHtml(p.text)))
    .join('');
}

function noteHtml(n: UserNote, macros?: Record<string, string>): string {
  const head = n.kind === 'ai' ? '🧑‍🏫 AI explanation' : n.label ? LABELS[n.label] : '📝 Note';
  const quote = !n.quote ? '' : n.quoteKind === 'math' ? `<div class="eq">${renderTex(n.quote, true, macros, 'mathml')}</div>` : n.quoteKind === 'code' ? `<pre>${escapeHtml(n.quote)}</pre>` : `<blockquote>${inlineHtml(n.quote, macros)}</blockquote>`;
  const body = n.text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p>${inlineHtml(p, macros).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return `<aside class="note ${n.kind}"><div class="tag">${head}</div>${quote}${body}</aside>`;
}

/** A standalone, printable HTML page. Equations are MathML, so it needs no fonts or internet. */
export function paperHtml({ doc, notes }: ExportData, opts: { includePaper: boolean } = { includePaper: true }): string {
  const macros = doc.paper?.macros;
  const blocks = flatten(doc);
  const byBlock = new Map<number, UserNote[]>();
  for (const n of notes) byBlock.set(n.block, [...(byBlock.get(n.block) ?? []), n]);
  const p = doc.paper ?? {};
  const body: string[] = [];
  body.push(`<header><h1>${inlineHtml(doc.title, macros)}</h1>${p.authors?.length ? `<p class="authors">${escapeHtml(p.authors.join(', '))}</p>` : ''}</header>`);
  const summary = notes.find((n) => n.block === -1 && n.kind === 'note' && n.text.trim());
  if (summary) body.push(`<section class="summary"><h2>My summary</h2>${noteHtml({ ...summary, label: undefined }, macros)}</section>`);
  if (opts.includePaper) {
    for (const b of blocks) {
      if (b.type === 'heading') body.push(`<h${Math.min(6, (b.level ?? 1) + 1)}>${inlineHtml(b.text, macros)}</h${Math.min(6, (b.level ?? 1) + 1)}>`);
      else if (b.type === 'math') body.push(`<div class="eq">${b.format === 'text' ? `<code>${escapeHtml(b.text)}</code>` : renderTex(b.text, true, macros, 'mathml')}${b.number ? `<span class="eqno">(${escapeHtml(b.number)})</span>` : ''}</div>`);
      else if (b.type === 'code') body.push(`<pre><code>${escapeHtml(b.text)}</code></pre>`);
      else if (b.type === 'list') body.push(`<ul><li>${inlineHtml(b.text, macros)}</li></ul>`);
      else if (b.type === 'quote') body.push(`<p class="caption">${inlineHtml(b.text, macros)}</p>`);
      else body.push(`<p>${inlineHtml(b.text, macros)}</p>`);
      for (const n of byBlock.get(b.index) ?? []) body.push(noteHtml(n, macros));
    }
  } else {
    body.push('<h2>Notes</h2>');
    for (const n of notes.filter((x) => x !== summary).sort((a, b) => a.block - b.block)) body.push(`<h3>${escapeHtml(plainText(sectionOf(blocks, doc, n.block)))}</h3>${noteHtml(n, macros)}`);
  }
  return `<!doctype html>
<html lang="${doc.lang ?? 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(doc.title)}</title>
<style>
body{font:17px/1.6 Georgia,'Times New Roman',serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1f1d1a;background:#fff}
h1{font-size:1.8rem;line-height:1.25}h2,h3,h4{line-height:1.3;margin-top:1.8em}
.authors{color:#555}.eq{display:flex;align-items:center;justify-content:center;gap:1rem;margin:1rem 0;overflow-x:auto}.eqno{color:#666}
pre{background:#f5f2ea;padding:.8rem 1rem;border-radius:6px;overflow-x:auto;font:14px/1.45 ui-monospace,Menlo,Consolas,monospace}
blockquote{margin:.4rem 0;padding-left:.8rem;border-left:3px solid #c9b98f;color:#444}
.caption{font-style:italic;color:#444}
.note{margin:.6rem 0 1.2rem;padding:.6rem .9rem;border-radius:8px;background:#eef4ff;border-left:4px solid #1d4ed8;font-family:system-ui,sans-serif;font-size:15px}
.note.ai{background:#fff3e8;border-left-color:#c2410c}.note .tag{font-weight:600;margin-bottom:.3rem}.note p{margin:.3rem 0}
.print{position:fixed;top:1rem;right:1rem;font:15px system-ui;padding:.5rem .9rem;border-radius:8px;border:1px solid #ccc;background:#fff;cursor:pointer}
@media print{.print{display:none}body{margin:0}}
</style></head><body>
<button class="print" onclick="window.print()">🖨️ Print / Save as PDF</button>
${body.join('\n')}
</body></html>`;
}

/** Anki/Quizlet friendly: front = quote or equation, back = note. */
export function flashcardsCsv({ notes }: ExportData): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = notes.filter((n) => n.block >= 0 && n.text.trim()).map((n) => [n.quote ? (n.quoteKind === 'math' ? `$$${n.quote}$$` : plainText(n.quote)) : '(note)', n.text.trim(), n.kind === 'ai' ? 'ai' : n.label ?? 'note'].map(esc).join(','));
  return ['front,back,tag', ...rows].join('\n');
}

export function bibtex(doc: BookDoc): string {
  const p = doc.paper ?? {};
  const first = (p.authors?.[0] ?? 'unknown').split(' ').pop()!.toLowerCase().replace(/[^a-z]/g, '');
  const word = doc.title.split(/\s+/).find((w) => w.length > 3)?.toLowerCase().replace(/[^a-z]/g, '') ?? 'paper';
  const key = `${first}${p.year ?? ''}${word}`;
  const fields = [`  title = {${doc.title}}`, p.authors?.length ? `  author = {${p.authors.join(' and ')}}` : '', p.year ? `  year = {${p.year}}` : '', p.arxivId ? `  eprint = {${p.arxivId}},\n  archivePrefix = {arXiv}` : ''].filter(Boolean);
  return `@${p.arxivId ? 'misc' : 'article'}{${key},\n${fields.join(',\n')}\n}\n`;
}

export function backupJson({ doc, notes }: ExportData): string {
  return JSON.stringify({ app: 'read-with-me', version: 1, exportedAt: new Date().toISOString(), doc, notes }, null, 2);
}

export function safeFileName(title: string): string {
  return title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, ' ').slice(0, 80) || 'paper';
}

/** Everything in one .zip. */
export async function exportZip(data: ExportData): Promise<Blob> {
  const zip = new JSZip();
  const dir = zip.folder(safeFileName(data.doc.title))!;
  dir.file('notes.md', notesMarkdown(data));
  dir.file('paper.md', paperMarkdown(data));
  dir.file('paper.html', paperHtml(data));
  dir.file('notes.json', backupJson(data));
  dir.file('flashcards.csv', flashcardsCsv(data));
  dir.file('reference.bib', bibtex(data.doc));
  return zip.generateAsync({ type: 'blob' });
}

export function download(name: string, content: string | Blob, type = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type: `${type};charset=utf-8` }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
