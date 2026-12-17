// alphaTab's exporter reads the song and its own player state while it sets up, so only one
// offline render may run at a time, and any temporary changes must last until setup finishes.
let tail: Promise<unknown> = Promise.resolve();
export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => undefined);
  return run;
}
