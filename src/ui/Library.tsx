import { useEffect, useRef, useState } from 'react';
import { db, newId, type BookRecord } from '../db';
import { ACCEPTED_EXTENSIONS, ingest, ingestText } from '../ingest';
import { flatten, type BookDoc } from '../model/book';
import { PAPER_EXTENSIONS } from '../paper/extensions';
import { SAMPLE_BOOK } from '../sample';
import { getSettings } from '../store';
import { openBook, openPaper } from './App';
import { Modal } from './Modal';
import { SettingsPanel } from './Settings';

async function saveBook(doc: BookDoc, format: string, size: number, id = newId()): Promise<string> {
  const now = Date.now();
  const rec: BookRecord = { id, title: doc.title, author: doc.author, format, size, addedAt: now, openedAt: now, totalBlocks: flatten(doc).length, block: 0, doc };
  await db.books.put(rec);
  return id;
}

export function Library() {
  const [books, setBooks] = useState<BookRecord[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [paste, setPaste] = useState(false);
  const [settings, setSettings] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const paperRef = useRef<HTMLInputElement>(null);

  const refresh = () => db.books.orderBy('openedAt').reverse().toArray().then(setBooks).catch(() => setBooks([]));
  useEffect(() => {
    refresh();
  }, []);

  async function handleFiles(files: FileList | File[]) {
    setError(null);
    let lastId: string | null = null;
    for (const file of Array.from(files)) {
      try {
        setBusy(`Opening ${file.name}…`);
        const { doc, format } = await ingest({ name: file.name, type: file.type, data: await file.arrayBuffer() }, { progress: (m, f) => setBusy(`${file.name}: ${m}${f != null ? ` (${Math.round(f * 100)}%)` : ''}`), ocrLang: getSettings().ocrLang });
        lastId = await saveBook(doc, format, file.size);
      } catch (e) {
        console.error(e);
        setError(`Could not open ${file.name}: ${(e as Error).message}`);
      }
    }
    setBusy(null);
    await refresh();
    if (lastId && files.length === 1) openBook(lastId);
  }

  async function handlePaper(file: File) {
    setError(null);
    try {
      setBusy(`Opening ${file.name} in Paper Mode…`);
      const { ingestPaper } = await import('../paper/ingestPaper');
      const { doc, format } = await ingestPaper({ name: file.name, type: file.type, data: await file.arrayBuffer() }, { progress: (m, f) => setBusy(`${file.name}: ${m}${f != null ? ` (${Math.round(f * 100)}%)` : ''}`), ocrLang: getSettings().ocrLang });
      const id = await saveBook(doc, format, file.size);
      setBusy(null);
      openPaper(id);
    } catch (e) {
      console.error(e);
      setBusy(null);
      setError(`Could not open ${file.name}: ${(e as Error).message}`);
    }
  }

  async function openSamplePaper() {
    const existing = await db.books.get('sample-paper');
    if (!existing) {
      const [{ parseLatex }, { SAMPLE_PAPER_TEX }] = await Promise.all([import('../paper/latex'), import('../paper/samplePaper')]);
      await saveBook(parseLatex({ 'gradient-descent.tex': SAMPLE_PAPER_TEX }, 'Sample paper'), 'latex', 0, 'sample-paper');
    }
    openPaper('sample-paper');
  }

  async function openSample() {
    const existing = await db.books.get('sample-oz');
    if (!existing) await saveBook(SAMPLE_BOOK, 'sample', 0, 'sample-oz');
    openBook('sample-oz');
  }

  return (
    <div
      className="min-h-screen px-4 pb-16 sm:px-8"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
      }}
    >
      <header className="mx-auto flex max-w-5xl items-center justify-between py-6 text-[#fbf6ea]">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            📖 Read With Me
          </h1>
          <p className="hand mt-1 text-2xl opacity-90">your calm read-aloud teacher, one word at a time</p>
        </div>
        <button className="btn btn-ghost text-[#fbf6ea]" onClick={() => setSettings(true)} aria-label="Settings">
          ⚙️ <span className="hidden sm:inline">Settings</span>
        </button>
      </header>

      <main className="mx-auto max-w-5xl space-y-6">
        <section className={`paper rounded-2xl p-6 sm:p-10 ${drag ? 'ring-4 ring-[var(--accent)]' : ''}`}>
          <div className="grid gap-8 md:grid-cols-[1.3fr_1fr] md:items-center">
            <div>
              <h2 className="text-2xl font-bold sm:text-3xl">Open any book, notes or slides</h2>
              <p className="mt-2 text-lg" style={{ color: 'var(--ink-soft)' }}>
                I read it aloud, light up every word, underline the tricky ones and write little notes in the margin, just like a teacher with a pen.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button className="btn btn-primary px-5 py-3 text-lg" onClick={() => fileRef.current?.click()} disabled={!!busy}>
                  📂 Choose a file
                </button>
                <button className="btn btn-ghost border px-5 py-3 text-lg" style={{ borderColor: 'var(--line)' }} onClick={() => setPaste(true)}>
                  📋 Paste text
                </button>
              </div>
              <p className="mt-3 text-sm" style={{ color: 'var(--muted)' }}>
                or drop files anywhere. PDF, EPUB, Word, PowerPoint, OpenDocument, RTF, HTML, Markdown, TXT and photos/scans (OCR).
              </p>
              <input ref={fileRef} type="file" multiple hidden accept={ACCEPTED_EXTENSIONS.join(',')} onChange={(e) => e.target.files && handleFiles(e.target.files).finally(() => (e.target.value = ''))} />
              {busy && (
                <p className="mt-4 flex items-center gap-2 font-medium" role="status">
                  <span className="pulse-dot">⏳</span> {busy}
                </p>
              )}
              {error && (
                <p className="mt-4 rounded-lg p-3 text-sm" style={{ background: 'var(--accent-soft)' }} role="alert">
                  {error}
                </p>
              )}
            </div>
            <button onClick={openSample} className="group rounded-xl border-2 border-dashed p-5 text-left transition hover:-translate-y-0.5" style={{ borderColor: 'var(--line)' }}>
              <div className="label">Try it now, no setup</div>
              <div className="mt-2 text-xl font-bold">The Wonderful Wizard of Oz</div>
              <div style={{ color: 'var(--ink-soft)' }}>Chapter 1 · The Cyclone</div>
              <div className="hand mt-3 text-2xl" style={{ color: 'var(--note-ink)' }}>
                cyclone = tornado 🌪️
                <br />
                lumber: wood 🪵
              </div>
              <div className="mt-3 font-semibold" style={{ color: 'var(--accent)' }}>
                Start the lesson →
              </div>
            </button>
          </div>
        </section>

        <section className="paper rounded-2xl p-6 sm:p-8" aria-labelledby="paper-mode-title">
          <div className="grid gap-6 md:grid-cols-[1.3fr_1fr] md:items-center">
            <div>
              <h2 id="paper-mode-title" className="text-2xl font-bold">
                🔬 Study a scientific paper
              </h2>
              <p className="mt-2" style={{ color: 'var(--ink-soft)' }}>
                Paper Mode shows equations properly and reads them aloud (“the sum from i equals 1 to n of…”). Code is shown with colors and read line by line. Take notes, ask the AI to explain any equation or code, and export everything.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button className="btn btn-primary px-5 py-3" onClick={() => paperRef.current?.click()} disabled={!!busy} data-testid="open-paper">
                  📄 Open a paper
                </button>
                <button className="btn btn-ghost border px-5 py-3" style={{ borderColor: 'var(--line)' }} onClick={openSamplePaper} data-testid="sample-paper">
                  ∑ Try a sample paper
                </button>
              </div>
              <p className="mt-3 text-sm" style={{ color: 'var(--muted)' }}>
                Best: the LaTeX source (on arXiv: “TeX Source”, a .tar.gz) or arXiv's HTML page. Also PDF, Markdown with $maths$, and more.
              </p>
              <input ref={paperRef} type="file" hidden accept={PAPER_EXTENSIONS.join(',')} data-testid="paper-file" onChange={(e) => e.target.files?.[0] && handlePaper(e.target.files[0]).finally(() => (e.target.value = ''))} />
            </div>
            <div className="hand rounded-xl border-2 border-dashed p-4 text-2xl leading-snug" style={{ borderColor: 'var(--line)', color: 'var(--note-ink)' }}>
              θₜ₊₁ = θₜ − η ∇L(θₜ)
              <div className="text-xl" style={{ color: 'var(--ink-soft)' }}>
                🔊 “theta sub t plus 1 equals theta sub t minus eta, the gradient of L of theta sub t”
              </div>
            </div>
          </div>
        </section>

        {books && books.length > 0 && (
          <section className="paper rounded-2xl p-6">
            <h2 className="mb-4 text-xl font-bold">Your library</h2>
            <ul className="divide-y" style={{ borderColor: 'var(--line)' }}>
              {books.map((b) => {
                const pct = b.totalBlocks ? Math.round((b.block / Math.max(1, b.totalBlocks - 1)) * 100) : 0;
                return (
                  <li key={b.id} className="flex items-center gap-4 py-3" style={{ borderColor: 'var(--line)' }}>
                    <button className="min-w-0 flex-1 text-left" onClick={() => (b.doc.kind === 'paper' ? openPaper(b.id) : openBook(b.id))}>
                      <div className="truncate text-lg font-semibold">
                        {b.doc.kind === 'paper' ? '🔬 ' : ''}
                        {b.title.replace(/\$/g, '')}
                      </div>
                      <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--muted)' }}>
                        <span className="rounded px-1.5 py-0.5 text-xs font-bold uppercase" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                          {b.format}
                        </span>
                        {b.author && <span className="truncate">{b.author}</span>}
                        <span>· {pct}% read</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full" style={{ background: 'var(--line)' }}>
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--accent)' }} />
                      </div>
                    </button>
                    <button className="btn btn-primary" onClick={() => (b.doc.kind === 'paper' ? openPaper(b.id) : openBook(b.id))}>
                      {b.block > 0 ? 'Continue' : 'Read'}
                    </button>
                    <button
                      className="btn btn-ghost hidden px-2 text-sm sm:inline-flex"
                      onClick={() => (b.doc.kind === 'paper' ? openBook(b.id) : openPaper(b.id))}
                      title={b.doc.kind === 'paper' ? 'Open in the book reader (teacher, Read & mark)' : 'Open in Paper Mode (equations, code, notes, export)'}
                    >
                      {b.doc.kind === 'paper' ? '📖' : '🔬'}
                    </button>
                    <button
                      className="btn btn-ghost px-2"
                      aria-label={`Delete ${b.title}`}
                      onClick={async () => {
                        if (!confirm(`Remove "${b.title}" from your library?`)) return;
                        await db.books.delete(b.id);
                        await db.bookNotes.where('bookId').equals(b.id).delete();
                        await db.userNotes.where('bookId').equals(b.id).delete();
                        refresh();
                      }}
                    >
                      🗑️
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section className="grid gap-4 text-[#fbf6ea] sm:grid-cols-3">
          {[
            ['🖍️', 'Every word lights up', 'Big, calm text. The highlighter and pen follow the voice, so your eyes always know where to be.'],
            ['✍️', 'A teacher in the margin', 'Hard words get underlined and explained out loud, with short handwritten notes and arrows that connect ideas.'],
            ['🔒', 'Private and yours', 'Books stay in your browser. Use any AI: Claude, GPT, Gemini, or free open-source models running on your own computer.'],
          ].map(([icon, title, text]) => (
            <div key={title} className="rounded-2xl bg-white/5 p-5">
              <div className="text-3xl">{icon}</div>
              <div className="mt-2 font-bold">{title}</div>
              <p className="mt-1 text-sm opacity-80">{text}</p>
            </div>
          ))}
        </section>
      </main>

      {paste && <PasteDialog onClose={() => setPaste(false)} onDone={async (doc) => openBook(await saveBook(doc, 'text', 0))} />}
      {settings && (
        <Modal title="Settings" wide onClose={() => setSettings(false)}>
          <SettingsPanel />
        </Modal>
      )}
    </div>
  );
}

function PasteDialog({ onClose, onDone }: { onClose: () => void; onDone: (doc: BookDoc) => void }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  return (
    <Modal title="Paste text to study" onClose={onClose} wide>
      <label className="label" htmlFor="paste-title">
        Title
      </label>
      <input id="paste-title" className="field mb-3 mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Biology, chapter 3" />
      <label className="label" htmlFor="paste-text">
        Text
      </label>
      <textarea id="paste-text" className="field mt-1 h-64" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a chapter, an article, your notes… (Markdown works too)" />
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!text.trim()} onClick={() => onDone(ingestText(text, title.trim() || 'Pasted text'))}>
          Start reading
        </button>
      </div>
    </Modal>
  );
}
