import { midi, type Settings, type model } from '@coderline/alphatab';
import type { TrackKind } from './model';

type Part = { id: string; kind: TrackKind };
type Hit = { at: number; length: number; part: Part; key: number; velocity: number };

/** The song's notes on the MIDI timeline the player follows (repeats and tempo changes played out), and how long it runs.
 * This used to drive a stand-in preview sound while the real tracks rendered; nothing plays from it any more. */
export function guideEvents(score: model.Score, settings: Settings, parts: Part[], shared?: midi.MidiFile) {
  let file = shared;
  if (!file) {
    file = new midi.MidiFile();
    new midi.MidiFileGenerator(score, settings, new midi.AlphaSynthMidiFileHandler(file)).generate();
  }
  const hits: Hit[] = [];
  const active = new Map<string, Hit>();
  let tempo = 500000, last = 0, time = 0;
  for (const event of [...file.events].sort((a, b) => a.tick - b.tick)) {
    time += (event.tick - last) * tempo / ((file.division || 960) * 1e6);
    last = event.tick;
    if (event instanceof midi.TempoChangeEvent) tempo = event.microSecondsPerQuarterNote;
    if (!(event instanceof midi.NoteOnEvent || event instanceof midi.NoteOffEvent)) continue;
    const part = parts[event.track];
    if (!part) continue;
    const id = [event.track, event.channel, event.noteKey].join('/');
    const prior = active.get(id);
    if (prior) prior.length = time - prior.at;
    active.delete(id);
    if (event instanceof midi.NoteOnEvent && event.noteVelocity > 0) {
      const hit = { at: time, length: 0.4, part, key: event.noteKey, velocity: event.noteVelocity };
      hits.push(hit);
      active.set(id, hit);
    }
  }
  return { hits, duration: time };
}
