import { memo, useMemo, useState } from 'react';
import type { UserNote } from '../../db';
import type { FlatBlock } from '../../model/book';
import { mathSpeech, splitParts, type SpeechOptions, type Target } from '../../paper/parts';
import { highlightLines, renderTex } from '../../paper/render';
import { segmentWords } from '../../text/segment';

interface Props {
  block: FlatBlock;
  macros?: Record<string, string>;
  active: boolean;
  target: Target | null;
  aiNotes: UserNote[];
  noteCount: number;
  speech: SpeechOptions;
  explaining: boolean;
  onPlayFrom: (block: number) => void;
  onNote: (block: number) => void;
  onExplain: (block: number) => void;
  onDeleteNote: (id: number) => void;
  onSpeak: (text: string) => void;
}

/** Text with $inline maths$ rendered (used for AI explanations and note quotes). */
export function RichText({ text, macros }: { text: string; macros?: Record<string, string> }) {
  return (
    <>
      {splitParts(text).map((p, i) =>
        p.kind === 'math' ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: renderTex(p.tex, false, macros) }} />
        ) : p.kind === 'cite' ? (
          <sup key={i}>[{p.nums.replace(/,/g, ', ')}]</sup>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function Prose({ block, macros, target }: { block: FlatBlock; macros?: Record<string, string>; target: Target | null }) {
  const parts = useMemo(() => splitParts(block.text), [block.text]);
  const words = useMemo(() => parts.map((p) => (p.kind === 'text' ? segmentWords(p.text) : [])), [parts]);
  let activeWord = -1;
  if (target?.kind === 'word') for (const w of words[target.part] ?? []) if (w.start <= target.char) activeWord = w.start;
  return (
    <>
      {parts.map((p, i) => {
        if (p.kind === 'math') {
          const on = target && (target.kind === 'part' || target.kind === 'word') && target.part === i;
          return <span key={i} className={`imath${on ? ' on' : ''}`} dangerouslySetInnerHTML={{ __html: renderTex(p.tex, false, macros) }} />;
        }
        if (p.kind === 'cite') return <sup key={i} className="cite">[{p.nums.replace(/,/g, ', ')}]</sup>;
        if (p.kind === 'umath') return <span key={i} className={`imath umath${target?.kind === 'part' && target.part === i ? ' on' : ''}`}>{p.text}</span>;
        if (p.kind === 'say')
          return (
            <span key={i} className={`pw${target?.kind === 'part' && target.part === i ? ' on' : ''}`} title={`Read as: ${p.spoken}`}>
              {p.text}
            </span>
          );
        const ws = words[i];
        const nodes: React.ReactNode[] = [];
        let pos = 0;
        for (const w of ws) {
          if (w.start > pos) nodes.push(p.text.slice(pos, w.start));
          nodes.push(
            <span key={w.start} className={`pw${target?.kind === 'word' && target.part === i && w.start === activeWord ? ' on' : ''}`}>
              {w.text}
            </span>,
          );
          pos = w.end;
        }
        if (pos < p.text.length) nodes.push(p.text.slice(pos));
        return <span key={i}>{nodes}</span>;
      })}
    </>
  );
}

function CodeBlock({ block, activeLine, macros }: { block: FlatBlock; activeLine: number; macros?: Record<string, string> }) {
  const { html, language } = useMemo(() => highlightLines(block.text, block.lang), [block.text, block.lang]);
  const isTable = block.lang === 'table';
  const pseudo = block.lang === 'pseudocode';
  const lines = block.text.split('\n');
  return (
    <div className="paper-code" data-lang={language ?? ''}>
      <div className="paper-code-lang">{isTable ? 'table' : language || 'code'}</div>
      <pre>
        {html.map((h, i) => (
          <div key={i} className={`cl${i === activeLine ? ' on' : ''}`} data-line={i}>
            {!isTable && <span className="ln">{i + 1}</span>}
            {pseudo ? (
              <code className="pseudo">
                <RichText text={lines[i]} macros={macros} />
              </code>
            ) : (
              <code dangerouslySetInnerHTML={{ __html: h || ' ' }} />
            )}
          </div>
        ))}
      </pre>
    </div>
  );
}

export const PaperBlock = memo(function PaperBlock(p: Props) {
  const { block, macros, active, target } = p;
  const [showSpoken, setShowSpoken] = useState(false);
  const isMath = block.type === 'math';
  const isCode = block.type === 'code';

  let content: React.ReactNode;
  if (isMath) {
    content = (
      <div className={`paper-eq${active ? ' on' : ''}`}>
        {block.format === 'text' ? <code className="umath-block">{block.text}</code> : <div className="eq-body" dangerouslySetInnerHTML={{ __html: renderTex(block.text, true, macros) }} />}
        {block.number && <span className="eq-no">({block.number})</span>}
      </div>
    );
  } else if (isCode) {
    content = <CodeBlock block={block} macros={macros} activeLine={active && target?.kind === 'line' ? target.line : -1} />;
  } else {
    const Tag = block.type === 'heading' ? (`h${Math.min(5, (block.level ?? 1) + 1)}` as 'h2') : block.type === 'list' ? 'li' : 'p';
    content = (
      <Tag className={`paper-${block.type}`}>
        <Prose block={block} macros={macros} target={active ? target : null} />
      </Tag>
    );
  }

  return (
    <div className={`paper-block group${active ? ' active' : ''}`} data-pblock={block.index}>
      {content}
      <div className="paper-tools" aria-label="Block actions">
        <button onClick={() => p.onPlayFrom(block.index)} title="Read aloud from here">
          ▶
        </button>
        <button onClick={() => p.onNote(block.index)} title="Add a note" data-testid={`note-${block.index}`}>
          📝{p.noteCount ? <span className="cnt">{p.noteCount}</span> : null}
        </button>
        {(isMath || isCode || block.type === 'paragraph') && (
          <button onClick={() => p.onExplain(block.index)} title="Explain with AI" disabled={p.explaining} data-testid={`explain-${block.index}`}>
            {p.explaining ? '⏳' : '🧑‍🏫'}
          </button>
        )}
        {(isMath || isCode) && (
          <button onClick={() => navigator.clipboard?.writeText(block.text)} title={isMath ? 'Copy LaTeX' : 'Copy code'}>
            📋
          </button>
        )}
        {isMath && (
          <button onClick={() => setShowSpoken((v) => !v)} title="How this equation is read aloud" aria-pressed={showSpoken}>
            🔈
          </button>
        )}
      </div>
      {isMath && showSpoken && <p className="eq-spoken">🔈 {mathSpeech(block.text, { ...p.speech, math: 'spoken' }, block.format)}</p>}
      {p.aiNotes.map((n) => (
        <div key={n.id} className="ai-note">
          <div className="ai-head">
            🧑‍🏫 AI explanation
            <button onClick={() => p.onSpeak(n.text)} title="Read the explanation aloud">
              🔊
            </button>
            <button onClick={() => n.id && p.onDeleteNote(n.id)} title="Remove">
              ✕
            </button>
          </div>
          {n.text.split(/\n+/).map((line, i) => (
            <p key={i}>
              <RichText text={line} macros={macros} />
            </p>
          ))}
        </div>
      ))}
    </div>
  );
});
