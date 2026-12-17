import { defineConfig } from 'vite';
import { alphaTab } from '@coderline/alphatab-vite';

// Each build gets an id. The app checks /version.json now and then and offers a reload when a newer build is live.
const BUILD_ID = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const versionFile = () => ({
  name: 'bts-version',
  generateBundle(this: any) { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) }); },
});

export default defineConfig({
  plugins: [alphaTab(), versionFile()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  optimizeDeps: { exclude: ['@coderline/alphatab'] },
});
