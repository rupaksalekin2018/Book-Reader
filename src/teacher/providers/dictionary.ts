import { segmentWords } from '../../text/segment';
import type { TeacherNotes, VocabNote } from '../notes';

/** Common words that are long but easy: never worth a margin note. */
const EASY = new Set(
  `about above across after again against almost already although always another answer anyone anything around because become before began behind being believe below beside between beyond bought brother brought building called cannot children clothes coming company complete country course different during either enough evening every everyone everything example family father finally following friend friends further getting given going happened having himself however hundred important inside instead itself kitchen knowledge letter little looked looking making matter maybe minute moment morning mother myself nearly needed nothing number nobody often others outside people perhaps person picture places playing please possible pretty probably problem question quickly rather really reason remember right school second seemed should something sometimes started still straight suddenly sure table taking things thinking third thought through together tomorrow toward towards turned under understand until usually various walked wanted watched water weather whatever whether which while whole without woman women wonder working world would written yellow yesterday yourself several himself herself themselves ourselves everybody somebody beautiful wonderful important interesting different children another anything nothing everything something sometimes`.split(/\s+/),
);

/** Picks words most likely to be hard for a learner: long, not common, not names, not seen before. */
export function pickHardWords(text: string, known: Set<string>, max: number): string[] {
  const seen = new Set<string>();
  const candidates: { w: string; score: number }[] = [];
  for (const tok of segmentWords(text)) {
    const w = tok.text;
    const lw = w.toLowerCase();
    if (seen.has(lw) || known.has(lw) || EASY.has(lw) || /\d/.test(w)) continue;
    seen.add(lw);
    const sentenceStart = /(^|[.!?]["'”’]?\s+)$/.test(text.slice(0, tok.start));
    if (/^\p{Lu}/u.test(w) && !sentenceStart) continue; // probably a name
    const base = lw.replace(/(ing|ed|es|s|ly)$/, '');
    if (base.length < 6) continue;
    const score = base.length + (/(tion|ous|ious|ence|ance|ible|ism|ity|ment)$/.test(lw) ? 2 : 0) + (/[qxzj]/.test(lw) ? 1 : 0);
    candidates.push({ w, score });
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, max).map((c) => c.w);
}

const dictCache = new Map<string, Promise<VocabNote | null>>();

async function lookup(word: string): Promise<VocabNote | null> {
  const forms = [word.toLowerCase()];
  const lw = forms[0];
  if (lw.endsWith('ies')) forms.push(lw.slice(0, -3) + 'y');
  if (lw.endsWith('es')) forms.push(lw.slice(0, -2));
  if (lw.endsWith('s')) forms.push(lw.slice(0, -1));
  if (lw.endsWith('ed')) forms.push(lw.slice(0, -2), lw.slice(0, -1));
  if (lw.endsWith('ing')) forms.push(lw.slice(0, -3), lw.slice(0, -3) + 'e');
  for (const f of forms) {
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(f)}`);
      if (!res.ok) continue;
      const data = await res.json();
      const entry = data?.[0];
      const def: string | undefined = entry?.meanings?.[0]?.definitions?.[0]?.definition;
      if (!def) continue;
      const short = def.replace(/\(.*?\)/g, '').split(/[;:]/)[0].trim().replace(/\.$/, '');
      const words = short.split(/\s+/);
      const meaning = words.length > 8 ? words.slice(0, 8).join(' ') + '…' : short;
      const pron = entry?.phonetic || entry?.phonetics?.find((p: { text?: string }) => p.text)?.text;
      return { word, meaning, say: `${word}. ${short}.`, pron, mark: 'underline' };
    } catch {
      return null;
    }
  }
  return null;
}

/** Free, no-AI teacher: underlines hard words and looks them up in a public dictionary (English only). */
export async function dictionaryNotes(text: string, known: Set<string>, max: number): Promise<TeacherNotes> {
  const words = pickHardWords(text, known, max + 2);
  const notes: VocabNote[] = [];
  for (const w of words) {
    const key = w.toLowerCase();
    if (!dictCache.has(key)) dictCache.set(key, lookup(w));
    const n = await dictCache.get(key)!;
    if (n) notes.push({ ...n, word: w });
    if (notes.length >= max) break;
  }
  return { vocab: notes, keyIdeas: [], connections: [] };
}
