// The audio position drives the line, bar, highlighted notes and scrolling together.
// A short transform animation keeps moving while the main thread is busy drawing a score.
import * as alphaTab from '@coderline/alphatab';

export const lineX = (x0: number, x1: number, start: number, length: number, tick: number) =>
  x0 + (x1 - x0) * (length > 0 ? Math.min(1, Math.max(0, (tick - start) / length)) : 0);

/** Interpolate a stepped audio clock. A seek or loop explicitly resets the estimate. */
export class SmoothClock {
  private pos = 0;
  private last = -1;
  reset() { this.last = -1; }
  at(audio: number, frameMs: number, rate = 1): number {
    const dt = (frameMs - this.last) / 1000;
    const guess = this.pos + dt * rate;
    const off = audio - guess;
    if (this.last < 0 || dt < 0 || audio < this.pos - 0.5) this.pos = audio;
    else {
      // Don't run through silence when the device holds the same audio timestamp.
      const corrected = off > 0.25 ? audio : guess + off * (Math.abs(off) > 0.04 ? 0.3 : 0.08);
      this.pos = Math.max(this.pos, Math.min(audio + 0.04 * rate, corrected));
    }
    this.last = frameMs;
    return this.pos;
  }
}

type Beat = alphaTab.midi.MidiTickLookupFindBeatResult;
type Bounds = alphaTab.rendering.BeatBounds;
type Container = alphaTab.platform.IContainer;
type Step = { at: Beat; x: number; endX: number; ms: number };

// The glyph for a whole-bar rest sits in the middle. Its *time* starts at the left barline.
function anchor(b: Bounds) {
  return b.beat.isFullBarRest ? b.barBounds.masterBarBounds.visualBounds.x : b.onNotesX;
}

export class PlayLine implements alphaTab.ICursorHandler {
  private line: Container | null = null;
  private bar: Container | null = null;
  private element: HTMLElement | null = null;
  private animation: Animation | null = null;
  private cache: unknown;
  private bounds: unknown;
  private tracks: unknown;
  private visible = new Set<number>();
  private steps: Step[] = [];
  private index = 0;
  private rate = 1;
  private row = -1;
  private lit: Element[] = [];
  private active: Beat | null = null;
  private lastX = 0;
  private lastY = 0;
  private height = 1;

  constructor(private api: alphaTab.AlphaTabApi, private host: HTMLElement, private area: HTMLElement) {
    api.customCursorHandler = this;
  }
  onAttach(c: { beatCursor: Container; barCursor: Container }) {
    this.line = c.beatCursor;
    this.bar = c.barCursor;
    this.element = this.host.querySelector('.at-cursor-beat');
    this.line.stopAnimation();
  }
  onDetach() {
    this.hold();
    this.line = this.bar = this.element = null;
  }
  // alphaTab queues its own cursor callbacks on later frames. They only own the stopped cursor.
  placeBarCursor(bar: Container, b: Bounds) {
    if (this.playing()) return;
    const r = b.barBounds.masterBarBounds.visualBounds;
    bar.setBounds(r.x, r.y, r.w, r.h);
  }
  placeBeatCursor(line: Container, b: Bounds, x: number) {
    if (this.playing()) return;
    const r = b.barBounds.masterBarBounds.visualBounds;
    line.setBounds(x, r.y, 1, r.h);
  }
  transitionBeatCursor() { /* follow owns the animation */ }

  private playing() { return this.api.playerState === alphaTab.synth.PlayerState.Playing; }
  private clearNotes() {
    for (const el of this.lit) el.classList.remove('at-highlight');
    this.lit = [];
    this.active = null;
  }
  hold() {
    if (this.steps.length) this.line?.setBounds(this.lastX, this.lastY, 1, this.height);
    this.animation?.cancel();
    this.animation = null;
    this.steps = [];
    this.row = -1;
    this.clearNotes();
  }
  private highlight(at: Beat) {
    if (this.active === at && this.lit[0]?.isConnected) return;
    this.clearNotes();
    this.active = at;
    // The SVG for a newly scrolled row can arrive a frame later.
    for (const { beat } of at.beatLookup.highlightedBeats) {
      if (!this.visible.has(beat.voice.bar.staff.track.index)) continue;
      for (const el of this.host.getElementsByClassName('b' + beat.id)) {
        el.classList.add('at-highlight');
        this.lit.push(el);
      }
    }
  }
  private showRow(y: number, h: number) {
    if (y === this.row) return;
    this.row = y;
    const top = y + this.host.offsetTop;
    const start = this.area.scrollTop, end = start + this.area.clientHeight;
    if (top >= start + 10 && top + h <= end - 24) return;
    const jump = top + h < start || top > end || matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.area.scrollTo({ top: Math.max(0, top - 60), behavior: jump ? 'instant' : 'smooth' });
  }

  /** Build keyframes only for this pass through this bar. A repeated bar can have a different start tick. */
  private prepare(first: Beat, tick: number, rate: number) {
    const lookup = this.api.boundsLookup!, cache = this.api.tickCache!;
    const b = lookup.findBeat(first.beat);
    if (!b) return false;
    const master = b.barBounds.masterBarBounds, r = master.visualBounds;
    this.animation?.cancel();
    this.animation = null;
    this.rate = rate;
    this.index = 0;
    this.steps = [];
    this.lastY = r.y;
    this.height = r.h;
    this.showRow(r.y, r.h);
    this.bar!.setBounds(r.x, r.y, r.w, r.h);
    let at = first, x = anchor(b), ms = 0;
    while (true) {
      const next = at.nextBeat && at.nextBeat.start > at.start && at.nextBeat.masterBar === first.masterBar &&
        at.cursorMode === alphaTab.midi.MidiTickLookupFindBeatResultCursorMode.ToNextBext
        ? cache.findBeat(this.visible, at.nextBeat.start, at) : null;
      const nb = next && next.start > at.start ? lookup.findBeat(next.beat) : null;
      const sameBar = nb && nb.barBounds.masterBarBounds === master;
      const endX = sameBar ? Math.max(x, anchor(nb)) : r.x + r.w;
      this.steps.push({ at, x, endX, ms });
      ms += at.duration / rate;
      if (!next || !sameBar) break;
      x = endX;
      at = next;
    }
    const el = this.element;
    if (el?.animate && 'translate' in el.style && ms > 0 && Number.isFinite(ms)) {
      // alphaTab sizes and centers a scaled cursor with transform. Keep that intact
      // and animate only the separate horizontal translation from the row origin.
      this.line!.setBounds(0, r.y, 1, r.h);
      const frames = this.steps.map(s => ({ translate: `${s.x}px`, offset: s.ms / ms }));
      frames.push({ translate: `${r.x + r.w}px`, offset: 1 });
      this.animation = el.animate(frames, { duration: ms, easing: 'linear', fill: 'both' });
      this.animation.currentTime = lineX(0, first.duration / rate, first.start, first.tickDuration, tick);
    }
    return true;
  }

  follow(tick: number, rate: number, seek: boolean) {
    const cache = this.api.tickCache, bounds = this.api.boundsLookup;
    if (!this.line || !this.bar || !cache || !bounds || !this.playing()) return;
    if (this.cache !== cache || this.bounds !== bounds || this.tracks !== this.api.tracks) {
      this.hold();
      this.cache = cache;
      this.bounds = bounds;
      this.tracks = this.api.tracks;
      this.visible = new Set(this.api.tracks.map(t => t.index));
    }
    if (!(rate > 0)) rate = 1;
    while (this.index + 1 < this.steps.length && tick >= this.steps[this.index + 1].at.start) this.index++;
    const current = this.steps[this.index]?.at;
    if (seek || rate !== this.rate || !current || tick < current.start || tick >= current.end) {
      const first = cache.findBeat(this.visible, tick, seek ? null : current);
      if (!first || !this.prepare(first, tick, rate)) { this.hold(); return; }
    }
    const { at, x, endX, ms } = this.steps[this.index];
    this.highlight(at);
    this.lastX = lineX(x, endX, at.start, at.tickDuration, tick);
    if (!this.animation) {
      this.line.setBounds(this.lastX, this.lastY, 1, this.height);
      return;
    }
    const target = ms + lineX(0, at.duration / rate, at.start, at.tickDuration, tick);
    const drift = target - Number(this.animation.currentTime);
    // Ignore frame-sized differences. Ease out ordinary drift without moving backwards.
    if (drift > 150) this.animation.currentTime = target;
    const speed = Math.abs(drift) < 24 || drift > 150 ? 1
      : Math.max(0, Math.min(1.35, 1 + Math.round(drift / 10) / 10));
    if (this.animation.playbackRate !== speed) this.animation.playbackRate = speed;
  }
}
