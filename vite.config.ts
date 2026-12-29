import { defineConfig, type Plugin } from 'vite';
import { alphaTab } from '@coderline/alphatab-vite';
import { readFileSync, rmSync } from 'node:fs';

// Each build gets an id. The app checks /version.json now and then and offers a reload when a newer build is live.
const BUILD_ID = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
// The version people see (sign-in screen, main menu). Set it in package.json.
const VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;
const versionFile = () => ({
  name: 'bts-version',
  generateBundle(this: any) { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) }); },
});

// ONNX Runtime Web's wasm (Guitab) is served from our own build under /ort/, never from a CDN.
const ORT_FILES = ['ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.mjs'];
const ortDist = (f: string) => new URL(`./node_modules/onnxruntime-web/dist/${f}`, import.meta.url);
const ortWasm = (): Plugin => ({
  name: 'bts-ort-wasm',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const name = (req.url ?? '').split('?')[0].replace(/^\/ort\//, '');
      if (!req.url?.startsWith('/ort/') || !ORT_FILES.includes(name)) return next();
      res.setHeader('content-type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
      res.end(readFileSync(ortDist(name)));
    });
  },
  generateBundle() {
    for (const f of ORT_FILES) this.emitFile({ type: 'asset', fileName: `ort/${f}`, source: readFileSync(ortDist(f)) });
  },
});

// The friends-and-family demo (npm run build:demo -> dist-demo/): a separate copy for GitHub Pages with no server behind it.
const demoPage = (): Plugin => ({
  name: 'bts-demo-page',
  transformIndexHtml: (html) => html
    .replace(/\s*<!-- lets Netlify Forms[\s\S]*?<\/form>/, '')
    .replace('<title>Tabulous</title>', '<title>Tabulous (demo)</title>')
    .replace('content="Tabulous"', 'content="Tabulous demo"'),
  generateBundle() { this.emitFile({ type: 'asset', fileName: '.nojekyll', source: '' }); },
  // files only the left-out parts use
  closeBundle() { for (const d of ['basic-pitch', 'guitab', 'tone-check']) rmSync(`dist-demo/${d}`, { recursive: true, force: true }); },
});

export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? '/band-tab-studio/' : '/',
  plugins: [alphaTab(), versionFile(), mode === 'demo' ? demoPage() : ortWasm()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID), 'import.meta.env.VITE_VERSION': JSON.stringify(VERSION), 'import.meta.env.VITE_DEMO': JSON.stringify(mode === 'demo' ? '1' : '') },
  build: { target: 'es2022', outDir: mode === 'demo' ? 'dist-demo' : 'dist', chunkSizeWarningLimit: 4000 },
  // 'onnxruntime-web-use-extern-wasm': ORT's JS without its wasm inlined or emitted again; the wasm + glue come from /ort/
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm'] },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@coderline/alphatab'] },
}));
