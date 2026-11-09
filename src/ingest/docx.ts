import type { BookDoc } from '../model/book';
import { parseHtmlString } from './html';

export async function parseDocx(data: ArrayBuffer, title: string): Promise<BookDoc> {
  const mammoth = await import('mammoth');
  // The browser build of mammoth reads `arrayBuffer`; its Node build (used by tests) reads `buffer`.
  const NodeBuffer = (globalThis as { Buffer?: { from(d: ArrayBuffer): unknown } }).Buffer;
  const input = { arrayBuffer: data, ...(NodeBuffer ? { buffer: NodeBuffer.from(data) } : {}) } as { arrayBuffer: ArrayBuffer };
  const { value } = await mammoth.convertToHtml(input);
  const doc = parseHtmlString(`<html><body>${value}</body></html>`, title);
  return { ...doc, title };
}
