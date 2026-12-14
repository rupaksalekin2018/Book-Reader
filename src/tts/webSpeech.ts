import { segmentWords } from '../text/segment';
import { estimateWordMs, pauseMs, type SpeakRequest, type SpeakResult, type SpeechEngine } from './engine';
import { TimedEngine } from './timedFallback';

const synth = (): SpeechSynthesis | undefined => (typeof window !== 'undefined' ? window.speechSynthesis : undefined);

let voicesCache: SpeechSynthesisVoice[] = [];
/** Set when the browser accepted speech but never started it; we stop trying for this page session. */
let speechBroken = false;

let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null;

/** Voices load asynchronously in most browsers. We wait for them once, then keep the list updated. */
export function loadVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const s = synth();
  if (!s) return Promise.resolve([]);
  if (voicesPromise) return voicesPromise;
  s.addEventListener('voiceschanged', () => (voicesCache = s.getVoices()));
  voicesPromise = new Promise((resolve) => {
    const now = s.getVoices();
    if (now.length) return resolve((voicesCache = now));
    const done = () => resolve((voicesCache = s.getVoices()));
    s.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, timeoutMs);
  });
  return voicesPromise;
}

/**
 * Browser text-to-speech with word tracking.
 *
 * Some voices fire `boundary` events for every word (exact sync); others (e.g. Chrome's
 * online Google voices) fire none. We therefore run a time-based estimate from the moment
 * speech starts and switch to the real boundary events as soon as one arrives.
 */
export class WebSpeechEngine implements SpeechEngine {
  readonly name = 'web-speech';
  private fallback = new TimedEngine();
  private estTimer: ReturnType<typeof setTimeout> | null = null;
  private current: { resolve: (r: SpeakResult) => void; cancelled: boolean } | null = null;
  private usingFallback = false;

  async speak(req: SpeakRequest): Promise<SpeakResult> {
    this.cancel();
    const s = synth();
    await loadVoices();
    const voices = voicesCache;
    if (!s || !voices.length || speechBroken || !req.text.trim()) return this.speakFallback(req);

    const u = new SpeechSynthesisUtterance(req.text);
    const voice = voices.find((v) => v.voiceURI === req.voiceURI) ?? voices.find((v) => req.lang && v.lang.toLowerCase().startsWith(req.lang.toLowerCase().slice(0, 2)) && v.default) ?? voices.find((v) => v.default);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else if (req.lang) u.lang = req.lang;
    u.rate = req.rate;
    u.pitch = req.pitch ?? 1;

    const words = segmentWords(req.text, req.lang);
    let gotBoundary = false;
    let started = false;
    let switched = false; // true once we gave up on real speech and switched to the timed fallback

    return new Promise<SpeakResult>((resolve) => {
      const state = { resolve, cancelled: false };
      this.current = state;
      const finish = (r: SpeakResult) => {
        if (this.estTimer) clearTimeout(this.estTimer);
        this.estTimer = null;
        clearTimeout(watchdog);
        if (this.current === state) this.current = null;
        resolve(r);
      };
      const estimate = (i: number) => {
        if (gotBoundary || state.cancelled || i >= words.length) return;
        req.onWord?.(words[i].start);
        const next = words[i + 1];
        const between = next ? req.text.slice(words[i].end, next.start) : '';
        this.estTimer = setTimeout(() => estimate(i + 1), (estimateWordMs(words[i].text) + pauseMs(between, req.pauses)) / req.rate);
      };
      u.onstart = () => {
        started = true;
        estimate(0);
      };
      u.onboundary = (e) => {
        if (e.name && e.name !== 'word') return;
        gotBoundary = true;
        if (this.estTimer) clearTimeout(this.estTimer);
        req.onWord?.(e.charIndex);
      };
      u.onend = () => {
        if (!switched) finish(state.cancelled ? 'cancelled' : 'done');
      };
      u.onerror = (e) => {
        if (switched) return;
        if (state.cancelled || e.error === 'interrupted' || e.error === 'canceled') finish('cancelled');
        else {
          // Synthesis failed (no audio device, blocked autoplay…): keep going silently.
          switched = true;
          this.speakFallback(req).then(finish);
        }
      };
      // Some environments accept the utterance but never start speaking.
      const watchdog = setTimeout(() => {
        if (!started && !state.cancelled) {
          switched = true;
          speechBroken = true;
          console.warn('Speech synthesis did not start; highlighting at reading pace without audio.');
          s.cancel();
          this.speakFallback(req).then(finish);
        }
      }, 2500);
      s.speak(u);
    });
  }

  private speakFallback(req: SpeakRequest) {
    this.usingFallback = true;
    return this.fallback.speak(req).finally(() => (this.usingFallback = false));
  }

  cancel() {
    if (this.estTimer) clearTimeout(this.estTimer);
    this.estTimer = null;
    if (this.current) {
      this.current.cancelled = true;
      const r = this.current.resolve;
      this.current = null;
      r('cancelled');
    }
    if (this.usingFallback) this.fallback.cancel();
    synth()?.cancel();
  }
}
