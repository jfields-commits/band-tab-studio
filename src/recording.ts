import type { synth } from '@coderline/alphatab';

/** A finished mix aligned to bar one, kept on this device for this session. */
export class Recording implements synth.IExternalMediaHandler {
  private frame = 0;
  private on = false;
  constructor(private audio: HTMLAudioElement, private output: synth.IExternalMediaSynthOutput,
              private stop: () => void, interrupted: () => void = () => {}) {
    audio.onended = stop;
    // paused by the phone (another app took the sound), not by us
    audio.onpause = () => { if (this.on && !audio.ended) { this.on = false; interrupted(); } };
  }
  get backingTrackDuration() { return this.audio.duration * 1000; }
  get playbackRate() { return this.audio.playbackRate; }
  set playbackRate(rate: number) { this.audio.playbackRate = rate; }
  get masterVolume() { return this.audio.volume; }
  set masterVolume(volume: number) { this.audio.volume = Math.min(1, Math.max(0, volume)); }
  seekTo(ms: number) {
    this.audio.currentTime = ms / 1000;
    this.output.updatePosition(ms);
  }
  play() {
    const tick = () => {
      if (this.audio.paused) return;
      this.frame = requestAnimationFrame(tick);
      this.output.updatePosition(this.audio.currentTime * 1000);
    };
    cancelAnimationFrame(this.frame);
    this.on = true;
    void this.audio.play().then(tick, () => { if (this.audio.error) this.stop(); });
  }
  pause() { this.on = false; cancelAnimationFrame(this.frame); this.audio.pause(); }
  dispose() {
    this.pause();
    this.audio.onended = null;
    this.audio.onpause = null;
    URL.revokeObjectURL(this.audio.src);
  }
}
