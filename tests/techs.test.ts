import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { type Manifest, SampleBank, requiredEntries, planNote, loadInstrument, renderSampleTake, trimLead, type PlayedNote, bankPayload, bankFromPayload } from '../src/hq/sampler';
import { type NoteEvent } from '../src/hq/schedule';

const dir = 'public/hq/samples/guitar-dist/';
const manifest: Manifest = JSON.parse(readFileSync(dir+'techs1/manifest.json','utf8'));
const bank = new SampleBank(manifest);
const note = (pitch: number, string: number, pm: boolean, i = 0): NoteEvent =>
  ({ string, pitch, pm, t:i*0.2, dur:0.19, vel:0.8, chord:i, fret:0, connectedPick:true });

it('uses the correct string for unisons and recorded mutes for connected picks', () => {
  for (const string of [4,5,6]) for (const pm of [true,false]) {
    const entries = requiredEntries(bank,[note(52,string,pm)]);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every(e=>e.string===string && e.keycenter===52 && e.articulation===(pm?'palm':'sustain'))).toBe(true);
  }
  expect(planNote(bank,note(35,7,true),0.8)?.key).toBe(40);
});

it('keeps two distinct D3 sustains without the flat fifth-string attack in Drop B', () => {
  const takes = bank.forString(5).rrList('sustain', 50, 'mf');
  const openD = bank.forString(4).rrList('sustain', 50, 'mf')[1];
  expect(takes.map(e => e.rr)).toEqual([1, 2]);
  expect(takes[0].file).not.toBe(takes[1].file);
  expect(takes[1]).toEqual({ ...openD, string: 5 });
  expect(requiredEntries(bank, [note(50, 5, true)]).every(e => e.articulation === 'palm')).toBe(true);
});

it('validates every MP3 boundary and covers all six strings', () => {
  const files = new Map<string,Buffer>();
  for(const sample of manifest.samples){
    const [path, range] = sample.file.split('#');
    if (!files.has(path)) files.set(path,readFileSync(dir+path));
    const bytes = files.get(path)!;
    const [start,size] = range.split(':').map(Number);
    expect(start+size).toBeLessThanOrEqual(bytes.length);
    expect(bytes.toString('ascii',start,start+3)).toBe('ID3');
  }
  for(let s=1;s<=6;s++) for(const art of ['palm','sustain'] as const) expect(bank.forString(s).has(art)).toBe(true);
});

it('falls back to the original bank when the new pack cannot load',async()=>{
  const original = JSON.parse(readFileSync(dir+'manifest.json','utf8'));
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try {
    const b=await loadInstrument('guitar-dist',[note(40,6,true)],{
      json: async url=>url.includes('techs1/') ? manifest : original,
      pcm: async url=>{ if(url.includes('techs1/'))throw Error('unavailable');return new Float32Array([0.4]); },
    });
    expect(b.manifest).toBe(original);
    expect(b.data.size).toBeGreaterThan(0);
  } finally { warn.mockRestore(); }
});

it('layers the nearest FreePats DI under real mutes and sustains through a worker round trip', async () => {
  const notes = [note(36, 6, true), note(36, 6, false, 1), { ...note(36, 6, false, 2), dead: true }];
  const files: string[] = [];
  const layered = await loadInstrument('guitar-dist', notes, {
    json: async () => manifest,
    pcm: async url => {
      files.push(url);
      return url.includes('/fsbs1/') ? new Float32Array(24000).fill(0.1) : new Float32Array(1500).fill(0.1);
    },
  });
  expect(files.filter(f => f.includes('/fsbs1/'))).toEqual(['/hq/samples/guitar-dist/fsbs1/36.mp3']);
  const log: PlayedNote[] = [];
  const out = renderSampleTake(notes, bankFromPayload(bankPayload(layered)), {
    sr: 48000, length: 30000, seed: 1, loose: { base: 0, spread: 0 }, tuning: [62,57,53,48,43,36],
  }, log);
  expect(log.map(e => e.art)).toEqual(['palm', 'sustain', 'palm']);
  expect(log.map(e => e.layers.includes('fsbs1/36.mp3'))).toEqual([true, true, false]);
  expect(out[4800]).toBeGreaterThan(0);
  expect(out[14400]).toBeGreaterThan(out[4800]);
  expect(out[24000]).toBe(0);
});

it.skipIf(spawnSync('ffmpeg',['-version']).status!==0)('plays alternating real Drop B chugs after a worker round trip',()=>{
  const notes=Array.from({length:6},(_,i)=>note(35,6,true,i));
  const b=new SampleBank(manifest);
  for(const e of requiredEntries(b,notes)){
    const [path,range]=e.file.split('#'),[start,size]=range.split(':').map(Number);
    const pcm=spawnSync('ffmpeg',['-loglevel','error','-i','pipe:0','-f','f32le','-'],{input:readFileSync(dir+path).subarray(start,start+size)});
    expect(pcm.status).toBe(0);
    b.data.set(e.file,trimLead(new Float32Array(Uint8Array.from(pcm.stdout).buffer)));
  }
  const log:PlayedNote[]=[];
  const out=renderSampleTake(notes,bankFromPayload(bankPayload(b)),{sr:48000,length:72000,seed:1,loose:{base:0,spread:0},takeIndex:0,tuning:[61,56,52,47,42,35],pm:'punch'},log);
  expect(log.map(l=>l.rr)).toEqual([1,2,1,2,1,2]);
  expect(out.every(Number.isFinite)).toBe(true);
  for(let i=0;i<6;i++){
    const block=out.slice(i*9600,i*9600+7200);
    const rms=Math.sqrt(block.reduce((s,x)=>s+x*x,0)/block.length);
    expect(rms).toBeGreaterThan(0.01);
    expect(rms).toBeLessThan(0.2);
  }
});
