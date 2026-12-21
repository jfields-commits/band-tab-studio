// Which files get a wrong tempo, for a Legacy Riff option set: BENCH_OPTS='{"fitPow":0.5}' npx vitest run --config tests/bench/vitest.config.ts tests/bench/tempo.bench.ts --reporter=verbose
import { it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { RIFFS } from '../../scripts/bench/riffs';
import { legacyRiffWith, type BpOut } from '../../scripts/bench/pipelines';
import { score } from '../../scripts/bench/score';

const CACHE = path.resolve(__dirname, '../../scripts/bench/.bench-cache');
const f32 = (b: Buffer) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const rows = (f: Float32Array, w: number) => { const out: number[][] = []; for (let i = 0; i + w <= f.length; i += w) out.push(Array.from(f.subarray(i, i + w))); return out; };
it('tempo', () => {
  const o = process.env.BENCH_OPTS ? JSON.parse(process.env.BENCH_OPTS) : {};
  const bad: string[] = [];
  for (const def of RIFFS) for (const v of ['dist', 'clean', 'drift', 'real']) {
    if (!existsSync(path.join(CACHE, `${def.id}.${v}.bp.json`))) continue;
    const j = JSON.parse(readFileSync(path.join(CACHE, `${def.id}.${v}.bp.json`), 'utf8'));
    const bp: BpOut = { frames: rows(f32(Buffer.from(j.frames, 'base64')), 88), onsets: rows(f32(Buffer.from(j.onsets, 'base64')), 88), contours: [] };
    const out = legacyRiffWith({ mono: f32(readFileSync(path.join(CACHE, `${def.id}.${v}.pcm22`))), bp, tuning: def.tuning, capo: 0 }, false, o);
    const m = score(def, v, out);
    if (m.tempoErr > 0.03) bad.push(`${def.id}.${v} (${def.split}) true ${(def.bpm * (v === 'drift' ? 1.01 : 1)).toFixed(0)} got ${out.bpm.toFixed(1)}`);
  }
  console.log('WRONG TEMPO:\n' + bad.join('\n'));
});
