import { useEffect, useRef, useState } from 'react';
import type { UserNote } from '../../db';
import type { FlatBlock } from '../../model/book';
import { renderTex } from '../../paper/render';
import { RichText } from './PaperBlock';

const LABELS: { id: NonNullable<UserNote['label']>; text: string }[] = [
  { id: 'idea', text: '💡 Idea' },
  { id: 'question', text: '❓ Question' },
  { id: 'important', text: '⭐ Important' },
  { id: 'todo', text: '✅ To do' },
];

interface Props {
  notes: UserNote[];
  blocks: FlatBlock[];
  chapterTitles: string[];
  macros?: Record<string, string>;
  focusId: number | null;
  onChange: (n: UserNote) => void;
  onDelete: (id: number) => void;
  onJump: (block: number) => void;
  onExport: () => void;
  onClose?: () => void;
  summary: UserNote | null;
  onSummary: (text: string) => void;
}

function NoteCard({ n, macros, focus, onChange, onDelete, onJump, section }: { n: UserNote; macros?: Record<string, string>; focus: boolean; onChange: (n: UserNote) => void; onDelete: (id: number) => void; onJump: (b: number) => void; section: string }) {
  const [text, setText] = useState(n.text);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focus) {
      ref.current?.focus();
      ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [focus]);
  useEffect(() => setText(n.text), [n.text]);
  // Save while typing (debounced).
  useEffect(() => {
    if (text === n.text) return;
    const t = setTimeout(() => onChange({ ...n, text }), 500);
    return () => clearTimeout(t);
  }, [text, n, onChange]);

  return (
    <li className={`note-card kind-${n.kind}`} data-testid="note-card">
      <div className="flex items-center gap-1 text-xs" style={{ color: 'var(--muted)' }}>
        <button className="truncate text-left hover:underline" onClick={() => onJump(n.block)} title="Go to this part of the paper">
          ↪ {section}
        </button>
        <span className="ml-auto" />
        {n.kind === 'ai' ? (
          <span>🧑‍🏫 AI</span>
        ) : (
          <select className="rounded bg-transparent text-xs" value={n.label ?? ''} onChange={(e) => onChange({ ...n, label: (e.target.value || undefined) as UserNote['label'] })} aria-label="Label">
            <option value="">📝 Note</option>
            {LABELS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.text}
              </option>
            ))}
          </select>
        )}
        <button onClick={() => n.id && confirm('Delete this note?') && onDelete(n.id)} className="px-1" aria-label="Delete note" title="Delete">
          🗑️
        </button>
      </div>
      {n.quote &&
        (n.quoteKind === 'math' ? (
          <div className="note-quote overflow-x-auto" dangerouslySetInnerHTML={{ __html: renderTex(n.quote, true, macros) }} />
        ) : n.quoteKind === 'code' ? (
          <pre className="note-quote code">{n.quote.length > 400 ? `${n.quote.slice(0, 400)}…` : n.quote}</pre>
        ) : (
          <blockquote className="note-quote">
            <RichText text={n.quote.length > 400 ? `${n.quote.slice(0, 400)}…` : n.quote} macros={macros} />
          </blockquote>
        ))}
      {n.kind === 'ai' ? (
        <div className="text-sm">
          {n.text.split(/\n+/).map((l, i) => (
            <p key={i}>
              <RichText text={l} macros={macros} />
            </p>
          ))}
        </div>
      ) : (
        <textarea
          ref={ref}
          className="field mt-1 min-h-20 text-sm"
          value={text}
          placeholder="Write your note… ($x^2$ works for maths)"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== n.text && onChange({ ...n, text })}
          aria-label="Note text"
        />
      )}
    </li>
  );
}

export function NotesPanel(p: Props) {
  const [filter, setFilter] = useState<'all' | 'ai' | NonNullable<UserNote['label']>>('all');
  const [summary, setSummary] = useState(p.summary?.text ?? '');
  useEffect(() => setSummary(p.summary?.text ?? ''), [p.summary?.text]);
  useEffect(() => {
    if (summary === (p.summary?.text ?? '')) return;
    const t = setTimeout(() => p.onSummary(summary), 600);
    return () => clearTimeout(t);
  }, [summary, p]);

  const list = p.notes
    .filter((n) => n.block >= 0)
    .filter((n) => filter === 'all' || (filter === 'ai' ? n.kind === 'ai' : n.label === filter))
    .sort((a, b) => a.block - b.block || a.createdAt - b.createdAt);
  const sectionOf = (b: number) => p.chapterTitles[p.blocks[b]?.chapterIndex ?? 0] || 'Untitled section';

  return (
    <div className="flex h-full flex-col" aria-label="Notes">
      <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: 'var(--line)' }}>
        <h2 className="font-bold">🗒️ My notes</h2>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          {p.notes.filter((n) => n.block >= 0).length}
        </span>
        <button className="btn btn-primary ml-auto px-3 py-1 text-sm" onClick={p.onExport} data-testid="export-open">
          ⬇️ Export
        </button>
        {p.onClose && (
          <button className="btn btn-ghost px-2" onClick={p.onClose} aria-label="Close notes">
            ✕
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <label className="label" htmlFor="paper-summary">
          Summary of the whole paper
        </label>
        <textarea id="paper-summary" className="field mt-1 min-h-24 text-sm" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="In my own words, this paper shows that…" />
        <div className="mt-3 flex flex-wrap gap-1 text-xs">
          {(['all', 'ai', ...LABELS.map((l) => l.id)] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className="rounded-full border px-2 py-0.5" style={{ borderColor: filter === f ? 'var(--accent)' : 'var(--line)', background: filter === f ? 'var(--accent-soft)' : 'transparent' }}>
              {f === 'all' ? 'All' : f === 'ai' ? '🧑‍🏫 AI' : LABELS.find((l) => l.id === f)!.text}
            </button>
          ))}
        </div>
        {!list.length && (
          <p className="mt-4 text-sm" style={{ color: 'var(--muted)' }}>
            Select any text in the paper and press <b>📝 Note</b>, or use the 📝 button next to an equation or code block.
          </p>
        )}
        <ul className="mt-3 space-y-3">
          {list.map((n) => (
            <NoteCard key={n.id} n={n} macros={p.macros} focus={n.id === p.focusId} onChange={p.onChange} onDelete={p.onDelete} onJump={p.onJump} section={sectionOf(n.block)} />
          ))}
        </ul>
      </div>
    </div>
  );
}
