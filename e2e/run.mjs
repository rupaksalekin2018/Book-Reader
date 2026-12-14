// End-to-end check in a real browser (Playwright + Chromium).
// Usage: npm run build && npm run e2e   (screenshots are written to e2e/out/)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { paperChecks } from './paper.mjs';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require('@playwright/test');
}
const { chromium } = playwright;

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out');
mkdirSync(out, { recursive: true });
const PORT = 4179;
const BASE = `http://localhost:${PORT}/`;
const FAST = JSON.stringify({ state: { rate: 2, pauseMs: 100 }, version: 1 });

let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failures++;
    console.log(`✗ ${name}\n  ${e.message}`);
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

async function makeFixtures(browser) {
  // A PDF with real text, printed by Chromium.
  const p = await browser.newPage();
  await p.setContent(`<html><body style="font-family:serif;font-size:14px;width:500px">
    <h1 style="font-size:30px">Photosynthesis</h1>
    <p>Plants make their own food using sunlight. This process is called photosynthesis and it happens in the chloroplasts.</p>
    <p>Chlorophyll is the green pigment that absorbs light energy. Without it, leaves could not capture sunlight.</p>
    <h1 style="font-size:30px">Respiration</h1>
    <p>Cells break down glucose to release energy for growth and repair.</p></body></html>`);
  const pdf = await p.pdf({ format: 'A5' });
  await p.close();
  writeFileSync(path.join(out, 'fixture.pdf'), pdf);

  const docx = new JSZip();
  docx.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  docx.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  docx.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Word lesson</w:t></w:r></w:p><w:p><w:r><w:t>Mitochondria are the powerhouse of the cell.</w:t></w:r></w:p></w:body></w:document>`);
  writeFileSync(path.join(out, 'fixture.docx'), await docx.generateAsync({ type: 'nodebuffer' }));

  const ep = new JSZip();
  ep.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  ep.file('META-INF/container.xml', `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  ep.file('content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>EPUB Story</dc:title></metadata><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>`);
  ep.file('c1.xhtml', `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Once upon a time</h1><p>A curious fox wandered through the forest at dawn.</p></body></html>`);
  writeFileSync(path.join(out, 'fixture.epub'), await ep.generateAsync({ type: 'nodebuffer' }));
}

/** A short sine-tone WAV standing in for a speech server's reply. */
function toneWav(seconds, rate = 24000) {
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * 8000), 44 + i * 2);
  return buf;
}

async function activeWords(page, ms) {
  const seen = new Set();
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const s = await page.locator('.w.active').first().getAttribute('data-s').catch(() => null);
    if (s != null) seen.add(s);
    await page.waitForTimeout(150);
  }
  return seen;
}

async function upload(page, file) {
  await page.goto(BASE);
  await page.locator('input[type=file]:not([data-testid])').setInputFiles(path.join(out, file));
  await page.waitForURL(/#\/read\//, { timeout: 30000 });
  await page.waitForSelector('[data-block]');
}

const server = spawn(process.execPath, [path.join(here, '..', 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: path.join(here, '..'), stdio: 'pipe' });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes(String(PORT)) && resolve());
  server.on('exit', (c) => reject(new Error(`preview exited ${c}`)));
  setTimeout(resolve, 8000);
});

const browser = await chromium.launch();
try {
  await makeFixtures(browser);
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addInitScript((s) => localStorage.setItem('read-with-me-settings', s), FAST);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await check('library loads and sample lesson opens', async () => {
    await page.goto(BASE);
    await page.getByText('Start the lesson').click();
    await page.waitForSelector('[data-block]');
    await page.screenshot({ path: path.join(out, '1-sample-before.png') });
  });

  await check('pressing Space reads aloud: the highlighted word advances', async () => {
    await page.keyboard.press('Space');
    // Headless Chromium has no audio: the engine waits once (2.5 s) for speech, then highlights at reading pace.
    const seen = await activeWords(page, 6000);
    assert(seen.size >= 5, `only ${seen.size} different words were highlighted`);
  });

  await check('the teacher underlines a word and writes a margin note', async () => {
    await page.waitForSelector('.note:has-text("middle")', { timeout: 15000 });
    const marks = await page.locator('svg path.draw-line').count();
    assert(marks >= 1, 'no hand-drawn marks');
    await page.waitForTimeout(8000);
    await page.screenshot({ path: path.join(out, '2-sample-teaching.png') });
  });

  await check('pause stops the highlight', async () => {
    await page.getByTestId('play').click();
    await page.waitForTimeout(400);
    const seen = await activeWords(page, 1500);
    assert(seen.size <= 1, 'highlight kept moving while paused');
  });

  await check('concept board lists what was learned', async () => {
    await page.getByRole('button', { name: /Notes/ }).click();
    await page.getByText('What we learned').waitFor();
    await page.waitForTimeout(500);
    assert(await page.locator('aside .note').count() >= 1, 'no notes on the board');
    await page.screenshot({ path: path.join(out, '3-concept-board.png') });
    await page.getByRole('button', { name: 'Close' }).click();
  });

  for (const [file, expected] of [
    ['fixture.pdf', 'Chlorophyll is the green pigment'],
    ['fixture.docx', 'Mitochondria are the powerhouse'],
    ['fixture.epub', 'A curious fox wandered'],
  ]) {
    await check(`${file.split('.')[1].toUpperCase()} upload opens and reads`, async () => {
      await upload(page, file);
      const body = await page.locator('main').innerText();
      assert(body.replace(/\s+/g, ' ').includes(expected), `text not found: ${expected}\n${body.slice(0, 300)}`);
      await page.getByTestId('play').click();
      // Headless Chromium's speech engine takes ~2 s to start each sentence, so watch for a while.
      const seen = await activeWords(page, 7000);
      assert(seen.size >= 3, `highlight did not move (${seen.size} words)`);
      await page.getByTestId('play').click();
    });
  }
  await page.screenshot({ path: path.join(out, '4-epub.png') });

  await check('any AI model: OpenAI-compatible endpoint (mocked) drives the teacher', async () => {
    const ai = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    await ai.addInitScript(() =>
      localStorage.setItem(
        'read-with-me-settings',
        JSON.stringify({ state: { rate: 2, pauseMs: 100, mode: 'study', provider: { kind: 'openai-compatible', preset: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' } }, version: 1 }),
      ),
    );
    const p = await ai.newPage();
    let calls = 0;
    await p.route('**/v1/chat/completions', async (route) => {
      calls++;
      const req = route.request().postDataJSON();
      const para = req.messages[1].content;
      const word = para.includes('osmosis') ? 'osmosis' : para.includes('membrane') ? 'membrane' : null;
      const notes = word
        ? { vocab: [{ word, meaning: word === 'osmosis' ? 'water moving through' : 'thin skin of a cell', say: `${word} explained`, emoji: '💧', mark: 'circle' }], keyIdeas: [{ text: 'Water moves to balance things', anchor: word }], connections: [] }
        : { vocab: [], keyIdeas: [], connections: [] };
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(notes) } }] }) });
    });
    await p.goto(BASE);
    await p.getByText('Paste text').click();
    await p.locator('#paste-title').fill('Biology notes');
    await p.locator('#paste-text').fill('Osmosis\n\nIn osmosis, water moves across a membrane from where there is more water to where there is less.\n\nThe cell membrane lets some things in and keeps others out.');
    await p.getByRole('button', { name: 'Start reading' }).click();
    await p.waitForSelector('[data-block]');
    await p.getByTestId('play').click();
    await p.waitForSelector('.note:has-text("water moving through")', { timeout: 20000 });
    assert(calls >= 1, 'model was not called');
    await p.waitForTimeout(2500);
    await p.screenshot({ path: path.join(out, '5-ai-teacher.png') });
    await ai.close();
  });

  await check('phone layout shows notes under the paragraph', async () => {
    const m = await browser.newContext({ ...playwright.devices['iPhone 13'] });
    await m.addInitScript((s) => localStorage.setItem('read-with-me-settings', s), FAST);
    const p = await m.newPage();
    await p.goto(BASE);
    await p.getByText('Start the lesson').click();
    await p.getByTestId('play').click();
    await p.waitForSelector('[aria-label="Teacher\'s notes"] .note', { timeout: 15000 });
    await p.waitForTimeout(3000);
    await p.screenshot({ path: path.join(out, '6-phone.png') });
    await m.close();
  });

  await check('Read & mark: reads without stopping, with coloured highlighter and silent notes', async () => {
    const mk = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    await mk.addInitScript((st) => localStorage.setItem('read-with-me-settings', st), FAST);
    const p = await mk.newPage();
    await p.goto(BASE);
    await p.getByText('Start the lesson').click();
    await p.getByTestId('mark-only').click();
    assert((await p.getByTestId('mark-only').getAttribute('aria-pressed')) === 'true', 'Mark only did not turn on');
    await p.getByTestId('play').click();
    let explained = false;
    const end = Date.now() + 14000;
    while (Date.now() < end) {
      if ((await p.locator('[aria-live=polite]').innerText()).includes('🧑‍🏫')) explained = true;
      await p.waitForTimeout(250);
    }
    assert(!explained, 'the teacher stopped to explain');
    const colours = await p.$$eval('.mk', (els) => [...new Set(els.map((e) => getComputedStyle(e).backgroundColor))].filter((c) => c !== 'rgba(0, 0, 0, 0)'));
    assert(colours.length >= 2, `expected several highlighter colours, got ${colours.join(' | ')}`);
    assert((await p.locator('.note').count()) >= 2, 'margin notes did not appear');
    assert((await p.locator('svg path.draw-line').count()) >= 2, 'no underlines drawn');
    await p.screenshot({ path: path.join(out, '8-read-and-mark.png') });
    await mk.close();
  });

  await check('speech server voice (e.g. Kokoro-FastAPI, mocked) is used for reading', async () => {
    const v = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    await v.addInitScript(() =>
      localStorage.setItem(
        'read-with-me-settings',
        JSON.stringify({ state: { voiceEngine: 'server', pauseMs: 100, speechServer: { preset: 'kokoro-fastapi', baseUrl: 'http://localhost:8880/v1', model: 'kokoro', voice: 'af_heart', teacherVoice: 'am_michael', apiKey: '' } }, version: 1 }),
      ),
    );
    const p = await v.newPage();
    const requests = [];
    await p.route('**/v1/audio/speech', async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill({ contentType: 'audio/wav', body: toneWav(0.25 + body.input.length * 0.012) });
    });
    await p.goto(BASE);
    await p.getByText('Start the lesson').click();
    await p.getByTestId('play').click();
    const seen = await activeWords(p, 5000);
    assert(requests.length >= 2, `only ${requests.length} speech requests`);
    assert(requests[0].model === 'kokoro' && requests[0].voice === 'af_heart', `unexpected request ${JSON.stringify(requests[0])}`);
    assert(seen.size >= 3, 'highlight did not move with server audio');
    await v.close();
  });

  await paperChecks({ browser, BASE, out, here, check, assert, FAST });

  if (process.env.E2E_KOKORO) {
    // Downloads the ~90 MB Kokoro model from huggingface.co, so it's opt-in: E2E_KOKORO=1 npm run e2e
    await check('natural Kokoro voice: smallest model first, zero pause, real audio drives the highlight', async () => {
      const k = await browser.newContext({ viewport: { width: 1360, height: 900 } });
      await k.addInitScript(() => {
        localStorage.setItem('read-with-me-settings', JSON.stringify({ state: { voiceEngine: 'kokoro', pauseMs: 100, pauses: 'zero' }, version: 1 }));
        window.__clips = [];
        window.__offsets = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...a) {
          window.__clips.push(this.buffer?.duration ?? 0);
          window.__offsets.push(a[1] ?? 0);
          return start.apply(this, a);
        };
      });
      // With `npm run models` done, everything must come from this site: block outside model hosts.
      const selfHosted = existsSync(path.join(here, '..', 'public', 'models', 'onnx-community', 'Kokoro-82M-v1.0-ONNX', 'onnx', 'model_quantized.onnx'));
      const outside = [];
      if (selfHosted) {
        await k.route(/huggingface\.co|\.hf\.co|cdn\.jsdelivr\.net/, (route) => {
          outside.push(route.request().url());
          return route.abort();
        });
      }
      const models = [];
      k.on('request', (r) => /\.onnx(\?|$)/.test(r.url()) && r.method() === 'GET' && models.push(r.url().split('/').pop()));
      const p = await k.newPage();
      await p.goto(BASE);
      assert(await p.evaluate(() => crossOriginIsolated), 'page is not cross-origin isolated');
      await p.getByText('Start the lesson').click();
      await p.getByTestId('play').click();
      await p.waitForFunction(() => window.__clips.length >= 3, null, { timeout: 120000 });
      const clips = await p.evaluate(() => window.__clips);
      assert(clips.every((d) => d > 0.5), `suspicious clip lengths ${clips}`);
      assert(outside.length === 0, `requested outside hosts: ${outside.join(', ')}`);
      assert(models.length === 1 && models[0].startsWith('model_q8f16.onnx'), `expected only the 86 MB model, got ${models.join(', ')}`);
      const offsets = await p.evaluate(() => window.__offsets);
      assert(offsets.some((o) => o > 0.1), `zero pause did not skip the leading silence (${offsets})`);
      if (selfHosted) console.log('  (model, voices and runtime all served by this site)');
      const seen = await activeWords(p, 4000);
      assert(seen.size >= 3, 'highlight did not follow the Kokoro audio');
      await p.screenshot({ path: path.join(out, '7-kokoro.png') });
      await k.close();
    });
  }

  await check('no uncaught page errors', async () => assert(errors.length === 0, errors.join('\n')));
} finally {
  await browser.close();
  server.kill();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll end-to-end checks passed');
process.exit(failures ? 1 : 0);
