import type { TeacherNotes } from '../teacher/notes';

export type BlockType = 'heading' | 'paragraph' | 'list' | 'quote' | 'code';

export interface Block {
  type: BlockType;
  text: string;
  /** Heading level (1–6) when type === 'heading'. */
  level?: number;
  /** Optional pre-written teacher notes (used by the built-in sample book). */
  notes?: TeacherNotes;
}

export interface Chapter {
  title: string;
  blocks: Block[];
}

export interface BookDoc {
  title: string;
  author?: string;
  /** BCP-47 language tag if known (e.g. "en"). */
  lang?: string;
  chapters: Chapter[];
}

/** A block plus its position, flattened across chapters (the unit the player reads). */
export interface FlatBlock extends Block {
  index: number;
  chapterIndex: number;
}

export function flatten(doc: BookDoc): FlatBlock[] {
  const out: FlatBlock[] = [];
  doc.chapters.forEach((ch, chapterIndex) => {
    for (const b of ch.blocks) out.push({ ...b, index: out.length, chapterIndex });
  });
  return out;
}

/** First flat index of every chapter (for the table of contents). */
export function chapterStarts(doc: BookDoc): number[] {
  const starts: number[] = [];
  let n = 0;
  for (const ch of doc.chapters) {
    starts.push(n);
    n += ch.blocks.length;
  }
  return starts;
}
