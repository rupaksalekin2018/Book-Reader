/** Geometry + hand-drawn SVG path helpers for the teacher's "ink". */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Rects (one per text line) covering chars [start, end) of a rendered block, relative to `origin`. */
export function rangeBoxes(origin: DOMRect, blockEl: Element, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  for (const el of Array.from(blockEl.querySelectorAll<HTMLElement>('[data-s]'))) {
    const s = Number(el.dataset.s);
    const e = Number(el.dataset.e);
    if (s >= end || e <= start) continue;
    for (const r of Array.from(el.getClientRects())) {
      const b = { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
      const line = boxes.find((x) => Math.abs(x.y - b.y) < b.h * 0.5);
      if (line) {
        const right = Math.max(line.x + line.w, b.x + b.w);
        line.x = Math.min(line.x, b.x);
        line.w = right - line.x;
      } else boxes.push(b);
    }
  }
  return boxes;
}

/** Deterministic pseudo-random numbers so a mark looks the same on every render. */
export function seeded(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Smooth curve through points (Catmull-Rom → cubic Bézier). */
export function smoothPath(pts: [number, number][], closed = false): string {
  if (pts.length < 2) return '';
  const p = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  let d = `M${p[1][0].toFixed(1)},${p[1][1].toFixed(1)}`;
  for (let i = 1; i < p.length - 2; i++) {
    const [x0, y0] = p[i - 1];
    const [x1, y1] = p[i];
    const [x2, y2] = p[i + 1];
    const [x3, y3] = p[i + 2];
    d += ` C${(x1 + (x2 - x0) / 6).toFixed(1)},${(y1 + (y2 - y0) / 6).toFixed(1)} ${(x2 - (x3 - x1) / 6).toFixed(1)},${(y2 - (y3 - y1) / 6).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
  }
  return d;
}

export function underlinePath(b: Box, key: string): string {
  const r = seeded(key);
  const y = b.y + b.h * 0.92;
  const pts: [number, number][] = [];
  const n = Math.max(3, Math.round(b.w / 40));
  for (let i = 0; i <= n; i++) pts.push([b.x - 2 + ((b.w + 4) * i) / n, y + (r() - 0.5) * 3 + (i === n ? -1.5 : 0)]);
  return smoothPath(pts);
}

export function circlePath(b: Box, key: string): string {
  const r = seeded(key);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const rx = b.w / 2 + 10;
  const ry = b.h / 2 + 4;
  const pts: [number, number][] = [];
  const start = -0.6 + r() * 0.3;
  const steps = 14;
  for (let i = 0; i <= steps + 2; i++) {
    const a = start + (i / steps) * Math.PI * 2;
    const k = 1 + (r() - 0.5) * 0.08 + (i > steps ? 0.06 : 0); // overshoot like a real pen
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smoothPath(pts);
}

export function boxPath(b: Box, key: string): string {
  const r = seeded(key);
  const j = () => (r() - 0.5) * 3;
  const x0 = b.x - 5;
  const y0 = b.y - 2;
  const x1 = b.x + b.w + 5;
  const y1 = b.y + b.h + 2;
  return `M${x0 + j()},${y0 + j()} L${x1 + j()},${y0 + j()} L${x1 + j()},${y1 + j()} L${x0 + j()},${y1 + j()} Z`;
}

export function highlightPath(b: Box, key: string): string {
  const r = seeded(key);
  const y = b.y + b.h * 0.55;
  return `M${b.x - 2},${y + (r() - 0.5) * 2} L${b.x + b.w + 2},${y + (r() - 0.5) * 2}`;
}

/**
 * Arrow from a word to its margin note. It runs along the gap under the text line
 * (so it never strikes through words), then curves up to the note. Returns [path, arrowhead].
 */
export function arrowPaths(word: Box, textRight: number, x2: number, y2: number): [string, string] {
  const x1 = word.x + word.w;
  const y1 = word.y + word.h * 0.92;
  const gapY = word.y + word.h + 3;
  const run = Math.max(x1 + 6, textRight);
  const dx = Math.max(18, (x2 - run) * 0.5);
  const body = `M${x1},${y1} Q${x1 + 6},${gapY} ${x1 + 14},${gapY} L${run},${gapY} C${run + dx},${gapY} ${x2 - dx},${y2} ${x2},${y2}`;
  const head = `M${x2 - 9},${y2 - 5} L${x2},${y2} L${x2 - 9},${y2 + 5}`;
  return [body, head];
}

/** Arc that links two phrases in the text (e.g. "cyclone cellar" ↔ "cyclone"). */
export function linkArc(a: Box, b: Box): [string, string] {
  const ax = a.x + a.w / 2;
  const ay = a.y + 2;
  const bx = b.x + b.w / 2;
  const by = b.y + 2;
  const lift = Math.min(70, 26 + Math.abs(ax - bx) * 0.12 + Math.abs(ay - by) * 0.1);
  const cx = (ax + bx) / 2;
  const cy = Math.min(ay, by) - lift;
  const body = `M${ax},${ay} Q${cx},${cy} ${bx},${by}`;
  // arrowhead pointing along the curve's end tangent
  const tx = bx - cx;
  const ty = by - cy;
  const len = Math.hypot(tx, ty) || 1;
  const ux = tx / len;
  const uy = ty / len;
  const head = `M${bx - ux * 9 - uy * 5},${by - uy * 9 + ux * 5} L${bx},${by} L${bx - ux * 9 + uy * 5},${by - uy * 9 - ux * 5}`;
  return [body, head];
}
