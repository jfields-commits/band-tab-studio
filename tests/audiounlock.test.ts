import { describe, it, expect } from 'vitest';
import { unlockAudio, silentWavUri } from '../src/audiounlock';
import { keypadOpen, saveKeypadOpen, KEYPAD_KEY } from '../src/keypadpref';

const mem = (init: Record<string, string> = {}) => { const m = { ...init }; return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; }, m }; };

describe('iOS audio unlock', () => {
  it('sets the playback audio session and resumes synchronously', () => {
    const calls: string[] = [];
    const ctx = { state: 'suspended', resume: () => { calls.push('resume'); return Promise.resolve(); } };
    const nav: any = { audioSession: { type: 'auto' } };
    const doc: any = { createElement: () => ({ setAttribute() {}, play: () => { calls.push('audio'); return Promise.resolve(); } }) };
    void unlockAudio(ctx, { nav, doc });
    expect(nav.audioSession.type).toBe('playback');
    expect(calls).toEqual(['resume', 'audio']); // both happened before any await
  });
  it('works without audioSession and does not resume a running context', () => {
    let n = 0;
    const ctx = { state: 'running', resume: () => { n++; return Promise.resolve(); } };
    void unlockAudio(ctx, { nav: {}, doc: undefined as any });
    expect(n).toBe(0);
  });
  it('builds a wav data uri', () => expect(silentWavUri().startsWith('data:audio/wav;base64,UklGR')).toBe(true));
});

describe('phone keypad preference', () => {
  it('is hidden by default and ignores the old key', () => {
    expect(keypadOpen(mem())).toBe(false);
    expect(keypadOpen(mem({ 'bts-keypad': 'on' }))).toBe(false);
  });
  it('remembers the choice', () => {
    const s = mem(); saveKeypadOpen(true, s);
    expect(s.m[KEYPAD_KEY]).toBe('on'); expect(keypadOpen(s)).toBe(true);
    saveKeypadOpen(false, s); expect(keypadOpen(s)).toBe(false);
  });
});
