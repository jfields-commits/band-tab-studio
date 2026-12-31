// Riff Ranch: the game on screen. The rules are in rules.ts and late.ts, the drawings in art.ts, props.ts and lateart.ts.
import './farm.css';
import { BUILDINGS, CROPS, DECOS, FINDS, GENRES, GIFT, GIFT_CROPS, GIFT_DECOS, GOALS, JOBS, MAX_BAND, MAX_CREW, MIX, PAINTED, PARTS, PLOT_COST, QUEST, RARE, RARE_NAMES, STOPS, VENUES, WATER, applyWaters, battle, battlesLeft, buyPet, buyWear, claimGoals, cleanFarm, combine, crewBonus, cropOf, decoOf, emptyTill, expand, finishGig, fits, genreOf, giftCost, giftName, gigDone, growth, growthBonus, harvest, isAway, isRare, isReady, isUp, itemAt, levelOf, levelOfBuilding, lineupOf, meetVisitor, mixChance, mortFarm, mortGift, move, newFarm, nextLand, passTime, place, planGig, plant, plotCount, plotLimit, questDone, readyAt, refundOf, remove, rewardWater, rivalOpen, runJobs, setJob, setWear, sizeOf, skillOf, startGig, stopLocked, stopOf, takeGifts, tillNow, tillPerHour, type CropId, type Farm, type Item, type Part, type Summary, type Venue, type Water, upgrade, upgradeCost, venueOf, vibeOf, visitorNow, waterPay, watersLeft, wearIn, zombieName } from './rules';
import { GLOWS, INK, LOW_WOODS, TH, TW, coin, crop, deco, decoLive, flower, grassTexture, lookFor, partIcon, plotTile, post, rail, tuft, type Act, woods, zombie } from './art';
import { noteBox, pet, rarePick, snowOver, seasonTint, turnLeaves, tourMap } from './props';
import { confirmBox, h, promptText, toast } from '../ui';
import { FarmMusic } from './music';
import { PETS, RIVALS, ROUNDS, SEASON_NAMES, SLOTS, VISITORS, WEAR, bestFriend, moodOf, petOf, pickHash, seasonAt, wearOf, weatherAt } from './world';
import { BattleShow } from './battle';

export interface Friend extends Summary {
  key: string;
  name: string;
  updated: number;
}
export interface View {
  farm: Farm;
  name: string;
  key: string;
  kind: 'mine' | 'friend' | 'mort';
  left: number; gifts?: number;
  up?: Farm; // set while looking at the Underworld: the farm above it
}
/** Somewhere to hang out: a decoration, and how to use it. at() is where the zombie is drawn, from the middle of the decoration. */
export interface Spot {
  item: number;
  slot: number;
  act: Act;
  at: (t: number) => { x: number; y: number; rot?: number; face?: 1 | -1; air?: number };
  key: number;
  face: 1 | -1;
}
export interface Walker {
  path: [number, number][];
  spot: Spot | null;
  busy: number;
  act: Act | null;
  x: number;
  y: number;
  nx: number;
  ny: number;
  p: number;
  wait: number;
  phase: number;
  dx: number;
  dy: number;
  bang: number;
  blink: number;
}
import { DATA_V, buildingOf, countOf, mixCost, rootOf } from './rules';
import { DEMO } from '../base';
import { HALL, type Act as FestAct, type Fest, MORT_ACT, festLive, placeStatue, recordDone, royaltiesDue, statueOf, takeFests } from './late';
import { type Draft, describeFarm, renderFestival, renderHall, renderMyFarm, renderRecords, royalties, statuePic } from './lateui';
import { stranger } from './lateart';
import { farmCall, farmKey } from './key';
import { EFFECTS, PEPPERS, canChoose, effectOf, hasG, junkTime, mythFrom, mythOf, ordersReady, ourBand, pathOf, stockOrders, bandTitle, bandLines, type Logo } from './early';
import { CLUB, busStops, showDone, underOf } from './big';
import { actTitle, type Player } from './late';
import { chainPost, crag, hellPlot, lavaTexture, pathPin, pepperColor } from './moreart';
import { bandRow, busButtons, buskRow, buskSpot, choose, cropIcon, drawBus, drawRoad, goDown, goUp, logoIcon, mythList, openJunk, pathBtn, renderClub, renderFarewell, renderLabel, renderNaming, renderOrders, renderPath, renderSending, renderTrip, roadThings, tapRoad, tripButton } from './moreui';
export type Tool = { t: 'seed'; k: CropId } | { t: 'paint'; k: Item['k'] } | { t: 'ghost'; k: Item['k']; id?: number; x: number; y: number; flip: boolean; h?: number };
export type Tray = 'seeds' | 'shop' | 'band' | 'goals' | 'friends' | 'visitor' | 'gift' | 'orders';
export interface Float {
  x: number;
  y: number;
  text: string;
  color: string;
  at: number;
}
export const GENRE_ACTS: Record<string, any> = { prog: 'shred', beat: 'stomp', hard: 'mill', emo: 'porch', scene: 'selfie' };

export const GENRE_SPOTS: Record<string, any> = { prog: 'board', beat: 'gym', hard: 'hall', emo: 'house', scene: 'pc' };

export const PLAY_ACTS: Record<string, any> = { guitar: 'guitar', bass: 'bass', drums: 'drum', vocals: 'sing' };

export const ACT_ICONS: Record<string, any> = { guitar: 'guitar', shred: 'guitar', porch: 'guitar', bass: 'bass', drum: 'drums', sing: 'vocals' };

export const FLAT = ['vinyl', 'ramp', 'pond', 'barrel'];

export const PART_NAME: Record<Part, string> = { guitar: 'Guitar', bass: 'Bass', drums: 'Drums', vocals: 'Vocals' };

/** Ripe crops that light up the night */
export const CROP_GLOWS: Record<string, any> = { tube: [[0, -22, 74, '#ffb45a']], ember: [[0, -22, 60, '#ff7a2a']], soul: [[0, -34, 66, '#5ff0d8']], hell: [[0, -34, 80, '#ff5a2a']] };

export const RES = 2.5;

export const SAVE_AFTER = 12_000;

export const SAVE_MAX = 45_000;

export const TALL: Record<string, any> = {
  fence: 32,
  vinyl: 0,
  lights: 62,
  amp: 40,
  barrel: 46,
  drums: 48,
  pond: 14,
  van: 62,
  ramp: 36,
  wall: 88,
  stage: 118,
  gold: 46,
  gnome: 54,
  neon: 54,
  gym: 40,
  board: 20,
  pc: 60,
  hall: 70,
  house: 116,
  barn: 108,
  garage: 74,
  merch: 80,
  boot: 46,
  calavera: 52,
  booth: 82,
  ice: 56,
  bear: 60,
  cat: 58,
  parrot: 68,
  surf: 72,
  studio: 96,
  statue: 84,
  bus: 92,
  venue: 132,
  portal: 100,
  junk: 40,
  lavalamp: 58,
  crystal: 52,
  skullfount: 62,
  throne: 68,
  organ: 112,
};

/** "Reduce motion" on the device: no sparkles, swaying or light show. What zombies do is the game itself, so that keeps moving. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const fmt = (n: number) => n.toLocaleString('en-US');

export function timeLeft(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${Math.max(1, s)}s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
}

/** The same for menus, where 7h 58m may as well be 8h */
export const roughly = (ms: number) => timeLeft(ms < 3_600_000 ? ms : Math.round(ms / 900_000) * 900_000);

export const listNames = (e?: any) => {
  let t = [...new Set(e)];
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}` : (t[0] ?? '');
};

export const wx = (x?: any, y?: any) => ((x - y) * TW) / 2;

export const wy = (x?: any, y?: any) => ((x + y) * TH) / 2;

export const hash = (x: number, y: number) => Math.abs(Math.imul(x * 374761 + y * 668265 + 11, 1274126177) >> 8);

/** 0 by day, 1 at night, by the clock on the wall */
export function darkness(d = new Date()): number {
  const t = d.getHours() + d.getMinutes() / 60;
  if (t >= 7.5 && t <= 17) return 0;
  if (t > 17 && t < 20) return (t - 17) / 3;
  if (t > 5.5 && t < 7.5) return (7.5 - t) / 2;
  return 1;
}

export function deviceId(): string {
  try {
    let d = localStorage.getItem('bts-farm-dev');
    if (!d) {
      d = Math.random().toString(36).slice(2, 12);
      localStorage.setItem('bts-farm-dev', d);
    }
    return d;
  } catch {
    return 'x' + Math.random().toString(36).slice(2, 10);
  }
}

/** An envelope with a red seal */
function letter(c: CanvasRenderingContext2D) {
  c.lineJoin = c.lineCap = 'round';
  c.fillStyle = '#fff6dc';
  c.strokeStyle = '#1d0f07';
  c.lineWidth = 2.4;
  c.beginPath();
  c.roundRect(3, 4, 22, 16, 3);
  c.fill();
  c.stroke();
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(4, 6);
  c.lineTo(14, 14);
  c.lineTo(24, 6);
  c.stroke();
  c.fillStyle = '#e8443f';
  c.lineWidth = 1.4;
  c.beginPath();
  c.arc(14, 13.6, 3.2, 0, 7);
  c.fill();
  c.stroke();
}

export class FarmGame {
  constructor(user?: any) {
    this.user = user;
    let coinIcon = this.icon(26, 26, (c) => {
      c.translate(13, 13);
      coin(c, 11);
    });
    this.root = h(
      'div',
      { class: 'farm' },
      this.canvas,
      h(
        'div',
        { class: 'fr-top' },
        h('button', { type: 'button', class: 'fr-back', 'aria-label': 'Back', onclick: () => this.back() }, h('span', { class: 'fr-arrow', 'aria-hidden': 'true' })),
        h('div', { class: 'fr-chip fr-name' }, this.el.title, h('div', { class: 'fr-lv' }, this.el.level, h('div', { class: 'fr-xp' }, this.el.bar))),
        h('div', { class: 'fr-chip fr-money' }, h('div', { class: 'fr-coins' }, coinIcon, this.el.coins), this.el.vibe),
      ),
      this.el.goal,
      h('div', { class: 'fr-sky' }, this.el.note, this.el.mail, this.el.sky),
      h('div', { class: 'fr-bottom' }, this.el.bar2, this.el.tray, this.el.dock),
      this.el.live,
    );
    this.view = { farm: this.mine, name: user, key: '', kind: 'mine', left: 0 };
  }
  user: any;
  onLostKey = () => {};
  draft: Draft | null = null;
  recTold = false;
  fests: Fest[] = [];
  festAt = 0; // when that list came from the server
  viewFests: Fest[] = [];
  keeper = false;
  touched = false; // something the player did isn't on the server yet (as opposed to the crew working by the clock)
  stale = false; // this copy of the game is older than the farm: it may not save any more
  root: HTMLElement;
  onExit = () => {};
  onSignedOut = () => {};
  canvas = h('canvas', { class: 'farm-canvas', role: 'img', 'aria-label': 'Your farm' });
  c = this.canvas.getContext('2d')!;
  mine: Farm = newFarm();
  view!: View;
  friends: Friend[] = [];
  left: Record<string, number> = {};
  skew = 0;
  // the server's clock minus this device's, so grow times agree everywhere
  cam = { x: 0, y: 0, z: 1 };
  tool: Tool | null = null;
  picked: Item | null = null;
  pickedZombie: number | null = null;
  tray: Tray | null = null;
  bandTab: 'gigs' | 'tour' | 'battle' | 'crew' | 'style' | 'combine' | 'records' | 'festival' | 'hall' | 'venue' | 'label' | 'farewell' = 'gigs';
  chat: { z: number; text: string; until: number } | null = null; // something a zombie says about the band
  chatAt = 0;
  naming: { name: string; logo: Logo; sign: boolean } | null = null;
  sending = false; // picking who plays by the road
  choosing: number | null = null; // whose specialty
  trip: { cities: string[]; ids: number[] } | null = null;
  price = 1;
  bands: { key: string; name: string; band: Player[] }[] = [];
  bandsAt = 0;
  clubTold = false;
  keep = -1;
  driving = 0; // when the bus started its lap down the road
  shopTab: any = 'things';
  friendTab: any = 'visit';
  giftTab: any = 'crop';
  giftNote = '';
  slot: any = 'hat';
  styling: any = null;
  stop: any = null;
  fight: any = null;
  stageShow: any = null;
  guest: any = null;
  greeted = -1;
  pets: Map<number, any> = new Map();
  pickedPet: any = null;
  music = new FarmMusic(
    () => this.playing(),
    () => this.musicChanged(),
  );
  goalTab: any = 'goals';
  mixing: number[] = [];
  made: any = null;
  booking: { venue: Venue; ids: number[] } | null = null;
  lastJobs = 0;
  told = false;
  // that the band is back
  walkers = new Map<number, Walker>();
  floats: Float[] = [];
  bubble: { x: number; y: number; text: string; until: number } | null = null;
  hover: { x: number; y: number } | null = null;
  sprites = new Map<string, HTMLCanvasElement>();
  ground: { size: number; img: HTMLCanvasElement } | null = null;
  raf = 0;
  last = 0;
  dead = false;
  loaded = false;
  hiddenAt = 0;
  // saving
  rev = 0;
  dirty = false;
  dirtySince = 0;
  saving = false;
  timer: ReturnType<typeof setTimeout> | undefined;
  dev = deviceId();
  el = {
    title: h('b'),
    level: h('span', { class: 'fr-level' }),
    bar: h('i'),
    coins: h('span'),
    vibe: h('span', { class: 'fr-vibe' }),
    goal: h('button', { type: 'button', class: 'fr-goal', onclick: () => this.openTray('goals') }),
    dock: h('nav', { class: 'fr-dock', 'aria-label': 'Farm' }),
    tray: h('div', { class: 'fr-tray' }),
    bar2: h('div', { class: 'fr-bar', role: 'group' }),
    live: h('div', { class: 'fr-live', 'aria-live': 'polite' }),
    sky: h('span'),
    mail: h('button', { type: 'button', class: 'fr-music fr-mail', title: 'Mail orders', onclick: () => this.openTray('orders') }),
    note: h('button', {
      type: 'button',
      class: 'fr-music',
      'aria-pressed': 'false',
      onclick: () => {
        this.music.toggle();
      },
    }),
  };
  now() {
    return Date.now() + this.skew;
  }
  /** What building and planting works on: the farm, or the one in the Underworld while you're down there */
  get land(): Farm {
    return this.view.kind === 'mine' ? this.view.farm : this.mine;
  }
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
    if (local) {
      this.mine = local.farm;
      this.rev = local.rev;
      this.dirty = local.dirty;
      this.touched = local.touched;
      this.skew = local.skew;
    } else this.wait('One moment…');
    this.show({ farm: this.mine, name: this.user, key: '', kind: 'mine', left: 0 });
    this.raf = requestAnimationFrame(this.frame);
    await this.load(true);
  }
  /** Nothing can be played before the farm is here: a blank farm must never be saved over a real one */
  wait(text: string | null, retry = false) {
    this.root.querySelector('.fr-wait')?.remove();
    if (text === null) return;
    this.root.append(h('div', { class: 'fr-wait' }, h('div', { class: 'fr-gate-in' }, h('p', null, text), retry && this.btn('Try again', () => { this.wait('One moment…'); void this.load(true); }, 'go'), this.btn('Back', () => this.onExit()))));
  }
  destroy() {
    if (!this.dead) {
      this.flush();
      this.dead = true;
      this.stageShow?.close();
      this.music.close();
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
  }
  back() {
    if (!this.stageShow) {
      if (this.view.up) goUp(this);
      else if (this.view.kind !== 'mine') {
        this.goHome();
      } else {
        this.onExit();
      }
    }
  }
  // ---------- loading and saving ----------
  get localKey() {
    return 'bts-farm-' + (farmKey()?.id ?? '');
  }
  readLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(this.localKey) ?? 'null');
      const farm = cleanFarm(d?.farm);
      return farm ? { farm, rev: Number(d.rev) || 0, dirty: !!d.dirty, touched: !!d.touched, skew: Number(d.skew) || 0 } : null;
    } catch {
      return null;
    }
  }
  writeLocal() {
    if (!this.rev) return; // never keep a farm that didn't come from the server
    try {
      localStorage.setItem(this.localKey, JSON.stringify({ farm: this.mine, rev: this.rev, dirty: this.dirty, touched: this.touched, skew: this.skew }));
    } catch {
      /* full or blocked: the server still has it */
    }
  }
  async call(path: string, init?: RequestInit): Promise<{ status: number; body: any }> {
    const { status, body } = await farmCall(path.replace('/api/farm', ''), init);
    if (status === 401 && !this.dead) this.onSignedOut();
    if (status === 403 && body.error === 'farm key' && !this.dead) this.onLostKey();
    return { status, body };
  }
  async load(first = false) {
    let r;
    try {
      r = await this.call('/api/farm');
    } catch {
      r = null;
    }
    if (this.dead || r?.status === 401) return;
    if (!r || r.status !== 200) {
      if (r?.status === 403) return;
      if (!this.rev) {
        this.wait('Can’t reach the server. Your farm is safe there.', true);
        return;
      }
      if (first) toast('Can’t reach the server. Your farm is saved on this device for now.', 5_000);
      this.catchUp();
      this.loaded = true;
      return;
    }
    const b = r.body, server = cleanFarm(b.me?.farm);
    if ((b.dv ?? 0) > DATA_V) this.outdated();
    if (!server) {
      if (!this.rev) this.wait('Your farm couldn’t be opened. Try again in a moment.', true);
      return;
    }
    this.skew = (Number(b.now) || Date.now()) - Date.now();
    this.left = b.left ?? {};
    this.keeper = !!b.keeper;
    if (b.name) this.user = b.name;
    this.meetFriends(Array.isArray(b.friends) ? b.friends : []);
    this.fests = Array.isArray(b.fests) ? b.fests : [];
    this.festAt = this.now();
    if (!this.rev) this.adopt(server, b.me.rev);
    else if (b.me.rev === this.rev) {
      if (this.dirty) void this.save();
    } else if (this.dirty && this.touched && JSON.stringify(server) !== JSON.stringify(this.mine)) await this.choose(server, b.me.rev, b.me.updated);
    else this.adopt(server, b.me.rev);
    if (this.dead) return;
    this.wait(null);
    this.takeWaters(b.me.waters ?? []);
    this.unpack(b.me.gifts ?? []);
    this.catchUp();
    this.loaded = true;
    this.payFests();
    this.writeLocal();
    this.refresh();
    if (first && !this.mine.stats.planted) this.say('Welcome to Riff Ranch. Tap a plot to plant something.');
  }
  /** This device and the server each have something the other doesn't. Only the player knows which farm to go on with. */
  async choose(server: Farm, rev: number, updated: number) {
    const at = new Date(updated).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const here = await confirmBox('Which farm do you want to keep?', `You played on two devices. This device has: ${describeFarm(this.mine)}. The other one, saved ${at}, has: ${describeFarm(server)}. The one you don’t pick is kept as a copy under Friends, My farm.`, 'Keep this device’s');
    if (this.dead) return;
    if (here) {
      this.rev = rev;
      this.dirty = true;
      await this.save(false, true);
      return;
    }
    // the server only knows its own farm, so this device's one goes there as a copy first
    const mine = this.mine;
    let half = false;
    try {
      const put = await this.call('/api/farm', { method: 'PUT', body: JSON.stringify({ farm: mine, rev, dev: this.dev, dv: DATA_V, force: true }) });
      const again = put.status === 200 && (await this.call('/api/farm', { method: 'PUT', body: JSON.stringify({ farm: server, rev: put.body.rev, dev: this.dev, dv: DATA_V, force: true }) }));
      if (put.status === 200) rev = put.body.rev;
      half = put.status === 200 && !(again && again.status === 200);
      if (again && again.status === 200) rev = again.body.rev;
    } catch { half = true; }
    this.adopt(server, rev);
    if (half) this.dirty = this.touched = true; // the farm picked still has to get to the server
  }
  restored(farm: any, rev: number) {
    const f = cleanFarm(farm);
    if (f) { this.adopt(f, rev); this.loaded = true; this.catchUp(); this.syncWalkers(); this.refresh(); }
  }
  outdated() {
    if (this.stale) return;
    this.stale = true;
    toast('There’s a newer version of Riff Ranch. Reload to keep playing; your farm is safe.', 60_000, { label: 'Reload', onClick: () => location.reload() });
  }
  /** Everyone who starts a farm shows up here by themselves; new ones get announced once */
  meetFriends(list: Friend[]) {
    this.friends = list;
    try {
      const k = 'bts-farm-met-' + (farmKey()?.id ?? ''), met: string[] | null = JSON.parse(localStorage.getItem(k) ?? 'null'), fresh = met ? list.filter((q) => !met.includes(q.key)) : [];
      if (fresh.length) toast(`${listNames(fresh.map((q) => q.name))} started a farm! Visit under Friends`, 5_000);
      if (!met || fresh.length) localStorage.setItem(k, JSON.stringify(list.map((q) => q.key)));
    } catch { /* no announcement then */ }
  }
  // ---------- festival day ----------
  payFests() {
    const me = farmKey()?.id ?? '', now = this.now();
    for (const x of takeFests(this.mine, this.fests, me, now)) {
      toast(`${x.fest.host === me ? 'Your festival' : `${x.fest.name}’s festival`} was a hit! +${fmt(x.coins)} coins and ${x.fans} fans`, 7_000);
      this.changed(false, true);
    }
    try {
      const k = 'bts-farm-fests', seen: string[] = JSON.parse(localStorage.getItem(k) ?? '[]'), news = this.fests.filter((q) => q.host !== me && now < q.start && !seen.includes(q.id));
      if (news.length) { toast(`${news[0].name} is throwing a festival! Send ${ourBand(this.mine, 'your band')} under Band, Festival`, 6_000); localStorage.setItem(k, JSON.stringify([...seen, ...news.map((q) => q.id)].slice(-60))); }
    } catch { /* fine */ }
  }
  async fest(body: unknown, done: string) {
    await this.save(); // the server looks at the saved farm: the stage and the band
    const r = await this.call('/api/farm', { method: 'POST', body: JSON.stringify(body) }).catch(() => null);
    if (r?.status === 200) { this.fests = r.body.fests; this.festAt = this.now(); toast(done, 5_000); this.refresh(); }
    else toast(r?.body.error && r.status !== 403 ? r.body.error : 'Can’t reach the server. Try again in a moment.');
  }
  /** The festival going on at the farm on screen */
  festHere(): Fest | undefined {
    const v = this.view, key = v.kind === 'mine' ? farmKey()?.id : v.key;
    return (v.kind === 'mine' ? this.fests : this.viewFests).find((q) => q.host === key && festLive(q, this.now()));
  }
  /** Who is on stage now: the bands take turns, half a minute each */
  onStage(): FestAct | null {
    const q = this.festHere();
    if (!q || !this.view.farm.items.some((i) => i.k === 'stage')) return null;
    const acts = [...q.acts, MORT_ACT];
    return acts[Math.floor(this.now() / 30_000) % acts.length];
  }
  drawFest(t: number, things: { k: number; draw: () => void }[]) {
    const act = this.onStage(), q = this.festHere(), it = this.view.farm.items.find((i) => i.k === 'stage');
    if (!act || !q || !it) return;
    const c = this.c, s = sizeOf('stage', it.f), m = it.f ? -1 : 1, X = wx(it.x + s.w / 2, it.y + s.d / 2), Y = wy(it.x + s.w / 2, it.y + s.d / 2), mid = it.x + it.y + (s.w + s.d) / 2, T = Date.now() / 1000;
    const slots: [number, number, number][] = [[wx(-0.1, 1), wy(-0.1, 1) - 16, 1], [wx(-1.3, 0.1), wy(-1.3, 0.1) - 16, 1], [wx(1.2, -0.1), wy(1.2, -0.1) - 16, -1], [wx(-0.75, 0.6), wy(-0.75, 0.6) - 16, 1]];
    const drummer = act.band.find((z) => z.part === 'drums'), rest = act.band.filter((z) => z !== drummer).slice(0, 4);
    const crew = (z: any, x: number, y: number, face: number, key: number, playing: boolean, n: number) => things.push({ k: key, draw: () => {
      const beat = Math.sin(T * 7 + n) > 0 ? 1 : -1;
      c.save(); c.translate(X + x * m, Y + y - (playing ? 0 : Math.abs(Math.sin(T * 6 + n * 1.7)) * 5));
      this.drawCrew(lookFor(z.look, z.g, z.wear), playing ? { act: PLAY_ACTS[z.part], beat, walk: 0, bang: Math.max(0, Math.sin(T * 7 + n)) * 0.35, face: face * m, back: false, horns: false, blink: false } : { walk: 0, bang: 0, face: 1, back: true, horns: n % 2 === 0, blink: false });
      c.restore();
    } });
    if (drummer) crew(drummer, 0, -38, 1, mid + 0.05, true, 9);
    rest.forEach((z, n) => crew(z, slots[n][0], slots[n][1], slots[n][2], mid + 0.12 + n * 0.02, true, n));
    // everyone else on the bill watches from the front row
    const crowd = [...q.acts, MORT_ACT].filter((a) => a.key !== act.key).flatMap((a) => a.band).slice(0, 14);
    crowd.forEach((z, n) => { const col = n % 7, row = Math.floor(n / 7), gx = -1.7 + col * 0.56 + row * 0.25, gy = 1.95 + row * 0.55; crew(z, wx(gx, gy), wy(gx, gy), 1, mid + gx + gy, false, n); });
    this.stageLabel = { text: actTitle(act), x: X, y: Y - 128 };
  }
  stageLabel: { text: string; x: number; y: number } | null = null;
  adopt(f: Farm, rev: number) {
    this.mine = f;
    this.rev = rev;
    this.dirty = false;
    this.touched = false;
    if (this.view.kind === 'mine') {
      const down = !!this.view.up && !!f.more?.under;
      this.view.up = down ? f : undefined;
      this.view.farm = down ? underOf(f) : f;
      this.syncWalkers();
      this.picked = null;
      if (this.tool?.t === 'ghost' && this.tool.id) this.tool = null;
    }
    this.writeLocal();
  }
  takeWaters(waters: Water[]) {
    const who = applyWaters(this.mine, waters);
    if (!who.length) return;
    const names = [...new Set(who)];
    toast(`${names.join(' and ')} watered ${who.length === 1 ? 'a crop' : who.length + ' crops'} for you`, 4500);
    this.changed(false, true);
  }
  unpack(t?: any) {
    let o = takeGifts(this.mine, t);
    if (!o.length) return;
    let a = o[o.length - 1];
    toast(
      o.length === 1
        ? a.kind === 'note'
          ? `${a.by} signed your guestbook`
          : a.kind === 'show'
            ? `${ourBand(this.mine, 'Your band')} played at ${a.by}’s venue: +${fmt(a.coins)} coins and 20 fans`
            : `${a.by} left you a gift: ${giftName(a)}`
        : `${listNames(o.map((n) => n.by))} left you ${o.length} things. See your guestbook under Friends`,
      5500,
    );
    this.changed(false, true);
  }
  settled() {
    let t = passTime(this.mine, this.now());
    if (t.better.length) {
      toast(`${listNames(t.better)} got better in the practice garage`, 4500);
    }
    if (t.dug.length) {
      toast(`${listNames(t.dug.map((o) => o.pet))} dug up ${t.dug.length === 1 ? 'a rare pick' : t.dug.length + ' rare picks'}!`, 5_000);
      for (let o of t.dug) {
        let a = this.view.kind === 'mine' ? this.pets.get(o.id) : undefined;
        if (a && !a.p) {
          a.busy = 4;
          a.act = 'dig';
        }
      }
    }
    return !!(t.better.length || t.dug.length);
  }
  foundRare(t?: any, o?: any) {
    let a = genreOf(t),
      n = a ? `${a.name} zombie` : RARE_NAMES[t];
    toast(o ? `New in your collection: ${n}!` : `Rare find: ${n}!`, 5500);
  }
  catchUp() {
    let done = runJobs(this.mine, this.now()),
      picked = done.filter((w) => w.coins !== undefined);
    if (this.settled() && !done.length) {
      this.changed(true);
    }
    if (!!done.length) {
      if (picked.length) {
        toast(`Your crew picked ${picked.length} crop${picked.length === 1 ? '' : 's'} while you were away: +${fmt(picked.reduce((s, w) => s + w.coins!, 0))}`, 5_000);
      }
      for (let a of done) {
        if (a.rare) {
          this.foundRare(a.rare, a.fresh);
        }
      }
      this.changed(true);
    }
  }
  tick() {
    let now = this.now();
    if (this.loaded) {
      let before = levelOf(this.mine.xp).level,
        done = runJobs(this.mine, now);
      for (let w of done.slice(-12)) {
        let k = this.view.kind === 'mine' ? this.walkers.get(w.z) : undefined;
        if (this.view.kind === 'mine' && w.coins) {
          this.float(w.x + 0.5, w.y + 0.5, `+${fmt(w.coins)}`, '#ffe08a');
        }
        if (k && !k.path.length && !k.p) {
          let to = this.route(k, [[w.x, w.y]]);
          if (to) {
            k.path = to;
            k.spot = null;
            k.wait = 0;
            k.act = this.farmAct(this.mine.zombies.find((z) => z.i === w.z));
          }
        }
      }
      for (let n of done) {
        if (n.rare) {
          this.foundRare(n.rare, n.fresh);
        }
      }
      if (this.settled() || done.length) {
        this.levelCheck(before);
        this.changed(true);
      }
      this.lookAround();
      const busy = !!this.tool || !!this.drag;
      if (stockOrders(this.mine, now)) this.changed(true);
      if (!busy && junkTime(this.mine, now)) { toast('Someone dumped junk on your lot. Tap it, there may be something good in there', 5_000); this.changed(true); }
      if (showDone(this.mine, now) && !this.clubTold) { this.clubTold = true; toast('The show at your venue is over. Open Band, Venue', 6_000); this.refresh(); }
      if (recordDone(this.mine, now) && !this.recTold) {
        this.recTold = true;
        toast(`“${this.mine.rec!.name}” is ready to release! Open Band, Records`, 6_000);
        this.refresh();
      }
      if (this.fests.some((q) => now >= q.end && !this.mine.paid[q.id] && (q.host === farmKey()?.id || q.acts.some((a) => a.key === farmKey()?.id)))) this.payFests();
      // once when a festival starts, to see who is on the bill
      if (this.fests.some((q) => this.festAt < q.start && now >= q.start) && !this.saving) { this.festAt = now; void this.load(); }
      if (gigDone(this.mine, now) && !this.told) {
        this.told = true;
        toast(`${ourBand(this.mine, 'The band')} made it back from the gig! Open Band to hear how it went`, 6_000);
        this.refresh();
      }
    }
    this.renderMail();
    if (!this.tray && !this.tool && !this.drag) this.chatter();
    if (this.tray === 'orders') this.renderTray();
    else if (this.tray === 'band' && !this.booking && !this.draft && !this.naming && !this.sending && !this.trip && ((this.bandTab === 'gigs' && this.mine.gig && !gigDone(this.mine, now)) || (this.bandTab === 'records' && this.mine.rec && !recordDone(this.mine, now)) || (this.bandTab === 'venue' && this.mine.more?.club?.show && !showDone(this.mine, now)))) {
      this.renderTray();
    } else {
      if (this.view.kind === 'mine') {
        this.renderDock();
      }
    }
  }
  changed(later = false, auto = false) {
    if (!later && !auto) this.touched = true;
    passTime(this.mine, this.now());
    let o = questDone(this.mine, this.now());
    if (o) {
      toast(o === 'done' ? `The roadie is thrilled! +${QUEST.coins} coins and ${QUEST.picks} rare picks` : 'The roadie found another bus. Better luck next time', 5_000);
    }
    let done = claimGoals(this.mine);
    for (let g2 of done) toast(`Goal done: ${g2.text}. +${fmt(g2.reward)} coins`, 4500);
    this.dirty = true;
    this.dirtySince ||= Date.now();
    this.writeLocal();
    if (later && !done.length) {
      this.refresh();
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), Math.max(0, Math.min(SAVE_AFTER, this.dirtySince + SAVE_MAX - Date.now())));
    this.refresh();
  }
  async save(keepalive = false, force = false) {
    if (!this.dirty || !this.rev || this.stale || (this.saving && !keepalive)) return;
    clearTimeout(this.timer);
    this.saving = true;
    this.dirty = false;
    this.dirtySince = 0;
    let ok = false;
    const touched = this.touched, sent = JSON.stringify({ farm: this.mine, rev: this.rev, dev: this.dev, dv: DATA_V, ...(force ? { force } : {}) });
    this.touched = false;
    try {
      // a browser refuses to finish a request over 64 KB after the page is gone; the copy on this device is sent next time then
      let { status, body } = await this.call('/api/farm', { method: 'PUT', keepalive: keepalive && sent.length < 60_000, body: sent });
      ok = status === 200;
      if (ok) {
        this.rev = body.rev;
        if (!this.dead) {
          this.takeWaters(body.waters ?? []);
          this.unpack(body.gifts ?? []);
        }
      } else if (status === 426) this.outdated();
      else if (status === 409 && !this.dead) {
        const f = cleanFarm(body.farm);
        if (f) {
          this.touched ||= touched;
          this.saving = false;
          this.dirty = true;
          if (this.touched && JSON.stringify(f) !== JSON.stringify(this.mine)) await this.choose(f, body.rev, body.updated);
          else this.adopt(f, body.rev);
          this.refresh();
          return;
        }
      }
    } catch {}
    this.saving = false;
    if (!ok) {
      this.dirty = true;
      this.touched ||= touched;
    }
    this.writeLocal();
    if (this.dirty && !this.dead) {
      this.dirtySince ||= Date.now();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.save(), ok ? SAVE_AFTER : 30_000);
    }
  }
  flush = () => {
    if (this.dirty) void this.save(true);
  };
  onVisible = () => {
    this.music.hidden(document.hidden);
    if (document.hidden) {
      this.hiddenAt = Date.now();
      this.flush();
      cancelAnimationFrame(this.raf);
      return;
    }
    cancelAnimationFrame(this.raf);
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
    if (Date.now() - this.hiddenAt > 60_000 && !this.saving) {
      this.load();
    }
  };
  /** The same farm open in another tab */
  onStorage = (e: StorageEvent) => {
    if (e.key !== this.localKey) return;
    const l = this.readLocal();
    if (l) {
      this.mine = l.farm;
      this.rev = l.rev;
      this.dirty = l.dirty;
      this.touched = l.touched;
      clearTimeout(this.timer);
      if (l.dirty) this.timer = setTimeout(() => this.save(), SAVE_MAX); // in case the other tab is gone by then
      if (this.view.kind === 'mine') {
        this.view.farm = l.farm;
        this.picked = null;
        this.syncWalkers();
      }
      this.refresh();
    }
  };
  show(v?: any) {
    this.view = v;
    this.tool = null;
    this.picked = null;
    this.pickedZombie = null;
    this.pickedPet = null;
    this.tray = null;
    this.booking = null;
    this.fight = null;
    this.mixing = [];
    this.made = null;
    this.draft = null;
    this.shut();
    this.driving = 0;
    this.bubble = null;
    this.floats = [];
    this.walkers.clear();
    this.pets.clear();
    for (let k of this.sprites.keys()) {
      if (k[0] === 'z') {
        this.sprites.delete(k);
      }
    }
    this.syncWalkers();
    this.lookAround();
    this.fitCamera();
    this.canvas.setAttribute('aria-label', (v.up ? 'The Underworld on ' : '') + (v.kind === 'mine' ? (v.up ? 'your farm' : 'Your farm') : `${v.name}’s farm`));
    this.refresh();
  }
  /** Closes the menus inside menus */
  shut() {
    this.naming = null;
    this.sending = false;
    this.choosing = null;
    this.trip = null;
    this.keep = -1;
  }
  goHome() {
    this.show({ farm: this.mine, name: this.user, key: '', kind: 'mine', left: 0 });
  }
  async visit(f?: any) {
    try {
      let { status, body } = await this.call('/api/farm?of=' + encodeURIComponent(f.key)),
        farm = cleanFarm(body.farm);
      if (status !== 200 || !farm) {
        if (status !== 401) {
          toast(`${f.name}’s farm can’t be opened right now`);
        }
        return;
      }
      applyWaters(farm, body.waters ?? []);
      this.skew = (Number(body.now) || Date.now()) - Date.now();
      this.left[f.key] = body.left ?? 0;
      this.viewFests = Array.isArray(body.fests) ? body.fests : [];
      this.show({ farm, name: body.name ?? f.name, key: f.key, kind: 'friend', left: body.left ?? 0, gifts: body.gifts ?? 0 });
    } catch {
      toast('Can’t reach the server. Try again in a moment.');
    }
  }
  visitMort() {
    this.show({ farm: mortFarm(this.now()), name: 'Old Mort', key: 'mort', kind: 'mort', left: watersLeft(this.mine.mort, this.now()), gifts: this.mortWants() });
  }
  mortWants() {
    return this.now() - (this.mine.mail.mort ?? 0) > GIFT.windowMs ? 1 : 0;
  }
  async give(t?: any, o?: any) {
    let a = this.view,
      n = giftCost(t, o);
    if (n === null || a.kind === 'mine') return;
    if (this.mine.coins < n) {
      this.say('Not enough coins');
      return;
    }
    if ((a.gifts ?? 0) <= 0) {
      this.say(a.kind === 'mort' ? 'Mort says thanks, but come back tomorrow' : 'That’s all for today. Come back tomorrow');
      return;
    }
    let r = this.giftNote;
    if (t === 'note' && !r) {
      this.say('Write a note first');
      return;
    }
    if (a.kind === 'friend')
      try {
        let { status: i, body: s } = await this.call('/api/farm', { method: 'POST', body: JSON.stringify({ of: a.key, gift: { kind: t, id: o, note: r } }) });
        if (i !== 200) {
          if (i === 429) {
            a.gifts = 0;
          }
          if (i !== 401) {
            toast(s.error ?? 'That didn’t work');
          }
          this.refresh();
          return;
        }
        a.gifts = s.gifts ?? 0;
      } catch {
        toast('Can’t reach the server. Try again in a moment.');
        return;
      }
    else a.gifts = 0;
    this.mine.coins -= n;
    this.giftNote = '';
    toast(
      `${
        t === 'note' ? 'Your note is' : `${giftName({ kind: t, id: o })[0].toUpperCase()}${giftName({ kind: t, id: o }).slice(1)} ${t === 'crop' ? 'are' : 'is'}`
      } waiting for ${a.name}`,
      4_000,
    );
    if (a.kind === 'mort') {
      this.unpack([mortGift(this.now())]);
    }
    this.changed();
  }
  async writeNote() {
    let t = await promptText(`A note for ${this.view.name}`, this.giftNote, `Up to ${GIFT.note} letters`);
    if (t !== null) {
      this.giftNote = t.trim().slice(0, GIFT.note);
      this.refresh();
    }
  }
  async water(it?: any) {
    let v = this.view,
      g2 = it.c;
    if (g2) {
      if (isReady(g2, this.now())) {
        this.tip(it, 'Ready to harvest, but it isn’t yours');
        return;
      }
      if (g2.w) {
        this.tip(it, `Watered already, ${timeLeft(readyAt(g2) - this.now())} left`);
        return;
      }
      if (v.left <= 0) {
        this.tip(it, 'Your watering can is empty. Come back tomorrow');
        return;
      }
      if (v.kind === 'mort') this.mine.mort = [...this.mine.mort.filter((t) => this.now() - t < WATER.windowMs), this.now()];
      else {
        g2.w = this.user;
        try {
          let { status, body } = await this.call('/api/farm', { method: 'POST', body: JSON.stringify({ of: v.key, x: it.x, y: it.y, t: g2.t }) });
          if (status !== 200) {
            delete g2.w;
            if (status === 429) {
              v.left = 0;
            }
            if (status !== 401) {
              toast(body.error ?? 'That didn’t work');
            }
            this.refresh();
            return;
          }
          if (typeof body.left == 'number') {
            this.left[v.key] = body.left;
          }
        } catch {
          delete g2.w;
          toast('Can’t reach the server. Try again in a moment.');
          return;
        }
      }
      applyWaters(v.farm, [{ x: it.x, y: it.y, t: g2.t, by: this.user, at: this.now() }]);
      g2.w = this.user;
      v.left--;
      rewardWater(this.mine);
      this.float(it.x + 0.5, it.y + 0.5, `+${waterPay(this.mine)}`, '#8fe3ff');
      this.changed();
    }
  }
  levelCheck(before?: any) {
    let { level } = levelOf(this.mine.xp);
    if (level <= before) return;
    let news = CROPS.filter((c) => c.level > before && c.level <= level && !c.realm && (!c.season || c.season === seasonAt(this.now()))).map((c) => c.name);
    toast(`Level ${level}! ${news.length ? 'New seeds: ' + news.join(', ') : `You can have ${plotLimit(this.mine)} plots now`}`, 5_000);
  }
  act(fn: () => string): boolean {
    const before = levelOf(this.mine.xp).level;
    const why = fn();
    if (why) {
      this.say(why);
      return false;
    }
    this.levelCheck(before);
    this.changed();
    return true;
  }
  reap(it?: any) {
    let o = it.c?.k,
      before = levelOf(this.mine.xp).level,
      wide = o === 'melon' ? 1 : 0.5,
      r: any = harvest(this.land, it, this.now());
    if (r) {
      if (r.zombie) {
        this.walkers.set(r.zombie.i, { ...this.walkerAt(it.x, it.y), bang: 2.6, wait: 3 });
        toast(`${r.zombie.name} clawed out of the dirt and joined the crew!`, 5_000);
        if (r.zombie.g) {
          this.foundRare(r.zombie.g, r.fresh);
        }
        this.float(it.x + 0.5, it.y + 0.5, `+${r.xp} xp`, '#c9f29b');
      } else {
        const fx = r.effect !== undefined ? EFFECTS[r.effect] : null;
        this.float(it.x + wide, it.y + wide, `+${fmt(r.coins)}${r.rare ? '!' : ''}${fx ? ' ' + fx.name : ''}`, r.rare ? '#ff9ad0' : (fx?.color ?? '#ffe08a'));
        if (r.set) toast(`A full pedalboard! All ${EFFECTS.length} effects: +${fmt(PEPPERS.coins)} coins and a rare pick`, 6_000);
        if (r.fresh && o) {
          this.foundRare(o, true);
        }
      }
      this.levelCheck(before);
      this.changed();
    }
  }
  action(x?: any, y?: any) {
    if (this.view.kind !== 'mine') return null;
    let f = this.land,
      it = rootOf(f, itemAt(f, x, y)),
      t = this.tool;
    return it && isReady(it.c, this.now())
      ? () => this.reap(it)
      : t?.t === 'seed' && it?.k === 'plot' && !it.c
        ? () => {
            let i = !!f.bag[t.k];
            if (this.act(() => plant(f, it, t.k, this.now()))) {
              this.float(x + 0.5, y + 0.5, i ? 'Free!' : `-${cropOf(t.k)!.cost}`, '#fff3d6');
            }
          }
        : t?.t === 'paint' && !it && fits(f, t.k, x, y)
          ? () => {
              this.act(() => place(f, t.k, x, y));
            }
          : null;
  }
  tap(sx?: any, sy?: any) {
    this.bubble = null;
    let w = this.toWorld(sx, sy),
      { x, y } = this.tileAt(w),
      t = this.tool,
      f = this.view.farm;
    if (t?.t === 'ghost') {
      this.moveGhost(x, y);
      return;
    }
    let act = this.action(x, y);
    if (act) {
      act();
      return;
    }
    if (t) {
      let it2 = rootOf(f, itemAt(f, x, y));
      if (it2?.c) {
        this.growTip(it2);
      } else {
        if (t.t === 'seed') {
          this.say(it2?.k === 'plot' ? (t.k === 'melon' ? 'A melon needs 4 empty plots in a square' : '') : 'Seeds go in a plot. Get more plots under Decorate');
        } else {
          if (it2) {
            this.say('Something is in the way');
          }
        }
      }
      return;
    }
    if (!this.view.up && !itemAt(f, x, y) && tapRoad(this, w)) return;
    let z = this.guest && this.view.kind === 'mine' && !this.view.up ? this.guest : null;
    if (z && Math.abs(w.x - wx(z.x + 0.5, z.y + 0.5)) < 18 && w.y > wy(z.x + 0.5, z.y + 0.5) - 86 && w.y < wy(z.x + 0.5, z.y + 0.5) + 8) {
      this.clear();
      this.tray = 'visitor';
      this.refresh();
      return;
    }
    let z2 = this.zombieAt(w);
    if (z2) {
      this.greet(z2);
      return;
    }
    let h = this.petAt(w);
    if (h !== null) {
      this.clear();
      this.pickedPet = h;
      let b = this.pets.get(h);
      if (b) {
        b.bang = 1.2;
      }
      this.refresh();
      return;
    }
    let it = rootOf(f, itemAt(f, x, y)) ?? this.decoUnder(w);
    this.picked = null;
    this.pickedZombie = null;
    this.pickedPet = null;
    if (this.view.kind !== 'mine') {
      if (it?.c) {
        if (this.view.up) this.growTip(it);
        else this.water(it);
      } else if (it?.k === 'portal' && f.more?.under) {
        goDown(this);
        return;
      } else if (it?.k === 'bus' && !f.gig?.stops) this.driving = Date.now();
      this.refresh();
      return;
    }
    if (it?.c) {
      this.growTip(it);
    } else {
      if (it?.k === 'plot') {
        this.picked = it;
        this.tray = 'seeds';
      } else {
        if (it?.k === 'junk') {
          this.tray = null;
          openJunk(this, it);
        } else if (it) {
          this.picked = it;
          this.tray = null;
          if (it.k === 'venue' && showDone(f, this.now())) {
            this.picked = null;
            this.tray = 'band';
            this.bandTab = 'venue';
          } else if (it.k === 'merch' && tillNow(f, this.now()) >= 10) {
            this.collect();
          } else if (it.k === 'studio' && royaltiesDue(f, this.now()) >= 10) royalties(this);
        } else {
          this.tray = null;
        }
      }
    }
    this.refresh();
  }
  growTip(it?: any) {
    let g2 = it.c,
      c = cropOf(g2.k);
    this.tip(
      it,
      `${c!.name}: ${timeLeft(readyAt(g2) - this.now())} left${g2.n > 1 ? `, ${g2.n} harvests` : ''}${g2.w ? `. Watered by ${g2.w}` : ''}${g2.r ? '. Rained on' : ''}${isRare(it) && growth(g2, this.now()) > 0.55 ? '. This one looks strange…' : ''}`,
    );
  }
  greet(id?: any) {
    let w = this.walkers.get(id),
      z = this.view.farm.zombies.find((q) => q.i === id);
    if (!(!w || !z)) {
      w.bang = 1.8;
      if (!w.p && !w.busy) {
        w.wait = Math.max(w.wait, 2.2);
      }
      this.picked = null;
      this.tray = null;
      this.pickedPet = null;
      this.pickedZombie = id;
      this.chat = null;
      this.live(`${z.name} throws the horns`);
      if (Math.random() < 0.35) this.chatter(id);
      this.refresh();
    }
  }
  pick(k: Item['k']) {
    if (PAINTED.includes(k)) {
      this.tool = { t: 'paint', k };
      this.tray = null;
      this.refresh();
      return;
    }
    // start in the middle of the screen, or the nearest free spot to it
    const m = this.tileAt(this.toWorld(this.w / 2, this.h / 2)),
      f = this.land;
    let best = { x: Math.max(0, Math.min(f.size - 1, m.x)), y: Math.max(0, Math.min(f.size - 1, m.y)), flip: false },
      dist = Infinity;
    for (const flip of [false, true])
      for (let x = 0; x < f.size; x++)
        for (let y = 0; y < f.size; y++) {
          const q = (x - m.x) ** 2 + (y - m.y) ** 2 + (flip ? 0.5 : 0);
          if (q < dist && fits(f, k, x, y, flip)) {
            best = { x, y, flip };
            dist = q;
          }
        }
    this.tool = { t: 'ghost', k, ...best };
    this.tray = null;
    this.refresh();
  }
  moveGhost(x: number, y: number) {
    const t = this.tool;
    if (t?.t !== 'ghost') return;
    const s = sizeOf(t.k, t.flip),
      n = this.land.size;
    t.x = Math.max(0, Math.min(n - s.w, x - Math.floor((s.w - 1) / 2)));
    t.y = Math.max(0, Math.min(n - s.d, y - Math.floor((s.d - 1) / 2)));
    this.refresh();
  }
  confirmGhost() {
    const t = this.tool;
    if (t?.t !== 'ghost') return;
    const ok = this.act(() => (t.id ? move(this.land, t.id, t.x, t.y, t.flip) : t.h ? placeStatue(this.mine, t.h, t.x, t.y, t.flip) : place(this.land, t.k, t.x, t.y, t.flip)));
    if (!ok) return;
    if (!t.id) {
      const s = sizeOf(t.k, t.flip);
      this.float(t.x + s.w / 2, t.y + s.d / 2, `+${decoOf(t.k)!.vibe} vibe`, '#c3a6ff');
    }
    for (const w of this.walkers.values()) {
      w.path = [];
      if (this.blocked(w.x, w.y) || w.spot?.item === t.id) Object.assign(w, this.walkerAt(...this.freeTile()));
    }
    this.tool = null;
    this.refresh();
  }
  // ---------- zombies wander ----------
  walkerAt(x: number, y: number): Walker {
    return { x, y, nx: x, ny: y, p: 0, wait: Math.random() * 3, phase: 0, dx: 1, dy: 0, bang: 0, blink: Math.random() * 5, path: [], spot: null, busy: 0, act: null };
  }
  blocked(x: number, y: number) {
    const f = this.view.farm;
    if (x < 0 || y < 0 || x >= f.size || y >= f.size) return true;
    const it = itemAt(f, x, y);
    return !!it && it.k !== 'plot' && it.k !== 'vinyl';
  }
  freeTile(): [number, number] {
    const n = this.view.farm.size;
    for (let i = 0; i < 80; i++) {
      const x = Math.floor(Math.random() * n),
        y = Math.floor(Math.random() * n);
      if (!this.blocked(x, y) && (i > 40 || !itemAt(this.view.farm, x, y))) return [x, y];
    }
    return [0, 0];
  }
  syncWalkers() {
    let f = this.view.farm,
      ids = new Set(f.zombies.filter((z) => !isAway(f, z.i)).map((z) => z.i));
    for (let id of this.walkers.keys()) {
      if (!ids.has(id)) {
        this.walkers.delete(id);
      }
    }
    for (let id of ids) {
      if (!this.walkers.has(id)) {
        this.walkers.set(id, this.walkerAt(...this.freeTile()));
      }
    }
    for (let a of this.pets.keys()) {
      if (!f.pets.some((n) => n.i === a)) {
        this.pets.delete(a);
      }
    }
    for (let a of f.pets) {
      if (!this.pets.has(a.i)) {
        this.pets.set(a.i, this.walkerAt(...this.freeTile()));
      }
    }
  }
  /** The shortest way over free ground to any of these tiles; [] when already there, null when there is none */
  route(from: { x: number; y: number }, to: [number, number][]): [number, number][] | null {
    const n = this.view.farm.size,
      goal = new Set(to.map(([x, y]) => x + y * n)),
      prev = new Map<number, number>(),
      start = from.x + from.y * n;
    if (goal.has(start)) return [];
    const queue = [start];
    prev.set(start, -1);
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i],
        x = at % n,
        y = Math.floor(at / n);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const X = x + dx,
          Y = y + dy,
          k = X + Y * n;
        if (this.blocked(X, Y) || prev.has(k)) continue;
        prev.set(k, at);
        if (goal.has(k)) {
          const path: [number, number][] = [];
          for (let q = k; q !== start; q = prev.get(q)!) path.unshift([q % n, Math.floor(q / n)]);
          return path;
        }
        queue.push(k);
      }
    }
    return null;
  }
  spots() {
    let out: any = [], busy = !!this.festHere();
    for (let it of this.view.farm.items) {
      if (busy && it.k === 'stage') continue; // the festival bands have it
      let m = it.f ? -1 : 1,
        s = sizeOf(it.k, it.f),
        mid = it.x + it.y + (s.w + s.d) / 2,
        add = (slot?: any, act?: any, at?: any, after = 0.1, face = 1) =>
          out.push({
            item: it.i,
            slot,
            act,
            at: (t?: any) => {
              let q = at(t);
              return { x: q.x * m, y: q.y, rot: (q.rot ?? 0) * m, air: q.air, ...(q.face ? { face: q.face * m } : {}) };
            },
            key: mid + after,
            face: face * m,
          }),
        still = (x?: any, y?: any) => () => ({ x, y });
      if (it.k === 'ramp') {
        add(0, 'skate', (t: any) => {
          let a = t * 2,
            k = Math.sin(a) * 1.14,
            side = Math.sign(k) || 1,
            run = Math.min(1, Math.abs(k)),
            up = Math.max(0, Math.abs(k) - 1) / 0.14,
            x = side * run * 1.2,
            z = 34 * Math.pow(Math.min(1, Math.abs(x) / 1.15), 2.6) + 2;
          return {
            x: wx(x, -0.1),
            y: wy(x, -0.1) - z - 3 - Math.sqrt(up) * 30,
            rot: 0.3 * (1 - run) + side * -Math.pow(run, 1.7) * 0.95 * (1 - up * 0.45),
            face: Math.cos(a) >= 0 ? 1 : -1,
            air: up,
          };
        });
      } else {
        if (it.k === 'drums') {
          add(0, 'drum', still(0, -11), -0.1);
        } else {
          if (it.k === 'stage') {
            add(0, 'drum', still(0, -38), 0.05);
            add(1, 'sing', still(wx(-0.75, 0.8), wy(-0.75, 0.8) - 16), 0.2);
            add(2, 'guitar', still(wx(-1.3, 0.1), wy(-1.3, 0.1) - 16), 0.1);
            add(3, 'bass', still(wx(1.2, -0.1), wy(1.2, -0.1) - 16), 0.15, -1);
          } else {
            if (it.k === 'barrel') {
              add(0, 'warm', still(-34, 5), 0.2);
              add(1, 'warm', still(34, 5), 0.2, -1);
            } else {
              if (it.k === 'pond') {
                add(0, 'fish', still(-52, 6), 0.3);
              } else {
                if (it.k === 'amp') {
                  add(0, 'guitar', still(-20, 21), 0.4);
                } else {
                  if (it.k === 'board') {
                    add(0, 'shred', still(-42, 24), 0.5);
                  } else {
                    if (it.k === 'gym') {
                      add(0, 'lift', still(-26, 20), 0.5);
                    } else {
                      if (it.k === 'pc') {
                        add(0, 'selfie', still(44, 27), 0.5, -1);
                      } else {
                        if (it.k === 'hall') {
                          add(0, 'sing', still(wx(0.3, 0.72), wy(0.3, 0.72) - 9), 0.3);
                          add(1, 'guitar', still(wx(-0.66, 0.1), wy(-0.66, 0.1) - 9), 0.2);
                          add(2, 'mill', still(-46, 44), 1.2);
                        } else {
                          if (it.k === 'house') {
                            add(0, 'porch', still(-62, 26), 1.2);
                            add(1, 'porch', still(8, 58), 1.3);
                          } else {
                            if (it.k === 'wall') {
                              add(0, 'guitar', still(-46, 20), 0.4);
                              add(1, 'bass', still(-8, 34), 0.5);
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    return out;
  }
  /** Free tiles right around a decoration */
  around(id: number): [number, number][] {
    const it = this.view.farm.items.find((q) => q.i === id);
    if (!it) return [];
    const s = sizeOf(it.k, it.f),
      out: [number, number][] = [];
    for (let x = it.x - 1; x <= it.x + s.w; x++)
      for (let y = it.y - 1; y <= it.y + s.d; y++) if ((x < it.x || y < it.y || x >= it.x + s.w || y >= it.y + s.d) && !this.blocked(x, y)) out.push([x, y]);
    return out;
  }
  farmAct = (t?: any) => (t?.job === 'water' ? 'water' : hasG(t ?? {}, 'beat') ? 'stomp' : 'pick');
  decide(id?: any, w?: any) {
    let f = this.view.farm,
      z = f.zombies.find((q) => q.i === id);
    if (z && (z.job === 'harvest' || z.job === 'water') && isUp(z, this.now())) {
      let crops = f.items.filter((i) => i.c && (z.job === 'water' || i.c.k !== 'vest')),
        it = crops[Math.floor(Math.random() * crops.length)],
        path2 = it && this.route(w, [[it.x, it.y]]);
      if (path2) {
        w.path = path2;
        w.act = this.farmAct(z);
        if (!path2.length) {
          this.arrive(w);
        }
        return;
      }
    }
    if (z && !z.job && this.music.on && Math.random() < 0.85) {
      let l = this.spots().filter(
          (u: any) => ACT_ICONS[u.act] === z.part && u.act !== 'porch' && ![...this.walkers.values()].some((b) => b.spot?.item === u.item && b.spot!.slot === u.slot),
        )[0],
        d = l && this.route(w, this.around(l.item));
      if (d) {
        w.path = d;
        w.spot = l;
        w.act = l.act;
        if (!d.length) {
          this.arrive(w);
        }
        return;
      }
      let h = this.route(w, [this.freeTile()])?.slice(0, 3) ?? [];
      w.path = h;
      w.act = PLAY_ACTS[z.part];
      if (!h.length) {
        this.arrive(w);
      }
      return;
    }
    if (z && Math.random() < 0.4) {
      let l = moodOf(z),
        d = [...this.walkers.values()].filter((m) => m.spot).map((m) => m.spot!.item + '/' + m.spot!.slot);
      if (l.id === 'napper') {
        let m = f.items.find((x) => x.k === 'barrel'),
          g = m ? this.route(w, this.around(m.i)) : [];
        if (g) {
          w.path = g;
          w.act = 'nap';
          if (!g.length) {
            this.arrive(w);
          }
          return;
        }
      }
      let h = this.spots().filter((m: any) => l.spots.includes(f.items.find((g) => g.i === m.item)!.k) && !d.includes(m.item + '/' + m.slot)),
        u = h[Math.floor(Math.random() * h.length)],
        b = u && this.route(w, this.around(u.item));
      if (b) {
        w.path = b;
        w.spot = u;
        w.act = u.act;
        if (!b.length) {
          this.arrive(w);
        }
        return;
      }
      if (l.id === 'hugger' || Math.random() < 0.5) {
        let m = bestFriend(f.zombies, z),
          g = m && this.walkers.get(m.i),
          x = g && this.route(w, [[g.x, g.y]]);
        if (x?.length) {
          w.path = x.slice(0, -1);
          if (!w.path.length) {
            this.arrive(w);
          }
          return;
        }
      }
    }
    let own = mythOf(z?.g)?.of.find((q) => GENRE_ACTS[q]) ?? z?.g,
      r = own && GENRE_ACTS[own];
    if (r && Math.random() < 0.35) {
      let l = this.spots().find(
          (u: any) =>
            u.act === (own === 'beat' ? 'lift' : r) &&
            f.items.some((b) => b.i === u.item && b.k === GENRE_SPOTS[own!]) &&
            ![...this.walkers.values()].some((b) => b.spot?.item === u.item && b.spot!.slot === u.slot),
        ),
        d = l && this.route(w, this.around(l.item));
      if (d) {
        w.path = d;
        w.spot = l;
        w.act = l.act;
        if (!d.length) {
          this.arrive(w);
        }
        return;
      }
      let path2 = this.route(w, [this.freeTile()]);
      if (path2) {
        w.path = path2.slice(0, 5);
        w.act = r;
        if (!path2.length) {
          this.arrive(w);
        }
        return;
      }
    }
    if (Math.random() < 0.75) {
      let taken = new Set([...this.walkers.values()].filter((q) => q.spot).map((q) => q.spot!.item + '/' + q.spot!.slot)),
        free = this.spots().filter((q: any) => !taken.has(q.item + '/' + q.slot)),
        spot = free[Math.floor(Math.random() * free.length)],
        path2 = spot && this.route(w, this.around(spot.item));
      if (path2) {
        w.path = path2;
        w.spot = spot;
        w.act = spot.act;
        if (!path2.length) {
          this.arrive(w);
        }
        return;
      }
    }
    let [x, y] = this.freeTile(),
      path = this.route(w, [[x, y]]);
    w.act = null;
    w.path = path ? path.slice(0, 6) : [];
    if (!w.path.length) {
      w.wait = 2;
    }
  }
  arrive(w?: any) {
    if (!w.act) {
      this.meet(w);
    }
    if (w.act) {
      w.busy =
        w.act === 'nap'
          ? 20 + Math.random() * 20
          : !w.spot && ACT_ICONS[w.act] && w.act !== 'porch' && w.act !== 'shred'
            ? 24 + Math.random() * 20
            : w.spot
              ? 14 + Math.random() * 22
              : w.act === 'pick' || w.act === 'water'
                ? 3.5
                : w.act === 'porch'
                  ? 12 + Math.random() * 10
                  : 6 + Math.random() * 5;
    } else {
      w.wait = 1 + Math.random() * 3;
      if (Math.random() < 0.35) {
        w.bang = 1.4;
      }
    }
  }
  meet(t?: any) {
    let o = this.view.farm,
      a = [...this.walkers].find(([, s]) => s === t)?.[0],
      n = o.zombies.find((s) => s.i === a),
      r = n && bestFriend(o.zombies, n),
      i = r && this.walkers.get(r.i);
    if (!(!i || Math.abs(i.x - t.x) + Math.abs(i.y - t.y) > 1)) {
      t.bang = 1.8;
      if (!i.busy && !i.p) {
        i.bang = 1.8;
        i.wait = Math.max(i.wait, 2);
      }
      this.float((i.x + t.x) / 2 + 0.5, (i.y + t.y) / 2 - 0.6, '♥', '#ff8ac0');
    }
  }
  stepPets(t?: any) {
    for (let o of this.pets.values()) {
      o.bang = Math.max(0, o.bang - t);
      if (o.busy > 0) {
        o.phase += t * 5.5;
        if ((o.busy -= t) <= 0) {
          o.busy = 0;
          o.act = null;
          o.wait = 1;
        }
        continue;
      }
      if (o.p > 0) {
        o.p += t * 0.95;
        o.phase += t * 9;
        if (o.p < 1) continue;
        o.x = o.nx;
        o.y = o.ny;
        o.p = 0;
        if (!o.path.length) {
          o.wait = 1 + Math.random() * 3;
        }
      } else {
        o.phase += t * 2;
        if ((o.wait -= t) > 0) continue;
      }
      if (!o.path.length) {
        if (Math.random() < 0.22) {
          o.busy = 2.5;
          o.act = 'dig';
          continue;
        }
        let r = [...this.walkers.values()],
          i = r.length && Math.random() < 0.8 ? r[Math.floor(Math.random() * r.length)] : null,
          s: [number, number] = i ? [i.x, i.y] : this.freeTile(),
          f = this.route(o, [s]);
        o.path = (i ? f?.slice(0, -1) : f)?.slice(0, 9) ?? [];
        if (!o.path.length) {
          o.wait = 1.5;
          continue;
        }
      }
      let [a, n] = o.path.shift();
      if (this.blocked(a, n)) {
        o.path = [];
        o.wait = 1;
        continue;
      }
      o.dx = a - o.x;
      o.dy = n - o.y;
      o.nx = a;
      o.ny = n;
      o.p = 0.001;
    }
  }
  petAt(t?: any) {
    for (let [o, a] of this.pets) {
      let n = this.walkerPos(a),
        r = this.view.farm.pets.find((i) => i.i === o)?.k === 'bat' ? 36 : 10;
      if (Math.abs(t.x - n.X) < 22 && Math.abs(t.y - n.Y + r) < 18) return o;
    }
    return null;
  }
  lookAround() {
    let t = this.view.kind === 'mine' && !this.view.up ? visitorNow(this.mine, this.now()) : null,
      o = this.view.farm.size;
    if (!t) {
      if (this.guest && this.tray === 'visitor') {
        this.tray = null;
      }
      this.guest = null;
      return;
    }
    if (this.guest?.n === t.n && this.guest.id === t.id && !this.blocked(this.guest.x, this.guest.y)) return;
    let a = null,
      n = 1 / 0;
    for (let r = 0; r < o; r++)
      for (let i = 0; i < o; i++) {
        let s = (o - 1 - r) ** 2 + (o - 1 - i) ** 2;
        if (s < n && !itemAt(this.view.farm, r, i)) {
          a = [r, i];
          n = s;
        }
      }
    this.guest = a && { ...t, x: a[0], y: a[1] };
    if (a && this.greeted !== t.n && this.loaded) {
      this.greeted = t.n;
      toast(`A stranger wandered in: ${VISITORS.find((r) => r.id === t.id)!.name}. Tap to talk`, 5_000);
    }
  }
  playing() {
    if (this.stageShow) return this.stageShow.voices();
    const act = this.onStage();
    if (act) return act.band.map((z) => ({ part: z.part, g: mythOf(z.g)?.of[0] ?? z.g }));
    let t = [];
    const busker = !this.view.up && this.view.farm.zombies.find((z) => z.i === this.view.farm.more?.busk?.z);
    if (busker) t.push({ part: busker.part, g: mythOf(busker.g)?.of[0] ?? busker.g });
    for (let o of this.view.farm.zombies) {
      let a = this.walkers.get(o.i),
        n = a && a.busy > 0 && a.act ? ACT_ICONS[a.act] : undefined;
      if (n) {
        t.push({ part: n, g: mythOf(o.g)?.of[0] ?? o.g });
      }
    }
    return t;
  }
  musicChanged() {
    let t = this.el.note,
      o = this.music.on;
    t.classList.toggle('on', o);
    t.setAttribute('aria-pressed', String(o));
    t.setAttribute('aria-label', o ? 'Turn the band off' : 'Turn the band on');
    t.title = t.getAttribute('aria-label')!;
    if (o && !this.stageShow)
      for (let a of this.view.farm.zombies) {
        let n = this.walkers.get(a.i);
        if (!(!n || a.job || (n.act && ACT_ICONS[n.act] === a.part))) {
          n.busy = 0;
          n.spot = null;
          n.act = null;
          n.path = [];
          n.wait = Math.random() * 0.8;
        }
      }
  }
  stepWalkers(dt?: any) {
    let o = new Map(this.view.farm.zombies.map((a) => [a.i, hasG(a, 'thrash') ? 1.8 : hasG(a, 'doom') ? 0.5 : 1]));
    for (let [id, w] of this.walkers) {
      w.bang = Math.max(0, w.bang - dt);
      w.blink -= dt;
      if (w.blink < -0.14) {
        w.blink = 2 + Math.random() * 4;
      }
      if (w.busy > 0) {
        w.busy -= dt;
        w.phase += dt * 5.5;
        if (w.busy <= 0) {
          w.busy = 0;
          w.spot = null;
          w.act = null;
          w.phase = 0;
          w.wait = 0.5 + Math.random() * 1.5;
        }
        continue;
      }
      if (w.p > 0) {
        w.p += dt * 0.62 * (o.get(id) ?? 1);
        w.phase += dt * 5.5 * (o.get(id) ?? 1);
        if (w.p < 1) continue;
        w.x = w.nx;
        w.y = w.ny;
        w.p = 0;
        if (!w.path.length) {
          this.arrive(w);
          continue;
        }
      } else {
        if ((w.wait -= dt) > 0) {
          w.phase = 0;
          continue;
        }
        if (!w.path.length && (this.decide(id, w), !w.path.length)) continue;
      }
      let [x, y] = w.path.shift()!;
      if (this.blocked(x, y)) {
        w.path = [];
        w.spot = null;
        w.act = null;
        w.wait = 1;
        continue;
      }
      w.dx = x - w.x;
      w.dy = y - w.y;
      w.nx = x;
      w.ny = y;
      w.p = 0.001;
    }
  }
  /** Where a zombie is drawn, in pixels on the ground, and how far to the front it stands */
  walkerPos(w: Walker): { X: number; Y: number; key: number; rot: number; face?: 1 | -1; air?: number } {
    if (w.busy > 0 && w.spot) {
      const it = this.view.farm.items.find((q) => q.i === w.spot!.item);
      if (it) {
        const s = sizeOf(it.k, it.f),
          o = w.spot.at(w.phase / 5.5);
        return { X: wx(it.x + s.w / 2, it.y + s.d / 2) + o.x, Y: wy(it.x + s.w / 2, it.y + s.d / 2) + o.y, key: w.spot.key, rot: o.rot ?? 0, face: o.face, air: o.air };
      }
    }
    const x = w.x + (w.nx - w.x) * w.p + 0.5,
      y = w.y + (w.ny - w.y) * w.p + 0.5;
    return { X: wx(x, y), Y: wy(x, y), key: x + y + 0.02, rot: 0 };
  }
  zombieAt(p: { x: number; y: number }): number | null {
    let hit: number | null = null,
      front = -Infinity;
    for (const [id, w] of this.walkers) {
      const { X, Y } = this.walkerPos(w);
      if (Math.abs(p.x - X) < 17 && p.y > Y - 62 && p.y < Y + 7 && Y > front) {
        hit = id;
        front = Y;
      }
    }
    return hit;
  }
  // ---------- screen and camera ----------
  w = 1;
  h = 1;
  dpr = 1;
  resize = () => {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.clampCamera();
  };
  fitCamera() {
    let n = this.view.farm.size;
    this.cam.z = Math.max(0.6, Math.min(1.7, Math.min(this.w / (n * TW + 30), (this.h - 230) / (n * TH + 60))));
    if (this.w < 640) {
      this.cam.z = Math.max(this.cam.z, 0.85);
    }
    this.cam.x = 0;
    this.cam.y = wy(n / 2, n / 2) - 6 / this.cam.z;
  }
  clampCamera() {
    let n = this.view.farm.size,
      c = this.cam;
    c.z = Math.max(0.45, Math.min(2.6, c.z));
    c.x = Math.max((-n * TW) / 2, Math.min((n * TW) / 2, c.x));
    c.y = Math.max(-40, Math.min(n * TH + 40, c.y));
  }
  toWorld(sx: number, sy: number) {
    return { x: (sx - this.w / 2) / this.cam.z + this.cam.x, y: (sy - this.h / 2) / this.cam.z + this.cam.y };
  }
  tileAt(p?: any) {
    return { x: Math.floor(p.y / TH + p.x / TW), y: Math.floor(p.y / TH - p.x / TW) };
  }
  /** A decoration whose picture, not only its footprint, is under this point */
  decoUnder(p: { x: number; y: number }): Item | undefined {
    const f = this.view.farm;
    for (let up = 100; up > 0; up -= 8) {
      const t = this.tileAt({ x: p.x, y: p.y + up }),
        it = itemAt(f, t.x, t.y);
      if (it && it.k !== 'plot' && up <= TALL[it.k]) return it;
    }
    return undefined;
  }
  zoomAt(sx: number, sy: number, k: number) {
    const a = this.toWorld(sx, sy);
    this.cam.z *= k;
    this.clampCamera();
    const b = this.toWorld(sx, sy);
    this.cam.x += a.x - b.x;
    this.cam.y += a.y - b.y;
    this.clampCamera();
  }
  // ---------- touch and mouse: drag to look around, two fingers or the wheel to zoom, drag across crops to work on them ----------
  ptrs = new Map<number, { x: number; y: number }>();
  drag: { mode: 'wait' | 'pan' | 'paint' | 'ghost' | 'pinch'; sx: number; sy: number; tile: { x: number; y: number }; gap: number } | null = null;
  onDown = (e: PointerEvent) => {
    if (e.button > 0) return;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()];
      this.drag = { mode: 'pinch', sx: 0, sy: 0, tile: { x: 0, y: 0 }, gap: Math.hypot(a.x - b.x, a.y - b.y) };
    } else if (this.ptrs.size === 1) this.drag = { mode: 'wait', sx: e.clientX, sy: e.clientY, tile: this.tileAt(this.toWorld(e.clientX, e.clientY)), gap: 0 };
  };
  onMove = (e: PointerEvent) => {
    const old = this.ptrs.get(e.pointerId),
      d = this.drag;
    if (!old || !d) {
      this.hover = e.pointerType === 'mouse' ? this.tileAt(this.toWorld(e.clientX, e.clientY)) : null;
      return;
    }
    if (d.mode === 'pinch') {
      const [a, b] = [...this.ptrs.values()],
        mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2;
      old.x = e.clientX;
      old.y = e.clientY;
      if (this.ptrs.size < 2) return;
      const gap = Math.hypot(a.x - b.x, a.y - b.y),
        nx = (a.x + b.x) / 2,
        ny = (a.y + b.y) / 2;
      this.cam.x -= (nx - mx) / this.cam.z;
      this.cam.y -= (ny - my) / this.cam.z;
      this.zoomAt(nx, ny, gap / Math.max(1, d.gap));
      d.gap = gap;
      return;
    }
    if (d.mode === 'wait') {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 7) return;
      const t = this.tool;
      if (t?.t === 'ghost') {
        const s = sizeOf(t.k, t.flip);
        d.mode = d.tile.x >= t.x && d.tile.y >= t.y && d.tile.x < t.x + s.w && d.tile.y < t.y + s.d ? 'ghost' : 'pan';
      } else if (this.action(d.tile.x, d.tile.y)) {
        d.mode = 'paint';
        this.action(d.tile.x, d.tile.y)?.();
      } else d.mode = 'pan';
    }
    if (d.mode === 'pan') {
      this.cam.x -= (e.clientX - old.x) / this.cam.z;
      this.cam.y -= (e.clientY - old.y) / this.cam.z;
      this.clampCamera();
    } else if (d.mode === 'ghost') {
      const q = this.tileAt(this.toWorld(e.clientX, e.clientY));
      this.moveGhost(q.x, q.y);
    } else if (d.mode === 'paint') {
      const n = Math.ceil(Math.hypot(e.clientX - old.x, e.clientY - old.y) / 8) || 1;
      for (let i = 1; i <= n; i++) {
        const q = this.tileAt(this.toWorld(old.x + ((e.clientX - old.x) * i) / n, old.y + ((e.clientY - old.y) * i) / n));
        if (q.x === d.tile.x && q.y === d.tile.y) continue;
        d.tile = q;
        this.action(q.x, q.y)?.();
      }
    }
    old.x = e.clientX;
    old.y = e.clientY;
  };
  onUp = (e: PointerEvent) => {
    const d = this.drag;
    this.ptrs.delete(e.pointerId);
    if (d?.mode === 'wait') this.tap(e.clientX, e.clientY);
    // a finger left over from a pinch does nothing until it is lifted
    if (!this.ptrs.size) this.drag = null;
  };
  onCancel = (e: PointerEvent) => {
    this.ptrs.delete(e.pointerId);
    if (!this.ptrs.size) this.drag = null;
  };
  onLeave = () => {
    this.hover = null;
  };
  onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022));
  };
  onKey = (e?: any) => {
    if (document.querySelector('.modal-back') || e.target?.tagName === 'INPUT') return;
    if (e.key === 'Escape') {
      if (this.stageShow) return;
      if (this.tray || this.tool || this.picked || this.pickedZombie || this.pickedPet !== null) {
        this.clear();
      } else {
        this.back();
      }
      return;
    }
    let k = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (k && !e.target?.closest?.('.fr-tray')) {
      e.preventDefault();
      this.cam.x += (k[0] * 50) / this.cam.z;
      this.cam.y += (k[1] * 50) / this.cam.z;
      this.clampCamera();
    }
    if (e.key === '+' || e.key === '=') {
      this.zoomAt(this.w / 2, this.h / 2, 1.15);
    }
    if (e.key === '-') {
      this.zoomAt(this.w / 2, this.h / 2, 1 / 1.15);
    }
  };
  sprite(key?: any, w?: any, up?: any, down?: any, down2?: any, draw?: any) {
    let s = this.sprites.get(key);
    if (!s) {
      s = document.createElement('canvas');
      s.width = Math.ceil(w * 2 * RES);
      s.height = Math.ceil((up + down) * RES);
      let c = s.getContext('2d')!;
      c.scale(RES, RES);
      c.translate(w, up);
      down2(c);
      draw?.(s);
      this.sprites.set(key, s);
    }
    this.c.drawImage(s, -w, -up, w * 2, up + down);
  }
  /** A small picture for a menu */
  icon(w: number, hgt: number, draw: (c: CanvasRenderingContext2D) => void) {
    const cv = h('canvas', { width: String(w * 2), height: String(hgt * 2), 'aria-hidden': 'true', style: `width:${w}px;height:${hgt}px` });
    const c = cv.getContext('2d')!;
    c.scale(2, 2);
    draw(c);
    return cv;
  }
  /** Grass that repeats in every direction, fixed to the ground */
  grass: CanvasPattern[] = [];
  season: any = 'summer';
  grassOf(bright?: any) {
    let i = bright ? 1 : 0;
    if (!this.grass[i]) {
      let img = document.createElement('canvas'),
        size = 512,
        k = 2;
      img.width = img.height = size * k;
      let c = img.getContext('2d')!;
      c.scale(k, k);
      grassTexture(c, size, bright);
      let s = ({ winter: bright ? '#f3f8ffd9' : '#dfeaf6cc', fall: '#d8963a55', spooky: '#8a5a3a66', summer: '', spring: '#a8f06a26' } as Record<string, string>)[this.season];
      if (s) {
        c.fillStyle = s;
        c.fillRect(0, 0, size, size);
      }
      this.grass[i] = this.c.createPattern(img, 'repeat')!;
      this.grass[i].setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
    }
    return this.grass[i];
  }
  lava: CanvasPattern[] = [];
  /** The Underworld's floor and what glows around it */
  drawUnder(n: number, tl: { x: number; y: number }, br: { x: number; y: number }) {
    const c = this.c, tex = (floor: boolean) => {
      const i = floor ? 1 : 0;
      if (!this.lava[i]) {
        const img = document.createElement('canvas'), k = 2;
        img.width = img.height = 512 * k;
        const q = img.getContext('2d')!;
        q.scale(k, k);
        lavaTexture(q, 512, floor);
        this.lava[i] = c.createPattern(img, 'repeat')!;
        this.lava[i].setTransform(new DOMMatrix([1 / k, 0, 0, 1 / k, 0, 0]));
      }
      return this.lava[i];
    }, lot = (q: number, dy = 0) => { c.beginPath(); c.moveTo(0, -q * 0.5 + dy); c.lineTo((n * TW) / 2 + q, (n * TH) / 2 + dy); c.lineTo(0, n * TH + q * 0.5 + dy); c.lineTo((-n * TW) / 2 - q, (n * TH) / 2 + dy); c.closePath(); };
    c.fillStyle = tex(false);
    c.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    lot(10, 26); c.fillStyle = '#ff6a1a55'; c.fill();
    lot(6, 20); c.fillStyle = '#1a0d16'; c.fill();
    lot(6, 9); c.fillStyle = '#2f1d2c'; c.fill();
    lot(4); c.fillStyle = tex(true); c.fill();
    c.strokeStyle = '#7d6078'; c.lineWidth = 2.4; c.stroke();
  }
  crags: { size: number; list: [number, number, number][] } | null = null;
  cragsOf(n: number) {
    if (this.crags?.size !== n) {
      const list: [number, number, number][] = [];
      for (let x = -9; x < n + 10; x++) for (let y = -9; y < n + 10; y++) {
        const back = x < -1 || y < -1, front = Math.max(x - n, y - n), r = hash(x + 9, y + 33) % 100, k = (hash(x + 9, y + 33) >> 8) % 100;
        if (back && front < 1 ? r < 24 : front >= 1 && r < 11) list.push([x + (k % 7) / 9, y + (k % 5) / 7, back && front < 1 ? (k < 40 ? 0 : k < 62 ? 1 : k < 78 ? 2 : k < 88 ? 3 : 4) : k < 45 ? 2 : k < 62 ? 3 : 4]);
      }
      this.crags = { size: n, list: list.sort((a, b) => a[0] + a[1] - b[0] - b[1]) };
    }
    return this.crags.list;
  }
  drawGround() {
    let n = this.view.farm.size,
      W = n * TW + 60,
      H = n * TH + 60,
      lot = (c?: any, q?: any) => {
        c.beginPath();
        c.moveTo(0, -q * 0.5);
        c.lineTo((n * TW) / 2 + q, (n * TH) / 2);
        c.lineTo(0, n * TH + q * 0.5);
        c.lineTo((-n * TW) / 2 - q, (n * TH) / 2);
        c.closePath();
      };
    this.c.fillStyle = this.grassOf(true);
    for (let [q, col] of [
      [16, '#4b3a1420'],
      [12, '#4b3a1430'],
      [8, '#4b3a1440'],
      [4, '#3f2f1055'],
    ] as any[]) {
      lot(this.c, q);
      this.c.fillStyle = col;
      this.c.fill();
    }
    lot(this.c, 0);
    this.c.fillStyle = this.grassOf(true);
    this.c.fill();
    this.c.fillRect((-n * TW) / 2 + 8, (n * TH) / 2 - 2, n * TW - 16, 4);
    if (this.ground?.size !== n) {
      let img = document.createElement('canvas'),
        s = 2;
      img.width = W * s;
      img.height = H * s;
      let c = img.getContext('2d')!;
      c.scale(s, s);
      c.translate(W / 2, 40);
      for (let i = 0; i < n * n; i++) {
        let r = hash(i, n),
          x = ((r % 97) / 97) * n,
          y = ((r % 89) / 89) * n;
        if (this.season === 'winter') {
          if (r % 23 === 0) {
            tuft(c, wx(x, y), wy(x, y), 0.5);
          }
        } else {
          if (r % 9 === 0 && this.season !== 'spooky') {
            flower(c, wx(x, y), wy(x, y), r);
          } else {
            if (r % 9 === 1) {
              tuft(c, wx(x, y), wy(x, y), 0.5);
            }
          }
        }
      }
      for (let i = n; i > 0; i--) rail(c, [0, i], [0, i - 1], i);
      for (let i = 0; i < n; i++) rail(c, [i, 0], [i + 1, 0], i + 40);
      post(c, wx(n, 0), wy(n, 0));
      this.ground = { size: n, img };
    }
    this.c.drawImage(this.ground.img, -W / 2, -40, W, H);
  }
  drawGrid(n: number) {
    const c = this.c;
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      c.moveTo(wx(i, 0), wy(i, 0));
      c.lineTo(wx(i, n), wy(i, n));
      c.moveTo(wx(0, i), wy(0, i));
      c.lineTo(wx(n, i), wy(n, i));
    }
    c.strokeStyle = '#fff8d055';
    c.lineWidth = 1;
    c.stroke();
  }
  trees: { size: number; list: [number, number, number][] } | null = null;
  /** What grows around the farm: x, y and kind (art.ts). Only low things near the front, so nothing hides the farm. */
  woodsOf(n: number) {
    if (this.trees?.size !== n) {
      const list: [number, number, number][] = [];
      for (let x = -11; x < n + 14; x++)
        for (let y = -11; y < n + 14; y++) {
          const out = Math.max(-1 - x, -1 - y),
            front = Math.max(x - n, y - n),
            h1 = hash(x + 40, y + 71),
            r = h1 % 100,
            k = (h1 >> 7) % 100;
          if (x >= n - 1 && x <= n + 4 && y < n + 14) continue; // the road
          const back = out >= 1 && front < 2,
            far = front >= 6;
          const tall = k < 22 ? 0 : k < 40 ? 1 : k < 50 ? 2 : k < 62 ? 3 : k < 64 ? 4 : k < 66 ? 5 : k < 75 ? 10 : LOW_WOODS[k % 4];
          if ((back && r < 27 + out * 4) || (far && r < 27)) list.push([x + (r % 7) / 9, y + (r % 5) / 7, tall]);
          else if ((front >= 1 || out >= 0) && r > 91) list.push([x + (k % 7) / 9, y + (k % 5) / 7, LOW_WOODS[k % 4]]);
        }
      this.trees = { size: n, list: list.sort((a, b) => a[0] + a[1] - b[0] - b[1]) };
    }
    return this.trees.list;
  }
  outline(x: number, y: number, w: number, d: number, fill: string, stroke: string) {
    const c = this.c;
    c.beginPath();
    c.moveTo(wx(x, y), wy(x, y));
    c.lineTo(wx(x + w, y), wy(x + w, y));
    c.lineTo(wx(x + w, y + d), wy(x + w, y + d));
    c.lineTo(wx(x, y + d), wy(x, y + d));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = stroke;
    c.lineWidth = 2;
    c.stroke();
  }
  drawStageFront(x: number, y: number, flip: boolean, t: number) {
    const c = this.c,
      s = sizeOf('stage', flip);
    c.save();
    c.translate(wx(x + s.w / 2, y + s.d / 2), wy(x + s.w / 2, y + s.d / 2));
    if (flip) c.scale(-1, 1);
    decoLive(c, 'stage', t);
    this.sprite('d-stagefront', 138, 215, 87, (q: any) => deco(q, 'stagefront'));
    c.restore();
  }
  drawRampFront(t?: any) {
    let o = this.c,
      a = sizeOf(t.k, t.f);
    o.save();
    o.translate(wx(t.x + a.w / 2, t.y + a.d / 2), wy(t.x + a.w / 2, t.y + a.d / 2));
    if (t.f) {
      o.scale(-1, 1);
    }
    this.sprite('d-rampfront', 110, 90, 75, (n: any) => deco(n, 'rampfront'));
    o.restore();
  }
  drawStatue(it: Item, X: number, Y: number) {
    const l = this.view.farm.fame.find((q) => q.i === it.h);
    if (!l) return;
    this.c.save();
    this.c.translate(X, Y);
    if (it.f) this.c.scale(-1, 1);
    this.c.drawImage(statuePic(l), -40, -100, 80, 120);
    this.c.restore();
  }
  drawDecoAt(k?: any, x?: any, y?: any, flip?: any, t?: any, split = false, s = 1) {
    let c = this.c,
      s2 = sizeOf(k, flip),
      X = wx(x + s2.w / 2, y + s2.d / 2),
      Y = wy(x + s2.w / 2, y + s2.d / 2);
    c.save();
    c.translate(X, Y);
    if (flip) {
      c.scale(-1, 1);
    }
    let o = decoOf(k),
      half = ((o!.w + o!.d) * TW) / 4 + 26,
      k2 = (BUILDINGS[k] || k === 'junk') && s > 1 ? k + s : k,
      g = this.season === 'winter' && !FLAT.includes(k) && !this.view.up;
    if (k === 'bus') {
      drawBus(this, s, this.view.farm.more?.bus ?? { paint: 0, stripe: 0 });
      c.restore();
      return;
    }
    this.sprite('d-' + k2 + (g ? '*' : ''), half, TALL[k] + 34 + (o!.w + o!.d) * 9, half / 2 + 18, (q: any) => deco(q, k2), g ? (x: any) => snowOver(x, RES) : undefined);
    if (k !== 'stage') {
      decoLive(c, k, t);
    }
    c.restore();
    if (k === 'stage' && !split) {
      this.drawStageFront(x, y, flip, t);
    }
  }
  drawCrew(L?: any, p?: any) {
    let step = p.walk ? 1 + Math.floor(((p.walk % (Math.PI * 2)) / (Math.PI * 2)) * 10) : 0,
      bang = Math.round(p.bang * 5),
      p2 = (L.genre === 'beat' || !!L.wear?.shirt) && p.face < 0;
    this.c.scale(p.face, 1);
    this.sprite(`z${L.key}${p2 ? 'm' : ''}${p.back ? 'b' : ''}${p.horns ? 'h' : ''}${p.blink ? '-' : ''}${step}/${bang}${p.act ? p.act + p.beat : ''}`, 60, 112, 20, (q: any) =>
      zombie(q, L, { ...p, mirror: p2, face: 1, walk: step ? ((step - 0.5) / 10) * Math.PI * 2 : 0, bang: bang / 5 }),
    );
  }
  frame = (ts?: any) => {
    if (this.dead || ((this.raf = requestAnimationFrame(this.frame)), !this.ptrs.size && ts - this.last < 30)) return;
    let dt = Math.min(0.1, (ts - (this.last || ts)) / 1_000);
    this.last = ts;
    if (!this.stageShow) {
      this.stepWalkers(dt);
      this.stepPets(dt);
      if (ts - this.lastJobs > 3_000) {
        this.lastJobs = ts;
        this.tick();
      }
      this.draw(calm() ? 0 : ts / 1_000);
    }
  };
  draw(t?: any) {
    let c = this.c,
      { z } = this.cam,
      v = this.view,
      f = v.farm,
      now = this.now(),
      s = v.kind === 'mine',
      f2 = seasonAt(now),
      under = !!v.up,
      l = weatherAt(now) === 'rain' && !under;
    if (f2 !== this.season) {
      this.season = f2;
      this.grass = [];
      this.ground = null;
    }
    let d = seasonTint(f2);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.translate(this.w / 2, this.h / 2);
    c.scale(z, z);
    c.translate(-this.cam.x, -this.cam.y);
    let tl = this.toWorld(0, 0),
      br = this.toWorld(this.w, this.h),
      seen = (X?: any, Y?: any, m = 60) => X > tl.x - m && X < br.x + m && Y > tl.y - m / 2 && Y < br.y + m * 1.6,
      pines = under ? this.cragsOf(f.size) : this.woodsOf(f.size),
      drawPine = ([x, y, kind]: any) => {
        let X = wx(x, y),
          Y = wy(x, y);
        if (!seen(X, Y, 90)) return;
        c.save();
        c.translate(X, Y);
        if (under) {
          this.sprite('crag' + kind, 48, 112, 24, (q: any) => crag(q, kind));
          c.restore();
          return;
        }
        let N = hash(Math.floor(x), Math.floor(y)) % 4,
          q = d === 'fall' && kind < 4;
        this.sprite(
          'w' + kind + (q ? 'f' + N : d === 'snow' ? '*' : ''),
          48,
          112,
          18,
          (q: any) => woods(q, kind),
          q ? (Z: any) => turnLeaves(Z, N) : d === 'snow' ? (Z: any) => snowOver(Z, RES, kind < 4 ? 2.6 : 1.3) : undefined,
        );
        c.restore();
      };
    if (under) this.drawUnder(f.size, tl, br);
    else {
      c.fillStyle = this.grassOf(false);
      c.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }
    let behind = (p?: any) => p[0] < f.size && p[1] < f.size;
    for (let p of pines) {
      if (behind(p)) {
        drawPine(p);
      }
    }
    if (!under) {
      this.drawGround();
      drawRoad(this, f2);
    } else
      for (let i = 0; i <= f.size; i += 2) for (const [x, y] of i ? [[i, 0], [0, i]] : [[0, 0]]) {
        c.save();
        c.translate(wx(x, y), wy(x, y));
        this.sprite('chain', 8, 34, 6, chainPost);
        c.restore();
      }
    let t0 = this.tool;
    if (t0) {
      this.drawGrid(f.size);
    }
    if (this.hover && !this.drag && t0?.t !== 'ghost' && this.hover.x >= 0 && this.hover.y >= 0 && this.hover.x < f.size && this.hover.y < f.size) {
      this.outline(this.hover.x, this.hover.y, 1, 1, '#ffffff26', '#fff3d688');
    }
    let things: { k: number; draw: () => void }[] = [];
    if (!under) roadThings(this, t, things);
    for (let it of f.items) {
      if (t0?.t === 'ghost' && t0.id === it.i) continue;
      if (it.k === 'bus' && (this.driving || f.gig?.stops)) continue;
      let s2 = sizeOf(it.k, it.f),
        X = wx(it.x + s2.w / 2, it.y + s2.d / 2),
        Y = wy(it.x + s2.w / 2, it.y + s2.d / 2);
      if (!seen(X, Y, 140)) continue;
      let key = it.x + it.y + (s2.w + s2.d) / 2;
      if (it.k === 'plot' || it.k === 'vinyl') {
        things.push({
          k: key - 100,
          draw: () => {
            c.save();
            c.translate(X, Y);
            if (it.k === 'vinyl') this.sprite('vinyl', 32, 18, 20, (q: any) => deco(q, 'vinyl'));
            else {
              let wet = l || !!it.c?.w || !!it.c?.r;
              if (under) this.sprite('hplot', 38, 24, 22, (q: any) => hellPlot(q, false));
              else this.sprite('plot' + wet, 38, 24, 22, (q: any) => plotTile(q, wet));
            }
            c.restore();
            if (this.picked === it) {
              this.outline(it.x, it.y, 1, 1, '#ffffff40', '#fff3d6');
            }
          },
        });
      }
      if (it.c) {
        let g2 = it.c,
          stage = isRare(it),
          p = growth(g2, now),
          wide = g2.k === 'melon',
          fx = g2.k === 'pepper' ? effectOf(it) : 0,
          CY = Y + (wide ? TH / 2 : 0),
          stage2 = p >= 1 ? 3 : p > 0.55 ? 2 : p > 0.18 ? 1 : 0;
        things.push({
          k: key + (wide ? 1 : 0),
          draw: () => {
            c.save();
            c.translate(X, CY);
            if (stage2 === 3) {
              let b2 = Math.sin(t * 3 + it.x * 1.7 + it.y);
              c.scale(1 - b2 * 0.025, 1 + b2 * 0.035);
            } else {
              if (stage2) {
                c.transform(1, 0, Math.sin(t * 1.3 + it.x) * 0.035, 1, 0, 0);
              }
            }
            pepperColor.now = fx;
            this.sprite(`c-${g2.k}${stage2}${stage && stage2 === 3 ? 'r' : ''}${fx || ''}`, 72, 122, 34, (q: any) => crop(q, g2.k, stage2, stage));
            c.restore();
            if (stage2 === 3) {
              this.sparkle(X, CY - (wide || g2.k === 'amptree' ? 74 : 52), t + it.x + it.y * 0.6);
            }
            if (stage && stage2 > 1) for (let [Ke, Wa] of ['#ffe45c', '#ff9ad0', '#8fe3ff'].entries()) this.sparkle(X - 34 + Ke * 18, Y - 26 - Ke * 17, t + Ke * 0.55 + it.x, Wa);
          },
        });
      } else {
        if (it.k !== 'plot' && it.k !== 'vinyl') {
          things.push({
            k: key,
            draw: () => {
              if (this.picked === it) {
                this.outline(it.x, it.y, s2.w, s2.d, '#ffffff40', '#fff3d6');
              }
              if (it.k === 'statue') this.drawStatue(it, X, Y);
              else this.drawDecoAt(it.k, it.x, it.y, !!it.f, t, true, it.k === 'junk' ? 1 + (it.i % 3) : it.l);
              if (s && ((it.k === 'merch' && tillNow(f, now) >= 10) || (it.k === 'studio' && royaltiesDue(f, now) >= 10) || (it.k === 'venue' && showDone(f, now)))) {
                c.save();
                c.translate(X, Y - (it.k === 'studio' ? 104 : it.k === 'venue' ? 140 : 74) + Math.sin(t * 3) * 3);
                this.sprite('till', 16, 16, 16, (N: any) => coin(N, 13));
                c.restore();
              }
            },
          });
        }
      }
      if (it.k === 'stage') {
        things.push({ k: key + 0.3, draw: () => this.drawStageFront(it.x, it.y, !!it.f, t) });
      }
    }
    for (let zm of f.zombies) {
      let w = this.walkers.get(zm.i);
      if (!w) continue;
      let q = this.walkerPos(w),
        moving = w.p > 0,
        act = w.busy > 0 ? (w.act ?? undefined) : undefined;
      things.push({
        k: q.key,
        draw: () => {
          c.save();
          c.translate(q.X, q.Y);
          if (q.rot) {
            c.rotate(q.rot);
          }
          let nod = act === 'guitar' || act === 'bass' ? 0.35 : act === 'drum' || act === 'sing' ? 0.15 : 0,
            bang = w.bang > 0 ? Math.max(0, Math.sin(w.bang * 11)) : nod ? nod * Math.max(0, Math.sin(w.phase * 1.3)) : 0;
          this.drawCrew(lookFor(zm.look, zm.g, zm.wear), {
            act,
            beat: (q.air ?? 0) > 0.25 ? 4 : act ? (Math.sin(w.phase * (act === 'shred' ? 4 : act === 'stomp' || act === 'lift' ? 0.8 : 1.3)) > 0 ? 1 : -1) : 0,
            walk: moving ? w.phase + 0.001 : 0,
            bang,
            face: act && w.spot ? (q.face ?? w.spot.face) : w.dx - w.dy >= 0 ? 1 : -1,
            back: moving && w.dx + w.dy < 0 && w.bang <= 0,
            horns: w.bang > 0 && !act,
            blink: w.blink < 0,
          });
          if (zm.p && !act && !moving && !q.rot) {
            c.translate(-7, -19);
            this.sprite('pin' + zm.p, 6, 6, 6, (N: any) => pathPin(N, zm.p!, 0.5));
          }
          if (act === 'drum' && !w.spot) {
            c.scale(0.95, 0.95);
            this.sprite('bucket', 16, 20, 16, noteBox);
          }
          c.restore();
          if (act === 'nap') {
            this.zzz(q.X, q.Y - 52, w.phase / 5.5);
          }
          let Z = act === 'skate' && w.spot && f.items.find((Te) => Te.i === w.spot!.item);
          if (Z) {
            this.drawRampFront(Z);
          }
          if (act && ['guitar', 'bass', 'sing', 'drum', 'shred', 'porch'].includes(act)) {
            this.note(q.X, q.Y - 58, w.phase / 5.5 + zm.i * 0.37, zm.i);
          }
        },
      });
    }
    for (let y of f.pets) {
      let T = this.pets.get(y.i);
      if (!T) continue;
      let P = this.walkerPos(T),
        E = T.busy > 0,
        O = y.k === 'bat' || T.p > 0 || E ? Math.floor(((T.phase % (Math.PI * 2)) / (Math.PI * 2)) * 10) : 0;
      things.push({
        k: P.key + (y.k === 'bat' ? 0.8 : 0.01),
        draw: () => {
          c.save();
          c.translate(P.X, P.Y - (T.bang > 0 ? Math.abs(Math.sin(T.bang * 9)) * 7 : 0));
          c.scale(T.dx - T.dy >= 0 ? 1.15 : -1.15, 1.15);
          this.sprite(`p${y.k}${O}${E ? 'd' : ''}`, 34, 64, 10, (N: any) => pet(N, y.k, (O / 10) * Math.PI * 2, E));
          c.restore();
        },
      });
    }
    if (this.guest && s && !under) {
      let y = this.guest,
        T = VISITORS.find((O) => O.id === y.id),
        P = wx(y.x + 0.5, y.y + 0.5),
        E = wy(y.x + 0.5, y.y + 0.5);
      things.push({
        k: y.x + y.y + 1,
        draw: () => {
          c.save();
          c.translate(P, E);
          this.drawCrew(lookFor(T!.look, T!.g, T!.wear), { walk: 0, bang: 0, face: -1, back: false, horns: false, blink: Math.sin(t * 1.3) > 0.985 });
          c.restore();
          c.save();
          c.translate(P, E - 92 + Math.sin(t * 3) * 3);
          c.fillStyle = '#ffd04a';
          c.strokeStyle = INK;
          c.lineWidth = 2.4;
          c.beginPath();
          c.arc(0, 0, 10, 0, 7);
          c.fill();
          c.stroke();
          c.fillStyle = INK;
          c.font = '800 15px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('!', 0, 1);
          c.restore();
        },
      });
    }
    this.stageLabel = null;
    if (!under) this.drawFest(t, things);
    const show = !under && f.more?.club?.show, hall = show && buildingOf(f, 'venue');
    if (show && hall && !showDone(f, now)) {
      const q = sizeOf('venue', hall.f);
      this.stageLabel ??= { text: `Tonight: ${show.name}`, x: wx(hall.x + q.w / 2, hall.y + q.d / 2), y: wy(hall.x + q.w / 2, hall.y + q.d / 2) - 124 };
    }
    things.sort((a, b2) => a.k - b2.k).forEach((q) => q.draw());
    for (let p of pines) {
      if (!behind(p)) {
        drawPine(p);
      }
    }
    if (t0?.t === 'ghost') {
      let s = sizeOf(t0.k, t0.flip),
        ok = fits(this.land, t0.k, t0.x, t0.y, t0.flip, t0.id);
      this.outline(t0.x, t0.y, s.w, s.d, ok ? '#c9f29b80' : '#ff5d4a80', ok ? '#fff3d6' : '#ff5d4a');
      c.globalAlpha = 0.85;
      this.drawDecoAt(t0.k, t0.x, t0.y, t0.flip, t, false, f.items.find((P) => P.i === t0.id)?.l);
      c.globalAlpha = 1;
    }
    this.night(t, f, under);
    if (under) this.embers(t);
    else this.sky(t, now);
    this.labels();
  }
  /** Sparks drifting up through the Underworld */
  embers(t: number) {
    if (!t) return;
    const c = this.c;
    c.save();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (let k = 0; k < 34; k++) {
      const a = hash(k, 5) % 1000, b = hash(k, 9) % 1000, life = (t * (0.05 + (a % 7) / 120) + b / 1000) % 1;
      c.globalAlpha = Math.sin(life * Math.PI) * 0.85;
      c.fillStyle = k % 3 ? '#ff9a3a' : '#ffe06a';
      c.beginPath();
      c.arc((a / 1000) * this.w + Math.sin(t + k) * 16, this.h * (1.05 - life * 1.1), 1.4 + (k % 3) * 0.7, 0, 7);
      c.fill();
    }
    c.restore();
  }
  sky(t?: any, o?: any) {
    let a = this.c,
      n = weatherAt(o),
      r = this.w,
      i = this.h,
      s = Math.min(1.6, (r * i) / 700_000),
      f = this.season;
    a.save();
    a.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (n === 'rain') {
      a.fillStyle = '#23405a2e';
      a.fillRect(0, 0, r, i);
    }
    if (t) {
      let l = (h?: any, u?: any) => ((h % u) + u) % u,
        d = (h?: any, u?: any) => (pickHash(h, u) % 1_000) / 1_000;
      if (n === 'rain') {
        a.beginPath();
        for (let h = 0; h < 110 * s; h++) {
          let u = l(d(h, 1) * i + t * (620 + d(h, 2) * 260), i + 40) - 20,
            b = l(d(h, 3) * r - t * 90, r + 40) - 20;
          a.moveTo(b, u);
          a.lineTo(b - 3, u + 15);
        }
        a.strokeStyle = '#d8f0ffb0';
        a.lineWidth = 1.5;
        a.stroke();
        a.beginPath();
        for (let h = 0; h < 26 * s; h++) {
          let u = Math.floor(t * 1.6 + d(h, 4)),
            b = (t * 1.6 + d(h, 4)) % 1,
            m = d(h, u) * r,
            g = d(h + 99, u) * i;
          a.moveTo(m + 2 + b * 7, g);
          a.ellipse(m, g, 2 + b * 7, 1 + b * 3, 0, 0, 7);
        }
        a.strokeStyle = '#ffffff66';
        a.lineWidth = 1.2;
        a.stroke();
      } else if (n === 'snow') {
        a.fillStyle = '#ffffffe6';
        a.beginPath();
        for (let h = 0; h < 90 * s; h++) {
          let u = l(d(h, 1) * i + t * (34 + d(h, 2) * 40), i + 20) - 10,
            b = l(d(h, 3) * r + Math.sin(t * 0.8 + h) * 18, r),
            m = 1.3 + d(h, 5) * 2.2;
          a.moveTo(b + m, u);
          a.arc(b, u, m, 0, 7);
        }
        a.fill();
      }
      if (f === 'fall' || f === 'spooky' || f === 'spring')
        for (let h = 0; h < 13 * s; h++) {
          let u = l(d(h, 6) * i + t * (24 + d(h, 7) * 22), i + 30) - 15,
            b = l(d(h, 8) * r + Math.sin(t * 0.9 + h) * 34 - t * 8, r + 30) - 15;
          a.save();
          a.translate(b, u);
          a.rotate(Math.sin(t * 1.4 + h) * 1.2 + h);
          a.scale(1, 0.55 + 0.4 * Math.sin(t * 2 + h));
          a.beginPath();
          if (f === 'spring') {
            a.ellipse(0, 0, 3.6, 2.4, 0, 0, 7);
          } else {
            a.moveTo(-7, 0);
            a.quadraticCurveTo(0, -7, 7, 0);
            a.quadraticCurveTo(0, 7, -7, 0);
          }
          a.fillStyle = f === 'spring' ? '#ffb8d8' : ['#e07a1f', '#d8462a', '#f0b42a'][h % 3];
          a.fill();
          if (f !== 'spring') {
            a.strokeStyle = INK;
            a.lineWidth = 1.3;
            a.stroke();
          }
          a.restore();
        }
      if (f === 'spooky')
        for (let h = 0; h < 4; h++) {
          let u = l(d(h, 9) * r + t * (32 + h * 9), r + 120) - 60,
            b = 110 + d(h, 10) * i * 0.34 + Math.sin(t * 1.3 + h * 2) * 22,
            m = Math.floor(l(t * 1.7 + h * 0.3, 1) * 10);
          a.save();
          a.translate(u, b);
          a.scale(0.55, 0.55);
          this.sprite('pbat' + m, 34, 64, 10, (g: any) => pet(g, 'bat', (m / 10) * Math.PI * 2));
          a.restore();
        }
    }
    a.restore();
  }
  zzz(t?: any, o?: any, a?: any) {
    let n = this.c;
    n.save();
    n.textAlign = 'center';
    n.lineJoin = 'round';
    n.strokeStyle = INK;
    n.fillStyle = '#dff0ff';
    for (let r of [0, 0.5]) {
      let i = (a * 0.35 + r) % 1;
      n.globalAlpha = Math.sin(i * Math.PI);
      n.font = `800 ${9 + i * 9}px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif`;
      n.lineWidth = 3;
      n.strokeText('z', t + 14 + i * 14, o - i * 26);
      n.fillText('z', t + 14 + i * 14, o - i * 26);
    }
    n.restore();
  }
  /** A music note drifting up from whoever is playing */
  note(x: number, y: number, t: number, n: number) {
    const k = (t * 0.55) % 1,
      c = this.c;
    c.save();
    c.globalAlpha = Math.sin(k * Math.PI);
    c.translate(x + 16 + Math.sin(k * 5 + n) * 6, y - k * 26);
    c.fillStyle = ['#ffd04a', '#8fe3ff', '#ff9ad0', '#c9f29b'][n % 4];
    c.strokeStyle = INK;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(2.2, 0);
    c.lineTo(2.2, -10);
    c.quadraticCurveTo(3, -7, 7, -6);
    c.stroke();
    c.beginPath();
    c.ellipse(-0.5, 0.5, 3.4, 2.6, -0.4, 0, Math.PI * 2);
    c.stroke();
    c.fill();
    c.strokeStyle = c.fillStyle;
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(2.2, 0);
    c.lineTo(2.2, -10);
    c.quadraticCurveTo(3, -7, 7, -6);
    c.stroke();
    c.restore();
  }
  sparkle(x?: any, y?: any, t?: any, n = '#fffbe9') {
    let k = (t * 0.6) % 1,
      s = Math.sin(k * Math.PI) * 5,
      c = this.c;
    if (!(s < 0.5)) {
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        let a = (i * Math.PI) / 4,
          r = i % 2 ? s * 0.32 : s;
        c.lineTo(x + 14 + Math.sin(a) * r, y + 14 - Math.cos(a) * r);
      }
      c.closePath();
      c.fillStyle = n;
      c.fill();
    }
  }
  night(t: number, f: Farm, under = false) {
    const d = under ? 0.7 : darkness();
    if (d <= 0) return;
    const c = this.c,
      mix = (a: number) => Math.round(255 + (a - 255) * d);
    c.save();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!under) c.globalCompositeOperation = 'multiply';
    else c.globalAlpha = 0;
    c.fillStyle = `rgb(${mix(158)},${mix(150)},${mix(222)})`;
    c.fillRect(0, 0, this.w, this.h);
    c.restore();
    c.save();
    c.globalCompositeOperation = 'lighter';
    const now = this.now();
    for (const it of f.items) {
      const bright = it.c && CROP_GLOWS[it.c.k],
        gl = bright && growth(it.c!, now) >= 1 ? bright : GLOWS[it.k];
      if (!gl) continue;
      const s = sizeOf(it.k, it.f),
        X = wx(it.x + s.w / 2, it.y + s.d / 2),
        Y = wy(it.x + s.w / 2, it.y + s.d / 2);
      for (const [gx, gy, r, col] of gl) {
        const flick = it.k === 'barrel' ? 1 + Math.sin(t * 8) * 0.05 : 1;
        c.save();
        c.translate(X + (it.f ? -gx : gx), Y + gy);
        c.scale(r * flick, r * flick * 0.8);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, col);
        g.addColorStop(1, col + '00');
        c.globalAlpha = 0.42 * d;
        c.fillStyle = g;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
      }
    }
    c.restore();
  }
  labels() {
    let c = this.c,
      at = Date.now(),
      put = (x?: any, y?: any) => ({ x: (x - this.cam.x) * this.cam.z + this.w / 2, y: (y - this.cam.y) * this.cam.z + this.h / 2 });
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    this.floats = this.floats.filter((q) => at - q.at < 1300);
    for (let q of this.floats) {
      let k = (at - q.at) / 1300,
        p = put(wx(q.x, q.y), wy(q.x, q.y) - 30);
      c.globalAlpha = Math.min(1, (1 - k) * 2.5);
      c.font = '800 18px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';
      c.strokeStyle = INK;
      c.lineWidth = 5;
      c.strokeText(q.text, p.x, p.y - k * 42);
      c.fillStyle = q.color;
      c.fillText(q.text, p.x, p.y - k * 42);
    }
    c.globalAlpha = 1;
    let say = (text?: any, X?: any, Y?: any) => {
      let p = put(X, Y);
      c.font = '700 13px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';
      let w = c.measureText(text).width + 22,
        x = Math.max(w / 2 + 6, Math.min(this.w - w / 2 - 6, p.x));
      c.beginPath();
      c.roundRect(x - w / 2, p.y - 32, w, 26, 9);
      c.fillStyle = '#fff4d2';
      c.strokeStyle = '#5a3418';
      c.lineWidth = 3;
      c.stroke();
      c.fill();
      c.beginPath();
      c.moveTo(p.x - 5, p.y - 7);
      c.lineTo(p.x, p.y);
      c.lineTo(p.x + 5, p.y - 7);
      c.fill();
      c.fillStyle = INK;
      c.fillText(text, x, p.y - 18.5);
    };
    if (this.stageLabel) say(this.stageLabel.text, this.stageLabel.x, this.stageLabel.y);
    if (this.bubble && this.bubble.until > at) {
      say(this.bubble.text, wx(this.bubble.x, this.bubble.y), wy(this.bubble.x, this.bubble.y) - 44);
    }
    for (let z of this.view.farm.zombies) {
      let w = this.walkers.get(z.i);
      if (w && this.pickedZombie === z.i) {
        let q = this.walkerPos(w);
        if (this.chat?.z !== z.i) say(z.name, q.X, q.Y - (z.wear?.hat ? 90 : mythOf(z.g) ? 96 : z.g === 'hair' || z.g === 'doom' ? 80 : 68));
      }
      if (this.chat?.z === z.i && (w || this.view.farm.more?.busk?.z === z.i)) {
        if (Date.now() > this.chat.until) this.chat = null;
        else {
          const q = w ? this.walkerPos(w) : buskSpot(this.view.farm);
          say(this.chat.text, q.X, q.Y - (z.wear?.hat ? 90 : mythOf(z.g) ? 96 : z.g === 'hair' || z.g === 'doom' ? 80 : 68));
        }
      }
    }
    for (let r of this.view.farm.pets) {
      let i = this.pets.get(r.i);
      if (i && this.pickedPet === r.i) {
        let s = this.walkerPos(i);
        say(r.name, s.X, s.Y - (r.k === 'bat' ? 60 : 36));
      }
    }
  }
  float(x: number, y: number, text: string, color: string) {
    this.floats.push({ x, y, text, color, at: Date.now() });
  }
  tip(it: Item, text: string) {
    this.bubble = { x: it.x + 0.5, y: it.y + 0.5, text, until: Date.now() + 3200 };
    this.live(text);
  }
  live(text: string) {
    this.el.live.textContent = text;
  }
  lastSay = '';
  lastSayAt = 0;
  say(text: string) {
    if (!text || (text === this.lastSay && Date.now() - this.lastSayAt < 2500)) return;
    this.lastSay = text;
    this.lastSayAt = Date.now();
    toast(text);
  }
  clear() {
    this.shut();
    this.tray = null;
    this.booking = null;
    this.draft = null;
    this.fight = null;
    this.pickedPet = null;
    this.mixing = [];
    this.made = null;
    this.tool = null;
    this.picked = null;
    this.pickedZombie = null;
    this.refresh();
  }
  openTray(t: Tray) {
    const same = this.tray === t;
    this.clear();
    if (!same) {
      this.tray = t;
      if (t === 'friends' && this.loaded) void this.load();
    }
    this.refresh();
  }
  refresh() {
    if (this.dead) return;
    let v = this.view,
      f = this.mine,
      lv = levelOf(v.farm.xp),
      e = this.el,
      home = v.kind === 'mine';
    this.root.classList.toggle('visiting', !home);
    e.title.textContent = v.up ? 'The Underworld' : home ? 'Riff Ranch' : `${v.name}’s farm`;
    e.level.textContent = `Level ${lv.level}`;
    e.bar.style.width = Math.round((lv.into / lv.need) * 100) + '%';
    e.coins.textContent = fmt(f.coins);
    e.vibe.textContent = `${fmt(vibeOf(v.farm))} vibe`;
    e.vibe.title = 'Decorations add vibe. Vibe makes crops grow faster.';
    let goal = GOALS[f.goal];
    e.goal.hidden = !home || !!this.tray || !!this.tool;
    let s = weatherAt(this.now()),
      f2 = SEASON_NAMES[seasonAt(this.now())];
    e.sky.hidden = !!v.up;
    e.sky.textContent = `${f2[0].toUpperCase()}${f2.slice(1)}${s === 'clear' ? '' : `, ${s}`}`;
    this.renderMail();
    if (!e.note.childElementCount) {
      e.note.append(
        this.icon(24, 24, (l) => {
          for (let [d, h] of [
            ['#1d0f07', 5.4],
            ['#fff6dc', 2.4],
          ] as any[]) {
            l.strokeStyle = l.fillStyle = d;
            l.lineWidth = h;
            l.lineJoin = 'round';
            l.beginPath();
            l.moveTo(9, 17);
            l.lineTo(9, 6);
            l.lineTo(18, 4);
            l.lineTo(18, 15);
            l.stroke();
            for (let u of [7, 16]) {
              l.beginPath();
              l.ellipse(u, u === 7 ? 17.6 : 15.6, 2.6, 2, 0, 0, 7);
              l.stroke();
              l.fill();
            }
          }
        }),
      );
      this.musicChanged();
    }
    if (goal) {
      let [n, _of] = goal.at(f);
      e.goal.replaceChildren(h('small', null, goal.stage), h('span', null, goal.text), h('b', null, `${fmt(Math.min(n, _of))}/${fmt(_of)}`));
    } else e.goal.replaceChildren(h('small', null, 'Legend'), h('span', null, 'You’ve done it all. Play on'));
    if (f.quest) {
      e.goal.append(
        h('small', null, `The roadie, ${timeLeft(f.quest.until - this.now())} left`),
        h('span', null, `Pick ${f.quest.n} crops`),
        h('b', null, `${Math.min(f.quest.n, f.stats.harvested - f.quest.from)}/${f.quest.n}`),
      );
    }
    this.renderBar();
    this.renderDock();
    this.renderTray();
  }
  btn(label: string, onclick: () => void, cls = '', disabled = false) {
    return h('button', { type: 'button', class: 'fr-btn ' + cls, onclick, disabled }, label);
  }
  renderBar() {
    let t = this.tool,
      f = this.land,
      v = this.view,
      out = [],
      note = (s?: any) => h('span', { class: 'fr-note' }, s);
    if (t?.t === 'seed') {
      let c = cropOf(t.k);
      out.push(
        note(`Planting ${c!.name.toLowerCase()}. Tap or drag over plots`),
        this.btn('Done', () => this.clear(), 'go'),
      );
    } else if (t?.t === 'paint')
      out.push(
        note(t.k === 'plot' ? `Plots: ${plotCount(f)} of ${plotLimit(f)}. Tap or drag on grass` : `${decoOf(t.k)!.name}. Tap or drag on grass`),
        this.btn('Done', () => this.clear(), 'go'),
      );
    else if (t?.t === 'ghost') {
      let ok = fits(f, t.k, t.x, t.y, t.flip, t.id),
        turn = () => {
          t.flip = !t.flip;
          let q = sizeOf(t.k, t.flip);
          t.x = Math.max(0, Math.min(f.size - q.w, t.x));
          t.y = Math.max(0, Math.min(f.size - q.d, t.y));
          this.refresh();
        };
      out.push(
        note(decoOf(t.k)!.name),
        this.btn('Cancel', () => this.clear()),
        this.btn('Turn', turn),
        this.btn(t.id || t.h || f.stash[t.k as keyof Farm['stash']] ? 'Put here' : `Buy for ${fmt(decoOf(t.k)!.cost)}`, () => this.confirmGhost(), 'go', !ok),
      );
    } else if (this.pickedZombie !== null) {
      let z = v.farm.zombies.find((q) => q.i === this.pickedZombie);
      if (z) {
        out.push(
          h(
            'span',
            { class: 'fr-note fr-who' },
            h('small', null, `${moodOf(z).name}: ${moodOf(z).habit.toLowerCase()}${bestFriend(v.farm.zombies, z) ? `. Best friend: ${bestFriend(v.farm.zombies, z).name}` : ''}`),
          ),
          note(
            `${z.name}: ${z.g ? genreOf(z.g)!.name + ', ' : ''}${PART_NAME[z.part].toLowerCase()}, skill ${skillOf(z.xp)}${z.p && v.kind !== 'mine' ? `, ${pathOf(z.p)!.name.toLowerCase()}` : ''}${z.job ? `, ${JOBS.find((j) => j.id === z.job)!.name.toLowerCase()}` : ''}`,
          ),
          ...(v.kind === 'mine'
            ? [
                ...pathBtn(this, z),
                this.btn('Rename', () => {
                  this.rename(z.i);
                }),
                this.btn('Style', () => this.style(z.i)),
                this.btn('Job', () => {
                  this.clear();
                  this.tray = 'band';
                  this.bandTab = 'crew';
                  this.refresh();
                }),
                ...(this.mine.zombies.length > 1
                  ? [
                      this.btn('Combine', () => {
                        this.clear();
                        this.tray = 'band';
                        this.bandTab = 'combine';
                        if (!isAway(this.mine, z.i)) {
                          this.mixing = [z.i];
                        }
                        this.refresh();
                      }),
                    ]
                  : []),
              ]
            : []),
          this.btn('Headbang', () => this.greet(z.i), 'go'),
        );
      }
    } else if (this.pickedPet !== null && v.farm.pets.some((i) => i.i === this.pickedPet)) {
      let i = v.farm.pets.find((f) => f.i === this.pickedPet),
        s = petOf(i!.k);
      out.push(
        note(`${i!.name}: ${s!.name.toLowerCase()}. ${s!.note}`),
        ...(v.kind === 'mine'
          ? [
              this.btn('Rename', () => {
                this.renamePet(i!.i);
              }),
            ]
          : []),
        this.btn(
          'Pet',
          () => {
            let f = this.pets.get(i!.i);
            if (f) {
              f.bang = 1.4;
            }
            this.live(`${i!.name} is happy`);
          },
          'go',
        ),
      );
    } else if (this.picked && BUILDINGS[this.picked.k]) {
      let i = this.picked,
        s = decoOf(i.k),
        f2 = levelOfBuilding(i),
        l = upgradeCost(i),
        d = i.k === 'merch' ? tillNow(f, this.now()) : i.k === 'studio' ? royaltiesDue(f, this.now()) : 0,
        h =
          i.k === 'barn'
            ? `Crops sell for ${f2 * 10}% more`
            : i.k === 'garage'
              ? `Free zombies get ${f2} skill point${f2 === 1 ? '' : 's'} an hour`
              : i.k === 'studio'
                ? f2 === 1 ? 'Records pay royalties for a week' : `Records get better and take ${(f2 - 1) * 15}% less time`
                : i.k === 'bus'
                  ? `Up to ${busStops(f)} cities in one trip`
                  : i.k === 'venue'
                    ? `${CLUB.names[f2 - 1]} for ${fmt(CLUB.cap[f2 - 1])} people`
                    : `${fmt(tillPerHour(f, f2))} coins an hour, for up to 8 hours`;
      out.push(
        note(i.k === 'portal' ? s!.name : `${s!.name}, level ${f2}. ${h}`),
        ...(i.k === 'portal' ? [this.btn('Go down', () => goDown(this), 'go')] : []),
        ...(d ? [this.btn(`Collect ${fmt(d)}`, () => (i.k === 'studio' ? royalties(this) : this.collect()))] : []),
        ...(i.k === 'bus' ? busButtons(this) : []),
        ...(i.k === 'venue' ? [this.btn('Book a show', () => { this.clear(); this.tray = 'band'; this.bandTab = 'venue'; this.refresh(); }, 'go')] : []),
        ...(i.k === 'studio' ? [this.btn('Records', () => { this.clear(); this.tray = 'band'; this.bandTab = 'records'; this.refresh(); })] : []),
        this.btn(`Sell for ${fmt(refundOf(i.k, i.l))}`, () => {
          this.sell(i);
        }),
        this.btn('Move', () => {
          this.picked = null;
          this.tool = { t: 'ghost', k: i.k, id: i.i, x: i.x, y: i.y, flip: !!i.f };
          this.refresh();
        }),
        ...(l !== null
          ? [
              this.btn(
                `Upgrade for ${fmt(l)}`,
                () => {
                  if (this.act(() => upgrade(f, i.i))) {
                    toast(`${s!.name} is level ${levelOfBuilding(i)} now!`, 4_000);
                  }
                },
                'go',
              ),
            ]
          : []),
      );
    } else if (this.picked && this.picked.k !== 'plot') {
      let it = this.picked,
        d = decoOf(it.k), leg = it.k === 'statue' ? f.fame.find((l) => l.i === it.h) : undefined;
      out.push(
        note(leg ? `${leg.name}, ${PART_NAME[leg.part].toLowerCase()}. Hall of Fame, ${new Date(leg.at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}` : d!.name),
        this.btn(d!.gig ? 'Put away' : `Sell for ${fmt(refundOf(it.k))}`, () => {
          this.sell(it);
        }),
        this.btn(
          'Move',
          () => {
            this.picked = null;
            this.tool = { t: 'ghost', k: it.k, id: it.i, x: it.x, y: it.y, flip: !!it.f };
            this.refresh();
          },
          'go',
        ),
      );
    } else {
      if (v.kind !== 'mine') {
        out.push(
          note(v.up ? `Under ${v.name}’s farm` : v.left > 0 ? `Tap growing crops to water them: ${v.left} left today` : 'You’ve watered all you can today'),
          ...(this.tray === 'gift' || v.up
            ? []
            : [
                this.btn('Leave a gift', () => {
                  this.tray = 'gift';
                  this.refresh();
                }),
                this.btn('Battle their band', () => this.challenge(v.name, v.farm)),
              ]),
          ...(v.up ? [this.btn('Go up', () => goUp(this))] : []),
          this.btn('Go home', () => this.goHome(), 'go'),
        );
      }
    }
    if (!out.length && v.kind === 'mine' && v.up && !this.tray) out.push(note('Everything glows down here'), this.btn('Go up', () => goUp(this), 'go'));
    this.el.bar2.replaceChildren(...out);
    this.el.bar2.hidden = !out.length;
  }
  async rename(id: number) {
    const z = this.mine.zombies.find((q) => q.i === id);
    if (!z) return;
    const n = await promptText('Name this zombie', z.name, 'Name (up to 16 letters)');
    if (n === null || !n.trim()) return;
    const cur = this.mine.zombies.find((q) => q.i === id);
    if (!cur) return;
    cur.name = zombieName(n);
    this.changed();
  }
  async renamePet(t?: any) {
    let o = this.mine.pets.find((r) => r.i === t),
      a = o && (await promptText('Name your pet', o.name, 'Name (up to 16 letters)')),
      n = this.mine.pets.find((r) => r.i === t);
    if (a?.trim() && n) {
      n.name = zombieName(a);
      this.changed();
    }
  }
  collect() {
    let t = emptyTill(this.mine, this.now()),
      o = this.mine.items.find((a) => a.k === 'merch');
    if (t && o) {
      this.float(o.x + 1, o.y + 0.5, `+${fmt(t)}`, '#ffe08a');
      this.changed();
    }
  }
  style(t?: any) {
    this.clear();
    this.tray = 'band';
    this.bandTab = 'style';
    this.styling = t;
    this.refresh();
  }
  async sell(it?: any) {
    if (!(
      refundOf(it.k, it.l) >= 1_000 &&
      !(await confirmBox(`Sell the ${decoOf(it.k)!.name.toLowerCase()}?`, `You get ${fmt(refundOf(it.k, it.l))} coins, half of what it cost.`, 'Sell it'))
    )) {
      this.picked = null;
      this.act(() => remove(this.land, it.i));
      this.refresh();
    }
  }
  renderDock() {
    let d = this.el.dock;
    d.hidden = this.view.kind !== 'mine' || !!this.tool;
    if (d.hidden) return;
    let b2 = (id?: any, label?: any, draw?: any) =>
      h(
        'button',
        { type: 'button', class: 'fr-tab' + (this.tray === id ? ' on' : ''), 'aria-expanded': String(this.tray === id), onclick: () => this.openTray(id) },
        this.icon(44, 38, draw),
        label,
      );
    let on = String(this.tray) + (this.mine.gig ? gigDone(this.mine, this.now()) : '') + !!this.view.up;
    if (!d.childElementCount || d.dataset.on !== on) {
      let had = document.activeElement && d.contains(document.activeElement) ? [...d.children].indexOf(document.activeElement) : -1;
      d.dataset.on = on;
      d.replaceChildren(
        b2('seeds', 'Plant', (c: any) => {
          c.translate(22, 34);
          c.scale(0.72, 0.72);
          crop(c, this.view.up ? 'ember' : 'pick', 3);
        }),
        b2('shop', 'Decorate', (c: any) => {
          c.translate(22, 30);
          c.scale(0.7, 0.7);
          deco(c, 'amp');
        }),
        b2('band', 'Band', (c: any) => {
          c.translate(20, 20);
          partIcon(c, 'guitar');
        }),
        b2('goals', 'Goals', (c: any) => {
          c.translate(22, 20);
          coin(c, 14);
        }),
        b2('friends', 'Friends', (c: any) => {
          c.translate(22, 36);
          c.scale(0.56, 0.56);
          zombie(c, lookFor(1), { walk: 0, bang: 0, face: 1, back: false, horns: true, blink: false });
        }),
      );
      if (this.mine.gig) {
        d.children[2].append(h('span', { class: 'fr-badge' + (gigDone(this.mine, this.now()) ? ' go' : '') }, gigDone(this.mine, this.now()) ? 'Back!' : 'Away'));
      }
      if (had >= 0) {
        (d.children[had] as HTMLElement).focus();
      }
    }
  }
  /** The mail order button at the edge of the screen, with how many can be sent */
  renderMail() {
    const e = this.el.mail, n = ordersReady(this.mine), on = this.tray === 'orders', key = `${n}${on}`;
    e.hidden = this.view.kind !== 'mine';
    if (e.dataset.on === key) return;
    e.dataset.on = key;
    e.classList.toggle('on', on);
    e.setAttribute('aria-expanded', String(on));
    e.setAttribute('aria-label', n ? `Mail orders, ${n} ready to send` : 'Mail orders');
    e.replaceChildren(this.icon(28, 24, letter), ...(n ? [h('span', { class: 'fr-badge go' }, String(n))] : []));
  }
  /** Now and then someone in the crew brings up the band */
  chatter(id?: number) {
    const name = this.view.farm.more?.band?.name, t = Date.now();
    if (!name || (!id && t < this.chatAt)) return;
    this.chatAt = t + 100_000 + Math.random() * 120_000;
    const crew = [...this.walkers.keys()], busker = !this.view.up && this.view.farm.more?.busk?.z;
    if (busker) crew.push(busker);
    const z = id ?? crew[Math.floor(Math.random() * crew.length)], lines = bandLines(name);
    if (z === undefined || !lines.length) return;
    const text = lines[Math.floor(Math.random() * lines.length)];
    this.chat = { z, text, until: t + 4500 };
    if (id) this.live(text);
  }
  card(art: HTMLElement, title: string, lines: string[], price: string, onclick: () => void, off = '') {
    return h(
      'button',
      { type: 'button', class: 'fr-card' + (off ? ' off' : ''), onclick: () => (off ? this.say(off) : onclick()) },
      art,
      h('b', null, title),
      ...lines.map((l) => h('small', null, l)),
      h('span', { class: 'fr-price' }, price),
    );
  }
  renderTray() {
    let t = this.el.tray,
      f = this.land,
      kind = this.tray,
      level = levelOf(f.xp).level;
    t.hidden = !kind;
    let keep = t.dataset.kind === kind ? (t.querySelector('.fr-cards')?.scrollLeft ?? 0) : 0,
      keepY = t.dataset.kind === kind ? t.scrollTop : 0;
    t.dataset.kind = kind ?? '';
    if (!kind) {
      t.replaceChildren();
      return;
    }
    let head = (title?: any, ...more: any) =>
      h('header', null, h('h2', null, title), ...more, h('button', { type: 'button', class: 'fr-x', 'aria-label': 'Close', onclick: () => this.clear() }, '✕'));
    if (kind === 'orders') renderOrders(this, t, head);
    else if (kind === 'seeds') {
      let plot = this.picked?.k === 'plot' && !this.picked.c ? this.picked : null,
        cards2 = seasonAt(this.now()),
        level2 = (b?: any) => !!b.season && b.season !== cards2,
        cards3 = CROPS.filter((c) => c.realm === f.realm)
          .sort((b, m) => Number(level2(b)) - Number(level2(m)) || +!!f.bag[m.id] - +!!f.bag[b.id])
          .map((c) =>
            this.card(
              this.icon(74, 66, (q) => {
                let s = c.id === 'pick' || c.id === 'vest' ? 0.92 : c.id === 'cymbal' ? 0.68 : c.id === 'melon' ? 0.56 : c.id === 'amptree' ? 0.6 : c.id === 'soul' || c.id === 'hell' ? 0.68 : 0.78;
                q.translate(c.id === 'vest' ? 33 : 37, 50 + 14 * (1 - s));
                q.scale(s, s);
                pepperColor.now = 3;
                if (c.id === 'melon') for (const [x, y] of [[0, -16], [32, 0], [-32, 0], [0, 16]]) { q.save(); q.translate(x, y); plotTile(q, false); q.restore(); }
                else if (c.realm) { q.fillStyle = '#4a3448'; q.fillRect(-99, -120, 198, 198); hellPlot(q, false); } else plotTile(q, false);
                crop(q, c.id, 3);
              }),
              c.name,
              [`${roughly(c.ms * (1 - growthBonus(f)))}${c.sell ? ` · sells for ${c.sell}${c.harvests > 1 && !c.again ? ` ×${c.harvests}` : ''}` : ''}`, c.note],
              level2(c) ? `In ${SEASON_NAMES[c.season!]}` : level < c.level ? `Level ${c.level}` : f.bag[c.id] ? `${f.bag[c.id]} free` : fmt(c.cost),
              () => {
                this.tray = null;
                this.picked = null;
                this.tool = { t: 'seed', k: c.id };
                if (plot) {
                  this.action(plot.x, plot.y)?.();
                }
                this.refresh();
              },
              level2(c)
                ? `${c.name} only grow in ${SEASON_NAMES[c.season!]}`
                : level < c.level
                  ? `${c.name} unlock at level ${c.level}`
                  : f.coins < c.cost && !f.bag[c.id]
                    ? 'Not enough coins'
                    : '',
            ),
          );
      t.replaceChildren(
        head(
          'Seeds',
          ...(plot
            ? [
                this.btn('Remove plot', () => {
                  this.picked = null;
                  this.tray = null;
                  this.act(() => remove(f, plot.i));
                  this.refresh();
                }),
              ]
            : []),
        ),
        h('div', { class: 'fr-cards' }, ...cards3),
      );
    } else if (kind === 'visitor') this.renderVisitor(t, head);
    else if (kind === 'gift') this.renderGift(t, head);
    else if (kind === 'shop' && this.shopTab === 'pets' && !this.view.up) {
      let l = PETS.map((d) => {
        let h = f.pets.find((u) => u.k === d.id);
        return this.card(
          this.icon(74, 66, (u) => {
            u.translate(35, d.id === 'bat' ? 74 : 52);
            u.scale(1.25, 1.25);
            pet(u, d.id, 1);
          }),
          h ? h.name : d.name,
          [d.note, 'Digs up rare picks'],
          h ? 'Yours' : fmt(d.cost),
          () => {
            if (this.act(() => buyPet(f, d.id, this.now()))) {
              this.syncWalkers();
              this.tray = null;
              toast(`${d.first} the ${d.name.toLowerCase()} moved in!`, 4500);
              this.refresh();
            }
          },
          h ? `${h.name} already lives here` : f.coins < d.cost ? `You need ${fmt(d.cost - f.coins)} more coins` : '',
        );
      });
      t.replaceChildren(
        head('Decorate'),
        this.shopTabs(),
        h('div', { class: 'fr-cards' }, ...l),
        h('p', null, 'Pets follow your zombies around and dig up a rare pick now and then, also while you’re away. Picks buy outfits, and visitors trade for them.'),
      );
    } else if (kind === 'shop') {
      let land = this.shopTab === 'builds' && !this.view.up,
        land2 = nextLand(f),
        cards2 = [];
      if (!land) {
        cards2.push(
          this.card(
            this.icon(74, 66, (q) => {
              q.translate(37, 40);
              if (f.realm) hellPlot(q, false);
              else plotTile(q, false);
            }),
            'Plot',
            [`${plotCount(f)} of ${plotLimit(f)} used`, 'Grow things in it'],
            fmt(PLOT_COST),
            () => this.pick('plot'),
            plotCount(f) >= plotLimit(f) ? (level < 10 && !f.realm ? 'Level up for more plots' : 'That’s every plot that fits here') : '',
          ),
        );
      }
      if (land2 && !land) {
        cards2.push(
          this.card(
            this.icon(74, 66, (q) => {
              q.translate(37, 58);
              q.scale(0.62, 0.62);
              if (f.realm) crag(q, 0);
              else woods(q, 0);
            }),
            'More land',
            [`${f.size}×${f.size} to ${land2.size}×${land2.size}`, f.realm ? 'Cools the lava' : 'Pushes the woods back'],
            fmt(land2.cost),
            () => {
              this.buyLand();
            },
            f.coins < land2.cost ? 'Not enough coins' : '',
          ),
        );
      }
      for (let d of [...DECOS.filter((q) => this.mine.stash[q.id]), ...DECOS.filter((q) => !q.gig && !this.mine.stash[q.id])].filter((b) => (f.realm ? !BUILDINGS[b.id] : !b.realm && !!BUILDINGS[b.id] === land)).sort((a, b) => (f.realm ? +!!b.realm - +!!a.realm : 0))) {
        let d2 = f.items.find((g) => BUILDINGS[g.k] && g.k === d.id),
          f2 = f.stash[d.id];
        cards2.push(
          this.card(
            this.icon(74, 66, (q) => {
              let big = Math.max((d.w + d.d) * 32 + 4, TALL[d.id] + (d.w + d.d) * 10 + 8),
                s = Math.min(1.05, 64 / big);
              q.translate(37, 32 + TALL[d.id] * s * 0.46);
              q.scale(s, s);
              deco(q, d.id);
            }),
            d.name,
            [`+${d.vibe} vibe`, d.note],
            d2 ? `Level ${levelOfBuilding(d2)}` : f2 ? `${f2} in storage` : fmt(d.cost),
            () => {
              if (d2) {
                this.clear();
                this.picked = d2;
                this.refresh();
              } else {
                this.pick(d.id);
              }
            },
            !d2 && !f2 && f.coins < d.cost ? `You need ${fmt(d.cost - f.coins)} more coins` : '',
          ),
        );
      }
      t.replaceChildren(head('Decorate'), ...(f.realm ? [] : [this.shopTabs()]), h('div', { class: 'fr-cards' }, ...cards2));
    } else if (kind === 'band') this.renderBand(t, head);
    else if (kind === 'goals' && this.goalTab === 'found') this.renderFound(t, head);
    else if (kind === 'goals') {
      let rows = GOALS.map((g2, i) => {
        let [n, _of] = g2.at(f),
          done = i < f.goal,
          cur = i === f.goal;
        return h(
          'li',
          { class: done ? 'done' : cur ? 'cur' : '' },
          h('small', null, g2.stage),
          h('span', null, g2.text),
          h('b', null, done ? 'Done' : cur ? `${fmt(Math.min(n, _of))}/${fmt(_of)}` : `+${fmt(g2.reward)}`),
        );
      });
      t.replaceChildren(
        head('From empty lot to headliner'),
        this.goalTabs(),
        h(
          'p',
          null,
          `What you plant grows ${Math.round(growthBonus(f) * 100)}% faster. Your crew of ${f.zombies.length}${f.zombies.length >= MAX_CREW ? ' (full)' : ''} adds ${Math.round(crewBonus(f) * 100)}% to every sale.`,
        ),
        h('ol', { class: 'fr-goals' }, ...rows),
      );
      t.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
    } else if (this.friendTab === 'book') this.renderBook(t, head);
    else if (this.friendTab === 'mine') renderMyFarm(this, t, head, this.friendTabs());
    else {
      let row = (name?: any, sub?: any, left?: any, go?: any, look?: any, festive = false, band?: any) =>
        h(
          'button',
          { type: 'button', class: 'fr-friend', onclick: go },
          band ? logoIcon(this, band.logo, 46) : this.icon(46, 46, (c) => {
            c.translate(21, 66);
            zombie(c, lookFor(look), { walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false });
          }),
          h('span', null, h('b', null, name), h('small', null, sub)),
          h('i', null, festive ? 'Festival!' : left > 0 ? `${left} to water` : 'Visit'),
        );
      t.replaceChildren(
        head('Friends'),
        this.friendTabs(),
        h(
          'div',
          { class: 'fr-friends' },
          ...this.friends.map((q) =>
            row(
              q.name,
              `${q.band ? q.band.name + ' · ' : ''}Level ${q.level} · ${q.stage} · ${q.zombies} zombie${q.zombies === 1 ? '' : 's'}`,
              this.left[q.key] ?? WATER.perFriend,
              () => {
                this.visit(q);
              },
              hash(q.name.length, q.name.charCodeAt(0)) % 9999,
              this.fests.some((x) => x.host === q.key && festLive(x, this.now())),
              q.band,
            ),
          ),
          row('Old Mort', 'The neighbor. Been at it since the 80s', watersLeft(f.mort, this.now()), () => this.visitMort(), 1234),
        ),
        h(
          'p',
          null,
          this.friends.length
            ? `Watering a friend’s crop pays you ${waterPay(this.mine)} coins. Theirs grows faster and sells for more.`
            : 'Your bandmates show up here by themselves as soon as they start a farm.',
        ),
      );
    }
    // on a phone the tabs scroll sideways: keep the open one in view
    const row = t.querySelector<HTMLElement>('.fr-tabs'), open = row?.querySelector<HTMLElement>('.go');
    if (row && open) row.scrollLeft = open.offsetLeft - row.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
    let cards = t.querySelector('.fr-cards');
    if (cards) {
      cards.scrollLeft = keep;
    }
    if (kind !== 'goals') {
      t.scrollTop = keepY;
    }
  }
  face(z?: any) {
    return this.icon(46, 46, (c) => {
      c.translate(21, 66);
      this.portrait(c, z);
    });
  }
  portrait(t?: any, o?: any) {
    if (o.wear?.hat) {
      t.translate(1, -8);
      t.scale(0.72, 0.72);
    } else {
      if (mythOf(o.g)) {
        t.translate(1, -7);
        t.scale(0.7, 0.7);
      } else if (o.g === 'hair' || o.g === 'doom' || o.g === 'scene' || o.g === 'beat') {
        t.translate(1, -3);
        t.scale(0.84, 0.84);
      }
    }
    zombie(t, lookFor(o.look, o.g, o.wear), { walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false });
  }
  tabs(t?: any, o?: any, a?: any, ...n: any) {
    return h(
      'div',
      { class: 'fr-tabs' },
      ...o.map(([r, i]: any) =>
        this.btn(
          i,
          () => {
            a(r);
            this.el.tray.scrollTop = 0;
            this.refresh();
          },
          r === t ? 'go' : '',
        ),
      ),
      ...n,
    );
  }
  picksTag() {
    return h(
      'span',
      { class: 'fr-picks' },
      this.icon(22, 22, (t) => rarePick(t, 11, 11, 0.62)),
      `${this.mine.rp} rare pick${this.mine.rp === 1 ? '' : 's'}`,
    );
  }
  shopTabs() {
    return this.tabs(
      this.shopTab,
      [
        ['things', 'Decorations'],
        ['builds', 'Buildings'],
        ['pets', 'Pets'],
      ],
      (t: any) => {
        this.shopTab = t;
      },
      this.picksTag(),
    );
  }
  friendTabs() {
    return this.tabs(
      this.friendTab,
      [
        ['visit', 'Visit'],
        ['book', `Guestbook (${this.mine.book.length})`],
        ...(DEMO ? [] : [['mine', 'My farm']]),
      ],
      (t: any) => {
        this.friendTab = t;
      },
    );
  }
  renderBook(t?: any, o?: any) {
    let a = [...this.mine.book].reverse().map((n) =>
      h(
        'li',
        null,
        h(
          'span',
          null,
          h('b', null, n.by),
          h('small', null, ` ${new Date(n.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`),
          n.note ? h('p', null, n.note) : null,
          n.got ? h('small', { class: 'fr-perk' }, `Left you: ${n.got}`) : null,
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'fr-x',
            'aria-label': `Remove what ${n.by} wrote`,
            onclick: () => {
              this.mine.book = this.mine.book.filter((r) => r !== n);
              this.changed();
            },
          },
          '✕',
        ),
      ),
    );
    t.replaceChildren(
      o('Friends'),
      this.friendTabs(),
      a.length ? h('ul', { class: 'fr-book' }, ...a) : h('p', null, 'Nobody has signed your guestbook yet. Visit a friend and leave a gift, and maybe they’ll do the same.'),
    );
  }
  renderGift(t?: any, o?: any) {
    let a = this.mine,
      n = this.view,
      r = (n.gifts ?? 0) <= 0 ? 'That’s all for today. Come back tomorrow' : '',
      s =
        this.giftTab === 'crop'
          ? GIFT_CROPS.map((f) =>
              this.card(
                this.icon(74, 66, (l) => {
                  l.translate(37, 58);
                  l.scale(0.72, 0.72);
                  crop(l, f.id, 3);
                }),
                f.name,
                ['A seedling, half grown', f.note],
                fmt(f.cost * 2),
                () => {
                  this.give('crop', f.id);
                },
                r || (a.coins < f.cost * 2 ? 'Not enough coins' : ''),
              ),
            )
          : GIFT_DECOS.map((f) =>
              this.card(
                this.decoIcon(f.id),
                f.name,
                [`+${f.vibe} vibe`],
                fmt(f.cost),
                () => {
                  this.give('deco', f.id);
                },
                r || (a.coins < f.cost ? 'Not enough coins' : ''),
              ),
            );
    t.replaceChildren(
      o(`Something for ${n.name}`),
      h(
        'p',
        null,
        n.kind === 'mort' ? 'Mort always leaves something back. One gift a day.' : `They find it the next time they play. ${n.gifts ?? 0} of ${GIFT.perFriend} left today.`,
      ),
      h(
        'div',
        { class: 'fr-notebox' },
        h('span', null, this.giftNote ? `“${this.giftNote}”` : 'Add a short note, or send only a note'),
        this.btn(this.giftNote ? 'Change' : 'Write', () => {
          this.writeNote();
        }),
        this.btn(
          'Send only the note',
          () => {
            this.give('note');
          },
          'go',
          !this.giftNote || !!r,
        ),
      ),
      this.tabs(
        this.giftTab,
        [
          ['crop', 'Crops'],
          ['deco', 'Decorations'],
        ],
        (f: any) => {
          this.giftTab = f;
        },
      ),
      h('div', { class: 'fr-cards' }, ...s),
    );
  }
  renderVisitor(t?: any, o?: any) {
    let a = this.guest;
    if (!a) {
      t.hidden = true;
      return;
    }
    let n = VISITORS.find((i) => i.id === a.id),
      r = this.mine;
    t.replaceChildren(
      o(n!.name),
      h(
        'div',
        { class: 'fr-guest' },
        this.icon(96, 104, (i) => {
          i.translate(48, 98);
          zombie(i, lookFor(n!.look, n!.g, n!.wear), { walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false });
        }),
        h('p', null, `“${(r.more?.band && a.n % 2 === 0 && n!.fan?.replace('{band}', r.more.band.name)) || n!.hello}”`),
      ),
      ...meetVisitor(r, a.id, a.n).map((i) =>
        h(
          'div',
          { class: 'fr-deal' },
          h('span', null, i.text, i.why ? h('small', null, i.why) : null),
          this.btn(
            i.yes,
            () => {
              let s = '';
              if (this.act(() => (visitorNow(this.mine, this.now())?.n !== a.n ? 'They’ve moved on' : ((s = i.run(this.mine, this.now())), '')))) {
                toast(s, 5_000);
                this.tray = null;
                this.lookAround();
                this.refresh();
              }
            },
            'go',
            !!i.why,
          ),
        ),
      ),
      h(
        'div',
        { class: 'fr-deal' },
        h('span', null, `Moves on in ${timeLeft(a.until - this.now())}`),
        this.btn('No thanks', () => {
          this.act(() => ((this.mine.met = a.n), ''));
          this.tray = null;
          this.lookAround();
          this.refresh();
        }),
      ),
    );
  }
  decoIcon(t?: any) {
    let o = decoOf(t);
    return this.icon(74, 66, (a) => {
      let n = Math.max((o!.w + o!.d) * 32 + 4, TALL[t] + (o!.w + o!.d) * 10 + 8),
        r = Math.min(1.05, 64 / n);
      a.translate(37, 32 + TALL[t] * r * 0.46);
      a.scale(r, r);
      deco(a, t);
    });
  }
  challenge(t?: any, o?: any) {
    let a = lineupOf(o);
    if (!a.length) {
      this.say('They have no band yet');
      return;
    }
    if (this.view.kind !== 'mine') {
      this.goHome();
    }
    this.tray = 'band';
    this.bandTab = 'battle';
    this.faceOff({ name: bandTitle(o, t), band: a });
  }
  faceOff(t?: any) {
    let o = this.mine.zombies.filter((n) => !isAway(this.mine, n.i)).sort((n, r) => r.xp - n.xp),
      a = PARTS.map((n) => o.find((r) => r.part === n)?.i).filter((n) => n !== undefined);
    for (let n of o) {
      if (a.length < MAX_BAND && !a.includes(n.i)) {
        a.push(n.i);
      }
    }
    this.fight = { foe: t, ids: a };
    this.refresh();
  }
  async challengeFriend(t?: any) {
    try {
      let { status: o, body: a } = await this.call('/api/farm?of=' + encodeURIComponent(t.key)),
        n = cleanFarm(a.farm);
      if (o === 200 && n) {
        this.challenge(t.name, n);
      } else {
        if (o !== 401) {
          toast(`${t.name}’s band isn’t around right now`);
        }
      }
    } catch {
      toast('Can’t reach the server. Try again in a moment.');
    }
  }
  startBattle() {
    let t = this.fight;
    if (!t) return;
    let o = battle(this.mine, t.ids, t.foe, this.now());
    if (o.why || !('battle' in o)) {
      this.say(o.why);
      return;
    }
    this.dirty = true;
    this.writeLocal();
    let a = o.battle,
      n = levelOf(this.mine.xp).level,
      r = t.foe;
    document.getElementById('toasts')?.replaceChildren();
    this.music.mood = 'battle';
    this.tray = null;
    this.fight = null;
    this.refresh();
    this.stageShow = new BattleShow(this.root, a, this.mine.more?.band?.name ?? 'Your band', calm(), (i: any) => {
      this.stageShow?.close();
      this.stageShow = null;
      this.music.mood = 'chill';
      this.last = 0;
      this.levelCheck(n);
      this.changed();
      if (a!.prize) {
        toast(`${a!.prize.name} is in your closet. Tap a zombie, then Style`, 5500);
      }
      if (i) {
        this.tray = 'band';
        this.bandTab = 'battle';
        if (!a!.won || !('id' in r)) {
          this.faceOff(r);
        }
      }
      this.refresh();
    });
  }
  renderBattle(t?: any, o?: any, a?: any, n?: any, r?: any) {
    let i = this.mine,
      s = battlesLeft(i, this.now()),
      f = (d?: any) => `${d.length} zombie${d.length === 1 ? '' : 's'}, skill ${Math.round(d.reduce((h: any, u: any) => h + skillOf(u.xp), 0) / d.length)}`;
    if (this.fight) {
      let { foe: d, ids: h2 } = this.fight;
      t.replaceChildren(
        r(
          d.name,
          this.btn('Back', () => {
            this.fight = null;
            this.refresh();
          }),
        ),
        h(
          'div',
          { class: 'fr-lineup' },
          ...d.band.map((u: any) =>
            h(
              'span',
              { title: `${u.name}, ${PART_NAME[u.part as Part].toLowerCase()}` },
              this.icon(46, 46, (b) => {
                b.translate(21, 66);
                this.portrait(b, u);
              }),
              h('small', null, `${PART_NAME[u.part as Part]} ${skillOf(u.xp)}`),
            ),
          ),
        ),
        h('p', null, `Win two rounds of three. ${ROUNDS.map((u) => `${u.name}: ${u.say.toLowerCase()}`).join('. ')}.`),
        h(
          'div',
          { class: 'fr-friends' },
          ...i.zombies.map((u) => {
            let b = h2.includes(u.i),
              m = isAway(i, u.i);
            return n(
              u,
              `${u.g ? genreOf(u.g)!.name + ' · ' : ''}Skill ${skillOf(u.xp)}${m ? ' · busy with the band' : ''}`,
              h('i', null, b ? 'In' : 'Add'),
              () => {
                if (m) {
                  this.say(`${u.name} is busy with the band`);
                } else {
                  if (b) {
                    h2.splice(h2.indexOf(u.i), 1);
                  } else {
                    if (h2.length < MAX_BAND) {
                      h2.push(u.i);
                    } else {
                      this.say(`${MAX_BAND} zombies is the most that fit on stage`);
                    }
                  }
                }
                this.refresh();
              },
              b,
              m,
            );
          }),
        ),
        h(
          'div',
          { class: 'fr-send' },
          h('span', null, h2.length ? `${ourBand(this.mine, 'Your band')}: ${f(h2.map((u: any) => i.zombies.find((b) => b.i === u)))}. Theirs: ${f(d.band)}` : 'Nobody picked yet'),
          this.btn('Battle!', () => this.startBattle(), 'go', !h2.length),
        ),
      );
      return;
    }
    let l = (d?: any, h2?: any, u?: any, b?: any, m?: any, g = false) =>
      h(
        'button',
        { type: 'button', class: 'fr-friend' + (g ? ' off' : ''), onclick: m },
        this.icon(46, 46, (x) => {
          if (u) {
            x.translate(21, 66);
            this.portrait(x, u);
          } else stranger(x);
        }),
        h('span', null, h('b', null, d), h('small', null, h2)),
        h('i', null, b),
      );
    t.replaceChildren(
      o,
      a,
      h('p', null, `${s} battle${s === 1 ? '' : 's'} left today. The first win against a rival gets you an outfit nobody sells.`),
      h(
        'div',
        { class: 'fr-friends' },
        ...RIVALS.map((d, h) => {
          let u = rivalOpen(i, d),
            b = h < i.rivals;
          return l(
            u ? d.name : '???',
            u ? `${d.note} · ${f(d.band)}${b ? '' : ` · win: ${wearOf(d.prize)!.name.toLowerCase()}`}` : `Beat ${RIVALS[h - 1].name} first`,
            u ? d.band[0] : undefined,
            b ? 'Beaten' : u ? 'Battle' : 'Locked',
            () => (u ? this.faceOff(d) : this.say(`Beat ${RIVALS[h - 1].name} first`)),
            !u,
          );
        }),
        ...this.friends.map((d) =>
          l(d.band?.name ?? `${d.name}’s band`, `Level ${d.level} · ${d.zombies} zombie${d.zombies === 1 ? '' : 's'}`, { look: hash(d.name.length, d.name.charCodeAt(0)) % 9999 }, 'Battle', () => {
            this.challengeFriend(d);
          }),
        ),
      ),
    );
  }
  renderTour(t?: any, o?: any, a?: any) {
    if (this.trip) {
      renderTrip(this, t, this.trayHead);
      return;
    }
    let n = this.mine,
      r = STOPS.find((h) => !n.tour.includes(h.id)) ?? STOPS[STOPS.length - 1],
      i = stopOf(this.stop ?? '') ?? r,
      s = stopLocked(n, i),
      f = n.tour.includes(i.id),
      l = Math.min(430, this.w - 60),
      d = h(
        'div',
        { class: 'fr-map' },
        this.icon(l, l * 0.56, (h) =>
          tourMap(
            h,
            l,
            STOPS.map((u) => ({ x: u.x, y: u.y, done: n.tour.includes(u.id), open: !stopLocked(n, u) })),
          ),
        ),
        ...STOPS.map((h2, u) =>
          h(
            'button',
            {
              type: 'button',
              class: 'fr-stop' + (n.tour.includes(h2.id) ? ' done' : stopLocked(n, h2) ? ' shut' : '') + (h2 === i ? ' on' : ''),
              style: `left:${h2.x}%;top:${h2.y}%`,
              'aria-label': `${h2.city}${n.tour.includes(h2.id) ? ', played' : ''}`,
              onclick: () => {
                this.stop = h2.id;
                this.refresh();
              },
            },
            String(u + 1),
          ),
        ),
      );
    t.replaceChildren(
      o,
      a,
      d,
      h(
        'div',
        { class: 'fr-deal' },
        this.decoIcon(i.deco),
        h(
          'span',
          null,
          h('b', null, `${i.city}: ${i.name}`),
          h('small', null, `${i.note}. They love ${genreOf(i.loves)!.name.toLowerCase()}. ${timeLeft(i.ms)} · ${i.min}+ zombies · about ${fmt(i.pay)} coins, ${i.fans} fans`),
          h('small', { class: 'fr-perk' }, f ? `Played. You brought home: ${decoOf(i.deco)!.name.toLowerCase()}` : `Souvenir for a good show: ${decoOf(i.deco)!.name.toLowerCase()}`),
          s ? h('small', null, s) : null,
        ),
        this.btn('Book it', () => this.book(i), 'go', !!s),
      ),
      ...tripButton(this),
    );
  }
  renderStyle(t?: any, o?: any, a?: any) {
    let n = this.mine,
      r = this.slot === 'axe' ? 'guitar' : undefined,
      i = wearIn(this.slot).map((s) => {
        let f = n.closet.includes(s.id),
          l = a.wear?.[s.slot] === s.id,
          d = RIVALS.find((u) => u.prize === s.id),
          h = this.card(
            this.icon(74, 66, (u) => {
              u.translate(s.slot === 'axe' ? 33 : 37, s.slot === 'shirt' ? 92 : s.slot === 'axe' ? 88 : 78);
              u.scale(s.slot === 'hat' ? 0.8 : 1.3, s.slot === 'hat' ? 0.8 : 1.3);
              if (s.slot === 'hat') {
                u.translate(0, 0);
              }
              zombie(u, lookFor(a.look, a.g, { ...a.wear, [s.slot]: s.id }), { act: r, beat: 1, walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false });
            }),
            s.name,
            f ? [] : d ? [`Beat ${RIVALS.indexOf(d) <= n.rivals ? d.name : 'a later rival'}`] : [],
            l ? 'Take off' : f ? 'Put on' : s.cost !== undefined ? fmt(s.cost) : s.picks ? `${s.picks} picks` : 'Win it',
            () => {
              this.act(() => (f ? '' : buyWear(this.mine, s.id)) || setWear(this.mine, a.i, s.id));
            },
            f
              ? ''
              : s.cost !== undefined
                ? n.coins < s.cost
                  ? 'Not enough coins'
                  : ''
                : s.picks
                  ? n.rp < s.picks
                    ? `You need ${s.picks} rare picks. Pets dig them up`
                    : ''
                  : 'You win this in a battle of the bands',
          );
        if (l) {
          h.classList.add('on');
        }
        return h;
      });
    t.replaceChildren(
      o(
        `Dress up ${a.name}`,
        this.btn('Back', () => {
          this.bandTab = 'crew';
          this.styling = null;
          this.refresh();
        }),
      ),
      h(
        'div',
        { class: 'fr-guest' },
        this.icon(110, 116, (s) => {
          s.translate(54, 110);
          s.scale(1.12, 1.12);
          zombie(s, lookFor(a.look, a.g, a.wear), { act: r, beat: 1, walk: 0, bang: 0, face: 1, back: false, horns: !r, blink: false });
        }),
        h('p', null, `What you own, every zombie can wear. ${n.closet.length} of ${WEAR.length} in your closet. The guitar shows when they play guitar or bass.`),
      ),
      this.tabs(
        this.slot,
        SLOTS.map((s) => [s.id, s.name]),
        (s: any) => {
          this.slot = s;
        },
        this.picksTag(),
      ),
      h('div', { class: 'fr-cards' }, ...i),
    );
  }
  book(t?: any) {
    let o = this.mine.zombies.filter((r) => !r.job && !isAway(this.mine, r.i)).sort((r, i) => i.xp - r.xp),
      n = PARTS.map((r) => o.find((i) => i.part === r))
        .filter((r) => !!r)
        .sort((r, i) => i.xp - r.xp)
        .map((r) => r.i);
    for (let r of o) {
      if (n.length < t.min && !n.includes(r.i)) {
        n.push(r.i);
      }
    }
    this.booking = { venue: t, ids: n };
    this.refresh();
  }
  goalTabs() {
    let t = (o?: any, a?: any) =>
      this.btn(
        a,
        () => {
          this.goalTab = o;
          this.el.tray.scrollTop = 0;
          this.refresh();
        },
        this.goalTab === o ? 'go' : '',
      );
    return h('div', { class: 'fr-tabs' }, t('goals', 'Goals'), t('found', `Collection (${this.mine.found.length}/${FINDS.length})`));
  }
  renderFound(t?: any, o?: any) {
    let a = (n?: any, r?: any, i?: any, s?: any) => {
      let f = this.mine.found.includes(n);
      return h(
        'li',
        { class: f ? '' : 'unknown' },
        this.icon(84, 84, (l) => {
          l.save();
          s(l);
          l.restore();
          if (!f) {
            l.globalCompositeOperation = 'source-in';
            l.fillStyle = '#3d2210';
            l.fillRect(0, 0, 84, 84);
          }
        }),
        h('b', null, f ? r : '???'),
        h('small', null, i),
      );
    };
    t.replaceChildren(
      o('Collection'),
      this.goalTabs(),
      h(
        'p',
        null,
        `About 1 in ${Math.round(1 / RARE.chance)} crops comes up rare and sells for ${RARE.times} times as much. Watered by a friend, it’s 1 in ${Math.round(1 / RARE.watered)}.`,
      ),
      h(
        'ul',
        { class: 'fr-found' },
        ...CROPS.filter((n) => n.id !== 'vest').map((n) =>
          a(n.id, RARE_NAMES[n.id], `Rare ${n.name.toLowerCase()}`, (r: any) => {
            const s = n.id === 'melon' ? 0.72 : n.id === 'amptree' ? 0.68 : 0.76;
            r.translate(42, n.id === 'melon' ? 68 : 74);
            r.scale(s, s);
            pepperColor.now = 0;
            crop(r, n.id, 3, true);
          }),
        ),
      ),
      h('p', null, 'Rare zombies come from combining two others, and now and then out of a battle vest patch.'),
      h(
        'ul',
        { class: 'fr-found' },
        ...GENRES.map((n, r) =>
          a(n.id, n.name, n.perk, (i: any) => {
            i.translate(42, 77);
            i.scale(0.8, 0.8);
            zombie(i, lookFor(6 * r + 1, n.id), { walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false });
          }),
        ),
      ),
      ...mythList(this),
    );
  }
  renderCombine(t?: any, o?: any, a?: any, n?: any) {
    let r = this.mine,
      i = this.made && r.zombies.find((b) => b.i === this.made.id);
    if (this.made && i) {
      let { rare: b, fresh: m, other: g } = this.made,
        x = genreOf(i.g);
      t.replaceChildren(
        o,
        a,
        h(
          'div',
          { class: 'fr-result' },
          h('h3', null, this.made.myth ? `${i.name} is mythic: ${x!.name.toLowerCase()}!` : b ? `${i.name} went ${x!.name.toLowerCase()}!` : `${i.name} got stronger`),
          this.icon(130, 118, (M) => {
            M.translate(64, 108);
            M.scale(mythOf(i.g) ? 1 : 1.16, mythOf(i.g) ? 1 : 1.16);
            zombie(M, lookFor(i.look, i.g, i.wear), { walk: 0, bang: 0, face: 1, back: false, horns: true, blink: false });
          }),
          h('p', null, `${g} is part of ${i.name} now. ${PART_NAME[i.part as Part]}, skill ${skillOf(i.xp)}.${x ? ' ' + x.perk + '.' : ''}`),
          h(
            'div',
            { class: 'fr-won' },
            m ? h('span', { class: 'rare' }, 'New in your collection') : null,
            x ? null : h('span', null, `Next time: ${Math.round(mixChance(r) * 100)}% chance of a rare one`),
          ),
          this.btn('Combine more', () => {
            this.made = null;
            this.refresh();
          }),
          ' ',
          this.btn('Done', () => this.clear(), 'go'),
        ),
      );
      return;
    }
    this.mixing = this.mixing.filter((b) => r.zombies.some((m) => m.i === b) && !isAway(r, b));
    let [s, f] = this.mixing.map((b) => r.zombies.find((m) => m.i === b)),
      l = Math.round(mixChance(r) * 100),
      d = r.zombies.map((b) => {
        let m = this.mixing.indexOf(b.i),
          g = isAway(r, b.i);
        return n(
          b,
          `${b.g ? genreOf(b.g)!.name + ' · ' : ''}Skill ${skillOf(b.xp)}${g ? ' · busy with the band' : ''}`,
          h('i', null, m === 0 ? 'Stays' : m === 1 ? 'Joins in' : 'Pick'),
          () => {
            if (g) {
              this.say(`${b.name} is busy with the band`);
              return;
            }
            if (m >= 0) {
              this.mixing.splice(m, 1);
            } else {
              if (this.mixing.length < 2) {
                this.mixing.push(b.i);
              } else {
                this.mixing[1] = b.i;
              }
            }
            this.refresh();
          },
          m >= 0,
          g,
        );
      }),
      h2 = genreOf(s?.g ?? f?.g),
      two = mixCost(s, f) > MIX.cost,
      u = s
        ? f && two
          ? `Two rare genres! If they click, something mythic comes out. If not, it’s ${fmt(MIX.cost)}`
          : f
          ? `${s.name} gets ${f.name}’s skill too, ${h2 ? `and is ${h2.name.toLowerCase()} for sure` : `with a ${l}% chance to come out rare`}`
          : `${s.name} stays. Now pick who joins in`
        : 'Pick the one that stays first';
    t.replaceChildren(
      o,
      a,
      h('p', null, 'Two zombies become one. The first keeps its name, face and instrument, and gets the skill of both. Every miss makes a rare one likelier.'),
      r.zombies.length > 1 ? h('div', { class: 'fr-friends' }, ...d) : h('p', null, 'You need two zombies for this. Grow another from a battle vest patch.'),
      h(
        'div',
        { class: 'fr-send' },
        h('span', null, u),
        this.btn(
          `Combine for ${two ? 'up to ' : ''}${fmt(mixCost(s, f))}`,
          () => {
            this.mix(s!.i, f!.i);
          },
          'go',
          !s || !f,
        ),
      ),
      ...(r.found.filter((b) => GENRES.some((m) => m.id === b)).length >= 2 || r.more?.myth?.length ? mythList(this) : []),
    );
  }
  async mix(t?: any, o?: any) {
    let a = this.mine,
      n = a.zombies.find((l) => l.i === t),
      r = a.zombies.find((l) => l.i === o);
    if (!n || !r) return;
    const need = mixCost(n, r);
    if (a.coins < need) {
      this.say(`You need ${fmt(need - a.coins)} more coins`);
      return;
    }
    let i = n.g && r.g && n.g !== r.g ? ` ${r.name}’s ${genreOf(r.g)!.name} side is lost${need > MIX.cost ? ' unless the two click' : ''}.` : '';
    if (!(await confirmBox(`Combine ${n.name} and ${r.name}?`, `${r.name} becomes part of ${n.name} for good.${i}`, 'Combine them'))) return;
    let s = null;
    if (
      !this.act(() => {
        let l = combine(this.mine, t, o);
        if (!l.why && 'zombie' in l) {
          s = { id: l.zombie.i, other: r.name, rare: l.rare, fresh: l.fresh, myth: l.myth };
        }
        return l.why;
      })
    )
      return;
    this.made = s;
    if ((s as any)?.rare === false && need > MIX.cost) toast('They get along, but nothing new came out of it', 4_000);
    this.mixing = [];
    this.syncWalkers();
    let f = this.walkers.get(t);
    if (f) {
      Object.assign(f, { path: [], spot: null, act: null, busy: 0, bang: 2.6, wait: 3 });
    }
    this.el.tray.scrollTop = 0;
    this.refresh();
    this.live(this.el.tray.querySelector('h3')?.textContent ?? '');
  }
  partTag(p: Part) {
    return h(
      'span',
      { class: 'fr-part' },
      this.icon(24, 24, (c) => {
        c.translate(12, 12);
        c.scale(0.62, 0.62);
        partIcon(c, p);
      }),
      PART_NAME[p],
    );
  }
  trayHead: any;
  renderBand(t?: any, head?: any) {
    this.trayHead = head;
    let f = this.mine,
      now = this.now(),
      g2 = f.gig,
      tab = (id?: any, label?: any) =>
        this.btn(
          label,
          () => {
            this.shut();
            this.bandTab = id;
            this.booking = null;
            this.draft = null;
            this.fight = null;
            this.mixing = [];
            this.made = null;
            this.refresh();
          },
          this.bandTab === id ? 'go' : '',
        ),
      tabs = h(
        'div',
        { class: 'fr-tabs fr-many' },
        tab('gigs', 'Gigs'),
        tab('tour', 'Tour'),
        tab('battle', 'Battle'),
        tab('crew', `Crew (${f.zombies.length})`),
        tab('combine', 'Combine'),
        // these show up once they mean something, so a new farm isn't faced with nine tabs
        ...(f.albums.length || f.rec || countOf(f, 'studio') ? [tab('records', 'Records')] : []),
        ...(countOf(f, 'stage') || this.fests.some((q) => now < q.end) ? [tab('festival', 'Festival')] : []),
        ...(f.fame.length || f.zombies.some((z) => skillOf(z.xp) >= HALL.skill) ? [tab('hall', 'Hall of Fame')] : []),
        ...(countOf(f, 'venue') ? [tab('venue', 'Venue')] : []),
        ...(f.albums.length >= 2 || f.more?.label ? [tab('label', 'Label')] : []),
        ...(levelOf(f.xp).level >= 20 || f.more?.fare ? [tab('farewell', 'Farewell')] : []),
        h('span', null, `${fmt(f.fans)} fan${f.fans === 1 ? '' : 's'}`),
      ),
      row = (z?: any, sub?: any, right?: any, onclick?: any, on = false, off = false) =>
        h(
          'button',
          { type: 'button', class: 'fr-friend' + (on ? ' on' : '') + (off ? ' off' : ''), 'aria-pressed': String(on), onclick },
          this.face(z),
          h('span', null, h('b', null, z.name), h('small', null, sub)),
          this.partTag(z.part),
          right,
        ),
      l = this.bandTab === 'style' ? f.zombies.find((h) => h.i === this.styling) : undefined;
    if (l) {
      this.renderStyle(t, head, l);
      return;
    }
    if (this.bandTab === 'style') {
      this.bandTab = 'crew';
    }
    if (this.naming) { renderNaming(this, t, head); return; }
    if (this.sending) { renderSending(this, t, head); return; }
    const picky = this.choosing !== null && f.zombies.find((z) => z.i === this.choosing);
    if (picky) { renderPath(this, t, head, picky); return; }
    if (this.bandTab === 'venue' && !countOf(f, 'venue')) this.bandTab = 'gigs';
    if (this.bandTab === 'venue') { renderClub(this, t, head, tabs); return; }
    if (this.bandTab === 'label') { renderLabel(this, t, head, tabs); return; }
    if (this.bandTab === 'farewell') { renderFarewell(this, t, head, tabs); return; }
    if (this.bandTab === 'records') { renderRecords(this, t, head, tabs); return; }
    if (this.bandTab === 'festival') { renderFestival(this, t, head, tabs); return; }
    if (this.bandTab === 'hall') { renderHall(this, t, head, tabs); return; }
    if (this.bandTab === 'battle') {
      this.renderBattle(t, head('Band'), tabs, row, head);
      return;
    }
    if (this.bandTab === 'combine') {
      this.renderCombine(t, head('Band'), tabs, row);
      return;
    }
    if (this.bandTab === 'crew') {
      let rows = f.zombies.map((z) => {
        let away = isAway(f, z.i),
          job = JOBS.find((j) => j.id === z.job),
          sel = h(
            'select',
            { class: 'fr-job', 'aria-label': `Farm job for ${z.name}`, disabled: away },
            h('option', { value: '' }, 'Free'),
            ...JOBS.map((j) => h('option', { value: j.id }, j.name)),
          );
        sel.value = z.job ?? '';
        sel.addEventListener('change', () => {
          this.act(() => setJob(f, z.i, sel.value || undefined, this.now()));
          let w = this.walkers.get(z.i);
          if (w) {
            w.path = [];
            w.spot = null;
            w.act = null;
            w.busy = 0;
            w.wait = 0;
          }
        });
        return h(
          'div',
          { class: 'fr-friend' },
          this.face(z),
          h(
            'span',
            null,
            h('b', null, z.name),
            h(
              'small',
              null,
              `${z.g ? genreOf(z.g)!.name + ' · ' : ''}Skill ${skillOf(z.xp)}${z.p ? ` · ${pathOf(z.p)!.name}` : ''}${away ? ' · busy with the band' : job ? (isUp(z, now) || z.job === 'roadie' ? '' : ' · waiting for night') : ' · free for gigs'}`,
            ),
            z.g ? h('small', { class: 'fr-perk' }, genreOf(z.g)!.perk) : null,
          ),
          this.partTag(z.part),
          ...(canChoose(z) ? [this.btn('Specialty', () => choose(this, z.i), 'go')] : z.p ? [this.btn('Specialty', () => choose(this, z.i))] : []),
          this.btn('Style', () => this.style(z.i)),
          sel,
        );
      });
      t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-friends' }, ...rows), ...JOBS.map((j) => h('p', { class: 'fr-hint' }, h('b', null, j.name + ': '), j.note)));
      return;
    }
    if (g2 && gigDone(f, now)) {
      let v = venueOf(g2.v),
        how = { rough: 'Rough night. A string broke, but they finished the set.', good: `Good show! The crowd wants ${ourBand(f, 'them')} back.`, great: `${ourBand(f, 'They')} tore the roof off!` }[g2.how];
      t.replaceChildren(
        head('Band'),
        tabs,
        h(
          'div',
          { class: 'fr-result ' + g2.how },
          h('h3', null, g2.stops ? 'Home from the bus tour' : v!.name),
          ...(g2.stops ? [h('p', null, g2.stops.map((q) => stopOf(q)!.city).join(' → '))] : []),
          h('p', null, how),
          h(
            'div',
            { class: 'fr-won' },
            h(
              'span',
              null,
              this.icon(26, 26, (c) => {
                c.translate(13, 13);
                coin(c, 11);
              }),
              `+${fmt(g2.pay)}`,
            ),
            h('span', null, `+${g2.fans} fans`),
            g2.loot
              ? h(
                  'span',
                  { class: 'rare' },
                  this.icon(40, 44, (c) => {
                    c.translate(20, 40);
                    c.scale(0.68, 0.68);
                    deco(c, g2.loot);
                  }),
                  `${decoOf(g2.loot)!.city ? 'Souvenir' : 'Rare find'}: ${decoOf(g2.loot)!.name}`,
                )
              : null,
          ),
          this.btn('Welcome them home', () => this.welcome(), 'go'),
        ),
      );
      return;
    }
    if (g2) {
      let v = venueOf(g2.v),
        left = g2.t + g2.d - now;
      t.replaceChildren(
        head('Band'),
        tabs,
        h(
          'div',
          { class: 'fr-result' },
          h('h3', null, g2.stops ? `Bus tour: ${g2.stops.map((q) => stopOf(q)!.city).join(' → ')}` : `On the road: ${v!.name}`),
          h(
            'p',
            null,
            f.zombies
              .filter((z) => isAway(f, z.i))
              .map((z) => z.name)
              .join(', '),
          ),
          h('div', { class: 'fr-xp fr-long' }, h('i', { style: `width:${Math.round((1 - left / g2.d) * 100)}%` })),
          h('p', null, `Back in ${timeLeft(left)}`),
        ),
        ...(this.bandTab === 'gigs' ? [bandRow(this), buskRow(this)] : []),
      );
      return;
    }
    if (this.booking) {
      let { venue: v, ids } = this.booking,
        p = planGig(f, v, ids),
        free = f.zombies.filter((z) => !z.job && !isAway(f, z.i)),
        pct = (x?: any) => Math.round(x * 100) + '%',
        list = free.map((z) => {
          let on = ids.includes(z.i);
          return row(
            z,
            `${z.g ? genreOf(z.g)!.name + ' · ' : ''}Skill ${skillOf(z.xp)}`,
            h('i', null, on ? 'In' : 'Add'),
            () => {
              if (on) {
                ids.splice(ids.indexOf(z.i), 1);
              } else {
                if (ids.length < MAX_BAND) {
                  ids.push(z.i);
                } else {
                  this.say(`${MAX_BAND} zombies is the most that fit in the van`);
                }
              }
              this.refresh();
            },
            on,
          );
        });
      t.replaceChildren(
        head(
          v.name,
          this.btn('Back', () => {
            this.booking = null;
            this.refresh();
          }),
        ),
        h('p', null, `Pick ${v.min === MAX_BAND ? v.min : `${v.min} to ${MAX_BAND}`}. Different instruments pay more: ${p.parts} of ${PARTS.length} in the lineup.`),
        h('div', { class: 'fr-friends' }, ...(list.length ? list : [h('p', null, 'Everyone has a farm job. Free someone up under Crew.')])),
        h(
          'div',
          { class: 'fr-send' },
          h(
            'span',
            null,
            ids.length ? `About ${fmt(p.pay)} coins and ${p.fans} fans. ${pct(p.great)} chance of a great show, ${pct(p.rough)} of a rough one` : 'Nobody picked yet',
          ),
          this.btn(
            `Hit the road, ${timeLeft(p.ms)}`,
            () => {
              if (this.act(() => startGig(f, v.id, ids, this.now()))) {
                this.told = false;
                this.booking = null;
                this.tray = null;
                this.syncWalkers();
                toast(`${ourBand(f, 'The band')} left for ${stopOf(v.id)?.city ?? `the ${v.name.toLowerCase()}`}. Back in ${timeLeft(p.ms)}`, 4500);
                this.refresh();
              }
            },
            'go',
            ids.length < v.min,
          ),
        ),
      );
      return;
    }
    if (this.bandTab === 'tour') {
      this.renderTour(t, head('Band'), tabs);
      return;
    }
    let cards = VENUES.map((v) =>
      this.card(
        this.icon(74, 66, (q) => {
          let i = VENUES.indexOf(v);
          q.translate(37, [60, 62, 58, 54, 55][i]);
          q.scale([1.5, 0.8, 0.95, 0.62, 0.3][i], [1.5, 0.8, 0.95, 0.62, 0.3][i]);
          if (i) {
            deco(q, ['', 'lights', 'amp', 'wall', 'stage'][i]);
          } else {
            q.translate(0, -18);
            partIcon(q, 'vocals');
          }
        }),
        v.name,
        [`${timeLeft(v.ms)} · ${v.min}+ zombie${v.min === 1 ? '' : 's'}`, `About ${fmt(v.pay)} coins, ${v.fans} fans`, v.note],
        f.fans < v.needs ? `${v.needs} fans` : 'Book it',
        () => {
          this.book(v);
        },
        f.fans < v.needs ? `${v.name} wants a band with ${v.needs} fans. You have ${f.fans}` : '',
      ),
    );
    t.replaceChildren(head('Band'), tabs, bandRow(this), h('div', { class: 'fr-cards' }, ...cards), buskRow(this));
  }
  welcome() {
    let before = levelOf(this.mine.xp).level,
      r = finishGig(this.mine, this.now());
    if (r) {
      this.told = false;
      this.tray = null;
      if (r.better.length) {
        toast(`${listNames(r.better)} got better at playing`, 4500);
      }
      if (r.gig.loot) {
        toast(`${decoOf(r.gig.loot)!.name} is in storage. Place it under Decorate`, 5500);
      }
      this.levelCheck(before);
      this.syncWalkers();
      for (let id of r.gig.crew) {
        let w = this.walkers.get(id);
        if (w) {
          w.bang = 2.4;
          w.wait = 2.6;
        }
      }
      this.changed();
    }
  }
  async buyLand() {
    const l = nextLand(this.land);
    if (!l) return;
    if (l.cost >= 5000 && !(await confirmBox('Buy more land?', `${fmt(l.cost)} coins for a ${l.size}×${l.size} ${this.view.up ? 'Underworld' : 'farm'}.`, 'Buy it'))) return;
    if (this.act(() => expand(this.land))) {
      this.tray = null;
      this.fitCamera();
      this.refresh();
    }
  }
}
