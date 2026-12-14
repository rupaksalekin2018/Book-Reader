import { gzipSync, strToU8 } from 'fflate';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { UserNote } from '../src/db';
import { flatten } from '../src/model/book';
import { extractSources, untar } from '../src/paper/archive';
import { codeBrief, codeLineToSpeech, splitIdentifier } from '../src/paper/codeSpeech';
import { bibtex, flashcardsCsv, notesMarkdown, paperHtml, paperMarkdown } from '../src/paper/export';
import { parsePaperHtml, parsePaperMarkdown } from '../src/paper/ingestPaper';
import { cleanInline, collectMacros, parseLatex } from '../src/paper/latex';
import { expandMacros, latexToSpeech, unicodeMathToSpeech } from '../src/paper/mathSpeech';
import { blockUtterances, splitParts, targetAt } from '../src/paper/parts';
import { mathLine } from '../src/ingest/pdf';
import { SAMPLE_PAPER_TEX } from '../src/paper/samplePaper';

const doc = parseLatex({ 'main.tex': SAMPLE_PAPER_TEX });
const blocks = flatten(doc);
const macros = doc.paper!.macros;

/** Minimal tar writer for tests. */
function tar(files: Record<string, string>): Uint8Array {
  const chunks: Uint8Array[] = [];
  for (const [name, content] of Object.entries(files)) {
    const data = strToU8(content);
    const h = new Uint8Array(512);
    h.set(strToU8(name), 0);
    h.set(strToU8('0000644\0'), 100);
    h.set(strToU8(`${data.length.toString(8).padStart(11, '0')}\0`), 124);
    h.set(strToU8('        '), 148);
    h[156] = 48;
    h.set(strToU8('ustar\0'), 257);
    let sum = 0;
    for (const x of h) sum += x;
    h.set(strToU8(`${sum.toString(8).padStart(6, '0')}\0 `), 148);
    chunks.push(h, data, new Uint8Array((512 - (data.length % 512)) % 512));
  }
  chunks.push(new Uint8Array(1024));
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
}

describe('LaTeX parser', () => {
  it('reads title, authors, abstract and macros', () => {
    expect(doc.title).toBe('Gradient Descent, Gently: How a Model Learns One Small Step at a Time');
    expect(doc.paper?.authors).toEqual(['Read With Me Team', 'Sample Author']);
    expect(doc.paper?.abstract).toMatch(/^Gradient descent is the workhorse/);
    expect(macros).toMatchObject({ '\\R': '\\mathbb{R}', '\\loss': '\\mathcal{L}', '\\argmin': '\\operatorname{arg\\,min}' });
    expect(doc.kind).toBe('paper');
  });
  it('numbers sections and equations and resolves \\ref / \\eqref', () => {
    expect(doc.chapters.map((c) => c.title)).toEqual(['Abstract', '1 Introduction', '2 The update rule', '3 In code', '4 Choosing the learning rate', '5 Conclusion', 'References']);
    const eqs = blocks.filter((b) => b.type === 'math');
    expect(eqs.map((e) => e.number)).toEqual(['1', '2', '3']);
    expect(eqs[2].text).toMatch(/^\\begin\{aligned\}/);
    expect(blocks.some((b) => b.text.includes('the gradient of Equation (1) is'))).toBe(true);
    expect(blocks.some((b) => b.text.includes('mirrors Equation (2).'))).toBe(true);
    expect(blocks.some((b) => b.text.includes('Section 1 introduced'))).toBe(true);
  });
  it('keeps code verbatim with its language, and turns algorithms into pseudocode', () => {
    const code = blocks.find((b) => b.type === 'code' && b.lang === 'python')!;
    expect(code.text).toContain('def gradient_descent(X, y, learning_rate=0.1, steps=100):\n    theta = np.zeros(X.shape[1])');
    const algo = blocks.find((b) => b.lang === 'pseudocode')!;
    expect(algo.text.split('\n')).toContain('return $\\theta$');
  });
  it('handles citations, lists, tables, theorems and the bibliography', () => {
    expect(blocks.find((b) => b.text.startsWith('Training a model'))!.text).toContain('⟦c:1,2⟧');
    expect(blocks.filter((b) => b.type === 'list' && b.chapterIndex === 4)).toHaveLength(3);
    expect(blocks.find((b) => b.lang === 'table')!.text.split('\n')[1]).toBe('0.001 | 5000 | 0.012');
    expect(blocks.find((b) => b.text === 'Table 1: Effect of the learning rate on a small regression problem.')).toBeTruthy();
    expect(blocks.find((b) => b.text.startsWith('Theorem 1 (Convergence)'))).toBeTruthy();
    expect(blocks.find((b) => b.text.startsWith('[1] A. Cauchy. Méthode générale'))).toBeTruthy();
  });
  it('cleans inline LaTeX but keeps inline maths', () => {
    const ctx = { labels: { 'eq:a': '4' }, cites: new Map<string, number>() };
    expect(cleanInline("We use \\emph{very} ``careful'' steps---see Eq.~\\eqref{eq:a} and \\cite{x}; cost 5\\% $\\alpha_{t}$.", ctx)).toBe('We use very “careful” steps—see Eq. (4) and ⟦c:1⟧; cost 5% $\\alpha_{t}$.');
  });
  it('collects \\newcommand with arguments and \\def', () => {
    expect(collectMacros('\\newcommand{\\norm}[1]{\\left\\| #1 \\right\\|}\\def\\E{\\mathbb{E}}')).toEqual({ '\\norm': '\\left\\| #1 \\right\\|', '\\E': '\\mathbb{E}' });
  });
  it('follows \\input across files', () => {
    const d = parseLatex({ 'paper/main.tex': '\\documentclass{article}\\begin{document}\\section{A}\\input{sec/b}\\end{document}', 'paper/sec/b.tex': 'Text from another file.' });
    expect(flatten(d).map((b) => b.text)).toContain('Text from another file.');
  });
});

describe('source archives', () => {
  it('reads arXiv-style .tar.gz and plain gzipped .tex', async () => {
    const tgz = gzipSync(tar({ 'main.tex': SAMPLE_PAPER_TEX, 'fig.png': 'x' }));
    const files = await extractSources(tgz.buffer as ArrayBuffer);
    expect(Object.keys(files!)).toEqual(['main.tex']);
    const single = await extractSources(gzipSync(strToU8('\\documentclass{article}')).buffer as ArrayBuffer);
    expect(single).toEqual({ 'main.tex': '\\documentclass{article}' });
    expect(untar(tar({ 'a/b.tex': 'hi' }))).toEqual({ 'a/b.tex': 'hi' });
  });
  it('reads .zip', async () => {
    const z = new JSZip();
    z.file('src/main.tex', 'x');
    z.file('__MACOSX/src/._main.tex', 'junk');
    const files = await extractSources(await z.generateAsync({ type: 'arraybuffer' }));
    expect(files).toEqual({ 'src/main.tex': 'x' });
  });
});

describe('reading equations aloud', () => {
  const say = (t: string) => latexToSpeech(t, macros);
  it.each([
    ['x^2 + y^2 = z^2', 'x squared plus y squared equals z squared'],
    ['\\frac{a}{b}', 'a over b'],
    ['\\frac{1}{2}', 'one half'],
    ['\\sqrt{x}', 'the square root of x'],
    ['\\sum_{i=1}^{n} x_i', 'the sum from i equals 1 to n of x sub i'],
    ['\\int_0^\\infty f(x)\\,dx', 'the integral from 0 to infinity of f of x, d x'],
    ['\\lim_{x \\to 0} f(x)', 'the limit as x approaches 0 of f of x'],
    ['\\theta \\in \\R^d', 'theta in R d'],
    ['\\theta^\\star = \\argmin_{\\theta} \\loss(\\theta)', 'theta star equals the arg min over theta of script L of theta'],
    ['\\hat{y} = W^\\top x', 'y hat equals W transpose x'],
    ['A^{-1}', 'A inverse'],
    ['(a+b)^2', 'the quantity a plus b, squared'],
    ['\\mathrm{softmax}(z)', 'softmax of z'],
    ['\\binom{n}{k}', 'n choose k'],
    ['a \\leq b \\neq c', 'a is less than or equal to b is not equal to c'],
    ['\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', 'the 2 by 2 matrix with rows: a, b; c, d, end matrix'],
  ])('%s', (tex, spoken) => expect(say(tex)).toBe(spoken));
  it('expands paper macros with arguments', () => {
    expect(expandMacros('\\norm{x}', { '\\norm': '\\| #1 \\|' })).toBe('{\\| x \\|}');
  });
  it('reads Unicode maths from PDFs', () => {
    expect(unicodeMathToSpeech('θ ∈ ℝᵈ, xᵢ ≤ ε')).toBe('theta in the real numbers to the d, x sub i is less than or equal to epsilon');
  });
});

describe('reading code aloud', () => {
  it('splits identifiers into words', () => {
    expect(splitIdentifier('learning_rate')).toBe('learning rate');
    expect(splitIdentifier('getUserName')).toBe('get user name');
    expect(splitIdentifier('HTTPServer2')).toBe('H T T P server 2');
  });
  it('reads Python naturally', () => {
    expect(codeLineToSpeech('def gradient_descent(X, y, learning_rate=0.1):', 'natural')).toBe('define gradient descent of x, y, learning rate equals 0.1');
    expect(codeLineToSpeech('theta -= learning_rate * gradient', 'natural')).toBe('theta minus equals learning rate times gradient');
    expect(codeLineToSpeech('    # update the weights', 'natural')).toBe('comment: update the weights');
    expect(codeLineToSpeech('for (int i = 0; i < n; i++) {', 'natural')).toBe('for int i equals 0, i less than n, i plus plus');
  });
  it('reads every symbol in verbatim mode', () => {
    expect(codeLineToSpeech('f(x[0]);', 'verbatim')).toBe('f open paren x open bracket 0 close bracket close paren semicolon');
  });
  it('summarises a block', () => {
    expect(codeBrief('def a():\n  pass\n\ndef b():\n  pass', 'python')).toBe('A block of python code, 4 lines, defining a, b.');
  });
});

describe('speech map: what is highlighted while reading', () => {
  const opts = { math: 'spoken' as const, code: 'natural' as const, macros };
  it('splits prose into text, inline maths and silent citations', () => {
    expect(splitParts('Find $\\theta$ fast ⟦c:1,2⟧.').map((p) => p.kind)).toEqual(['text', 'math', 'text', 'cite', 'text']);
    expect(splitParts('so θ ∈ ℝᵈ holds').map((p) => p.kind)).toEqual(['text', 'umath', 'text']);
  });
  it('maps spoken words back to the screen', () => {
    const b = blocks.find((x) => x.text.startsWith('Training a model'))!;
    const [first] = blockUtterances(b, opts);
    expect(first.text).toBe('Training a model means finding parameters theta in R d that make a loss function small.');
    expect(targetAt(first, first.text.indexOf('model'))).toEqual({ kind: 'word', part: 0, char: 'Training a '.length });
    expect(targetAt(first, first.text.indexOf('theta'))).toEqual({ kind: 'part', part: 1 });
    const after = first.text.indexOf('loss');
    expect(targetAt(first, after)).toMatchObject({ kind: 'word', part: 2 });
  });
  it('reads a display equation with its number, and code line by line', () => {
    const eq = blocks.find((x) => x.type === 'math' && x.number === '2')!;
    expect(blockUtterances(eq, opts)[0].text).toBe('Equation 2: theta sub t plus 1 equals theta sub t minus eta times the gradient of script L of theta sub t.');
    const code = blocks.find((x) => x.lang === 'python')!;
    const lines = blockUtterances(code, opts);
    expect(lines[0].text).toBe('import numpy as numpy');
    expect(targetAt(lines[1], 0)).toEqual({ kind: 'line', line: 2 });
    expect(blockUtterances(code, { ...opts, code: 'skip' })).toEqual([]);
    expect(blockUtterances(eq, { ...opts, math: 'brief' })[0].text).toBe('Equation 2: an equation');
  });
  it('reads pseudocode maths properly', () => {
    const algo = blocks.find((x) => x.lang === 'pseudocode')!;
    expect(blockUtterances(algo, opts).map((u) => u.text)).toContain('theta gets theta minus eta times the gradient of script L of theta');
  });
});

describe('other paper formats', () => {
  it('Markdown keeps $maths$ safe from emphasis and finds $$ blocks and code', () => {
    const d = parsePaperMarkdown('# Notes\n\nWe minimise $x_i * y_i$ and $a_b$.\n\n$$\nE = mc^2\n$$\n\n```python\nprint(1)\n```', 'x');
    const bs = flatten(d);
    expect(bs.map((b) => b.type)).toEqual(['heading', 'paragraph', 'math', 'code']);
    expect(bs[1].text).toBe('We minimise $x_i * y_i$ and $a_b$.');
    expect(bs[2].text).toBe('E = mc^2');
    expect(bs[3]).toMatchObject({ lang: 'python', text: 'print(1)' });
  });
  it('arXiv HTML uses the LaTeX in <math alttext>', () => {
    const html = `<html><body><article><h2>Intro</h2><p>Let <math alttext="x^{2}"><mi>x</mi></math> be.</p>
      <table class="ltx_equation"><tr><td><math alttext="E=mc^{2}" display="block"><mi>E</mi></math></td><td><span class="ltx_tag_equation">(1)</span></td></tr></table>
      <pre class="language-python"><code>print(1)</code></pre></article></body></html>`;
    const bs = flatten(parsePaperHtml(html, 'x'));
    expect(bs.find((b) => b.type === 'paragraph')!.text).toBe('Let $x^{2}$ be.');
    expect(bs.find((b) => b.type === 'math')).toMatchObject({ text: 'E=mc^{2}', number: '1' });
    expect(bs.find((b) => b.type === 'code')).toMatchObject({ lang: 'python' });
  });
  it('PDF: detects displayed equation lines', () => {
    expect(mathLine('L(θ) = 1/n ∑ (f(x) − y)² (1)')).toMatchObject({ math: true, number: '1', body: 'L(θ) = 1/n ∑ (f(x) − y)²' });
    expect(mathLine('We train the model for ten epochs (see Section 2).').math).toBe(false);
  });
});

describe('export', () => {
  const now = Date.now();
  const eq = blocks.find((b) => b.type === 'math' && b.number === '2')!;
  const para = blocks.find((b) => b.text.startsWith('Training a model'))!;
  const notes: UserNote[] = [
    { id: 1, bookId: 'p', block: -1, kind: 'note', text: 'GD = small steps downhill.', createdAt: now, updatedAt: now },
    { id: 2, bookId: 'p', block: eq.index, kind: 'note', quote: eq.text, quoteKind: 'math', text: 'The update rule. $\\eta$ is the step size.', label: 'important', createdAt: now, updatedAt: now },
    { id: 3, bookId: 'p', block: para.index, kind: 'ai', text: 'In plain words: we look for the best $\\theta$.', createdAt: now, updatedAt: now },
  ];
  const data = { doc, notes };
  it('notes.md groups notes by section with maths and labels', () => {
    const md = notesMarkdown(data);
    expect(md).toContain('## My summary\n\nGD = small steps downhill.');
    expect(md).toContain('## 2 The update rule\n\n### ⭐ Important\n\n$$\n\\theta_{t+1} = \\theta_t - \\eta \\, \\nabla \\loss(\\theta_t).\n$$\n\nThe update rule.');
    expect(md).toContain('### 🧑‍🏫 AI explanation');
    expect(md).toContain('## All equations');
  });
  it('paper.md has the full text with maths, code fences and notes as call-outs', () => {
    const md = paperMarkdown(data);
    expect(md).toContain('## 1 Introduction');
    expect(md).toContain('\\tag{1}');
    expect(md).toContain('```python\nimport numpy as np');
    expect(md).toContain('> [!note] ⭐ Important');
    expect(md).toContain('[1, 2]');
  });
  it('paper.html is standalone with MathML equations', () => {
    const html = paperHtml(data);
    expect(html).toContain('<math');
    expect(html).not.toContain('class="katex-html"');
    expect(html).toContain('Print / Save as PDF');
    expect(html).toContain('GD = small steps downhill.');
  });
  it('flashcards and BibTeX', () => {
    expect(flashcardsCsv(data).split('\n')[1]).toMatch(/^"\$\$\\theta_\{t\+1\}/);
    expect(bibtex(doc)).toBe('@article{team2026gradient,\n  title = {Gradient Descent, Gently: How a Model Learns One Small Step at a Time},\n  author = {Read With Me Team and Sample Author},\n  year = {2026}\n}\n');
  });
});
