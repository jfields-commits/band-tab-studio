import { defineConfig } from 'vitest/config';

// Transcription benchmark runner (not part of `npm test`): npx vitest run --config tests/bench/vitest.config.ts
export default defineConfig({
  test: { include: ['tests/bench/**/*.bench.ts'], environment: 'node', testTimeout: 600000, hookTimeout: 600000 },
});
