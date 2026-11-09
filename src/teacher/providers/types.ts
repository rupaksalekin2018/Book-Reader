export type ProviderKind = 'dictionary' | 'anthropic' | 'openai-compatible' | 'gemini' | 'webllm';

export interface ProviderConfig {
  kind: ProviderKind;
  /** For openai-compatible: which preset was chosen (openai, ollama, lmstudio, openrouter, groq, custom). */
  preset?: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export interface CompleteOptions {
  signal?: AbortSignal;
  /** Ask the backend for a JSON object if it supports that. */
  json?: boolean;
}

/** Any chat model that turns a system + user prompt into text. */
export interface LLMProvider {
  readonly id: string;
  complete(system: string, user: string, opts?: CompleteOptions): Promise<string>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly hint?: string) {
    super(message);
  }
}

export interface Preset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  needsKey: boolean;
  local?: boolean;
  help?: string;
}

export const OPENAI_COMPAT_PRESETS: Preset[] = [
  { id: 'ollama', label: 'Ollama (local, open-source)', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2', needsKey: false, local: true, help: 'Install Ollama, run `ollama pull llama3.2`, then start it with OLLAMA_ORIGINS set to this site, e.g. OLLAMA_ORIGINS="*" ollama serve.' },
  { id: 'lmstudio', label: 'LM Studio (local, open-source)', baseUrl: 'http://localhost:1234/v1', model: 'local-model', needsKey: false, local: true, help: 'In LM Studio open the Developer tab, load a model, start the server and turn on "Enable CORS".' },
  { id: 'llamacpp', label: 'llama.cpp / vLLM / LocalAI (local)', baseUrl: 'http://localhost:8080/v1', model: 'local-model', needsKey: false, local: true, help: 'Start the OpenAI-compatible server (llama-server, vllm serve, local-ai) with CORS allowed.' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true },
  { id: 'openrouter', label: 'OpenRouter (hundreds of models)', baseUrl: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct', needsKey: true },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', needsKey: true },
  { id: 'together', label: 'Together AI', baseUrl: 'https://api.together.xyz/v1', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', needsKey: true },
  { id: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', needsKey: true },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', needsKey: true },
  { id: 'custom', label: 'Custom OpenAI-compatible URL', baseUrl: '', model: '', needsKey: false },
];

export const DEFAULT_MODELS: Record<ProviderKind, string> = {
  dictionary: '',
  anthropic: 'claude-opus-5-5',
  'openai-compatible': 'llama3.2',
  gemini: 'gemini-2.5-flash',
  webllm: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
};
