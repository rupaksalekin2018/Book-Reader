import { useState } from 'react';
import { Modal } from './Modal';

export interface RecapItem {
  question: string;
  hints: string[];
}

/** Quick active-recall pause: think about a question, peek at the key ideas, carry on. */
export function RecapQuiz({ items, onDone, onSpeak }: { items: RecapItem[]; onDone: () => void; onSpeak: (t: string) => void }) {
  const [i, setI] = useState(0);
  const [hint, setHint] = useState(false);
  const [answer, setAnswer] = useState('');
  const item = items[i];
  const last = i === items.length - 1;
  return (
    <Modal title={`🧠 Quick check (${i + 1}/${items.length})`} onClose={onDone}>
      <p className="hand text-3xl leading-tight" style={{ color: 'var(--note-ink)' }}>
        {item.question}
      </p>
      <button className="btn btn-ghost mt-1 px-2 py-1 text-sm" onClick={() => onSpeak(item.question)}>
        🔊 Read it to me
      </button>
      <textarea className="field mt-3 h-24" placeholder="Say it in your own words (optional)…" value={answer} onChange={(e) => setAnswer(e.target.value)} />
      {hint && item.hints.length > 0 && (
        <ul className="hand mt-3 space-y-1 text-2xl" style={{ color: 'var(--note-ink-2)' }}>
          {item.hints.map((h) => (
            <li key={h}>★ {h}</li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {item.hints.length > 0 && !hint && (
          <button className="btn btn-ghost" onClick={() => setHint(true)}>
            💡 Show key ideas
          </button>
        )}
        <button className="btn btn-ghost" onClick={onDone}>
          Skip
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            if (last) onDone();
            else {
              setI(i + 1);
              setHint(false);
              setAnswer('');
            }
          }}
        >
          {last ? 'Keep reading ▶' : 'Next question'}
        </button>
      </div>
    </Modal>
  );
}
