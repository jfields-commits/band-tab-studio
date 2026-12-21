import { expect, it } from 'vitest';
import { importer, Settings } from '@coderline/alphatab';
import { guideEvents } from '../src/guide';

it('keeps the guide in time with rests, chords and tempo changes', () => {
  const settings = new Settings();
  const source = new importer.AlphaTexImporter();
  source.initFromString(String.raw`\tempo 120 . (0.1 0.2) r 2.3 2.4 | \tempo 60 0.1 0.2 0.3 0.4`, settings);
  const part = { id: 'g', kind: 'guitar' as const };
  const { hits, duration } = guideEvents(source.readScore(), settings, [part]);
  expect(hits.map(h => h.at)).toEqual([0, 0, 1, 1.5, 2, 3, 4, 5]);
  expect(hits.every(h => h.part === part && h.length > 0)).toBe(true);
  expect(duration).toBeCloseTo(6);
});
