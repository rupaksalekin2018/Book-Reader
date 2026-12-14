# Session log

A running record of work sessions on Read With Me: what was asked, what was built and decided, how it was tested, and what is still open. Add new entries at the top.

---

## 2026-12-14 (continued): AI, ML and linear algebra notation

**Request:** read AI, ML and linear algebra notation smoothly too.

**Audit:** 45 typical expressions (transformers, VAEs, regression, optimization, kernels) and ML prose. Main problems:
- `p(x|z)` read as an absolute value; `D_KL(p‖q)` read as a product with a norm;
- `ℝ^{m×n}` read "times"; `A_{:,j}` read "A sub, j"; `A ⪰ 0` read "succeq";
- `\arg\max` read "the argument of the maximum"; `O(n^2)` read "O times…";
- `max(0, x)` lacked "and"; a "times" was missing after `softmax(…)V`;
- in prose, "7B" read as "7 byte" and "2T" as "2 tesla".

**What changed** (`mathSpeech.ts`, `sciText.ts`):
- **Linear algebra:**
  - "m by n" spaces; "column j of A" / "row i of A";
  - Frobenius, nuclear and operator norms; "pseudo-inverse";
  - positive (semi)definite; "dot" and "cross" between vectors.
- **Probability:**
  - a lone "|" inside a function's brackets means "given";
  - ";" in arguments → "parameterized by";
  - the K L divergence "between p and q";
  - normal distribution "covariance" when the second argument is a matrix;
  - "the indicator that …".
- **ML functions:**
  - arguments joined with "and"; "times" after a call followed by a value;
  - "the arg max over …"; "big O of";
  - camelCase names split ("layer norm", "multi head");
  - acronym subscripts spelled ("L C E"); text subscripts as words ("d in", "d out");
  - `\text{s.t.}` → "subject to";
  - dataset sets "for i from 1 to N".
- **ML prose:**
  - K/M/B/T counts → thousand, million, billion, trillion (still "300 K" → kelvin);
  - "3×3" → "3 by 3"; "1e-4" → "10 to the minus 4";
  - big-O and caret powers in plain text.
- **Fix:** a full stop after a function argument could be dropped.

**Verification:**
- 200 unit tests, including 41 new ML/linear-algebra cases.
- 23 browser checks pass.
- A 39-second Kokoro recording of the ML reading was shared with the user.

---

## 2026-12-14 (continued): Natural science and maths reading

**Request:** Paper Mode missed scientific notation and didn't sound natural for science and mathematical language.

**Audit first.** I fed 50 typical equations and sentences through the reader. Problems found:
- "10 to the 23th" (grammar mistake), and `6.02e23` and `1.6×10⁻¹⁹` read literally;
- units spelled letter by letter ("m o l inverse") or garbled ("25 to the composed with C");
- "d y over d x" instead of a derivative;
- silent absolute values and inner products;
- "script N of mu, sigma squared" for a normal distribution;
- "sin", "tanh", "Var" read as written;
- "Fig. 3, Eq. 2", "i.e." and "e.g." read literally, with "Eq. 2" splitting the sentence.

**What changed:**
- `src/paper/units.ts` (new): unit expressions → words, with SI prefixes, "per", powers, plurals, "kelvin" and "degrees Celsius".
- `src/paper/sciText.ts` (new): reading for normal sentences:
  - scientific notation in all common forms, numbers with units, ranges "10–20" → "10 to 20", "±", comparisons;
  - paper abbreviations; measurements used as adjectives stay singular.
  - Spoken replacements are separate highlightable parts, so the screen text is unchanged.
- `src/paper/mathSpeech.ts` (rewritten):
  - derivatives (ordinary, partial, higher order, operator form), ∇ forms (gradient with respect to, Laplacian, divergence, curl);
  - normal and uniform distributions, big O, |…|, norms with p and squared, ⟨u, v⟩, sets with "such that", intervals, "f maps X to Y", "approaches" in limits;
  - function names as words; vectors and matrices from bold letters;
  - fraction phrasing by complexity ("three quarters", "all over", "over the quantity");
  - "the quantity" for products of sums, implied "times", "negative 5", "superscript (t)", "x max";
  - exponents: ordinals and "to the minus …";
  - units after numbers inside maths; siunitx (`\SI`, `\si`, `\num`, `\qty`); chemistry (`\ce` with KaTeX mhchem);
  - text arguments kept verbatim, so "m s⁻¹" isn't read as "ms".
- In prose, inline maths no longer repeats the word just said ("The gradient of L"), and short phrases drop "is" ("eta greater than 0").
- Sentence splitting no longer breaks at initials ("A. Cauchy") or at "Eq."/"Sec."/"et al.". This helps the book reader too.
- LaTeX `\SI{…}{…}`, `\num{…}` and `\ce{…}` in running text are kept instead of losing their units.

**Verification:**
- 159 unit tests, including a new `tests/science.test.ts` with 72 cases: units, notation, natural phrasing, prose, siunitx and chemistry, and mhchem rendering.
- 23 browser checks pass.
- A 31-second Kokoro recording of the new reading was generated and shared with the user.

---

## 2026-12-14 (continued): Paper Mode

**Request:** a separate feature for reading scientific papers, with proper reading of equations and code, plus taking notes and exporting everything.

### What was built (`src/paper/`, `src/ui/paper/`)

- **Separate screen:** 🔬 Paper Mode at `#/paper/<id>`, loaded only when used (its own 373 KB chunk). The library has a "Study a scientific paper" section and a 🔬 button on every book. Includes an original sample paper on gradient descent.
- **Inputs:**
  - **LaTeX** (`latex.ts`): sections and numbering, `\ref`/`\eqref`, citations, macros (`\newcommand`, `\def`, `\DeclareMathOperator`), `align`/`gather`/`eqnarray`, code listings with language, `algorithmic` → pseudocode, tables, theorems, lists, captions, accents, bibliography, `\input` across files.
  - **Archives** (`archive.ts`): arXiv `.tar.gz`, single gzipped `.tex`, `.tar`, `.zip`.
  - **arXiv HTML:** reads the LaTeX from `<math alttext>`, plus equation numbers and code languages.
  - **Markdown:** `$…$` maths is protected from the Markdown parser.
  - **PDF:** monospace lines become code (indentation kept); maths-like and "(n)"-numbered lines become equations.
- **Display:** KaTeX for inline and display equations, with numbers; highlight.js for 14 languages; line numbers; pseudocode with rendered maths.
- **Spoken maths** (`mathSpeech.ts`):
  - LaTeX → natural English: fractions, powers ("squared", "transpose", "inverse"), sub/superscripts, sums, integrals, limits, arg min/max, roots, binomials, Greek letters, accents, fonts, ℝ/𝔼, norms, "the quantity …", matrices, cases, aligned rows, unknown commands read by name;
  - Unicode maths from PDFs.
- **Spoken code** (`codeSpeech.ts`): natural mode (identifiers split, operators as words, calls as "of") and verbatim mode, plus a brief summary.
- **Speech map** (`parts.ts`): spoken text → screen. The highlight follows words, inline equations, display equations and code lines. The paper player reads sentence by sentence, equation by equation and line by line, with prefetch for neural voices.
- **Notes:**
  - a new `userNotes` table (Dexie v2);
  - notes from text selection or the per-block 📝 button (equation and code quotes kept), labels, a whole-paper summary, autosave, filter, jump;
  - **🧑‍🏫 Explain** with the user's AI provider (works with local models).
- **Export** (`export.ts`): notes.md, paper.md (notes as call-outs), a printable paper.html (MathML, offline), flashcards.csv, reference.bib, notes.json, or everything in one .zip.

### Fixes made along the way

- Code blocks lost their line breaks in the shared text clean-up, and Markdown code lost its language. Both fixed, so books benefit too.
- The selection "📝 Note" button could sit under the top bar; it now flips below the selection.
- The notes drawer was rendered twice on wide screens.
- On phones, wide equations and code stretched the page. Now only the equation or code block scrolls sideways.
- Note cards picked up the handwriting font because of a class-name clash.

### Verification

- **Unit tests:** 87, including 42 new Paper Mode tests.
  - LaTeX: metadata, numbering and refs, code and pseudocode, citations, lists, tables, theorems, bibliography, inline clean-up, macros, `\input`.
  - tar.gz/gzip/zip; 16 equation-speech cases; code speech; the speech-to-screen map.
  - Markdown, arXiv HTML and PDF equation detection; every export format.
- **Browser checks:** 23 (10 new for Paper Mode).
  - KaTeX and highlighted code render.
  - The highlight follows display equations, inline equations and code lines.
  - Selection notes and equation notes persist after a reload.
  - AI explain works with a mocked local model.
  - The export .zip contains all six files with the right content.
  - Real uploads work: `.tar.gz` LaTeX source, Markdown, and a Chromium-printed PDF (the equation and the indented code were both detected).
  - The phone layout has no sideways scroll.

### Limits

- PDFs can't give back the original LaTeX. Their equations are read from Unicode symbols and may be imperfect, so the app tells the reader to use the LaTeX source when possible.
- Figures and images are not shown (only their captions).
- JSON backups can be exported but not imported yet.
- AI explanations need an AI model set up; the free dictionary mode can't explain.

---

## 2026-12-14

**Branch:** `claude/keen-brahmagupta-1zm667` (default branch).
**Commits today:** `d8cb6be`, `1dda90e`, plus the Read & mark and deploy-workflow commit

### 1. Self-host the Kokoro model

**Request:** download the model files and deploy everything so it can be used. The user made the repository public during the session.

- `npm run models` (`scripts/fetch-models.mjs`) downloads Kokoro-82M from Hugging Face into `public/models/`:
  - Pinned to revision `1939ad2a`.
  - CPU model `model_quantized.onnx` (92 MB), GPU model `model.onnx` (326 MB), config and tokenizer.
  - 13 voices, copied from the `kokoro-js` package.
  - Skips files already present; retries on failure.
- The voice worker now prefers the site's own copy and falls back to Hugging Face only for missing files. kokoro-js's fixed voice URLs are redirected to the local copy.
- ONNX Runtime's loader (`.mjs`) and WASM are bundled into the build. Previously the loader came from jsDelivr.
- `public/coi-sw.js`: a service worker that adds the cross-origin isolation headers on hosts that can't send them (GitHub Pages), so the voice can use every CPU core. The page reloads once on the first visit.

### 2. Deploy

- GitHub's Pages settings API is blocked from this session, so Pages can't be switched on from here.
- `deploy-pages.yml` now:
  - deploys on pushes to the default branch and `main`, or when run by hand;
  - runs the tests;
  - downloads the model, cached between runs;
  - builds and publishes about 440 MB.
- Target URL: https://rupaksalekin2018.github.io/Book-Reader/

**Verification:**
- 38 unit tests.
- 13 Playwright checks. The real Kokoro check now blocks Hugging Face and jsDelivr and still plays audio entirely from the site.
- Simulated GitHub Pages (plain HTTPS static server, no special headers, `/Book-Reader/` sub-path): the service worker made the page cross-origin isolated, and Kokoro played 3 clips with zero outside requests.

---

### 3. Live on GitHub Pages

- The user asked me to do all the deploy steps. The Pages settings API is blocked here, so I pushed the built site (app + CPU model + voices, 127 MB) to a new `gh-pages` branch. GitHub switched Pages on automatically.
- GitHub reported the deployment as successful at https://rupaksalekin2018.github.io/Book-Reader/
- The deploy workflow now does the same on every push. It builds with the CPU model and publishes to `gh-pages` as a fresh single commit (`peaceiris/actions-gh-pages`, `force_orphan`), so model files don't pile up in git history.
- The GPU model (326 MB) is over git's 100 MB file limit, so GPU readers fetch it from Hugging Face.
- Not verified: opening the live site from this sandbox. `rupaksalekin2018.github.io` isn't on the environment's allowed hosts; the request to add it was interrupted before it was answered.

### 4. New feature: Read & mark

**Request:** read aloud with colored marks and underlines, without the sentence-by-sentence explaining.

- A **🖍️ Mark only** button in the control bar turns off the teacher's spoken explanations (and recap questions) and turns on a colored highlighter.
- Each sentence gets its own highlighter color (yellow, green, pink, blue, orange), filled in word by word as it is read. Finished paragraphs stay highlighted.
- The current word gets a bold underline.
- Hard words still get pen underlines, circles and boxes. Margin notes, key ideas and links appear silently when the voice reaches them.
- The highlighter can also be switched on by itself in Settings → Reading.
- Code: `src/ui/marker.ts` (band logic), `BlockView` (bands across words and spaces), Reader wiring.
- **Tests:** 41 unit tests, including 3 new marker tests. 13 end-to-end checks, including a new Read & mark check: no explanation bubble in 14 s of reading, at least 2 highlighter colors, margin notes and underlines present.

---

### 5. Smallest Kokoro model first, and zero pause

**Request:** make sure the ~85 MB (smallest) Kokoro model is downloaded first; add a zero-pause option.

**Smallest model first:**
- The default is now `model_q8f16.onnx` (86 MB, the smallest Kokoro file) on every computer, running on the CPU (WASM).
- Before this, CPUs downloaded the 92 MB file and GPUs the 326 MB one.
- transformers.js has no name for this variant, so the worker loads it by file name (`model_file_name`). If it can't run, the app falls back to the 92 MB `model_quantized.onnx`.
- New setting, Model size: *Small (86 MB)* by default, or *Full quality (326 MB, GPU)*.
- `npm run models` downloads the 86 MB file first, then the 92 MB fallback; `--full` adds the GPU model. The deploy publishes both small files.

**Zero pause:**
- New setting, Pauses between sentences: *Natural* / *Short* / *Zero* (keyboard `P`).
- *Zero* removes the paragraph gap (250 ms) and the thinking pauses around explanations.
- It also trims the silence Kokoro puts around each clip, keeping 0.05 s at each end. Measured on real output: about 0.3 s before and 0.45 s after each clip.
- The silence detector now checks every sample.
- *Short* keeps 0.15 s at each end and uses 40 % punctuation pauses.

**Verification:**
- 45 unit tests. New ones: silence detection, trim amounts, and player timing (natural over 800 ms vs zero under 300 ms on the same paragraphs).
- 14 end-to-end checks. The real-Kokoro check now asserts that the only model file downloaded is `model_q8f16.onnx` and that zero pause skips the leading silence.
- Browser run: the 86 MB model played real speech with Hugging Face and jsDelivr blocked. With zero pause, a 1.63 s clip played only its 0.75 s of speech.

---

## 2026-11-09

**Branch:** `claude/keen-brahmagupta-1zm667`. This is the only branch and the GitHub default.
**Commits today:** `4a8f245`, `8ab018f`, `627fb9c`

### 1. Idea and plan (approved)

**Request:** software that reads any book aloud the way the teacher in the reference video does ("Learn English with a Book: The Wizard of Oz, Deep Work Session"). For an ADHD learner. Big text, each word highlighted, hard words explained, sentences and ideas connected. A web app that accepts every common file format and runs as an online platform. Plan first, build only after approval.

**What the video shows:** the teacher reads aloud and points a pen under each word. They underline hard words and write short margin notes ("cyclone = tornado" with a little drawing, "lumber: wood", "for: because", "cupboard → kuh-berd", "garret: attic"). They pause to explain, then keep reading.

**Decisions made with the user:**
- AI teacher: "universal". Any provider, including open-source local models.
- Voice: the browser's built-in voice first.
- Accounts: none for now. Everything is stored locally in the browser.

The plan was approved, then built.

### 2. First build: commit `4a8f245`

**Stack:** Vite + React + TypeScript (static site), Tailwind, Zustand, Dexie (IndexedDB), zod, Vitest, Playwright.

- **File import (`src/ingest/`):**
  - Formats: PDF (pdf.js, with OCR for scanned pages via tesseract.js), EPUB, DOCX (mammoth), PPTX (with speaker notes), ODT/ODP, RTF, HTML, Markdown, TXT, pasted text, and images (OCR).
  - Everything becomes one `BookDoc` model. Long paragraphs are split at sentence ends.
- **Lesson player (`src/player/`):** reads a sentence, explains the words in it, sums up the paragraph, and links ideas. Supports pause/resume, click-a-word-to-start, and next/previous sentence.
- **Speech (`src/tts/`):** browser voices with word-boundary events. A timed fallback moves the highlight when a voice reports no word timings or there are no voices at all.
- **AI teacher (`src/teacher/`):**
  - Providers: Claude (Anthropic SDK), any OpenAI-compatible server (Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Groq, Together, Mistral, DeepSeek, OpenAI), Gemini, an in-browser model (WebLLM), and a free dictionary mode.
  - The model returns JSON notes, which are validated, repaired if broken, cached in IndexedDB and fetched ahead of time.
  - Teaching modes: language learning, studying a subject, or just reading. A density setting controls how often the teacher stops. An "explain in" language setting.
- **UI (`src/ui/`):**
  - Big-text reader with focus modes and an animated pen pointer.
  - Hand-drawn SVG underlines, circles and boxes; handwritten margin notes; arrows that route under the text lines; dashed links between related phrases.
  - Mobile layout with notes cards. Concept board with Markdown/CSV export. Recap questions, Pomodoro timer, three themes, keyboard shortcuts.
- **Sample book:** *The Wonderful Wizard of Oz*, chapter 1 opening, with hand-written teacher notes modelled on the video.
- **Deploy:** GitHub Actions CI, a GitHub Pages workflow, `netlify.toml`, `vercel.json`.

**Bugs found and fixed during testing:**
- Arrows to the margin crossed through the text like a strikethrough. They now run in the gap under each line.
- Custom button styles overrode Tailwind classes (the play button wasn't round). Moved them into `@layer components`.
- Devices with no voices waited 1.5 s before every sentence because the empty voice list was reloaded each time. Voices now load once.
- Speech that never starts now switches to timed highlighting for the rest of the session.
- Small models' key ideas sent as plain strings are now accepted.
- mammoth needs `buffer` under Node but `arrayBuffer` in the browser. Both are passed.
- The concept board showed words not yet read. It now shows only what has been explained.

**Verification:**
- 34 unit tests: parsers for every format, segmentation, JSON repair, script builder, player, and annotator with a mocked Ollama endpoint.
- 11 Playwright checks: real PDF, DOCX and EPUB uploads, highlighting, notes, the mocked AI teacher, and the phone layout.

### 3. Natural voice (Kokoro): commit `8ab018f`

**Request:** find an amazing natural voice tool like Kokoro.

**Choice:** Kokoro-82M (Apache-2.0) through `kokoro-js`, running in a Web Worker. It uses WebGPU when available, otherwise multi-threaded WASM. Plus a generic engine for any server with OpenAI's `/v1/audio/speech` API, covering Kokoro-FastAPI (local), OpenAI TTS and similar servers.

- **Shared audio engine (`src/tts/audioClip.ts`):**
  - Splits speech into phrases with a short first phrase, so sound starts sooner.
  - Prepares the next phrase and the next sentence while the current one plays.
  - Times the highlight from the audio: silence is trimmed, then the time is spread over the words by syllables and punctuation.
  - Falls back to the device voice on any error.
- **Voices:** 13 curated Kokoro voices. Heart reads by default, Michael is the teacher.
- **Speed headers:** cross-origin isolation (`COOP: same-origin`, `COEP: credentialless`) on the dev and preview servers, Netlify and Vercel, so ONNX Runtime can use every CPU core.
- **UI:** a voice picker in Settings, a 🎙️ toggle in the control bar, download progress, and an error toast.

**Environment change:** created a personal cloud environment, "Book-Reader". It allows `huggingface.co`, `us.aws.cdn.hf.co`, `cas-bridge.xethub.hf.co`, `cdn-lfs.hf.co`, `cdn-lfs-us-1.hf.co` and `cdn.jsdelivr.net`, so the real model could be downloaded and tested.

**Measurements (sandbox, 4 CPU cores, no GPU):**

| Run | Result |
|---|---|
| Node (native) | Model loads in 9 s. 8.1 s of speech generated in 6.5 s, about 1.25× real time. |
| Browser, WASM, single thread | About 0.35× real time. |
| Browser, cross-origin isolated, 4 threads, phrase streaming | About 0.6× real time. |

**Fixes found while measuring:**
- Prefetched audio jumped ahead of the current sentence in the worker queue. The current speech is now requested first.
- The first phrase was too long, so the first sound came late. It is now about 60 characters.

**Verification:**
- 38 unit tests.
- 12 Playwright checks. Includes a mocked speech server, plus an opt-in real Kokoro run (`E2E_KOKORO=1 npm run e2e`) that downloads the model and checks that its audio moves the highlight.

Sample clips were generated and shared: "Heart" reading, "Michael" explaining.

### 4. README: commit `627fb9c`

Added the user-supplied sections:
- "Run it on your own computer": clone, install, dev and production build, local Kokoro, Kokoro-FastAPI and Ollama.
- "Connect Kokoro locally with Hugging Face": in browser, Kokoro-FastAPI, manual model download with `huggingface-cli`, voice table and troubleshooting.

### 5. GitHub question

The user didn't see the update on GitHub. Checked: all commits are on the remote, and the branch is the repository's default. Likely cause is a cached page or looking for a `main` branch that doesn't exist. Offered to create `main` or open a pull request.

### Not yet verified

- Live calls to Claude, OpenAI or Gemini (no API keys in the sandbox).
- WebLLM in-browser models (no WebGPU in headless Chromium).
- The OCR path for scanned PDFs and photos.
- The free dictionary mode (`api.dictionaryapi.dev` is blocked in the sandbox).
- Audible speech from the device voice.
- Kokoro on WebGPU.

### Known limitations and next steps

- In-browser Kokoro speaks English only. Other languages use the device voice; Kokoro-FastAPI supports more.
- On slow CPUs without a GPU, Kokoro pauses between phrases.
- GitHub Pages can't send the speed headers, so prefer Netlify or Vercel for the in-browser voice.
- The highlight timing for neural voices is estimated. Exact timings are possible via Kokoro-FastAPI's captioned speech endpoint.
- The app can't load Kokoro from a local folder yet; the model location would need to be configurable.
- On phones, margin notes appear below the paragraph instead of beside it.
- File parsing runs on the main thread (the PDF and OCR libraries use their own workers).
- No `main` branch and no pull request yet. Waiting for the user's choice.
