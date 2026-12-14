import type { Block, BookDoc } from '../model/book';
import { createProvider } from '../teacher/annotate';
import type { ProviderConfig } from '../teacher/providers/types';
import { plainText } from './parts';

/** Ask the chosen AI model to explain an equation, a piece of code or a passage, like a patient tutor. */
export async function explainBlock(cfg: ProviderConfig, doc: BookDoc, block: Block, context: string, explainLang: string, quote?: string): Promise<string> {
  const provider = createProvider(cfg);
  if (!provider) throw new Error('Choose an AI model in Settings → AI teacher to get explanations.');
  const what = quote ? 'passage' : block.type === 'math' ? 'equation' : block.type === 'code' ? (block.lang === 'pseudocode' ? 'algorithm' : 'code') : 'passage';
  const content =
    quote ??
    (block.type === 'math' ? `$$${block.text}$$${block.number ? ` (Equation ${block.number})` : ''}` : block.type === 'code' ? `\`\`\`${block.lang ?? ''}\n${block.text}\n\`\`\`` : plainText(block.text));
  const middle = what === 'equation' ? 'Each symbol: one line per symbol, "symbol: meaning".' : what === 'code' || what === 'algorithm' ? 'Step by step: one short line per important step.' : 'Key terms: one line per term.';
  const system = `You are a patient tutor helping a student with ADHD read a scientific paper. Explain clearly and briefly, in ${explainLang || 'English'}.
Use short sections with these headings (plain text, no Markdown tables):
In plain words: one or two sentences.
${middle}
Why it matters: one sentence linking it to the paper's goal.
Write maths in LaTeX between $...$. Keep it under 180 words.`;
  const user = `Paper: ${doc.title}${doc.paper?.abstract ? `\nAbstract: ${doc.paper.abstract.slice(0, 600)}` : ''}\n\nNearby text: """${context.slice(0, 1200)}"""\n\nExplain this ${what}:\n${content}`;
  return (await provider.complete(system, user)).trim();
}
