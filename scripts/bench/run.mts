// Builds the benchmark audio + Basic Pitch outputs into scripts/bench/.bench-cache (incremental; --force to redo).
//   npx tsx scripts/bench/run.mts [--force] [--only id,id]
// Then score with:  npx vitest run --config tests/bench/vitest.config.ts
// Needs: ffmpeg, Chrome (CHROME=/usr/bin/google-chrome), Playwright (PLAYWRIGHT=/opt/npm-tools/node_modules/playwright), vite (started here).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RIFFS, riffEvents } from './riffs';
import { driftInv } from './drift';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const CACHE = path.join(here, '.bench-cache');
mkdirSync(CACHE, { recursive: true });
const force = process.argv.includes('--force');
const only = (process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean);
const PORT = Number(process.env.BENCH_PORT || 5231);

export const VARIANTS = ['dist', 'clean', 'drift', 'real'] as const;


/* ---- small DSP helpers ---- */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

/** a small room (Schroeder reverb, ~0.35 s) at about -15 dB, plus hiss and mains hum about 38 dB under the playing */
function room(x: Float32Array, sr: number, seed: number): Float32Array {
  const r = rng(seed);
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => ({ buf: new Float32Array(Math.round(d * sr)), i: 0, g: 0.78 }));
  const aps = [0.005, 0.0017].map((d) => ({ buf: new Float32Array(Math.round(d * sr)), i: 0 }));
  const wet = new Float32Array(x.length);
  for (let n = 0; n < x.length; n++) {
    let y = 0;
    for (const c of combs) { const o = c.buf[c.i]; c.buf[c.i] = x[n] + o * c.g; c.i = (c.i + 1) % c.buf.length; y += o; }
    y *= 0.25;
    for (const a of aps) { const o = a.buf[a.i]; const v = y + o * 0.5; a.buf[a.i] = v; a.i = (a.i + 1) % a.buf.length; y = o - v * 0.5; }
    wet[n] = y;
  }
  let e = 0; for (const v of x) e += v * v; const rms = Math.sqrt(e / x.length) + 1e-9;
  const noiseRms = rms * Math.pow(10, -38 / 20);
  const out = new Float32Array(x.length);
  let lp = 0;
  for (let n = 0; n < x.length; n++) {
    lp += 0.25 * (gauss(r) - lp); // soft hiss
    const hum = Math.sin((2 * Math.PI * 60 * n) / sr) * 0.5 + Math.sin((2 * Math.PI * 180 * n) / sr) * 0.2;
    out[n] = x[n] * 0.9 + wet[n] * 0.35 + noiseRms * (lp * 1.6 + hum);
  }
  return out;
}

const ff = (args: string[], input?: Buffer) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + r.stderr?.toString());
  return r.stdout;
};
const f32 = (b: Buffer) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const toBuf = (x: Float32Array) => Buffer.from(x.buffer, x.byteOffset, x.byteLength);
const to22k = (x: Float32Array, sr: number) => f32(ff(['-f', 'f32le', '-ar', String(sr), '-ac', '1', '-i', '-', '-ar', '22050', '-ac', '1', '-f', 'f32le', '-'], toBuf(x)));
function viaMp3(x: Float32Array, sr: number): Float32Array {
  const mp3 = ff(['-f', 'f32le', '-ar', String(sr), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3', '-'], toBuf(x));
  return f32(ff(['-i', 'pipe:0', '-ar', '22050', '-ac', '1', '-f', 'f32le', '-'], mp3));
}

/* ---- main ---- */
async function main() {
  const todo = RIFFS.filter((r) => !only.length || only.includes(r.id));
  const need = todo.flatMap((r) => VARIANTS.map((v) => ({ r, v }))).filter(({ r, v }) => force || !existsSync(path.join(CACHE, `${r.id}.${v}.bp.json`)));
  if (!need.length) { console.log('bench cache is complete'); return; }

  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore', detached: true });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/dev-eval.html`)).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 500)); }
    const req = createRequire(import.meta.url);
    const { chromium } = req(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
    const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
    const page = await browser.newPage();
    page.on('pageerror', (e: Error) => console.error('page error', e.message));
    await page.goto(`http://localhost:${PORT}/dev-eval.html?bench`);
    await page.waitForFunction(() => document.title === 'bench ready', null, { timeout: 120000 });

    const rendered = new Map<string, Float32Array>(); // 48 kHz mono, per riff + amp
    const render = async (id: string, amp: 'highgain' | 'clean', drifted = false) => {
      const key = `${id}.${amp}${drifted ? '.drift' : ''}`;
      if (rendered.has(key)) return rendered.get(key)!;
      const file = path.join(CACHE, `${key}.f32`);
      if (!force && existsSync(file)) { const x = f32(readFileSync(file)); rendered.set(key, x); return x; }
      const def = RIFFS.find((q) => q.id === id)!;
      let { events, seconds } = riffEvents(def);
      if (drifted) { // the player speeds up and slows down: warp the note times (pitch stays)
        events = events.map((e) => ({ ...e, t: driftInv(e.t), dur: Math.max(0.03, driftInv(e.t + e.dur) - driftInv(e.t)) }));
        seconds = driftInv(seconds);
      }
      const t0 = Date.now();
      const b64: string = await page.evaluate(([e, s, t, a, seed]: any) => (window as any).__bench.render(e, s, t, a, seed), [events, seconds, def.tuning, amp, 1000 + RIFFS.indexOf(def)]);
      const x = f32(Buffer.from(b64, 'base64'));
      writeFileSync(file, toBuf(x));
      console.log(`rendered ${key} (${(seconds).toFixed(1)} s) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      rendered.set(key, x);
      return x;
    };
    for (const { r, v } of need) {
      const SR = 48000;
      let pcm: Float32Array;
      if (v === 'dist') pcm = to22k(await render(r.id, 'highgain'), SR);
      else if (v === 'clean') pcm = to22k(await render(r.id, 'clean'), SR);
      else if (v === 'drift') pcm = to22k(await render(r.id, 'highgain', true), SR);
      else pcm = viaMp3(room(await render(r.id, 'highgain'), SR, 7 + RIFFS.indexOf(r)), SR);
      writeFileSync(path.join(CACHE, `${r.id}.${v}.pcm22`), toBuf(pcm));
      const t0 = Date.now();
      const bp = await page.evaluate((p: string) => (window as any).__bench.basicPitch(p), toBuf(pcm).toString('base64'));
      writeFileSync(path.join(CACHE, `${r.id}.${v}.bp.json`), JSON.stringify(bp));
      console.log(`basic pitch ${r.id}.${v}: ${bp.n} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    await browser.close();
  } finally { try { process.kill(-vite.pid!); } catch { vite.kill(); } }
}
main().catch((e) => { console.error(e); process.exit(1); });
