// Guitab section of the Audio → tab drawer, and the tuning picker both engines share.
// Guitab code: MIT, Daniele Morotti. Guitab model weights: CC BY-NC-SA 4.0. Beat This!: MIT (see LICENSE-guitab.txt).

import './guitab.css';
import { h, toast } from '../ui';
import type { BeatData } from '../model';
import type { TrackSnap } from '../store';
import { GUITAB_MODELS } from './models';
import { guitabSupport, planShift } from './shift';
import { TUNING_CHOICES, choiceFor, defaultTuning, formatCustom, hasNotes, parseCustom } from './tuning';
import { guitabToBars } from './tobars';
import { makeGrid } from './grid';
import type { GuitabResult } from './pipeline';

export interface GuitabHost {
  tempo: () => number;
  track: () => TrackSnap;
  meter?: () => { num: number; den: number };
  setTempo?: (bpm: number) => void;
  setTuning?: (strings: number[]) => void;
  insert: (bars: BeatData[][], asNew: boolean) => void;
}

export const CREDIT_TEXT = 'Guitab by Daniele Morotti (MIT). Guitab model weights: CC BY-NC-SA 4.0, non-commercial. Beat tracking: Beat This! (MIT).';
export function creditLine(): HTMLElement {
  return h('p', { class: 'gt-credit' }, CREDIT_TEXT + ' ',
    h('a', { href: 'https://github.com/DanieleMorotti/guitab', target: '_blank', rel: 'noopener' }, 'github.com/DanieleMorotti/guitab'));
}

/* ---------------- tuning picker (shared by Guitab and Legacy) ---------------- */

export interface TuningPicker {
  el: HTMLElement;
  /** the tuning picked (high -> low) */
  get(): number[];
  /** true once the user picked something themselves */
  explicit(): boolean;
  /** set the track's tuning when asked to (call before inserting) */
  applyToTrack(): void;
  onChange(fn: () => void): void;
}

export function buildTuningPicker(host: Pick<GuitabHost, 'track' | 'setTuning'>): TuningPicker {
  let tuning = defaultTuning(host.track());
  let userPicked = false;
  const listeners: (() => void)[] = [];
  const sel = h('select', null,
    ...TUNING_CHOICES.map((c) => h('option', { value: c.id }, c.label)),
    h('option', { value: 'custom' }, 'Custom…'));
  const custom = h('input', { type: 'text', placeholder: 'D2 A2 D3 G3 B3 E4', class: 'hidden' });
  const setTrack = h('input', { type: 'checkbox', checked: !hasNotes(host.track().bars) });
  const setLabel = h('label', { class: 'check hidden' }, setTrack, ' ');
  const note = h('p', { class: 'tp-note' });

  const refreshNote = () => {
    const tr = host.track();
    const differs = tr.tuning.join() !== tuning.join();
    el.classList.toggle('hidden', tr.kind !== 'guitar');
    setLabel.classList.toggle('hidden', !(differs && host.setTuning && tr.kind === 'guitar'));
    setLabel.lastChild!.textContent = ` Also set "${tr.name}" to this tuning`;
    note.textContent = tr.kind === 'guitar' ? `Target track: ${tr.name} (${tr.tuning.length} strings).` : `Target track: ${tr.name}.`;
  };
  const show = () => {
    const id = choiceFor(tuning);
    sel.value = id;
    custom.classList.toggle('hidden', id !== 'custom');
    if (id === 'custom' && document.activeElement !== custom) custom.value = formatCustom(tuning);
    refreshNote();
  };
  const changed = () => { show(); listeners.forEach((f) => f()); };

  sel.addEventListener('change', () => {
    userPicked = true;
    if (sel.value === 'custom') { custom.classList.remove('hidden'); custom.value = formatCustom(tuning); custom.focus(); return; }
    tuning = TUNING_CHOICES.find((c) => c.id === sel.value)!.strings;
    setTrack.checked = !hasNotes(host.track().bars);
    changed();
  });
  custom.addEventListener('change', () => {
    const t = parseCustom(custom.value);
    if (!t) { toast('Type the strings from low to high, like D2 A2 D3 G3 B3 E4'); return; }
    userPicked = true;
    tuning = t;
    setTrack.checked = !hasNotes(host.track().bars);
    changed();
  });
  // follow the target track when the user has not picked anything and switches tracks
  let lastTrack = host.track().name + host.track().tuning.join();
  const poll = setInterval(() => {
    if (!sel.isConnected) { clearInterval(poll); return; }
    const key = host.track().name + host.track().tuning.join();
    if (key === lastTrack) return;
    lastTrack = key;
    if (!userPicked) { tuning = defaultTuning(host.track()); show(); listeners.forEach((f) => f()); } else refreshNote();
  }, 800);
  const el = h('div', { class: 'tuning-pick' }, h('label', null, 'Tuning of the recording', sel), custom, setLabel, note);
  show();
  return {
    el,
    get: () => tuning,
    explicit: () => userPicked,
    applyToTrack: () => {
      const tr = host.track();
      if (setTrack.checked && !setLabel.classList.contains('hidden') && tr.tuning.join() !== tuning.join()) host.setTuning?.(tuning);
    },
    onChange: (fn) => { listeners.push(fn); },
  };
}

/* ---------------- Guitab section ---------------- */

export interface GuitabCtx {
  getFile: () => Blob | null;
  picker: TuningPicker;
  ascii: (bars: BeatData[][], strings: number) => string;
}

export function buildGuitabSection(host: GuitabHost, ctx: GuitabCtx): { el: HTMLElement; reset: () => void; refresh: () => void } {
  let result: GuitabResult | null = null;
  let bars: BeatData[][] = [];
  let abort: AbortController | null = null;

  const model = h('select', null, ...GUITAB_MODELS.map((m, i) => h('option', { value: m.id, selected: i === 0 }, m.label)));
  const sens = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: '0.5' });
  const tempoAuto = h('input', { type: 'checkbox', checked: true });
  const bpm = h('input', { type: 'number', min: '30', max: '300', value: String(host.tempo()) });
  const num = h('input', { type: 'number', min: '1', max: '12', value: '4' });
  const gridSel = h('select', null, h('option', { value: '8' }, '8th notes'), h('option', { value: '16', selected: true }, '16th notes'));
  const pm = h('input', { type: 'checkbox', checked: true });
  const chords = h('input', { type: 'checkbox' });
  const maxBars = h('input', { type: 'number', min: '1', max: '200', value: '8' });
  const warn = h('div', { class: 'gt-warn hidden' });
  const hint = h('p', { class: 'gt-info' }, 'The first run downloads about 24 MB once (kept in this browser). Runs in your browser; nothing is uploaded.');
  const status = h('div', { class: 'hint' });
  const err = h('div', { class: 'gt-err hidden' });
  const bar = h('div', { class: 'progress hidden' }, h('div'));
  const fill = bar.firstElementChild as HTMLElement;
  const preview = h('pre', { class: 'tab-preview hidden' });
  const actions = h('div', { class: 'btn-col hidden' });
  const applyRow = h('div', { class: 'btn-col hidden' });
  const meterWarn = h('p', { class: 'gt-info hidden' });

  const run = h('button', { class: 'primary' }, 'Transcribe with Guitab');
  const cancel = h('button', { class: 'hidden' }, 'Cancel');

  const refresh = () => {
    const tr = host.track();
    const sup = guitabSupport(tr.kind, ctx.picker.get());
    const plan = planShift(ctx.picker.get(), tr.capo);
    if (!sup.ok) {
      warn.textContent = sup.reason!;
      warn.classList.remove('hidden');
      run.setAttribute('disabled', '');
    } else {
      run.removeAttribute('disabled');
      if (plan.warn === 'lossy') {
        warn.textContent = `The audio is pitched up ${plan.shift} semitones for the AI, so accuracy drops and notes above ${midiName(plan.maxPitch)} may be missed. Check the result by ear.`;
        warn.classList.remove('hidden');
      } else warn.classList.add('hidden');
    }
  };
  ctx.picker.onChange(() => { refresh(); if (result) resnap(); });

  const meter = () => host.meter?.() ?? { num: 4, den: 4 };

  const resnap = () => {
    if (!result) return;
    const tr = host.track();
    const g = makeGrid(result, tempoAuto.checked ? null : +bpm.value || 120, num.dataset.touched ? +num.value || 4 : null);
    if (!num.dataset.touched) num.value = String(g.num);
    if (tempoAuto.checked) bpm.value = String(g.tempo);
    const tuning = ctx.picker.get();
    const std = tuning.join() === TUNING_CHOICES[0].strings.join();
    const out = guitabToBars(result.notes, {
      grid: g.grid, tuning, capo: tr.capo, gridDen: +gridSel.value === 8 ? 8 : 16, num: g.num,
      maxBars: +maxBars.value || 8, useModel: std, palmMute: pm.checked, chords: chords.checked ? result.chords : null,
    });
    bars = out.bars;
    preview.textContent = bars.length ? ctx.ascii(bars, tuning.length) : 'No notes found.';
    preview.classList.remove('hidden');
    actions.classList.toggle('hidden', !bars.length);
    status.textContent = `Found ${result.notes.length} notes → ${bars.length} bar${bars.length === 1 ? '' : 's'} at ${g.tempo} BPM, ${g.num}/4 (${result.backend}, ${result.seconds}s).` +
      (out.dropped ? ` ${out.dropped} note${out.dropped === 1 ? '' : 's'} could not be played in this tuning and were left out.` : '');
    const m = meter();
    const tempoDiffers = Math.abs(g.tempo - host.tempo()) >= 1;
    applyRow.classList.toggle('hidden', !(host.setTempo && tempoDiffers));
    applyRow.innerHTML = '';
    if (host.setTempo && tempoDiffers) applyRow.append(h('button', { onclick: () => { host.setTempo!(g.tempo); toast(`Song tempo set to ${g.tempo} BPM`); applyRow.classList.add('hidden'); } }, `Apply ${g.tempo} BPM to the song`));
    const mismatch = g.num !== m.num || m.den !== 4;
    meterWarn.classList.toggle('hidden', !mismatch);
    meterWarn.textContent = mismatch ? `The song is in ${m.num}/${m.den} here but these bars have ${g.num} beats. Change "Beats per bar" to ${m.num} to match, or set the time signature after inserting.` : '';
  };

  [tempoAuto, gridSel, pm, chords, maxBars].forEach((el) => el.addEventListener('change', resnap));
  bpm.addEventListener('change', () => { tempoAuto.checked = false; resnap(); });
  num.addEventListener('change', () => { num.dataset.touched = '1'; resnap(); });

  run.addEventListener('click', async () => {
    const file = ctx.getFile();
    if (!file) return toast('Choose an audio file or record a riff first');
    const tr = host.track();
    if (!guitabSupport(tr.kind, ctx.picker.get()).ok) return refresh();
    run.setAttribute('disabled', '');
    cancel.classList.remove('hidden');
    err.classList.add('hidden');
    bar.classList.remove('hidden');
    fill.style.width = '0%';
    abort = new AbortController();
    try {
      const { transcribeGuitab } = await import('./client'); // lazy: ORT and the worker load only now
      const m = GUITAB_MODELS.find((x) => x.id === model.value) ?? GUITAB_MODELS[0];
      const base = m.decoding?.onset ?? 0.6;
      const v = +sens.value;
      const stage = { features: [0, 0.15], download: [0, 0.4], load: [0.4, 0.45], model: [0.45, 0.85], beats: [0.85, 0.92], chords: [0.92, 0.98] } as Record<string, [number, number]>;
      const { result: r } = await transcribeGuitab(file, {
        tuning: ctx.picker.get(), capo: tr.capo, model: m,
        onset: v === 0.5 ? undefined : Math.min(0.85, Math.max(0.2, base - (v - 0.5) * 0.4)),
        tempo: tempoAuto.checked ? 'auto' : +bpm.value || 120,
        chords: chords.checked,
      }, (p) => {
        const [a, b] = stage[p.stage] ?? [0, 1];
        fill.style.width = Math.round((a + (b - a) * p.frac) * 100) + '%';
        status.textContent = p.text;
      }, abort.signal);
      result = r;
      num.dataset.touched = '';
      const last = r.notes.length ? Math.max(...r.notes.map((n) => n.offset)) : 0;
      maxBars.value = String(Math.min(200, Math.max(1, Math.ceil(last / ((60 / (r.tempo || 120)) * (r.numBeats || 4))))));
      fill.style.width = '100%';
      resnap();
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') status.textContent = 'Cancelled.';
      else {
        console.error(e);
        status.textContent = '';
        err.textContent = `${(e as Error)?.message ?? 'Something went wrong'}. You can try again, or switch Engine to Legacy (Basic Pitch).`;
        err.classList.remove('hidden');
      }
    } finally {
      abort = null;
      cancel.classList.add('hidden');
      bar.classList.add('hidden');
      refresh();
    }
  });
  cancel.addEventListener('click', () => abort?.abort());

  const insert = (asNew: boolean) => {
    ctx.picker.applyToTrack();
    host.insert(bars, asNew);
  };
  actions.append(
    h('button', { class: 'primary', onclick: () => insert(false) }, 'Insert at cursor bar'),
    h('button', { onclick: () => insert(true) }, 'Insert as new bars after cursor'),
  );

  const el = h('div', { class: 'guitab-box' },
    warn,
    h('label', null, 'Model', model),
    h('label', { class: 'knob' }, h('span', null, 'Note sensitivity'), sens),
    h('label', { class: 'check' }, tempoAuto, ' Tempo from the beats (Auto)'),
    h('div', { class: 'gt-opts' },
      h('label', null, 'Tempo (BPM)', bpm), h('label', null, 'Beats per bar', num),
      h('label', null, 'Snap to', gridSel), h('label', null, 'Max bars', maxBars)),
    h('label', { class: 'check' }, pm, ' Mark short low chugs as palm-muted'),
    h('label', { class: 'check' }, chords, ' Add chord names'),
    hint,
    h('div', { class: 'gt-row' }, run, cancel),
    bar, status, err, meterWarn, preview, applyRow, actions,
    creditLine(),
  );
  refresh();
  return {
    el,
    refresh,
    reset: () => { result = null; bars = []; preview.classList.add('hidden'); actions.classList.add('hidden'); applyRow.classList.add('hidden'); meterWarn.classList.add('hidden'); err.classList.add('hidden'); status.textContent = ''; },
  };
}

const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const midiName = (m: number) => `${NN[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
