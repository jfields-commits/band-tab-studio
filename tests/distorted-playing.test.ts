import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { trackEvents } from '../src/hq/events';
import { connectPicks, pmOnsets, type NoteEvent } from '../src/hq/schedule';
import { SampleBank, requiredEntries, bankPayload, bankFromPayload, renderSampleTake, loadInstrument, type Manifest, type PlayedNote } from '../src/hq/sampler';
import { renderPlayTakes } from '../src/hq/takes';
import { blankSong } from '../src/seed';
import { songToTex } from '../src/tex';
import contacts from '../src/hq/legato.json';

const folder = 'public/hq/samples/guitar-dist/';
const manifest: Manifest = JSON.parse(readFileSync(folder + 'techs1/manifest.json', 'utf8'));
const note = (i: number, fields: Partial<NoteEvent> = {}): NoteEvent => ({
  string: 6, pitch: 46, fret: 8, pm: true, t: i * 0.18, dur: 0.18, chord: i, vel: 0.8, ...fields,
});
const opts = { sr: 48000, tuning: [62, 57, 53, 50, 45, 38], seed: 3, length: 96000, loose: { base: 0, spread: 0 } };
function fixture(notes: NoteEvent[], value = 0.12) {
  const bank = new SampleBank(manifest);
  for (const e of requiredEntries(bank, notes)) bank.data.set(e.file, new Float32Array(30000).fill(value));
  return bankFromPayload(bankPayload(bank));
}

describe('distorted sample playback', () => {
  it.each([true, false])('uses six distinct recorded attacks for a run (muted %s), with the same fret underneath', pm => {
    const notes = connectPicks(Array.from({length: 8}, (_, i) => note(i, {pm})));
    const b = fixture(notes);
    const log: PlayedNote[] = [];
    const out = renderSampleTake(notes, b, opts, log);
    const attacks = log.map(l => l.layers.at(-1));
    expect(new Set(attacks.slice(0, 6)).size).toBe(6);
    expect(log.every(l => l.key === 46 && l.art === (pm ? 'palm' : 'sustain'))).toBe(true);
    const afterSeek = renderSampleTake(notes, b, {...opts, skipBefore: 0.4});
    expect(afterSeek.slice(30000).every((v,i) => v === out[i + 30000])).toBe(true);
  });

  it('handles rest space separately from short stops and keeps grouped picks together', () => {
    const notes = connectPicks([note(0, {up: true}), note(0, {up: true, string: 5}), note(2), note(3, {stacc: true}), note(5, {dead: true})]);
    expect(notes.slice(0,3).map(e => e.pickUp)).toEqual([true, true, false]);
    expect(notes[0].restAfter).toBeCloseTo(0.18);
    expect(notes[1].restAfter).toBeCloseTo(0.18);
    expect(pmOnsets(notes).map(e => !!e.shortStop)).toEqual([false, false, true, true]);
    const b = fixture(notes);
    const out = renderSampleTake(notes, b, opts);
    expect(out[Math.round(0.212 * opts.sr)]).toBeGreaterThan(0);
    expect(out[Math.round(0.246 * opts.sr)]).toBe(0);
    expect(out[Math.round(0.675 * opts.sr)]).toBe(0);
  });

  it('keeps the additional body on open chugs and damps it progressively at higher frets', () => {
    const notes = [note(0, {pitch: 45})];
    const bank = fixture(notes, 0);
    bank.data.set('fsbs1/45.mp3', new Float32Array(24000).fill(0.2));
    const amplitudes = [0,4,8].map(fret => renderSampleTake([{...notes[0], fret}],bank,opts)[3600]);
    expect(amplitudes[0]).toBeGreaterThan(amplitudes[1]);
    expect(amplitudes[1]).toBeGreaterThan(amplitudes[2]);
    expect(amplitudes[2]).toBeGreaterThan(0);
  });

  it('uses Humanize for pick strength and timing without changing the score or the double offset', async () => {
    const events = connectPicks([note(0),note(1),note(2, {up: true}),note(3, {up: false})]);
    expect(events.map(e => e.pickUp)).toEqual([false,true,true,false]);
    const original = structuredClone(events);
    const bank = fixture(events);
    const run = async (human: number) => {
      const [out] = await renderPlayTakes({events, kind:'guitar', amp:'highgain', tuning:opts.tuning, takes:2, seedBase:0, seconds:1, sr:48000, human}, {
        load: async () => bank, take: async (ev,b,o) => {
          expect(o.loose!.base).toBe(o.takeIndex ? 0.012 : 0.003);
          expect(o.loose!.spread > 0).toBe(human > 0);
          expect(o.human).toBe(human);
          return renderSampleTake(ev,b,{...o,loose:opts.loose});
        },
      });
      return out;
    };
    const straight = await run(0), expressive = await run(1);
    expect(straight[3400]).toEqual(straight[3400 + 8640]);
    expect(expressive[3400]).not.toEqual(expressive[3400 + 8640]);
    expect(events).toEqual(original);
  });

  it('plays distinct real finger attacks for ascending and descending slurs, leaving slides alone', async () => {
    const song = blankSong();
    song.tracks[0].bars[0] = [4,5,4,7].map((f,i) => ({d:4, notes:[{s:5, f, h:i<2, sl:i===2?'legato':undefined}]}));
    const settings = new alphaTab.Settings();
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(songToTex(song),settings);
    const events = connectPicks(trackEvents(score,settings,0).events);
    expect(events.map(e=>e.finger)).toEqual([undefined,'hammer-on','pull-off',undefined]);
    const bank = await loadInstrument('guitar-dist',events,{
      json: async () => manifest, pcm: async url => new Float32Array(36000).fill(url.includes('legato1/') ? 0.2 : 0.05),
    });
    const log: PlayedNote[] = [];
    const rendered = renderSampleTake(events,bankFromPayload(bankPayload(bank)), {...opts,length:144000},log);
    const used = log.map(l=>l.layers.find(f=>f.includes('legato1/')));
    expect(used[0]).toBeUndefined();
    expect(contacts['hammer-on'].some(c=>c.file===used[1])).toBe(true);
    expect(contacts['pull-off'].some(c=>c.file===used[2])).toBe(true);
    expect(used[3]).toBeUndefined();
    expect(rendered.every(Number.isFinite)).toBe(true);
    const pack = readFileSync(folder+'legato1/contact.bin');
    for (const c of Object.values(contacts).flat()) {
      const [offset, length] = c.file.split('#')[1].split(':').map(Number);
      expect(pack.toString('ascii',offset,offset+3)).toBe('ID3');
      expect(offset+length).toBeLessThanOrEqual(pack.length);
    }
  });
});
