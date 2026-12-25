import { describe, it, expect } from 'vitest';
import { audioReady, unlockAudio, silentWavUri, watchAudioContext } from '../src/audiounlock';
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

describe('sharing the sound with other apps', () => {
  const fake = (o: any = {}) => { let base = Date.now(); return { state: 'running', frozen: false, get currentTime(): number { return this.frozen ? 1 : (Date.now() - base) / 1000; }, async resume() { this.state = 'running'; }, async suspend() { this.state = 'suspended'; }, ...o }; };
  it('is ready when the clock moves', async () => { expect(await audioReady(fake())).toBe(true); });
  it('restarts a context that says running but stands still', async () => {
    const ctx = fake(); ctx.frozen = true; ctx.suspend = async () => { ctx.frozen = false; };
    expect(await audioReady(ctx)).toBe(true);
  });
  it('gives up, instead of hanging, when resume never answers', async () => {
    const ctx = fake({ state: 'interrupted', resume: () => new Promise(() => {}), suspend: () => new Promise(() => {}) });
    expect(await audioReady(ctx, ctx.resume(), 60)).toBe(false);
  });
  it('reports an interruption only while the song plays', () => {
    let on: any, playing = false, n = 0;
    const win: any = { document: { addEventListener() {}, removeEventListener() {} }, addEventListener() {}, removeEventListener() {} };
    const ctx: any = fake({ addEventListener: (_: string, f: any) => { on = f; } });
    watchAudioContext(ctx, () => playing, () => n++, win);
    ctx.state = 'interrupted'; on(); expect(n).toBe(0);
    playing = true; on(); expect(n).toBe(1);
    ctx.state = 'running'; on(); expect(n).toBe(1);
  });
});
