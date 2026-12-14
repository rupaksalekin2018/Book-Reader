import type { FlatBlock } from '../model/book';
import type { SpeakRequest, SpeechEngine } from '../tts/engine';
import { blockUtterances, targetAt, type SpeechOptions, type Target, type Utterance } from './parts';

export interface PaperState {
  block: number;
  utt: number;
  target: Target | null;
  playing: boolean;
  finished: boolean;
}

export interface PaperPlayerDeps {
  engine: SpeechEngine;
  blocks: FlatBlock[];
  options: () => SpeechOptions & { rate: number; voiceURI?: string; lang?: string; pauses?: SpeakRequest['pauses'] };
  onState: (s: PaperState) => void;
}

/**
 * Reads a paper aloud: prose sentence by sentence, display equations as spoken maths,
 * code line by line. Reports what to highlight (word, inline equation, code line or block).
 */
export class PaperPlayer {
  private token = 0;
  private cache = new Map<number, Utterance[]>();
  private optsKey = '';
  state: PaperState;

  constructor(private d: PaperPlayerDeps, startBlock = 0) {
    this.state = { block: Math.min(startBlock, Math.max(0, d.blocks.length - 1)), utt: 0, target: null, playing: false, finished: false };
  }

  private set(p: Partial<PaperState>) {
    this.state = { ...this.state, ...p };
    this.d.onState(this.state);
  }

  utterances(block: number): Utterance[] {
    const o = this.d.options();
    const key = `${o.math}|${o.code}`;
    if (key !== this.optsKey) {
      this.cache.clear();
      this.optsKey = key;
    }
    let u = this.cache.get(block);
    if (!u) {
      const b = this.d.blocks[block];
      u = b ? blockUtterances(b, o) : [];
      this.cache.set(block, u);
    }
    return u;
  }

  private request(u: Utterance, onWord?: (c: number) => void): SpeakRequest {
    const o = this.d.options();
    return { text: u.text, rate: o.rate, voiceURI: o.voiceURI, lang: o.lang, pauses: o.pauses, onWord };
  }

  /** The utterance after (block, utt), skipping blocks with nothing to say. */
  private next(block: number, utt: number): [number, number] | null {
    if (utt + 1 < this.utterances(block).length) return [block, utt + 1];
    for (let b = block + 1; b < this.d.blocks.length; b++) if (this.utterances(b).length) return [b, 0];
    return null;
  }

  play() {
    if (this.state.playing) return;
    if (this.state.finished) this.seek(0, 0, false);
    const t = ++this.token;
    this.set({ playing: true, finished: false });
    void this.run(t);
  }

  pause() {
    this.token++;
    this.d.engine.cancel();
    this.set({ playing: false });
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(block: number, utt = 0, autoplay = this.state.playing) {
    this.token++;
    this.d.engine.cancel();
    const b = Math.max(0, Math.min(block, this.d.blocks.length - 1));
    this.set({ block: b, utt, target: null, playing: false, finished: false });
    if (autoplay) this.play();
  }

  /** Previous/next sentence (or equation, or code line). */
  step(dir: 1 | -1) {
    const playing = this.state.playing;
    const { block, utt } = this.state;
    if (dir === 1) {
      const n = this.next(block, utt);
      if (n) this.seek(n[0], n[1], playing);
      return;
    }
    if (utt > 0) return this.seek(block, utt - 1, playing);
    for (let b = block - 1; b >= 0; b--) {
      const us = this.utterances(b);
      if (us.length) return this.seek(b, us.length - 1, playing);
    }
    this.seek(0, 0, playing);
  }

  private async run(t: number) {
    let pos: [number, number] | null = [this.state.block, this.state.utt];
    // Nothing to say at the current spot (e.g. a skipped code block): start at the next block that speaks.
    if (!this.utterances(pos[0])[pos[1]]) pos = this.next(pos[0], this.utterances(pos[0]).length);
    while (pos && t === this.token) {
      const [block, utt] = pos;
      const u = this.utterances(block)[utt];
      if (!u) {
        pos = this.next(block, utt);
        continue;
      }
      this.set({ block, utt, target: targetAt(u, 0) });
      const speaking = this.d.engine.speak(this.request(u, (c) => t === this.token && this.set({ target: targetAt(u, c) })));
      const nxt = this.next(block, utt);
      if (nxt) this.d.engine.prepare?.(this.request(this.utterances(nxt[0])[nxt[1]]));
      const r = await speaking;
      if (r === 'cancelled' || t !== this.token) return;
      pos = nxt;
    }
    if (t === this.token) this.set({ playing: false, finished: true, target: null });
  }

  destroy() {
    this.token++;
    this.d.engine.cancel();
  }
}
