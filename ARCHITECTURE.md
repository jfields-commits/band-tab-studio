# How Tabulous fits together

A short map for anyone fixing something. Project layout and Joe's standing decisions are in `CLAUDE.md`;
how simultaneous edits resolve is in `docs/collaboration.md`.

## The pieces

| File | Job |
| --- | --- |
| `src/main.ts` | Sign-in, song list, bug/idea form. Opens a song by creating an `Editor`. |
| `src/editor.ts` | Everything inside a song: cursor, keys, mouse, palette, drawers, playback, export. |
| `src/versions.ts` | Version history: saving (by hand and every 10 minutes), the Versions drawer, preview and restore. |
| `src/store.ts` | `SongStore`: the song as a Yjs document, plus `snap()` (a plain read-only copy) and the edit methods. |
| `src/model.ts` | Song data types, tunings, and pure music maths (beat lengths, bar timing, rests). |
| `src/sync.ts` | `SyncProvider`: sends local edits to `/api/sync`, pulls everyone else's, presence. |
| `src/pending.ts` | Unsent edits kept on the device (IndexedDB) until the server acknowledges them. |
| `src/tex.ts` | Turns a song snapshot into alphaTex for alphaTab to draw and play. |
| `src/studio.ts`, `src/drums.ts` | Sound: tracks rendered offline, then amps, cabs, pedals and mixer on Web Audio. |
| `src/ui.ts` | Tiny DOM helpers: `h()`, toasts, dialogs (`modal`, `promptText`, `confirmBox`). |
| `src/practice.ts` | Song sections, speed trainer passes, keeping the screen on. |
| `src/riffbank.ts` | Shared riff library. |
| `src/picky.ts` | Picky helper; AI suggestions are checked by `cleanBars` and the editor's `checkPicky` before preview/apply. |
| `netlify/functions/*.mts` | Server API: auth, songs, sync, versions, feedback. Data lives in Netlify Blobs. |

## One fret edit, start to finish

Say the cursor is on string 3 of bar 5 and you press `7`.

1. **Keypress.** `Editor.onKey` (window `keydown`) ignores keys typed into inputs or while a dialog is open,
   then sends digits to `typeDigit()`. Two quick digits make 10–30 (`fretBuf`, 700 ms).
2. **Edit.** `enterFret()` → `editBeat()` copies the beat under the cursor, sets the note, and calls
   `store.setBeat()`. With a selection, `editBeat()` wraps all the beat changes in `store.t()`, one transaction.
3. **Store transaction.** `SongStore.setBeat()` replaces the beat inside a Yjs transaction with origin
   `'local'`, carrying the old entry's hidden slot key so a simultaneous edit by someone else can't double
   the beat (`docs/collaboration.md`).
4. **Personal undo.** The store's `Y.UndoManager` only tracks the `'local'` origin, so Ctrl+Z undoes your
   own edits and never a bandmate's. Changes within 400 ms, or in one transaction, undo as one step.
5. **Change listeners.** The Yjs `update` event clears the snapshot cache and calls every `onChange`
   listener. The editor's listener marks the song dirty for automatic versions (`versions.markDirty()`),
   checks "apply to matching bars", schedules a sound re-render (`scheduleStudio`), clamps the cursor,
   and schedules a redraw.
6. **Render.** `render()` (40 ms debounce) turns `store.snap()` into alphaTex (`songToTex`) and hands it to
   alphaTab only if it changed. When alphaTab finishes, `drawOverlay()` draws the selection, bandmates'
   cursors, the bar timing tags and your cursor on top of the tab.
7. **Sending.** The same `update` event reaches `SyncProvider`, which queues the update, writes a copy to
   IndexedDB (`pending.ts`) and flushes it to `POST /api/sync` about 300 ms later. The status shows
   "Saving…".
8. **Server acknowledgement.** When the server answers OK, the edit leaves the in-flight list and the
   device copy is updated. Only when nothing is waiting does the status switch to "Saved". If the request
   fails, the edit goes back in the queue, the status says "Offline – will retry", and it is retried; a
   reload replays whatever was still on the device.
9. **Everyone else.** Each bandmate's `SyncProvider` polls `/api/sync` about once a second, applies new
   updates with origin `'remote'` (not undoable for them, and not sent back), runs `SongStore.repair()`
   to clean up any simultaneous-edit duplicates, and their editor redraws from step 5.

## Versions

`Versions` (`src/versions.ts`) is created by the editor with a small host object: the song id, how to read
and replace the song, how to show a preview, and the banner element. It owns the auto-save timer, so
`destroy()` must be called when the song closes (the editor does this in its own `destroy()`). Restoring
always saves a safety copy first and leaves the song untouched if that fails (`src/restore.ts`, tested in
`tests/restore.test.ts`).

## Tests

`npx tsc --noEmit -p .`, `npm test` (Vitest, `tests/`) and `npm run build`. Most tests run in Node; the
dialog tests use a small browser stand-in (happy-dom). For a full local app: `npm run build && npm run dev:server`.

## Recorded guitar and bass

Live playback of electric guitars plays real recorded DI samples: `src/hq/` (`takes.ts` -> `sampler.ts` in `synth.worker.ts`;
timing in `schedule.ts`, note reading in `events.ts`). The files are in `public/hq/samples/<set>/`, built by
`scripts/prepare-hq-samples.mjs` (CC0 Karoryfer samples, see `CREDITS.txt` there). `chain.ts` is only used by the Audio -> tab
benchmark (`scripts/bench/`), and `loudness.ts` by the tone lab.
