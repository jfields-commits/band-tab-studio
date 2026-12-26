// Practice helpers without any UI: song sections, loop passes for the speed trainer, and keeping the screen on.

export interface Section { name: string; from: number; to: number }
/** The song's named sections, each running up to the bar before the next one */
export function sectionList(master: readonly { section?: string }[]): Section[] {
  const out: Section[] = [];
  master.forEach((m, i) => {
    if (!m.section) return;
    if (out.length) out[out.length - 1].to = i - 1;
    out.push({ name: m.section, from: i, to: master.length - 1 });
  });
  return out;
}

const QUARTER = 960;
/** Notices when playback reaches the end of the loop and starts over (and ignores jumps made by hand) */
export class LoopPasses {
  private last = -1;
  reset() { this.last = -1; }
  /** Feed every playback position; true when a pass just finished */
  tick(tick: number, start: number, end: number): boolean {
    const near = Math.min(QUARTER, (end - start) / 3);
    const wrapped = this.last >= end - near && tick <= start + near && tick < this.last;
    this.last = tick;
    return wrapped;
  }
}

export const nextSpeed = (now: number, step: number, target = 100) => (now >= target ? now : Math.min(target, now + step));

/** Keeps a phone's screen on while a song plays. Browsers drop the lock when the page is hidden, so it is asked for again. */
export class ScreenAwake {
  private on = false;
  private lock: WakeLockSentinel | null = null;
  private asking = false;
  constructor() { document.addEventListener('visibilitychange', this.visible); }
  private visible = () => { void this.sync(); };
  set(on: boolean) { if (on !== this.on) { this.on = on; void this.sync(); } }
  private async sync() {
    if (!this.on) { const l = this.lock; this.lock = null; await l?.release().catch(() => {}); return; }
    if (this.asking || document.hidden || (this.lock && !this.lock.released) || !('wakeLock' in navigator)) return;
    this.asking = true;
    try { this.lock = await navigator.wakeLock.request('screen'); } catch { /* low battery or not allowed: play on */ }
    this.asking = false;
    if (!this.on) void this.sync(); // stopped while asking
  }
  destroy() { document.removeEventListener('visibilitychange', this.visible); this.set(false); }
}
