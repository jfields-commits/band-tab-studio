// The play line. alphaTab moves it with a CSS animation that is restarted on every beat from wherever it had got to: it falls
// behind the sound, catches up on the next beat, and looks like it stutters. Here it is placed on every frame, straight from the
// position in the song, so it can't drift or be left behind.
import * as alphaTab from '@coderline/alphatab';

/** Where the line is between two notes */
export const lineX = (x0: number, x1: number, start: number, length: number, tick: number) =>
  x0 + (x1 - x0) * (length > 0 ? Math.min(1, Math.max(0, (tick - start) / length)) : 0);

/**
 * The audio clock moves in small, uneven steps on some devices. This runs on the frame clock and leans gently towards the audio clock,
 * so the line glides. A real jump (seek, loop, a stall) is followed at once.
 */
export class SmoothClock {
  private pos = 0;
  private last = -1;
  reset() { this.last = -1; }
  /** @param audio seconds in the song by the audio clock  @param frameMs time of this frame  @param rate playback speed */
  at(audio: number, frameMs: number, rate = 1): number {
    const dt = (frameMs - this.last) / 1000;
    const guess = this.pos + dt * rate;
    const off = audio - guess;
    // a busy device can hold the audio clock back for a moment: wait for it there, never step backwards
    if (this.last < 0 || dt < 0 || off > 0.08 || off < -0.3) this.pos = audio;
    else this.pos = Math.max(this.pos, guess + off * (off < -0.04 ? 0.3 : 0.08));
    this.last = frameMs;
    return this.pos;
  }
}

export class PlayLine implements alphaTab.ICursorHandler {
  private line: alphaTab.platform.IContainer | null = null;
  private hint: alphaTab.midi.MidiTickLookupFindBeatResult | null = null;
  private cache: unknown = null;
  constructor(private api: alphaTab.AlphaTabApi) { api.customCursorHandler = this; }

  onAttach(c: { beatCursor: alphaTab.platform.IContainer }) { this.line = c.beatCursor; }
  onDetach() { this.line = null; }
  placeBarCursor(bar: alphaTab.platform.IContainer, b: alphaTab.rendering.BeatBounds) {
    const r = b.barBounds.masterBarBounds.visualBounds;
    bar.setBounds(r.x, r.y, r.w, r.h);
  }
  placeBeatCursor(line: alphaTab.platform.IContainer, b: alphaTab.rendering.BeatBounds, x: number) {
    this.line = line;
    if (this.playing()) return; // follow() has it
    this.put(b, x);
  }
  transitionBeatCursor() { /* follow() moves the line */ }

  private playing() { return this.api.playerState === alphaTab.synth.PlayerState.Playing; }
  private put(b: alphaTab.rendering.BeatBounds, x: number) {
    const r = b.barBounds.masterBarBounds.visualBounds;
    this.line?.transitionToX(0, x);
    this.line?.setBounds(x, r.y, 1, r.h);
  }

  /** Put the line at a tick; called on every frame while playing */
  follow(tick: number) {
    const cache = this.api.tickCache, bounds = this.api.boundsLookup;
    if (!this.line || !cache || !bounds || !this.playing()) return;
    if (cache !== this.cache) { this.cache = cache; this.hint = null; }
    const at = cache.findBeat(new Set(this.api.tracks.map((t) => t.index)), tick, this.hint);
    this.hint = at;
    const b = at && bounds.findBeat(at.beat);
    if (!at || !b) return;
    // glide to the next note on the same line of the tab, otherwise to the end of this one
    const next = at.nextBeat && at.cursorMode === alphaTab.midi.MidiTickLookupFindBeatResultCursorMode.ToNextBext ? bounds.findBeat(at.nextBeat.beat) : null;
    const same = next && next.barBounds.masterBarBounds.staffSystemBounds === b.barBounds.masterBarBounds.staffSystemBounds && next.onNotesX > b.onNotesX;
    this.put(b, lineX(b.onNotesX, same ? next.onNotesX : b.realBounds.x + b.realBounds.w, at.start, at.tickDuration, tick));
  }
}
