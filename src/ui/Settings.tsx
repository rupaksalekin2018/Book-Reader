import { useEffect, useState, type ReactNode } from 'react';
import { useSettings, type Settings } from '../store';
import { testProvider } from '../teacher/annotate';
import { DEFAULT_MODELS, OPENAI_COMPAT_PRESETS, type ProviderConfig, type ProviderKind } from '../teacher/providers/types';
import { WebLLMProvider, WEBLLM_MODELS } from '../teacher/providers/webllm';
import { loadVoices, WebSpeechEngine } from '../tts/webSpeech';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-7">
      <h3 className="mb-3 text-base font-bold">{title}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Row({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      <div className="mt-1">{children}</div>
      {hint && (
        <p className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>
          {hint}
        </p>
      )}
    </div>
  );
}

function Choice<T extends string>({ value, options, onChange, name }: { value: T; options: [T, string][]; onChange: (v: T) => void; name: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={name}>
      {options.map(([v, l]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className="btn border px-3 py-1.5 text-sm"
          style={{ borderColor: value === v ? 'var(--accent)' : 'var(--line)', background: value === v ? 'var(--accent-soft)' : 'transparent' }}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

const PROVIDERS: { kind: ProviderKind; title: string; text: string }[] = [
  { kind: 'dictionary', title: '📚 Free dictionary', text: 'No AI, no key. Underlines long words and looks them up (English).' },
  { kind: 'openai-compatible', title: '🖥️ Local or OpenAI-compatible', text: 'Ollama, LM Studio, llama.cpp (open-source, on your computer) or OpenAI, OpenRouter, Groq…' },
  { kind: 'webllm', title: '🧠 In-browser model', text: 'Runs a small open-source model inside this tab with WebGPU. Nothing to install.' },
  { kind: 'anthropic', title: '✳️ Claude (Anthropic)', text: 'Best explanations. Needs your Anthropic API key.' },
  { kind: 'gemini', title: '🔷 Gemini (Google)', text: 'Needs a Google AI Studio API key.' },
];

export function SettingsPanel() {
  const s = useSettings();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    loadVoices().then(setVoices);
  }, []);
  const set = (p: Partial<Settings>) => s.update(p);

  return (
    <div className="text-[15px]">
      <Section title="👀 Reading">
        <Row label={`Text size: ${s.fontSize}px`} htmlFor="fs">
          <input id="fs" type="range" min={20} max={72} value={s.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} className="w-full" />
        </Row>
        <Row label={`Line spacing: ${s.lineHeight.toFixed(1)}`} htmlFor="lh">
          <input id="lh" type="range" min={1.3} max={2.4} step={0.1} value={s.lineHeight} onChange={(e) => set({ lineHeight: Number(e.target.value) })} className="w-full" />
        </Row>
        <Row label="Font">
          <Choice name="Font" value={s.font} onChange={(font) => set({ font })} options={[['lexend', 'Lexend (easy reading)'], ['atkinson', 'Atkinson Hyperlegible'], ['literata', 'Book serif'], ['system', 'System']]} />
        </Row>
        <Row label="Theme">
          <Choice name="Theme" value={s.theme} onChange={(theme) => set({ theme })} options={[['paper', '📜 Paper on desk'], ['night', '🌙 Night'], ['contrast', '◐ High contrast']]} />
        </Row>
        <Row label="Focus" hint="Dims everything except what is being read right now.">
          <Choice name="Focus" value={s.focus} onChange={(focus) => set({ focus })} options={[['off', 'Off'], ['paragraph', 'Current paragraph'], ['sentence', 'Current sentence']]} />
        </Row>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={s.showPen} onChange={(e) => set({ showPen: e.target.checked })} /> Show the teacher's pen pointing at each word
        </label>
      </Section>

      <Section title="🔊 Voice">
        <Row label={`Speed: ${s.rate.toFixed(2)}×`} htmlFor="rate">
          <input id="rate" type="range" min={0.5} max={2} step={0.05} value={s.rate} onChange={(e) => set({ rate: Number(e.target.value) })} className="w-full" />
        </Row>
        <Row label="Reading voice" htmlFor="voice" hint={voices.length ? 'Voices come from your device. "Natural" or "Online" voices sound best (Edge and Chrome have many).' : 'No voices found in this browser. Words will still be highlighted at reading pace.'}>
          <VoiceSelect id="voice" voices={voices} value={s.voiceURI} onChange={(voiceURI) => set({ voiceURI })} />
        </Row>
        <Row label="Teacher voice (for explanations)" htmlFor="tvoice">
          <VoiceSelect id="tvoice" voices={voices} value={s.teacherVoiceURI} onChange={(teacherVoiceURI) => set({ teacherVoiceURI })} sameLabel="Same as reading voice" />
        </Row>
        <button className="btn btn-ghost border" style={{ borderColor: 'var(--line)' }} onClick={() => new WebSpeechEngine().speak({ text: 'Hello! Let us read together. Cyclone means a tornado.', rate: s.rate, voiceURI: s.voiceURI })}>
          ▶ Test voice
        </button>
      </Section>

      <Section title="🧑‍🏫 Teacher">
        <Row label="What are you doing?">
          <Choice
            name="Mode"
            value={s.mode}
            onChange={(mode) => set({ mode })}
            options={[
              ['study', '📘 Studying a subject'],
              ['language', '🗣️ Learning the language'],
              ['read', '🎧 Just read aloud'],
            ]}
          />
        </Row>
        <Row label="How often should the teacher stop?">
          <Choice name="Density" value={s.density} onChange={(density) => set({ density })} options={[['light', 'Rarely'], ['normal', 'Sometimes'], ['deep', 'Often (deep study)']]} />
        </Row>
        <Row label="Explain in this language" htmlFor="xl" hint="e.g. English, Bangla, Spanish, Hindi, Arabic. Great for learning English with explanations in your own language.">
          <input id="xl" className="field" value={s.explainLang} onChange={(e) => set({ explainLang: e.target.value })} />
        </Row>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={s.explainAloud} onChange={(e) => set({ explainAloud: e.target.checked })} /> Teacher stops and explains out loud
        </label>
        <Row label={`Thinking pause before explaining: ${(s.pauseMs / 1000).toFixed(1)}s`} htmlFor="pause">
          <input id="pause" type="range" min={0} max={2000} step={100} value={s.pauseMs} onChange={(e) => set({ pauseMs: Number(e.target.value) })} className="w-full" />
        </Row>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={s.recap} onChange={(e) => set({ recap: e.target.checked })} /> Quick recap questions between sections
        </label>
      </Section>

      <ProviderSection />

      <Section title="📄 Files and focus timer">
        <Row label="Language for scanned pages and photos (OCR)" htmlFor="ocr" hint="Tesseract language code, e.g. eng, ben (Bangla), spa, fra, deu, hin, ara, chi_sim. Combine with +, e.g. eng+ben.">
          <input id="ocr" className="field" value={s.ocrLang} onChange={(e) => set({ ocrLang: e.target.value.trim() || 'eng' })} />
        </Row>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Focus minutes" htmlFor="tw">
            <input id="tw" type="number" min={5} max={90} className="field" value={s.timerWork} onChange={(e) => set({ timerWork: Number(e.target.value) || 25 })} />
          </Row>
          <Row label="Break minutes" htmlFor="tb">
            <input id="tb" type="number" min={1} max={30} className="field" value={s.timerBreak} onChange={(e) => set({ timerBreak: Number(e.target.value) || 5 })} />
          </Row>
        </div>
      </Section>

      <button className="btn btn-ghost border text-sm" style={{ borderColor: 'var(--line)' }} onClick={() => confirm('Reset all settings (including API keys)?') && s.reset()}>
        Reset settings
      </button>
    </div>
  );
}

function VoiceSelect({ id, voices, value, onChange, sameLabel = 'Device default' }: { id: string; voices: SpeechSynthesisVoice[]; value: string; onChange: (v: string) => void; sameLabel?: string }) {
  const sorted = [...voices].sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  return (
    <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{sameLabel}</option>
      {sorted.map((v) => (
        <option key={v.voiceURI} value={v.voiceURI}>
          {v.name} ({v.lang})
          {/natural|neural|online/i.test(v.name) ? ' ★' : ''}
        </option>
      ))}
    </select>
  );
}

function ProviderSection() {
  const s = useSettings();
  const p = s.provider;
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const setProvider = (np: ProviderConfig) => {
    setStatus(null);
    s.update({ provider: np, providerConfigs: { ...s.providerConfigs, [np.kind]: np } });
  };
  const switchKind = (kind: ProviderKind) => {
    const remembered = s.providerConfigs[kind];
    if (remembered) return setProvider(remembered);
    if (kind === 'openai-compatible') {
      const pr = OPENAI_COMPAT_PRESETS[0];
      return setProvider({ kind, preset: pr.id, baseUrl: pr.baseUrl, model: pr.model });
    }
    setProvider({ kind, model: DEFAULT_MODELS[kind] });
  };
  const preset = OPENAI_COMPAT_PRESETS.find((x) => x.id === p.preset);

  return (
    <Section title="🤖 AI teacher (choose any model)">
      <div className="grid gap-2 sm:grid-cols-2">
        {PROVIDERS.map((x) => (
          <button
            key={x.kind}
            onClick={() => switchKind(x.kind)}
            aria-pressed={p.kind === x.kind}
            className="rounded-xl border-2 p-3 text-left transition"
            style={{ borderColor: p.kind === x.kind ? 'var(--accent)' : 'var(--line)', background: p.kind === x.kind ? 'var(--accent-soft)' : 'transparent' }}
          >
            <div className="font-semibold">{x.title}</div>
            <div className="text-xs" style={{ color: 'var(--ink-soft)' }}>
              {x.text}
            </div>
          </button>
        ))}
      </div>

      {p.kind === 'openai-compatible' && (
        <>
          <Row label="Service" htmlFor="preset" hint={preset?.help}>
            <select
              id="preset"
              className="field"
              value={p.preset ?? 'custom'}
              onChange={(e) => {
                const pr = OPENAI_COMPAT_PRESETS.find((x) => x.id === e.target.value)!;
                setProvider({ ...p, preset: pr.id, baseUrl: pr.baseUrl || p.baseUrl, model: pr.model || p.model });
              }}
            >
              {OPENAI_COMPAT_PRESETS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Server URL" htmlFor="base" hint="Must end with /v1 for most servers.">
            <input id="base" className="field" value={p.baseUrl ?? ''} onChange={(e) => setProvider({ ...p, baseUrl: e.target.value })} placeholder="http://localhost:11434/v1" />
          </Row>
        </>
      )}

      {p.kind === 'webllm' && (
        <Row label="Model" htmlFor="wmodel" hint={WebLLMProvider.supported() ? 'Downloaded once (cached by the browser), then works offline.' : '⚠️ This browser has no WebGPU. Use desktop Chrome or Edge, or choose another option.'}>
          <select id="wmodel" className="field" value={p.model ?? DEFAULT_MODELS.webllm} onChange={(e) => setProvider({ ...p, model: e.target.value })}>
            {WEBLLM_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </Row>
      )}

      {(p.kind === 'anthropic' || p.kind === 'gemini' || p.kind === 'openai-compatible') && (
        <>
          <Row label="Model" htmlFor="model" hint={p.kind === 'anthropic' ? 'Default claude-opus-5-5 gives the best notes. claude-haiku-5-5 is much cheaper and faster.' : undefined}>
            <input id="model" className="field" value={p.model ?? ''} onChange={(e) => setProvider({ ...p, model: e.target.value })} placeholder={DEFAULT_MODELS[p.kind]} />
          </Row>
          <Row
            label={`API key${p.kind === 'openai-compatible' && !preset?.needsKey ? ' (optional)' : ''}`}
            htmlFor="key"
            hint="🔒 Stored only in this browser and sent only to the service you chose. Don't use a shared computer for this."
          >
            <input id="key" type="password" autoComplete="off" className="field" value={p.apiKey ?? ''} onChange={(e) => setProvider({ ...p, apiKey: e.target.value })} placeholder={p.kind === 'anthropic' ? 'sk-ant-…' : 'paste your key'} />
          </Row>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          className="btn btn-primary"
          disabled={testing}
          onClick={async () => {
            setTesting(true);
            setStatus(null);
            try {
              setStatus({ ok: true, text: await testProvider(p) });
            } catch (e) {
              const err = e as Error & { hint?: string };
              setStatus({ ok: false, text: `${err.message}${err.hint ? ` ${err.hint}` : ''}` });
            } finally {
              setTesting(false);
            }
          }}
        >
          {testing ? 'Testing…' : '🔌 Test connection'}
        </button>
        {status && (
          <span className="text-sm" role="status" style={{ color: status.ok ? 'inherit' : 'var(--accent)' }}>
            {status.ok ? '✅ ' : '⚠️ '}
            {status.text}
          </span>
        )}
      </div>
    </Section>
  );
}
