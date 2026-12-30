



import { audioReady, releaseAudio, unlockAudio } from '../audiounlock';

export const TUNES: Record<string, any> = {
  chill: {
    bpm: 80,
    swing: 0.16,
    chords: [
      { root: 40, notes: [52, 59, 62, 67] },
      { root: 36, notes: [52, 55, 59, 64] },
      { root: 43, notes: [50, 59, 62, 67] },
      { root: 38, notes: [50, 57, 62, 66] },
    ],
    tune: [71, null, 74, 71, 67, null, null, 64, 67, null, 69, 71, 69, null, 66, null],
  },
  battle: {
    bpm: 148,
    swing: 0,
    chords: [
      { root: 40, notes: [52, 59, 64, 67] },
      { root: 43, notes: [55, 62, 67, 71] },
      { root: 45, notes: [57, 64, 69, 72] },
      { root: 36, notes: [48, 55, 60, 64] },
    ],
    tune: [76, null, 74, 71, 74, null, 71, null, 72, 71, 69, null, 67, 69, 71, null],
  },
};

export const hz = (e?: any) => 440 * 2 ** ((e - 69) / 12);

export const AHEAD = 0.35;

export function notesAt(e?: any, t?: any, o?: any) {
  let a = TUNES[o],
    n = Math.floor(e / 16) % 4,
    r = e % 16,
    i = a.chords[n],
    s: any = [],
    f = 60 / a.bpm,
    l = o === 'battle',
    d: Record<string, number> = { guitar: 0, bass: 0, drums: 0, vocals: 0 },
    h = (u?: any) => 1 / Math.sqrt(Math.max(1, t.filter((b: any) => b.part === u).length));
  for (let u of t) {
    let b = d[u.part]++,
      m = h(u.part),
      g = [0, -0.5, 0.5, -0.3, 0.3][b % 5],
      x = (M?: any, v?: any, y?: any, T?: any) => s.push({ kind: M, midi: v, len: y, vol: T * m, pan: g });
    if (u.part === 'drums') {
      if (b % 2) {
        if (r % 4 === 2) {
          x('hat', 0, 0.05, 0.5);
        }
        if (r === 14 || (r === 7 && n % 2)) {
          x('snare', 0, 0.1, 0.3);
        }
        continue;
      }
      let M = u.g === 'doom' || (u.g === 'beat' && l && n === 3),
        v = u.g === 'thrash' || u.g === 'black';
      if (l ? (M ? r === 0 || r === 10 : v ? r % 2 === 0 : [0, 3, 6, 8, 11].includes(r)) : [0, 7, 10].includes(r)) {
        x('kick', 0, 0.3, 1);
      }
      if (M ? r === 8 : r === 4 || r === 12) {
        x('snare', 0, 0.2, l ? 0.9 : 0.6);
      }
      if (r % (u.g === 'prog' ? 3 : 2) === 0) {
        x('hat', 0, 0.05, r % 4 ? 0.35 : 0.55);
      }
    } else if (u.part === 'bass') {
      let M = b % 2 ? 12 : 0;
      if (l ? r % 2 === 0 : u.g === 'nu' ? [0, 3, 6, 10, 14].includes(r) : [0, 6, 10].includes(r)) {
        x('bass', i.root + M + (u.g === 'nu' && r === 14 ? 12 : !l && r === 10 ? 7 : 0), f * (l ? 0.4 : 1.1), 0.9);
      }
    } else if (u.part === 'guitar') {
      if (l) {
        if (b % 2) {
          if (r % 4 === 0) {
            x('pluck', i.notes[(r / 4 + 1) % 4] + 12, f * 0.8, 0.6);
          }
        } else {
          if (u.g === 'black' || u.g === 'thrash' || [0, 2, 3, 6, 8, 10, 11, 14].includes(r)) {
            x('fuzz', i.root + (u.g === 'beat' ? -2 : 0), r === 14 ? f : f * 0.3, 0.8);
          }
        }
      } else if (u.g === 'doom') {
        if (r === 0) {
          x('fuzz', i.root, f * 3.6, 0.5);
        }
      } else if (u.g === 'black') x('pluck', i.notes[3] + (b % 2 ? 12 : 0), 0.12, 0.3);
      else if (u.g === 'hard' || u.g === 'beat' || u.g === 'thrash') {
        if ([0, 6, 8].includes(r)) {
          x('fuzz', i.root + 12, f * 0.7, 0.3);
        }
      } else if (u.g === 'emo') {
        if (r % 2 === 0 || r === 5) {
          x('pluck', i.notes[[0, 2, 3, 1, 2, 3, 0, 2][r >> 1]] + 12, f * 1.2, 0.5);
        }
      } else if (u.g === 'prog') {
        if (e % 3 === 0) {
          x('pluck', i.notes[(e / 3) % 4] + 12 * (e % 2), f * 0.8, 0.5);
        }
      } else if (b % 2) {
        if (r % 8 === 4) for (let M of i.notes.slice(1)) x('pluck', M + 12, f * 0.5, 0.25);
      } else {
        if (r % 2 === 0) {
          x('pluck', i.notes[[0, 1, 2, 3, 2, 1, 3, 2][r >> 1]], f * 1.6, 0.6);
        }
      }
    } else if (r % 4 === 0) {
      let M = a.tune[n * 4 + r / 4];
      if (M !== null) {
        x('ooh', M - (b % 2 ? 5 : 0) - (u.g === 'doom' || u.g === 'beat' ? 12 : 0), f * 1.7, 0.55);
      }
    }
  }
  return s;
}

export class FarmMusic {
  constructor(t?: any, o?: any) {
    this.who = t;
    this.onChange = o;
  }
  who: any;
  onChange: any;
  on = false;
  mood = 'chill';
  ctx: any = null;
  out: any;
  echo: any;
  noise: any;
  shape: any;
  timer: any;
  step = 0;
  at = 0;
  async toggle() {
    if (this.on) {
      this.stop();
    } else {
      await this.start();
    }
  }
  async start() {
    let t;
    try {
      this.ctx ??= this.build();
      t = unlockAudio(this.ctx);
    } catch {
      this.onChange();
      return;
    }
    this.on = true;
    this.onChange();
    let o = await audioReady(this.ctx, t);
    if (this.on) {
      if (!o) {
        this.stop();
        return;
      }
      this.run();
    }
  }
  run() {
    let t = this.ctx;
    clearInterval(this.timer);
    this.at = t!.currentTime + 0.08;
    this.step = 0;
    this.out.gain.cancelScheduledValues(t!.currentTime);
    this.out.gain.setTargetAtTime(0.5, t!.currentTime, 0.05);
    this.timer = setInterval(() => this.pump(), 90);
    this.pump();
  }
  stop() {
    this.on = false;
    this.hush();
    this.onChange();
  }
  hush() {
    clearInterval(this.timer);
    this.timer = undefined;
    let t = this.ctx;
    if (t) {
      this.out.gain.cancelScheduledValues(t.currentTime);
      this.out.gain.setTargetAtTime(0, t.currentTime, 0.05);
      setTimeout(() => {
        if (!this.timer) {
          releaseAudio(t);
        }
      }, 400);
    }
  }
  hidden(t?: any) {
    if (!this.on || !this.ctx) return;
    if (t) {
      this.hush();
      return;
    }
    let o = this.ctx;
    audioReady(o, o.resume()).then((a) => {
      if (this.on) {
        if (a) {
          this.run();
        } else {
          this.stop();
        }
      }
    });
  }
  close() {
    this.on = false;
    clearInterval(this.timer);
    this.timer = undefined;
    let t = this.ctx;
    this.ctx = null;
    if (t) {
      releaseAudio(t);
      t.close().catch(() => {});
    }
  }
  build() {
    let t = window.AudioContext ?? (window as any).webkitAudioContext,
      o = new t();
    this.out = o.createGain();
    this.out.gain.value = 0;
    let a = o.createDynamicsCompressor();
    a.threshold.value = -14;
    a.ratio.value = 8;
    this.out.connect(a).connect(o.destination);
    this.echo = o.createGain();
    this.echo.gain.value = 0.22;
    let n = o.createDelay(1),
      r = o.createGain(),
      i = o.createBiquadFilter();
    n.delayTime.value = 0.27;
    r.gain.value = 0.34;
    i.frequency.value = 2400;
    this.echo.connect(n).connect(i).connect(this.out);
    i.connect(r).connect(n);
    this.noise = o.createBuffer(1, o.sampleRate / 2, o.sampleRate);
    let s = this.noise.getChannelData(0);
    for (let u = 0; u < s.length; u++) s[u] = Math.random() * 2 - 1;
    this.shape = o.createWaveShaper();
    let f = new Float32Array(1024);
    for (let u = 0; u < 1024; u++) f[u] = Math.tanh((u / 511.5 - 1) * 9);
    this.shape.curve = f;
    let l = o.createBiquadFilter(),
      d = o.createBiquadFilter(),
      h = o.createGain();
    l.type = 'lowpass';
    l.frequency.value = 3100;
    d.type = 'highpass';
    d.frequency.value = 85;
    h.gain.value = 0.2;
    this.shape.connect(l).connect(d).connect(h).connect(this.out);
    return o;
  }
  pump() {
    let t = this.ctx;
    if (!t) return;
    if (this.at < t.currentTime - 0.5) {
      this.at = t.currentTime + 0.05;
    }
    let o = this.who(),
      a = TUNES[this.mood],
      n = 15 / a.bpm;
    for (; this.at < t.currentTime + AHEAD;) {
      let r = Math.max(t.currentTime, this.at + (this.step % 2 ? a.swing * n : 0));
      for (let i of notesAt(this.step, o, this.mood)) this.play(i, r);
      this.at += n;
      this.step = (this.step + 1) % 192;
    }
  }
  play(t?: any, o?: any) {
    let a = this.ctx,
      n = a!.createGain(),
      r = a!.createStereoPanner?.(),
      i = hz(t.midi),
      s = o + t.len,
      f = (u?: any, b?: any) => {
        if (r) {
          r.pan.value = t.pan;
          u.connect(r);
          r.connect(this.out);
          if (b) {
            r.connect(this.echo);
          }
        } else {
          u.connect(this.out);
          if (b) {
            u.connect(this.echo);
          }
        }
      },
      l = (u?: any, b?: any, m?: any, g?: any, x = 0) => {
        let M = a!.createOscillator();
        M.type = u;
        M.frequency.value = b;
        M.detune.value = x;
        M.connect(m);
        M.start(o);
        M.stop(g);
        return M;
      },
      d = (u?: any, b?: any, m = 0.004) => {
        n.gain.setValueAtTime(0.0001, o);
        n.gain.exponentialRampToValueAtTime(Math.max(0.001, u), o + m);
        n.gain.exponentialRampToValueAtTime(0.0001, o + b);
      },
      h = (u?: any, b?: any, m?: any) => {
        let g = a!.createBufferSource(),
          x = a!.createBiquadFilter();
        g.buffer = this.noise;
        x.type = u;
        x.frequency.value = b;
        g.connect(x).connect(n);
        g.start(o, Math.random() * 0.2, m);
      };
    if (t.kind === 'kick') {
      d(t.vol * 0.95, 0.26, 0.002);
      l('sine', 120, n, o + 0.3).frequency.exponentialRampToValueAtTime(44, o + 0.1);
      f(n, false);
    } else if (t.kind === 'snare') {
      d(t.vol * 0.55, 0.17, 0.002);
      h('bandpass', 1900, 0.2);
      l('triangle', 190, n, o + 0.1);
      f(n, true);
    } else if (t.kind === 'hat') {
      d(t.vol * 0.28, 0.05, 0.001);
      h('highpass', 7500, 0.06);
      f(n, false);
    } else if (t.kind === 'bass') {
      let u = a!.createBiquadFilter();
      u.frequency.value = 620;
      d(t.vol * 0.6, t.len, 0.008);
      l('triangle', i, u, s);
      l('sawtooth', i, u, s, 4);
      u.connect(n);
      f(n, false);
    } else if (t.kind === 'pluck') {
      let u = a!.createBiquadFilter();
      u.frequency.setValueAtTime(3400, o);
      u.frequency.exponentialRampToValueAtTime(700, o + Math.min(0.5, t.len));
      d(t.vol * 0.3, t.len);
      l('triangle', i, u, s);
      l('sawtooth', i, u, s, 6);
      u.connect(n);
      f(n, true);
    } else if (t.kind === 'fuzz') {
      n.gain.setValueAtTime(0.0001, o);
      n.gain.linearRampToValueAtTime(t.vol * 0.5, o + 0.004);
      n.gain.setValueAtTime(t.vol * 0.5, Math.max(o + 0.01, s - 0.03));
      n.gain.linearRampToValueAtTime(0.0001, s);
      for (let [u, b] of [
        [1, -5],
        [1.4983, 4],
        [2, 0],
      ] as any[])
        l('sawtooth', i * u, n, s + 0.01, b);
      n.connect(this.shape);
    } else {
      n.gain.setValueAtTime(0.0001, o);
      n.gain.linearRampToValueAtTime(t.vol * 0.34, o + 0.09);
      n.gain.setValueAtTime(t.vol * 0.34, Math.max(o + 0.1, s - 0.2));
      n.gain.linearRampToValueAtTime(0.0001, s);
      let u = a!.createOscillator(),
        b = a!.createGain();
      u.frequency.value = 5.2;
      b.gain.value = 9;
      u.connect(b);
      u.start(o);
      u.stop(s);
      for (let [m, g] of [
        [430, 1],
        [860, 0.6],
      ] as any[]) {
        let x = a!.createBiquadFilter(),
          M = a!.createGain();
        x.type = 'bandpass';
        x.frequency.value = m;
        x.Q.value = 4;
        M.gain.value = g * 2;
        x.connect(M).connect(n);
        for (let v of [-7, 7]) b.connect(l('sawtooth', i / 2, x, s, v).detune);
      }
      f(n, true);
    }
  }
}
