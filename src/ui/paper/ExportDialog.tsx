import { useState } from 'react';
import { backupJson, bibtex, download, exportZip, flashcardsCsv, notesMarkdown, paperHtml, paperMarkdown, safeFileName, type ExportData } from '../../paper/export';
import { Modal } from '../Modal';

export function ExportDialog({ data, onClose }: { data: ExportData; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const name = safeFileName(data.doc.title);
  const noteCount = data.notes.filter((n) => n.block >= 0 || n.text.trim()).length;

  const items: { icon: string; title: string; text: string; testid: string; run: () => void | Promise<void> }[] = [
    { icon: '🗒️', title: 'My notes (Markdown)', text: 'Notes, quotes, AI explanations and all equations, grouped by section. Works in Obsidian, Notion, Typora.', testid: 'export-notes-md', run: () => download(`${name} - notes.md`, notesMarkdown(data), 'text/markdown') },
    { icon: '📄', title: 'Whole paper + notes (Markdown)', text: 'The full text with LaTeX maths and code, your notes as call-outs.', testid: 'export-paper-md', run: () => download(`${name} - paper.md`, paperMarkdown(data), 'text/markdown') },
    { icon: '🖨️', title: 'Printable page (HTML → PDF)', text: 'Opens a clean page with rendered equations and your notes. Use Print → Save as PDF.', testid: 'export-html', run: () => {
      const html = paperHtml(data);
      const w = window.open('', '_blank');
      if (w) {
        w.document.open();
        w.document.write(html);
        w.document.close();
      } else download(`${name}.html`, html, 'text/html');
    } },
    { icon: '🃏', title: 'Flashcards (CSV)', text: 'Front: quote or equation. Back: your note. Import into Anki or Quizlet.', testid: 'export-csv', run: () => download(`${name} - flashcards.csv`, flashcardsCsv(data), 'text/csv') },
    { icon: '📚', title: 'Reference (BibTeX)', text: 'A citation entry for your reference manager.', testid: 'export-bib', run: () => download(`${name}.bib`, bibtex(data.doc), 'application/x-bibtex') },
    { icon: '💾', title: 'Backup (JSON)', text: 'The paper and all notes, to keep or move to another device.', testid: 'export-json', run: () => download(`${name} - backup.json`, backupJson(data), 'application/json') },
  ];

  return (
    <Modal title="⬇️ Export" onClose={onClose} wide>
      <p className="mb-4 text-sm" style={{ color: 'var(--ink-soft)' }}>
        {noteCount} note{noteCount === 1 ? '' : 's'} in <b>{data.doc.title}</b>.
      </p>
      <button
        className="btn btn-primary mb-4 w-full py-3 text-lg"
        disabled={busy}
        data-testid="export-zip"
        onClick={async () => {
          setBusy(true);
          try {
            download(`${name}.zip`, await exportZip(data));
          } finally {
            setBusy(false);
          }
        }}
      >
        📦 {busy ? 'Preparing…' : 'Export everything (.zip)'}
      </button>
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((it) => (
          <button key={it.title} className="rounded-xl border p-3 text-left hover:bg-[var(--line)]" style={{ borderColor: 'var(--line)' }} onClick={it.run} data-testid={it.testid}>
            <div className="font-semibold">
              {it.icon} {it.title}
            </div>
            <div className="text-xs" style={{ color: 'var(--ink-soft)' }}>
              {it.text}
            </div>
          </button>
        ))}
      </div>
    </Modal>
  );
}
