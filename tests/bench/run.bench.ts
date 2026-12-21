// Scores the Audio -> tab pipelines on the cached benchmark audio (build it first: npx tsx scripts/bench/run.mts).
//   npx vitest run --config tests/bench/vitest.config.ts            all pipelines, all variants
//   BENCH_PIPE=legacyRiff BENCH_VARIANTS=dist,real BENCH_JSON=out.json  ... to narrow down or save
import { it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RIFFS } from '../../scripts/bench/riffs';
import { PIPELINES, type BpOut } from '../../scripts/bench/pipelines';
import { score, type Metrics } from '../../scripts/bench/score';

const CACHE = path.resolve(__dirname, '../../scripts/bench/.bench-cache');
const f32 = (b: Buffer) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const unb64 = (s: string) => f32(Buffer.from(s, 'base64'));
const rows = (f: Float32Array, w: number) => { const out: number[][] = []; for (let i = 0; i + w <= f.length; i += w) out.push(Array.from(f.subarray(i, i + w))); return out; };
const loadBp = (id: string, v: string): BpOut => {
  const j = JSON.parse(readFileSync(path.join(CACHE, `${id}.${v}.bp.json`), 'utf8'));
  return { frames: rows(unb64(j.frames), 88), onsets: rows(unb64(j.onsets), 88), contours: rows(unb64(j.contours), 264) };
};

const pipes = (process.env.BENCH_PIPE ?? Object.keys(PIPELINES).join(',')).split(',');
const variants = (process.env.BENCH_VARIANTS ?? 'dist,clean,drift,real').split(',');
const KEYS: (keyof Metrics)[] = ['onset', 'pitch', 'stringFret', 'rhythm', 'value', 'pm'];
const pct = (x: number) => (x * 100).toFixed(0).padStart(3);
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

it('benchmark', async () => {
  const results: Record<string, Record<string, Metrics>> = {};
  for (const pipe of pipes) {
    results[pipe] = {};
    for (const def of RIFFS) for (const v of variants) {
      if (!existsSync(path.join(CACHE, `${def.id}.${v}.bp.json`))) continue;
      const mono = f32(readFileSync(path.join(CACHE, `${def.id}.${v}.pcm22`)));
      const out = await PIPELINES[pipe]({ mono, bp: loadBp(def.id, v), tuning: def.tuning, capo: 0 });
      results[pipe][`${def.id}.${v}`] = score(def, v, out);
    }
  }
  const lines: string[] = [];
  for (const pipe of pipes) {
    lines.push(`\n=== ${pipe} ===`);
    lines.push('riff        split | ' + variants.map((v) => v.padEnd(30)).join('| '));
    for (const def of RIFFS) {
      const cells = variants.map((v) => { const m = results[pipe][`${def.id}.${v}`]; return m ? `${pct(m.onset)} ${pct(m.pitch)} ${pct(m.stringFret)} r${pct(m.rhythm)} t${(m.tempoErr * 100).toFixed(0).padStart(2)}${m.tempoOctave ? '*' : ' '} p${pct(m.pm)}`.padEnd(30) : ''.padEnd(30); });
      lines.push(`${def.id.padEnd(11)} ${def.split.padEnd(5)} | ${cells.join('| ')}`);
    }
    lines.push('  (onset pitch string+fret F1 %, r = rhythm F1 %, t = tempo error %, * = octave tempo error)');
    for (const split of ['train', 'test', 'holdout'] as const) {
      const ms = RIFFS.filter((d) => d.split === split).flatMap((d) => variants.map((v) => results[pipe][`${d.id}.${v}`]).filter(Boolean));
      lines.push(`${split.padEnd(5)} mean: ` + KEYS.map((k) => `${k} ${pct(mean(ms.map((m) => m[k] as number)))}`).join('  ') + `  tempoErr ${(mean(ms.map((m) => m.tempoErr)) * 100).toFixed(1)}%  octaveTempo ${ms.filter((m) => m.tempoOctave).length}/${ms.length}`);
    }
  }
  console.log(lines.join('\n'));
  if (process.env.BENCH_JSON) writeFileSync(process.env.BENCH_JSON, JSON.stringify(results, null, 1));
});
