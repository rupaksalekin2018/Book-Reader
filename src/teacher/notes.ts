import { z } from 'zod';

const str = z.preprocess((v) => (v == null ? '' : String(v)), z.string());
const optStr = z.preprocess((v) => (v == null || v === '' ? undefined : String(v)), z.string().optional());

export const MarkType = z.enum(['underline', 'circle', 'box', 'highlight']);
export type MarkType = z.infer<typeof MarkType>;

export const VocabNote = z.object({
  word: str,
  meaning: str,
  say: optStr,
  pron: optStr,
  emoji: optStr,
  mark: z.preprocess((v) => (MarkType.safeParse(v).success ? v : 'underline'), MarkType),
});
export type VocabNote = z.infer<typeof VocabNote>;

export const KeyIdea = z.object({ text: str, anchor: optStr });
export type KeyIdea = z.infer<typeof KeyIdea>;

export const Connection = z.object({ from: str, to: str, note: optStr });
export type Connection = z.infer<typeof Connection>;

/** Tolerant array: accepts a single object, drops invalid items instead of failing. */
function lenientArray<T extends z.ZodTypeAny>(item: T, fromString?: (s: string) => unknown) {
  return z.preprocess((v) => {
    if (v == null) return [];
    const arr = (Array.isArray(v) ? v : [v]).map((x) => (typeof x === 'string' && fromString ? fromString(x) : x));
    return arr.filter((x) => item.safeParse(x).success);
  }, z.array(item));
}

export const TeacherNotesSchema = z.object({
  vocab: lenientArray(VocabNote),
  keyIdeas: lenientArray(KeyIdea, (text) => ({ text })),
  connections: lenientArray(Connection),
  checkQuestion: optStr,
});
export type TeacherNotes = z.infer<typeof TeacherNotesSchema>;

export const EMPTY_NOTES: TeacherNotes = { vocab: [], keyIdeas: [], connections: [] };

/**
 * Pull a JSON object out of an LLM reply and validate it. Small local models often
 * wrap JSON in prose or code fences, use single quotes or leave trailing commas, so
 * we repair the common problems before giving up.
 */
export function parseTeacherNotes(raw: string): TeacherNotes | null {
  const candidates: string[] = [];
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1]);
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first !== -1 && last > first) candidates.push(raw.slice(first, last + 1));
  candidates.push(raw);

  for (const c of candidates) {
    for (const attempt of [c, repairJson(c)]) {
      try {
        const obj = JSON.parse(attempt);
        const parsed = TeacherNotesSchema.safeParse(obj);
        if (parsed.success) return parsed.data;
      } catch {
        /* try next */
      }
    }
  }
  return null;
}

export function repairJson(s: string): string {
  return s
    .trim()
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/,\s*([}\]])/g, '$1') // trailing commas
    .replace(/([{,]\s*)([A-Za-z_][\w]*)\s*:/g, '$1"$2":') // unquoted keys
    .replace(/'([^'"\n]*)'(\s*[:,}\]])/g, '"$1"$2'); // single-quoted strings
}
