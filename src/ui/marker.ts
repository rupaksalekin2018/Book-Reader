import { segmentSentences } from '../text/segment';

/** A coloured highlighter stroke over chars [start, end) of a block. */
export interface Band {
  start: number;
  end: number;
  color: string;
}

/**
 * Highlighter colours (translucent, so they work on the paper, night and high-contrast themes).
 * Yellow, green, pink, blue, orange — a new colour for each sentence, like a student with a set of markers.
 */
export const MARKER_COLORS = ['rgba(255, 212, 0, 0.38)', 'rgba(52, 199, 89, 0.30)', 'rgba(255, 64, 129, 0.24)', 'rgba(41, 121, 255, 0.24)', 'rgba(255, 145, 0, 0.32)'];

/**
 * Bands for one block. `upTo` is how far reading has got in this block:
 * Infinity = fully read, -1 = not started, otherwise the char offset of the word being read
 * (that word is included, so the marker sweeps along with the voice).
 */
export function markerBands(text: string, blockIndex: number, upTo: number, wordEnd: number, lang?: string): Band[] {
  if (upTo < 0) return [];
  const bands: Band[] = [];
  segmentSentences(text, lang).forEach((s, i) => {
    if (s.start > upTo) return;
    const end = upTo === Infinity ? s.end : Math.min(s.end, Math.max(wordEnd, s.start));
    if (end > s.start) bands.push({ start: s.start, end, color: MARKER_COLORS[(blockIndex * 3 + i) % MARKER_COLORS.length] });
  });
  return bands;
}
