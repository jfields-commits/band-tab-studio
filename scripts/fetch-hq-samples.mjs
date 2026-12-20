// Downloads the multisamples used by "Render HQ audio" for clean guitar and bass.
// Source: https://github.com/nbrosowsky/tonejs-instruments (code MIT, samples CC BY 3.0, recorded by Karoryfer).
// Run once: node scripts/fetch-hq-samples.mjs   (files are committed, the app never fetches from GitHub)
import { mkdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples';
const SETS = {
  guitar: { dir: 'guitar-electric', files: ['C#2', 'E2', 'F#2', 'A2', 'C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5', 'F#5', 'A5', 'C6'] },
  bass: { dir: 'bass-electric', files: ['E1', 'G1', 'A#1', 'C#2', 'E2', 'G2', 'A#2', 'C#3', 'E3', 'G3', 'A#3', 'C#4', 'E4', 'G4', 'A#4'] },
};
const fname = (n) => n.replace('#', 's') + '.mp3';

for (const [set, { dir, files }] of Object.entries(SETS)) {
  const out = path.join(ROOT, 'public/hq/samples', set);
  await mkdir(out, { recursive: true });
  for (const n of files) {
    const dest = path.join(out, fname(n));
    if (await stat(dest).then((s) => s.size > 0).catch(() => false)) continue;
    const res = await fetch(`${BASE}/${dir}/${fname(n)}`);
    if (!res.ok) throw new Error(`${dir}/${fname(n)}: HTTP ${res.status}`);
    await writeFile(dest, Buffer.from(await res.arrayBuffer()));
    console.log('saved', set, fname(n));
  }
}
