export interface SpeakRequest {
  text: string;
  /** 0.5 – 2 */
  rate: number;
  pitch?: number;
  voiceURI?: string;
  lang?: string;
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

export function pauseMs(between: string): number {
  if (/[.!?…]/.test(between)) return 380;
  if (/[,;:—–]/.test(between)) return 180;
  return 0;
}
