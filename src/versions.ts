import type { SongSnap } from './store';
import { DEMO } from './base';
import { h, toast, confirmBox } from './ui';
import { restoreWithBackup } from './restore';

/** What the versions panel needs from the editor */
export interface VersionsHost {
  songId: string;
  /** current song state, saved as a version */
  snap(): SongSnap;
  /** replace the song for everyone (restore) */
  replaceAll(song: SongSnap): void;
  /** show an old version in the tab, or null to go back to the current song */
  setPreview(song: SongSnap | null): void;
  /** banner above the tab used while previewing */
  banner: HTMLElement;
  /** is the Versions drawer showing right now (refreshes the list after a save) */
  panelOpen(): boolean;
  drawerHead(title: string): HTMLElement;
}

/**
 * Version history for one song: manual and automatic versions, the Versions drawer, preview and restore.
 * Talks to /api/versions. Call destroy() when the song closes: it clears the auto-save timer and saves a
 * last automatic version if there were edits since the previous one.
 */
export class Versions {
  private lastAutoVersion = Date.now();
  private dirty = false;
  private timer = 0;
  private destroyed = false;

  constructor(private host: VersionsHost) {}

  /** Start automatic versions: one every 10 minutes while someone is editing */
  start() {
    this.timer = window.setInterval(() => {
      if (this.dirty && Date.now() - this.lastAutoVersion > 10 * 60_000) void this.save('', true);
    }, 30_000);
  }

  /** Call on every local edit */
  markDirty() { this.dirty = true; }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    clearInterval(this.timer);
    if (this.dirty && Date.now() - this.lastAutoVersion > 60_000) void this.save('', true);
  }

  /** Returns true once the server has stored the version */
  async save(label: string, auto = false): Promise<boolean> {
    const state = this.host.snap();
    try {
      const r = await fetch('/api/versions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ song: this.host.songId, label, auto, state }) });
      if (!r.ok) throw new Error();
      this.lastAutoVersion = Date.now();
      this.dirty = false;
      if (!auto) toast('Version saved');
      if (this.host.panelOpen() && !this.destroyed) void this.renderPanel(this.panelEl);
      return true;
    } catch { if (!auto) toast('Could not save the version'); return false; }
  }

  private panelEl: HTMLElement | null = null;

  /** Fill the Versions drawer */
  async renderPanel(el: HTMLElement | null) {
    if (!el) return;
    this.panelEl = el;
    el.innerHTML = '';
    const label = h('input', { placeholder: 'Label, like "before new chorus"', 'aria-label': 'Version label' });
    el.append(this.host.drawerHead('Versions'),
      h('div', { class: 'row' }, label, h('button', { class: 'primary', onclick: () => this.save(label.value.trim() || 'Saved version') }, 'Save version')),
      h('p', { class: 'hint' }, 'A version is also saved automatically every 10 minutes while ' + (DEMO ? 'you are' : 'someone is') + ' editing.'));
    const list = h('div', { class: 'versions' }, 'Loading…');
    el.append(list);
    try {
      const r = await fetch(`/api/versions?song=${this.host.songId}`);
      const d = await r.json();
      list.innerHTML = '';
      if (!d.versions?.length) list.append(h('p', { class: 'hint' }, 'No versions yet.'));
      for (const v of d.versions ?? []) {
        const name = v.label || (v.auto ? 'Auto-save' : 'Version');
        const when = new Date(v.ts).toLocaleString();
        list.append(h('div', { class: 'version' },
          h('div', null, h('b', null, name), h('small', null, `${when} · ${v.by ?? ''}`)),
          h('button', { onclick: () => this.preview(v.id), 'aria-label': `Preview ${name} from ${when}` }, 'Preview')));
      }
    } catch { list.textContent = 'Could not load versions.'; }
  }

  async preview(id: string) {
    const r = await fetch(`/api/versions?song=${this.host.songId}&id=${encodeURIComponent(id)}`);
    if (!r.ok) return toast('Could not load that version');
    const v = await r.json();
    const snap = v.state as SongSnap;
    this.host.setPreview(snap);
    const banner = this.host.banner;
    banner.innerHTML = '';
    banner.append(
      h('span', null, `Previewing version from ${new Date(v.ts).toLocaleString()}${v.label ? ` – "${v.label}"` : ''}`),
      h('button', { class: 'primary', onclick: async () => {
        if (!(await confirmBox('Restore this version?', (DEMO ? 'The song will be replaced.' : 'The song will be replaced for everyone.') + ' You can undo this, and the current state is saved as a version first.', 'Restore'))) return;
        const ok = await restoreWithBackup({
          snap,
          backup: () => this.save('Before restore', true),
          restore: (s) => { this.exitPreview(); this.host.replaceAll(s); },
          askRetry: () => confirmBox('Could not save a safety copy', 'The current song was not changed. Restoring needs a safety copy of it first, and that could not be saved (check your connection).', 'Try again'),
        });
        if (ok) toast('Version restored');
      } }, 'Restore this version'),
      h('button', { onclick: () => this.exitPreview() }, 'Back to current'),
    );
  }

  exitPreview() { this.host.setPreview(null); }
}
