import type { TeacherNotes } from '../teacher/notes';

export type BlockType = 'heading' | 'paragraph' | 'list' | 'quote' | 'code' | 'math';

export interface Block {
  type: BlockType;
  text: string;
  /** Heading level (1–6) when type === 'heading'. */
  level?: number;
  /** Optional pre-written teacher notes (used by the built-in sample book). */
  notes?: TeacherNotes;
  /** Code blocks: programming language, if known (e.g. "python"). */
  lang?: string;
  /** Math blocks: "tex" = LaTeX (rendered with KaTeX), "text" = plain Unicode math from a PDF. */
  format?: 'tex' | 'text';
  /** Equation/figure/section number shown next to the block. */
  number?: string;
}

/** Extra information for scientific papers (Paper Mode). */
export interface PaperMeta {
  authors?: string[];
  abstract?: string;
  /** LaTeX macros from the paper's preamble, e.g. { "\\R": "\\mathbb{R}" }. */
  macros?: Record<string, string>;
  arxivId?: string;
  year?: string;
  /** Where the text came from: latex source gives exact equations; pdf is best effort. */
  source?: 'latex' | 'pdf' | 'html' | 'markdown' | 'text' | 'other';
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
  /** "paper" opens in Paper Mode. */
  kind?: 'book' | 'paper';
  paper?: PaperMeta;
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
