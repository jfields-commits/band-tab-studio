// Re-fretting for any tuning: notes that start together are placed on strings and frets by a Viterbi pass (cost =
// where the hand sits + stretch + movement between chords), with drop-tuning habits (open low strings, one-finger power
// chords, chugs on the lowest string). Pure: no DOM, no model. Our string numbering: 1 = highest, tuning is high -> low.

export interface PitchedNote {
  onset: number;
  offset: number;
  pitch: number;
  score?: number;
  /** the Guitab model's own choice (standard tuning only): string 6 = low E, absolute fret */
  stdString?: number;
  stdFret?: number;
}
/** s = string (1 = highest), f = fret relative to the capo: pitch = tuning[s-1] + capo + f */
export interface Fingered extends PitchedNote { s: number; f: number }

export interface FingerWeights {
  pos: number; span: number; high: number; move: number; jump: number; open: number;
  power: number; lowString: number; model: number; maxFret: number; maxSpan: number;
}

export const DEFAULT_WEIGHTS: FingerWeights = {
  pos: 0.25, span: 0.6, high: 1, move: 0.35, jump: 0.8, open: 0.4, power: 3, lowString: 0.6, model: 0, maxFret: 24, maxSpan: 4,
};
/** Standard tuning with the model's string choice: the model wins unless the DP is clearly better (Guitab "auto") */
export const MODEL_WEIGHTS: Partial<FingerWeights> = { model: 2, power: 1 };

export type Cand = [number, number][]; // per note of the group: [string, fret]

/** Drop tuning: the two lowest strings are a fifth apart (D A, C G, B F#…) */
export function isDropTuning(tuning: number[]): boolean {
  const n = tuning.length;
  return n >= 2 && tuning[n - 2] - tuning[n - 1] === 7;
}

function options(pitch: number, tuning: number[], capo: number, maxFret: number): [number, number][] {
  const out: [number, number][] = [];
  tuning.forEach((open, i) => {
    const f = pitch - open - capo;
    if (f >= 0 && f <= maxFret) out.push([i + 1, f]);
  });
  return out;
}

function isPowerShape(pitches: number[], lowestOpen: number): boolean {
  const ps = [...new Set(pitches)].sort((a, b) => a - b);
  if (ps.length < 2 || ps.length > 3) return false;
  const r = ps[0];
  if (r > lowestOpen + 12) return false;
  if (ps[1] !== r + 7) return false;
  return ps.length === 2 || ps[2] === r + 12;
}

function posOf(c: Cand): number | null {
  let m = Infinity;
  for (const [, f] of c) if (f > 0 && f < m) m = f;
  return m === Infinity ? null : m;
}

function staticCost(group: PitchedNote[], c: Cand, tuning: number[], capo: number, w: FingerWeights, drop: boolean, power: boolean): number {
  const n = tuning.length;
  const fretted = c.map(([, f]) => f).filter((f) => f > 0);
  const lo = fretted.length ? Math.min(...fretted) : 0;
  const span = fretted.length ? Math.max(...fretted) - lo : 0;
  let cost = w.pos * lo + w.span * span;
  for (const f of fretted) {
    if (f > 12) cost += w.high + 0.15 * (f - 12);
  }
  if (drop) {
    for (const [s, f] of c) if (f === 0 && s >= n - 1) cost -= w.open;
    if (power) {
      const k = c.length;
      const lowest = c.every(([s]) => s > n - k);
      const oneFret = c.every(([, f]) => f === c[0][1]);
      if (lowest && oneFret) cost -= w.power;
    }
  }
  if (c.length === 1 && c[0][0] === n && c[0][1] <= 7) cost -= w.lowString;
  if (w.model) {
    group.forEach((g, i) => {
      if (g.stdString !== undefined && g.stdFret !== undefined && c[i][0] === g.stdString && c[i][1] === g.stdFret - capo) cost -= w.model;
    });
  }
  return cost;
}

/** Legal string/fret choices for one group, cheapest first (at most `limit`). Empty when none is legal. */
export function candidates(group: PitchedNote[], tuning: number[], capo: number, w: FingerWeights, limit = 40): Cand[] {
  const per = group.map((g) => options(g.pitch, tuning, capo, w.maxFret));
  if (per.some((o) => !o.length)) return [];
  const drop = isDropTuning(tuning);
  const power = drop && isPowerShape(group.map((g) => g.pitch), tuning[tuning.length - 1] + capo);
  const out: { c: Cand; cost: number }[] = [];
  const cur: Cand = [];
  const used = new Set<number>();
  const rec = (i: number, lo: number, hi: number) => {
    if (i === group.length) {
      const c = cur.slice();
      out.push({ c, cost: staticCost(group, c, tuning, capo, w, drop, power) });
      return;
    }
    for (const [s, f] of per[i]) {
      if (used.has(s)) continue;
      let nlo = lo, nhi = hi;
      if (f > 0) { nlo = Math.min(lo, f); nhi = Math.max(hi, f); if (nhi - nlo > w.maxSpan) continue; }
      used.add(s); cur.push([s, f]);
      rec(i + 1, nlo, nhi);
      used.delete(s); cur.pop();
    }
  };
  rec(0, Infinity, -Infinity);
  out.sort((a, b) => a.cost - b.cost);
  return out.slice(0, limit).map((x) => x.c);
}

export interface FingerOptions { tuning: number[]; capo: number; useModel: boolean; weights?: Partial<FingerWeights> }
export interface FingerResult { groups: Fingered[][]; dropped: PitchedNote[] }

export function resolveWeights(o: FingerOptions): FingerWeights {
  const std = o.useModel && !isDropTuning(o.tuning);
  return { ...DEFAULT_WEIGHTS, ...(std ? MODEL_WEIGHTS : {}), ...(o.weights ?? {}) };
}

export function fingerNotes(groupsIn: PitchedNote[][], o: FingerOptions): FingerResult {
  const w = resolveWeights(o);
  const dropped: PitchedNote[] = [];
  // make every group playable: drop notes below the lowest string, then the weakest note until some choice is legal
  const steps: { gi: number; notes: PitchedNote[]; cands: Cand[] }[] = [];
  groupsIn.forEach((g, gi) => {
    let notes = g.filter((n) => {
      const ok = options(n.pitch, o.tuning, o.capo, w.maxFret).length > 0;
      if (!ok) dropped.push(n);
      return ok;
    });
    if (notes.length > o.tuning.length) {
      notes = notes.slice().sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      dropped.push(...notes.slice(o.tuning.length));
      notes = notes.slice(0, o.tuning.length);
    }
    let cands = notes.length ? candidates(notes, o.tuning, o.capo, w) : [];
    while (!cands.length && notes.length > 1) {
      let weakest = 0;
      notes.forEach((n, i) => { if ((n.score ?? 0) < (notes[weakest].score ?? 0)) weakest = i; });
      dropped.push(notes[weakest]);
      notes = notes.filter((_, i) => i !== weakest);
      cands = candidates(notes, o.tuning, o.capo, w);
    }
    if (cands.length) steps.push({ gi, notes, cands });
    else dropped.push(...notes);
  });

  const result: Fingered[][] = groupsIn.map(() => []);
  if (!steps.length) return { groups: result, dropped };

  const stat = steps.map((s) => s.cands.map((c) => staticCost(s.notes, c, o.tuning, o.capo, w, isDropTuning(o.tuning),
    isDropTuning(o.tuning) && isPowerShape(s.notes.map((n) => n.pitch), o.tuning[o.tuning.length - 1] + o.capo))));
  let prevCost = stat[0].slice();
  let prevPos: (number | null)[] = steps[0].cands.map(posOf);
  const back: number[][] = [];
  for (let g = 1; g < steps.length; g++) {
    const costs: number[] = [], ptrs: number[] = [], poss: (number | null)[] = [];
    steps[g].cands.forEach((c, k) => {
      const pos = posOf(c);
      let best = Infinity, arg = 0;
      for (let j = 0; j < prevCost.length; j++) {
        let move = 0;
        const pp = prevPos[j];
        if (pos !== null && pp !== null) {
          const d = Math.abs(pos - pp);
          move = w.move * d + w.jump * Math.max(0, d - 4);
        }
        const t = prevCost[j] + move;
        if (t < best) { best = t; arg = j; }
      }
      costs.push(best + stat[g][k]);
      ptrs.push(arg);
      poss.push(pos !== null ? pos : prevPos[arg]);
    });
    back.push(ptrs);
    prevCost = costs;
    prevPos = poss;
  }
  let k = 0;
  prevCost.forEach((c, i) => { if (c < prevCost[k]) k = i; });
  const choice = [k];
  for (let g = back.length - 1; g >= 0; g--) { k = back[g][k]; choice.push(k); }
  choice.reverse();
  steps.forEach((s, i) => {
    const c = s.cands[choice[i]];
    result[s.gi] = s.notes.map((n, j) => ({ ...n, s: c[j][0], f: c[j][1] }));
  });
  return { groups: result, dropped };
}

export function fingerGroups(groups: PitchedNote[][], o: FingerOptions): Fingered[][] {
  return fingerNotes(groups, o).groups;
}
