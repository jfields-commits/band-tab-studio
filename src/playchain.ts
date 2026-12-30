// The "heavy" part of the playback amp chain, for guitars played from the real recorded DI (hq/sampler.ts):
//   DI -> input high-pass -> trim -> [tightener: Tube-Screamer-style low cut, mid hump and soft clip] -> NAM amp -> cab
//      -> palm-mute low-pass + gain (gate) -> post EQ -> makeup
// Pure Web Audio nodes and plain data, no alphaTab, so the live engine (studio.ts), the offline tuning lab and the tests share it.

export type EqBand = [BiquadFilterType, number, number, number];

/** A Tube-Screamer-style pedal in front of the amp: low drive, high level; it cuts the flub and pushes the 700 Hz mids */
export interface TightenerDef {
  /** high-pass before the pedal, Hz (the amp's low end stays tight) */
  hp: number;
  /** low shelf (Hz, dB): less low-end mush into the first gain stage */
  low: [number, number];
  /** mid hump: [Hz, dB, Q] */
  hump: [number, number, number];
  /** gain into the soft clipper, dB (0 = the clipper is off) */
  driveDb: number;
  /** clipper hardness (tanh slope): 1 = gentle, 4 = hard */
  clip: number;
  /** level out of the pedal, dB */
  outDb: number;
  /** the pedal's own top end, Hz */
  lp: number;
}

export interface PlayVoicing {
  /** high-pass at the very input of the chain, Hz */
  inHp: number;
  /** DI level calibration into the amp, dB (added to the preset's gain and the tone's gain) */
  trimDb: number;
  ts?: TightenerDef;
  /** EQ after the cab and the Songsterr-matched voice, [type, Hz, dB, Q] */
  post: EqBand[];
  /** level compensation so a heavier tone does not jump out of the mix, dB (measured, see the notes in studio.ts) */
  makeupDb: number;
}

export const dbToLin = (db: number) => Math.pow(10, db / 20);

/** tanh soft clip, normalised so +-1 in gives +-1 out */
export function softClipCurve(k: number, n = 2049): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / norm; }
  return c;
}

export interface Chunk { input: AudioNode; output: AudioNode }

/** The pedal as nodes: hp -> low shelf -> hump -> [gain -> clip -> gain] -> low-pass -> level */
export function buildTightener(ctx: BaseAudioContext, d: TightenerDef): Chunk {
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = d.hp; hp.Q.value = 0.7;
  const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = d.low[0]; low.gain.value = d.low[1];
  const hump = ctx.createBiquadFilter(); hump.type = 'peaking'; hump.frequency.value = d.hump[0]; hump.gain.value = d.hump[1]; hump.Q.value = d.hump[2];
  hp.connect(low); low.connect(hump);
  let tail: AudioNode = hump;
  if (d.driveDb > 0) {
    const pre = ctx.createGain(); pre.gain.value = dbToLin(d.driveDb);
    const shape = ctx.createWaveShaper(); shape.curve = softClipCurve(d.clip); shape.oversample = '4x';
    const back = ctx.createGain(); back.gain.value = dbToLin(-d.driveDb);
    tail.connect(pre); pre.connect(shape); shape.connect(back); tail = back;
  }
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = d.lp; lp.Q.value = 0.7;
  const out = ctx.createGain(); out.gain.value = dbToLin(d.outDb);
  tail.connect(lp); lp.connect(out);
  return { input: hp, output: out };
}

/** Where a track is heard through the recorded DI: electric amp presets. (The JC-120 clean stays on the soundfont: the recorded guitar through its capture has no top end left.) */
export const PLAY_SAMPLED_AMPS = ['clean', 'crunch', 'highgain', 'tightRhythm', 'scoopedRhythm', 'midLead'];
export const isSampledAmp = (amp: string) => PLAY_SAMPLED_AMPS.includes(amp);

// ---------- palm mutes: darken, lift, ease off, and gate ----------
export interface PlayPmEvent {
  connectedPick?: boolean;
  fret?: number;
  /** Dead or staccato articulation keeps the quick gate release. */
  shortStop?: boolean;
  t: number;
  pm: boolean;
  n?: number;
  /** Sounding length of the chord in seconds. */
  dur?: number;
}

/**
 * Joe's rules stay: palm mutes are darker (the low-pass closes fast after the pick) and fade, and sit about 1.5 dB above
 * the other notes. On top of that the chug gets a noise-gate-like release: the level eases to `gainEnd` and, after
 * `gateAfter` seconds (or most of a short note), drops to `gateFloor`. A rest gives an isolated chug room to fade a little longer.
 */
interface Chug { startHz: number; endHz: number; tau: number; delay: number; decayTau: number; gainEnd: number; liftDb: number }
export const PLAY_PM = {
  liftDb: 1.5,
  // after the amp: darker than open notes, but the crunch (1-4 kHz) stays so a chug still has bite and thump
  startHz: 6000, endHz: 2050, tau: 0.043, lead: 0.008,
  decayDelay: 0.032, decayTau: 0.085, gainEnd: 0.76,
  gateAfter: 0.235, gateFrac: 0.9, gateTau: 0.021, gateFloor: 0.02,
  /**
   * Chugs (chords and separate hits, not single-note runs). High gain flattens the recorded mute: without this a chug stays at full
   * level until the next one, louder than the open notes. Punch first, then die away, with a brighter pick.
   * The lift is higher because of the fade: measured over the whole hit, a chug lands about 1 dB above the same chord played open.
   */
  chug: { startHz: 9000, endHz: 2500, tau: 0.055, delay: 0.03, decayTau: 0.06, gainEnd: 0.34, liftDb: 2.8 } as Chug | null,
  /** false = no gate (clean guitars: the chug just fades) */
  gate: true,
};
/** palm mutes on a clean amp: the same darkening and lift, a softer fade, no gate */
export const PLAY_PM_CLEAN = { ...PLAY_PM, endHz: 1200, tau: 0.028, decayDelay: 0.02, decayTau: 0.09, gainEnd: 0.72, gate: false, chug: null };

const rand = (i: number, salt: number) => { let x = (i * 374761393 + salt * 668265263) >>> 0; x = (x ^ (x >>> 13)) * 1274126177 >>> 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };

/**
 * Automate the palm-mute low-pass `f` and gain `g` for the notes in `ev`, starting `when` on the audio clock for song time `at`.
 * (Offline renders pass when = 0, at = 0.)
 */
export function schedulePlayPm(f: AudioParam, g: AudioParam, ev: PlayPmEvent[] | null | undefined, when: number, at: number, P = PLAY_PM) {
  f.cancelScheduledValues(0); g.cancelScheduledValues(0);
  f.setValueAtTime(20000, when); g.setValueAtTime(1, when);
  if (!ev?.length) return;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    if (e.t < at) continue;
    const tt = Math.max(when, when + (e.t - at) - (e.pm ? P.lead : 0));
    if (e.pm) {
      const connected = e.connectedPick && !e.shortStop;
      const chug = connected ? null : P.chug;
      // Keep the brighter pick of a chord while easing the gain between strokes.
      const pick = ((e.n ?? 0) > 1 ? P.chug : chug) ?? P;
      const lift = dbToLin((chug ?? P).liftDb);
      f.setValueAtTime(pick.startHz * (0.85 + 0.27 * rand(i, 5)), tt);
      f.setTargetAtTime(pick.endHz * (0.9 + 0.2 * rand(i, 6)), tt + 0.004, pick.tau * (0.85 + 0.35 * rand(i, 7)));
      const top = lift * (0.97 + 0.06 * rand(i, 8));
      g.setTargetAtTime(top, tt, connected ? 0.004 : 0.001);
      // Give the gain time to recover before the next note starts its attack automation.
      const next = ev[i + 1];
      const attack = next ? when + next.t - at - (next.pm ? P.lead : 0) : Infinity;
      const recoverAt = attack - 0.006;
      const onset = when + (e.t - at);
      const dur = e.dur ?? P.gateAfter;
      const gateAt = onset + Math.min(P.gateAfter, dur * P.gateFrac);
      const restHold = 0.012;
      const restTau = P.gateTau + 0.006;
      // Let the longer release complete at least 95% of its drop before recovery begins.
      const restRelease = !e.shortStop && onset + dur < recoverAt && gateAt + restHold + 3 * restTau <= recoverAt;
      const close = P.gate && !connected && gateAt < recoverAt ? gateAt + (restRelease ? restHold : 0) : Infinity;
      const decayDelay = chug?.delay ?? P.decayDelay;
      if (tt + decayDelay < Math.min(attack, close)) {
        // Keep the initial lift. Ease the extra ringing of fretted runs
        // after the pick without shortening their written duration.
        const pressure = P.gate && connected ? Math.min(1, (e.fret ?? 0) / 8) : 0;
        const end = connected ? 0.86 - 0.25 * pressure : chug?.gainEnd ?? P.gainEnd;
        const tau = connected ? 0.085 - 0.03 * pressure : chug?.decayTau ?? P.decayTau;
        g.setTargetAtTime(end * lift, tt + decayDelay, tau);
      }
      if (close < recoverAt) {
        g.setTargetAtTime(P.gateFloor, close, restRelease ? restTau : P.gateTau);
        if (next) g.setTargetAtTime(1, recoverAt, 0.001);
      }
    } else {
      f.setValueAtTime(20000, tt);
      g.setTargetAtTime(1, tt, 0.001);
    }
  }
}
