// Riff Ranch, the chill mini game: grow instruments, decorate, raise metalhead zombies, visit friends' farms.
// The rules are in rules.ts and the drawings in art.ts; this file is the screen, the touch controls and saving.
import './farm.css';
import { confirmBox, h, promptText, toast } from '../ui';
import { Act, GLOWS, INK, LOW_WOODS, Look, Pose, TH, TW, coin, crop as drawCrop, deco as drawDeco, decoLive, flower, grassTexture, lookOf, partIcon, plotTile, post, rail, tuft, woods as drawWoods, zombie as drawZombie } from './art';
import {
  CROPS, CropId, DECOS, DecoId, Farm, GOALS, Item, JOBS, Job, MAX_BAND, MAX_CREW, PAINTED, PLOT_COST, PARTS, Part, Summary, VENUES, Venue, WATER, Water, Zombie, applyWaters, claimGoals, cleanFarm, crewBonus, cropOf, decoOf,
  expand, finishGig, fits, gigDone, growth, growthBonus, harvest, isAway, isReady, itemAt, levelOf, mortFarm, move, newFarm, nextLand, place, planGig, plant, plotCount, plotLimit, readyAt, refundOf,
  remove, rewardWater, runJobs, setJob, sizeOf, skillOf, startGig, venueOf, vibeOf, watersLeft, zombieName,
} from './rules';

interface Friend extends Summary { key: string; name: string; updated: number }
interface View { farm: Farm; name: string; key: string; kind: 'mine' | 'friend' | 'mort'; left: number }
/** Somewhere to hang out: a decoration, and how to use it. at() is where the zombie is drawn, from the middle of the decoration. */
interface Spot { item: number; slot: number; act: Act; at: (t: number) => { x: number; y: number; rot?: number; face?: 1 | -1; air?: number }; key: number; face: 1 | -1 }
interface Walker { path: [number, number][]; spot: Spot | null; busy: number; act: Act | null; x: number; y: number; nx: number; ny: number; p: number; wait: number; phase: number; dx: number; dy: number; bang: number; blink: number }
type Tool = { t: 'seed'; k: CropId } | { t: 'paint'; k: Item['k'] } | { t: 'ghost'; k: Item['k']; id?: number; x: number; y: number; flip: boolean };
type Tray = 'seeds' | 'shop' | 'band' | 'goals' | 'friends';
const PART_NAME: Record<Part, string> = { guitar: 'Guitar', bass: 'Bass', drums: 'Drums', vocals: 'Vocals' };
interface Float { x: number; y: number; text: string; color: string; at: number }

const RES = 2.5; // sprites are drawn once at this scale, then reused
const SAVE_AFTER = 12_000, SAVE_MAX = 45_000; // few saves on purpose: every one costs the band's Netlify credits
const TALL: Record<string, number> = { fence: 32, vinyl: 0, lights: 62, amp: 40, barrel: 46, drums: 48, pond: 14, van: 62, ramp: 36, wall: 88, stage: 118, gold: 46, gnome: 54, neon: 54 };
/** "Reduce motion" on the device: no sparkles, swaying or light show. What zombies do is the game itself, so that keeps moving. */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (n: number) => n.toLocaleString('en-US');
export function timeLeft(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${Math.max(1, s)}s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
}
/** The same for menus, where 7h 58m may as well be 8h */
const roughly = (ms: number) => timeLeft(ms < 3_600_000 ? ms : Math.round(ms / 900_000) * 900_000);
const wx = (x: number, y: number) => (x - y) * TW / 2, wy = (x: number, y: number) => (x + y) * TH / 2;
const hash = (x: number, y: number) => Math.abs(Math.imul(x * 374761 + y * 668265 + 11, 1274126177) >> 8);
/** 0 by day, 1 at night, by the clock on the wall */
function darkness(d = new Date()): number {
  const t = d.getHours() + d.getMinutes() / 60;
  if (t >= 7.5 && t <= 17) return 0;
  if (t > 17 && t < 20) return (t - 17) / 3;
  if (t > 5.5 && t < 7.5) return (7.5 - t) / 2;
  return 1;
}
function deviceId(): string {
  try {
    let d = localStorage.getItem('bts-farm-dev');
    if (!d) { d = Math.random().toString(36).slice(2, 12); localStorage.setItem('bts-farm-dev', d); }
    return d;
  } catch { return 'x' + Math.random().toString(36).slice(2, 10); }
}

export class FarmGame {
  root: HTMLElement;
  onExit = () => {};
  onSignedOut = () => {};
  private canvas = h('canvas', { class: 'farm-canvas', role: 'img', 'aria-label': 'Your farm' });
  private c = this.canvas.getContext('2d')!;
  private mine: Farm = newFarm();
  private view!: View;
  private friends: Friend[] = [];
  private left: Record<string, number> = {};
  private skew = 0; // the server's clock minus this device's, so grow times agree everywhere
  private cam = { x: 0, y: 0, z: 1 };
  private tool: Tool | null = null;
  private picked: Item | null = null;
  private pickedZombie: number | null = null;
  private tray: Tray | null = null;
  private bandTab: 'gigs' | 'crew' = 'gigs';
  private booking: { venue: Venue; ids: number[] } | null = null;
  private lastJobs = 0;
  private told = false; // that the band is back
  private walkers = new Map<number, Walker>();
  private floats: Float[] = [];
  private bubble: { x: number; y: number; text: string; until: number } | null = null;
  private hover: { x: number; y: number } | null = null;
  private sprites = new Map<string, HTMLCanvasElement>();
  private ground: { size: number; img: HTMLCanvasElement } | null = null;
  private raf = 0;
  private last = 0;
  private dead = false;
  private loaded = false;
  private hiddenAt = 0;
  // saving
  private rev = 0;
  private dirty = false;
  private dirtySince = 0;
  private saving = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private dev = deviceId();
  // parts of the screen that change
  private el = {
    title: h('b'), level: h('span', { class: 'fr-level' }), bar: h('i'), coins: h('span'), vibe: h('span', { class: 'fr-vibe' }), goal: h('button', { type: 'button', class: 'fr-goal', onclick: () => this.openTray('goals') }),
    dock: h('nav', { class: 'fr-dock', 'aria-label': 'Farm' }), tray: h('div', { class: 'fr-tray' }), bar2: h('div', { class: 'fr-bar', role: 'group' }), live: h('div', { class: 'fr-live', 'aria-live': 'polite' }),
  };

  constructor(private user: string) {
    const coinIcon = this.icon(26, 26, (c) => { c.translate(13, 13); coin(c, 11); });
    this.root = h('div', { class: 'farm' }, this.canvas,
      h('div', { class: 'fr-top' },
        h('button', { type: 'button', class: 'fr-back', 'aria-label': 'Back', onclick: () => this.back() }, h('span', { class: 'fr-arrow', 'aria-hidden': 'true' })),
        h('div', { class: 'fr-chip fr-name' }, this.el.title, h('div', { class: 'fr-lv' }, this.el.level, h('div', { class: 'fr-xp' }, this.el.bar))),
        h('div', { class: 'fr-chip fr-money' }, h('div', { class: 'fr-coins' }, coinIcon, this.el.coins), this.el.vibe)),
      this.el.goal, h('div', { class: 'fr-bottom' }, this.el.bar2, this.el.tray, this.el.dock), this.el.live);
    this.view = { farm: this.mine, name: user, key: '', kind: 'mine', left: 0 };
  }

  now() { return Date.now() + this.skew; }

  // ---------- start and stop ----------
  async start() {
    // straight on the page: #app sits below some themes' own bars
    document.body.append(this.root);
    document.body.classList.add('farm-open');
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onCancel);
    this.canvas.addEventListener('pointerleave', this.onLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('storage', this.onStorage);
    window.addEventListener('pagehide', this.flush);
    document.addEventListener('visibilitychange', this.onVisible);
    this.resize();
    const local = this.readLocal();
    if (local) { this.mine = local.farm; this.rev = local.rev; this.dirty = local.dirty; this.skew = local.skew; }
    this.show({ farm: this.mine, name: this.user, key: '', kind: 'mine', left: 0 });
    this.raf = requestAnimationFrame(this.frame);
    await this.load(true);
  }
  destroy() {
    if (this.dead) return;
    this.flush();
    this.dead = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    document.body.classList.remove('farm-open');
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('storage', this.onStorage);
    window.removeEventListener('pagehide', this.flush);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.root.remove();
  }
  private back() { if (this.view.kind !== 'mine') this.goHome(); else this.onExit(); }

  // ---------- loading and saving ----------
  private get localKey() { return 'bts-farm-' + this.user.trim().toLowerCase(); }
  private readLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(this.localKey) ?? 'null');
      const farm = cleanFarm(d?.farm);
      return farm ? { farm, rev: Number(d.rev) || 0, dirty: !!d.dirty, skew: Number(d.skew) || 0 } : null;
    } catch { return null; }
  }
  private writeLocal() {
    try { localStorage.setItem(this.localKey, JSON.stringify({ farm: this.mine, rev: this.rev, dirty: this.dirty, skew: this.skew })); } catch { /* full or blocked: the server still has it */ }
  }
  private async call(path: string, init?: RequestInit): Promise<{ status: number; body: any }> {
    const r = await fetch(path, { ...init, headers: { 'content-type': 'application/json' } });
    const body = await r.json().catch(() => ({}));
    if (r.status === 401 && !this.dead) this.onSignedOut();
    return { status: r.status, body };
  }
  private async load(first = false) {
    let r;
    try { r = await this.call('/api/farm'); } catch { r = null; }
    if (this.dead || r?.status === 401) return;
    if (!r || r.status !== 200) {
      if (first) toast('Can’t reach the server. Your farm is saved on this device for now.', 5000);
      this.catchUp(); this.loaded = true;
      return;
    }
    const b = r.body;
    this.skew = (Number(b.now) || Date.now()) - Date.now();
    this.friends = Array.isArray(b.friends) ? b.friends : [];
    this.left = b.left ?? {};
    const server = cleanFarm(b.me?.farm);
    if (server && !(this.dirty && this.rev === b.me.rev)) {
      // this device has nothing newer, so take the band's copy (it may come from their other device)
      if (b.me.rev !== this.rev || !this.dirty) { this.adopt(server, b.me.rev); }
    } else if (!server || this.dirty) { this.dirty = true; this.save(); }
    this.takeWaters(b.me?.waters ?? []);
    this.catchUp();
    this.loaded = true;
    this.writeLocal();
    this.refresh();
    if (first && !server && !this.readLocal()?.farm.stats.planted) this.say('Welcome to Riff Ranch. Tap a plot to plant something.');
  }
  private adopt(f: Farm, rev: number) {
    this.mine = f; this.rev = rev; this.dirty = false;
    if (this.view.kind === 'mine') { this.view.farm = f; this.syncWalkers(); this.picked = null; if (this.tool?.t === 'ghost' && this.tool.id) this.tool = null; }
    this.writeLocal();
  }
  private takeWaters(waters: Water[]) {
    const who = applyWaters(this.mine, waters);
    if (!who.length) return;
    const names = [...new Set(who)];
    toast(`${names.join(' and ')} watered ${who.length === 1 ? 'a crop' : who.length + ' crops'} for you`, 4500);
    this.changed();
  }
  /** What the farmhands did while the farm was closed, told once */
  private catchUp() {
    const done = runJobs(this.mine, this.now()), picked = done.filter((w) => w.coins !== undefined);
    if (!done.length) return;
    if (picked.length) toast(`Your crew picked ${picked.length} crop${picked.length === 1 ? '' : 's'} while you were away: +${fmt(picked.reduce((s, w) => s + w.coins!, 0))}`, 5000);
    this.changed(true);
  }
  /** Farm jobs and the band's return, a few times a minute while the farm is open */
  private tick() {
    const now = this.now();
    if (this.loaded) {
      const before = levelOf(this.mine.xp).level, done = runJobs(this.mine, now);
      for (const w of done.slice(-6)) {
        const k = this.view.kind === 'mine' ? this.walkers.get(w.z) : undefined;
        if (this.view.kind === 'mine' && w.coins) this.float(w.x + .5, w.y + .5, `+${fmt(w.coins)}`, '#ffe08a');
        if (k && !k.path.length && !k.p) { const to = this.route(k, [[w.x, w.y]]); if (to) { k.path = to; k.spot = null; k.wait = 0; k.act = this.mine.zombies.find((z) => z.i === w.z)?.job === 'water' ? 'water' : 'pick'; } }
      }
      if (done.length) { this.levelCheck(before); this.changed(true); }
      if (gigDone(this.mine, now) && !this.told) { this.told = true; toast('The band is back from the gig! Open Band to hear how it went', 6000); this.refresh(); }
    }
    if (this.tray === 'band' && !this.booking && this.mine.gig && !gigDone(this.mine, now)) this.renderTray();
    else if (this.view.kind === 'mine') this.renderDock();
  }
  /** Call after every change to my farm. later: it can be worked out again from the last save, so there is no hurry to send it */
  private changed(later = false) {
    const done = claimGoals(this.mine);
    for (const g of done) toast(`Goal done: ${g.text}. +${fmt(g.reward)} coins`, 4500);
    this.dirty = true;
    this.dirtySince ||= Date.now();
    this.writeLocal();
    if (later && !done.length) { this.refresh(); return; }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), Math.max(0, Math.min(SAVE_AFTER, this.dirtySince + SAVE_MAX - Date.now())));
    this.refresh();
  }
  private async save(keepalive = false) {
    if (!this.dirty || (this.saving && !keepalive)) return;
    clearTimeout(this.timer);
    this.saving = true; this.dirty = false; this.dirtySince = 0;
    let ok = false;
    try {
      const { status, body } = await this.call('/api/farm', { method: 'PUT', keepalive, body: JSON.stringify({ farm: this.mine, rev: this.rev, dev: this.dev }) });
      ok = status === 200;
      if (ok) { this.rev = body.rev; if (!this.dead) this.takeWaters(body.waters ?? []); }
      else if (status === 409) {
        const f = cleanFarm(body.farm);
        if (f && !this.dead) { ok = true; this.adopt(f, body.rev); toast('Your farm was changed on another device, so that one is shown here now.', 5000); this.refresh(); }
      }
    } catch { /* offline: tried again below */ }
    this.saving = false;
    if (!ok) this.dirty = true;
    this.writeLocal();
    if (this.dirty && !this.dead) { this.dirtySince ||= Date.now(); clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), ok ? SAVE_AFTER : 30_000); }
  }
  private flush = () => { if (this.dirty) void this.save(true); };
  private onVisible = () => {
    if (document.hidden) { this.hiddenAt = Date.now(); this.flush(); cancelAnimationFrame(this.raf); return; }
    cancelAnimationFrame(this.raf); this.last = 0; this.raf = requestAnimationFrame(this.frame);
    if (Date.now() - this.hiddenAt > 60_000 && !this.saving) void this.load();
  };
  /** The same farm open in another tab */
  private onStorage = (e: StorageEvent) => {
    if (e.key !== this.localKey) return;
    const l = this.readLocal();
    if (l) { this.mine = l.farm; this.rev = l.rev; this.dirty = false; if (this.view.kind === 'mine') { this.view.farm = l.farm; this.picked = null; this.syncWalkers(); } this.refresh(); }
  };

  // ---------- visiting ----------
  private show(v: View) {
    this.view = v;
    this.tool = null; this.picked = null; this.pickedZombie = null; this.tray = null; this.booking = null; this.bubble = null; this.floats = [];
    this.walkers.clear();
    for (const k of this.sprites.keys()) if (k[0] === 'z') this.sprites.delete(k);
    this.syncWalkers();
    this.fitCamera();
    this.canvas.setAttribute('aria-label', v.kind === 'mine' ? 'Your farm' : `${v.name}’s farm`);
    this.refresh();
  }
  private goHome() { this.show({ farm: this.mine, name: this.user, key: '', kind: 'mine', left: 0 }); }
  private async visit(f: Friend) {
    try {
      const { status, body } = await this.call('/api/farm?of=' + encodeURIComponent(f.key));
      const farm = cleanFarm(body.farm);
      if (status !== 200 || !farm) { if (status !== 401) toast(`${f.name}’s farm can’t be opened right now`); return; }
      applyWaters(farm, body.waters ?? []);
      this.skew = (Number(body.now) || Date.now()) - Date.now();
      this.left[f.key] = body.left ?? 0;
      this.show({ farm, name: body.name ?? f.name, key: f.key, kind: 'friend', left: body.left ?? 0 });
    } catch { toast('Can’t reach the server. Try again in a moment.'); }
  }
  private visitMort() {
    this.show({ farm: mortFarm(this.now()), name: 'Old Mort', key: 'mort', kind: 'mort', left: watersLeft(this.mine.mort, this.now()) });
  }
  private async water(it: Item) {
    const v = this.view, g = it.c;
    if (!g) return;
    if (isReady(g, this.now())) { this.tip(it, 'Ready to harvest, but it isn’t yours'); return; }
    if (g.w) { this.tip(it, `Watered already, ${timeLeft(readyAt(g) - this.now())} left`); return; }
    if (v.left <= 0) { this.tip(it, 'Your watering can is empty. Come back tomorrow'); return; }
    if (v.kind === 'mort') this.mine.mort = [...this.mine.mort.filter((t) => this.now() - t < WATER.windowMs), this.now()];
    else {
      g.w = this.user; // shown right away, taken back if the server says no
      try {
        const { status, body } = await this.call('/api/farm', { method: 'POST', body: JSON.stringify({ of: v.key, x: it.x, y: it.y, t: g.t }) });
        if (status !== 200) { delete g.w; if (status === 429) v.left = 0; if (status !== 401) toast(body.error ?? 'That didn’t work'); this.refresh(); return; }
        if (typeof body.left === 'number') this.left[v.key] = body.left;
      } catch { delete g.w; toast('Can’t reach the server. Try again in a moment.'); return; }
    }
    applyWaters(v.farm, [{ x: it.x, y: it.y, t: g.t, by: this.user, at: this.now() }]);
    g.w = this.user;
    v.left--;
    rewardWater(this.mine);
    this.float(it.x + .5, it.y + .5, `+${WATER.coins}`, '#8fe3ff');
    this.changed();
  }

  // ---------- doing things on my farm ----------
  private levelCheck(before: number) {
    const { level } = levelOf(this.mine.xp);
    if (level <= before) return;
    const news = CROPS.filter((c) => c.level > before && c.level <= level).map((c) => c.name);
    toast(`Level ${level}! ${news.length ? 'New seeds: ' + news.join(', ') : `You can have ${plotLimit(this.mine)} plots now`}`, 5000);
  }
  private act(fn: () => string): boolean {
    const before = levelOf(this.mine.xp).level;
    const why = fn();
    if (why) { this.say(why); return false; }
    this.levelCheck(before);
    this.changed();
    return true;
  }
  private reap(it: Item) {
    const before = levelOf(this.mine.xp).level, r = harvest(this.mine, it, this.now());
    if (!r) return;
    if (r.zombie) {
      this.walkers.set(r.zombie.i, { ...this.walkerAt(it.x, it.y), bang: 2.6, wait: 3 });
      toast(`${r.zombie.name} clawed out of the dirt and joined the crew!`, 5000);
      this.float(it.x + .5, it.y + .5, `+${r.xp} xp`, '#c9f29b');
    } else this.float(it.x + .5, it.y + .5, `+${fmt(r.coins)}`, '#ffe08a');
    this.levelCheck(before);
    this.changed();
  }
  /** What dragging or tapping does on a tile with the current tool; null when it does nothing there */
  private action(x: number, y: number): (() => void) | null {
    if (this.view.kind !== 'mine') return null;
    const f = this.mine, it = itemAt(f, x, y), t = this.tool;
    if (it && isReady(it.c, this.now())) return () => this.reap(it);
    if (t?.t === 'seed' && it?.k === 'plot' && !it.c) return () => { if (this.act(() => plant(f, it, t.k, this.now()))) this.float(x + .5, y + .5, `-${cropOf(t.k)!.cost}`, '#fff3d6'); };
    if (t?.t === 'paint' && !it && fits(f, t.k, x, y)) return () => { this.act(() => place(f, t.k, x, y)); };
    return null;
  }
  private tap(sx: number, sy: number) {
    this.bubble = null;
    const w = this.toWorld(sx, sy), { x, y } = this.tileAt(w), t = this.tool, f = this.view.farm;
    if (t?.t === 'ghost') { this.moveGhost(x, y); return; }
    const act = this.action(x, y);
    if (act) { act(); return; }
    if (t) {
      const it = itemAt(f, x, y);
      if (it?.c) this.growTip(it); else if (t.t === 'seed') this.say(it?.k === 'plot' ? '' : 'Seeds go in a plot. Get more plots under Decorate'); else if (it) this.say('Something is in the way');
      return;
    }
    const z = this.zombieAt(w);
    if (z) { this.greet(z); return; }
    const it = itemAt(f, x, y) ?? this.decoUnder(w);
    this.picked = null; this.pickedZombie = null;
    if (this.view.kind !== 'mine') { if (it?.c) void this.water(it); this.refresh(); return; }
    if (it?.c) this.growTip(it);
    else if (it?.k === 'plot') { this.picked = it; this.tray = 'seeds'; }
    else if (it) { this.picked = it; this.tray = null; }
    else this.tray = null;
    this.refresh();
  }
  private growTip(it: Item) {
    const g = it.c!, c = cropOf(g.k)!;
    this.tip(it, `${c.name}: ${timeLeft(readyAt(g) - this.now())} left${g.n > 1 ? `, ${g.n} harvests` : ''}${g.w ? `. Watered by ${g.w}` : ''}`);
  }
  private greet(id: number) {
    const w = this.walkers.get(id), z = this.view.farm.zombies.find((q) => q.i === id);
    if (!w || !z) return;
    w.bang = 1.8; if (!w.p && !w.busy) w.wait = Math.max(w.wait, 2.2);
    this.picked = null; this.tray = null;
    this.pickedZombie = id;
    this.live(`${z.name} throws the horns`);
    this.refresh();
  }
  private pick(k: Item['k']) {
    if (PAINTED.includes(k)) { this.tool = { t: 'paint', k }; this.tray = null; this.refresh(); return; }
    // start in the middle of the screen, or the nearest free spot to it
    const m = this.tileAt(this.toWorld(this.w / 2, this.h / 2)), f = this.mine;
    let best = { x: Math.max(0, Math.min(f.size - 1, m.x)), y: Math.max(0, Math.min(f.size - 1, m.y)), flip: false }, dist = Infinity;
    for (const flip of [false, true]) for (let x = 0; x < f.size; x++) for (let y = 0; y < f.size; y++) {
      const q = (x - m.x) ** 2 + (y - m.y) ** 2 + (flip ? .5 : 0);
      if (q < dist && fits(f, k, x, y, flip)) { best = { x, y, flip }; dist = q; }
    }
    this.tool = { t: 'ghost', k, ...best };
    this.tray = null;
    this.refresh();
  }
  private moveGhost(x: number, y: number) {
    const t = this.tool; if (t?.t !== 'ghost') return;
    const s = sizeOf(t.k, t.flip), n = this.mine.size;
    t.x = Math.max(0, Math.min(n - s.w, x - Math.floor((s.w - 1) / 2))); t.y = Math.max(0, Math.min(n - s.d, y - Math.floor((s.d - 1) / 2)));
    this.refresh();
  }
  private confirmGhost() {
    const t = this.tool; if (t?.t !== 'ghost') return;
    const ok = this.act(() => (t.id ? move(this.mine, t.id, t.x, t.y, t.flip) : place(this.mine, t.k, t.x, t.y, t.flip)));
    if (!ok) return;
    if (!t.id) { const s = sizeOf(t.k, t.flip); this.float(t.x + s.w / 2, t.y + s.d / 2, `+${decoOf(t.k)!.vibe} vibe`, '#c3a6ff'); }
    for (const w of this.walkers.values()) { w.path = []; if (this.blocked(w.x, w.y) || w.spot?.item === t.id) Object.assign(w, this.walkerAt(...this.freeTile())); }
    this.tool = null;
    this.refresh();
  }

  // ---------- zombies wander ----------
  private walkerAt(x: number, y: number): Walker { return { x, y, nx: x, ny: y, p: 0, wait: Math.random() * 3, phase: 0, dx: 1, dy: 0, bang: 0, blink: Math.random() * 5, path: [], spot: null, busy: 0, act: null }; }
  private blocked(x: number, y: number) {
    const f = this.view.farm;
    if (x < 0 || y < 0 || x >= f.size || y >= f.size) return true;
    const it = itemAt(f, x, y);
    return !!it && it.k !== 'plot' && it.k !== 'vinyl';
  }
  private freeTile(): [number, number] {
    const n = this.view.farm.size;
    for (let i = 0; i < 80; i++) { const x = Math.floor(Math.random() * n), y = Math.floor(Math.random() * n); if (!this.blocked(x, y) && (i > 40 || !itemAt(this.view.farm, x, y))) return [x, y]; }
    return [0, 0];
  }
  private syncWalkers() {
    const f = this.view.farm, ids = new Set(f.zombies.filter((z) => !isAway(f, z.i)).map((z) => z.i));
    for (const id of this.walkers.keys()) if (!ids.has(id)) this.walkers.delete(id);
    for (const id of ids) if (!this.walkers.has(id)) this.walkers.set(id, this.walkerAt(...this.freeTile()));
  }
  /** The shortest way over free ground to any of these tiles; [] when already there, null when there is none */
  private route(from: { x: number; y: number }, to: [number, number][]): [number, number][] | null {
    const n = this.view.farm.size, goal = new Set(to.map(([x, y]) => x + y * n)), prev = new Map<number, number>(), start = from.x + from.y * n;
    if (goal.has(start)) return [];
    const queue = [start]; prev.set(start, -1);
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i], x = at % n, y = Math.floor(at / n);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy, k = X + Y * n;
        if (this.blocked(X, Y) || prev.has(k)) continue;
        prev.set(k, at);
        if (goal.has(k)) { const path: [number, number][] = []; for (let q = k; q !== start; q = prev.get(q)!) path.unshift([q % n, Math.floor(q / n)]); return path; }
        queue.push(k);
      }
    }
    return null;
  }
  /** Everything on the farm a zombie could be doing something with */
  private spots(): Spot[] {
    const out: Spot[] = [];
    for (const it of this.view.farm.items) {
      const m = it.f ? -1 : 1, s = sizeOf(it.k, it.f), mid = it.x + it.y + (s.w + s.d) / 2;
      const add = (slot: number, act: Act, at: Spot['at'], after = .1, face: 1 | -1 = 1) => out.push({ item: it.i, slot, act, at: (t) => { const q = at(t); return { x: q.x * m, y: q.y, rot: (q.rot ?? 0) * m, air: q.air, ...(q.face ? { face: (q.face * m) as 1 | -1 } : {}) }; }, key: mid + after, face: (face * m) as 1 | -1 });
      const still = (x: number, y: number) => () => ({ x, y });
      if (it.k === 'ramp') add(0, 'skate', (t) => {
        // back and forth, off the lip into the air at each end, turning round up there
        const a = t * 2, k = Math.sin(a) * 1.14, side = Math.sign(k) || 1, run = Math.min(1, Math.abs(k)), up = Math.max(0, Math.abs(k) - 1) / .14, x = side * run * 1.2, z = 34 * Math.pow(Math.min(1, Math.abs(x) / 1.15), 2.6) + 2;
        return { x: wx(x, .1), y: wy(x, .1) - z - 3 - Math.sqrt(up) * 30, rot: .3 * (1 - run) + side * -Math.pow(run, 1.7) * .95 * (1 - up * .45), face: Math.cos(a) >= 0 ? 1 : -1, air: up };
      });
      else if (it.k === 'drums') add(0, 'drum', still(0, -11), -.1);
      else if (it.k === 'stage') { add(0, 'drum', still(0, -38), .05); add(1, 'sing', still(wx(-.75, .8), wy(-.75, .8) - 16), .2); add(2, 'guitar', still(wx(-1.3, .1), wy(-1.3, .1) - 16), .1); add(3, 'bass', still(wx(1.2, -.1), wy(1.2, -.1) - 16), .15, -1); }
      else if (it.k === 'barrel') { add(0, 'warm', still(-34, 5), .2); add(1, 'warm', still(34, 5), .2, -1); }
      else if (it.k === 'pond') add(0, 'fish', still(-52, 6), .3);
      else if (it.k === 'amp') add(0, 'guitar', still(-20, 21), .4);
      else if (it.k === 'wall') { add(0, 'guitar', still(-46, 20), .4); add(1, 'bass', still(-8, 34), .5); }
    }
    return out;
  }
  /** Free tiles right around a decoration */
  private around(id: number): [number, number][] {
    const it = this.view.farm.items.find((q) => q.i === id); if (!it) return [];
    const s = sizeOf(it.k, it.f), out: [number, number][] = [];
    for (let x = it.x - 1; x <= it.x + s.w; x++) for (let y = it.y - 1; y <= it.y + s.d; y++) if ((x < it.x || y < it.y || x >= it.x + s.w || y >= it.y + s.d) && !this.blocked(x, y)) out.push([x, y]);
    return out;
  }
  /** What to do next: farmhands go to the crops, the rest mostly find something to play with */
  private decide(id: number, w: Walker) {
    const f = this.view.farm, z = f.zombies.find((q) => q.i === id);
    if (z?.job === 'harvest' || z?.job === 'water') {
      const crops = f.items.filter((i) => i.c && (z.job === 'water' || i.c.k !== 'vest')), it = crops[Math.floor(Math.random() * crops.length)], path = it && this.route(w, [[it.x, it.y]]);
      if (path) { w.path = path; w.act = z.job === 'water' ? 'water' : 'pick'; if (!path.length) this.arrive(w); return; }
    }
    if (Math.random() < .75) {
      const taken = new Set([...this.walkers.values()].filter((q) => q.spot).map((q) => q.spot!.item + '/' + q.spot!.slot)), free = this.spots().filter((q) => !taken.has(q.item + '/' + q.slot));
      const spot = free[Math.floor(Math.random() * free.length)], path = spot && this.route(w, this.around(spot.item));
      if (path) { w.path = path; w.spot = spot; w.act = spot.act; if (!path.length) this.arrive(w); return; }
    }
    // a stroll
    const [x, y] = this.freeTile(), path = this.route(w, [[x, y]]);
    w.act = null; w.path = path ? path.slice(0, 6) : [];
    if (!w.path.length) w.wait = 2;
  }
  private arrive(w: Walker) {
    if (w.act) w.busy = w.spot ? 14 + Math.random() * 22 : 3.5;
    else { w.wait = 1 + Math.random() * 3; if (Math.random() < .35) w.bang = 1.4; }
  }
  private stepWalkers(dt: number) {
    for (const [id, w] of this.walkers) {
      w.bang = Math.max(0, w.bang - dt);
      w.blink -= dt; if (w.blink < -.14) w.blink = 2 + Math.random() * 4;
      if (w.busy > 0) {
        w.busy -= dt; w.phase += dt * 5.5;
        if (w.busy <= 0) { w.busy = 0; w.spot = null; w.act = null; w.phase = 0; w.wait = .5 + Math.random() * 1.5; }
        continue;
      }
      if (w.p > 0) {
        w.p += dt * .62; w.phase += dt * 5.5;
        if (w.p < 1) continue;
        w.x = w.nx; w.y = w.ny; w.p = 0;
        if (!w.path.length) { this.arrive(w); continue; }
      } else { if ((w.wait -= dt) > 0) { w.phase = 0; continue; } if (!w.path.length) { this.decide(id, w); if (!w.path.length) continue; } }
      const [x, y] = w.path.shift()!;
      if (this.blocked(x, y)) { w.path = []; w.spot = null; w.act = null; w.wait = 1; continue; }
      w.dx = x - w.x; w.dy = y - w.y; w.nx = x; w.ny = y; w.p = .001;
    }
  }
  /** Where a zombie is drawn, in pixels on the ground, and how far to the front it stands */
  private walkerPos(w: Walker): { X: number; Y: number; key: number; rot: number; face?: 1 | -1; air?: number } {
    if (w.busy > 0 && w.spot) {
      const it = this.view.farm.items.find((q) => q.i === w.spot!.item);
      if (it) { const s = sizeOf(it.k, it.f), o = w.spot.at(w.phase / 5.5); return { X: wx(it.x + s.w / 2, it.y + s.d / 2) + o.x, Y: wy(it.x + s.w / 2, it.y + s.d / 2) + o.y, key: w.spot.key, rot: o.rot ?? 0, face: o.face, air: o.air }; }
    }
    const x = w.x + (w.nx - w.x) * w.p + .5, y = w.y + (w.ny - w.y) * w.p + .5;
    return { X: wx(x, y), Y: wy(x, y), key: x + y + .02, rot: 0 };
  }
  private zombieAt(p: { x: number; y: number }): number | null {
    let hit: number | null = null, front = -Infinity;
    for (const [id, w] of this.walkers) {
      const { X, Y } = this.walkerPos(w);
      if (Math.abs(p.x - X) < 17 && p.y > Y - 62 && p.y < Y + 7 && Y > front) { hit = id; front = Y; }
    }
    return hit;
  }

  // ---------- screen and camera ----------
  private w = 1; private h = 1; private dpr = 1;
  private resize = () => {
    this.w = window.innerWidth; this.h = window.innerHeight; this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.clampCamera();
  };
  private fitCamera() {
    const n = this.view.farm.size;
    this.cam.z = Math.max(.6, Math.min(1.7, Math.min(this.w / (n * TW + 30), (this.h - 230) / (n * TH + 60))));
    if (this.w < 640) this.cam.z = Math.max(this.cam.z, .85);
    this.cam.x = 0; this.cam.y = wy(n / 2, n / 2) - 6 / this.cam.z;
  }
  private clampCamera() {
    const n = this.view.farm.size, c = this.cam;
    c.z = Math.max(.45, Math.min(2.6, c.z));
    c.x = Math.max(-n * TW / 2, Math.min(n * TW / 2, c.x)); c.y = Math.max(-40, Math.min(n * TH + 40, c.y));
  }
  private toWorld(sx: number, sy: number) { return { x: (sx - this.w / 2) / this.cam.z + this.cam.x, y: (sy - this.h / 2) / this.cam.z + this.cam.y }; }
  private tileAt(p: { x: number; y: number }) { return { x: Math.floor(p.y / TH + p.x / TW), y: Math.floor(p.y / TH - p.x / TW) }; }
  /** A decoration whose picture, not only its footprint, is under this point */
  private decoUnder(p: { x: number; y: number }): Item | undefined {
    const f = this.view.farm;
    for (let up = 100; up > 0; up -= 8) {
      const t = this.tileAt({ x: p.x, y: p.y + up }), it = itemAt(f, t.x, t.y);
      if (it && it.k !== 'plot' && up <= TALL[it.k]) return it;
    }
    return undefined;
  }
  private zoomAt(sx: number, sy: number, k: number) {
    const a = this.toWorld(sx, sy);
    this.cam.z *= k; this.clampCamera();
    const b = this.toWorld(sx, sy);
    this.cam.x += a.x - b.x; this.cam.y += a.y - b.y; this.clampCamera();
  }

  // ---------- touch and mouse: drag to look around, two fingers or the wheel to zoom, drag across crops to work on them ----------
  private ptrs = new Map<number, { x: number; y: number }>();
  private drag: { mode: 'wait' | 'pan' | 'paint' | 'ghost' | 'pinch'; sx: number; sy: number; tile: { x: number; y: number }; gap: number } | null = null;
  private onDown = (e: PointerEvent) => {
    if (e.button > 0) return;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()];
      this.drag = { mode: 'pinch', sx: 0, sy: 0, tile: { x: 0, y: 0 }, gap: Math.hypot(a.x - b.x, a.y - b.y) };
    } else if (this.ptrs.size === 1) this.drag = { mode: 'wait', sx: e.clientX, sy: e.clientY, tile: this.tileAt(this.toWorld(e.clientX, e.clientY)), gap: 0 };
  };
  private onMove = (e: PointerEvent) => {
    const old = this.ptrs.get(e.pointerId), d = this.drag;
    if (!old || !d) { this.hover = e.pointerType === 'mouse' ? this.tileAt(this.toWorld(e.clientX, e.clientY)) : null; return; }
    if (d.mode === 'pinch') {
      const [a, b] = [...this.ptrs.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      old.x = e.clientX; old.y = e.clientY;
      if (this.ptrs.size < 2) return;
      const gap = Math.hypot(a.x - b.x, a.y - b.y), nx = (a.x + b.x) / 2, ny = (a.y + b.y) / 2;
      this.cam.x -= (nx - mx) / this.cam.z; this.cam.y -= (ny - my) / this.cam.z;
      this.zoomAt(nx, ny, gap / Math.max(1, d.gap)); d.gap = gap;
      return;
    }
    if (d.mode === 'wait') {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 7) return;
      const t = this.tool;
      if (t?.t === 'ghost') { const s = sizeOf(t.k, t.flip); d.mode = d.tile.x >= t.x && d.tile.y >= t.y && d.tile.x < t.x + s.w && d.tile.y < t.y + s.d ? 'ghost' : 'pan'; }
      else if (this.action(d.tile.x, d.tile.y)) { d.mode = 'paint'; this.action(d.tile.x, d.tile.y)?.(); }
      else d.mode = 'pan';
    }
    if (d.mode === 'pan') { this.cam.x -= (e.clientX - old.x) / this.cam.z; this.cam.y -= (e.clientY - old.y) / this.cam.z; this.clampCamera(); }
    else if (d.mode === 'ghost') { const q = this.tileAt(this.toWorld(e.clientX, e.clientY)); this.moveGhost(q.x, q.y); }
    else if (d.mode === 'paint') {
      const n = Math.ceil(Math.hypot(e.clientX - old.x, e.clientY - old.y) / 8) || 1;
      for (let i = 1; i <= n; i++) {
        const q = this.tileAt(this.toWorld(old.x + (e.clientX - old.x) * i / n, old.y + (e.clientY - old.y) * i / n));
        if (q.x === d.tile.x && q.y === d.tile.y) continue;
        d.tile = q; this.action(q.x, q.y)?.();
      }
    }
    old.x = e.clientX; old.y = e.clientY;
  };
  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    this.ptrs.delete(e.pointerId);
    if (d?.mode === 'wait') this.tap(e.clientX, e.clientY);
    // a finger left over from a pinch does nothing until it is lifted
    if (!this.ptrs.size) this.drag = null;
  };
  private onCancel = (e: PointerEvent) => { this.ptrs.delete(e.pointerId); if (!this.ptrs.size) this.drag = null; };
  private onLeave = () => { this.hover = null; };
  private onWheel = (e: WheelEvent) => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * .0022)); };
  private onKey = (e: KeyboardEvent) => {
    if (document.querySelector('.modal-back') || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.key === 'Escape') { if (this.tray || this.tool || this.picked || this.pickedZombie) this.clear(); else this.back(); return; }
    const k = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (k && !(e.target as HTMLElement)?.closest?.('.fr-tray')) { e.preventDefault(); this.cam.x += k[0] * 50 / this.cam.z; this.cam.y += k[1] * 50 / this.cam.z; this.clampCamera(); }
    if (e.key === '+' || e.key === '=') this.zoomAt(this.w / 2, this.h / 2, 1.15);
    if (e.key === '-') this.zoomAt(this.w / 2, this.h / 2, 1 / 1.15);
  };

  // ---------- drawing ----------
  private sprite(key: string, w: number, up: number, down: number, draw: (c: CanvasRenderingContext2D) => void) {
    let s = this.sprites.get(key);
    if (!s) {
      s = document.createElement('canvas'); s.width = Math.ceil(w * 2 * RES); s.height = Math.ceil((up + down) * RES);
      const c = s.getContext('2d')!; c.scale(RES, RES); c.translate(w, up); draw(c);
      this.sprites.set(key, s);
    }
    this.c.drawImage(s, -w, -up, w * 2, up + down);
  }
  /** A small picture for a menu */
  private icon(w: number, hgt: number, draw: (c: CanvasRenderingContext2D) => void) {
    const cv = h('canvas', { width: String(w * 2), height: String(hgt * 2), 'aria-hidden': 'true', style: `width:${w}px;height:${hgt}px` });
    const c = cv.getContext('2d')!; c.scale(2, 2); draw(c);
    return cv;
  }
  /** Grass that repeats in every direction, fixed to the ground */
  private grass: CanvasPattern[] = [];
  private grassOf(bright: boolean): CanvasPattern {
    const i = bright ? 1 : 0;
    if (!this.grass[i]) {
      const img = document.createElement('canvas'), size = 512, k = 2; img.width = img.height = size * k;
      const c = img.getContext('2d')!; c.scale(k, k); grassTexture(c, size, bright);
      this.grass[i] = this.c.createPattern(img, 'repeat')!; this.grass[i].setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
    }
    return this.grass[i];
  }
  /** The lot: brighter grass with a worn edge, a fence along the back, a few flowers */
  private drawGround() {
    const n = this.view.farm.size, W = n * TW + 60, H = n * TH + 60;
    const lot = (c: CanvasRenderingContext2D, q: number) => { c.beginPath(); c.moveTo(0, -q * .5); c.lineTo(n * TW / 2 + q, n * TH / 2); c.lineTo(0, n * TH + q * .5); c.lineTo(-n * TW / 2 - q, n * TH / 2); c.closePath(); };
    this.c.fillStyle = this.grassOf(true);
    for (const [q, col] of [[16, '#4b3a1420'], [12, '#4b3a1430'], [8, '#4b3a1440'], [4, '#3f2f1055']] as [number, string][]) { lot(this.c, q); this.c.fillStyle = col; this.c.fill(); }
    lot(this.c, 0); this.c.fillStyle = this.grassOf(true); this.c.fill();
    if (this.ground?.size !== n) {
      const img = document.createElement('canvas'), s = 2; img.width = W * s; img.height = H * s;
      const c = img.getContext('2d')!; c.scale(s, s); c.translate(W / 2, 40);
      for (let i = 0; i < n * n; i++) { const r = hash(i, n), x = (r % 97) / 97 * n, y = (r % 89) / 89 * n; if (r % 9 === 0) flower(c, wx(x, y), wy(x, y), r); else if (r % 9 === 1) tuft(c, wx(x, y), wy(x, y), .5); }
      for (let i = n; i > 0; i--) rail(c, [0, i], [0, i - 1], i);
      for (let i = 0; i < n; i++) rail(c, [i, 0], [i + 1, 0], i + 40);
      post(c, wx(n, 0), wy(n, 0));
      this.ground = { size: n, img };
    }
    this.c.drawImage(this.ground.img, -W / 2, -40, W, H);
  }
  private drawGrid(n: number) {
    const c = this.c; c.beginPath();
    for (let i = 0; i <= n; i++) { c.moveTo(wx(i, 0), wy(i, 0)); c.lineTo(wx(i, n), wy(i, n)); c.moveTo(wx(0, i), wy(0, i)); c.lineTo(wx(n, i), wy(n, i)); }
    c.strokeStyle = '#fff8d055'; c.lineWidth = 1; c.stroke();
  }
  private trees: { size: number; list: [number, number, number][] } | null = null;
  /** What grows around the farm: x, y and kind (art.ts). Only low things near the front, so nothing hides the farm. */
  private woodsOf(n: number) {
    if (this.trees?.size !== n) {
      const list: [number, number, number][] = [];
      for (let x = -11; x < n + 14; x++) for (let y = -11; y < n + 14; y++) {
        const out = Math.max(-1 - x, -1 - y), front = Math.max(x - n, y - n), h1 = hash(x + 40, y + 71), r = h1 % 100, k = (h1 >> 7) % 100;
        const back = out >= 1 && front < 2, far = front >= 6;
        const tall = k < 22 ? 0 : k < 40 ? 1 : k < 50 ? 2 : k < 62 ? 3 : k < 64 ? 4 : k < 66 ? 5 : k < 75 ? 10 : LOW_WOODS[k % 4];
        if ((back && r < 27 + out * 4) || (far && r < 27)) list.push([x + (r % 7) / 9, y + (r % 5) / 7, tall]);
        else if ((front >= 1 || out >= 0) && r > 91) list.push([x + (k % 7) / 9, y + (k % 5) / 7, LOW_WOODS[k % 4]]);
      }
      this.trees = { size: n, list: list.sort((a, b) => a[0] + a[1] - b[0] - b[1]) };
    }
    return this.trees.list;
  }
  private outline(x: number, y: number, w: number, d: number, fill: string, stroke: string) {
    const c = this.c;
    c.beginPath(); c.moveTo(wx(x, y), wy(x, y)); c.lineTo(wx(x + w, y), wy(x + w, y)); c.lineTo(wx(x + w, y + d), wy(x + w, y + d)); c.lineTo(wx(x, y + d), wy(x, y + d)); c.closePath();
    c.fillStyle = fill; c.fill(); c.strokeStyle = stroke; c.lineWidth = 2; c.stroke();
  }
  private drawStageFront(x: number, y: number, flip: boolean, t: number) {
    const c = this.c, s = sizeOf('stage', flip);
    c.save(); c.translate(wx(x + s.w / 2, y + s.d / 2), wy(x + s.w / 2, y + s.d / 2)); if (flip) c.scale(-1, 1);
    decoLive(c, 'stage', t); this.sprite('d-stagefront', 138, 215, 87, (q) => drawDeco(q, 'stagefront')); c.restore();
  }
  /** split: without the front of a stage, which is drawn after whoever plays on it */
  private drawDecoAt(k: string, x: number, y: number, flip: boolean, t: number, split = false) {
    const c = this.c, s = sizeOf(k, flip), X = wx(x + s.w / 2, y + s.d / 2), Y = wy(x + s.w / 2, y + s.d / 2);
    c.save(); c.translate(X, Y); if (flip) c.scale(-1, 1);
    const o = decoOf(k)!, half = (o.w + o.d) * TW / 4 + 26;
    this.sprite('d-' + k, half, TALL[k] + 34 + (o.w + o.d) * 9, half / 2 + 18, (q) => drawDeco(q, k));
    if (k !== 'stage') decoLive(c, k, t);
    c.restore();
    if (k === 'stage' && !split) this.drawStageFront(x, y, flip, t);
  }
  /** Zombies are drawn once for each step and headbang, then reused: a full crew would be too much for a phone otherwise */
  private drawCrew(L: Look, p: Pose) {
    const step = p.walk ? 1 + Math.floor((p.walk % (Math.PI * 2)) / (Math.PI * 2) * 10) : 0, bang = Math.round(p.bang * 5);
    this.c.scale(p.face, 1);
    this.sprite(`z${L.key}${p.back ? 'b' : ''}${p.horns ? 'h' : ''}${p.blink ? '-' : ''}${step}/${bang}${p.act ? p.act + p.beat : ''}`, 60, 80, 20, (q) => drawZombie(q, L, { ...p, face: 1, walk: step ? (step - .5) / 10 * Math.PI * 2 : 0, bang: bang / 5 }));
  }
  private frame = (ts: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    // 30 pictures a second is plenty while nobody touches anything, and easier on a phone's battery
    if (!this.ptrs.size && ts - this.last < 30) return;
    const dt = Math.min(.1, (ts - (this.last || ts)) / 1000); this.last = ts;
    this.stepWalkers(dt);
    if (ts - this.lastJobs > 3000) { this.lastJobs = ts; this.tick(); }
    this.draw(calm() ? 0 : ts / 1000);
  };
  private draw(t: number) {
    const c = this.c, { z } = this.cam, v = this.view, f = v.farm, now = this.now();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.translate(this.w / 2, this.h / 2); c.scale(z, z); c.translate(-this.cam.x, -this.cam.y);
    const tl = this.toWorld(0, 0), br = this.toWorld(this.w, this.h);
    const seen = (X: number, Y: number, m = 60) => X > tl.x - m && X < br.x + m && Y > tl.y - m / 2 && Y < br.y + m * 1.6;
    const pines = this.woodsOf(f.size), drawPine = ([x, y, kind]: [number, number, number]) => { const X = wx(x, y), Y = wy(x, y); if (!seen(X, Y, 90)) return; c.save(); c.translate(X, Y); this.sprite('w' + kind, 48, 112, 18, (q) => drawWoods(q, kind)); c.restore(); };
    c.fillStyle = this.grassOf(false); c.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    const behind = (p: [number, number, number]) => p[0] < f.size && p[1] < f.size;
    for (const p of pines) if (behind(p)) drawPine(p);
    this.drawGround();
    const t0 = this.tool;
    if (t0) this.drawGrid(f.size);
    if (this.hover && !this.drag && t0?.t !== 'ghost' && this.hover.x >= 0 && this.hover.y >= 0 && this.hover.x < f.size && this.hover.y < f.size) this.outline(this.hover.x, this.hover.y, 1, 1, '#ffffff26', '#fff3d688');

    // everything standing on the farm, back to front
    const things: { k: number; draw: () => void }[] = [];
    for (const it of f.items) {
      if (t0?.t === 'ghost' && t0.id === it.i) continue;
      const s = sizeOf(it.k, it.f), X = wx(it.x + s.w / 2, it.y + s.d / 2), Y = wy(it.x + s.w / 2, it.y + s.d / 2);
      if (!seen(X, Y, 140)) continue;
      const key = it.x + it.y + (s.w + s.d) / 2;
      if (it.k === 'plot' || it.k === 'vinyl') things.push({ k: key - 100, draw: () => {
        c.save(); c.translate(X, Y);
        if (it.k === 'vinyl') this.sprite('vinyl', 32, 18, 20, (q) => drawDeco(q, 'vinyl')); else { const wet = !!it.c?.w; this.sprite('plot' + wet, 38, 24, 22, (q) => plotTile(q, wet)); }
        c.restore();
        if (this.picked === it) this.outline(it.x, it.y, 1, 1, '#ffffff40', '#fff3d6');
      } });
      if (it.c) {
        const g = it.c, p = growth(g, now), stage = p >= 1 ? 3 : p > .55 ? 2 : p > .18 ? 1 : 0;
        things.push({ k: key, draw: () => {
          c.save(); c.translate(X, Y);
          if (stage === 3) { const b = Math.sin(t * 3 + it.x * 1.7 + it.y); c.scale(1 - b * .025, 1 + b * .035); } else if (stage) c.transform(1, 0, Math.sin(t * 1.3 + it.x) * .035, 1, 0, 0);
          this.sprite(`c-${g.k}${stage}`, 40, 98, 20, (q) => drawCrop(q, g.k, stage));
          c.restore();
          if (stage === 3) this.sparkle(X, Y - 52, t + it.x + it.y * .6);
        } });
      } else if (it.k !== 'plot' && it.k !== 'vinyl') things.push({ k: key, draw: () => { if (this.picked === it) this.outline(it.x, it.y, s.w, s.d, '#ffffff40', '#fff3d6'); this.drawDecoAt(it.k, it.x, it.y, !!it.f, t, true); } });
      if (it.k === 'stage') things.push({ k: key + .3, draw: () => this.drawStageFront(it.x, it.y, !!it.f, t) });
    }
    for (const zm of f.zombies) {
      const w = this.walkers.get(zm.i); if (!w) continue;
      const q = this.walkerPos(w), moving = w.p > 0, act = w.busy > 0 ? w.act ?? undefined : undefined;
      things.push({ k: q.key, draw: () => {
        c.save(); c.translate(q.X, q.Y); if (q.rot) c.rotate(q.rot);
        const nod = act === 'guitar' || act === 'bass' ? .35 : act === 'drum' || act === 'sing' ? .15 : 0;
        const bang = w.bang > 0 ? Math.max(0, Math.sin(w.bang * 11)) : nod ? nod * Math.max(0, Math.sin(w.phase * 1.3)) : 0;
        this.drawCrew(lookOf(zm.look), { act, beat: (q.air ?? 0) > .25 ? 4 : act ? (Math.sin(w.phase * 1.3) > 0 ? 1 : -1) : 0, walk: moving ? w.phase + .001 : 0, bang, face: act && w.spot ? q.face ?? w.spot.face : (w.dx - w.dy) >= 0 ? 1 : -1, back: moving && w.dx + w.dy < 0 && w.bang <= 0, horns: w.bang > 0 && !act, blink: w.blink < 0 });
        c.restore();
        if (act && ['guitar', 'bass', 'sing', 'drum'].includes(act)) this.note(q.X, q.Y - 58, w.phase / 5.5 + zm.i * .37, zm.i);
      } });
    }
    things.sort((a, b) => a.k - b.k).forEach((q) => q.draw());
    for (const p of pines) if (!behind(p)) drawPine(p);
    if (t0?.t === 'ghost') {
      const s = sizeOf(t0.k, t0.flip), ok = fits(this.mine, t0.k, t0.x, t0.y, t0.flip, t0.id);
      this.outline(t0.x, t0.y, s.w, s.d, ok ? '#c9f29b80' : '#ff5d4a80', ok ? '#fff3d6' : '#ff5d4a');
      c.globalAlpha = .85; this.drawDecoAt(t0.k, t0.x, t0.y, t0.flip, t); c.globalAlpha = 1;
    }
    this.night(t, f);
    this.labels();
  }
  /** A music note drifting up from whoever is playing */
  private note(x: number, y: number, t: number, n: number) {
    const k = (t * .55) % 1, c = this.c;
    c.save(); c.globalAlpha = Math.sin(k * Math.PI); c.translate(x + 16 + Math.sin(k * 5 + n) * 6, y - k * 26); c.fillStyle = ['#ffd04a', '#8fe3ff', '#ff9ad0', '#c9f29b'][n % 4]; c.strokeStyle = INK; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(2.2, 0); c.lineTo(2.2, -10); c.quadraticCurveTo(3, -7, 7, -6); c.stroke(); c.beginPath(); c.ellipse(-.5, .5, 3.4, 2.6, -.4, 0, Math.PI * 2); c.stroke(); c.fill(); c.strokeStyle = c.fillStyle; c.lineWidth = .8; c.beginPath(); c.moveTo(2.2, 0); c.lineTo(2.2, -10); c.quadraticCurveTo(3, -7, 7, -6); c.stroke(); c.restore();
  }
  private sparkle(x: number, y: number, t: number) {
    const k = (t * .6) % 1, s = Math.sin(k * Math.PI) * 5, c = this.c;
    if (s < .5) return;
    c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? s * .32 : s; c.lineTo(x + 14 + Math.sin(a) * r, y + 14 - Math.cos(a) * r); }
    c.closePath(); c.fillStyle = '#fffbe9'; c.fill();
  }
  private night(t: number, f: Farm) {
    const d = darkness(); if (d <= 0) return;
    const c = this.c, mix = (a: number) => Math.round(255 + (a - 255) * d);
    c.save(); c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.globalCompositeOperation = 'multiply'; c.fillStyle = `rgb(${mix(158)},${mix(150)},${mix(222)})`; c.fillRect(0, 0, this.w, this.h); c.restore();
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const it of f.items) {
      const gl = GLOWS[it.k]; if (!gl) continue;
      const s = sizeOf(it.k, it.f), X = wx(it.x + s.w / 2, it.y + s.d / 2), Y = wy(it.x + s.w / 2, it.y + s.d / 2);
      for (const [gx, gy, r, col] of gl) {
        const flick = it.k === 'barrel' ? 1 + Math.sin(t * 8) * .05 : 1;
        c.save(); c.translate(X + (it.f ? -gx : gx), Y + gy); c.scale(r * flick, r * flick * .8);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col); g.addColorStop(1, col + '00');
        c.globalAlpha = .42 * d; c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
      }
    }
    c.restore();
  }
  /** Numbers that float up, and speech bubbles; always the same size on screen */
  private labels() {
    const c = this.c, at = Date.now(), put = (x: number, y: number) => ({ x: (x - this.cam.x) * this.cam.z + this.w / 2, y: (y - this.cam.y) * this.cam.z + this.h / 2 });
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    this.floats = this.floats.filter((q) => at - q.at < 1300);
    for (const q of this.floats) {
      const k = (at - q.at) / 1300, p = put(wx(q.x, q.y), wy(q.x, q.y) - 30);
      c.globalAlpha = Math.min(1, (1 - k) * 2.5); c.font = '800 18px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';
      c.strokeStyle = INK; c.lineWidth = 5; c.strokeText(q.text, p.x, p.y - k * 42); c.fillStyle = q.color; c.fillText(q.text, p.x, p.y - k * 42);
    }
    c.globalAlpha = 1;
    const say = (text: string, X: number, Y: number) => {
      const p = put(X, Y); c.font = '700 13px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';
      const w = c.measureText(text).width + 22, x = Math.max(w / 2 + 6, Math.min(this.w - w / 2 - 6, p.x));
      c.beginPath(); c.roundRect(x - w / 2, p.y - 32, w, 26, 9); c.fillStyle = '#fff4d2'; c.strokeStyle = '#5a3418'; c.lineWidth = 3; c.stroke(); c.fill();
      c.beginPath(); c.moveTo(p.x - 5, p.y - 7); c.lineTo(p.x, p.y); c.lineTo(p.x + 5, p.y - 7); c.fill();
      c.fillStyle = INK; c.fillText(text, x, p.y - 18.5);
    };
    if (this.bubble && this.bubble.until > at) say(this.bubble.text, wx(this.bubble.x, this.bubble.y), wy(this.bubble.x, this.bubble.y) - 44);
    for (const z of this.view.farm.zombies) { const w = this.walkers.get(z.i); if (w && this.pickedZombie === z.i) { const q = this.walkerPos(w); say(z.name, q.X, q.Y - 66); } }
  }
  private float(x: number, y: number, text: string, color: string) { this.floats.push({ x, y, text, color, at: Date.now() }); }
  private tip(it: Item, text: string) { this.bubble = { x: it.x + .5, y: it.y + .5, text, until: Date.now() + 3200 }; this.live(text); }
  private live(text: string) { this.el.live.textContent = text; }
  private lastSay = ''; private lastSayAt = 0;
  private say(text: string) { if (!text || (text === this.lastSay && Date.now() - this.lastSayAt < 2500)) return; this.lastSay = text; this.lastSayAt = Date.now(); toast(text); }

  // ---------- menus ----------
  private clear() { this.tray = null; this.booking = null; this.tool = null; this.picked = null; this.pickedZombie = null; this.refresh(); }
  private openTray(t: Tray) { const same = this.tray === t; this.clear(); if (!same) { this.tray = t; if (t === 'friends' && this.loaded) void this.load(); } this.refresh(); }
  private refresh() {
    if (this.dead) return;
    const v = this.view, f = this.mine, lv = levelOf(v.farm.xp), e = this.el, home = v.kind === 'mine';
    this.root.classList.toggle('visiting', !home);
    e.title.textContent = home ? 'Riff Ranch' : `${v.name}’s farm`;
    e.level.textContent = `Level ${lv.level}`;
    e.bar.style.width = Math.round(lv.into / lv.need * 100) + '%';
    e.coins.textContent = fmt(f.coins);
    e.vibe.textContent = `${fmt(vibeOf(v.farm))} vibe`;
    e.vibe.title = 'Decorations add vibe. Vibe makes crops grow faster.';
    const goal = GOALS[f.goal];
    e.goal.hidden = !home || !!this.tray || !!this.tool;
    if (goal) { const [n, of] = goal.at(f); e.goal.replaceChildren(h('small', null, goal.stage), h('span', null, goal.text), h('b', null, `${fmt(Math.min(n, of))}/${fmt(of)}`)); }
    else e.goal.replaceChildren(h('small', null, 'Headliner'), h('span', null, 'You run the festival now'));
    this.renderBar(); this.renderDock(); this.renderTray();
  }
  private btn(label: string, onclick: () => void, cls = '', disabled = false) { return h('button', { type: 'button', class: 'fr-btn ' + cls, onclick, disabled }, label); }
  private renderBar() {
    const t = this.tool, f = this.mine, v = this.view, out: Node[] = [], note = (s: string) => h('span', { class: 'fr-note' }, s);
    if (t?.t === 'seed') { const c = cropOf(t.k)!; out.push(note(`Planting ${c.name.toLowerCase()}. Tap or drag over plots`), this.btn('Done', () => this.clear(), 'go')); }
    else if (t?.t === 'paint') out.push(note(t.k === 'plot' ? `Plots: ${plotCount(f)} of ${plotLimit(f)}. Tap or drag on grass` : `${decoOf(t.k)!.name}. Tap or drag on grass`), this.btn('Done', () => this.clear(), 'go'));
    else if (t?.t === 'ghost') {
      const ok = fits(f, t.k, t.x, t.y, t.flip, t.id);
      const turn = () => { t.flip = !t.flip; const q = sizeOf(t.k, t.flip); t.x = Math.max(0, Math.min(f.size - q.w, t.x)); t.y = Math.max(0, Math.min(f.size - q.d, t.y)); this.refresh(); };
      out.push(note(decoOf(t.k)!.name), this.btn('Cancel', () => this.clear()), this.btn('Turn', turn), this.btn(t.id ? 'Put here' : decoOf(t.k)!.gig ? 'Put here' : `Buy for ${fmt(decoOf(t.k)!.cost)}`, () => this.confirmGhost(), 'go', !ok));
    } else if (this.pickedZombie !== null) {
      const z = v.farm.zombies.find((q) => q.i === this.pickedZombie);
      if (z) out.push(note(`${z.name}: ${PART_NAME[z.part].toLowerCase()}, skill ${skillOf(z.xp)}${z.job ? `, ${JOBS.find((j) => j.id === z.job)!.name.toLowerCase()}` : ''}`), ...(v.kind === 'mine' ? [this.btn('Rename', () => void this.rename(z.i)), this.btn('Job', () => { this.clear(); this.tray = 'band'; this.bandTab = 'crew'; this.refresh(); })] : []), this.btn('Headbang', () => this.greet(z.i), 'go'));
    } else if (this.picked && this.picked.k !== 'plot') {
      const it = this.picked, d = decoOf(it.k)!;
      out.push(note(d.name), this.btn(d.gig ? 'Put away' : `Sell for ${fmt(refundOf(it.k))}`, () => void this.sell(it)), this.btn('Move', () => { this.picked = null; this.tool = { t: 'ghost', k: it.k, id: it.i, x: it.x, y: it.y, flip: !!it.f }; this.refresh(); }, 'go'));
    } else if (v.kind !== 'mine') out.push(note(v.left > 0 ? `Tap growing crops to water them: ${v.left} left today` : 'You’ve watered all you can today'), this.btn('Go home', () => this.goHome(), 'go'));
    this.el.bar2.replaceChildren(...out);
    this.el.bar2.hidden = !out.length;
  }
  private async rename(id: number) {
    const z = this.mine.zombies.find((q) => q.i === id); if (!z) return;
    const n = await promptText('Name this zombie', z.name, 'Name (up to 16 letters)');
    if (n === null || !n.trim()) return;
    const cur = this.mine.zombies.find((q) => q.i === id); if (!cur) return;
    cur.name = zombieName(n); this.changed();
  }
  private async sell(it: Item) {
    if (refundOf(it.k) >= 1000 && !(await confirmBox(`Sell the ${decoOf(it.k)!.name.toLowerCase()}?`, `You get ${fmt(refundOf(it.k))} coins, half of what it cost.`, 'Sell it'))) return;
    this.picked = null;
    this.act(() => remove(this.mine, it.i));
    this.refresh();
  }
  private renderDock() {
    const d = this.el.dock; d.hidden = this.view.kind !== 'mine' || !!this.tool;
    if (d.hidden) return;
    const b = (id: Tray, label: string, draw: (c: CanvasRenderingContext2D) => void) => h('button', { type: 'button', class: 'fr-tab' + (this.tray === id ? ' on' : ''), 'aria-expanded': String(this.tray === id), onclick: () => this.openTray(id) }, this.icon(44, 38, draw), label);
    if (!d.childElementCount || d.dataset.on !== String(this.tray) + (this.mine.gig ? gigDone(this.mine, this.now()) : '')) {
      const had = document.activeElement && d.contains(document.activeElement) ? [...d.children].indexOf(document.activeElement) : -1;
      d.dataset.on = String(this.tray) + (this.mine.gig ? gigDone(this.mine, this.now()) : '');
      d.replaceChildren(
        b('seeds', 'Plant', (c) => { c.translate(22, 34); c.scale(.72, .72); drawCrop(c, 'pick', 3); }),
        b('shop', 'Decorate', (c) => { c.translate(22, 30); c.scale(.7, .7); drawDeco(c, 'amp'); }),
        b('band', 'Band', (c) => { c.translate(20, 20); partIcon(c, 'guitar'); }),
        b('goals', 'Goals', (c) => { c.translate(22, 20); coin(c, 14); }),
        b('friends', 'Friends', (c) => { c.translate(22, 36); c.scale(.56, .56); drawZombie(c, lookOf(1), { walk: 0, bang: 0, face: 1, back: false, horns: true, blink: false }); }));
      if (this.mine.gig) d.children[2].append(h('span', { class: 'fr-badge' + (gigDone(this.mine, this.now()) ? ' go' : '') }, gigDone(this.mine, this.now()) ? 'Back!' : 'Away'));
      if (had >= 0) (d.children[had] as HTMLElement).focus();
    }
  }
  private card(art: HTMLElement, title: string, lines: string[], price: string, onclick: () => void, off = '') {
    return h('button', { type: 'button', class: 'fr-card' + (off ? ' off' : ''), onclick: () => (off ? this.say(off) : onclick()) }, art, h('b', null, title), ...lines.map((l) => h('small', null, l)), h('span', { class: 'fr-price' }, price));
  }
  private renderTray() {
    const t = this.el.tray, f = this.mine, kind = this.tray, level = levelOf(f.xp).level;
    t.hidden = !kind;
    const keep = t.dataset.kind === kind ? t.querySelector('.fr-cards')?.scrollLeft ?? 0 : 0, keepY = t.dataset.kind === kind ? t.scrollTop : 0;
    t.dataset.kind = kind ?? '';
    if (!kind) { t.replaceChildren(); return; }
    const head = (title: string, ...more: (Node | string)[]) => h('header', null, h('h2', null, title), ...more, h('button', { type: 'button', class: 'fr-x', 'aria-label': 'Close', onclick: () => this.clear() }, '✕'));
    if (kind === 'seeds') {
      const plot = this.picked?.k === 'plot' && !this.picked.c ? this.picked : null;
      const cards = CROPS.map((c) => this.card(this.icon(74, 66, (q) => { const s = c.id === 'pick' ? .92 : c.id === 'vest' ? .92 : c.id === 'cymbal' ? .68 : .78; q.translate(c.id === 'vest' ? 33 : 37, 50 + 14 * (1 - s)); q.scale(s, s); plotTile(q, false); drawCrop(q, c.id, 3); }), c.name,
        [`${roughly(c.ms * (1 - growthBonus(f)))}${c.sell ? ` · sells for ${c.sell}${c.harvests > 1 ? ` ×${c.harvests}` : ''}` : ''}`, c.note], level < c.level ? `Level ${c.level}` : fmt(c.cost), () => {
          this.tray = null; this.picked = null; this.tool = { t: 'seed', k: c.id };
          if (plot) this.action(plot.x, plot.y)?.();
          this.refresh();
        }, level < c.level ? `${c.name} unlock at level ${c.level}` : f.coins < c.cost ? 'Not enough coins' : ''));
      t.replaceChildren(head('Seeds', ...(plot ? [this.btn('Remove plot', () => { this.picked = null; this.tray = null; this.act(() => remove(f, plot.i)); this.refresh(); })] : [])), h('div', { class: 'fr-cards' }, ...cards));
    } else if (kind === 'shop') {
      const land = nextLand(f), cards: Node[] = [];
      cards.push(this.card(this.icon(74, 66, (q) => { q.translate(37, 40); plotTile(q, false); }), 'Plot', [`${plotCount(f)} of ${plotLimit(f)} used`, 'Grow things in it'], fmt(PLOT_COST), () => this.pick('plot'), plotCount(f) >= plotLimit(f) ? (level < 10 ? 'Level up for more plots' : 'That’s every plot a farm can have') : ''));
      if (land) cards.push(this.card(this.icon(74, 66, (q) => { q.translate(37, 58); q.scale(.62, .62); drawWoods(q, 0); }), 'More land', [`${f.size}×${f.size} to ${land.size}×${land.size}`, 'Pushes the woods back'], fmt(land.cost), () => void this.buyLand(), f.coins < land.cost ? 'Not enough coins' : ''));
      for (const d of [...DECOS.filter((q) => q.gig && this.mine.stash[q.id]), ...DECOS.filter((q) => !q.gig)]) cards.push(this.card(this.icon(74, 66, (q) => { const big = Math.max((d.w + d.d) * 32 + 4, TALL[d.id] + (d.w + d.d) * 10 + 8); const s = Math.min(1.05, 64 / big); q.translate(37, 32 + TALL[d.id] * s * .46); q.scale(s, s); drawDeco(q, d.id); }), d.name, [`+${d.vibe} vibe`, d.note], d.gig ? `${f.stash[d.id]} in storage` : fmt(d.cost), () => this.pick(d.id), f.coins < d.cost ? `You need ${fmt(d.cost - f.coins)} more coins` : ''));
      t.replaceChildren(head('Decorate'), h('div', { class: 'fr-cards' }, ...cards));
    } else if (kind === 'band') this.renderBand(t, head);
    else if (kind === 'goals') {
      const rows = GOALS.map((g, i) => { const [n, of] = g.at(f), done = i < f.goal, cur = i === f.goal;
        return h('li', { class: done ? 'done' : cur ? 'cur' : '' }, h('small', null, g.stage), h('span', null, g.text), h('b', null, done ? 'Done' : cur ? `${fmt(Math.min(n, of))}/${fmt(of)}` : `+${fmt(g.reward)}`)); });
      t.replaceChildren(head('From empty lot to headliner'), h('p', null, `Vibe makes crops grow ${Math.round(growthBonus(f) * 100)}% faster. Your crew of ${f.zombies.length}${f.zombies.length >= MAX_CREW ? ' (full)' : ''} adds ${Math.round(crewBonus(f) * 100)}% to every sale.`), h('ol', { class: 'fr-goals' }, ...rows));
      t.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
    } else {
      const row = (name: string, sub: string, left: number, go: () => void, look: number) => h('button', { type: 'button', class: 'fr-friend', onclick: go }, this.icon(46, 46, (c) => { c.translate(21, 66); drawZombie(c, lookOf(look), { walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false }); }),
        h('span', null, h('b', null, name), h('small', null, sub)), h('i', null, left > 0 ? `${left} to water` : 'Visit'));
      t.replaceChildren(head('Visit a farm'), h('div', { class: 'fr-friends' },
        ...this.friends.map((q) => row(q.name, `Level ${q.level} · ${q.stage} · ${q.zombies} zombie${q.zombies === 1 ? '' : 's'}`, this.left[q.key] ?? WATER.perFriend, () => void this.visit(q), hash(q.name.length, q.name.charCodeAt(0)) % 9999)),
        row('Old Mort', 'The neighbor. Been at it since the 80s', watersLeft(f.mort, this.now()), () => this.visitMort(), 1234)),
        h('p', null, this.friends.length ? `Watering a friend’s crop pays you ${WATER.coins} coins. Theirs grows faster and sells for more.` : 'Your bandmates show up here once they open Riff Ranch.'));
    }
    const cards = t.querySelector('.fr-cards'); if (cards) cards.scrollLeft = keep;
    if (kind !== 'goals') t.scrollTop = keepY;
  }
  private face(z: Zombie) { return this.icon(46, 46, (c) => { c.translate(21, 66); drawZombie(c, lookOf(z.look), { walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false }); }); }
  private partTag(p: Part) { return h('span', { class: 'fr-part' }, this.icon(24, 24, (c) => { c.translate(12, 12); c.scale(.62, .62); partIcon(c, p); }), PART_NAME[p]); }
  private renderBand(t: HTMLElement, head: (title: string, ...more: (Node | string)[]) => HTMLElement) {
    const f = this.mine, now = this.now(), g = f.gig, tab = (id: 'gigs' | 'crew', label: string) => this.btn(label, () => { this.bandTab = id; this.booking = null; this.refresh(); }, this.bandTab === id ? 'go' : '');
    const tabs = h('div', { class: 'fr-tabs' }, tab('gigs', 'Gigs'), tab('crew', `Crew (${f.zombies.length})`), h('span', null, `${fmt(f.fans)} fan${f.fans === 1 ? '' : 's'}`));
    const row = (z: Zombie, sub: string, right: Node | string, onclick: () => void, on = false, off = false) => h('button', { type: 'button', class: 'fr-friend' + (on ? ' on' : '') + (off ? ' off' : ''), 'aria-pressed': String(on), onclick }, this.face(z), h('span', null, h('b', null, z.name), h('small', null, sub)), this.partTag(z.part), right);
    if (this.bandTab === 'crew') {
      const rows = f.zombies.map((z) => {
        const away = isAway(f, z.i), job = JOBS.find((j) => j.id === z.job);
        const sel = h('select', { class: 'fr-job', 'aria-label': `Farm job for ${z.name}`, disabled: away }, h('option', { value: '' }, 'Free'), ...JOBS.map((j) => h('option', { value: j.id }, j.name)));
        sel.value = z.job ?? '';
        sel.addEventListener('change', () => { this.act(() => setJob(f, z.i, (sel.value || undefined) as Job | undefined, this.now())); const w = this.walkers.get(z.i); if (w) { w.path = []; w.spot = null; w.act = null; w.busy = 0; w.wait = 0; } });
        return h('div', { class: 'fr-friend' }, this.face(z), h('span', null, h('b', null, z.name), h('small', null, `Skill ${skillOf(z.xp)}${away ? ' · at a gig' : job ? '' : ' · free for gigs'}`)), this.partTag(z.part), sel);
      });
      t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-friends' }, ...rows), ...JOBS.map((j) => h('p', { class: 'fr-hint' }, h('b', null, j.name + ': '), j.note)));
      return;
    }
    if (g && gigDone(f, now)) {
      const v = venueOf(g.v)!, how = { rough: 'Rough night. A string broke, but they finished the set.', good: 'Good show! The crowd wants them back.', great: 'They tore the roof off!' }[g.how];
      t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-result ' + g.how }, h('h3', null, v.name), h('p', null, how),
        h('div', { class: 'fr-won' }, h('span', null, this.icon(26, 26, (c) => { c.translate(13, 13); coin(c, 11); }), `+${fmt(g.pay)}`), h('span', null, `+${g.fans} fans`), g.loot ? h('span', { class: 'rare' }, this.icon(40, 44, (c) => { c.translate(20, 40); c.scale(.68, .68); drawDeco(c, g.loot as DecoId); }), `Rare find: ${decoOf(g.loot)!.name}`) : null),
        this.btn('Welcome them home', () => this.welcome(), 'go')));
      return;
    }
    if (g) {
      const v = venueOf(g.v)!, left = g.t + g.d - now;
      t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-result' }, h('h3', null, `On the road: ${v.name}`), h('p', null, f.zombies.filter((z) => isAway(f, z.i)).map((z) => z.name).join(', ')), h('div', { class: 'fr-xp fr-long' }, h('i', { style: `width:${Math.round((1 - left / g.d) * 100)}%` })), h('p', null, `Back in ${timeLeft(left)}`)));
      return;
    }
    if (this.booking) {
      const { venue: v, ids } = this.booking, p = planGig(f, v, ids), free = f.zombies.filter((z) => !z.job), pct = (x: number) => Math.round(x * 100) + '%';
      const list = free.map((z) => { const on = ids.includes(z.i); return row(z, `Skill ${skillOf(z.xp)}`, h('i', null, on ? 'In' : 'Add'), () => { if (on) ids.splice(ids.indexOf(z.i), 1); else if (ids.length < MAX_BAND) ids.push(z.i); else this.say(`${MAX_BAND} zombies is the most that fit in the van`); this.refresh(); }, on); });
      t.replaceChildren(head(v.name, this.btn('Back', () => { this.booking = null; this.refresh(); })), h('p', null, `Pick ${v.min === MAX_BAND ? v.min : `${v.min} to ${MAX_BAND}`}. Different instruments pay more: ${p.parts} of ${PARTS.length} in the lineup.`),
        h('div', { class: 'fr-friends' }, ...(list.length ? list : [h('p', null, 'Everyone has a farm job. Free someone up under Crew.')])),
        h('div', { class: 'fr-send' }, h('span', null, ids.length ? `About ${fmt(p.pay)} coins. ${pct(p.great)} chance of a great show, ${pct(p.rough)} of a rough one` : 'Nobody picked yet'), this.btn(`Hit the road, ${timeLeft(v.ms)}`, () => { if (this.act(() => startGig(f, v.id, ids, this.now()))) { this.told = false; this.booking = null; this.tray = null; this.syncWalkers(); toast(`The band is off to the ${v.name.toLowerCase()}. Back in ${timeLeft(v.ms)}`, 4500); this.refresh(); } }, 'go', ids.length < v.min)));
      return;
    }
    const cards = VENUES.map((v) => this.card(this.icon(74, 66, (q) => { const i = VENUES.indexOf(v); q.translate(37, [60, 62, 58, 54, 55][i]); q.scale([1.5, .8, .95, .62, .3][i], [1.5, .8, .95, .62, .3][i]); if (!i) { q.translate(0, -18); partIcon(q, 'vocals'); } else drawDeco(q, ['', 'lights', 'amp', 'wall', 'stage'][i]); }), v.name,
      [`${timeLeft(v.ms)} · ${v.min}+ zombie${v.min === 1 ? '' : 's'}`, `About ${fmt(v.pay)} coins, ${v.fans} fans`, v.note], f.fans < v.needs ? `${v.needs} fans` : 'Book it', () => {
        // a good first lineup: the best on each instrument
        const free = f.zombies.filter((z) => !z.job).sort((a, b) => b.xp - a.xp), first = PARTS.map((q) => free.find((z) => z.part === q)).filter((z): z is Zombie => !!z).sort((a, b) => b.xp - a.xp);
        const ids = first.map((z) => z.i); for (const z of free) if (ids.length < v.min && !ids.includes(z.i)) ids.push(z.i);
        this.booking = { venue: v, ids }; this.refresh();
      }, f.fans < v.needs ? `${v.name} wants a band with ${v.needs} fans. You have ${f.fans}` : ''));
    t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-cards' }, ...cards));
  }
  private welcome() {
    const before = levelOf(this.mine.xp).level, r = finishGig(this.mine, this.now()); if (!r) return;
    this.told = false; this.tray = null;
    if (r.better.length) toast(`${r.better.join(' and ')} got better at playing`, 4500);
    if (r.gig.loot) toast(`${decoOf(r.gig.loot)!.name} is in storage. Place it under Decorate`, 5500);
    this.levelCheck(before); this.syncWalkers();
    for (const id of r.gig.crew) { const w = this.walkers.get(id); if (w) { w.bang = 2.4; w.wait = 2.6; } }
    this.changed();
  }
  private async buyLand() {
    const l = nextLand(this.mine); if (!l) return;
    if (l.cost >= 5000 && !(await confirmBox('Buy more land?', `${fmt(l.cost)} coins for a ${l.size}×${l.size} farm.`, 'Buy it'))) return;
    if (this.act(() => expand(this.mine))) { this.tray = null; this.fitCamera(); this.refresh(); }
  }
}
