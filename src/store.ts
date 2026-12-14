import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Density, TeachMode } from './teacher/prompts';
import type { ProviderConfig } from './teacher/providers/types';

export type FontChoice = 'lexend' | 'atkinson' | 'literata' | 'system';
export type Theme = 'paper' | 'night' | 'contrast';
export type FocusMode = 'off' | 'paragraph' | 'sentence';
export type VoiceEngineKind = 'browser' | 'kokoro' | 'server';
/** How much silence between sentences and paragraphs. */
export type PauseStyle = 'natural' | 'short' | 'zero';

export interface SpeechServerConfig {
  preset: string;
  baseUrl: string;
  model: string;
  voice: string;
  teacherVoice: string;
  apiKey: string;
}

export interface Settings {
  fontSize: number;
  font: FontChoice;
  lineHeight: number;
  theme: Theme;
  focus: FocusMode;
  showPen: boolean;
  /** Coloured highlighter over each sentence as it is read. */
  marker: boolean;
  rate: number;
  voiceEngine: VoiceEngineKind;
  kokoroVoice: string;
  /** small = 86 MB model (downloads first, CPU); full = 326 MB GPU model. */
  kokoroQuality: 'small' | 'full';
  pauses: PauseStyle;
  kokoroTeacherVoice: string;
  speechServer: SpeechServerConfig;
  voiceURI: string;
  teacherVoiceURI: string;
  mode: TeachMode;
  density: Density;
  explainLang: string;
  explainAloud: boolean;
  pauseMs: number;
  recap: boolean;
  ocrLang: string;
  provider: ProviderConfig;
  /** Remembered per-provider configs so switching back keeps keys/models. */
  providerConfigs: Record<string, ProviderConfig>;
  /** Paper Mode: how equations and code are read aloud, and the paper's text size. */
  paperMath: 'spoken' | 'brief' | 'skip';
  paperCode: 'natural' | 'verbatim' | 'brief' | 'skip';
  paperFontSize: number;
  timerWork: number;
  timerBreak: number;
}

export const DEFAULT_SETTINGS: Settings = {
  fontSize: 34,
  font: 'lexend',
  lineHeight: 1.7,
  theme: 'paper',
  focus: 'paragraph',
  showPen: true,
  marker: false,
  rate: 0.95,
  voiceEngine: 'browser',
  kokoroVoice: 'af_heart',
  kokoroQuality: 'small',
  pauses: 'natural',
  kokoroTeacherVoice: 'am_michael',
  speechServer: { preset: 'kokoro-fastapi', baseUrl: 'http://localhost:8880/v1', model: 'kokoro', voice: 'af_heart', teacherVoice: 'am_michael', apiKey: '' },
  voiceURI: '',
  teacherVoiceURI: '',
  mode: 'study',
  density: 'normal',
  explainLang: 'English',
  explainAloud: true,
  pauseMs: 500,
  recap: true,
  ocrLang: 'eng',
  provider: { kind: 'dictionary' },
  providerConfigs: {},
  paperMath: 'spoken',
  paperCode: 'natural',
  paperFontSize: 20,
  timerWork: 25,
  timerBreak: 5,
};

interface SettingsStore extends Settings {
  update: (p: Partial<Settings>) => void;
  reset: () => void;
}

const safeStorage = createJSONStorage(() => {
  try {
    const k = '__rwm_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    const mem = new Map<string, string>();
    return { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  }
});

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      update: (p) => set(p),
      reset: () => set({ ...DEFAULT_SETTINGS }),
    }),
    { name: 'read-with-me-settings', storage: safeStorage, version: 1, merge: (persisted, current) => ({ ...current, ...(persisted as Partial<Settings>) }) },
  ),
);

export function getSettings(): Settings {
  return useSettings.getState();
}
