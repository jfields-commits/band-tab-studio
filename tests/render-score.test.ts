import { expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { exportScore } from '../src/renderlock';

it('keeps the full score visible throughout an asynchronous intro export', async () => {
  const full = new alphaTab.model.Score(), intro = new alphaTab.model.Score();
  let seen: alphaTab.model.Score | null = null;
  const api = { score: full, async exportAudio() { await Promise.resolve(); seen = this.score; } };
  const job = exportScore(api as unknown as alphaTab.AlphaTabApi, intro, new alphaTab.synth.AudioExportOptions());
  expect(api.score).toBe(full);
  await job;
  expect(seen).toBe(intro);
  expect(api.score).toBe(full);
});
