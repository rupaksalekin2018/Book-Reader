import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { db, type BookRecord } from '../db';
import { chapterStarts, flatten } from '../model/book';
import { LessonPlayer, type PlayerState } from '../player/lessonPlayer';
import { anchorRange, vocabRanges, vocabSay, type NoteRef } from '../player/script';
import { getSettings, useSettings } from '../store';
import { Annotator } from '../teacher/annotate';
import type { TeacherNotes } from '../teacher/notes';
import { onWebLLMProgress } from '../teacher/providers/webllm';
import { findPhrase, segmentSentences, segmentWords } from '../text/segment';
import { createEngine, engineKey, voiceIds } from '../tts/createEngine';
import type { VoiceStatus } from '../tts/engine';
import { onKokoroStatus, preloadKokoro } from '../tts/kokoro';
import { goLibrary } from './App';
import { BlockView } from './BlockView';
import { ConceptBoard } from './ConceptBoard';
import { Modal } from './Modal';
import { RecapQuiz, type RecapItem } from './RecapQuiz';
import { SessionTimer } from './SessionTimer';
import { SettingsPanel } from './Settings';
import { NoteContent, TeacherInk, type InkItem } from './TeacherInk';
import { markerBands, type Band } from './marker';
import { FONT_FAMILY } from './useTheme';

function useIsWide() {
  const q = '(min-width: 768px)';
  const [wide, setWide] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

export function Reader({ bookId }: { bookId: string }) {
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
  if (rec === undefined) return <div className="p-10 text-center text-[#fbf6ea]">Opening book…</div>;
  if (rec === null)
    return (
      <div className="p-10 text-center text-[#fbf6ea]">
        <p>This book is not in your library on this device.</p>
        <button className="btn btn-primary mt-4" onClick={goLibrary}>
          Back to library
        </button>
      </div>
    );
  return <ReaderInner rec={rec} />;
}

function sayFor(ref: NoteRef, n: TeacherNotes | undefined): string {
  if (!n) return '';
  if (ref.kind === 'vocab') return n.vocab[ref.index] ? vocabSay(n.vocab[ref.index]) : '';
  if (ref.kind === 'idea') return n.keyIdeas[ref.index] ? `So, the main point: ${n.keyIdeas[ref.index].text}` : '';
  const c = n.connections[ref.index];
  return c ? `${c.from} → ${c.to}. ${c.note ?? ''}` : '';
}

function ReaderInner({ rec }: { rec: BookRecord }) {
  const s = useSettings();
  const wide = useIsWide();
  const blocks = useMemo(() => flatten(rec.doc), [rec]);
  const starts = useMemo(() => chapterStarts(rec.doc), [rec]);
  const chapterTitles = useMemo(() => rec.doc.chapters.map((c) => c.title), [rec]);
  const lang = rec.doc.lang || 'en';
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const engKey = engineKey(s);
  const engine = useMemo(() => createEngine(getSettings(), (e) => setVoiceError(e.message)), [engKey]);
  useEffect(() => () => engine.cancel(), [engine]);
  useEffect(() => onKokoroStatus(setVoiceStatus), []);

  const [notes, setNotes] = useState<Record<number, TeacherNotes>>({});
  const [ps, setPs] = useState<PlayerState>({ block: Math.min(rec.block, blocks.length - 1), charIndex: -1, playing: false, phase: 'idle', explaining: null });
  const [error, setError] = useState<(Error & { hint?: string }) | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [recap, setRecap] = useState<RecapItem[] | null>(null);
  const [board, setBoard] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelLoad, setModelLoad] = useState<{ text: string; progress: number } | null>(null);
  const recapQueue = useRef<RecapItem[]>([]);
  const recapHints = useRef<string[]>([]);
  const sheetRef = useRef<HTMLDivElement>(null);
  const marginRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<LessonPlayer | null>(null);

  // Notes saved from earlier sessions.
  useEffect(() => {
    db.bookNotes
      .where('bookId')
      .equals(rec.id)
      .toArray()
      .then((list) => setNotes((prev) => ({ ...Object.fromEntries(list.map((x) => [x.block, x.notes])), ...prev })))
      .catch(() => {});
  }, [rec.id]);

  useEffect(() => {
    const off = onWebLLMProgress((text, progress) => setModelLoad(progress >= 1 ? null : { text, progress }));
    return () => {
      off();
    };
  }, []);

  const annotatorKey = JSON.stringify([s.provider, s.mode, s.density, s.explainLang]);
  const annotator = useMemo(() => {
    const g = getSettings();
    const a = new Annotator(rec.id, rec.title, blocks, { provider: g.provider, mode: g.mode, density: g.density, explainLang: g.explainLang });
    a.onError = (e) => setError(e);
    return a;
  }, [annotatorKey, rec.id, blocks]);

  // Words the student already met shouldn't be explained again.
  useEffect(() => {
    for (const n of Object.values(notes)) n.vocab.forEach((v) => annotator.known.add(v.word.toLowerCase()));
  }, [notes, annotator]);

  const onBlockEnd = useCallback(
    (b: number, n: TeacherNotes) => {
      recapHints.current.push(...n.keyIdeas.map((k) => k.text));
      if (n.checkQuestion) recapQueue.current.push({ question: n.checkQuestion, hints: [] });
      const next = blocks[b + 1];
      const chapterEnd = !next || next.chapterIndex !== blocks[b].chapterIndex;
      if (getSettings().recap && getSettings().explainAloud && getSettings().mode !== 'read' && recapQueue.current.length && (chapterEnd || recapQueue.current.length >= 3)) {
        const hints = recapHints.current.slice(-4);
        setRecap(recapQueue.current.slice(-3).map((q) => ({ ...q, hints })));
        recapQueue.current = [];
        recapHints.current = [];
        return true;
      }
      return false;
    },
    [blocks],
  );

  useEffect(() => {
    const startBlock = playerRef.current?.state.block ?? Math.min(rec.block, blocks.length - 1);
    const p = new LessonPlayer(
      {
        engine,
        blocks,
        annotator,
        settings: () => {
          const g = getSettings();
          return { rate: g.rate, ...voiceIds(g), lang, explainAloud: g.explainAloud && g.mode !== 'read', pauseMs: g.pauseMs, pauses: g.pauses };
        },
        onState: setPs,
        onNotes: (b, n) => setNotes((prev) => (prev[b] === n ? prev : { ...prev, [b]: n })),
        onBlockEnd,
      },
      startBlock,
    );
    playerRef.current = p;
    setPs(p.state);
    annotator.get(startBlock).then((n) => setNotes((prev) => ({ ...prev, [startBlock]: n })));
    annotator.prefetch(startBlock + 1, 1);
    return () => p.destroy();
  }, [annotator, blocks, engine, lang, onBlockEnd, rec.block]);

  const cur = ps.block;

  // Remember which explanations have been given (keeps ideas/links visible afterwards).
  useEffect(() => {
    if (ps.explaining) setRevealed((r) => new Set(r).add(`${cur}:${ps.explaining!.kind}:${ps.explaining!.index}`));
  }, [ps.explaining, cur]);

  // Save reading position.
  useEffect(() => {
    const t = setTimeout(() => db.books.update(rec.id, { block: cur }).catch(() => {}), 700);
    return () => clearTimeout(t);
  }, [cur, rec.id]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role=dialog]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const p = playerRef.current;
      if (!p) return;
      const g = useSettings.getState();
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        p.toggle();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        p.moveSentence(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        p.moveSentence(-1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        g.update({ rate: Math.min(2, +(g.rate + 0.05).toFixed(2)) });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        g.update({ rate: Math.max(0.5, +(g.rate - 0.05).toFixed(2)) });
      } else if (e.key === '+' || e.key === '=') g.update({ fontSize: Math.min(72, g.fontSize + 2) });
      else if (e.key === '-') g.update({ fontSize: Math.max(20, g.fontSize - 2) });
      else if (e.key === 'n') setBoard((b) => !b);
      else if (e.key === 'p') g.update({ pauses: g.pauses === 'natural' ? 'short' : g.pauses === 'short' ? 'zero' : 'natural' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- What to show ----
  const before = s.focus === 'off' ? 4 : 2;
  const after = s.focus === 'off' ? 10 : 6;
  const from = Math.max(0, cur - before);
  const to = Math.min(blocks.length, cur + after + 1);
  const visible = blocks.slice(from, to);

  const curWords = useMemo(() => segmentWords(blocks[cur]?.text ?? '', lang), [blocks, cur, lang]);
  let activeStart = -1;
  if (ps.charIndex >= 0) for (const w of curWords) if (w.start <= ps.charIndex) activeStart = w.start;
  const sentence = useMemo(() => {
    if (s.focus !== 'sentence' || !blocks[cur]) return null;
    const ss = segmentSentences(blocks[cur].text, lang);
    return ss.find((x) => Math.max(activeStart, 0) < x.end) ?? ss[0];
  }, [s.focus, blocks, cur, lang, activeStart]);

  const { items, markedByBlock } = useMemo(() => {
    const items: InkItem[] = [];
    const markedByBlock: Record<number, { start: number; end: number }[]> = {};
    const speakingKey = ps.explaining ? `${cur}:${ps.explaining.kind}:${ps.explaining.index}` : '';
    // Without spoken explanations, ideas and links appear when the voice reaches them.
    const silent = !s.explainAloud || s.mode === 'read';
    const reached = (b: number, start: number) => b < cur || (b === cur && ps.charIndex >= 0 && start <= ps.charIndex);
    for (const b of visible) {
      const n = notes[b.index];
      if (!n || b.index > cur) continue;
      const past = b.index < cur;
      const inMargin = b.index >= cur - 1;
      const text = b.text;
      vocabRanges(text, n).forEach((r, i) => {
        const key = `${b.index}:vocab:${i}`;
        if (!r || !(past || (ps.charIndex >= 0 && r.start <= ps.charIndex) || revealed.has(key))) return;
        const v = n.vocab[i];
        (markedByBlock[b.index] ??= []).push(r);
        items.push({ key, block: b.index, kind: 'vocab', range: r, mark: v.mark, title: text.slice(r.start, r.end), meaning: v.meaning, pron: v.pron, emoji: v.emoji, inMargin, arrow: !past || key === speakingKey, speaking: key === speakingKey });
      });
      n.keyIdeas.forEach((k, i) => {
        const key = `${b.index}:idea:${i}`;
        const r = anchorRange(text, k.anchor) ?? { start: 0, end: Math.min(text.length, segmentWords(text)[2]?.end ?? text.length) };
        if (!(past || revealed.has(key) || (silent && reached(b.index, r.end)))) return;
        items.push({ key, block: b.index, kind: 'idea', range: r, mark: 'highlight', title: k.text, inMargin, arrow: false, speaking: key === speakingKey });
      });
      n.connections.forEach((c, i) => {
        const key = `${b.index}:conn:${i}`;
        const r = findPhrase(text, c.from);
        if (!r) return;
        if (!(past || revealed.has(key) || (silent && reached(b.index, r.start)))) return;
        let target: InkItem['to'] = null;
        const same = findPhrase(text, c.to);
        if (same && (same.end <= r.start || same.start >= r.end)) target = { block: b.index, ...same };
        else {
          for (let j = b.index - 1; j >= from && !target; j--) {
            const t = findPhrase(blocks[j].text, c.to);
            if (t) target = { block: j, ...t };
          }
        }
        items.push({ key, block: b.index, kind: 'conn', range: r, to: target, mark: 'underline', title: `${c.from} → ${c.to}`, meaning: c.note, inMargin, arrow: false, speaking: key === speakingKey });
      });
    }
    return { items, markedByBlock };
  }, [visible, notes, cur, ps.charIndex, ps.explaining, revealed, from, blocks, s.explainAloud, s.mode]);

  // Coloured highlighter strokes for Read & mark.
  const activeEnd = curWords.find((w) => w.start === activeStart)?.end ?? -1;
  const bandsByBlock = useMemo(() => {
    const out: Record<number, Band[]> = {};
    if (!s.marker) return out;
    for (const b of visible) {
      if (b.index > cur) continue;
      out[b.index] = b.index < cur ? markerBands(b.text, b.index, Infinity, Infinity, lang) : markerBands(b.text, b.index, activeStart, activeEnd, lang);
    }
    return out;
  }, [s.marker, visible, cur, activeStart, activeEnd, lang]);

  // Keep the word being read comfortably on screen.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const el = (activeStart >= 0 ? sheet.querySelector(`[data-b="${cur}"][data-s="${activeStart}"]`) : null) ?? sheet.querySelector(`[data-block="${cur}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const topLimit = 90;
    const bottomLimit = window.innerHeight - (wide ? 210 : 300);
    if (r.top < topLimit || r.bottom > bottomLimit) window.scrollTo({ top: window.scrollY + r.top - window.innerHeight * 0.35, behavior: ps.playing ? 'smooth' : 'auto' });
  }, [activeStart, cur, wide, ps.playing]);

  const onWord = useCallback((b: number, char: number) => playerRef.current?.seek(b, char, true), []);
  const player = playerRef.current;
  const chapter = blocks[cur]?.chapterIndex ?? 0;
  const explainingText = ps.phase === 'explaining' && ps.explaining ? sayFor(ps.explaining, notes[cur]) : '';
  const markOnly = s.marker && !s.explainAloud;
  const pct = blocks.length > 1 ? Math.round((cur / (blocks.length - 1)) * 100) : 100;

  return (
    <div className="min-h-screen">
      {/* Top bar */}
      <header className="chrome fixed inset-x-0 top-0 z-30 flex items-center gap-1 px-2 py-2 shadow-sm sm:gap-2 sm:px-4">
        <button className="btn btn-ghost px-2" onClick={goLibrary} aria-label="Back to library">
          ←<span className="hidden sm:inline"> Library</span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold sm:text-base">{rec.title}</div>
          {rec.doc.chapters.length > 1 ? (
            <select className="max-w-full truncate bg-transparent text-xs" style={{ color: 'var(--ink-soft)' }} value={chapter} onChange={(e) => playerRef.current?.seek(starts[Number(e.target.value)], 0, false)} aria-label="Chapter">
              {chapterTitles.map((t, i) => (
                <option key={i} value={i}>
                  {t || `Part ${i + 1}`}
                </option>
              ))}
            </select>
          ) : (
            <div className="truncate text-xs" style={{ color: 'var(--ink-soft)' }}>
              {chapterTitles[0]}
            </div>
          )}
        </div>
        <SessionTimer onFocusEnd={() => playerRef.current?.pause()} />
        <button className="btn btn-ghost px-2" onClick={() => setBoard(true)} title="What we learned (N)">
          🗂️<span className="hidden sm:inline"> Notes</span>
        </button>
        <button className="btn btn-ghost px-2" onClick={() => setSettingsOpen(true)} aria-label="Settings">
          ⚙️
        </button>
      </header>

      {/* The page */}
      <main className="mx-auto max-w-6xl px-2 pb-56 pt-20 sm:px-6">
        {from > 0 && (
          <button className="mx-auto mb-3 block text-sm text-[#fbf6ea] opacity-70 hover:opacity-100" onClick={() => playerRef.current?.seek(cur - 1, 0, false)}>
            ↑ back one paragraph
          </button>
        )}
        <div ref={sheetRef} className="paper relative rounded-xl px-5 py-8 sm:px-12 sm:py-12">
          <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(190px,260px)] md:gap-12">
            <div lang={lang} style={{ fontSize: `${wide ? s.fontSize : Math.min(s.fontSize, 30)}px`, lineHeight: s.lineHeight, fontFamily: FONT_FAMILY[s.font] }}>
              {visible.map((b) => (
                <div key={b.index}>
                  <BlockView
                    block={b}
                    lang={lang}
                    activeStart={b.index === cur ? activeStart : -1}
                    focusClass={s.focus !== 'off' && b.index !== cur ? 'dim' : ''}
                    sentence={b.index === cur ? sentence : null}
                    marked={markedByBlock[b.index] ?? NONE}
                    bands={bandsByBlock[b.index] ?? NO_BANDS}
                    onWord={onWord}
                  />
                  {!wide && b.index === cur && items.some((it) => it.block === cur) && (
                    <div className="mb-6 space-y-2 rounded-lg border-2 border-dashed p-3" style={{ borderColor: 'var(--line)' }} aria-label="Teacher's notes">
                      {items
                        .filter((it) => it.block === cur)
                        .map((it) => (
                          <div key={it.key} className={`note write-on ${it.speaking ? 'speaking' : ''}`} style={{ color: it.kind === 'vocab' ? 'var(--note-ink)' : 'var(--note-ink-2)' }}>
                            <NoteContent item={it} />
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              ))}
              {to >= blocks.length && (
                <p className="hand mt-8 text-center text-3xl" style={{ color: 'var(--muted)' }}>
                  ~ the end ~
                </p>
              )}
            </div>
            <div ref={marginRef} className="relative hidden md:block" aria-label="Teacher's margin notes" />
          </div>
          <TeacherInk sheetRef={sheetRef} marginRef={marginRef} items={items} active={activeStart >= 0 ? { block: cur, start: activeStart } : null} showPen={s.showPen && ps.phase !== 'idle'} wide={wide} layoutKey={`${s.fontSize}|${s.font}|${s.lineHeight}|${from}`} />
        </div>
      </main>

      {/* Teacher speech bubble / status */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[92px] z-30 flex justify-center px-3" aria-live="polite">
        {explainingText ? (
          <div className="chrome fade-in pointer-events-auto max-w-2xl rounded-2xl px-5 py-3 shadow-xl">
            <span className="mr-2 text-2xl">🧑‍🏫</span>
            <span className="hand text-3xl leading-tight" style={{ color: 'var(--note-ink)' }}>
              {explainingText}
            </span>
          </div>
        ) : voiceStatus?.state === 'loading' && s.voiceEngine === 'kokoro' ? (
          <div className="chrome rounded-xl px-4 py-2 text-sm shadow" role="status">
            🎙️ {voiceStatus.text}: {Math.round((voiceStatus.progress ?? 0) * 100)}%
          </div>
        ) : modelLoad ? (
          <div className="chrome rounded-xl px-4 py-2 text-sm shadow">🧠 Loading the in-browser model (first time only): {Math.round(modelLoad.progress * 100)}%</div>
        ) : ps.phase === 'preparing' ? (
          <div className="chrome rounded-xl px-4 py-2 text-sm shadow">
            <span className="pulse-dot">✍️</span> The teacher is reading ahead…
          </div>
        ) : null}
      </div>

      {error && (
        <div className="chrome fixed left-1/2 top-16 z-40 w-[min(92vw,560px)] -translate-x-1/2 rounded-xl p-4 shadow-xl" role="alert">
          <div className="font-semibold">⚠️ The AI teacher could not take notes</div>
          <div className="mt-1 text-sm">{error.message}</div>
          {error.hint && <div className="mt-1 text-sm" style={{ color: 'var(--ink-soft)' }}>{error.hint}</div>}
          <div className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>
            Reading continues without notes.
          </div>
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary py-1.5 text-sm" onClick={() => (setSettingsOpen(true), setError(null))}>
              Open settings
            </button>
            <button className="btn btn-ghost py-1.5 text-sm" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {voiceError && (
        <div className="chrome fixed left-1/2 top-16 z-40 w-[min(92vw,560px)] -translate-x-1/2 rounded-xl p-4 shadow-xl" role="alert">
          <div className="font-semibold">🎙️ The natural voice could not play</div>
          <div className="mt-1 text-sm">{voiceError}</div>
          <div className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>
            Reading continues with your device's voice.
          </div>
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary py-1.5 text-sm" onClick={() => (setSettingsOpen(true), setVoiceError(null))}>
              Voice settings
            </button>
            <button className="btn btn-ghost py-1.5 text-sm" onClick={() => setVoiceError(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Controls */}
      <nav className="chrome fixed inset-x-0 bottom-0 z-30 border-t px-3 pb-[max(env(safe-area-inset-bottom),8px)] pt-2" style={{ borderColor: 'var(--line)' }} aria-label="Reading controls">
        <div className="mx-auto flex max-w-4xl items-center gap-2 sm:gap-4">
          <button className="btn btn-ghost px-3 text-xl" onClick={() => player?.moveSentence(-1)} aria-label="Previous sentence" title="Previous sentence (←)">
            ⏮
          </button>
          <button
            className="btn btn-primary h-14 w-14 rounded-full p-0 text-2xl shadow-lg"
            onClick={() => player?.toggle()}
            aria-label={ps.playing ? 'Pause' : 'Play'}
            title="Play / pause (Space)"
            data-testid="play"
          >
            {ps.playing ? '⏸' : '▶'}
          </button>
          <button className="btn btn-ghost px-3 text-xl" onClick={() => player?.moveSentence(1)} aria-label="Next sentence" title="Next sentence (→)">
            ⏭
          </button>
          <div className="hidden items-center gap-1 sm:flex">
            <button className="btn btn-ghost px-2" onClick={() => s.update({ rate: Math.max(0.5, +(s.rate - 0.05).toFixed(2)) })} aria-label="Slower">
              🐢
            </button>
            <span className="w-12 text-center text-sm tabular-nums">{s.rate.toFixed(2)}×</span>
            <button className="btn btn-ghost px-2" onClick={() => s.update({ rate: Math.min(2, +(s.rate + 0.05).toFixed(2)) })} aria-label="Faster">
              🐇
            </button>
          </div>
          <button
            className="btn btn-ghost px-2 text-sm"
            onClick={() => (markOnly ? s.update({ explainAloud: true, marker: false }) : s.update({ explainAloud: false, marker: true }))}
            title="Read & mark: read aloud without stopping, with coloured highlighter and underlines"
            aria-pressed={markOnly}
            data-testid="mark-only"
            style={markOnly ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : undefined}
          >
            🖍️<span className="hidden lg:inline"> Mark only</span>
          </button>
          <button
            className="btn btn-ghost hidden px-2 text-sm sm:inline-flex"
            onClick={() => {
              const next = s.voiceEngine === 'kokoro' ? 'browser' : 'kokoro';
              if (next === 'kokoro') preloadKokoro(s.kokoroQuality);
              s.update({ voiceEngine: next });
            }}
            title="Switch between the natural Kokoro voice and your device voice"
            aria-pressed={s.voiceEngine === 'kokoro'}
            style={s.voiceEngine === 'kokoro' ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : undefined}
          >
            🎙️ {s.voiceEngine === 'kokoro' ? 'Natural' : s.voiceEngine === 'server' ? 'Server' : 'Device'}
          </button>
          <div className="flex min-w-0 flex-1 flex-col">
            <input type="range" min={0} max={Math.max(0, blocks.length - 1)} value={cur} onChange={(e) => player?.seek(Number(e.target.value), 0, false)} aria-label="Position in book" />
            <div className="flex justify-between text-xs" style={{ color: 'var(--muted)' }}>
              <span>
                {pct}% · ¶ {cur + 1}/{blocks.length}
              </span>
              <span className="hidden sm:inline">
                {markOnly ? '🖍️ read & mark' : s.mode === 'read' ? '🎧 just reading' : s.mode === 'language' ? '🗣️ language teacher' : '📘 study teacher'}
              </span>
            </div>
          </div>
          <div className="hidden items-center gap-1 md:flex">
            <button className="btn btn-ghost px-2" onClick={() => s.update({ fontSize: Math.max(20, s.fontSize - 2) })} aria-label="Smaller text">
              A−
            </button>
            <button className="btn btn-ghost px-2 text-lg" onClick={() => s.update({ fontSize: Math.min(72, s.fontSize + 2) })} aria-label="Bigger text">
              A+
            </button>
          </div>
        </div>
      </nav>

      {board && <ConceptBoard title={rec.title} blocks={blocks} chapterTitles={chapterTitles} notes={notes} upTo={cur} upToChar={ps.charIndex} onJump={(b) => (playerRef.current?.seek(b, 0, false), setBoard(false))} onClose={() => setBoard(false)} />}
      {settingsOpen && (
        <Modal title="Settings" wide onClose={() => setSettingsOpen(false)}>
          <SettingsPanel />
        </Modal>
      )}
      {recap && (
        <RecapQuiz
          items={recap}
          onSpeak={(t) => engine.speak({ text: t, rate: getSettings().rate, lang, voiceURI: voiceIds(getSettings()).teacherVoiceURI })}
          onDone={() => {
            engine.cancel();
            setRecap(null);
            if (playerRef.current && playerRef.current.state.phase === 'paused-for-recap') playerRef.current.play();
          }}
        />
      )}
    </div>
  );
}

const NONE: { start: number; end: number }[] = [];
const NO_BANDS: Band[] = [];
