// Import tabs from other software: Guitar Pro (.gp, .gpx, .gp5, .gp4, .gp3) and MusicXML,
// e.g. the Guitar Pro files Songsterr exports. alphaTab reads the file; this turns its score into our song format.
import * as alphaTab from '@coderline/alphatab';
import type { SongSnap, TrackSnap } from './store';
import type { BeatData, MasterBarData, NoteData, ToneData, TrackKind } from './model';
import { DRUM_PIECES } from './model';

/** GM percussion key -> row in DRUM_PIECES */
function drumRow(key: number): number {
  const by = (name: string) => DRUM_PIECES.findIndex((p) => p.name === name);
  if (key === 35 || key === 36) return by('Kick');
  if ([37, 38, 39, 40].includes(key)) return by('Snare');
  if (key === 42) return by('Hi-hat closed');
  if (key === 44) return by('Pedal hi-hat');
  if (key === 46) return by('Hi-hat open');
  if ([49, 52, 55, 57].includes(key)) return by('Crash');
  if ([51, 53, 59].includes(key)) return by('Ride');
  if (key === 48 || key === 50) return by('High tom');
  if (key === 45 || key === 47) return by('Mid tom');
  if (key === 41 || key === 43) return by('Floor tom');
  return by('Snare');
}

function toneFor(kind: TrackKind, program: number): ToneData {
  if (kind === 'drums') return { amp: 'clean', kit: 'punchy' };
  if (kind === 'bass') return { amp: program === 34 || program === 35 ? 'bassdrive' : 'bassclean' };
  if (program === 30 || program === 31) return { amp: 'highgain', double: true };
  if (program === 29) return { amp: 'crunch' };
  if (program === 24 || program === 25) return { amp: 'acoustic' };
  return { amp: 'clean' };
}

const DUR_OK = [1, 2, 4, 8, 16, 32, 64];

export function scoreToSnap(score: alphaTab.model.Score, fallbackTitle: string): { song: SongSnap; skipped: string[] } {
  const M = alphaTab.model;
  const skipped: string[] = [];
  const master: MasterBarData[] = score.masterBars.map((mb, i) => {
    const m: MasterBarData = { num: mb.timeSignatureNumerator, den: mb.timeSignatureDenominator };
    const tempoAuto = (mb as any).tempoAutomations?.[0] ?? (mb as any).tempoAutomation;
    if (tempoAuto && i > 0) m.tempo = Math.round(tempoAuto.value);
    if (mb.section?.text) m.section = mb.section.text;
    else if (mb.section?.marker) m.section = mb.section.marker;
    if (mb.isRepeatStart) m.ro = true;
    if (mb.repeatCount > 0) m.rc = mb.repeatCount;
    if (mb.alternateEndings) { for (let b = 0; b < 8; b++) if (mb.alternateEndings & (1 << b)) { m.alt = b + 1; break; } }
    if ((mb as any).isDoubleBar) m.dbl = true;
    return m;
  });
  const firstTempo = (score.masterBars[0] as any)?.tempoAutomations?.[0]?.value ?? score.tempo ?? 120;

  const tracks: TrackSnap[] = [];
  score.tracks.forEach((t, ti) => {
    const st = t.staves[0];
    if (!st) return;
    const program = t.playbackInfo.program;
    const perc = st.isPercussion;
    const tuning = st.tuning?.length ? [...st.tuning] : perc ? [] : [64, 59, 55, 50, 45, 40];
    if (!perc && !st.tuning?.length) { skipped.push(`${t.name || 'Track ' + (ti + 1)} (no tab, standard notation only — added in E standard)`); }
    const kind: TrackKind = perc ? 'drums' : (program >= 32 && program <= 39) || (tuning.length <= 5 && tuning[tuning.length - 1] < 40) ? 'bass' : 'guitar';
    const nStr = tuning.length;
    const bars: BeatData[][] = st.bars.map((bar) => {
      const voice = bar.voices[0];
      const beats: BeatData[] = [];
      let lastDyn: number | null = null;
      for (const b of voice?.beats ?? []) {
        if (b.isEmpty && !b.notes.length) continue;
        const dRaw = b.duration as number;
        const d = DUR_OK.includes(dRaw) ? dRaw : dRaw < 1 ? 1 : 64;
        const beat: BeatData = { d, notes: [] };
        if (b.dots) beat.dots = Math.min(2, b.dots);
        if (b.tupletNumerator && b.tupletNumerator !== 1 && [3, 5, 6, 7].includes(b.tupletNumerator)) beat.tup = b.tupletNumerator;
        if (b.isRest || !b.notes.length) beat.rest = true;
        if (b.text) beat.txt = b.text;
        if (b.tap) beat.tap = true;
        if (b.slap) beat.slap = true;
        if (b.pop) beat.pop = true;
        if (b.pickStroke === M.PickStroke.Up) beat.up = true;
        if (b.pickStroke === M.PickStroke.Down) beat.down = true;
        if (b.crescendo === M.CrescendoType.Crescendo) beat.cres = true;
        if (b.crescendo === M.CrescendoType.Decrescendo) beat.dec = true;
        if (b.fadeIn) beat.fadeIn = true;
        if (b.isTremolo && b.tremoloSpeed) beat.trem = b.tremoloSpeed as number;
        if (b.dynamics !== lastDyn && lastDyn !== null) beat.dyn = M.DynamicValue[b.dynamics]?.toLowerCase();
        lastDyn = b.dynamics;
        for (const n of b.notes) {
          if (perc) {
            let key = 38;
            try {
              const art = (alphaTab as any).rendering?.utils?.PercussionMapper?.getArticulation?.(n) ?? t.percussionArticulations?.[n.percussionArticulation];
              key = art?.outputMidiNumber ?? n.percussionArticulation ?? 38;
            } catch { /* keep snare */ }
            beat.notes.push({ s: drumRow(key), f: 0 });
            continue;
          }
          const s = nStr - n.string + 1; // alphaTab: 1 = lowest string; ours: 1 = highest
          if (s < 1 || s > nStr) continue;
          const nd: NoteData = { s, f: Math.max(0, n.fret) };
          if (n.isTieDestination) nd.tie = true;
          if (n.isHammerPullOrigin) nd.h = true;
          switch (n.slideOutType) {
            case M.SlideOutType.Shift: nd.sl = 'shift'; break;
            case M.SlideOutType.Legato: nd.sl = 'legato'; break;
            case M.SlideOutType.OutDown: nd.sl = 'outDown'; break;
            case M.SlideOutType.OutUp: nd.sl = 'outUp'; break;
          }
          if (!nd.sl && n.slideInType === M.SlideInType.IntoFromBelow) nd.sl = 'inBelow';
          if (!nd.sl && n.slideInType === M.SlideInType.IntoFromAbove) nd.sl = 'inAbove';
          if (n.bendType !== M.BendType.None) {
            const amt = n.maxBendPoint?.value ?? 4;
            nd.bend = n.bendType === M.BendType.Prebend || n.bendType === M.BendType.PrebendRelease ? 'prebend'
              : n.bendType === M.BendType.BendRelease ? 'fullRelease' : amt <= 2 ? 'half' : 'full';
          }
          if (n.vibrato === M.VibratoType.Slight) nd.vib = true;
          if (n.vibrato === M.VibratoType.Wide) nd.wvib = true;
          if (n.isPalmMute) nd.pm = true;
          if (n.isLetRing) nd.lr = true;
          if (n.isDead) nd.dead = true;
          if (n.isGhost) nd.ghost = true;
          switch (n.harmonicType) {
            case M.HarmonicType.Natural: nd.harm = 'natural'; break;
            case M.HarmonicType.Artificial: nd.harm = 'artificial'; break;
            case M.HarmonicType.Pinch: nd.harm = 'pinch'; break;
            case M.HarmonicType.Tap: nd.harm = 'tap'; break;
          }
          if (nd.harm && nd.harm !== 'natural' && n.harmonicValue > 0) nd.hv = n.harmonicValue;
          if (n.accentuated === M.AccentuationType.Normal) nd.acc = true;
          if (n.accentuated === M.AccentuationType.Heavy) nd.hacc = true;
          if (n.isStaccato) nd.stacc = true;
          if (n.isLeftHandTapped) nd.lht = true;
          beat.notes.push(nd);
        }
        if (!beat.notes.length) beat.rest = true;
        beats.push(beat);
      }
      if (!beats.length) beats.push({ d: 1, rest: true, notes: [] });
      return beats;
    });
    if ((t.staves.length > 1)) skipped.push(`${t.name}: only its first staff was imported`);
    tracks.push({
      id: Math.random().toString(36).slice(2, 10),
      name: t.name || (perc ? 'Drums' : kind === 'bass' ? 'Bass' : 'Guitar ' + (tracks.length + 1)),
      kind,
      tuning: perc ? [] : tuning,
      capo: perc ? 0 : st.capo || 0,
      tone: toneFor(kind, program),
      bars,
    });
  });
  // every track needs a bar for every master bar
  for (const tr of tracks) while (tr.bars.length < master.length) tr.bars.push([{ d: 1, rest: true, notes: [] }]);
  const title = (score.title || '').trim() || fallbackTitle;
  return { song: { title, tempo: Math.round(firstTempo), notes: score.artist ? `Imported from ${score.artist}` : '', master, tracks }, skipped };
}

export async function importFile(file: File): Promise<{ song: SongSnap; skipped: string[] }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const settings = new alphaTab.Settings();
  let score: alphaTab.model.Score;
  try {
    score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  } catch (e) {
    throw new Error(`Couldn't read "${file.name}". It needs to be a Guitar Pro (.gp, .gpx, .gp5, .gp4, .gp3) or MusicXML file.`);
  }
  if (!score.tracks.length) throw new Error(`"${file.name}" has no tracks in it.`);
  return scoreToSnap(score, file.name.replace(/\.[^.]+$/, ''));
}
