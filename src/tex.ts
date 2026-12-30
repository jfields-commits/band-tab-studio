import { BeatData, DRUM_PIECES, NoteData, AMP_PRESETS, midiToName } from './model';
import type { SongSnap, TrackSnap } from './store';

const q = (s: string) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

function exactBend(points: NonNullable<NoteData['bendPoints']>): string {
  // alphaTab can simplify a 3- or 4-point bend and discard its timing. Repeating an
  // interior point keeps the curve custom without changing its pitch or timing.
  const kept = [...points];
  if (kept.length === 3 || kept.length === 4) {
    while (kept.length < 5) kept.splice(1, 0, kept[1]);
  }
  return `be (${kept.flat().join(' ')})`;
}

function noteProps(n: NoteData): string[] {
  const p: string[] = [];
  if (n.tie) p.push('t');
  if (n.h) p.push('h');
  switch (n.sl) {
    case 'legato': p.push('sl'); break;
    case 'shift': p.push('ss'); break;
    case 'inBelow': p.push('sib'); break;
    case 'inAbove': p.push('sia'); break;
    case 'outDown': p.push('sod'); break;
    case 'outUp': p.push('sou'); break;
  }
  if (n.bendPoints?.length) p.push(exactBend(n.bendPoints));
  else if (n.harm === 'pinch' && (n.bend === 'half' || n.bend === 'full')) {
    p.push(exactBend([[0, 0], [45, 0], [60, n.bend === 'half' ? 2 : 4]]));
  } else switch (n.bend) {
    case 'half': p.push('b (0 2)'); break;
    case 'full': p.push('b (0 4)'); break;
    case 'fullRelease': p.push('b (0 4 0)'); break;
    case 'prebend': p.push('b (4 4 0)'); break;
  }
  if (n.vib) p.push('v');
  if (n.wvib) p.push('vw');
  if (n.pm) p.push('pm');
  if (n.lr) p.push('lr');
  if (n.dead) p.push('x');
  if (n.ghost) p.push('g');
  const touch = n.hv ? ` ${n.hv}` : '';
  switch (n.harm) {
    case 'natural': p.push('nh'); break;
    case 'artificial': p.push('ah' + touch); break;
    case 'pinch': p.push('ph' + touch); break;
    case 'tap': p.push('th' + touch); break;
  }
  if (n.acc) p.push('ac');
  if (n.hacc) p.push('hac');
  if (n.stacc) p.push('st');
  if (n.lht) p.push('lht');
  return p;
}

function beatProps(b: BeatData): string[] {
  const p: string[] = [];
  if (b.dots === 1) p.push('d');
  if (b.dots === 2) p.push('dd');
  if (b.tup) p.push(`tu ${b.tup}`);
  if (b.tap) p.push('tt');
  if (b.dyn) p.push(`dy ${b.dyn}`);
  if (b.txt) p.push(`txt ${q(b.txt)}`);
  if (b.trem) p.push(`tp ${b.trem}`);
  if (b.slap) p.push('s');
  if (b.pop) p.push('p');
  if (b.up) p.push('su');
  if (b.down) p.push('sd');
  if (b.cres) p.push('cre');
  if (b.dec) p.push('dec');
  if (b.fadeIn) p.push('f');
  return p;
}

function beatTex(tr: TrackSnap, b: BeatData): string {
  const props = beatProps(b);
  const bp = props.length ? ` { ${props.join(' ')} }` : '';
  if (b.rest || b.notes.length === 0) return `r.${b.d}${bp}`;
  const notes = [...b.notes].sort((a, c) => a.s - c.s).map((n) => {
    let v: string;
    if (tr.kind === 'drums') v = q(DRUM_PIECES[n.s]?.art ?? 'Snare (hit)');
    else v = `${n.dead && n.f < 0 ? 0 : n.f}.${n.s}`;
    const np = noteProps(n);
    return np.length ? `${v} { ${np.join(' ')} }` : v;
  });
  const body = notes.length === 1 ? notes[0] : `(${notes.join(' ')})`;
  return `${body}.${b.d}${bp}`;
}

export function songToTex(song: SongSnap): string {
  const out: string[] = [];
  out.push(`\\title ${q(song.title || 'Untitled')}`);
  out.push(`\\tempo ${song.tempo || 120}`);
  out.push('\\defaultBarNumberDisplay allBars'); // a number on every bar, for talking through parts with the band
  song.tracks.forEach((tr) => {
    out.push(`\\track ${q(tr.name || 'Track')}`);
    if (tr.kind === 'drums') {
      out.push('\\instrument percussion');
      out.push('\\staff { score }');
      out.push('\\clef neutral');
      out.push('\\articulation defaults');
    } else {
      out.push('\\staff { tabs }');
      out.push(`\\tuning (${tr.tuning.map(midiToName).join(' ')})`);
      out.push(`\\instrument ${AMP_PRESETS[tr.tone?.amp ?? 'clean']?.program ?? 27}`);
      if (tr.capo) out.push(`\\capo ${tr.capo}`);
    }
    const bars: string[] = [];
    let prevNum = -1, prevDen = -1;
    song.master.forEach((mb, bi) => {
      const meta: string[] = [];
      if (mb.num !== prevNum || mb.den !== prevDen) meta.push(`\\ts (${mb.num} ${mb.den})`);
      prevNum = mb.num; prevDen = mb.den;
      // Arguments go in parentheses: without them alphaTab takes a drum hit right after the tag
      // ("Kick (hit)") as the optional second argument, and the whole song fails to draw.
      if (mb.tempo && bi > 0) meta.push(`\\tempo (${mb.tempo})`);
      if (mb.section) meta.push(`\\section (${q(mb.section)})`);
      if (mb.ro) meta.push('\\ro');
      if (mb.rc) meta.push(`\\rc (${mb.rc})`);
      if (mb.alt) meta.push(`\\ae (${mb.alt})`);
      if (mb.dbl) meta.push('\\db');
      const beats = (tr.bars[bi] ?? []).map((b) => beatTex(tr, b));
      if (!beats.length) beats.push(`r.1`);
      bars.push((meta.length ? meta.join(' ') + ' ' : '') + beats.join(' '));
    });
    out.push(bars.join(' |\n'));
  });
  return out.join('\n');
}
