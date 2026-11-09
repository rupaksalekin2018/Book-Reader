import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Cross-origin isolation lets the in-browser voice (ONNX Runtime) use several CPU threads.
// "credentialless" keeps cross-origin fonts, models and APIs working.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig({
  // Relative base so the static build works on any host or sub-path (GitHub Pages too).
  base: './',
  plugins: [react(), tailwindcss()],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  optimizeDeps: { exclude: ['@mlc-ai/web-llm', 'kokoro-js'] },
  worker: { format: 'es' },
  server: { headers: isolation },
  preview: { headers: isolation },
});
