import type { Block, BookDoc, Chapter } from '../model/book';
import { splitLong } from '../text/segment';

export interface IngestInput {
  name: string;
  type?: string;
  data: ArrayBuffer;
}

export type Progress = (msg: string, fraction?: number) => void;

export function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Untitled';
}

export function cleanText(s: string): string {
  return s
    .replace(/­/g, '') // soft hyphen
    .replace(/[​﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const CHAPTER_RE = /^(chapter|chap\.|part|book|section|lesson|unit|prologue|epilogue|introduction|preface)\b[\s.:\-–—]*([0-9ivxlcdm]+\b)?/i;

export function looksLikeChapterHeading(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 80) return false;
  if (CHAPTER_RE.test(t)) return true;
  // SHORT ALL-CAPS LINES are usually headings in plain-text books.
  const letters = t.replace(/[^\p{L}]/gu, '');
  return letters.length >= 4 && t.length <= 60 && letters === letters.toUpperCase() && /\p{Lu}/u.test(letters) && !/[.!?,;]$/.test(t);
}

/** Builds chapters from a stream of blocks, starting a new chapter at top-level headings. */
export class ChapterBuilder {
  chapters: Chapter[] = [];
  private cur: Chapter | null = null;
  constructor(private headingSplitLevel = 2) {}

  add(block: Block) {
    // Code keeps its line breaks and indentation.
    const text = block.type === 'code' ? block.text.replace(/\s+$/, '').replace(/^\n+/, '') : cleanText(block.text);
    if (!text.trim()) return;
    const b = { ...block, text };
    if (b.type === 'heading' && (b.level ?? 1) <= this.headingSplitLevel) {
      if (!this.cur || this.cur.blocks.some((x) => x.type !== 'heading')) {
        this.cur = { title: text, blocks: [] };
        this.chapters.push(this.cur);
      }
    }
    if (!this.cur) {
      this.cur = { title: '', blocks: [] };
      this.chapters.push(this.cur);
    }
    this.cur.blocks.push(b);
  }

  newChapter(title: string) {
    this.cur = { title, blocks: [] };
    this.chapters.push(this.cur);
  }
}

/** Final clean-up shared by every format: drop empties, split huge paragraphs, title chapters. */
export function normalizeDoc(doc: BookDoc): BookDoc {
  const chapters: Chapter[] = [];
  for (const ch of doc.chapters) {
    const blocks: Block[] = [];
    for (const b of ch.blocks) {
      const text = b.type === 'code' ? b.text.replace(/\s+$/, '') : cleanText(b.text);
      if (!text.trim()) continue;
      if (b.type === 'paragraph' || b.type === 'quote' || b.type === 'list') {
        for (const piece of splitLong(text, 900, doc.lang)) blocks.push({ ...b, text: piece });
      } else blocks.push({ ...b, text });
    }
    if (!blocks.length) continue;
    chapters.push({ title: ch.title || blocks.find((x) => x.type === 'heading')?.text || `Part ${chapters.length + 1}`, blocks });
  }
  return { ...doc, title: doc.title || 'Untitled', chapters: chapters.length ? chapters : [{ title: 'Empty', blocks: [{ type: 'paragraph', text: 'This file has no readable text.' }] }] };
}

export function decodeText(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
