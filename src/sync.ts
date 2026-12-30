import * as Y from 'yjs';
import { SongStore, toB64, fromB64 } from './store';
import { pendingStore } from './pending';
import { DEMO } from './base';

const getToken = () => { try { return localStorage.getItem('bts-token'); } catch { return null; } };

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

/** Someone who hasn't touched the song for this long is away */
const AWAY_MS = 60_000;
/**
 * How often to ask the server for news, in ms (0 = not at all until the person touches the app again).
 * Every request costs Netlify credits, so be quick only while two or more people are really working together.
 * `idle` = since this person last did something; `peers` = seconds since each other person did.
 */
export function pollEvery(idle: number, peers: number[]): number {
  if (idle > 30 * 60_000) return 0;
  const othersActive = peers.some((s) => s * 1000 <= AWAY_MS);
  if (othersActive) return idle > 5 * 60_000 ? 3000 : 1000;
  if (peers.length) return idle > AWAY_MS ? 8000 : 3000; // they're away: they may come back
  return idle > AWAY_MS ? 30_000 : 10_000; // alone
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
  /** heartbeat counter: a leave marks the last one, so a heartbeat already on its way can't undo it */
  private seq = 0;
  /** this copy said goodbye (closed, hidden or unloaded) and sends no presence until it comes back */
  private left = false;
  private lastPullOk = 0;
  cursor = { track: 0, bar: 0, beat: 0, string: 1 };
  private lastPresenceSent = 0;
  peers: Presence[] = [];
  onPeers: (p: Presence[]) => void = () => {};
  onStatus: (s: 'online' | 'offline' | 'saving') => void = () => {};
  onAuthLost: () => void = () => {};
  loaded = false;

  /** readOnly: only for reading another song once (no edits sent, nothing saved on the device, no presence) */
  constructor(public song: string, public store: SongStore, private local = pendingStore, readOnly = false) {
    if (readOnly) { this.stopped = true; this.left = true; return; }
    store.doc.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      this.pending.push(u);
      this.persist();
      this.touch();
      if (!this.flushFailed) this.onStatus('saving');
      // alone, a burst of edits goes out as one request (they are already safe on this device)
      this.scheduleFlush(this.peers.length ? 300 : 1500);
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
    this.lastPullOk = Date.now();
    window.addEventListener('beforeunload', this.leave);
    window.addEventListener('pagehide', this.leave); // phones often skip beforeunload
    window.addEventListener('pageshow', this.onShow); // back from the browser's back/forward cache
    document.addEventListener('visibilitychange', this.onVis);
    for (const ev of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, this.touch, { passive: true, capture: true });
  }

  /** any tap, click, key or scroll counts as being here */
  private touch = () => {
    this.lastActivity = Date.now();
    // back after a quiet spell: catch up now instead of at the next slow check
    if (this.loaded && !this.stopped && !this.pulling && !document.hidden && Date.now() - this.lastPullTry > this.every()) this.kick();
  };
  private lastPullTry = 0;
  private pulling = false;
  private every() { return pollEvery(Date.now() - this.lastActivity, this.peers.map((p) => p.idle ?? 0)); }
  /** The person is still here without touching anything (e.g. listening to playback) */
  markActive() { this.touch(); }

  stop() {
    this.stopped = true;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    // The immediate final save supersedes the queued heartbeat or edit flush.
    if (this.flushTimer !== null) { clearTimeout(this.flushTimer); this.flushTimer = null; }
    this.leave(); // before the last flush, which then carries edits only, never presence
    void this.flush();
    window.removeEventListener('beforeunload', this.leave);
    window.removeEventListener('pagehide', this.leave);
    window.removeEventListener('pageshow', this.onShow);
    document.removeEventListener('visibilitychange', this.onVis);
    for (const ev of ['pointerdown', 'keydown', 'wheel']) window.removeEventListener(ev, this.touch, { capture: true });
  }

  private leave = () => {
    if (this.left) return;
    this.left = true;
    if (DEMO) return; // nobody to say goodbye to
    const body = JSON.stringify({ song: this.song, leave: this.client, seq: this.seq, token: getToken() ?? undefined });
    try {
      // a beacon survives the page closing but can't carry the sign-in header, so the token rides in the body
      if (!navigator.sendBeacon?.('/api/sync', new Blob([body], { type: 'application/json' }))) throw new Error('no beacon');
    } catch {
      void fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
    }
  };
  // a hidden tab (another tab in front, phone locked or app switched away) is not "here": say goodbye now,
  // and say hello again as soon as it comes back
  private onVis = () => {
    if (document.hidden) { this.leave(); if (this.pending.length) void this.flush(); return; }
    if (this.stopped) return;
    this.left = false; // back: the next heartbeat has a higher seq than the goodbye
    this.lastActivity = Date.now();
    this.scheduleFlush(10);
    this.kick();
  };
  private onShow = (e: PageTransitionEvent) => { if (e.persisted) this.onVis(); };
  /** Away long enough that heartbeats stop and the avatar disappears for everyone */
  private get gone() { return Date.now() - this.lastActivity > 30 * 60_000; }

  setCursor(track: number, bar: number, beat: number, string = 1) {
    const c = this.cursor;
    if (c.track === track && c.bar === bar && c.beat === beat && c.string === string) return;
    this.cursor = { track, bar, beat, string };
    this.touch();
    if (this.peers.length) this.scheduleFlush(250); // alone, nobody sees the cursor: it goes with the next heartbeat
  }

  private scheduleFlush(ms = 300) {
    if (this.flushTimer) return;
    this.flushTimer = window.setTimeout(() => { this.flushTimer = null; void this.flush(); }, ms);
  }

  private async flush() {
    if (this.sending) { this.scheduleFlush(200); return; }
    const updates = this.pending.splice(0);
    this.inflight = updates;
    const present = !document.hidden && !this.gone && !this.left && !this.stopped;
    if (!updates.length && !present) return;
    this.sending = true;
    if (updates.length) this.onStatus('saving');
    try {
      const body: any = { song: this.song };
      if (present) body.presence = { client: this.client, color: this.color, ...this.cursor, idle: Math.round((Date.now() - this.lastActivity) / 1000), seq: ++this.seq, every: Math.ceil((this.promised = this.beat()) / 1000) };
      if (updates.length) body.update = toB64(Y.mergeUpdates(updates));
      const text = JSON.stringify(body);
      const r = await fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: text, keepalive: document.hidden && text.length < 60_000 });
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
    this.lastPullOk = Date.now();
    const alone = !this.peers.length;
    this.peers = (d.presence as Presence[]).filter((p) => p.client !== this.client);
    if (alone && this.peers.length && this.loaded) this.scheduleFlush(10); // someone joined: show them where we are
    this.onPeers(this.peers);
  }

  /** time between heartbeats: 5 s with others there, else with each (slow) check */
  private promised = 5000;
  private beat() { return Math.max(5000, this.every()); }

  private kick() {
    if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
    this.loop();
  }

  private loop = async () => {
    if (this.stopped || this.pulling) return;
    this.pulling = true;
    this.lastPullTry = Date.now();
    try {
      if (!document.hidden && this.every()) {
        await this.pull();
        this.onStatus(this.unsent ? (this.flushFailed ? 'offline' : 'saving') : 'online');
      }
    } catch (e) {
      if ((e as Error).message !== 'auth') this.onStatus('offline');
    }
    this.pulling = false;
    const ms = this.every();
    // can't reach the server: we don't know who's here, so show nobody rather than a frozen list
    if (this.peers.length && (!ms || Date.now() - this.lastPullOk > 12_000)) { this.peers = []; this.onPeers([]); }
    // hidden or left alone for half an hour: no checks at all; onVis and touch start them again
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = !this.stopped && !document.hidden && ms ? window.setTimeout(this.loop, ms) : null;
    // heartbeat, if the next check would come later than the last one promised
    if (!document.hidden && !this.gone && Date.now() - this.lastPresenceSent + ms > this.promised + 500) this.scheduleFlush(10);
  };
}
