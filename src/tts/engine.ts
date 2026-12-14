export interface SpeakRequest {
  text: string;
  /** 0.5 – 2 */
  rate: number;
  pitch?: number;
  voiceURI?: string;
  lang?: string;
  /** Pause style: 'natural' keeps all silences; 'short' and 'zero' trim them. */
  pauses?: 'natural' | 'short' | 'zero';
  /** Called with the char offset (within `text`) of each word as it is spoken. */
  onWord?: (charIndex: number) => void;
}

export type SpeakResult = 'done' | 'cancelled';

export interface SpeechEngine {
  readonly name: string;
  speak(req: SpeakRequest): Promise<SpeakResult>;
  cancel(): void;
  /** Optional: start synthesising audio for an upcoming request so it plays without a gap. */
  prepare?(req: SpeakRequest): void;
}

/** Status of a voice that needs loading (e.g. a neural model). */
export interface VoiceStatus {
  state: 'loading' | 'ready' | 'error';
  text: string;
  progress?: number;
}

/** Rough milliseconds needed to say a word at rate 1 (≈160 words per minute for average words). */
export function estimateWordMs(word: string): number {
  const syllables = Math.max(1, (word.toLowerCase().match(/[aeiouy]+/g) ?? []).length);
  return 130 + syllables * 140;
}

export function pauseMs(between: string, pauses: SpeakRequest['pauses'] = 'natural'): number {
  const scale = pauses === 'zero' ? 0 : pauses === 'short' ? 0.4 : 1;
  if (/[.!?…]/.test(between)) return 380 * scale;
  if (/[,;:—–]/.test(between)) return 180 * scale;
  return 0;
}

/** Seconds of silence kept at each end of a generated clip (undefined = keep the whole clip). */
export function keptSilence(pauses: SpeakRequest['pauses']): number | undefined {
  return pauses === 'zero' ? 0.05 : pauses === 'short' ? 0.15 : undefined;
}
