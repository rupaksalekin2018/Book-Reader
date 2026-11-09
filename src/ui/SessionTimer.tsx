import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../store';

function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.25 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.25);
      o.stop(ctx.currentTime + i * 0.25 + 0.7);
    });
  } catch {
    /* audio not available */
  }
}

/** Pomodoro-style "deep work" timer. Pauses reading when a focus block ends. */
export function SessionTimer({ onFocusEnd }: { onFocusEnd: () => void }) {
  const { timerWork, timerBreak } = useSettings();
  const [phase, setPhase] = useState<'off' | 'focus' | 'break'>('off');
  const [left, setLeft] = useState(0);
  const endRef = useRef(0);

  useEffect(() => {
    if (phase === 'off') return;
    const id = setInterval(() => {
      const ms = endRef.current - Date.now();
      if (ms <= 0) {
        chime();
        if (phase === 'focus') {
          onFocusEnd();
          endRef.current = Date.now() + timerBreak * 60000;
          setPhase('break');
        } else setPhase('off');
        return;
      }
      setLeft(ms);
    }, 500);
    return () => clearInterval(id);
  }, [phase, timerBreak, onFocusEnd]);

  const start = () => {
    endRef.current = Date.now() + timerWork * 60000;
    setLeft(timerWork * 60000);
    setPhase('focus');
  };
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000)
    .toString()
    .padStart(2, '0');

  if (phase === 'off')
    return (
      <button className="btn btn-ghost px-2 text-sm" onClick={start} title={`Start a ${timerWork}-minute focus session`}>
        ⏱️ <span className="hidden sm:inline">Focus {timerWork}m</span>
      </button>
    );
  return (
    <button className="btn btn-ghost px-2 text-sm tabular-nums" onClick={() => setPhase('off')} title="Stop timer" style={{ color: phase === 'break' ? 'var(--note-ink)' : 'var(--accent)' }}>
      {phase === 'focus' ? '🎯' : '☕ break'} {mm}:{ss}
    </button>
  );
}
