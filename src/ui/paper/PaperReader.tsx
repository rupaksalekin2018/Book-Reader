import 'katex/dist/katex.min.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { db, type BookRecord, type UserNote } from '../../db';
import { flatten } from '../../model/book';
import { explainBlock } from '../../paper/explain';
import { PaperPlayer, type PaperState } from '../../paper/paperPlayer';
import { plainText, type SpeechOptions } from '../../paper/parts';
import { getSettings, useSettings } from '../../store';
import { createEngine, engineKey, voiceIds } from '../../tts/createEngine';
import { goLibrary } from '../App';
import { Modal } from '../Modal';
import { SettingsPanel } from '../Settings';
import { ExportDialog } from './ExportDialog';
import { NotesPanel } from './NotesPanel';
import { PaperBlock, RichText } from './PaperBlock';

const SOURCE_LABEL: Record<string, string> = {
  latex: '✅ From LaTeX source: equations and code are exact',
  html: '✅ From arXiv HTML: equations are exact',
  markdown: '✅ From Markdown with LaTeX maths',
  pdf: '⚠️ From PDF: equations and code are detected automatically and may be imperfect. The LaTeX source (arXiv → "TeX Source") reads best.',
  other: 'ℹ️ Plain document shown in Paper Mode',
  text: 'ℹ️ Plain text',
};

export default function PaperReader({ bookId }: { bookId: string }) {
  const [rec, setRec] = useState<BookRecord | null | undefined>(undefined);
  useEffect(() => {
    db.books
      .get(bookId)
      .then((r) => {
        setRec(r ?? null);
        if (r) db.books.update(r.id, { openedAt: Date.now() });
      })
      .catch(() => setRec(null));
  }, [bookId]);
  if (rec === undefined) return <div className="p-10 text-center text-[#fbf6ea]">Opening paper…</div>;
  if (rec === null)
    return (
      <div className="p-10 text-center text-[#fbf6ea]">
        <p>This paper is not in your library on this device.</p>
        <button className="btn btn-primary mt-4" onClick={goLibrary}>
          Back to library
        </button>
      </div>
    );
  return <PaperInner rec={rec} />;
}

const WIDE = '(min-width: 1024px)';
function useWide() {
  const [wide, setWide] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(WIDE).matches);
  useEffect(() => {
    const m = matchMedia(WIDE);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

function PaperInner({ rec }: { rec: BookRecord }) {
  const s = useSettings();
  const wide = useWide();
  const doc = rec.doc;
  const macros = doc.paper?.macros;
  const blocks = useMemo(() => flatten(doc), [doc]);
  const chapterTitles = useMemo(() => doc.chapters.map((c) => c.title), [doc]);
  const [ps, setPs] = useState<PaperState>({ block: Math.min(rec.block, blocks.length - 1), utt: 0, target: null, playing: false, finished: false });
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [explaining, setExplaining] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sel, setSel] = useState<{ x: number; y: number; below: boolean; block: number; text: string } | null>(null);
  const playerRef = useRef<PaperPlayer | null>(null);
  const columnRef = useRef<HTMLDivElement>(null);

  const engKey = engineKey(s);
  const engine = useMemo(() => createEngine(getSettings(), (e) => setToast(`Natural voice unavailable (${e.message}); using the device voice.`)), [engKey]);
  useEffect(() => () => engine.cancel(), [engine]);

  const speech: SpeechOptions = useMemo(() => ({ math: s.paperMath, code: s.paperCode, macros }), [s.paperMath, s.paperCode, macros]);

  useEffect(() => {
    const p = new PaperPlayer(
      {
        engine,
        blocks,
        options: () => {
          const g = getSettings();
          return { math: g.paperMath, code: g.paperCode, macros, rate: g.rate, voiceURI: voiceIds(g).voiceURI, lang: doc.lang || 'en', pauses: g.pauses };
        },
        onState: setPs,
      },
      playerRef.current?.state.block ?? Math.min(rec.block, blocks.length - 1),
    );
    playerRef.current = p;
    setPs(p.state);
    return () => p.destroy();
  }, [engine, blocks, macros, doc.lang, rec.block]);

  // Notes from IndexedDB.
  useEffect(() => {
    db.userNotes.where('bookId').equals(rec.id).toArray().then(setNotes).catch(() => {});
  }, [rec.id]);

  // Remember the reading position.
  useEffect(() => {
    const t = setTimeout(() => db.books.update(rec.id, { block: ps.block }).catch(() => {}), 700);
    return () => clearTimeout(t);
  }, [ps.block, rec.id]);

  const addNote = useCallback(
    async (block: number, quote?: string, quoteKind?: UserNote['quoteKind'], kind: UserNote['kind'] = 'note', text = '') => {
      const now = Date.now();
      const n: UserNote = { bookId: rec.id, block, kind, quote, quoteKind, text, createdAt: now, updatedAt: now };
      const id = await db.userNotes.add(n);
      setNotes((xs) => [...xs, { ...n, id }]);
      if (kind === 'note') {
        setFocusId(id);
        if (!matchMedia(WIDE).matches) setNotesOpen(true);
      }
      return id;
    },
    [rec.id],
  );
  const updateNote = useCallback((n: UserNote) => {
    const next = { ...n, updatedAt: Date.now() };
    setNotes((xs) => xs.map((x) => (x.id === n.id ? next : x)));
    db.userNotes.put(next).catch(() => {});
  }, []);
  const deleteNote = useCallback((id: number) => {
    setNotes((xs) => xs.filter((x) => x.id !== id));
    db.userNotes.delete(id).catch(() => {});
  }, []);
  const summary = notes.find((n) => n.block === -1 && n.kind === 'note') ?? null;
  const onSummary = useCallback(
    (text: string) => {
      if (summary) updateNote({ ...summary, text });
      else if (text.trim()) {
        const now = Date.now();
        const n: UserNote = { bookId: rec.id, block: -1, kind: 'note', text, createdAt: now, updatedAt: now };
        db.userNotes.add(n).then((id) => setNotes((xs) => [...xs, { ...n, id }]));
      }
    },
    [summary, updateNote, rec.id],
  );

  const noteForBlock = useCallback(
    (i: number) => {
      const b = blocks[i];
      if (b.type === 'math') addNote(i, b.text, 'math');
      else if (b.type === 'code') addNote(i, b.text, 'code');
      else addNote(i, b.text.length > 300 ? `${b.text.slice(0, 300)}…` : b.text, 'text');
    },
    [blocks, addNote],
  );

  const explain = useCallback(
    async (i: number, quote?: string) => {
      setExplaining(i);
      try {
        const g = getSettings();
        const context = blocks
          .slice(Math.max(0, i - 2), i + 2)
          .filter((b) => b.type !== 'code')
          .map((b) => plainText(b.text))
          .join('\n');
        const text = await explainBlock(g.provider, doc, blocks[i], context, g.explainLang, quote);
        await addNote(i, quote, quote ? 'text' : undefined, 'ai', text);
      } catch (e) {
        const err = e as Error & { hint?: string };
        setToast(`${err.message}${err.hint ? ` ${err.hint}` : ''}`);
      } finally {
        setExplaining(null);
      }
    },
    [blocks, doc, addNote],
  );

  const speak = useCallback((text: string) => {
    playerRef.current?.pause();
    const g = getSettings();
    engine.speak({ text: plainText(text).replace(/\$([^$]+)\$/g, ' $1 '), rate: g.rate, voiceURI: voiceIds(g).teacherVoiceURI, lang: doc.lang || 'en', pauses: g.pauses });
  }, [engine, doc.lang]);

  // Keyboard: Space play/pause, ←/→ previous/next sentence (or equation, or code line).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role=dialog]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const p = playerRef.current;
      if (!p) return;
      if (e.key === ' ') {
        e.preventDefault();
        p.toggle();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        p.step(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        p.step(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Keep what's being read on screen.
  useLayoutEffect(() => {
    if (!ps.playing) return;
    const col = columnRef.current;
    const el = col?.querySelector(`[data-pblock="${ps.block}"]`);
    const inner = ps.target?.kind === 'line' ? el?.querySelector(`[data-line="${ps.target.line}"]`) : el?.querySelector('.pw.on, .imath.on');
    const node = (inner ?? el) as HTMLElement | null;
    if (!node) return;
    const r = node.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight - 140) window.scrollTo({ top: window.scrollY + r.top - window.innerHeight * 0.35, behavior: 'smooth' });
  }, [ps.block, ps.target, ps.playing]);

  // Text selection → "📝 Note" button.
  const onMouseUp = () => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? '';
    if (!selection || !text || selection.rangeCount === 0) return setSel(null);
    const node = selection.anchorNode instanceof Element ? selection.anchorNode : selection.anchorNode?.parentElement;
    const blockEl = node?.closest('[data-pblock]');
    if (!blockEl) return setSel(null);
    const r = selection.getRangeAt(0).getBoundingClientRect();
    // Show the buttons above the selection, or below it when it's close to the top bar.
    const below = r.top < 130;
    setSel({ x: Math.min(Math.max(r.left + r.width / 2, 140), window.innerWidth - 140), y: below ? r.bottom + 8 : r.top - 6, below, block: Number(blockEl.getAttribute('data-pblock')), text });
  };

  const notesByBlock = useMemo(() => {
    const m = new Map<number, UserNote[]>();
    for (const n of notes) m.set(n.block, [...(m.get(n.block) ?? []), n]);
    return m;
  }, [notes]);
  const player = playerRef.current;
  const chapter = blocks[ps.block]?.chapterIndex ?? 0;
  const source = doc.paper?.source ?? 'other';
  const pct = blocks.length > 1 ? Math.round((ps.block / (blocks.length - 1)) * 100) : 100;

  const notesPanel = (onClose?: () => void) => (
    <NotesPanel
      notes={notes}
      blocks={blocks}
      chapterTitles={chapterTitles}
      macros={macros}
      focusId={focusId}
      onChange={updateNote}
      onDelete={deleteNote}
      onJump={(b) => {
        player?.seek(b, 0, false);
        document.querySelector(`[data-pblock="${b}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        onClose?.();
      }}
      onExport={() => setExportOpen(true)}
      onClose={onClose}
      summary={summary}
      onSummary={onSummary}
    />
  );

  return (
    <div className="paper-mode min-h-screen">
      <header className="chrome fixed inset-x-0 top-0 z-30 flex items-center gap-1 px-2 py-2 shadow-sm sm:gap-2 sm:px-4">
        <button className="btn btn-ghost px-2" onClick={goLibrary} aria-label="Back to library">
          ←<span className="hidden sm:inline"> Library</span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold sm:text-base">🔬 {plainText(doc.title).replace(/\$/g, '')}</div>
          <select className="max-w-full truncate bg-transparent text-xs" style={{ color: 'var(--ink-soft)' }} value={chapter} onChange={(e) => {
            const start = blocks.findIndex((b) => b.chapterIndex === Number(e.target.value));
            player?.seek(start, 0, false);
            document.querySelector(`[data-pblock="${start}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
          }} aria-label="Section">
            {chapterTitles.map((t, i) => (
              <option key={i} value={i}>
                {plainText(t || `Part ${i + 1}`).replace(/\$/g, '')}
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-ghost px-2 lg:hidden" onClick={() => setNotesOpen(true)} aria-label="Notes">
          🗒️<span className="hidden sm:inline"> Notes</span>
        </button>
        <button className="btn btn-ghost px-2" onClick={() => setExportOpen(true)} title="Export">
          ⬇️<span className="hidden sm:inline"> Export</span>
        </button>
        <button className="btn btn-ghost px-2" onClick={() => setSettingsOpen(true)} aria-label="Settings">
          ⚙️
        </button>
      </header>

      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-2 pb-40 pt-20 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <main ref={columnRef} className="paper paper-sheet min-w-0 rounded-xl px-4 py-8 sm:px-12 sm:py-10" style={{ fontSize: `${s.paperFontSize}px` }} onMouseUp={onMouseUp} lang={doc.lang || 'en'}>
          <div className="mb-6 border-b pb-4" style={{ borderColor: 'var(--line)' }}>
            <h1 className="text-[1.6em] font-bold leading-tight">
              <RichText text={doc.title} macros={macros} />
            </h1>
            {doc.paper?.authors?.length ? <p className="mt-1" style={{ color: 'var(--ink-soft)' }}>{doc.paper.authors.join(', ')}</p> : null}
            <p className="mt-2 text-xs" style={{ color: 'var(--muted)' }}>
              {SOURCE_LABEL[source]}
            </p>
          </div>
          {blocks.map((b) => (
            <PaperBlock
              key={b.index}
              block={b}
              macros={macros}
              active={b.index === ps.block && (ps.playing || ps.target !== null)}
              target={b.index === ps.block ? ps.target : null}
              aiNotes={(notesByBlock.get(b.index) ?? []).filter((n) => n.kind === 'ai')}
              noteCount={(notesByBlock.get(b.index) ?? []).filter((n) => n.kind === 'note').length}
              speech={speech}
              explaining={explaining === b.index}
              onPlayFrom={(i) => player?.seek(i, 0, true)}
              onNote={noteForBlock}
              onExplain={explain}
              onDeleteNote={deleteNote}
              onSpeak={speak}
            />
          ))}
        </main>
        {wide && <aside className="paper sticky top-20 h-[calc(100vh-11rem)] overflow-hidden rounded-xl">{notesPanel()}</aside>}
      </div>

      {sel && (
        <div className={`chrome fixed z-40 flex -translate-x-1/2 gap-1 rounded-lg p-1 shadow-xl ${sel.below ? '' : '-translate-y-full'}`} style={{ left: sel.x, top: sel.y }}>
          <button
            className="btn btn-primary px-3 py-1 text-sm"
            data-testid="selection-note"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              addNote(sel.block, sel.text, 'text');
              setSel(null);
              window.getSelection()?.removeAllRanges();
            }}
          >
            📝 Note
          </button>
          <button
            className="btn btn-ghost px-3 py-1 text-sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              explain(sel.block, sel.text);
              setSel(null);
            }}
          >
            🧑‍🏫 Explain
          </button>
          <button className="btn btn-ghost px-3 py-1 text-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => (speak(sel.text), setSel(null))}>
            🔊
          </button>
        </div>
      )}

      {toast && (
        <div className="chrome fixed left-1/2 top-16 z-40 w-[min(92vw,560px)] -translate-x-1/2 rounded-xl p-4 shadow-xl" role="alert">
          <div className="text-sm">⚠️ {toast}</div>
          <div className="mt-2 flex gap-2">
            <button className="btn btn-primary py-1 text-sm" onClick={() => (setSettingsOpen(true), setToast(null))}>
              Settings
            </button>
            <button className="btn btn-ghost py-1 text-sm" onClick={() => setToast(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <nav className="chrome fixed inset-x-0 bottom-0 z-30 border-t px-3 pb-[max(env(safe-area-inset-bottom),8px)] pt-2" style={{ borderColor: 'var(--line)' }} aria-label="Reading controls">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 sm:gap-3">
          <button className="btn btn-ghost px-3 text-xl" onClick={() => player?.step(-1)} aria-label="Previous" title="Previous sentence / equation / line (←)">
            ⏮
          </button>
          <button className="btn btn-primary h-14 w-14 rounded-full p-0 text-2xl shadow-lg" onClick={() => player?.toggle()} aria-label={ps.playing ? 'Pause' : 'Play'} data-testid="paper-play">
            {ps.playing ? '⏸' : '▶'}
          </button>
          <button className="btn btn-ghost px-3 text-xl" onClick={() => player?.step(1)} aria-label="Next" title="Next sentence / equation / line (→)">
            ⏭
          </button>
          <label className="flex items-center gap-1 text-sm">
            <span title="How equations are read">∑</span>
            <select className="rounded bg-transparent" value={s.paperMath} onChange={(e) => s.update({ paperMath: e.target.value as typeof s.paperMath })} aria-label="Equations" data-testid="math-mode">
              <option value="spoken">Read equations</option>
              <option value="brief">Just say “equation”</option>
              <option value="skip">Skip equations</option>
            </select>
          </label>
          <label className="flex items-center gap-1 text-sm">
            <span title="How code is read">{'</>'}</span>
            <select className="rounded bg-transparent" value={s.paperCode} onChange={(e) => s.update({ paperCode: e.target.value as typeof s.paperCode })} aria-label="Code" data-testid="code-mode">
              <option value="natural">Read code naturally</option>
              <option value="verbatim">Read every symbol</option>
              <option value="brief">Summarise code</option>
              <option value="skip">Skip code</option>
            </select>
          </label>
          <div className="hidden items-center gap-1 sm:flex">
            <button className="btn btn-ghost px-2" onClick={() => s.update({ rate: Math.max(0.5, +(s.rate - 0.05).toFixed(2)) })} aria-label="Slower">
              🐢
            </button>
            <span className="w-12 text-center text-sm tabular-nums">{s.rate.toFixed(2)}×</span>
            <button className="btn btn-ghost px-2" onClick={() => s.update({ rate: Math.min(2, +(s.rate + 0.05).toFixed(2)) })} aria-label="Faster">
              🐇
            </button>
            <button className="btn btn-ghost px-2" onClick={() => s.update({ paperFontSize: Math.max(14, s.paperFontSize - 1) })} aria-label="Smaller text">
              A−
            </button>
            <button className="btn btn-ghost px-2 text-lg" onClick={() => s.update({ paperFontSize: Math.min(32, s.paperFontSize + 1) })} aria-label="Bigger text">
              A+
            </button>
          </div>
          <span className="ml-auto text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
            {pct}%
          </span>
        </div>
      </nav>

      {notesOpen && !wide && (
        <div className="fixed inset-0 z-40 bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && setNotesOpen(false)}>
          <div className="chrome absolute inset-y-0 right-0 w-full max-w-md shadow-2xl">{notesPanel(() => setNotesOpen(false))}</div>
        </div>
      )}
      {exportOpen && <ExportDialog data={{ doc, notes }} onClose={() => setExportOpen(false)} />}
      {settingsOpen && (
        <Modal title="Settings" wide onClose={() => setSettingsOpen(false)}>
          <SettingsPanel />
        </Modal>
      )}
    </div>
  );
}
