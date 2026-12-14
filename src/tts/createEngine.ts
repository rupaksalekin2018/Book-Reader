import type { Settings } from '../store';
import { AudioClipEngine } from './audioClip';
import type { SpeechEngine } from './engine';
import { KokoroEngine } from './kokoro';
import { OpenAISpeechEngine } from './openaiSpeech';
import { WebSpeechEngine } from './webSpeech';

export function createEngine(s: Settings, onFallback?: (e: Error) => void): SpeechEngine {
  let e: SpeechEngine;
  if (s.voiceEngine === 'kokoro') e = new KokoroEngine(s.kokoroQuality);
  else if (s.voiceEngine === 'server' && s.speechServer.baseUrl.trim()) e = new OpenAISpeechEngine(s.speechServer.baseUrl.trim(), s.speechServer.model.trim() || 'tts-1', s.speechServer.apiKey.trim() || undefined);
  else e = new WebSpeechEngine();
  if (e instanceof AudioClipEngine) e.onFallback = onFallback;
  return e;
}

/** Changes to these settings need a new engine. */
export function engineKey(s: Settings): string {
  return JSON.stringify([s.voiceEngine, s.kokoroQuality, s.speechServer.baseUrl, s.speechServer.model, s.speechServer.apiKey]);
}

/** Voice ids for reading and for the teacher's explanations, for the chosen engine. */
export function voiceIds(s: Settings): { voiceURI?: string; teacherVoiceURI?: string } {
  if (s.voiceEngine === 'kokoro') return { voiceURI: s.kokoroVoice, teacherVoiceURI: s.kokoroTeacherVoice || s.kokoroVoice };
  if (s.voiceEngine === 'server') return { voiceURI: s.speechServer.voice, teacherVoiceURI: s.speechServer.teacherVoice || s.speechServer.voice };
  return { voiceURI: s.voiceURI || undefined, teacherVoiceURI: s.teacherVoiceURI || undefined };
}
