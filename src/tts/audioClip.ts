import { segmentWords } from '../text/segment';
import { estimateWordMs, keptSilence, pauseMs, type SpeakRequest, type SpeakResult, type SpeechEngine, type VoiceStatus } from './engine';
import { WebSpeechEngine } from './webSpeech';

let sharedCtx: AudioContext | null = null;
export function audioContext(): AudioContext {
  sharedCtx ??= new AudioContext();
  return sharedCtx;
}

/** Find where speech starts and ends in a clip (skip the silent padding most TTS models add). */
export function voicedRange(buf: AudioBuffer, threshold = 0.015): [number, number] {
  const data = buf.getChannelData(0);
  const win = Math.max(1, Math.round(buf.sampleRate * 0.01));
  // Peak level of each 10 ms window; speech starts/ends at the first/last window above the threshold.
  const loud = (w: number) => {
    let peak = 0;
    for (let i = w * win, end = Math.min(data.length, (w + 1) * win); i < end; i++) peak = Math.max(peak, Math.abs(data[i]));
    return peak > threshold;
  };
  const windows = Math.ceil(data.length / win);
  let first = 0;
  while (first < windows && !loud(first)) first++;
  if (first === windows) return [0, buf.duration];
  let last = windows - 1;
  while (last > first && !loud(last)) last--;
  return [(first * win) / buf.sampleRate, Math.min(buf.duration, ((last + 1) * win) / buf.sampleRate)];
}

/**
 * When each word starts (seconds into the clip). Neural voices don't report word
 * boundaries, so we spread the voiced part of the clip over the words, weighted by
 * syllables and punctuation pauses. Per sentence this lands within a word or so.
 */
export function wordSchedule(text: string, lang: string | undefined, voiced: [number, number]): { at: number; char: number }[] {
  const words = segmentWords(text, lang);
  if (!words.length) return [];
  const weights = words.map((w, i) => estimateWordMs(w.text) + (words[i + 1] ? pauseMs(text.slice(w.end, words[i + 1].start)) : 0));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const span = Math.max(0.05, voiced[1] - voiced[0]);
  let t = voiced[0];
  return words.map((w, i) => {
    const at = t;
    t += (weights[i] / total) * span;
    return { at, char: w.start };
  });
}

/**
 * Split text into phrases (~maxLen chars) at sentence/clause punctuation, so the first
 * phrase is ready to play quickly and the rest is generated while it plays.
 */
export function phraseChunks(text: string, maxLen = 110, firstLen = 60): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start = 0;
  while (start < text.length) {
    // A short first phrase gets sound playing sooner; later phrases are generated while it plays.
    const limit = out.length === 0 ? firstLen : maxLen;
    if (text.length - start <= limit) {
      out.push({ start, end: text.length });
      break;
    }
    const window = text.slice(start, start + limit + 40);
    let cut = -1;
    const re = /[.!?;:—–,)](?=\s)|\s(?:and|but|or|which|who|where|when|because|so|then)\s/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(window))) {
      const pos = m[0].startsWith(' ') ? m.index : m.index + 1;
      if (pos >= 20 && pos <= limit + 40) cut = pos;
      if (pos > limit) break;
    }
    if (cut === -1) {
      const sp = window.lastIndexOf(' ', limit);
      cut = sp > 20 ? sp : Math.min(window.length, limit);
    }
    out.push({ start, end: start + cut });
    start += cut;
    while (start < text.length && /\s/.test(text[start])) start++;
  }
  return out.filter((c) => /[\p{L}\p{N}]/u.test(text.slice(c.start, c.end)));
}

/**
 * Base for voices that produce an audio clip per sentence (neural/cloud TTS).
 * Handles caching, prefetching the next sentence, playback through Web Audio and
 * the moving word highlight. Falls back to the browser voice if synthesis fails.
 */
export abstract class AudioClipEngine implements SpeechEngine {
  abstract readonly name: string;
  protected abstract synth(text: string, voice: string | undefined, rate: number): Promise<AudioBuffer>;
  /** Languages this voice can speak (2-letter codes); undefined = any. */
  protected languages?: string[];

  private cache = new Map<string, Promise<AudioBuffer>>();
  private current: { source: AudioBufferSourceNode | null; timer: ReturnType<typeof setTimeout> | null; resolve: (r: SpeakResult) => void } | null = null;
  private browser = new WebSpeechEngine();
  private failed = false;
  onStatus?: (s: VoiceStatus) => void;
  onFallback?: (e: Error) => void;

  protected supports(lang?: string) {
    return !this.languages || !lang || this.languages.includes(lang.slice(0, 2).toLowerCase());
  }

  private key(r: SpeakRequest) {
    return `${r.voiceURI ?? ''}|${r.rate.toFixed(2)}|${r.text}`;
  }

  private clip(r: SpeakRequest): Promise<AudioBuffer> {
    const k = this.key(r);
    let p = this.cache.get(k);
    if (!p) {
      p = this.synth(r.text, r.voiceURI, r.rate);
      p.catch(() => this.cache.delete(k));
      this.cache.set(k, p);
      if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value!);
    }
    return p;
  }

  prepare(r: SpeakRequest) {
    if (this.failed || !this.supports(r.lang) || !r.text.trim()) return;
    const first = phraseChunks(r.text)[0];
    if (first) this.clip({ ...r, text: r.text.slice(first.start, first.end) }).catch(() => {});
  }

  async speak(r: SpeakRequest): Promise<SpeakResult> {
    this.cancel();
    if (this.failed || !this.supports(r.lang) || !/[\p{L}\p{N}]/u.test(r.text)) return this.browser.speak(r);
    const token = {} as object;
    this.token = token;
    const chunks = phraseChunks(r.text);
    const clips = chunks.map(() => null as Promise<AudioBuffer> | null);
    const get = (i: number) => (clips[i] ??= this.clip({ ...r, text: r.text.slice(chunks[i].start, chunks[i].end) }));
    for (let i = 0; i < chunks.length; i++) {
      let buf: AudioBuffer;
      const current = get(i);
      if (i + 1 < chunks.length) get(i + 1).catch(() => {}); // queue the next phrase right behind this one
      try {
        buf = await current;
      } catch (e) {
        this.failed = true;
        this.onFallback?.(e as Error);
        if (this.token !== token) return 'cancelled';
        const rest = r.text.slice(chunks[i].start);
        const off = chunks[i].start;
        return this.browser.speak({ ...r, text: rest, onWord: (c) => r.onWord?.(off + c) });
      }
      if (this.token !== token) return 'cancelled';
      const res = await this.play(buf, r.text.slice(chunks[i].start, chunks[i].end), r.lang, (c) => r.onWord?.(chunks[i].start + c), token, keptSilence(r.pauses));
      if (res === 'cancelled' || this.token !== token) return 'cancelled';
    }
    return 'done';
  }

  private async play(buf: AudioBuffer, text: string, lang: string | undefined, onWord: (c: number) => void, token: object, keep?: number): Promise<SpeakResult> {
    const ctx = audioContext();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    if (this.token !== token) return 'cancelled';
    const voiced = voicedRange(buf);
    // Shorter pauses: skip the silence the model puts before and after the speech.
    const offset = keep === undefined ? 0 : Math.max(0, voiced[0] - keep);
    const stop = keep === undefined ? buf.duration : Math.min(buf.duration, voiced[1] + keep);
    const schedule = wordSchedule(text, lang, voiced).map((w) => ({ ...w, at: w.at - offset }));
    return new Promise<SpeakResult>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      const cur = { source: src as AudioBufferSourceNode | null, timer: null as ReturnType<typeof setTimeout> | null, resolve };
      this.current = cur;
      const t0 = ctx.currentTime;
      let i = 0;
      const tick = () => {
        if (this.current !== cur) return;
        const t = ctx.currentTime - t0;
        while (i < schedule.length && schedule[i].at <= t + 0.02) onWord(schedule[i++].char);
        if (i < schedule.length) cur.timer = setTimeout(tick, Math.max(10, (schedule[i].at - t) * 1000));
      };
      src.onended = () => {
        if (this.current !== cur) return;
        if (cur.timer) clearTimeout(cur.timer);
        this.current = null;
        resolve('done');
      };
      src.start(0, offset, Math.max(0.01, stop - offset));
      tick();
    });
  }

  private token: object | null = null;

  cancel() {
    this.token = null;
    this.browser.cancel();
    const cur = this.current;
    this.current = null;
    if (cur) {
      if (cur.timer) clearTimeout(cur.timer);
      try {
        cur.source?.stop();
      } catch {
        /* already stopped */
      }
      cur.resolve('cancelled');
    }
  }
}
