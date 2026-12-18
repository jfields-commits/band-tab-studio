import * as Y from 'yjs';
import { SongStore, toB64, fromB64 } from './store';
import { pendingStore } from './pending';

export interface Presence {
  client: string; name: string; color: string; track: number; bar: number; beat: number; string: number; ts: number;
  /** seconds since this person last touched the app */
  idle?: number;
}

const COLORS = ['#f97316', '#22c55e', '#38bdf8', '#f43f5e', '#a78bfa', '#2dd4bf', '#facc15', '#f472b6', '#84cc16', '#fb923c'];
/** Same name always gets the same color */
export function colorFor(name: string) {
  let h = 0;
  for (const c of name.trim().toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

/** Polling sync provider for Netlify Functions + Blobs */
export class SyncProvider {
  client = Math.random().toString(36).slice(2, 10);
  color = COLORS[0];
  private seen = new Set<string>();
  private snapId = '';
  private lastTs = 0;
  private pending: Uint8Array[] = [];
  /** edits sent but not yet acknowledged by the server */
  private inflight: Uint8Array[] = [];
  private flushFailed = false;
  private persisting: Promise<void> = Promise.resolve();
  private flushTimer: number | null = null;
  private pollTimer: number | null = null;
  private stopped = false;
  private lastActivity = Date.now();
  private sending = false;
  cursor = { track: 0, bar: 0, beat: 0, string: 1 };
  private lastPresenceSent = 0;
  peers: Presence[] = [];
  onPeers: (p: Presence[]) => void = () => {};
  onStatus: (s: 'online' | 'offline' | 'saving') => void = () => {};
  onAuthLost: () => void = () => {};
  loaded = false;

  constructor(public song: string, public store: SongStore, private local = pendingStore) {
    store.doc.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      this.pending.push(u);
      this.persist();
      this.lastActivity = Date.now();
      this.scheduleFlush();
    });
  }

  /** Edits not yet acknowledged by the server */
  get unsent() { return this.pending.length + this.inflight.length; }

  /** Keep a copy of every unacknowledged edit on this device */
  private persist() {
    const all = [...this.inflight, ...this.pending];
    const merged = all.length ? Y.mergeUpdates(all) : null;
    this.persisting = this.persisting.then(() => this.local.save(this.song, merged)).catch(() => {});
  }
  /** Resolves once the local copy of unsent edits is written (call before a reload) */
  saveLocal() { return this.persisting; }

  async start() {
    await this.pull();
    // edits from an earlier visit that never reached the server (offline, reload, expired sign-in)
    try {
      const left = await this.local.load(this.song);
      if (left && left.length) {
        Y.applyUpdate(this.store.doc, left, 'remote');
        this.pending.unshift(left);
        this.persist();
        this.scheduleFlush(10);
      }
    } catch { /* no local storage: nothing to recover */ }
    this.loaded = true;
    this.loop();
    window.addEventListener('beforeunload', this.leave);
    window.addEventListener('pagehide', this.leave); // phones often skip beforeunload
    document.addEventListener('visibilitychange', this.onVis);
    for (const ev of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, this.touch, { passive: true, capture: true });
  }

  /** any tap, click, key or scroll counts as being here */
  private touch = () => { this.lastActivity = Date.now(); };

  stop() {
    this.stopped = true;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    void this.flush();
    this.leave();
    window.removeEventListener('beforeunload', this.leave);
    window.removeEventListener('pagehide', this.leave);
    document.removeEventListener('visibilitychange', this.onVis);
    for (const ev of ['pointerdown', 'keydown', 'wheel']) window.removeEventListener(ev, this.touch, { capture: true });
  }

  private leave = () => {
    try {
      navigator.sendBeacon?.('/api/sync', new Blob([JSON.stringify({ song: this.song, leave: this.client })], { type: 'application/json' }));
    } catch { /* ignore */ }
  };
  // a hidden tab (another tab in front, phone locked or app switched away) is not "here": say goodbye now,
  // and say hello again as soon as it comes back
  private onVis = () => {
    if (document.hidden) { this.leave(); return; }
    this.lastActivity = Date.now();
    this.scheduleFlush(10);
    this.kick();
  };
  /** Away long enough that heartbeats stop and the avatar disappears for everyone */
  private get gone() { return Date.now() - this.lastActivity > 30 * 60_000; }

  setCursor(track: number, bar: number, beat: number, string = 1) {
    const c = this.cursor;
    if (c.track === track && c.bar === bar && c.beat === beat && c.string === string) return;
    this.cursor = { track, bar, beat, string };
    this.lastActivity = Date.now();
    this.scheduleFlush(250);
  }

  private scheduleFlush(ms = 300) {
    if (this.flushTimer) return;
    this.flushTimer = window.setTimeout(() => { this.flushTimer = null; void this.flush(); }, ms);
  }

  private async flush() {
    if (this.sending) { this.scheduleFlush(200); return; }
    const updates = this.pending.splice(0);
    this.inflight = updates;
    const present = !document.hidden && !this.gone;
    if (!updates.length && !present) return;
    this.sending = true;
    if (updates.length) this.onStatus('saving');
    try {
      const body: any = { song: this.song };
      if (present) body.presence = { client: this.client, color: this.color, ...this.cursor, idle: Math.round((Date.now() - this.lastActivity) / 1000) };
      if (updates.length) body.update = toB64(Y.mergeUpdates(updates));
      const r = await fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (r.status === 401) {
        this.pending.unshift(...updates);
        this.inflight = [];
        this.persist();
        this.onAuthLost();
        return;
      }
      if (!r.ok) throw new Error('sync failed');
      const d = await r.json();
      if (d.key) this.seen.add(String(d.key).split('/').pop()!);
      if (present) this.lastPresenceSent = Date.now();
      this.inflight = [];
      this.flushFailed = false;
      if (updates.length) this.persist();
      // "Saved" only once nothing is waiting, including edits made while this request was out
      if (this.pending.length) { this.onStatus('saving'); this.scheduleFlush(50); }
      else this.onStatus('online');
    } catch {
      // keep the updates for the next try
      this.pending.unshift(...updates);
      this.inflight = [];
      this.flushFailed = true;
      this.onStatus('offline');
      this.scheduleFlush(3000);
    } finally {
      this.sending = false;
    }
  }

  private async pull() {
    const qs = new URLSearchParams({ song: this.song, since: String(this.lastTs), snap: this.snapId });
    const r = await fetch('/api/sync?' + qs);
    if (r.status === 401) { this.onAuthLost(); throw new Error('auth'); }
    if (!r.ok) throw new Error('pull failed');
    const d = await r.json();
    Y.transact(this.store.doc, () => {
      if (d.snap) {
        Y.applyUpdate(this.store.doc, fromB64(d.snap.data), 'remote');
        this.snapId = d.snap.id;
      }
      for (const { k, u } of d.updates as { k: string; u: string }[]) {
        if (this.seen.has(k)) continue;
        this.seen.add(k);
        Y.applyUpdate(this.store.doc, fromB64(u), 'remote');
        const ts = parseInt(k.split('-')[0], 10);
        if (ts > this.lastTs) this.lastTs = ts;
      }
    }, 'remote');
    this.peers = (d.presence as Presence[]).filter((p) => p.client !== this.client);
    this.onPeers(this.peers);
  }

  private kick() {
    if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
    this.loop();
  }

  private loop = async () => {
    if (this.stopped) return;
    try {
      if (!document.hidden) {
        await this.pull();
        this.onStatus(this.unsent ? (this.flushFailed ? 'offline' : 'saving') : 'online');
      }
    } catch (e) {
      if ((e as Error).message !== 'auth') this.onStatus('offline');
    }
    // poll every second while people are active, slow down when idle
    const idle = Date.now() - this.lastActivity > 60_000 && this.peers.length === 0;
    const ms = document.hidden ? 8000 : idle ? 4000 : this.peers.length ? 700 : 1000;
    if (!this.stopped) this.pollTimer = window.setTimeout(this.loop, ms);
    // heartbeat presence
    if (!document.hidden && !this.gone && Date.now() - this.lastPresenceSent > 5000) this.scheduleFlush(10);
  };
}
