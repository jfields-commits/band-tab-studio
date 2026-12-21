// Parameter sweep of Legacy Riff on the TRAIN riffs only:
//   BENCH_SWEEP='[{"peaky":1.7},{"peaky":2.2}]' npx vitest run --config tests/bench/vitest.config.ts tests/bench/sweep.bench.ts --reporter=verbose
import { it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { RIFFS } from '../../scripts/bench/riffs';
import { legacyRiffWith, type BpOut } from '../../scripts/bench/pipelines';
import { score } from '../../scripts/bench/score';

const CACHE = path.resolve(__dirname, '../../scripts/bench/.bench-cache');
const f32 = (b: Buffer) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const rows = (f: Float32Array, w: number) => { const out: number[][] = []; for (let i = 0; i + w <= f.length; i += w) out.push(Array.from(f.subarray(i, i + w))); return out; };
const sets = (process.env.BENCH_SWEEP ? JSON.parse(process.env.BENCH_SWEEP) : [{}]) as Record<string, unknown>[];
const variants = (process.env.BENCH_VARIANTS ?? 'dist,clean,drift,real').split(',');
const split = process.env.BENCH_SPLIT ?? 'train';

it('sweep', () => {
  const data = RIFFS.filter((d) => d.split === split).flatMap((def) => variants.filter((v) => existsSync(path.join(CACHE, `${def.id}.${v}.bp.json`))).map((v) => {
    const j = JSON.parse(readFileSync(path.join(CACHE, `${def.id}.${v}.bp.json`), 'utf8'));
    const bp: BpOut = { frames: rows(f32(Buffer.from(j.frames, 'base64')), 88), onsets: rows(f32(Buffer.from(j.onsets, 'base64')), 88), contours: [] };
    return { def, v, bp, mono: f32(readFileSync(path.join(CACHE, `${def.id}.${v}.pcm22`))) };
  }));
  const lines: string[] = [];
  for (const o of sets) {
    const ms = data.map((d) => score(d.def, d.v, legacyRiffWith({ mono: d.mono, bp: d.bp, tuning: d.def.tuning, capo: 0 }, false, o)));
    const m = (k: 'onset' | 'pitch' | 'stringFret' | 'rhythm' | 'value' | 'pm' | 'tempoErr') => (ms.reduce((a, x) => a + x[k], 0) / ms.length * 100).toFixed(1);
    lines.push(`${JSON.stringify(o).padEnd(40)} onset ${m('onset')} pitch ${m('pitch')} s+f ${m('stringFret')} rhythm ${m('rhythm')} value ${m('value')} pm ${m('pm')} tempoErr ${m('tempoErr')}`);
  }
  console.log(lines.join('\n'));
});
