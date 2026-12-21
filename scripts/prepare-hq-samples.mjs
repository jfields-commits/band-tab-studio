// Builds the sample sets of "Render HQ audio" from two CC0 Karoryfer libraries:
//   guitar  https://github.com/sfzinstruments/karoryfer.black-and-green-guitars   (CC0, Karoryfer Lecolds 2022)
//   bass    https://github.com/sfzinstruments/karoryfer.black-and-blue-basses     (CC0)
// Output (committed): public/hq/samples/<guitar-dist|guitar-clean|bass>/*.mp3 + manifest.json
//
//   guitar-dist   the "black" guitar (Hofner Club): fuller low end and level in the low register than the Gretsch
//                 (measured: 96% of the energy below 300 Hz on E2 against 80%, +4.5 dB RMS), played through the amp models.
//   guitar-clean  the "green" guitar (Gretsch Anniversary), with its hammer-on samples.
//   bass          "darkblack" bass: regular plucks + staccato + release noise.
//
// Usage (the repos are big: 450 MB / 1 GB, never clone them fully):
//   git clone --depth 1 --filter=blob:none --no-checkout <url> /tmp/bgg      (guitars)
//   git clone --depth 1 --filter=blob:none --no-checkout <url> /tmp/bbb      (basses)
//   node scripts/prepare-hq-samples.mjs --guitars /tmp/bgg --basses /tmp/bbb [--only guitar-dist,bass]
// The script checks out only the files it needs (git checkout HEAD -- <paths>, in batches), then for every file:
//   decode -> 30 Hz high-pass -> mono 48 kHz -> trim the silence before the pick (3 ms kept) -> cap the length per register
//   -> fade the tail -> per-key level match on the mf layer (the p / mf / f ratios stay as recorded)
//   -> MP3 mono 64 kbps (MP3 decodes in every Safari / Chrome / Firefox with decodeAudioData; Opus
//   in WebM/Ogg does not on older iOS).
// Needs: node 20+, git, ffmpeg.
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/hq/samples');
const SR = 48000;
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };
const GUITARS = arg('guitars', '/tmp/bgg');
const BASSES = arg('basses', '/tmp/bbb');
const ONLY = arg('only', '').split(',').filter(Boolean);
/** level of the mf layer (RMS 20-250 ms after the pick, dBFS). Chosen so a loud riff lands on DI_RMS_REF (src/hq/sampler.ts). */
const MF_DB = { 'guitar-dist': Number(arg('dist-db', '-24')), 'guitar-clean': Number(arg('clean-db', '-24')), bass: Number(arg('bass-db', '-23')) };
const KEY_STEP = 3;
const BITRATE = '64k';

/** which files make a set; `dirs` are relative to the repo, `rr` the round robins taken */
const SETS = {
  'guitar-dist': {
    repo: GUITARS, kind: 'guitar', guitar: 'black', sfzDir: 'Programs/modules/maps_black',
    arts: {
      sustain: { sfz: 'ord.sfz', dyns: ['p', 'mf', 'f'], rr: [1, 2] },
      stac: { sfz: 'stac.sfz', rr: [1, 2] },
      release: { sfz: 'rel.sfz', rr: [1, 2] },
    },
    from: 40, to: 85,
    cap: (k) => (k <= 55 ? 4.5 : k <= 67 ? 3.5 : 2.2),
  },
  'guitar-clean': {
    repo: GUITARS, kind: 'guitar', guitar: 'green', sfzDir: 'Programs/modules/maps_green',
    arts: {
      sustain: { sfz: 'ord.sfz', dyns: ['p', 'mf', 'f'], rr: [1, 2] },
      stac: { sfz: 'stac.sfz', rr: [1, 2] },
      release: { sfz: 'rel_tp.sfz', rr: [1, 2] },
      hammer: { sfz: 'hammer.sfz', rr: [1, 2] },
    },
    from: 40, to: 85,
    cap: (k) => (k <= 55 ? 4.5 : k <= 67 ? 3.5 : 2.2),
  },
  bass: {
    repo: BASSES, kind: 'bass', sfzDir: 'Programs/maps',
    arts: {
      sustain: { sfz: ['darkblack_reg_p_map.sfz', 'darkblack_reg_mf_map.sfz', 'darkblack_reg_f_map.sfz'], dyns: ['p', 'mf', 'f'], rr: [1, 2] },
      stac: { sfz: 'darkblack_stac_map.sfz', rr: [1, 2] },
      release: { sfz: 'darkblack_rel_map.sfz', rr: [1] },
    },
    from: 35, to: 74,
    cap: (k) => (k <= 47 ? 6 : k <= 59 ? 4.5 : 3),
  },
};
const ART_CAP = { stac: 1.2, release: 0.5 };
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (m) => NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);

// ---------- helpers ----------
const git = (repo, ...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });

/** sample basename -> pitch_keycenter, from an sfz file */
function parseSfz(text) {
  const out = new Map();
  for (const block of text.split('<region>').slice(1)) {
    const s = /sample=(.+)/.exec(block)?.[1]?.trim();
    const k = /pitch_keycenter=(\d+)/.exec(block)?.[1];
    if (s && k) out.set(s.split(/[\\/]/).pop(), Number(k));
  }
  return out;
}
const sfzText = (repo, rel) => readFileSync(path.join(repo, rel), 'utf8');

/** "twang_e3_mf_rr2.wav" / "darkblack_b1_stac_rr1.wav" -> { dyn, rr } */
function parseName(file) {
  const t = file.replace(/\.wav$/, '').split('_');
  const rr = Number(/^rr(\d+)$/.exec(t[t.length - 1])?.[1]);
  const dyn = t.find((x) => ['p', 'mp', 'mf', 'f', 'ff'].includes(x)) ?? null;
  return { rr, dyn };
}

function decode(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-af', `highpass=f=30,aresample=${SR}`, '-f', 'f32le', '-ac', '1', '-'], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error('ffmpeg decode failed: ' + file + '\n' + r.stderr);
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
function encodeMp3(x, file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', BITRATE, '-ar', String(SR), '-ac', '1', file], { input: Buffer.from(x.buffer, x.byteOffset, x.byteLength), maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error('ffmpeg encode failed: ' + file + '\n' + r.stderr);
}
const rmsOf = (x, a, b) => { let s = 0; const e = Math.min(b, x.length); for (let i = a; i < e; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, e - a)); };

/** how far (cents) the recorded note is from its key, by autocorrelation with parabolic peak (null when unsure) */
function tuneCents(x, key) {
  const f0 = 440 * Math.pow(2, (key - 69) / 12);
  const a = Math.round(0.06 * SR), n = Math.min(Math.round(0.4 * SR), x.length - a - 2 * Math.ceil(SR / f0 / 1.06));
  if (n < SR * 0.1) return null;
  const lagMin = Math.floor(SR / (f0 * 1.06)), lagMax = Math.ceil(SR / (f0 / 1.06));
  const vals = [];
  for (let lag = lagMin; lag <= lagMax; lag++) { let acc = 0, e1 = 0, e2 = 0; for (let i = a; i < a + n; i++) { acc += x[i] * x[i + lag]; e1 += x[i] * x[i]; e2 += x[i + lag] * x[i + lag]; } vals.push(acc / Math.sqrt(e1 * e2 + 1e-20)); }
  let k = 0;
  for (let i = 1; i < vals.length; i++) if (vals[i] > vals[k]) k = i;
  if (vals[k] < 0.5 || k === 0 || k === vals.length - 1) return null;
  const d = 0.5 * (vals[k - 1] - vals[k + 1]) / (vals[k - 1] - 2 * vals[k] + vals[k + 1]);
  const c = 1200 * Math.log2(SR / (lagMin + k + d) / f0);
  return Math.abs(c) < 60 ? c : null;
}

/** cut the silence before the pick (keeps 3 ms), cap the length, fade the tail */
function shape(x, capSec, fadeSec) {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const thr = peak * 0.02;
  let a = 0;
  while (a < x.length && Math.abs(x[a]) < thr) a++;
  a = Math.max(0, a - Math.round(0.003 * SR));
  let y = x.slice(a, a + Math.round(capSec * SR));
  // drop a dead tail (below -66 dB of the peak for the last 100 ms)
  const quiet = peak * 0.0005;
  let end = y.length;
  while (end > SR * 0.2 && Math.abs(y[end - 1]) < quiet) end--;
  y = y.slice(0, end);
  const fade = Math.min(y.length, Math.round(fadeSec * SR));
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * (i / fade));
  return y;
}

// ---------- main ----------
if (spawnSync('ffmpeg', ['-version']).status !== 0) throw new Error('ffmpeg is needed');
const only = (n) => !ONLY.length || ONLY.includes(n);
let grandTotal = 0;

for (const [setName, cfg] of Object.entries(SETS)) {
  if (!only(setName)) continue;
  if (!existsSync(path.join(cfg.repo, '.git'))) throw new Error(`${cfg.repo} is not a git clone (see the usage at the top of this file)`);
  const files = git(cfg.repo, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n').filter(Boolean);
  // the two guitars share file names: only look inside this set's guitar folder
  const mine = files.filter((f) => !cfg.guitar || f.startsWith(`Samples/${cfg.guitar}/`));
  const byBase = new Map(mine.map((f) => [f.split('/').pop(), f]));
  const sfzFor = (rel) => { const p = `${cfg.sfzDir}/${rel}`; if (!existsSync(path.join(cfg.repo, p))) git(cfg.repo, 'checkout', 'HEAD', '--', p); return parseSfz(sfzText(cfg.repo, p)); };

  // 1. which files: every KEY_STEP semitones that every articulation has, the listed dynamics and round robins
  const entries = []; // { art, key, dyn, rr, src }
  const keyMaps = {};
  for (const [art, a] of Object.entries(cfg.arts)) {
    const m = new Map();
    for (const s of [].concat(a.sfz)) for (const [k, v] of sfzFor(s)) m.set(k, v);
    keyMaps[art] = m;
  }
  const keysOf = (art) => new Set(keyMaps[art].values());
  const wantKeys = [];
  for (let k = cfg.from; k <= cfg.to; k += KEY_STEP) if (keysOf('sustain').has(k)) wantKeys.push(k);
  for (const [art, a] of Object.entries(cfg.arts)) {
    for (const [base, key] of keyMaps[art]) {
      if (!wantKeys.includes(key)) continue;
      if (!byBase.has(base)) continue;
      const { rr, dyn } = parseName(base);
      if (!a.rr.includes(rr)) continue;
      if (art === 'sustain' && !a.dyns.includes(dyn)) continue;
      entries.push({ art, key, dyn: art === 'sustain' ? dyn : null, rr, src: byBase.get(base) });
    }
  }
  entries.sort((x, y) => x.art.localeCompare(y.art) || x.key - y.key || String(x.dyn).localeCompare(String(y.dyn)) || x.rr - y.rr);
  console.log(`${setName}: ${entries.length} files, keys ${wantKeys.join(' ')}`);

  // 2. check out only those files
  const missing = entries.filter((e) => !existsSync(path.join(cfg.repo, e.src))).map((e) => e.src);
  for (let i = 0; i < missing.length; i += 40) { git(cfg.repo, 'checkout', 'HEAD', '--', ...missing.slice(i, i + 40)); process.stdout.write('.'); }
  if (missing.length) console.log(` checked out ${missing.length}`);

  // 3. decode + shape
  for (const e of entries) {
    const raw = decode(path.join(cfg.repo, e.src));
    const cap = e.art === 'sustain' || e.art === 'hammer' ? cfg.cap(e.key) : ART_CAP[e.art] ?? cfg.cap(e.key);
    e.pcm = shape(raw, cap, e.art === 'release' ? 0.15 : e.art === 'stac' ? 0.08 : 0.35);
  }

  // measured tuning of every key (mean over its sustain / hammer samples), stored so the engine can correct it
  const tune = new Map();
  for (const k of wantKeys) {
    const c = entries.filter((e) => e.key === k && (e.art === 'sustain' || e.art === 'hammer')).map((e) => tuneCents(e.pcm, k)).filter((v) => v !== null);
    tune.set(k, c.length ? Number((c.reduce((a, v) => a + v, 0) / c.length).toFixed(1)) : 0);
  }

  // 4. level: per key, match the mf layer (RMS 20-250 ms after the pick) to the target, whatever the articulation, within
  //    +-12 dB and without letting any sample of that key clip. The p / mf / f ratios inside a key stay as recorded.
  const target = Math.pow(10, MF_DB[setName] / 20);
  const win = (x) => rmsOf(x, Math.round(0.02 * SR), Math.round(0.25 * SR));
  const keyGain = new Map();
  for (const k of wantKeys) {
    const ref = entries.filter((e) => e.art === 'sustain' && e.key === k && e.dyn === 'mf');
    const r = ref.length ? Math.sqrt(ref.reduce((s, e) => s + win(e.pcm) ** 2, 0) / ref.length) : target;
    const maxPk = entries.filter((e) => e.key === k).reduce((m, e) => Math.max(m, e.pcm.reduce((a, v) => Math.max(a, Math.abs(v)), 0)), 1e-9);
    keyGain.set(k, Math.min(4, Math.max(0.25, target / r), 0.95 / maxPk));
  }
  let peak = 0;
  for (const e of entries) { const g = keyGain.get(e.key); for (let i = 0; i < e.pcm.length; i++) { e.pcm[i] *= g; peak = Math.max(peak, Math.abs(e.pcm[i])); } }

  // 5. write
  const dir = path.join(OUT, setName);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const manifest = {
    set: setName,
    kind: cfg.kind,
    sampleRate: SR,
    keyStep: KEY_STEP,
    mfTargetDb: MF_DB[setName],
    source: setName === 'bass' ? 'Karoryfer Black and Blue Basses (darkblack), CC0' : `Karoryfer Black and Green Guitars (${cfg.guitar}), CC0`,
    samples: [],
  };
  let bytes = 0;
  for (const e of entries) {
    const file = `${e.art}_${noteName(e.key).replace('#', 's')}${e.dyn ? '_' + e.dyn : ''}_rr${e.rr}.mp3`;
    encodeMp3(e.pcm, path.join(dir, file));
    bytes += statSync(path.join(dir, file)).size;
    const pkv = e.pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    manifest.samples.push({
      note: noteName(e.key), keycenter: e.key, tune: tune.get(e.key), articulation: e.art, dynamic: e.dyn, rr: e.rr, file,
      dur: Number((e.pcm.length / SR).toFixed(3)),
      peak: Number(pkv.toFixed(4)),
      rms: Number(win(e.pcm).toFixed(5)),
    });
  }
  const mf = manifest.samples.filter((x) => x.articulation === 'sustain' && x.dynamic === 'mf');
  manifest.mfRms = Number(Math.sqrt(mf.reduce((a, x) => a + x.rms * x.rms, 0) / mf.length).toFixed(5)); // mean level of the mf layer over all keys
  writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest) + '\n');
  bytes += statSync(path.join(dir, 'manifest.json')).size;
  grandTotal += bytes;
  console.log(`  ${setName}: ${(bytes / 1e6).toFixed(2)} MB, ${entries.length} files, peak ${peak.toFixed(3)}`);
}
console.log(`total ${(grandTotal / 1e6).toFixed(2)} MB`);
