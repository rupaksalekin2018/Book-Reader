import { describe, expect, it } from 'vitest';
import { MARKER_COLORS, markerBands } from '../src/ui/marker';

const text = 'First sentence here. Second one now. Third.';

describe('markerBands', () => {
  it('marks nothing before reading starts', () => {
    expect(markerBands(text, 0, -1, -1)).toEqual([]);
  });
  it('sweeps along the current sentence up to the word being read', () => {
    const at = text.indexOf('one');
    const bands = markerBands(text, 0, at, at + 3);
    expect(bands.map((b) => text.slice(b.start, b.end))).toEqual(['First sentence here.', 'Second one']);
  });
  it('colours every sentence of a finished block, a different colour each', () => {
    const bands = markerBands(text, 2, Infinity, Infinity);
    expect(bands.map((b) => text.slice(b.start, b.end))).toEqual(['First sentence here.', 'Second one now.', 'Third.']);
    expect(new Set(bands.map((b) => b.color)).size).toBe(3);
    bands.forEach((b) => expect(MARKER_COLORS).toContain(b.color));
  });
});
