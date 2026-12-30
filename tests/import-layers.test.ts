import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { scoreToSnap } from '../src/importers';
import { songToTex } from '../src/tex';

const parse = (tex: string) => alphaTab.importer.ScoreLoader.loadAlphaTex(tex, new alphaTab.Settings());

describe('imported parts', () => {
  it('keeps notes when a part continues in the second voice', () => {
    const score = parse('0.6.1 | r.1');
    const later = parse('r.1 | 5.5.1');
    score.tracks[0].staves[0].bars[1].addVoice(later.tracks[0].staves[0].bars[1].voices[0]);
    const { song } = scoreToSnap(score, 'test');
    expect(song.tracks).toHaveLength(1);
    expect(song.tracks[0].bars[1][0].notes[0].f).toBe(5);
  });
  it('preserves independent rhythms without flattening or dropping notes', () => {
    const score = parse('0.6.1 | r.1');
    const overlay = parse('2.5.2 3.5.2');
    score.tracks[0].staves[0].bars[0].addVoice(overlay.tracks[0].staves[0].bars[0].voices[0]);
    const { song, skipped } = scoreToSnap(score, 'test');
    expect(song.tracks).toHaveLength(2);
    expect(song.tracks[1].bars[1][0].rest).toBe(true);
    expect(skipped[0]).toContain('voices');
    const again = parse(songToTex(song));
    expect(again.tracks[1].staves[0].bars[0].voices[0].beats.map(b => b.playbackDuration)).toEqual([1920, 1920]);
  });
  it('preserves a dynamic on the first beat of each bar', () => {
    const { song } = scoreToSnap(parse('0.6.1 {dy p} | 0.6.1 {dy ff}'), 'test');
    expect(song.tracks[0].bars.map(bar => bar[0].dyn)).toEqual(['p', 'ff']);
  });
  it('flags complete duplicates but leaves both tracks enabled', () => {
    const { song, skipped } = scoreToSnap(parse('\\track "A" 2.5.1 | r.1 \\track "B" 2.5.1 | r.1'), 'test');
    expect(song.tracks).toHaveLength(2);
    expect(skipped.join(' ')).toContain('identical parts');
  });
});
