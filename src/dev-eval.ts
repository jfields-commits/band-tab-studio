// Dev-only page (http://localhost:5173/dev-eval.html under `npm run dev`): run Guitab and/or Legacy on an audio file and
// score the notes against a corrected Guitar Pro tab of the same recording. Not linked from the app, not in the build.

import { importFile } from './importers';
import type { SongSnap } from './store';
import { GUITAB_MODELS } from './guitab/models';
import { TUNING_CHOICES, choiceFor, formatCustom, parseCustom } from './guitab/tuning';
import { bestOffset, evaluate, fingerEstimates, refNotes, type EvalNote, type Kind, type PRF } from './guitab/eval';

// ?bench: the headless transcription benchmark (scripts/bench/run.mts) drives this page instead of the manual UI
if (new URLSearchParams(location.search).has('bench')) void import('../scripts/bench/page');

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const app = $('app');
app.innerHTML = `
<div class="row">
  <div><label>Audio file</label><input id="audio" type="file" accept="audio/*"></div>
  <div><label>Corrected tab (Guitar Pro / MusicXML)</label><input id="gp" type="file" accept=".gp,.gpx,.gp5,.gp4,.gp3,.musicxml,.xml,.mxl"></div>
</div>
<div class="row">
  <div><label>Track</label><select id="track"></select></div>
  <div><label>Tuning</label><select id="tuning"></select> <input id="custom" placeholder="D2 A2 D3 G3 B3 E4" style="display:none"></div>
  <div><label>Guitab model</label><select id="model"></select></div>
</div>
<div class="row">
  <label><input id="eG" type="checkbox" checked> Guitab</label>
  <label><input id="eL" type="checkbox"> Legacy (Basic Pitch)</label>
  <label><input id="off" type="checkbox" checked> search global offset ±3 s</label>
  <button id="go" class="primary">Run</button>
</div>
<div id="msg" class="warn"></div><div id="out"></div>`;

let song: SongSnap | null = null;
const trackSel = $<HTMLSelectElement>('track'), tuningSel = $<HTMLSelectElement>('tuning'), custom = $<HTMLInputElement>('custom'), modelSel = $<HTMLSelectElement>('model');
tuningSel.innerHTML = TUNING_CHOICES.map((c) => `<option value="${c.id}">${c.label}</option>`).join('') + '<option value="custom">Custom…</option>';
modelSel.innerHTML = GUITAB_MODELS.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');
let tuning = TUNING_CHOICES[1].strings;
const showTuning = () => { const id = choiceFor(tuning); tuningSel.value = id; custom.style.display = id === 'custom' ? '' : 'none'; if (id === 'custom') custom.value = formatCustom(tuning); };
tuningSel.onchange = () => { if (tuningSel.value === 'custom') { custom.style.display = ''; custom.value = formatCustom(tuning); } else { tuning = TUNING_CHOICES.find((c) => c.id === tuningSel.value)!.strings; showTuning(); } };
custom.onchange = () => { const t = parseCustom(custom.value); if (t) { tuning = t; showTuning(); } else $('msg').textContent = 'Custom tuning: low to high, like D2 A2 D3 G3 B3 E4'; };
showTuning();
$<HTMLInputElement>('gp').onchange = async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  try {
    song = (await importFile(f)).song;
    trackSel.innerHTML = song.tracks.map((t, i) => `<option value="${i}">${t.name} (${t.kind})</option>`).join('');
    const first = song.tracks.findIndex((t) => t.kind !== 'drums');
    trackSel.value = String(Math.max(0, first));
    tuning = song.tracks[Math.max(0, first)].tuning;
    showTuning();
  } catch (err) { $('msg').textContent = String(err); }
};
trackSel.onchange = () => { if (song) { tuning = song.tracks[+trackSel.value].tuning; showTuning(); } };

interface Row { engine: string; est: EvalNote[]; seconds: number; offset: number; res: Record<Kind, PRF>; extra: string }
const pct = (x: number) => (x * 100).toFixed(1);
const cell = (r: PRF) => `${pct(r.f1)} <small>(P ${pct(r.p)} / R ${pct(r.r)})</small>`;

$('go').onclick = async () => {
  const audio = $<HTMLInputElement>('audio').files?.[0];
  if (!audio || !song) { $('msg').textContent = 'Choose an audio file and a corrected tab first.'; return; }
  $('msg').textContent = ''; $('out').innerHTML = 'Running…';
  try {
    const { notes: ref, warnings } = refNotes(song, +trackSel.value);
    const capo = song.tracks[+trackSel.value].capo;
    const rows: Row[] = [];
    const score = (engine: string, est: EvalNote[], seconds: number, extra = '') => {
      const offset = $<HTMLInputElement>('off').checked ? bestOffset(ref, est).offset : 0;
      rows.push({ engine, est, seconds, offset, res: evaluate(ref, est, offset), extra });
    };
    if ($<HTMLInputElement>('eG').checked) {
      const { transcribeGuitab } = await import('./guitab/client');
      const m = GUITAB_MODELS.find((x) => x.id === modelSel.value)!;
      const t0 = performance.now();
      const { result } = await transcribeGuitab(audio, { tuning, capo, model: m, tempo: 'auto', chords: false }, (p) => { $('out').textContent = p.text; });
      const std = tuning.join() === TUNING_CHOICES[0].strings.join();
      const fe = fingerEstimates(result.notes, tuning, capo, std);
      score(`Guitab ${m.id}`, fe.notes, (performance.now() - t0) / 1000, `${fe.dropped} unplayable`);
    }
    if ($<HTMLInputElement>('eL').checked) {
      const { legacyTranscribe } = await import('./audio2tab');
      const t0 = performance.now();
      const r = await legacyTranscribe(audio, tuning, capo);
      const est: EvalNote[] = r.events.flatMap((e) => e.notes.map((n) => ({ t: e.start, pitch: tuning[n.s - 1] + capo + n.f, s: n.s, f: n.f })));
      score('Legacy', est, (performance.now() - t0) / 1000, `${r.bpm} BPM`);
    }
    const html = `<table><tr><th>Engine</th><th>Onset F1</th><th>Pitch F1</th><th>String+fret F1</th><th>Notes (ref / est)</th><th>Offset s</th><th>Time s</th><th></th></tr>` +
      rows.map((r) => `<tr><td>${r.engine}</td><td>${cell(r.res.onset)}</td><td>${cell(r.res.pitch)}</td><td>${cell(r.res.stringFret)}</td><td>${ref.length} / ${r.est.length}</td><td>${r.offset}</td><td>${r.seconds.toFixed(1)}</td><td>${r.extra}</td></tr>`).join('') + '</table>' +
      warnings.map((w) => `<p class="warn">${w}</p>`).join('') + '<button id="copy">Copy JSON</button>';
    $('out').innerHTML = html;
    $('copy').onclick = () => void navigator.clipboard.writeText(JSON.stringify(rows.map((r) => ({ engine: r.engine, offset: r.offset, seconds: r.seconds, tuning, ...r.res })), null, 1));
  } catch (err) {
    console.error(err);
    $('out').innerHTML = '';
    $('msg').textContent = String(err instanceof Error ? err.message : err);
  }
};
