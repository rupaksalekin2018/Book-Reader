# 📖 Read With Me

**A calm read-aloud teacher for any book, made for ADHD brains.**

Open a PDF, an EPUB, a Word file, slides or a photo of a page. Read With Me reads it aloud and lights up every word in big text. A pen glides under each word. Like a real teacher, it stops to **underline hard words**, **write short notes in the margin** ("cyclone = tornado 🌪️", "lumber: wood"), **explains them out loud**, and **draws arrows that connect ideas** across sentences. Then it keeps reading.

The idea comes from the "read a book with a teacher" style of video, where someone reads aloud, points with a pen, underlines words and writes small notes in the margin. This app does that for any book and any subject.

![The teacher reading The Wizard of Oz](docs/teacher.png)

## What it does

| | |
|---|---|
| 🎙️ **Natural human-like voice** | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), an open-source neural voice, runs **inside your browser** (free, private, works offline after a one-time download). Or use your device's voices, or a speech server (Kokoro-FastAPI, OpenAI TTS…). |
| 🖍️ **Word-by-word highlighting** | Big, calm text (24–72 px). A marker follows the voice, and an animated pen points under the current word. Click any word to start reading from there. |
| ✍️ **Teacher in the margin** | Hard words get a hand-drawn underline, circle or box, plus a handwritten note with meaning, pronunciation ("KUH-berd") and a tiny picture (emoji). |
| 🖍️ **Read & mark** | Tap **🖍️ Mark only** to have it read straight through without stopping. Each sentence gets a colored highlighter (yellow, green, pink, blue, orange) as the voice reads it. Hard words still get underlined or circled, and margin notes are written silently. |
| 🔬 **Paper Mode** | For scientific papers: equations rendered properly and read aloud as spoken maths, code shown with colors and read line by line, notes on any passage, equation or code, AI explanations, and export of everything (Markdown, printable PDF, flashcards, BibTeX, JSON, or one .zip). [Details below](#-paper-mode-scientific-papers). |
| 🗣️ **Explains out loud** | After a sentence, the teacher pauses, says the explanation (optionally in a second voice), then keeps reading. |
| 🔗 **Connects ideas** | Arrows link related words and phrases ("cyclone cellar" → "cyclone"). Key ideas are boxed. Everything collects in a **concept board** you can export as Markdown notes or CSV flashcards. |
| 🧠 **ADHD-friendly** | Focus mode (dims all but the current paragraph or sentence), Lexend / Atkinson Hyperlegible fonts, paper, night and high-contrast themes, a Pomodoro focus timer, short recap questions between sections, and keyboard control. |
| 📄 **Any file format** | PDF (including scanned PDFs, via OCR), EPUB, DOCX, PPTX (with speaker notes), ODT/ODP, RTF, HTML, Markdown, TXT, pasted text, and photos or scans (PNG/JPG/WebP/TIFF, via OCR). |
| 🤖 **Any AI, including local open-source models** | Claude, OpenAI, Gemini, OpenRouter, Groq, Together, Mistral, DeepSeek; **Ollama, LM Studio, llama.cpp, vLLM** on your own computer; or a small model running **inside the browser** (WebLLM). There is also a free no-AI dictionary mode, and a "just read aloud" mode. |
| 🔒 **Private** | No accounts, no server. Books, progress, notes and settings stay in your browser (IndexedDB). AI calls go straight from your browser to the provider you choose. |

Explanations can be in **any language** ("Explain in: Bangla"). That's great for learning English from English books.

## Run it on your own computer

You need **Node.js 20+** and **Git**. Chrome or Edge is recommended.

```bash
git clone https://github.com/rupaksalekin2018/Book-Reader.git
```

```bash
cd Book-Reader
```

```bash
git checkout claude/keen-brahmagupta-1zm667
```

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints (usually http://localhost:5173) and click **"Start the lesson"** on *The Wonderful Wizard of Oz* (public domain). It comes with hand-written teacher notes, so the full experience works with no AI set up.

For a production build:

```bash
npm run build
```

```bash
npm run preview
```

### Natural voice (Kokoro) locally

Tap **🎙️** in the reader, or go to Settings → Voice → Natural voice. The first time, it downloads the model (about 90–300 MB) from Hugging Face; after that it's cached. The dev server and preview server already send the headers that let it use all CPU cores. With a GPU in Chrome or Edge it's much faster.

### Optional: faster local voice server (Kokoro-FastAPI, needs Docker)

```bash
docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu
```

Settings → Voice → Speech server → URL `http://localhost:8880/v1`, model `kokoro`, voice `af_heart`.

### Optional: local AI teacher (Ollama)

```bash
ollama pull llama3.2
```

```bash
OLLAMA_ORIGINS="*" ollama serve
```

Settings → AI teacher → Local or OpenAI-compatible → Ollama.

### Keyboard

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `←` `→` | Previous / next sentence |
| `↑` `↓` | Faster / slower |
| `+` `-` | Bigger / smaller text |
| `N` | Concept board (what we learned) |
| `P` | Pauses: natural → short → zero |

The **🖍️ Mark only** button in the control bar switches between the teacher who stops to explain and *Read & mark* (continuous reading with colored highlighter, underlines and silent notes).

## 🔬 Paper Mode (scientific papers)

On the library page, choose **🔬 Study a scientific paper → 📄 Open a paper**, or **∑ Try a sample paper**. Any book in your library can also be opened in Paper Mode with its 🔬 button.

### What it reads, and how well

| You give it | Equations | Code |
|---|---|---|
| **LaTeX source**: `.tex`, or arXiv's **"TeX Source"** download (`.tar.gz`, single gzipped `.tex`, `.zip`, multi-file with `\input`) | ✅ exact | ✅ exact, with language |
| **arXiv HTML page** saved as `.html` (the LaTeX is stored inside each equation) | ✅ exact | ✅ |
| **Markdown** with `$…$` / `$$…$$` maths and ``` code fences | ✅ exact | ✅ |
| **PDF** | ⚠️ best effort: lines that are mostly maths symbols, or end with "(n)", become equations | ⚠️ lines in a monospace font become code, with indentation |
| DOCX, EPUB, TXT… | as normal text | as normal text |

From LaTeX the app understands:
- sections, numbered equations, `\ref`/`\eqref` and citations;
- `\newcommand`/`\DeclareMathOperator` macros;
- `align`, `cases` and matrices;
- `lstlisting`/`minted`/`verbatim` code, and `algorithmic` pseudocode;
- tables, theorems, lists, figure captions, accents and the bibliography.

### Reading aloud
- **Equations become spoken maths**, like a teacher reading the board:
  - `\theta_{t+1} = \theta_t - \eta \nabla L(\theta_t)` → "theta sub t plus 1 equals theta sub t minus eta the gradient of L of theta sub t";
  - `\sum_{i=1}^{n}` → "the sum from i equals 1 to n of";
  - `(a+b)^2` → "the quantity a plus b, squared";
  - matrices → "the 2 by 2 matrix with rows: a, b; c, d".

  The highlight follows the voice through words, inline equations and whole display equations. The 🔈 button under an equation shows exactly how it will be read.
- **Science language reads like a scientist would say it**, in equations and in normal sentences:
  - *Scientific notation:* `6.022 \times 10^{23}`, `6.02e23` and `1.6×10⁻¹⁹` → "6.02 times 10 to the 23rd", "1.6 times 10 to the minus 19".
  - *Units:* `9.81\,\mathrm{m/s^2}`, "37 °C", "1.5 mg/kg", siunitx `\SI{0.3}{\milli\second}` → "9.81 meters per second squared", "37 degrees Celsius", "1.5 milligrams per kilogram", "0.3 milliseconds". Measurements used as adjectives stay singular: "a 2 meter rod", "10 to 20 nanometer particles".
  - *Calculus and analysis:* "the second partial derivative of u with respect to t", "the gradient with respect to theta of L", "the Laplacian of u", "the divergence of E", "the limit as n approaches infinity of…".
  - *Statistics:* "x is distributed as the normal distribution with mean mu and variance sigma squared", "the variance of X", "the expectation over x of…".
  - *Structures:* "the absolute value of…", "the squared 2 norm of x", "the inner product of u and v", "the set of x such that…", "x in the closed interval from 0 to 1", "f maps R n to the real numbers", "big O of n log n".
  - *Natural phrasing:*
    - "three quarters" and "a plus b, all over c";
    - "a times the quantity b plus c" and "sine squared of theta";
    - "e to the minus lambda t", "negative 5" and "theta superscript t";
    - a spoken "times" where multiplication is implied.
  - *AI, ML and linear algebra:*
    - "A in R m by n", "the Frobenius norm of A", "column j of A", "A pseudo-inverse";
    - "A is positive semidefinite", "vector x dot vector y", "vector u cross vector v";
    - "p of y given x, parameterized by theta", "the K L divergence between p and q";
    - "with mean 0 and covariance I", "the arg max over theta of…", "the indicator that y equals k", "relu of x equals the maximum of 0 and x";
    - "attention of Q, K and V, equals softmax of Q K transpose over the square root of d sub k, times V";
    - "the set of x sub i, y sub i, for i from 1 to N", "layer norm of x", "L C E", "d out", "subject to".

    In prose: "7B parameters", "2T tokens", "3×3 convolutions", "1e-4" and "O(n^2)" → "7 billion parameters", "2 trillion tokens", "3 by 3 convolutions", "10 to the minus 4", "big O of n squared".
  - *Chemistry:* `\ce{2H2 + O2 -> 2H2O}` is displayed properly and read "2 H 2 plus O 2 yields 2 H 2 O".
  - *Paper abbreviations:* "Fig. 3", "Eq. 2", "i.e.", "e.g.", "vs.", "et al.", "±" and "p < 0.05" → "Figure 3", "Equation 2", "that is", "for example", "versus", "plus or minus", "p less than 0.05". These no longer break sentences.
  - Inline maths fits its sentence: "The gradient $\nabla L$" reads "The gradient of L", and "with $\eta > 0$" reads "with eta greater than 0".
- **Code is read line by line** with the current line highlighted. Settings, in the control bar:
  - *Read code naturally* (default): "define gradient descent of X, y, learning rate equals 0.1";
  - *Read every symbol*: "open paren";
  - *Summarise code*;
  - *Skip code*.
- **Equations**, in the control bar: *Read equations*, *Just say "equation"*, or *Skip equations*.
- Uses the same voices, speed and pause settings as the book reader. Citations are silent.

### Notes, AI help and export
- **Select any text → 📝 Note.** Every block also has a 📝 button; equation and code notes keep the equation (rendered) or the code as the quote. Notes can be labelled 💡 Idea, ❓ Question, ⭐ Important or ✅ To do, and there's a whole-paper summary box. Notes are saved in your browser as you type.
- **🧑‍🏫 Explain** on any equation, code block, paragraph or selection asks your chosen AI model (Settings → AI teacher, including local models like Ollama) for: plain words, each symbol or step, and why it matters. The explanation is kept under the block and in your notes, and 🔊 reads it aloud.
- **⬇️ Export** gives you:
  - **My notes (Markdown):** grouped by section, with all equations;
  - **Whole paper + notes (Markdown):** LaTeX maths, code fences, notes as call-outs;
  - **Printable page (HTML):** equations as MathML, works offline, then *Save as PDF*;
  - **Flashcards (CSV):** for Anki or Quizlet;
  - **Reference (BibTeX)**;
  - **Backup (JSON)**;
  - or **📦 Export everything (.zip)** with all of these.

**Keyboard in Paper Mode:** `Space` play/pause, `←` `→` previous/next sentence, equation or code line.

## Choosing the AI teacher

Open **⚙️ Settings → AI teacher**, pick one option and press **Test connection**.

- **📚 Free dictionary (default):** no AI. Underlines long, uncommon words and looks them up on dictionaryapi.dev. English only.
- **🖥️ Local or OpenAI-compatible:** any server that speaks the OpenAI chat API.
  - **Ollama:** `ollama pull llama3.2`, then start it so this site may call it:

    ```bash
    OLLAMA_ORIGINS="*" ollama serve
    ```

    Use the URL `http://localhost:11434/v1`. You can narrow `*` to your site's URL.
  - **LM Studio:** Developer tab → load a model → start the server → turn on **Enable CORS**. URL `http://localhost:1234/v1`.
  - **llama.cpp / vLLM / LocalAI:** start the OpenAI-compatible server with CORS allowed.
  - **OpenAI, OpenRouter, Groq, Together, Mistral, DeepSeek:** pick the preset and paste your API key.
- **🧠 In-browser model:** runs Qwen 2.5, Llama 3.2, Phi 3.5 or Gemma 2 inside the tab with WebGPU (desktop Chrome or Edge). The first run downloads about 1–2 GB; after that it works offline.
- **✳️ Claude:** paste an Anthropic API key. The default model is `claude-opus-5-5`; `claude-haiku-5-5` is much cheaper and faster.
- **🔷 Gemini:** paste a Google AI Studio key.

API keys are stored only in your browser and are sent only to the provider you picked. Don't save keys on a shared computer.

Notes are cached per paragraph, model and settings, and the next paragraphs are prepared ahead, so the teacher rarely makes you wait. If a model fails or returns broken JSON, the app repairs or retries once, then simply keeps reading without notes.

## Choosing the voice

Open **⚙️ Settings → Voice**, or tap **🎙️** in the control bar to switch between the natural voice and your device voice.

- **🎙️ Natural voice (Kokoro):** the Kokoro-82M model (Apache-2.0) runs in a background Web Worker through [kokoro-js](https://www.npmjs.com/package/kokoro-js).
  - **Smallest model first:** the first use downloads only the 86 MB `model_q8f16.onnx`, on every computer. It runs on all CPU cores via WASM. If that file can't run, the app falls back to the 92 MB 8-bit model. The browser caches it.
  - **Optional full quality:** Settings → Voice → Model size → *Full quality* switches to the 326 MB model on the GPU (WebGPU in Chrome or Edge).
  - 13 hand-picked US and UK voices. Pick a different teacher voice for explanations (default: *Heart* reads, *Michael* explains).
  - Speech is generated phrase by phrase, and the next phrase and sentence are prepared while the current one plays.
  - English only. Books in other languages automatically use the device voice.
- **Pauses between sentences:** *Natural*, *Short* or *Zero pause* (keyboard: `P`).
  - *Zero pause* removes the gap between paragraphs and the thinking pause around explanations, and natural voices skip the silence Kokoro adds at the start and end of every clip (about 0.3 s before and 0.45 s after).
  - Device voices always leave a tiny gap between sentences.
- **🔈 Device voice:** instant, offline, any language. Edge's "Natural" voices are very good.
- **🖥️ Speech server:** anything that speaks OpenAI's `POST /v1/audio/speech`.
  - **Kokoro-FastAPI** on your own computer. Fast native speed, GPU optional, more languages:

    ```bash
    docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu
    ```

    Use the URL `http://localhost:8880/v1`, model `kokoro`, and a voice like `af_heart` (voices can be mixed: `af_heart+af_bella`).
  - **OpenAI TTS** (`gpt-4o-mini-tts`), or Orpheus, Chatterbox, openedai-speech/Piper and LocalAI servers.

Neural voices don't report word timings, so the highlight is timed from the generated audio: silence is trimmed, then each phrase is spread over its words by syllables and punctuation. If a natural voice fails, reading continues with the device voice.

**Speed tip:** the in-browser voice needs the page to be *cross-origin isolated* to use several CPU threads. The dev server, `vite preview`, `netlify.toml` and `vercel.json` already send the needed headers (`COOP: same-origin`, `COEP: credentialless`). GitHub Pages can't send custom headers, so on Pages the CPU voice runs on one thread. On slower computers without a GPU there can be short pauses between phrases; a local Kokoro-FastAPI server avoids them.

## Connect Kokoro locally with Hugging Face

Kokoro-82M is an open-source (Apache-2.0) voice model hosted on Hugging Face:
- Original model: https://huggingface.co/hexgrad/Kokoro-82M
- Browser (ONNX) version used by this app: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX

There are three ways to use it.

### Option A: In the browser (easiest, nothing to install)

1. Start the app locally with `npm run dev`, or open the hosted site.
2. In the reader, tap **🎙️**, or go to **Settings → Voice → Natural voice (Kokoro)**.
3. The first time, the app downloads the smallest model, 86 MB, from the site (or Hugging Face). *Full quality* in Settings downloads the 326 MB model instead (GPU only).
4. The browser caches it, so later sessions start quickly and work offline.

If the download fails, check that your network allows `huggingface.co` and its CDN (`*.hf.co`), plus `cdn.jsdelivr.net` (speech runtime files).

### Option B: Kokoro-FastAPI on your computer (fastest, more languages)

Kokoro-FastAPI downloads Kokoro from Hugging Face and serves it with an OpenAI-compatible API.

**With Docker:**

```bash
docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu
```

With an NVIDIA GPU:

```bash
docker run --gpus all -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu
```

**Connect it in the app:** Settings → Voice → **Speech server** →
- Server: *Kokoro-FastAPI*
- URL: `http://localhost:8880/v1`
- Model: `kokoro`
- Voice: `af_heart`. The teacher voice can be e.g. `am_michael`. Voices can be mixed: `af_heart+af_bella`.

Press **▶ Test voice**.

### Option C: Host the model files with the app (self-hosted, no Hugging Face at runtime)

One command downloads Kokoro into `public/models/`:

```bash
npm run models
```

It fetches, smallest first, the default model (`onnx/model_q8f16.onnx`, 86 MB), its fallback (`onnx/model_quantized.onnx`, 92 MB), and the tokenizer and config files, pinned to a fixed Hugging Face revision. It also copies the 13 voices. Add `-- --full` to also fetch the full-quality GPU model (`onnx/model.onnx`, 326 MB).

After that, `npm run dev` and `npm run build` serve the model from the app's own site, so readers never contact Hugging Face or jsDelivr:
- The voice worker checks for `models/onnx-community/Kokoro-82M-v1.0-ONNX/` next to the app and uses it when present, falling back to Hugging Face for anything missing.
- ONNX Runtime's loader and WASM are bundled into the build.

`public/models/` is ignored by git (too large); the deploy workflow downloads it again during each build, cached between runs.

You can also download the files manually with the Hugging Face CLI:

```bash
pip install -U huggingface_hub
```

```bash
huggingface-cli download onnx-community/Kokoro-82M-v1.0-ONNX --local-dir ./public/models/onnx-community/Kokoro-82M-v1.0-ONNX
```

### Voices

| Voice | Style |
|---|---|
| `af_heart` | US female, warmest (default reader) |
| `af_bella`, `af_nicole`, `af_sarah` | US female |
| `am_michael` | US male, calm (default teacher) |
| `am_fenrir`, `am_puck` | US male |
| `bf_emma`, `bf_isabella` | UK female |
| `bm_george`, `bm_fable` | UK male |

### Troubleshooting

- **Pauses between phrases:** your CPU is slow. Use Chrome or Edge with a GPU, or Option B.
- **"Could not reach the speech server":** make sure the Docker container is running on port 8880 and the URL ends with `/v1`.
- **Non-English books:** the in-browser Kokoro speaks English only, so the app switches to your device voice. Kokoro-FastAPI supports more languages.

## Put it online

`npm run build` creates a fully static site in `dist/` (relative paths and hash routing), so it can be hosted anywhere. Run `npm run models` first to include the Kokoro voice model.

### GitHub Pages (live)

**https://rupaksalekin2018.github.io/Book-Reader/**

`.github/workflows/deploy-pages.yml` deploys on every push to `claude/keen-brahmagupta-1zm667` (the default branch) or `main`. You can also run it from **Actions → Deploy to GitHub Pages → Run workflow**. It:
1. runs the tests;
2. downloads the 86 MB Kokoro model, its 92 MB fallback and the voices (cached between runs);
3. builds the app;
4. pushes the built site to the `gh-pages` branch as a single fresh commit.

GitHub Pages serves that branch. The 326 MB full-quality model is left out because git can't store files over 100 MB; readers who pick *Full quality* fetch it from Hugging Face instead.

GitHub Pages can't send custom headers, so `public/coi-sw.js` (a tiny service worker) adds the cross-origin isolation headers in the browser. That lets the natural voice use every CPU core. The page reloads once on the first visit while it installs.

### Netlify / Vercel / Cloudflare Pages

Import the repo. `netlify.toml` and `vercel.json` are included (build `npm run build`, output `dist`) and send the isolation headers directly. Change the build command to `npm run models && npm run build` to self-host the voice model there too.

## How it works

```
file ─▶ ingest/ (pdf, epub, docx, pptx, odt, rtf, html, md, txt, OCR)
          └─▶ BookDoc { chapters → blocks }  (long paragraphs split at sentence ends)
                │
                ├─▶ teacher/annotate.ts ──▶ any LLM (providers/) or dictionary
                │       prompt → JSON {vocab, keyIdeas, connections, checkQuestion}
                │       validated (zod) · repaired · cached (IndexedDB) · prefetched
                │
                └─▶ player/script.ts:  read(sentence) → explain(word) → … → sum up → link
                        player/lessonPlayer.ts runs the steps with the speech engine
                        tts/webSpeech.ts: browser voices + word boundary events,
                        with a timed fallback when a voice gives no word events
                                │
                                ▼
                 ui/Reader.tsx  word spans · focus · pen · TeacherInk (SVG marks,
                                margin notes, arrows) · concept board · recap · timer
```

## Development

```bash
npm test
```

Runs the unit tests: parsers for every format, segmentation, JSON repair, script builder, player, and annotator with a mocked local model.

```bash
npm run build && npm run e2e
```

Runs the browser end-to-end checks with Playwright: real PDF, DOCX and EPUB uploads, highlighting, notes, a mocked Ollama endpoint, a mocked speech server, and the phone layout. Screenshots go to `e2e/out/`.

```bash
E2E_KOKORO=1 npm run e2e
```

Also downloads the real Kokoro model and checks that its audio drives the highlight.

<p align="center"><img src="docs/ai-teacher.png" width="66%" alt="AI teacher with a local model"> <img src="docs/phone.png" width="24%" alt="Phone layout"></p>

## Session log

What was built, decided and tested in each work session: [docs/SESSION_LOG.md](docs/SESSION_LOG.md).

## Roadmap

- Exact word timings from Kokoro-FastAPI's captioned speech endpoint
- Optional accounts to sync your library, progress and notes across devices
- "Ask the teacher" chat about the current paragraph
- Paper Mode: figures from LaTeX sources and PDFs, and importing a JSON backup
- Spaced-repetition review of saved words
