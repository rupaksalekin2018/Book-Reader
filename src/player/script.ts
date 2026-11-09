import type { TeacherNotes } from '../teacher/notes';
import { findPhrase, segmentSentences } from '../text/segment';

export type NoteRef = { kind: 'vocab' | 'idea' | 'conn'; index: number };

export type Step =
  | { kind: 'read'; start: number; end: number }
  | { kind: 'explain'; ref: NoteRef; say: string };

export interface NoteRange {
  start: number;
  end: number;
}

/** Where each vocab word sits in the paragraph (null if the model's word isn't in the text). */
export function vocabRanges(text: string, notes: TeacherNotes): (NoteRange | null)[] {
  const taken: NoteRange[] = [];
  return notes.vocab.map((v) => {
    let from = 0;
    for (;;) {
      const r = findPhrase(text, v.word, from);
      if (!r) return null;
      if (!taken.some((t) => r.start < t.end && t.start < r.end)) {
        taken.push(r);
        return r;
      }
      from = r.end;
    }
  });
}

export function anchorRange(text: string, phrase?: string): NoteRange | null {
  return phrase ? findPhrase(text, phrase) : null;
}

export function vocabSay(v: TeacherNotes['vocab'][number]): string {
  return v.say?.trim() || `${v.word} means ${v.meaning}.`;
}

/**
 * Turns a paragraph + notes into what the teacher does, in order:
 * read a sentence → stop to explain the words in it → … → sum up and link ideas.
 */
export function buildScript(text: string, notes: TeacherNotes, opts: { lang?: string; explainAloud: boolean }): Step[] {
  const steps: Step[] = [];
  const ranges = vocabRanges(text, notes);
  const sentences = segmentSentences(text, opts.lang);
  sentences.forEach((s, si) => {
    steps.push({ kind: 'read', start: s.start, end: s.end });
    if (!opts.explainAloud) return;
    const isLast = si === sentences.length - 1;
    ranges
      .map((r, index) => ({ r, index }))
      .filter(({ r }) => r && r.start >= s.start && (r.start < s.end || (isLast && r.start >= s.end)))
      .sort((a, b) => a.r!.start - b.r!.start)
      .forEach(({ index }) => steps.push({ kind: 'explain', ref: { kind: 'vocab', index }, say: vocabSay(notes.vocab[index]) }));
  });
  if (opts.explainAloud) {
    notes.keyIdeas.forEach((k, index) => steps.push({ kind: 'explain', ref: { kind: 'idea', index }, say: `So, the main point: ${k.text}` }));
    notes.connections.forEach((c, index) => {
      if (c.note) steps.push({ kind: 'explain', ref: { kind: 'conn', index }, say: `Notice: ${c.from} connects to ${c.to}. ${c.note}` });
    });
  }
  return steps;
}
