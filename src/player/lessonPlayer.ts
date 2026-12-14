import type { FlatBlock } from '../model/book';
import type { Annotator } from '../teacher/annotate';
import { EMPTY_NOTES, type TeacherNotes } from '../teacher/notes';
import type { SpeechEngine } from '../tts/engine';
import { segmentSentences } from '../text/segment';
import { buildScript, type NoteRef, type Step } from './script';

export type Phase = 'idle' | 'preparing' | 'reading' | 'explaining' | 'paused-for-recap' | 'finished';

export interface PlayerState {
  block: number;
  /** Char offset (in the block) of the word being read. -1 = none yet. */
  charIndex: number;
  playing: boolean;
  phase: Phase;
  explaining: NoteRef | null;
}

export interface PlayerSettings {
  rate: number;
  voiceURI?: string;
  teacherVoiceURI?: string;
  lang?: string;
  explainAloud: boolean;
  /** Short thinking pause before the teacher explains a word (ms). */
  pauseMs: number;
  /** Silence between sentences and paragraphs: natural, short or zero. */
  pauses?: 'natural' | 'short' | 'zero';
}

export interface PlayerDeps {
  engine: SpeechEngine;
  blocks: FlatBlock[];
  annotator: Annotator;
  settings: () => PlayerSettings;
  onState: (s: PlayerState) => void;
  onNotes?: (block: number, notes: TeacherNotes) => void;
  /** Called after each block. Return true to pause (e.g. to show a recap). */
  onBlockEnd?: (block: number, notes: TeacherNotes) => boolean;
}

export class LessonPlayer {
  private token = 0;
  private steps: Step[] = [];
  private stepsFor = -1;
  private stepIdx = 0;
  private resumeChar: number | null = null;
  state: PlayerState;

  constructor(private d: PlayerDeps, startBlock = 0) {
    this.state = { block: Math.min(startBlock, Math.max(0, d.blocks.length - 1)), charIndex: -1, playing: false, phase: 'idle', explaining: null };
  }

  private set(p: Partial<PlayerState>) {
    this.state = { ...this.state, ...p };
    this.d.onState(this.state);
  }

  private stale(t: number) {
    return t !== this.token;
  }

  private sleep(ms: number, t: number) {
    return new Promise<boolean>((r) => setTimeout(() => r(!this.stale(t)), ms));
  }

  private async notesFor(block: number, t: number): Promise<TeacherNotes | null> {
    if (!this.d.annotator.enabled) return EMPTY_NOTES;
    const p = this.d.annotator.get(block);
    let ready = false;
    p.then(() => (ready = true));
    await Promise.resolve();
    if (!ready) this.set({ phase: 'preparing' });
    // Don't keep the student waiting forever on a slow local model.
    const notes = await Promise.race([p, new Promise<TeacherNotes>((r) => setTimeout(() => r(EMPTY_NOTES), 45000))]);
    if (this.stale(t)) return null;
    this.d.onNotes?.(block, notes);
    return notes;
  }

  private async ensureSteps(block: number, t: number): Promise<boolean> {
    if (this.stepsFor === block) return true;
    const notes = await this.notesFor(block, t);
    if (!notes) return false;
    const b = this.d.blocks[block];
    const s = this.d.settings();
    this.steps = buildScript(b.text, notes, { lang: s.lang, explainAloud: s.explainAloud });
    this.stepsFor = block;
    if (this.resumeChar != null) {
      const i = this.steps.findIndex((st) => st.kind === 'read' && this.resumeChar! < st.end);
      this.stepIdx = i === -1 ? 0 : i;
    }
    return true;
  }

  play() {
    if (this.state.playing) return;
    if (this.state.phase === 'finished') this.seek(0, 0, false);
    const t = ++this.token;
    this.set({ playing: true });
    void this.run(t);
  }

  pause() {
    this.token++;
    this.d.engine.cancel();
    const cur = this.steps[this.stepIdx];
    if (cur?.kind === 'read' && this.stepsFor === this.state.block && this.state.charIndex >= cur.start) this.resumeChar = this.state.charIndex;
    this.set({ playing: false, phase: 'idle', explaining: null });
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  /** Jump to a block (and optionally a char inside it). */
  seek(block: number, char = 0, autoplay = this.state.playing) {
    this.token++;
    this.d.engine.cancel();
    const b = Math.max(0, Math.min(block, this.d.blocks.length - 1));
    this.stepsFor = -1;
    this.stepIdx = 0;
    this.resumeChar = char > 0 ? char : null;
    this.set({ block: b, charIndex: char > 0 ? char : -1, playing: false, phase: 'idle', explaining: null });
    if (autoplay) this.play();
  }

  /** Move by whole sentences (dir = +1 / -1), crossing paragraph boundaries. */
  async moveSentence(dir: 1 | -1) {
    const wasPlaying = this.state.playing;
    this.pause();
    const t = this.token;
    if (!(await this.ensureSteps(this.state.block, t))) return;
    const reads = this.steps.map((s, i) => ({ s, i })).filter((x) => x.s.kind === 'read');
    const curChar = this.resumeChar ?? Math.max(0, this.state.charIndex);
    let pos = reads.findIndex((x) => x.s.kind === 'read' && curChar < x.s.end);
    if (pos === -1) pos = reads.length - 1;
    const target = pos + dir;
    if (target < 0) {
      if (this.state.block > 0) return this.seek(this.state.block - 1, 0, wasPlaying);
    } else if (target >= reads.length) {
      if (this.state.block < this.d.blocks.length - 1) return this.seek(this.state.block + 1, 0, wasPlaying);
    } else {
      const st = reads[target].s as Extract<Step, { kind: 'read' }>;
      this.stepIdx = reads[target].i;
      this.resumeChar = st.start;
      this.set({ charIndex: st.start });
    }
    if (wasPlaying) this.play();
  }

  private explainRate(s: PlayerSettings) {
    return Math.min(s.rate, 1.1) * 0.95;
  }

  /** Let neural voices synthesise the next utterance while the current one plays. */
  private prepareNext() {
    const prep = this.d.engine.prepare?.bind(this.d.engine);
    if (!prep) return;
    const s = this.d.settings();
    const block = this.state.block;
    const next = this.steps[this.stepIdx + 1];
    if (next?.kind === 'read') prep({ text: this.d.blocks[block].text.slice(next.start, next.end), rate: s.rate, voiceURI: s.voiceURI, lang: s.lang, pauses: s.pauses });
    else if (next?.kind === 'explain') prep({ text: next.say, rate: this.explainRate(s), voiceURI: s.teacherVoiceURI || s.voiceURI, lang: s.lang, pauses: s.pauses });
    else {
      const nb = this.d.blocks[block + 1];
      if (nb) {
        const first = segmentSentences(nb.text, s.lang)[0];
        prep({ text: nb.text.slice(first.start, first.end), rate: s.rate, voiceURI: s.voiceURI, lang: s.lang, pauses: s.pauses });
      }
    }
  }

  private async run(t: number) {
    const { engine, blocks } = this.d;
    while (this.state.block < blocks.length) {
      const block = this.state.block;
      this.d.annotator.prefetch(block + 1, 2);
      if (!(await this.ensureSteps(block, t))) return;
      const text = blocks[block].text;
      while (this.stepIdx < this.steps.length) {
        const st = this.steps[this.stepIdx];
        const s = this.d.settings();
        if (st.kind === 'read') {
          const from = this.resumeChar != null && this.resumeChar >= st.start && this.resumeChar < st.end ? this.resumeChar : st.start;
          this.resumeChar = null;
          this.set({ phase: 'reading', explaining: null, charIndex: from });
          const speaking = engine.speak({
            text: text.slice(from, st.end),
            rate: s.rate,
            voiceURI: s.voiceURI,
            lang: s.lang,
            pauses: s.pauses,
            onWord: (ci) => {
              if (!this.stale(t)) this.set({ charIndex: from + ci });
            },
          });
          this.prepareNext(); // after the current request, so it doesn't jump the queue
          const r = await speaking;
          if (r === 'cancelled' || this.stale(t)) return;
        } else {
          const think = s.pauses === 'zero' ? 0 : s.pauses === 'short' ? Math.round(s.pauseMs * 0.3) : s.pauseMs;
          if (think && !(await this.sleep(think, t))) return;
          this.set({ phase: 'explaining', explaining: st.ref });
          const speaking = engine.speak({ text: st.say, rate: this.explainRate(s), voiceURI: s.teacherVoiceURI || s.voiceURI, lang: s.lang, pitch: 1.05, pauses: s.pauses });
          this.prepareNext();
          const r = await speaking;
          if (r === 'cancelled' || this.stale(t)) return;
          if (think && !(await this.sleep(Math.round(think * 0.6), t))) return;
          this.set({ explaining: null });
        }
        this.stepIdx++;
      }
      // Paragraph finished.
      const notes = (await this.d.annotator.get(block).catch(() => EMPTY_NOTES)) ?? EMPTY_NOTES;
      if (this.stale(t)) return;
      const stop = this.d.onBlockEnd?.(block, notes) ?? false;
      if (block >= blocks.length - 1) break;
      this.stepsFor = -1;
      this.stepIdx = 0;
      this.resumeChar = null;
      this.set({ block: block + 1, charIndex: -1, explaining: null });
      if (stop) {
        this.token++;
        this.set({ playing: false, phase: 'paused-for-recap' });
        return;
      }
      const gap = { natural: 250, short: 60, zero: 0 }[this.d.settings().pauses ?? 'natural'];
      if (gap && !(await this.sleep(gap, t))) return;
    }
    this.set({ playing: false, phase: 'finished', explaining: null });
  }

  destroy() {
    this.token++;
    this.d.engine.cancel();
  }
}
