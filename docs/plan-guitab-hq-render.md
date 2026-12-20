# Plan: Guitab transcription + shared "Render HQ audio"

Design only. Two features, two implementers, disjoint files where possible (shared-file rules in §4.3).
Line numbers are from the baseline commit (`5f91ada`) and will drift; search by function name.

---

## 1. Findings

### 1.1 Current audio → tab
- Entry: top-bar tab `['audio', 'Audio → tab']` in `Editor` (`src/editor.ts:1987`) → `openDrawer('audio')` →
  `renderAudioTab()` (`editor.ts:2446`) lazy-imports `./audio2tab` and calls `buildAudioPanel(host)` with
  `{ tempo, track: () => this.tr(), insert: (bars, asNew) => this.insertTranscribed(bars, asNew), playPreview, setTuning }`.
- **Where output enters the tab model:** `Editor.insertTranscribed(bars: BeatData[][], asNew)` (`editor.ts:2459`):
  as new bars → `store.insertBars(at, masters, contents)`; at cursor → `store.t(() => … store.setBar(track, bar+i, b))`,
  adding master bars with the cursor bar's `num/den`. The new pipeline must also produce `BeatData[][]` and call `host.insert`.
- `src/audio2tab.ts`: `Host` (l.6), `loadBasicPitch` (17, model in `public/basic-pitch/`), `decodeTo22k` (23, OfflineAudioContext
  resample to 22 050 Hz mono), `detect`/`detectFrames` (38/45, Basic Pitch), `detectRiff`/`detectRiffV2` (196/322),
  `fretMap` (579), `splitSteps` (637), `buildBars(notes, {bpm,grid,num,den,mono,tuning,capo,maxBars,origin})` (657, the
  segment → beats/rests/ties writer), `asciiTab` (727), `buildAudioPanel` (775; mode select ~806, `rebuild` 845,
  `runRiff3` ~866, run handler ~893, insert buttons 961). Riff mode uses `src/riff3.ts`: `transcribeRiff3` (188),
  `lowestRiffNote` (32), `suggestTuning` (60), `TUNE_BY_LOW` (17).
- Panel always transcribes into the **current track** (`host.track()`), refuses drums, and reads tuning/capo from it.
  It never changes the song tempo/meter: new bars take the cursor bar's meter.

### 1.2 Tuning representation
- `TrackSnap.tuning: number[]` MIDI, **high → low**, string 1 = highest (`src/store.ts:6`, `src/model.ts` header).
  Pitch of a note = `tuning[s-1] + capo + f` (frets are relative to the capo, see `fretMap`).
- Presets: `TUNINGS.guitar6` (`model.ts:105`) has E std, Drop D, Eb, D std, Drop C#, Drop C, C std, Drop B, B std, Drop A, …;
  `tuningName()` (148) returns `'Custom: …'` otherwise; `nameToMidi`/`midiToName` (95–96). Set via `store.setTrack(ti,'tuning',strings)` (`store.ts:336`).

### 1.3 Current "High-quality sound" (☰ menu)
- Switch in the corner menu (`editor.ts:2039`) → `setHq(on)` (2072): stores `localStorage['bts-hq']` (per device, not shared),
  sets `studio.hq`, marks dirty, re-syncs. Restored at `editor.ts:173`.
- In `StudioEngine` (`src/studio.ts`): `hq` (228) changes only (a) synth render rate `sr` 44.1 → 48 kHz (229, used at 568),
  (b) `takes()` (1085): distorted amps (`crunch`/`highgain` after `dryAmp`) get **4 takes** instead of 2 (quad-tracking,
  pans `[-1, 1, -0.55, 0.55]`, gains 0.66/0.4 at 752–753). `renderKey` (819) appends `'|hq'+takes`. **The source is still
  the GeneralUser GS soundfont** (`public/sounds/p0xx.sf3`, `SOUND_FILES` l.189) rendered by alphaTab `exportAudio`.
  It affects live playback only; nothing is stored or shared.
- Rest of the chain (live): `renderPcmNow` (563: alphaTab offline synth per track, humanized dynamics, palm mutes rendered
  separately with `shapePalmMute`), `sync` (815: per track, takes rendered, `humanizeTake` (35) re-times takes with the
  `loose` table at 870, cached in IndexedDB under `hashKey('v13|'+renderKey)` at **852**), `buildVoice` (694: hp → comp →
  boost → pre → [preVoice EQ] → `NamNode` (model) → `IrNode` (cab) → pan → merge → palm-mute LP/gain (scheduled by
  `schedulePm` 972 from `pmEventsFor` 1008) → voice EQ → lowCut/mid/highCut → chorus/delay → level → mix → master, send → plate room).
  Master: `master → low/mid/high shelves → limiter (DynamicsCompressor −3 dB, 20:1) → output`, AudioContext 48 kHz (237).
  Drums: `renderDrums(api, ti, kit, human, 0)` (`src/drums.ts:185`): sampled one-shots from `public/kits/gu-std.sf3` with humanize,
  buses and room. WAV export = `recordMix` (453): **real-time** ScriptProcessor capture, called from `exportWav` (`editor.ts:2385`).
- NAM: `neural-amp-modeler-wasm` 4.1.0 (MIT). `NamEngine.attach(context: BaseAudioContext, {assetBaseUrl:'/nam/'})` and `IrNode`
  accept **BaseAudioContext**, so the chain can run in an `OfflineAudioContext` (models load async: await before `startRendering`).
- Track tone: `ToneData` (`model.ts:69`), `AMPS` (`studio.ts:131`, exported), `dryAmp` (158), `PM_STYLES`/`pmStyleOf` (86/95, band always uses `dark`).

### 1.4 Backend / auth
- `netlify/lib/auth.ts`: `requireSession(req)` (64) → `{ error }` (401/503 Response) or `{ s: { name } }`; `json(data, status)` (61).
  Token comes as `Authorization: Bearer` (added to every `/api/` fetch by `src/auth-fetch.ts`) or the `bts_session` cookie.
  So `<audio src="/api/...">` works only via the cookie; fetch with the bearer instead.
- Pattern to copy: `netlify/functions/versions.mts` (`getStore({name, consistency:'strong'})`, `idOk` regex `^[a-z0-9]{6,20}$`,
  `list({prefix})` + `getMetadata`, `export const config: Config = { path: '/api/versions' }`).
- `scripts/dev-server.mts` auto-registers every `netlify/functions/*.mts` by `config.path`, passes raw bodies, local BlobsServer.
  Its MIME map lacks `.wasm`, `.mjs`, `.mp3` (see Task 0).

### 1.5 Main menu song list
- `src/main.ts`: `showLibrary()` (99) fetches `GET /api/songs` (158) and appends `songRow(s, hit)` (199) per song; row = title link +
  `.song-actions` (✎ rename, ⧉ duplicate, 🗑 trash). `route()` (88) matches `^#\/song\/([a-z0-9]+)` → `openSong(id)` (286), which
  builds `new Editor(...)`, then `ed.start()`. `loadSnapshot(songId)` (`src/snapshot.ts`) reads a song read-only without the editor.
- Song row meta has `updated` (ms) and `by`.

### 1.6 Guitab reference (MIT, `/home/claude/ref-guitab/docs`)
- `worker.js`: decode-free pipeline on 22 050 Hz mono: `cqtFeature` (`dsp.js`, constants `assets/dsp.json`, 288 bins, 36/oct, hop 256)
  → `predict` (`notes.js`, 432-frame windows, hop 288, ORT session inputs `x:[1,432,288]` → `tab:[T,6,21]` (class 0 = silent,
  1..20 = fret 0..19) + `onset:[T,6]`) → `extractNotes` (notes `{onset, offset, string(6=low E), fret, pitch, score}`) →
  `melSpectrogram` + Beat This! (`beats.js` `beatLogits`/`detectBeats`) → `BeatGrid` (`tab.js`, tempo, `numBeats`, `ticks(t,grid)`
  at 960/beat) → `notesToTokens`/`refingerTokens` (Viterbi, standard tuning only) → `writeGp5`. Chords: `chords.js suggestChords`.
- ORT 1.22.0 from jsDelivr, WebGPU for the tab model, wasm for beats/chords, Cache Storage `guitab-models-v1`.
- `models.json`: E25 20.1 MB (onset .45), E24 9.1 MB, E19 83.8 MB, beat 3.6 MB, chord 0.53 MB, all on `huggingface.co/danmor/guitab`.
- **Sandbox note:** `huggingface.co` is blocked here (proxy 403). The weights cannot be fetched in this environment.

---

## 2. Feature 1 – Guitab transcription

### 2.1 Files
New (all owned by F1):
| File | Role |
| --- | --- |
| `src/guitab/vendor/{dsp,notes,tab,beats,chords,guitar}.js` | Verbatim copies of Guitab `docs/js/*` (MIT header + "vendored from Guitab <commit>"). Drop `gp5.js` and `worker.js`. |
| `src/guitab/vendor/*.d.ts` | Hand-written declarations for the exports used (strict TS, no `allowJs`). |
| `src/guitab/LICENSE-guitab.txt` | Guitab MIT licence + note: model weights CC BY-NC-SA 4.0 (non-commercial, private use). |
| `public/guitab/dsp.json` | Copy of `docs/assets/dsp.json` (95 KB), fetched by the worker. |
| `src/guitab/models.ts` | `GUITAB_MODELS` (from `models.json`; E25 default, E24, E19), `BEAT_MODEL`, `CHORD_MODEL`, `modelUrl()` (override base via `localStorage['bts-guitab-base']` for local files in `public/guitab-models/`, git-ignored). |
| `src/guitab/worker.ts` | Web Worker: ORT sessions, Cache Storage, DSP, tab model, beats, chords, unshift. |
| `src/guitab/client.ts` | `transcribeGuitab(file, opts, onProgress, signal)`: decode + shift on main thread, run worker, return `GuitabResult`. |
| `src/guitab/shift.ts` | Tuning-shift maths + resampling (API §2.4). |
| `src/guitab/fingering.ts` | DP/Viterbi re-fretting for any tuning (§2.5). Pure. |
| `src/guitab/tobars.ts` | Fingered notes + beat grid → `BeatData[][]` (grid snap, rests, ties across beats/bars, optional PM heuristic, chord names as `txt`). Pure. |
| `src/guitab/panel.ts` + `src/guitab/guitab.css` | The Guitab section of the Audio → tab panel (§2.6). CSS imported by `panel.ts`. |
| `src/guitab/eval.ts` | Pure metrics (ref notes from a `SongSnap`, matching, F1, offset search). |
| `dev-eval.html` + `src/dev-eval.ts` | Dev-only evaluation page (§2.7). |
| `tests/guitab-shift.test.ts`, `tests/guitab-fingering.test.ts`, `tests/guitab-tobars.test.ts`, `tests/guitab-notes.test.ts`, `tests/guitab-eval.test.ts` | Unit tests (§5). |

Changed: `src/audio2tab.ts` (engine switch, shared tuning picker, small exports), `src/editor.ts` (only `renderAudioTab`),
`vite.config.ts` (worker format), `.gitignore` (`public/guitab-models/`). Package: **`onnxruntime-web@1.22.0`** (MIT; same version Guitab
validated; upgrading later is a separate change).

### 2.2 Module boundaries
```
panel.ts (UI, main thread)
  └─ client.ts ── shift.ts (decode + resample, main thread: OfflineAudioContext is not available in workers)
       └─ worker.ts ── vendor/dsp.js, vendor/notes.js, vendor/beats.js, vendor/chords.js, vendor/tab.js (BeatGrid), onnxruntime-web
  └─ fingering.ts → tobars.ts → host.insert(bars, asNew)   (pure, unit-tested)
audio2tab.ts: legacy path unchanged; buildAudioPanel() hosts engine select + tuning picker, mounts panel.ts or legacy controls.
```
ORT self-hosting: in the worker `import * as ort from 'onnxruntime-web/webgpu'` and point `ort.env.wasm.wasmPaths` at Vite-emitted
assets: `import wasm from 'onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url'` and the matching `.mjs?url`
(`wasmPaths = { wasm, mjs }`). If the package `exports` blocks those subpaths, add a 10-line Vite plugin / `scripts/copy-ort.mjs`
(prebuild) copying them to `public/ort/` (git-ignored) and use `wasmPaths = '/ort/'`. No jsDelivr. No cross-origin isolation, so
ORT runs single-threaded (`ort.env.wasm.numThreads = 1`). Worker created with
`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`; set `worker: { format: 'es' }` in `vite.config.ts`
(the alphaTab plugin already emits ES worker chunks; verify `npm run build` and that alphaTab playback still works).
Model cache: Cache Storage `bts-guitab-v1`, keyed by full URL; show download progress; on quota error just don't cache.
Drop Guitab's HF "count download" HEAD request (optional; harmless either way).

### 2.3 Worker message protocol
Main → worker
```ts
{ type: 'transcribe', id: number,
  audio: Float32Array,          // 22 050 Hz mono, already pitch-shifted (transfer)
  beatAudio: Float32Array|null, // 22 050 Hz mono UNshifted, for Beat This! (transfer); null when tempo is fixed
  opts: { model: ModelDef; beatModel: ModelDef; chordModel: ModelDef|null; onset?: number;
          backend?: 'webgpu'|'wasm'; dspUrl: string; shift: number; factor: number } }
```
Worker → main
```ts
{ type: 'progress', id, stage: 'download'|'load'|'features'|'model'|'beats'|'chords', frac: number, text: string }
{ type: 'done', id, result: {
    notes: { onset: number; offset: number; pitch: number; score: number; stdString: number; stdFret: number }[], // REAL time + REAL pitch
    beats: number[]; downbeats: number[]; tempo: number; numBeats: number;   // from beatAudio (real time)
    chords: [number, number, string][] | null; backend: 'webgpu'|'wasm'; seconds: number } }
{ type: 'error', id, message: string }
```
Inside the worker: notes = `extractNotes(predict(...), model.decoding+onset)`; then `unshiftNotes` (§2.4) **before** chords
(pitch classes must be real). Chords use real-time beats. Cancel = `worker.terminate()` (client recreates lazily).
`stdString/stdFret` are kept so standard tuning can honour the model's string choice.

### 2.4 Tuning-shift module (`src/guitab/shift.ts`)
```ts
export const GUITAB_LOW = 40;              // E2, lowest open string the model knows
export const GUITAB_MAX_PITCH = 64 + 19;   // E4 + fret 19
export interface ShiftPlan { shift: number; factor: number; lowest: number; maxPitch: number; warn: 'none'|'lossy' }
export function planShift(tuning: number[], capo = 0): ShiftPlan
  // lowest = min(tuning)+capo; shift = max(0, GUITAB_LOW - lowest); factor = 2 ** (shift / 12);
  // maxPitch = GUITAB_MAX_PITCH - shift (highest real pitch still detectable); warn = shift >= 4 ? 'lossy' : 'none'
export async function decodeForGuitab(file: Blob, plan: ShiftPlan): Promise<{ shifted: Float32Array; plain: Float32Array; duration: number }>
  // decode once (AudioContext.decodeAudioData), then render mono into OfflineAudioContext(1, ceil(dur*22050/factor), 22050/factor);
  // the samples, read as 22 050 Hz, play `factor`× faster and `shift` semitones higher. plain = same at 22 050 (or the same array when shift=0).
export function toRealTime(tModel: number, factor: number): number   // tModel * factor
export function unshiftNotes<N extends { onset: number; offset: number; pitch: number }>(notes: N[], plan: ShiftPlan): N[]
  // onset/offset *= factor; pitch -= shift
```
Expected shifts: Standard 0, Drop D 2, Eb 1, D std 2, Drop C# 3, Drop C 4 (warn), C std 4 (warn), Drop B 5 (warn), B std 5 (warn), Drop A 7 (warn).
7-string (B1) → 5 (warn); 8-string → disabled. Bass/drums → Guitab disabled (hint: use Legacy).

### 2.5 Fingering DP (`src/guitab/fingering.ts`)
```ts
export interface PitchedNote { onset: number; offset: number; pitch: number; score?: number; stdString?: number; stdFret?: number }
export interface Fingered extends PitchedNote { s: number; f: number }   // our convention: s=1 highest; pitch = tuning[s-1]+capo+f
export interface FingerWeights { pos: number; span: number; high: number; move: number; jump: number; open: number;
  power: number; lowString: number; model: number; maxFret: number; maxSpan: number }
export function isDropTuning(tuning: number[]): boolean        // lowest interval (tuning[n-2]-tuning[n-1]) === 7
export function candidates(group: PitchedNote[], tuning: number[], capo: number, w: FingerWeights, limit = 40): [number, number][][]
export function fingerGroups(groups: PitchedNote[][], o: { tuning: number[]; capo: number; useModel: boolean; weights?: Partial<FingerWeights> }): Fingered[][]
```
- Groups = notes sharing one quantized onset tick (built in `tobars.ts` from `BeatGrid.ticks`). Duplicated pitches: keep higher
  score; more notes than strings: drop lowest score.
- Hard constraints per candidate: distinct strings; `capo ≤ … f ≤ maxFret (24)`; span of fretted notes ≤ `maxSpan` (4), open strings excluded.
  If a group has no legal candidate, split off the weakest note and retry; if a single pitch is unplayable (below the lowest string), drop it and count it in the result's `dropped`.
- Static cost: `pos·minFret + span·span + high·#(f>12) + 0.15·Σmax(0,f-12)` `− open·#open-on-lowest-two-strings (drop tunings)`
  `− power` when the group is a power-chord shape (pitches {r, r+7} or {r, r+7, r+12}, r ≤ lowest+12) and the candidate puts it on the
  lowest 2–3 strings at **one fret** (drop tunings) `− lowString` for a single note on the lowest string within frets 0–7 (chugs)
  `− model·#(s,f) equal to the model's (std tuning only, useModel)`.
- Transition (Viterbi over groups, K ≤ 40, O(G·K²)): `move·|pos−prevPos| + jump·max(0,|Δpos|−4)`; `pos` = min fretted fret,
  carried over through all-open groups. Ties are not re-fretted: a tied note keeps its string.
- Default weights: `{pos .25, span .6, high 1, move .35, jump .8, open .4, power 3, lowString .6, model 0, maxFret 24, maxSpan 4}`;
  standard tuning with `useModel`: `model 2.0, power 1` (= Guitab "auto" bias: the model's choice wins unless the DP is clearly better).
  Chosen weights live in one exported object so the eval page can tune them.

### 2.6 UI (inside the existing Audio → tab drawer)
- Top: **Engine** select: "Guitab AI (recommended)" | "Legacy (Basic Pitch)"; remembered in `localStorage['bts-a2t-engine']`.
  Legacy shows today's controls unchanged.
- **Tuning** select (both engines): Standard, Drop D, Eb standard, D standard, Drop C, C standard, Drop B, B standard, Custom
  (Custom = six note fields like `D2 A2 D3 G3 B3 E4`, parsed with `nameToMidi`). Default: the target track's tuning when it matches a
  preset (or Custom with its notes) if the track already has notes or is not E standard; otherwise Drop D.
  Checkbox "Also set this track's tuning to …" when the pick differs from the track (`host.setTuning`). Legacy gets the picked tuning
  in place of `tr.tuning` (replaces its auto-tune checkbox only when the user picks a tuning explicitly).
- Warning line when `plan.warn === 'lossy'`: "Drop C / Drop B: the audio is pitched up N semitones for the AI, so accuracy drops and
  notes above X may be missed." Disabled state + hint for bass, drums, 8-string.
- Guitab options: model (E25 default / E24 fast / E19 big), note sensitivity (onset threshold slider around the model default),
  tempo "Auto (from the beats)" + BPM field, beats per bar field (auto from downbeats, editable), grid 8th/16th (16th default),
  "Mark short low chugs as palm-muted" (default on: notes on the lowest two strings shorter than ~60 % of their slot),
  "Add chord names" (runs the chord model, writes names as beat `txt`), max bars.
- Progress bar with stage text; first-run note "downloads about 24 MB once (kept in this browser)"; attribution line
  "Guitab by Daniele Morotti (MIT); models CC BY-NC-SA 4.0". Download failure → message suggesting Legacy.
- Result: same preview `<pre>` (`asciiTab`, export it) and the same two insert buttons → `host.insert`. When the detected tempo or
  meter differs from the song, show "Apply 142 BPM, 4/4 to the song" button (`host.setTempo`, `host.setMeter` optional). Changing the
  BPM/beats/grid fields re-snaps from the cached result without re-running the model.
- `Host` additions in `audio2tab.ts` (all optional): `setTempo?(bpm)`, `meter?() : {num, den}`. `editor.ts renderAudioTab` passes
  `setTempo: (b) => this.store.setMeta('tempo', b)` and `meter: () => this.master() ?? {num:4, den:4}`. Nothing else in editor.ts.

### 2.7 Dev evaluation page
`dev-eval.html` (repo root) + `src/dev-eval.ts`; not linked anywhere and **not** added to `rollupOptions.input`, so it exists only under
`npm run dev` (http://localhost:5173/dev-eval.html). Inputs: audio file, corrected Guitar Pro file (`importFile` from `src/importers.ts`),
track picker (from the imported song), tuning (defaults to that track's), engines to run (Guitab with model choice; Legacy if
`legacyTranscribe` exists, Task F1-11), "search global offset ±3 s". Output table per engine: precision/recall/F1 for
**onset** (±50 ms, one-to-one greedy by time), **pitch** (onset match + same MIDI pitch), **string+fret** (onset match + same s and f
in the chosen tuning), counts, best offset, runtime; "Copy JSON". `eval.ts`: `refNotes(snap, ti)` (seconds from bars + master tempo
changes; skips rests, tie continuations and dead notes; repeats ignored, shown as a warning), `matchNotes`, `f1`, `bestOffset`.

---

## 3. Feature 2 – Render HQ audio, shared with the band

### 3.1 Source choice: hybrid (c)
| Part | Source | Why |
| --- | --- | --- |
| Distorted guitars (`crunch`, `highgain`, `tightRhythm`, `scoopedRhythm`, `midLead`, …) | **Physical-model DI** (extended Karplus-Strong) rendered in pure TS in a Worker, then the existing NAM amp + cab IR chain | Through a high-gain amp the DI's attack, decay, pick/pickup comb and damping matter more than sample realism. It plays any pitch (Drop B, bends, slides) without gaps, palm mutes and dead notes are modelled at the string, each double-track take is a genuinely different performance, no assets, deterministic and unit-testable in Node. |
| Clean guitars and bass | **Karoryfer multisamples via `nbrosowsky/tonejs-instruments`** (`samples/guitar-electric` 19 notes A2…C6 in minor thirds, mp3/ogg/wav; `samples/bass-electric`), pitch-shifted ≤ ±1.5 st, through the same NAM/IR chain | Clean tones expose a synthetic pluck; real samples win there. Bass E1 sample is ~18 s, so long sustains work. |
| Drums | Existing `renderDrums` (`src/drums.ts`) | Already a sampled one-shot engine with humanize, buses and room: better than GM playback; reuse as is. |
| Acoustic / anything else | GM soundfont via alphaTab `exportAudio` (fallback) | Rare in this band. |

Licence check (done): repo code MIT (`LICENSE.md`, © 2018 Nicholaus P. Brosowsky); README: "Samples: CC-by 3.0", from public sources;
`sample-source-info.txt` lists **guitar el – Karoryfer, bass – Karoryfer**. Obligation: attribution (credits file + one line in the HQ panel).
Open question for the implementer: whether the Karoryfer guitar samples are DI or miked. Check the spectrum (a miked cab rolls off hard above
~5 kHz); if miked, play them with the cab IR bypassed (`samplesMiked` flag in `sampler.ts`). Not considered: commercial/cracked libraries.
A dev switch `localStorage['bts-hq-src'] = 'auto'|'ks'|'samples'|'sf'` forces one source for A/B listening.

Encoder: **MP3, CBR 192 kbps, 48 kHz stereo, `wasm-media-encoders@0.7.0`** (MIT wrapper; LAME 3.100 wasm is LGPL: ship
`wasm/mp3.wasm` unmodified as its own file via `?url`, plus `public/vendor/lame/README.txt` with the licence + source links).
MP3 plays in every Safari/iOS and Chrome; Opus support in Safari is container- and version-dependent (Ogg only since iOS 18.4), and
WebCodecs AAC is missing in Chrome on Linux. CBR rather than VBR because the encoder writes no Xing header (Safari seek/duration).
4-minute song ≈ 5.8 MB. **Upload in 2 MiB parts** (well under the 6 MB synchronous function body limit even with base64 transit),
and download in parts, so no single request/response is large.

### 3.2 Render graph
```
score (api.score) ──events.ts──► per-track NoteEvent[] (sec, pitch, string, fret, vel, dur, pm, dead, ghost, acc, letRing,
                                  hammer/slide/bend/vibrato/harmonic, chord index) — timing via alphaTab MidiFileGenerator
                                  tick lookup (playback order incl. repeats) + tempo map
per track, sequentially (memory):
  DI takes (worker: pluck.ts | main: sampler.ts)  ── 48 kHz mono Float32 per take
    guitars with double: 2 takes, seeds per take, per-note timing from the existing `loose` table
    ([3,.003,.003],[7,.012,.008]); hard L/R as today (Joe's decision). PM notes: dark damping at the string + ~+1.5 dB.
  OfflineAudioContext(2, len, 48000) stem:
    take → hp → comp → boost → pre → [preVoice] → NamNode → IrNode → pan(±1) ─┐
    PM LP/gain automation (pmEventsFor timing, PM_STYLES.dark.post)  ◄────────┘
    → voice EQ → lowCut/mid/highCut → chorus/delay → level(tone.level) → stem out + plate room send (per stem)
  stem × preset gain ─► add into mix accumulator (Float32 L/R), free stem
master (JS + one small OfflineAudioContext): bus glue compressor (−18 dB thr, 2.5:1, 10 ms/150 ms) → master EQ (song meta `mix`)
  → integrated loudness (BS.1770-4, gated) → gain to −14 LUFS → true-peak limiter (4× oversampled peak, look-ahead 5 ms, ceiling −1 dBTP)
  → 300 ms tail, trim lead silence to 10 ms → MP3 encode (chunked, yields to UI) → upload parts → commit
```
Physical model (`pluck.ts`, per note/string voice): fractional delay (Thiran allpass) at f0 with bend/slide/vibrato modulation;
excitation = shaped noise burst (1–3 ms, lowpassed by velocity) × pick-position comb (β 0.12–0.20, randomised per take);
loop filter one-pole lowpass + loss tuned to T60 (open: 4 s low → 1.5 s high; PM: ~0.2 s, darker; dead: 20 ms, burst only); light
dispersion allpass; on note end or next note on the same string, damp over 15–30 ms (no clicks); downstrums: 3–8 ms string offsets
low→high for ≥ 3-note chords (2–4 ms for power chords); hammer/legato re-excite without pick noise; output pickup comb (bridge,
β≈0.1) + humbucker resonance (peak ~3.5 kHz, +4 dB, Q 1.5) + 6 kHz rolloff. Level-match the DI RMS to today's soundfont DI for a
reference riff so NAM gain staging (`AMPS[..].gain`, `tone.gain`) keeps the same meaning.
Memory for a 4-min song ≈ mix 92 MB + one stem 92 MB + ≤ 2 DI takes 92 MB; on phones show "Rendering works best on a computer".
Progress: per-track steps plus `OfflineAudioContext.suspend()` checkpoints every 10 s of audio. Cancel button aborts between steps.

Mix presets (`src/hq/presets.ts`): **Full band** (all 0 dB), **Guitars up** (guitars +3 dB, others −1 dB), **No guitars (practice)**
(guitar tracks muted), **No drums** (drum tracks muted). Track mute/solo/volume from the local mixer are ignored (renders are shared).
The renderer receives the snapshot of the **song** (`store.snap()`), never a version/branch preview; disabled while previewing.

### 3.3 Files
New (all owned by F2):
| File | Role |
| --- | --- |
| `src/hq/events.ts` | `trackEvents(score, settings, ti): NoteEvent[]` + `songLength`. |
| `src/hq/pluck.ts` | Pure KS DI synth: `renderPluckTake(events, {sr, seed, tuning, kind, loose}) : Float32Array`. |
| `src/hq/synth.worker.ts` | Runs `pluck.ts` off the main thread (`{type:'take', id, events, opts}` → `{type:'done', id, pcm}` transfer). |
| `src/hq/sampler.ts` | Loads `public/hq/samples/{guitar,bass}/*.mp3` (decode, trim lead silence), renders sample-based DI takes. |
| `src/hq/chain.ts` | Builds the per-track offline chain from `ToneData` + `AMPS` (mirrors `buildVoice`; no live-only nodes). |
| `src/hq/loudness.ts` | `integratedLufs(L,R,sr)`, `truePeakLimit(L,R,sr,ceilDb)`, `gainTo(L,R,db)`. Pure. |
| `src/hq/encode.ts` | `encodeMp3(L, R, sr, onProgress): Promise<Blob>` (wasm-media-encoders, CBR 192). |
| `src/hq/render.ts` | `renderSongHq(api, snap, presetId, onProgress, signal): Promise<{L,R,sr,seconds}>`. |
| `src/hq/hash.ts` | `HQ_ENGINE = 'hq1'`; `scoreHash(snap, presetId)` = `hashKey(HQ_ENGINE+'|'+preset+'|'+JSON([master,tempo,tracks(id,kind,tuning,capo,tone,bars)]))` (reuse `hashKey` from `audiocache.ts`). |
| `src/hq/presets.ts` | The four presets. |
| `src/hq/api.ts` | Client: `listRenders(song)`, `latestAll()`, `uploadRender(song, blob, meta, onProgress)`, `fetchRender(song, meta)` (parts → Blob, cached in Cache Storage `bts-hq-v1` by render id). |
| `src/hq/panel.ts` + `src/hq/hq.css` | Render dialog (preset, progress, cancel) and `hqPlayer(...)` widget (audio, badge, ≤ 3 renders list). |
| `netlify/functions/renders.mts` | API §3.4. |
| `public/hq/samples/{guitar,bass}/…mp3` + `public/hq/samples/CREDITS.txt` | Samples (downloaded once from raw.githubusercontent.com by `scripts/fetch-hq-samples.mjs`, committed). |
| `public/vendor/lame/README.txt` | LGPL notice for the encoder wasm. |
| `tests/hq-loudness.test.ts`, `tests/hq-pluck.test.ts`, `tests/hq-encode.test.ts`, `tests/hq-hash.test.ts`, `tests/renders-fn.test.ts` | Tests (§5). |

Changed: `src/studio.ts` (**only** add `export` to `dryAmp`, `PM_STYLES`, `pmStyleOf`, `DIV`, `noteRand`; no behaviour change),
`src/editor.ts` (☰ menu item + one new method), `src/main.ts` (song row + library fetch + `/hq` route suffix). Package: **`wasm-media-encoders@0.7.0`**.

### 3.4 Function API (`netlify/functions/renders.mts`, `config.path = '/api/renders'`)
Every route: `const auth = await requireSession(req); if (auth.error) return auth.error;` Store: `getStore({ name: 'band-renders', consistency: 'strong' })`.
`song` must match `^[a-z0-9]{6,20}$`; render `id` `^\d{13}-[a-z0-9]{4}$`; `preset` ∈ presets; `scoreHash` hex 32.

| Method + query | Body | Response |
| --- | --- | --- |
| `GET ?song=S` | – | `{ renders: Meta[] }` newest first (≤ 3) |
| `GET ?latest=1` | – | `{ bySong: Record<songId, Meta> }` (lists `latest/` prefix, reads metadata) |
| `POST ?song=S&op=begin` | `{ preset, scoreHash, engine, seconds, bytes, parts, mime:'audio/mpeg', songUpdated, title }` | `{ id }`; rejects `bytes > 40 MiB`, `parts > 20`, `seconds > 1200` |
| `PUT ?song=S&id=R&part=N` | raw bytes, `content-type: audio/mpeg`, ≤ 2 MiB (2 097 152) | `{ ok: true }`; 413 if larger, 409 if id not pending |
| `POST ?song=S&op=commit` | `{ id }` | `Meta`; 400 if a part is missing or sizes don't add up to `bytes` |
| `GET ?song=S&id=R&part=N` | – | part bytes, `content-type: audio/mpeg`, `cache-control: private, max-age=31536000, immutable` |
| `DELETE ?song=S&id=R` | – | `{ ok: true }` |

`Meta = { id, song, preset, scoreHash, engine, at, by, seconds, bytes, parts, mime, songUpdated, title }` (`by` from the session).
Blob keys: `r/<song>/<id>/meta` (JSON + same object as metadata), `r/<song>/<id>/p<N>` (bytes), `r/<song>/<id>/pending` (`{at}` until
commit), `latest/<song>` (copy of newest Meta). On commit: write meta, delete pending, update `latest/`, keep the newest **3** committed
renders of the song (delete parts + meta of older ones), delete pendings older than 1 h. Optional: on "Delete forever" in
`songs.mts`, delete `r/<song>/` and `latest/<song>` (Task F2-14; touches `songs.mts` only in its forever-delete branch).

### 3.5 UI
- **In the song** (☰ menu → "Song" group, after "⇩ Export…"): `🎧 HQ render…` opens a dialog with the latest render's player
  (preset tag, "by Joe · 2 h ago", duration), up to 3 renders listed, a badge **"Out of date"** when `scoreHash(store.snap(), preset)`
  ≠ meta, and "Render HQ audio" (preset select, progress, cancel). Top bar stays Audio → tab / Versions / Shortcuts (Joe's decision).
  Keep the existing "High-quality sound" switch as is (it is the live-playback setting); rename its hint only if confusing.
- **Main menu song row**: a `🎧` mini button in `.song-actions` when the song has a render (from one `GET /api/renders?latest=1`
  fetched in parallel with `/api/songs` in `showLibrary`), with a small "Edited since render" badge when `s.updated > meta.songUpdated`
  (exact hash check happens in the song). Clicking 🎧 expands an inline player under the row (`hqPlayer`), with "Render HQ audio…"
  which navigates to `#/song/<id>/hq`: `openSong` opens the editor and calls `ed.openHqRender(true)` (auto-start the dialog).
  A row without a render shows the 🎧 button greyed with title "Render HQ audio…" doing the same navigation.
  (A fully headless render from the list via `loadSnapshot` + an off-screen `AlphaTabApi` is possible later; not in this plan.)
- Player: `fetchRender` (bearer fetch of parts → Blob URL) into `<audio controls preload="none">`; revoke URL on close.
- Panel footer credit: "Guitar & bass samples: Karoryfer via tonejs-instruments (CC BY 3.0)".

### 3.6 Cache keys
- Live playback is unchanged, so **the `'v13|'` key at `studio.ts:852` is not bumped**. If (optional, later) the live "High-quality sound"
  switch starts using the new DI sources, that change must bump `'v13|'` → `'v14|'` (CLAUDE.md rule).
- HQ renders carry `HQ_ENGINE` inside `scoreHash`: bump `'hq1'` → `'hq2'` whenever the HQ chain, sources, presets or mastering change,
  so existing renders show "Out of date".

---

## 4. Task lists

### 4.1 Feature 1 (Guitab) – ordered
| # | Tag | Task | Files |
| --- | --- | --- | --- |
| F1-1 | [haiku] | Vendor Guitab JS (dsp, notes, tab, beats, chords, guitar) with MIT header + source commit; copy `dsp.json`; licence file; `.gitignore` `public/guitab-models/` | `src/guitab/vendor/*.js`, `src/guitab/LICENSE-guitab.txt`, `public/guitab/dsp.json`, `.gitignore` |
| F1-2 | [haiku] | `.d.ts` files for the vendor exports used; `models.ts` from `models.json` | `src/guitab/vendor/*.d.ts`, `src/guitab/models.ts` |
| F1-3 | [sonnet] | `shift.ts` (`planShift`, `decodeForGuitab`, `unshiftNotes`) + tests | `src/guitab/shift.ts`, `tests/guitab-shift.test.ts` |
| F1-4 | [sonnet] | `worker.ts`: ORT (`onnxruntime-web/webgpu`, self-hosted wasm), Cache Storage, progress, unshift, chords; `client.ts` | `src/guitab/worker.ts`, `src/guitab/client.ts`, `vite.config.ts` (`worker.format`) |
| F1-5 | [sonnet] | `fingering.ts` DP + tests (drop power chords, span, distinct strings, positions, standard keeps model choice) | `src/guitab/fingering.ts`, `tests/guitab-fingering.test.ts` |
| F1-6 | [sonnet] | `tobars.ts`: groups via `BeatGrid`, `BeatData[][]` with rests/ties/bar splits, PM heuristic, chord `txt` + tests | `src/guitab/tobars.ts`, `tests/guitab-tobars.test.ts` |
| F1-7 | [haiku] | Tests for vendored `extractNotes`/`BeatGrid` with synthetic probability arrays (guards the copy) | `tests/guitab-notes.test.ts` |
| F1-8 | [sonnet] | `panel.ts` + `guitab.css` (§2.6) | `src/guitab/panel.ts`, `src/guitab/guitab.css` |
| F1-9 | [sonnet] | `audio2tab.ts`: engine select, shared tuning picker fed to Legacy, export `asciiTab`, optional `Host.setTempo/meter` | `src/audio2tab.ts` |
| F1-10 | [haiku] | `editor.ts renderAudioTab` passes `setTempo` + `meter` (that method only) | `src/editor.ts` (§4.3) |
| F1-11 | [sonnet] | Optional: `legacyTranscribe(file, tuning, capo, opts)` exported from `audio2tab.ts` for the eval page (no behaviour change) | `src/audio2tab.ts` |
| F1-12 | [sonnet] | `eval.ts` + tests; `dev-eval.html` + `src/dev-eval.ts` | `src/guitab/eval.ts`, `tests/guitab-eval.test.ts`, `dev-eval.html`, `src/dev-eval.ts` |
| F1-13 | [haiku] | Checks: `npx tsc --noEmit -p .`, `npm test`, `npm run build`; Playwright smoke of the panel (engine switch, tuning default, lossy warning, model-download error path) | – |

### 4.2 Feature 2 (HQ render) – ordered
| # | Tag | Task | Files |
| --- | --- | --- | --- |
| F2-1 | [haiku] | `scripts/fetch-hq-samples.mjs` (raw.githubusercontent.com, guitar-electric + bass-electric mp3), run it, commit samples + `CREDITS.txt` (CC BY 3.0, Karoryfer, tonejs-instruments MIT); LAME README | `scripts/fetch-hq-samples.mjs`, `public/hq/samples/**`, `public/vendor/lame/README.txt` |
| F2-2 | [sonnet] | `renders.mts` (§3.4) + tests against a local `BlobsServer` (copy setup from `scripts/dev-server.mts`) | `netlify/functions/renders.mts`, `tests/renders-fn.test.ts` |
| F2-3 | [haiku] | `presets.ts`, `hash.ts` + tests (hash stable, changes with bars/tone/preset/engine, not with title/comments) | `src/hq/presets.ts`, `src/hq/hash.ts`, `tests/hq-hash.test.ts` |
| F2-4 | [sonnet] | `loudness.ts` (BS.1770-4 K-weighting, 400 ms blocks, −70/−10 gates; true-peak limiter) + tests (1 kHz sine at −20 dBFS ≈ −23 LUFS stereo; ceiling respected) | `src/hq/loudness.ts`, `tests/hq-loudness.test.ts` |
| F2-5 | [sonnet] | `events.ts` (alphaTab tick lookup + tempo map; articulations from `Note`/`Beat`) | `src/hq/events.ts` |
| F2-6 | [sonnet] | `pluck.ts` KS DI + `synth.worker.ts` + tests (f0 within 3 cents for E2/D2/B1, PM decays < 0.3 s, deterministic per seed, no NaN, takes differ) | `src/hq/pluck.ts`, `src/hq/synth.worker.ts`, `tests/hq-pluck.test.ts` |
| F2-7 | [sonnet] | `sampler.ts` (nearest-sample pitch shift, velocity, PM/let-ring envelopes, miked check) | `src/hq/sampler.ts` |
| F2-8 | [haiku] | `studio.ts`: add `export` to `dryAmp`, `PM_STYLES`, `pmStyleOf`, `DIV`, `noteRand` (nothing else) | `src/studio.ts` |
| F2-9 | [sonnet] | `chain.ts` offline track chain (NAM via `NamEngine.attach(offlineCtx)`, IR, pedals, PM automation, room send) | `src/hq/chain.ts` |
| F2-10 | [sonnet] | `render.ts` orchestration (sequential stems, accumulator, master, loudness, progress, cancel); calibrate DI level vs soundfont DI | `src/hq/render.ts` |
| F2-11 | [sonnet] | `encode.ts` (wasm via `?url`) + Node test (frame sync bytes, size ≈ 192 kbps × duration) | `src/hq/encode.ts`, `tests/hq-encode.test.ts` |
| F2-12 | [sonnet] | `api.ts` client (2 MiB parts, retries per part, Cache Storage) + `panel.ts`/`hq.css` (dialog + `hqPlayer`) | `src/hq/api.ts`, `src/hq/panel.ts`, `src/hq/hq.css` |
| F2-13 | [sonnet] | Wire UI: editor ☰ item + `openHqRender(auto)`; main.ts row button, inline player, `latest` fetch, `#/song/<id>/hq` | `src/editor.ts`, `src/main.ts` (§4.3) |
| F2-14 | [haiku] | Optional: delete renders on "Delete forever" | `netlify/functions/songs.mts` (forever branch only) |
| F2-15 | [haiku] | Checks: tsc, `npm test`, build; Playwright end-to-end on `dev:server` (render example song, upload, reload, play, out-of-date after an edit, prune to 3) | – |

### 4.3 Shared files and who edits what
| File | Rule |
| --- | --- |
| `package.json`, `package-lock.json` | **Task 0 [haiku], before both features, one person:** `npm install onnxruntime-web@1.22.0 wasm-media-encoders@0.7.0`. Neither feature runs `npm install <pkg>` afterwards. |
| `scripts/dev-server.mts` | Task 0 also adds `'.wasm': 'application/wasm', '.mjs': 'text/javascript', '.mp3': 'audio/mpeg', '.onnx': 'application/octet-stream'` to the `types` map. Nothing else. |
| `src/editor.ts` | F1: only inside `renderAudioTab()` (~l.2446–2457, the `buildAudioPanel({...})` object literal). F2: only (a) one `item('🎧 HQ render…', () => void this.openHqRender(false), …)` line in the corner panel "Song" group right after the `⇩ Export…` item (~l.2047), and (b) a new `async openHqRender(auto: boolean)` method inserted directly **after** `setHq()` (~l.2079). Must be `public` (main.ts calls it). |
| `src/main.ts` | F2 only. |
| `src/studio.ts` | F2 only (exports). F1 does not touch it. |
| `src/audio2tab.ts`, `src/riff3.ts`, `vite.config.ts` | F1 only. |
| `src/style.css` | Nobody. Each feature has its own CSS file imported by its module. |
| `CLAUDE.md`, `ARCHITECTURE.md`, `feedback-log.md` | **Final [haiku] task after both merge:** add `src/guitab/` + dev-eval page to "Where things are" (replace the audio2tab bullet), add `src/hq/` + `/api/renders` + `HQ_ENGINE` bump rule, add the `bts-a2t-engine` and HQ decisions (renders shared, presets, MP3 CBR 192). |
| `.gitignore` | F1 only (adds `public/guitab-models/`; if the ORT copy fallback is used, also `public/ort/`). |

---

## 5. Risks and how to test here

Environment: Linux, no audio device, Chrome via Playwright from npm (`npx playwright install chromium`), **huggingface.co blocked**.
Offline audio (OfflineAudioContext, AudioWorklet in an offline context, decodeAudioData) works in headless Chrome without a device;
playback can be checked through `audio.duration`/`readyState`, not by ear.

### Feature 1
| Risk | Mitigation / test |
| --- | --- |
| Weights unavailable here | All logic around the model is pure and tested with synthetic data: `planShift` table for every preset; `unshiftNotes` maths; `extractNotes` on hand-built `tab/onset` arrays (one string, frets 0→3, legato change); `BeatGrid` with fixed beats; fingering DP on synthetic note lists (Drop D `D2+A2+D3` → strings 6-5-4 fret 0; `F2+C3+F3` → all fret 3; standard `E2 B2 E3 G#3 B3 E4` → open E shape; span > 4 rejected; repeated riff stays in one position); `tobars` (16th grid, ties across bar line, rests, 3/4). Worker tested in Playwright with a **fake session** (client option `fakeRun` injects `run(x) → {tab, onset}`), so the protocol, progress and error path run end to end without ORT. Real-model check only on Joe's machine or after copying weights to `public/guitab-models/` and setting `localStorage['bts-guitab-base']`. |
| Resampling direction/quality | Playwright: 110 Hz sine through `decodeForGuitab` with Drop D plan → output ≈ 123.47 Hz (FFT peak), length × 1/factor. |
| Drop C / Drop B accuracy, top notes lost | UI warning (§2.6); eval page quantifies it per tuning on Joe's corrected GP files. |
| Beat tracking on pitched audio | Beats run on the unshifted audio (`beatAudio`). |
| ORT wasm paths / Vite worker format break the build or alphaTab's worker | `npm run build` + Playwright: alphaTab still plays (existing smoke), Guitab worker loads ORT (`ort.env.versions` reported), session creation fails cleanly with the HF error message. |
| WebGPU differences | Default wasm when `navigator.gpu` is missing; `?backend=wasm` style override kept in opts. |
| Licence | Models CC BY-NC-SA: private, non-commercial; attribution in the panel and licence file. |

### Feature 2
| Risk | Mitigation / test |
| --- | --- |
| KS guitar sounds synthetic | A/B switch `bts-hq-src`; render the same riff with `ks`, `samples`, `sf` and let Joe pick by ear before defaulting; `HQ_ENGINE` bump when tuned. Unit tests check pitch accuracy (autocorrelation), decay times, determinism. |
| NAM in OfflineAudioContext | First spike task inside F2-9: offline render of a 2 s DI through `5153.nam` + `mesa.wav` in Playwright, assert non-silent, finite, and RMS within 3 dB of the live chain on the same input. |
| Gain staging drift (DI level) | Calibrate DI RMS against `renderPcm` soundfont DI on a reference riff (F2-10), store the constant. |
| Memory on phones | Sequential stems + accumulator; warn on mobile; cap 20 min. |
| Function size limits | 2 MiB parts both ways; `renders-fn.test.ts` covers 413 on 2 MiB + 1, missing part on commit, prune to 3, auth 401. |
| Safari playback | MP3 CBR 48 kHz; Playwright WebKit (`npx playwright install webkit`) can load the Blob URL and read `duration`; final check on Joe's iPhone. |
| LGPL encoder | wasm shipped unmodified as a separate file with notice; only the MIT JS wrapper is bundled. |
| Out-of-date false positives on the main menu | Main menu says "Edited since render" (timestamp); exact hash check only in the song. |
| End to end | `npm run build && npm run dev:server`, Playwright signs in with the local passcode from `scripts/dev-server.mts` (never the real one), creates the example song, ☰ → HQ render → Full band, waits for upload, reloads, plays from the main-menu row (`duration` > 0), edits a note → "Out of date", renders 3 more → only 3 listed. |
