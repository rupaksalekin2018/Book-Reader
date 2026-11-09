import type { FlatBlock } from '../model/book';
import type { TeacherNotes } from '../teacher/notes';
import { findPhrase } from '../text/segment';

interface Props {
  title: string;
  blocks: FlatBlock[];
  chapterTitles: string[];
  notes: Record<number, TeacherNotes>;
  upTo: number;
  /** Reading position inside block `upTo`: only words already read there are shown. */
  upToChar: number;
  onJump: (block: number) => void;
  onClose: () => void;
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Everything the teacher has explained so far, grouped by chapter. Click to jump back. */
export function ConceptBoard({ title, blocks, chapterTitles, notes, upTo, upToChar, onJump, onClose }: Props) {
  const entries = Object.entries(notes)
    .map(([b, n]) => ({ block: Number(b), n }))
    .map(({ block, n }) => {
      if (block !== upTo) return { block, n };
      // Current paragraph: only what the teacher has reached so far.
      const text = blocks[block]?.text ?? '';
      const vocab = n.vocab.filter((v) => (findPhrase(text, v.word)?.start ?? Infinity) <= upToChar);
      return { block, n: { ...n, vocab, keyIdeas: [], connections: [], checkQuestion: undefined } };
    })
    .filter((e) => e.block <= upTo && (e.n.vocab.length || e.n.keyIdeas.length || e.n.connections.length))
    .sort((a, b) => a.block - b.block);
  const byChapter = new Map<number, typeof entries>();
  for (const e of entries) {
    const ch = blocks[e.block]?.chapterIndex ?? 0;
    byChapter.set(ch, [...(byChapter.get(ch) ?? []), e]);
  }
  const vocab = entries.flatMap((e) => e.n.vocab);

  const exportMd = () => {
    const lines = [`# ${title}: study notes`, ''];
    for (const [ch, list] of byChapter) {
      lines.push(`## ${chapterTitles[ch] || `Part ${ch + 1}`}`, '');
      for (const { n } of list) {
        n.vocab.forEach((v) => lines.push(`- **${v.word}** = ${v.meaning}${v.pron ? ` (say "${v.pron}")` : ''}${v.emoji ? ` ${v.emoji}` : ''}`));
        n.keyIdeas.forEach((k) => lines.push(`- ★ ${k.text}`));
        n.connections.forEach((c) => lines.push(`- 🔗 ${c.from} → ${c.to}${c.note ? `: ${c.note}` : ''}`));
        if (n.checkQuestion) lines.push(`- ❓ ${n.checkQuestion}`);
      }
      lines.push('');
    }
    download(`${title} - notes.md`, lines.join('\n'), 'text/markdown');
  };
  const exportCsv = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    download(`${title} - flashcards.csv`, ['word,meaning,pronunciation', ...vocab.map((v) => [v.word, v.meaning, v.pron ?? ''].map(esc).join(','))].join('\n'), 'text/csv');
  };

  return (
    <aside className="chrome fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col shadow-2xl fade-in" aria-label="Concept board">
      <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}>
        <h2 className="text-lg font-bold">🗂️ What we learned</h2>
        <button className="btn btn-ghost px-2 text-xl" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="flex gap-2 border-b px-4 py-2 text-sm" style={{ borderColor: 'var(--line)' }}>
        <button className="btn btn-ghost border px-2 py-1" style={{ borderColor: 'var(--line)' }} onClick={exportMd} disabled={!entries.length}>
          ⬇️ Notes (.md)
        </button>
        <button className="btn btn-ghost border px-2 py-1" style={{ borderColor: 'var(--line)' }} onClick={exportCsv} disabled={!vocab.length}>
          ⬇️ Flashcards (.csv)
        </button>
        <span className="ml-auto self-center" style={{ color: 'var(--muted)' }}>
          {vocab.length} words
        </span>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {!entries.length && <p style={{ color: 'var(--muted)' }}>Notes will collect here as the teacher explains words and ideas.</p>}
        {[...byChapter].map(([ch, list]) => (
          <section key={ch} className="mb-5">
            <h3 className="label mb-2">{chapterTitles[ch] || `Part ${ch + 1}`}</h3>
            <ul className="space-y-1">
              {list.flatMap(({ block, n }) => [
                ...n.vocab.map((v, i) => (
                  <li key={`${block}v${i}`}>
                    <button className="note w-full rounded px-1 text-left text-2xl hover:bg-[var(--line)]" onClick={() => onJump(block)}>
                      <b>{v.word}</b> = {v.meaning} {v.emoji}
                      {v.pron && <span className="text-xl opacity-75"> · “{v.pron}”</span>}
                    </button>
                  </li>
                )),
                ...n.keyIdeas.map((k, i) => (
                  <li key={`${block}k${i}`}>
                    <button className="note w-full rounded px-1 text-left text-2xl hover:bg-[var(--line)]" style={{ color: 'var(--note-ink-2)' }} onClick={() => onJump(block)}>
                      ★ {k.text}
                    </button>
                  </li>
                )),
                ...n.connections.map((c, i) => (
                  <li key={`${block}c${i}`}>
                    <button className="note w-full rounded px-1 text-left text-2xl hover:bg-[var(--line)]" style={{ color: 'var(--note-ink-2)' }} onClick={() => onJump(block)}>
                      🔗 {c.from} → {c.to}
                      {c.note && <span className="text-xl opacity-80">: {c.note}</span>}
                    </button>
                  </li>
                )),
              ])}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}
