import { midi, type Settings, type model } from '@coderline/alphatab';
import type { TrackKind } from './model';

type Part = { id: string; kind: TrackKind };
type Hit = { at: number; length: number; part: Part; key: number; velocity: number };

/** A lightweight guide for the first Play while the sampled tracks render.
 * Use the same MIDI timeline (including repeats and tempo changes) as the export. */
export function guideEvents(score: model.Score, settings: Settings, parts: Part[]) {
  const file = new midi.MidiFile();
  new midi.MidiFileGenerator(score, settings, new midi.AlphaSynthMidiFileHandler(file)).generate();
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

export class PlaybackGuide {
  private buses = new Map<string, GainNode>();
  private timer = 0;
  private origin = 0;
  private rate = 1;
  private next = 0;
  constructor(private ctx: AudioContext, private master: GainNode,
    private timeline: ReturnType<typeof guideEvents>, private levels: Map<string, number>,
    private update: (seconds: number) => void) {}

  get position() { return Math.max(0, (this.ctx.currentTime - this.origin) * this.rate); }
  setLevel(id: string, level: number) {
    this.buses.get(id)?.gain.setTargetAtTime(level, this.ctx.currentTime, 0.01);
  }
  stop() {
    clearInterval(this.timer);
    for (const bus of this.buses.values()) bus.disconnect();
    this.buses.clear();
  }
  start(seconds: number, rate: number) {
    this.stop();
    this.rate = rate;
    this.origin = this.ctx.currentTime - seconds / rate;
    this.next = 0;
    const { hits, duration } = this.timeline;
    while (this.next < hits.length && hits[this.next].at < seconds - 0.01) this.next++;
    const schedule = () => {
      const now = this.position;
      while (this.next < hits.length && hits[this.next].at <= now + 0.35 * rate) {
        const hit = hits[this.next++];
        if (hit.at >= now - 0.05) this.sound(hit);
      }
    };
    schedule();
    this.timer = window.setInterval(() => {
      if (this.ctx.state === 'closed') return this.stop();
      schedule();
      const seconds = this.position;
      if (seconds >= duration) this.stop();
      this.update(seconds);
    }, 30);
  }

  private sound({ at, length, part, key, velocity }: Hit) {
    const ctx = this.ctx;
    let bus = this.buses.get(part.id);
    if (!bus) {
      bus = ctx.createGain();
      bus.gain.value = this.levels.get(part.id) ?? 1;
      bus.connect(this.master);
      this.buses.set(part.id, bus);
    }
    const t = Math.max(ctx.currentTime, this.origin + at / this.rate);
    const percussion = part.kind === 'drums';
    const kick = percussion && key <= 36;
    const end = t + (kick ? 0.15 : percussion ? 0.075 : Math.max(0.035, Math.min(2, length / this.rate)));
    const source = ctx.createOscillator(), envelope = ctx.createGain();
    source.type = kick ? 'sine' : percussion ? 'square' : 'triangle';
    source.frequency.value = percussion ? (kick ? 135 : key < 41 ? 200 : 3200) : 440 * 2 ** ((key - 69) / 12);
    if (percussion) source.frequency.exponentialRampToValueAtTime(kick ? 45 : key < 41 ? 110 : 2200, end);
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime((percussion && !kick ? 0.036 : 0.16) * velocity / 127, t + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(envelope).connect(bus);
    source.start(t);
    source.stop(end);
  }
}
