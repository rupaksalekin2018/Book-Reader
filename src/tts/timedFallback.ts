import { segmentWords } from '../text/segment';
import { estimateWordMs, pauseMs, type SpeakRequest, type SpeakResult, type SpeechEngine } from './engine';

/**
 * Silent engine that moves the highlight at an estimated reading pace.
 * Used when the browser has no voices (or for "read silently with a pointer" mode).
 */
export class TimedEngine implements SpeechEngine {
  readonly name = 'timed';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private resolve: ((r: SpeakResult) => void) | null = null;

  speak(req: SpeakRequest): Promise<SpeakResult> {
    this.cancel();
    const words = segmentWords(req.text, req.lang);
    return new Promise((resolve) => {
      this.resolve = resolve;
      let i = 0;
      const step = () => {
        if (i >= words.length) {
          this.timer = null;
          this.resolve = null;
          resolve('done');
          return;
        }
        const w = words[i];
        req.onWord?.(w.start);
        const next = words[i + 1];
        const between = next ? req.text.slice(w.end, next.start) : '';
        i++;
        this.timer = setTimeout(step, (estimateWordMs(w.text) + pauseMs(between, req.pauses)) / Math.max(0.25, req.rate));
      };
      step();
    });
  }

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const r = this.resolve;
    this.resolve = null;
    r?.('cancelled');
  }
}
