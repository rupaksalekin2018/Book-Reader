import { useEffect, useLayoutEffect, useReducer, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { arrowPaths, boxPath, circlePath, highlightPath, linkArc, rangeBoxes, underlinePath, type Box } from './ink';

export interface InkItem {
  key: string;
  block: number;
  kind: 'vocab' | 'idea' | 'conn';
  range: { start: number; end: number } | null;
  /** Target phrase for connections. */
  to?: { block: number; start: number; end: number } | null;
  mark: 'underline' | 'circle' | 'box' | 'highlight';
  title: string;
  meaning?: string;
  pron?: string;
  emoji?: string;
  /** Show in the margin (otherwise only the mark in the text is drawn). */
  inMargin: boolean;
  /** Draw a connector line to the margin note. */
  arrow: boolean;
  speaking: boolean;
}

interface Layout {
  marks: { key: string; d: string; kind: InkItem['mark']; color: string; speaking: boolean }[];
  arrows: { key: string; body: string; head: string; color: string; speaking: boolean }[];
  notes: Record<string, number>;
  pen: { x: number; y: number; size: number } | null;
}

const EMPTY: Layout = { marks: [], arrows: [], notes: {}, pen: null };

export function TeacherInk({
  sheetRef,
  marginRef,
  items,
  active,
  showPen,
  wide,
  layoutKey,
}: {
  sheetRef: RefObject<HTMLDivElement | null>;
  marginRef: RefObject<HTMLDivElement | null>;
  items: InkItem[];
  active: { block: number; start: number } | null;
  showPen: boolean;
  wide: boolean;
  layoutKey: string;
}) {
  const [layout, setLayout] = useState<Layout>(EMPTY);
  const noteRefs = useRef(new Map<string, HTMLDivElement>());
  const [tick, bump] = useReducer((x: number) => x + 1, 0);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const ro = new ResizeObserver(() => bump());
    ro.observe(sheet);
    document.fonts?.ready.then(() => bump());
    return () => ro.disconnect();
  }, [sheetRef]);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const origin = sheet.getBoundingClientRect();
    const marginBox = marginRef.current?.getBoundingClientRect();
    const marginX = marginBox ? marginBox.left - origin.left : origin.width;
    const marginTop = marginBox ? marginBox.top - origin.top : 0;
    const next: Layout = { marks: [], arrows: [], notes: {}, pen: null };

    const blockEl = (b: number) => sheet.querySelector(`[data-block="${b}"]`);
    const anchors: { item: InkItem; boxes: Box[] }[] = [];
    for (const item of items) {
      const el = blockEl(item.block);
      if (!el || !item.range) continue;
      const boxes = rangeBoxes(origin, el, item.range.start, item.range.end);
      if (!boxes.length) continue;
      anchors.push({ item, boxes });
      const color = item.kind === 'vocab' ? 'var(--note-ink)' : 'var(--note-ink-2)';
      boxes.forEach((b, i) => {
        const k = `${item.key}:${i}`;
        const d = item.mark === 'circle' ? circlePath(b, k) : item.mark === 'box' ? boxPath(b, k) : item.mark === 'highlight' ? highlightPath(b, k) : underlinePath(b, k);
        next.marks.push({ key: k, d, kind: item.mark, color, speaking: item.speaking });
      });
      if (item.kind === 'conn' && item.to) {
        const tel = blockEl(item.to.block);
        const tb = tel ? rangeBoxes(origin, tel, item.to.start, item.to.end) : [];
        if (tb.length) {
          const [body, head] = linkArc(boxes[0], tb[0]);
          next.arrows.push({ key: `${item.key}:link`, body, head, color, speaking: item.speaking });
          tb.forEach((b, i) => next.marks.push({ key: `${item.key}:to:${i}`, d: underlinePath(b, `${item.key}:to:${i}`), kind: 'underline', color, speaking: item.speaking }));
        }
      }
    }

    // Stack margin notes next to their words without overlapping.
    if (wide) {
      let bottom = -Infinity;
      const placed = anchors.filter((a) => a.item.inMargin).sort((a, b) => a.boxes[0].y - b.boxes[0].y || a.boxes[0].x - b.boxes[0].x);
      for (const { item, boxes } of placed) {
        const h = noteRefs.current.get(item.key)?.offsetHeight ?? 48;
        const want = boxes[0].y + boxes[0].h / 2 - 18;
        const y = Math.max(want, bottom + 10);
        next.notes[item.key] = y - marginTop;
        bottom = y + h;
        if (item.arrow) {
          const last = boxes[boxes.length - 1];
          const [body, head] = arrowPaths(last, marginX - 30, marginX + 2, y + 18);
          next.arrows.push({ key: `${item.key}:arrow`, body, head, color: item.kind === 'vocab' ? 'var(--note-ink)' : 'var(--note-ink-2)', speaking: item.speaking });
        }
      }
    }

    if (showPen && active) {
      const w = sheet.querySelector(`[data-b="${active.block}"][data-s="${active.start}"]`);
      if (w) {
        const r = w.getBoundingClientRect();
        next.pen = { x: r.left - origin.left + Math.min(r.width * 0.5, 24), y: r.bottom - origin.top - 2, size: Math.max(70, r.height * 2.4) };
      }
    }

    if (JSON.stringify(next) !== JSON.stringify(layout)) setLayout(next);
  });

  void tick;
  void layoutKey;

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible" aria-hidden="true">
        {layout.marks.map((m) => (
          <path
            key={m.key}
            d={m.d}
            className="draw-line"
            fill="none"
            stroke={m.color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={m.kind === 'highlight' ? 14 : m.speaking ? 3.2 : 2.2}
            opacity={m.kind === 'highlight' ? 0.22 : 0.9}
          />
        ))}
        {layout.arrows.map((a) => (
          <g key={a.key} opacity={a.speaking ? 0.95 : 0.45}>
            <path d={a.body} className="draw-line" fill="none" stroke={a.color} strokeWidth={a.speaking ? 2.2 : 1.6} strokeLinecap="round" strokeDasharray={a.key.endsWith(':link') ? '5 5' : undefined} />
            <path d={a.head} fill="none" stroke={a.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
      </svg>

      {wide && marginRef.current && (
        <MarginNotes items={items.filter((i) => i.inMargin && layout.notes[i.key] != null)} tops={layout.notes} noteRefs={noteRefs.current} container={marginRef.current} />
      )}

      {layout.pen && <Pen {...layout.pen} />}
    </>
  );
}


function MarginNotes({ items, tops, noteRefs, container }: { items: InkItem[]; tops: Record<string, number>; noteRefs: Map<string, HTMLDivElement>; container: HTMLElement }) {
  return createPortal(
    <>
      {items.map((it) => (
        <div
          key={it.key}
          ref={(el) => {
            if (el) noteRefs.set(it.key, el);
            else noteRefs.delete(it.key);
          }}
          className={`note write-on absolute left-1 right-0 ${it.speaking ? 'speaking' : ''}`}
          style={{ top: tops[it.key], transition: 'top 0.3s', color: it.kind === 'vocab' ? 'var(--note-ink)' : 'var(--note-ink-2)' }}
        >
          <NoteContent item={it} />
        </div>
      ))}
    </>,
    container,
  );
}

export function NoteContent({ item }: { item: InkItem }) {
  if (item.kind === 'vocab')
    return (
      <div className="text-[1.65rem]">
        <span className="font-bold">{item.title}</span> = {item.meaning} {item.emoji && <span className="not-italic">{item.emoji}</span>}
        {item.pron && <div className="text-[1.35rem] opacity-80">say “{item.pron}”</div>}
      </div>
    );
  if (item.kind === 'idea')
    return (
      <div className="rounded-md border-2 border-dashed px-2 py-1 text-[1.5rem]" style={{ borderColor: 'currentColor' }}>
        ★ {item.title}
      </div>
    );
  return (
    <div className="text-[1.5rem]">
      🔗 {item.title}
      {item.meaning && <div className="text-[1.3rem] opacity-85">{item.meaning}</div>}
    </div>
  );
}

function Pen({ x, y, size }: { x: number; y: number; size: number }) {
  // Tip of the pen is at (0,0); the body runs down and to the right, like a hand holding it.
  return (
    <svg className="pen" width={size} height={size} viewBox="0 0 100 100" style={{ transform: `translate(${x}px, ${y}px)`, overflow: 'visible', opacity: 0.78 }} aria-hidden="true">
      <g transform="rotate(-38)">
        <path d="M0,0 L5,12 L-5,12 Z" fill="#c9c2b4" />
        <path d="M-1.2,0 L1.2,0 L0.6,4 L-0.6,4Z" fill="var(--pen)" />
        <rect x="-6" y="12" width="12" height="14" rx="2" fill="#2a2a2a" />
        <rect x="-6.5" y="26" width="13" height="78" rx="4" fill="#111" />
        <rect x="-2" y="30" width="4" height="40" rx="2" fill="#3a3a3a" />
        <rect x="5" y="34" width="3" height="34" rx="1.5" fill="#9a9a9a" />
      </g>
    </svg>
  );
}
