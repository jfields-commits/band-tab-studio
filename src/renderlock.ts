import type * as alphaTab from '@coderline/alphatab';

// Serialize access to alphaTab's offline synth.
let tail: Promise<unknown> = Promise.resolve();
export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => undefined);
  return run;
}

/** Render another score with the current player's settings and workers. The editor
 * keeps the complete song even when a short intro or drum kit takes seconds to render. */
export function exportScore(api: alphaTab.AlphaTabApi, score: alphaTab.model.Score, options: alphaTab.synth.AudioExportOptions) {
  const view: alphaTab.AlphaTabApi = Object.create(api, { score: { value: score } });
  return view.exportAudio(options);
}
