// UI for "Render HQ audio": the render dialog (in a song) and the player widget (in the dialog and on the main menu).
import './hq.css';
import type * as alphaTab from '@coderline/alphatab';
import { h, modal, toast } from '../ui';
import type { SongSnap } from '../store';
import { HQ_PRESETS, presetLabel } from './presets';
import { HQ_ENGINE, scoreHash } from './hash';
import { listRenders, uploadRender, fetchRender, deleteRender, pruneCached, type RenderMeta } from './api';

export const HQ_CREDIT = 'Guitar & bass recordings: Karoryfer Lecolds, Black & Green Guitars and Black & Blue Basses (CC0)';

export const ago = (ts: number) => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

export type Staleness = 'out' | 'edited' | null;

export interface PlayerOpts {
  song: string;
  renders: RenderMeta[];
  /** how out of date a render is: 'out' (exact check), 'edited' (the song was edited after it), or null */
  staleness: (m: RenderMeta) => Staleness | Promise<Staleness>;
  /** adds a "Render HQ audio…" button */
  onRender?: () => void;
  /** who may delete: adds a Delete button to a render */
  onDelete?: (m: RenderMeta) => void;
}

/** Player for the newest render (and the other kept ones). `dispose` frees the audio URL. */
export function hqPlayer(o: PlayerOpts): { el: HTMLElement; dispose: () => void } {
  let url: string | null = null;
  let loading = false;
  const root = h('div', { class: 'hq-player' });
  const dispose = () => { if (url) { URL.revokeObjectURL(url); url = null; } };
  const draw = (sel: RenderMeta | null) => {
    dispose();
    root.innerHTML = '';
    if (!sel) {
      root.append(h('p', { class: 'hint' }, 'No HQ render of this song yet. Rendering makes a studio-quality MP3 that every bandmate can play here.'));
      if (o.onRender) root.append(h('button', { class: 'primary', onclick: o.onRender }, '🎧 Render HQ audio…'));
      return;
    }
    const badge = h('span', { class: 'hq-badge', hidden: true });
    void Promise.resolve(o.staleness(sel)).then((s) => {
      if (!s) return;
      badge.hidden = false;
      badge.textContent = s === 'out' ? 'Out of date' : 'Edited since render';
      badge.title = s === 'out' ? 'The tab or tones changed after this was rendered' : 'The song was edited after this was rendered (open the song for an exact check)';
    });
    const stage = h('div', { class: 'hq-stage' });
    const listen = h('button', { class: 'primary', onclick: async () => {
      if (loading) return;
      loading = true;
      listen.disabled = true;
      listen.textContent = 'Loading…';
      try {
        const blob = await fetchRender(o.song, sel, (f) => { listen.textContent = `Loading ${Math.round(f * 100)}%`; });
        url = URL.createObjectURL(blob);
        const audio = h('audio', { controls: true, preload: 'auto', src: url, 'aria-label': `HQ render, ${presetLabel(sel.preset)}` }) as HTMLAudioElement;
        stage.innerHTML = '';
        stage.append(audio);
        void audio.play().catch(() => { /* the user can press play */ });
      } catch (e) {
        listen.disabled = false; listen.textContent = '▶ Listen';
        toast(`Couldn't load the render${(e as Error).message === 'auth' ? ' (sign in again)' : ''}`);
      } finally { loading = false; }
    } }, '▶ Listen');
    stage.append(listen);
    root.append(
      h('div', { class: 'hq-head' }, h('span', { class: 'hq-tag' }, presetLabel(sel.preset)), badge),
      h('div', { class: 'hq-meta' }, `by ${sel.by} · ${ago(sel.at)} · ${clock(sel.seconds)} · ${(sel.bytes / 1048576).toFixed(1)} MB MP3`),
      stage,
    );
    if (o.renders.length > 1) {
      root.append(h('div', { class: 'hq-list', role: 'list', 'aria-label': 'Earlier renders' }, ...o.renders.map((m) => h('div', { class: 'hq-item' + (m.id === sel.id ? ' on' : ''), role: 'listitem' },
        h('button', { class: 'ghost', onclick: () => draw(m), 'aria-pressed': m.id === sel.id ? 'true' : 'false' }, `${presetLabel(m.preset)} · ${m.by} · ${ago(m.at)}`),
        o.onDelete ? h('button', { class: 'mini danger', title: 'Delete this render', 'aria-label': `Delete the ${presetLabel(m.preset)} render by ${m.by}`, onclick: () => o.onDelete!(m) }, '🗑') : null))));
    } else if (o.onDelete) {
      root.append(h('div', { class: 'hq-item' }, h('button', { class: 'mini danger', onclick: () => o.onDelete!(sel) }, '🗑 Delete this render')));
    }
    if (o.onRender) root.append(h('button', { class: 'hq-again', onclick: o.onRender }, '🎧 Render HQ audio again…'));
  };
  draw(o.renders[0] ?? null);
  return { el: root, dispose };
}

/** What the render dialog needs from the editor */
export interface HqHost {
  songId: string;
  title: string;
  /** the song as it is now (never a version preview) */
  snap(): SongSnap;
  api(): alphaTab.AlphaTabApi;
  /** why rendering is not possible right now (previewing a version, no tab yet), or null */
  blocked(): string | null;
  /** when the song was last edited (ms), stored with the render */
  updatedAt(): number;
}

const isPhone = () => (typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches) || (navigator.maxTouchPoints > 0 && innerWidth < 900);

/**
 * The dialog behind ☰ → "HQ render…" in a song: the band's renders, and "Render HQ audio" with a mix preset,
 * progress and Cancel. With `auto` it starts rendering at once (the "Render HQ audio…" button on the main menu leads here).
 */
export async function openHqPanel(host: HqHost, auto = false): Promise<void> {
  const body = h('div', { class: 'hq-dialog' });
  const playerBox = h('div', { class: 'hq-playerbox' }, h('p', { class: 'muted' }, 'Loading renders…'));
  const presetSel = h('select', { 'aria-label': 'Mix' }, ...HQ_PRESETS.map((p) => h('option', { value: p.id }, p.label))) as HTMLSelectElement;
  try { const last = localStorage.getItem('bts-hq-preset'); if (last && HQ_PRESETS.some((p) => p.id === last)) presetSel.value = last; } catch { /* ignore */ }
  const note = h('p', { class: 'hint' }, HQ_PRESETS.find((p) => p.id === presetSel.value)?.note ?? '');
  presetSel.addEventListener('change', () => { note.textContent = HQ_PRESETS.find((p) => p.id === presetSel.value)?.note ?? ''; try { localStorage.setItem('bts-hq-preset', presetSel.value); } catch { /* ignore */ } });
  const bar = h('div', { class: 'hq-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, h('i'));
  const status = h('p', { class: 'hq-status', 'aria-live': 'polite' });
  const run = h('button', { class: 'primary' }, '🎧 Render HQ audio') as HTMLButtonElement;
  const cancel = h('button', { hidden: true }, 'Cancel render') as HTMLButtonElement;
  const progressBox = h('div', { class: 'hq-progress', hidden: true }, bar, status, cancel);
  body.append(
    playerBox,
    h('div', { class: 'section-label' }, 'New render'),
    h('label', null, 'Mix', presetSel), note,
    ...(isPhone() ? [h('p', { class: 'hint warn' }, 'Rendering works best on a computer: it takes a while and uses a lot of memory.')] : []),
    h('div', { class: 'hq-actions' }, run),
    progressBox,
    h('p', { class: 'hint hq-credit' }, 'A render is a studio-quality MP3 of the whole song through the amps, shared with the band (the last 3 are kept). ', HQ_CREDIT, '.'),
  );

  let player: { el: HTMLElement; dispose: () => void } | null = null;
  let renders: RenderMeta[] = [];
  let ctrl: AbortController | null = null;
  let closed = false;

  const staleness = async (m: RenderMeta): Promise<Staleness> => {
    try { return (await scoreHash(host.snap(), m.preset, m.engine)) !== m.scoreHash || m.engine !== HQ_ENGINE ? 'out' : null; } catch { return null; }
  };
  const showRenders = () => {
    player?.dispose();
    player = hqPlayer({
      song: host.songId, renders, staleness,
      onDelete: async (m) => { try { await deleteRender(host.songId, m.id); toast('Render deleted'); await refresh(); } catch { toast("Couldn't delete the render"); } },
    });
    playerBox.innerHTML = '';
    playerBox.append(h('div', { class: 'section-label' }, 'Renders for the band'), player.el);
  };
  const refresh = async () => {
    try { renders = await listRenders(host.songId); void pruneCached(renders.map((r) => r.id)); showRenders(); }
    catch { playerBox.innerHTML = ''; playerBox.append(h('p', { class: 'muted' }, "Couldn't load the renders. You can still make a new one.")); }
  };
  const setBusy = (busy: boolean) => {
    run.disabled = busy; presetSel.disabled = busy;
    progressBox.hidden = !busy && !status.textContent;
    cancel.hidden = !busy;
  };
  const progress = (frac: number, text: string) => {
    const pct = Math.round(Math.max(0, Math.min(1, frac)) * 100);
    (bar.firstChild as HTMLElement).style.width = pct + '%';
    bar.setAttribute('aria-valuenow', String(pct));
    status.textContent = text;
  };

  const start = async () => {
    const why = host.blocked();
    if (why) { toast(why); return; }
    const presetId = presetSel.value;
    ctrl = new AbortController();
    const signal = ctrl.signal;
    setBusy(true);
    progress(0, 'Starting…');
    try {
      const snap = host.snap();
      const hash = await scoreHash(snap, presetId);
      const updatedAt = host.updatedAt();
      const { renderSongHq } = await import('./render');
      const r = await renderSongHq(host.api(), snap, presetId, (p) => progress(p.frac * 0.7, p.text), signal);
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      progress(0.7, 'Encoding the MP3…');
      const { encodeMp3 } = await import('./encode');
      const mp3 = await encodeMp3(r.L, r.R, r.sr, (f) => progress(0.7 + f * 0.15, 'Encoding the MP3…'), undefined, signal);
      progress(0.85, 'Sharing with the band…');
      await uploadRender(host.songId, mp3, { preset: presetId, scoreHash: hash, engine: HQ_ENGINE, seconds: r.seconds, songUpdated: updatedAt, title: snap.title }, (f) => progress(0.85 + f * 0.15, 'Sharing with the band…'), signal);
      progress(1, `Done. Loudness ${r.report.lufs.toFixed(1)} LUFS.`);
      toast('HQ render shared with the band');
      await refresh();
    } catch (e) {
      if ((e as Error).name === 'AbortError') { progress(0, 'Render cancelled.'); }
      else { console.error(e); progress(0, `The render failed: ${(e as Error).message || 'unknown error'}`); toast('The HQ render failed'); }
    } finally {
      ctrl = null;
      if (!closed) setBusy(false);
    }
  };
  run.addEventListener('click', () => void start());
  cancel.addEventListener('click', () => { ctrl?.abort(); cancel.disabled = true; setTimeout(() => { cancel.disabled = false; }, 500); });

  modal('HQ render', body, [{ label: 'Close', primary: true, onClick: () => true }], {
    onCancel: () => { closed = true; ctrl?.abort(); player?.dispose(); },
  });
  // closing with the button: free the audio URL too
  body.closest('.modal')?.querySelector('.modal-actions button')?.addEventListener('click', () => { closed = true; ctrl?.abort(); player?.dispose(); });
  await refresh();
  if (auto) {
    const why = host.blocked();
    if (why) toast(why); else void start();
  }
}
