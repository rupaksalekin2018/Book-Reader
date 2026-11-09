import { memo, useMemo } from 'react';
import type { FlatBlock } from '../model/book';
import { segmentWords, type SentenceSpan } from '../text/segment';

interface Props {
  block: FlatBlock;
  /** Start char of the word being read (current block only), else -1. */
  activeStart: number;
  /** Words before this char count as "read" (current block), Infinity for past blocks, -1 for upcoming. */
  focusClass: string;
  /** Current sentence (sentence focus mode, current block only). */
  sentence: SentenceSpan | null;
  /** Char ranges to show as "teacher words" (bold-ish ink colour once revealed). */
  marked: { start: number; end: number }[];
  lang?: string;
  onWord: (block: number, char: number) => void;
}

/** One paragraph/heading rendered as clickable word spans with char offsets in data attributes. */
export const BlockView = memo(function BlockView({ block, activeStart, focusClass, sentence, marked, lang, onWord }: Props) {
  const words = useMemo(() => segmentWords(block.text, lang), [block.text, lang]);
  const text = block.text;

  const nodes: React.ReactNode[] = [];
  let pos = 0;
  for (const w of words) {
    if (w.start > pos) nodes.push(text.slice(pos, w.start));
    const inSentence = !sentence || (w.start >= sentence.start && w.start < sentence.end);
    const isMarked = marked.some((m) => w.start < m.end && w.end > m.start);
    nodes.push(
      <span
        key={w.start}
        className={`w${w.start === activeStart ? ' active' : ''}${inSentence ? '' : ' dim-soft'}${isMarked ? ' font-semibold' : ''}`}
        data-b={block.index}
        data-s={w.start}
        data-e={w.end}
        onClick={() => onWord(block.index, w.start)}
      >
        {w.text}
      </span>,
    );
    pos = w.end;
  }
  if (pos < text.length) nodes.push(text.slice(pos));

  const common = { 'data-block': block.index, className: `relative ${focusClass}` } as const;
  switch (block.type) {
    case 'heading':
      return (
        <h2 {...common} className={`${common.className} font-bold leading-tight`} style={{ fontSize: block.level && block.level > 2 ? '1.05em' : '1.3em', margin: '0.6em 0 0.5em' }}>
          {nodes}
        </h2>
      );
    case 'list':
      return (
        <p {...common} style={{ margin: '0 0 0.5em', paddingLeft: '1.2em', textIndent: '-0.9em' }}>
          <span aria-hidden="true" style={{ color: 'var(--accent)' }}>
            •{' '}
          </span>
          {nodes}
        </p>
      );
    case 'quote':
      return (
        <blockquote {...common} className={`${common.className} italic`} style={{ margin: '0 0 0.9em', paddingLeft: '0.8em', borderLeft: '4px solid var(--line)' }}>
          {nodes}
        </blockquote>
      );
    case 'code':
      return (
        <pre {...common} className={`${common.className} overflow-x-auto rounded-lg p-3 text-[0.6em]`} style={{ background: 'var(--line)', margin: '0 0 0.9em', whiteSpace: 'pre-wrap' }}>
          {nodes}
        </pre>
      );
    default:
      return (
        <p {...common} style={{ margin: '0 0 0.9em' }}>
          {nodes}
        </p>
      );
  }
});
