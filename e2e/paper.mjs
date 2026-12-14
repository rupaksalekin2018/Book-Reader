// Paper Mode end-to-end checks (called from e2e/run.mjs).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import JSZip from 'jszip';

/** Minimal tar writer (arXiv sources are .tar.gz). */
function tar(files) {
  const chunks = [];
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const h = Buffer.alloc(512);
    h.write(name, 0);
    h.write('0000644\0', 100);
    h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
    h.write('        ', 148);
    h[156] = 48;
    h.write('ustar\0', 257);
    let sum = 0;
    for (const x of h) sum += x;
    h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    chunks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  chunks.push(Buffer.alloc(1024));
  return Buffer.concat(chunks);
}

export async function paperChecks({ browser, BASE, out, here, check, assert, FAST }) {
  const sampleTex = readFileSync(path.join(here, '..', 'src', 'paper', 'samplePaper.ts'), 'utf8').match(/String\.raw`([\s\S]*)`;/)[1];
  writeFileSync(path.join(out, '2401.00001v1.tar.gz'), gzipSync(tar({ 'paper/main.tex': sampleTex, 'paper/figure.pdf': 'not text' })));
  writeFileSync(
    path.join(out, 'notes.md'),
    '# Attention, briefly\n\nScores are $s_{ij} = q_i^\\top k_j / \\sqrt{d}$.\n\n$$\n\\mathrm{softmax}(s)_j = \\frac{e^{s_j}}{\\sum_k e^{s_k}}\n$$\n\n```python\nimport numpy as np\nprint(np.exp(2))\n```\n',
  );
  {
    const pg = await browser.newPage();
    await pg.setContent(`<html><body style="font-family:serif;font-size:14px;width:520px">
      <h1 style="font-size:28px">Tiny Paper</h1>
      <p>We minimise the loss below with gradient descent, one small step at a time, until it stops improving.</p>
      <p style="text-align:center">L(θ) = 1/n ∑ (f(xᵢ) − yᵢ)² &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; (1)</p>
      <p>The code is short.</p>
      <pre style="font-family:'Courier New',Courier,monospace">def step(theta, grad, lr):
    return theta - lr * grad</pre>
      <p>That is all there is to it, really, and it works well in practice.</p></body></html>`);
    writeFileSync(path.join(out, 'tiny-paper.pdf'), await pg.pdf({ format: 'A5' }));
    await pg.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true });
  await ctx.addInitScript((s) => {
    const st = JSON.parse(s);
    st.state.provider = { kind: 'openai-compatible', preset: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' };
    localStorage.setItem('read-with-me-settings', JSON.stringify(st));
  }, FAST);
  await ctx.route('**/v1/chat/completions', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'In plain words: each step moves $\\theta$ a little downhill.\nEach symbol: $\\eta$: the step size.' } }] }) }),
  );
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const blockIndex = (sel) => p.locator(sel).first().evaluate((el) => Number(el.closest('[data-pblock]').getAttribute('data-pblock')));
  const playFrom = async (i) => p.locator(`[data-pblock="${i}"] button[title="Read aloud from here"]`).click();

  await check('Paper Mode: sample paper renders equations (KaTeX) and coloured code', async () => {
    await p.goto(BASE);
    await p.getByTestId('sample-paper').click();
    await p.waitForSelector('[data-pblock]');
    assert((await p.locator('.paper-eq .katex').count()) >= 3, 'display equations not rendered');
    assert((await p.locator('.imath .katex').count()) >= 5, 'inline maths not rendered');
    assert((await p.locator('.paper-code .hljs-keyword').count()) >= 3, 'code not highlighted');
    assert((await p.getByText('From LaTeX source').count()) === 1, 'source label missing');
    await p.screenshot({ path: path.join(out, '9-paper.png') });
  });

  await check('Paper Mode: reading highlights display equations, inline maths and code lines', async () => {
    await playFrom(await blockIndex('.paper-eq'));
    await p.waitForSelector('.paper-eq.on', { timeout: 15000 });
    await p.getByTestId('paper-play').click();
    await playFrom(await blockIndex('.imath'));
    await p.waitForSelector('.imath.on', { timeout: 20000 });
    await p.getByTestId('paper-play').click();
    await playFrom(await blockIndex('.paper-code[data-lang="python"]'));
    await p.waitForSelector('.cl.on', { timeout: 15000 });
    const first = await p.locator('.cl.on').getAttribute('data-line');
    await p.waitForFunction((f) => document.querySelector('.cl.on')?.getAttribute('data-line') !== f, first, { timeout: 20000 });
    await p.screenshot({ path: path.join(out, '10-paper-code.png') });
    await p.getByTestId('paper-play').click();
  });

  await check('Paper Mode: select text → note, notes on equations, and they persist', async () => {
    const para = p.locator('.paper-paragraph', { hasText: 'Training a model means' });
    await para.scrollIntoViewIfNeeded();
    await para.evaluate((el) => {
      const r = document.createRange();
      const words = [...el.querySelectorAll('.pw')].slice(0, 4);
      r.setStartBefore(words[0]);
      r.setEndAfter(words[3]);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await p.getByTestId('selection-note').click();
    await p.waitForSelector('[data-testid="note-card"] textarea');
    await p.locator('[data-testid="note-card"] textarea').first().fill('Parameters = the knobs the model can turn.');
    const eqIdx = await blockIndex('.paper-eq');
    await p.getByTestId(`note-${eqIdx}`).click();
    await p.waitForSelector('[data-testid="note-card"] .note-quote .katex', { timeout: 5000 }).catch(() => {});
    assert((await p.locator('[data-testid="note-card"] .note-quote .katex').count()) === 1, 'equation note has no rendered equation');
    await p.locator('#paper-summary').fill('Gradient descent = many small steps downhill.');
    await p.waitForTimeout(1200);
    await p.reload();
    await p.waitForSelector('[data-testid="note-card"]');
    assert((await p.locator('[data-testid="note-card"]').count()) === 2, 'notes were not saved');
    assert((await p.locator('textarea').evaluateAll((ts) => ts.map((t) => t.value))).includes('Parameters = the knobs the model can turn.'), 'note text not saved');
  });

  await check('Paper Mode: AI explains an equation (local model, mocked)', async () => {
    const eqIdx = await blockIndex('.paper-eq');
    await p.getByTestId(`explain-${eqIdx}`).click();
    await p.waitForSelector('.ai-note .katex', { timeout: 15000 });
    await p.screenshot({ path: path.join(out, '11-paper-notes.png') });
  });

  await check('Paper Mode: export everything as a .zip with notes, paper, HTML, CSV, BibTeX', async () => {
    await p.getByTestId('export-open').click();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('export-zip').click()]);
    const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
    const names = Object.keys(zip.files).map((n) => n.split('/').pop()).filter(Boolean).sort();
    assert(JSON.stringify(names) === JSON.stringify(['flashcards.csv', 'notes.json', 'notes.md', 'paper.html', 'paper.md', 'reference.bib']), `zip has ${names}`);
    const file = (n) => zip.file(new RegExp(`${n.replace('.', '\\.')}$`))[0].async('string');
    const notesMd = await file('notes.md');
    assert(notesMd.includes('Parameters = the knobs the model can turn.') && notesMd.includes('Gradient descent = many small steps downhill.') && notesMd.includes('$$'), 'notes.md is missing content');
    assert((await file('paper.html')).includes('<math'), 'paper.html has no MathML');
    assert(JSON.parse(await file('notes.json')).notes.length === 4, 'backup does not have all notes');
    await p.keyboard.press('Escape');
  });

  const upload = async (file) => {
    await p.goto(BASE);
    await p.getByTestId('paper-file').setInputFiles(path.join(out, file));
    await p.waitForURL(/#\/paper\//, { timeout: 30000 });
    await p.waitForSelector('[data-pblock]');
  };

  await check('Paper Mode: arXiv-style LaTeX source (.tar.gz) opens with exact equations', async () => {
    await upload('2401.00001v1.tar.gz');
    assert((await p.locator('.paper-eq .katex').count()) >= 3, 'equations missing');
    assert((await p.locator('.paper-code[data-lang="python"]').count()) === 1, 'code missing');
  });

  await check('Paper Mode: Markdown with $maths$ and code', async () => {
    await upload('notes.md');
    assert((await p.locator('.imath .katex').count()) >= 1 && (await p.locator('.paper-eq .katex').count()) === 1, 'maths missing');
    assert((await p.locator('.paper-code .hljs-keyword').count()) >= 1, 'code missing');
  });

  await check('Paper Mode: PDF — equation line and monospace code are detected', async () => {
    await upload('tiny-paper.pdf');
    const eqText = await p.locator('.paper-eq').allInnerTexts();
    const code = await p.locator('.paper-code pre').allInnerTexts();
    assert(eqText.some((t) => t.includes('∑')), `no equation detected (${eqText})`);
    assert(code.some((t) => t.includes('def step(theta, grad, lr):') && t.includes('return theta - lr * grad')), `no code detected (${code})`);
    assert(code.some((t) => /\n\s{2,}return/.test(t) || /\n.*\n?\s+return/.test(t)), 'code indentation lost');
    await p.screenshot({ path: path.join(out, '12-paper-pdf.png') });
  });

  await check('Paper Mode: phone layout', async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const mp = await m.newPage();
    await mp.goto(BASE);
    await mp.getByTestId('sample-paper').click();
    await mp.waitForSelector('.paper-eq .katex');
    const overflow = await mp.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - 390);
    assert(overflow <= 1, `page is ${overflow}px wider than the phone screen`);
    assert(await mp.getByRole('button', { name: 'Settings' }).isVisible(), 'top bar buttons are cut off');
    await mp.screenshot({ path: path.join(out, '13-paper-phone.png') });
    await m.close();
  });

  await check('Paper Mode: no page errors', async () => assert(errors.length === 0, errors.join('\n')));
  await ctx.close();
}
