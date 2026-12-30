import { describe, expect, it } from 'vitest';
import { connectPicks, pmOnsets, type NoteEvent } from '../src/hq/schedule';
import { PLAY_PM, schedulePlayPm } from '../src/playchain';

const chord = (id: number, time: number, dur = 0.18): NoteEvent[] => [
  { chord: id, t: time, dur, string: 5, pitch: 45, fret: 2, vel: 0.8, pm: true },
  { chord: id, t: time, dur, string: 6, pitch: 38, fret: 0, vel: 0.8, pm: true },
];

function recordParam() {
  const steps: { value: number; time: number; tau?: number }[] = [];
  const param = {
    cancelScheduledValues() {},
    setValueAtTime(value: number, time: number) { steps.push({ value, time }); },
    setTargetAtTime(value: number, time: number, tau: number) { steps.push({ value, time, tau }); },
  } as unknown as AudioParam;
  return { steps, param };
}

describe('connected palm-muted chord playback', () => {
  it('keeps a bright pick and holds the gain between chords until the last stroke', () => {
    const notes = connectPicks([...chord(0, 0), ...chord(1, 0.18), ...chord(2, 0.36)]);
    expect(notes.map(note => !!note.connectedPick)).toEqual([true, true, true, true, false, false]);
    const onsets = pmOnsets(notes);
    expect(onsets.map(event => event.n)).toEqual([2, 2, 2]);
    expect(onsets[0].fret).toBe(0);
    const filter = recordParam(), gain = recordParam();
    schedulePlayPm(filter.param, gain.param, onsets, 0, 0);
    expect(filter.steps[1].value).toBeGreaterThan(7000);
    expect(gain.steps.find(step => step.time > 0 && step.time < 0.1)?.value).toBeGreaterThan(0.8);
    const gates = gain.steps.filter(step => step.value === PLAY_PM.gateFloor);
    expect(gates).toHaveLength(1);
    expect(gates[0].time).toBeGreaterThan(notes[4].t);
  });

  it.each<Partial<NoteEvent>>([{ dead: true }, { stacc: true }, { pm: false }])(
    'keeps a chord stroke separate when the next stroke includes %o',
    (articulation) => {
      const next = chord(1, 0.18);
      Object.assign(next[1], articulation);
      const notes = connectPicks([...chord(0, 0), ...next, ...chord(2, 0.36)]);
      expect(notes.every(note => !note.connectedPick)).toBe(true);
    },
  );

  it('keeps the ordinary chug release before a written rest', () => {
    const onsets = pmOnsets(connectPicks([...chord(0, 0, 0.10), ...chord(1, 0.18)]));
    expect(onsets.every(event => !event.connectedPick)).toBe(true);
    const gain = recordParam();
    schedulePlayPm(recordParam().param, gain.param, onsets, 0, 0);
    expect(gain.steps.find(step => step.value === PLAY_PM.gateFloor)?.time).toBeLessThan(0.18);
  });
});
