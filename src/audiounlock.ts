/**
 * iOS Safari audio unlock. Web Audio is muted by the phone's silent switch unless the page's audio session is
 * "playback" (Safari 17+), and older iOS only un-mutes when an HTML <audio> element is playing.
 * Everything here is synchronous so it can run directly inside a tap/click/key handler.
 */
export interface UnlockCtx { state: string; resume(): Promise<void>; }

let silentEl: HTMLAudioElement | null = null;

/** A tiny silent 8-bit mono WAV as a data URI (0.1 s) */
export function silentWavUri(): string {
  const n = 800, sr = 8000, b = new Uint8Array(44 + n);
  const dv = new DataView(b.buffer);
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  s(0, 'RIFF'); dv.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  s(36, 'data'); dv.setUint32(40, n, true); b.fill(128, 44);
  let bin = ''; for (const x of b) bin += String.fromCharCode(x);
  return 'data:audio/wav;base64,' + btoa(bin);
}

export interface UnlockEnv { nav?: any; doc?: Document; }

/** Call synchronously inside a user gesture, before any await. Returns the resume promise. */
export function unlockAudio(ctx: UnlockCtx, env: UnlockEnv = {}): Promise<void> {
  const nav = env.nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  const doc = env.doc ?? (typeof document !== 'undefined' ? document : undefined);
  try { if (nav && 'audioSession' in nav && nav.audioSession) nav.audioSession.type = 'playback'; } catch { /* ignore */ }
  let p: Promise<void>;
  try { p = ctx.state === 'running' ? Promise.resolve() : ctx.resume(); } catch (e) { p = Promise.reject(e); }
  try {
    if (doc) {
      if (!silentEl) {
        silentEl = doc.createElement('audio');
        silentEl.src = silentWavUri();
        silentEl.loop = true;
        silentEl.setAttribute('playsinline', '');
        silentEl.setAttribute('aria-hidden', 'true');
      }
      void silentEl.play()?.catch(() => {});
    }
  } catch { /* ignore */ }
  return p;
}

/** Give the phone's sound back when nothing is playing, so other apps can play and don't interrupt us later */
export function releaseAudio(ctx?: AudioCtx, env: UnlockEnv = {}) {
  try { silentEl?.pause(); } catch { /* ignore */ }
  const nav = env.nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  // only where the browser has audio sessions (iPhone and iPad): a running context holds the session even in silence
  if (ctx && nav && 'audioSession' in nav && ctx.state === 'running') void ctx.suspend?.().catch(() => {});
}

export interface AudioCtx extends UnlockCtx { currentTime: number; suspend?(): Promise<void>; addEventListener?: any; removeEventListener?: any }
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Waits for `p`, but not forever: iOS may never answer a resume() while another app holds the sound */
const within = (p: Promise<unknown>, ms: number) => Promise.race([p.catch(() => {}), wait(ms)]);

/**
 * True once the context really runs. After another app took the sound, iOS can report "interrupted", never answer
 * resume(), or say "running" while its clock stands still; switching it off and on again cures the last two.
 */
export async function audioReady(ctx: AudioCtx, resumed: Promise<unknown> = Promise.resolve(), patience = 1200): Promise<boolean> {
  const moving = async () => {
    if (ctx.state !== 'running') return false;
    const t = ctx.currentTime;
    for (let i = 0; i < 15; i++) { await wait(20); if (ctx.currentTime > t) return true; }
    return false;
  };
  await within(resumed, patience);
  if (await moving()) return true;
  try { if (ctx.suspend) await within(ctx.suspend(), 400); await within(ctx.resume(), patience); } catch { /* not allowed */ }
  return moving();
}

/** Tells when another app, a call or the system takes the sound away while the song plays. Returns a remover. */
export function watchAudioContext(ctx: AudioCtx, playing: () => boolean, onInterrupted: () => void, win: Window = window): () => void {
  const check = () => { if (ctx.state !== 'running' && playing()) onInterrupted(); };
  const vis = () => { if (win.document.visibilityState === 'visible') check(); };
  win.document.addEventListener('visibilitychange', vis);
  win.addEventListener('pageshow', check);
  ctx.addEventListener?.('statechange', check);
  return () => { win.document.removeEventListener('visibilitychange', vis); win.removeEventListener('pageshow', check); ctx.removeEventListener?.('statechange', check); };
}
