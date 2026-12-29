// Note events for the HQ renderer: what is played, when (in seconds, repeats played out) and how (technique flags).
// Timing comes from the same MIDI alphaTab plays: its tick lookup walks the bars in playback order, and the MIDI tempo
// events give the tempo map, so a render lines up with the live player.
import * as alphaTab from '@coderline/alphatab';
import type { NoteEvent } from './schedule';

export type { NoteEvent } from './schedule';

const DYN_VEL: Record<number, number> = { 0: 0.3, 1: 0.42, 2: 0.55, 3: 0.66, 4: 0.76, 5: 0.86, 6: 0.94, 7: 1 };

/** seconds from a tick, following the MIDI tempo events */
export function tempoMap(mf: alphaTab.midi.MidiFile): (tick: number) => number {
  const div = mf.division || 960;
  const pts: { tick: number; sec: number; usq: number }[] = [{ tick: 0, sec: 0, usq: 500000 }];
  const changes = [...mf.events].filter((e) => e instanceof alphaTab.midi.TempoChangeEvent).sort((a, b) => a.tick - b.tick) as alphaTab.midi.TempoChangeEvent[];
  for (const c of changes) {
    const last = pts[pts.length - 1];
    const sec = last.sec + ((c.tick - last.tick) / div) * (last.usq / 1e6);
    if (c.tick === last.tick) last.usq = c.microSecondsPerQuarterNote;
    else pts.push({ tick: c.tick, sec, usq: c.microSecondsPerQuarterNote });
  }
  return (tick: number) => {
    let k = pts.length - 1;
    while (k > 0 && pts[k].tick > tick) k--;
    return pts[k].sec + ((tick - pts[k].tick) / div) * (pts[k].usq / 1e6);
  };
}

/** The song's MIDI, generated once and shared by everything that reads the notes (each generation walks the whole score) */
export interface SongMidi { mf: alphaTab.midi.MidiFile; gen: alphaTab.midi.MidiFileGenerator }
export function generateMidi(score: alphaTab.model.Score, settings: alphaTab.Settings): SongMidi {
  const mf = new alphaTab.midi.MidiFile();
  const gen = new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(mf));
  gen.generate();
  return { mf, gen };
}

/** Events of one track, in playback order. `seconds` is the time of the last note's end. */
export function trackEvents(score: alphaTab.model.Score, settings: alphaTab.Settings, ti: number, shared?: SongMidi): { events: NoteEvent[]; seconds: number } {
  const track = score.tracks[ti];
  const staff = track.staves[0];
  const nStrings = staff.tuning.length || 6;
  const { mf, gen } = shared ?? generateMidi(score, settings);
  const sec = tempoMap(mf);
  const events: NoteEvent[] = [];
  let chord = 0, end = 0;

  for (const mbl of gen.tickLookup.masterBars) {
    const bar = staff.bars[mbl.masterBar.index];
    if (!bar) continue;
    for (const voice of bar.voices) for (const beat of voice.beats) {
      if (beat.isRest || !beat.notes.length) continue;
      const tick = mbl.start + beat.playbackStart; // playbackStart counts from the start of its bar
      for (const n of beat.notes) {
        if (n.isTieDestination && n.tieOrigin) continue; // sustained by the note it ties to
        // tied notes sound as one long note
        let ticks = beat.playbackDuration;
        for (let d = n; d.isTieOrigin && d.tieDestination; d = d.tieDestination) ticks += d.tieDestination.beat.playbackDuration;
        const t0 = sec(tick), dur = Math.max(0.02, sec(tick + ticks) - t0);
        const harm = n.harmonicType === alphaTab.model.HarmonicType.Natural ? 'natural'
          : n.harmonicType === alphaTab.model.HarmonicType.Artificial ? 'artificial'
          : n.harmonicType === alphaTab.model.HarmonicType.Pinch ? 'pinch'
          : n.harmonicType === alphaTab.model.HarmonicType.Tap ? 'tap' : undefined;
        // a harmonic without a touch point (typed in here): a pinch squeals two octaves up, the others ring an octave up
        const up = harm && harm !== 'natural' ? n.harmonicPitch || (harm === 'pinch' ? 24 : 12) : 0;
        const partial = up ? Math.round(2 ** (up / 12)) : undefined;
        const so = n.slideOutType;
        const S = alphaTab.model.SlideOutType;
        const slideOut = so === S.OutDown || so === S.PickSlideDown ? 'down' : so === S.OutUp || so === S.PickSlideUp ? 'up' : so === S.Shift ? 'shift' : so === S.Legato ? 'legato' : undefined;
        const vib = n.vibrato === alphaTab.model.VibratoType.Wide || beat.vibrato === alphaTab.model.VibratoType.Wide ? 2
          : n.vibrato === alphaTab.model.VibratoType.Slight || beat.vibrato === alphaTab.model.VibratoType.Slight ? 1 : 0;
        const bend = n.bendPoints && n.bendPoints.length > 1
          ? n.bendPoints.map((p) => [p.offset / 60, p.value / 2] as [number, number]) : undefined;
        const ev: NoteEvent = {
          t: t0, dur, pitch: n.realValue - (up ? n.harmonicPitch : 0), string: nStrings - n.string + 1, fret: n.fret,
          vel: DYN_VEL[n.dynamics] ?? 0.8, chord, onBeat: beat.playbackStart % 960 === 0,
          pm: n.isPalmMute || undefined, dead: n.isDead || undefined, ghost: n.isGhost || undefined,
          acc: n.accentuated !== alphaTab.model.AccentuationType.None || undefined,
          letRing: n.isLetRing || undefined, stacc: n.isStaccato || undefined,
          legato: (!!n.hammerPullOrigin && !n.isTieDestination) || (!!n.slideOrigin && n.slideOrigin.slideOutType === S.Legato) || undefined,
          finger: n.hammerPullOrigin && !n.isTieDestination && n.realValue !== n.hammerPullOrigin.realValue
            ? (n.realValue > n.hammerPullOrigin.realValue ? 'hammer-on' : 'pull-off') : undefined,
          slideIn: n.slideInType === alphaTab.model.SlideInType.IntoFromBelow ? 'below' : n.slideInType === alphaTab.model.SlideInType.IntoFromAbove ? 'above' : undefined,
          slideOut, slideTo: n.slideTarget && slideOut && (slideOut === 'shift' || slideOut === 'legato') ? n.slideTarget.realValue - n.realValue : undefined,
          bend, vib: vib || undefined, harm, partial,
          up: beat.pickStroke === alphaTab.model.PickStroke.Up ? true : beat.pickStroke === alphaTab.model.PickStroke.Down ? false : undefined,
        };
        // tremolo picking: the same pitch picked again and again
        const trem = beat.tremoloSpeed;
        if (trem && trem > 0) {
          const step = 960 / trem; // alphaTab counts the speed in picks per quarter note (tp 16 -> 4)
          const stepSec = Math.max(0.02, sec(tick + step) - t0);
          const count = Math.max(1, Math.floor(dur / stepSec));
          for (let k = 0; k < count; k++) events.push({ ...ev, t: t0 + k * stepSec, dur: stepSec, vel: ev.vel * (k ? 0.88 : 1), chord: chord + k * 100000, onBeat: (beat.playbackStart + k * step) % 960 === 0, legato: k ? undefined : ev.legato, slideIn: k ? undefined : ev.slideIn });
        } else events.push(ev);
        end = Math.max(end, t0 + dur);
      }
      chord++;
    }
  }
  events.sort((a, b) => a.t - b.t);
  return { events, seconds: end };
}
