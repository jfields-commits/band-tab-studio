import { describe, expect, it } from 'vitest';
import { importAccept } from '../src/import-accept';

describe('import file picker', () => {
  it.each([
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)', 5],
    ['iPad (desktop mode)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5],
  ])('shows every file on %s', (_n, userAgent, maxTouchPoints) => expect(importAccept({ userAgent, maxTouchPoints })).toBe(''));
  it.each([
    ['Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0],
    ['Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0],
  ])('filters to tab files on %s', (_n, userAgent, maxTouchPoints) => expect(importAccept({ userAgent, maxTouchPoints })).toContain('.gp,'));
});
