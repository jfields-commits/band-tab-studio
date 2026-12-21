# Band Tab Studio

A private web app for writing, playing back and co-editing your band's original tabs in real time.

## Setup on Netlify (one time)

1. In Netlify, open the **band-tab-studio** project → **Project configuration → Environment variables**, and add:
   - `BAND_PASSCODE`: the passcode you and your bandmates type to get in
   - `SESSION_SECRET`: any long random text (30+ characters). Changing it signs everyone out.
2. Under **Project configuration → Access & security → Visitor access**, turn off the Netlify team login protection so bandmates only see the band passcode screen.
3. Deploy (or trigger a new deploy after setting the variables).
4. Share the site link and passcode with the band. Each person types their name once.

## Features

- **Songs:** create, rename, duplicate and delete. Everything autosaves.
- **Tracks:** guitar (6, 7 and 8 string), bass (4 and 5 string) and drums. Tunings include E standard, Drop D, Eb, D standard, Drop C#, Drop C, DADGAD, Open G, Open D and custom, plus capo.
- **Editor:** click a string or use the arrow keys, then type fret numbers. Durations, dots, tuplets, rests and ties. Bends, slides, hammer-ons/pull-offs, vibrato, palm mute, let ring, dead/ghost notes, harmonics, tapping, slap/pop, accents, dynamics, tremolo picking, text, repeats, alternate endings, time signature and tempo changes, and section markers.
- **Notation tools palette:** opens when you click the tab. It has search, and every tool shows its shortcut on hover. Pin it to the side with 📌.
- **Clipboard:** select beats or whole bars (Shift + arrows, drag, or Ctrl+A) to copy, cut, paste, paste as new bars, or duplicate. Paste works across tracks and songs.
- **Undo/redo** only affects your own edits.
- **Live co-editing:** everyone's edits appear within about 1–2 seconds. Avatars and colored boxes show who is on which bar.
- **Playback:** play from any beat, 25–150% speed, loop a selection, metronome, count-in, and per-track mute/solo/volume.
- **Tone:** each guitar/bass track gets an amp choice (clean, crunch, high gain, bass clean/drive). A master rack has drive, 3-band EQ, presence, reverb and volume.
- **Audio → tab:** upload a WAV/MP3 or record from the mic. Notes are detected in the browser with Spotify's Basic Pitch, snapped to the tempo grid, placed on playable frets for the track's tuning, and can be previewed and inserted.
- **Versions:** saved automatically every 10 minutes of editing, or manually with a label. Preview any version and restore it.
- **Export:** Guitar Pro (.gp), MIDI, and print/PDF.

## How sync works

Netlify Functions can't keep websockets open, so each browser sends its edits (as Yjs CRDT updates) to `/api/sync`. Each edit is stored as its own small Netlify Blob, and every browser checks for new edits about once a second. It checks less often when nobody is active or the tab is hidden. Old edits are merged into one snapshot now and then. Because Yjs merges edits automatically, two people can edit at the same time without overwriting each other.

## Known limitations

- The browser synth mixes all tracks into one output, so the master rack effects apply to the whole mix. The per-track sound comes from the amp choice.
- Audio → tab works best on clean, single-note riffs recorded on their own. Chords and heavy distortion need cleanup afterwards. Set the tempo to match the recording.
- If two people change the same beat at the exact same moment, one of the two changes wins for that beat.
- Bars aren't automatically checked for the right number of beats, so a bar can be over- or under-filled.
- Deleting a song can't be undone. Versions are kept per song.

## Development

```
npm install
npm run build     # builds to dist/
npm run typecheck
```

The functions live in `netlify/functions` (auth, songs, sync, versions) and use Netlify Blobs for storage. The front end is Vite + TypeScript, with alphaTab (MPL-2.0) for notation and playback and Yjs for collaboration.

## Bugs, features, and ideas

Use the [GitHub issue forms](https://github.com/jfields-commits/band-tab-studio/issues/new/choose) to report a bug, request a feature, or start a brainstorm. See the [GitHub intake guide](docs/github-intake.md) for how to turn an issue into a Spec Kit task.

## HQ audio render

The song menu and each library row have a 🎧 HQ render option. It renders the tab offline in studio quality, uploads an MP3 so any bandmate can listen, and keeps the last 3 renders per song. Details are in `ARCHITECTURE.md`. Guitar and bass are real recorded DI samples (CC0, Karoryfer); credits: `public/hq/samples/CREDITS.txt`. To rebuild the sample sets: `node scripts/prepare-hq-samples.mjs --guitars <clone of karoryfer.black-and-green-guitars> --basses <clone of karoryfer.black-and-blue-basses>` (see the header of that script; never clone the big repos fully).
