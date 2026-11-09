import Dexie, { type Table } from 'dexie';
import type { BookDoc } from './model/book';
import type { TeacherNotes } from './teacher/notes';

export interface BookRecord {
  id: string;
  title: string;
  author?: string;
  format: string;
  size: number;
  addedAt: number;
  openedAt: number;
  totalBlocks: number;
  /** Reading position. */
  block: number;
  doc: BookDoc;
}

export interface NotesCacheRecord {
  key: string;
  notes: TeacherNotes;
  createdAt: number;
}

export interface BookNotesRecord {
  bookId: string;
  block: number;
  notes: TeacherNotes;
}

class ReadWithMeDB extends Dexie {
  books!: Table<BookRecord, string>;
  notesCache!: Table<NotesCacheRecord, string>;
  bookNotes!: Table<BookNotesRecord, [string, number]>;

  constructor() {
    super('read-with-me');
    this.version(1).stores({
      books: 'id, openedAt',
      notesCache: 'key, createdAt',
      bookNotes: '[bookId+block], bookId',
    });
  }
}

export const db = new ReadWithMeDB();

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Small, fast, stable string hash (FNV-1a) for cache keys. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + s.length.toString(36);
}
