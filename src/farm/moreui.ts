// Menus and the road for what came with version 4: the band's name and logo, busking, mail orders, specialties, mythic zombies,
// the bus tour, your own venue, the record label, the Underworld and the farewell tour. Rules: early.ts and big.ts. Drawings: moreart.ts.
import { confirmBox, h, toast } from '../ui';
import { fmt, listNames, roughly, timeLeft, wx, wy, PLAY_ACTS, type FarmGame } from './farm';
import { BUSK, CLIENTS, LOGO, MYTHS, ORDER, PATH, PATHS, bandTitle, buskNow, buskRate, canChoose, choosePath, clearJunk, crowdNow, more, nameBand, orderHas, pathOf, sendOrder, skipOrder, startBusk, stockOrders, stopBusk, takeTips, workCrowd, type Logo } from './early';
import { CLUB, FAREWELL, LABEL, PUSHES, billsToday, busStops, closeShow, crowdFor, cutPerHour, cutsDue, farewell, farewellNeeds, foundLabel, friendBill, openDoors, ownBill, planTrip, prospects, pushBand, showDone, signBand, startTrip, takeCuts, underOf, type Bill, type Signed } from './big';
import { BUS_PAINT, LOGO_BGS, LOGO_INKS, LOGO_MARKS, LOGO_SHAPES, busLook, goldGate, guitarCase, logoArt, orderBoard, pathPin, pepperColor, road, signPost, tourBus } from './moreart';
import { MAX_BAND, PARTS, STOPS, buildingOf, cropOf, decoOf, genreOf, isAway, levelOf, levelOfBuilding, lineupOf, skillOf, stopLocked, stopOf, type Farm, type Item, type Zombie } from './rules';
import { coin, crop, lookFor, zombie } from './art';
import { noteBox, tourMap } from './props';
import { cleanPlayer, type Player } from './late';

type G = FarmGame;
const p = (...t: (string | Node)[]) => h('p', null, ...t);
const small = (t: string, cls = '') => h('small', { class: cls }, t);
const STAND = { walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false };
const step = (label: string, value: string, turn: (by: number) => void) => h('div', { class: 'fr-step' },
  h('button', { type: 'button', class: 'fr-btn', 'aria-label': `${label}: previous`, onclick: () => turn(-1) }, '‹'),
  h('span', null, small(label), value), h('button', { type: 'button', class: 'fr-btn', 'aria-label': `${label}: next`, onclick: () => turn(1) }, '›'));
export const logoIcon = (g: G, l: Logo, px: number) => { const i = g.icon(px, px, (c) => logoArt(c, px, l)); i.classList.add('fr-logo'); return i; };
const pct = (n: number) => Math.round(n * 100) + '%';
const bandIcon = (g: G, z: { look: number; g?: any; wear?: any }) => g.face(z);

// ---------- the band's name and logo ----------
export function bandRow(g: G) {
  const b = g.mine.more?.band;
  return h('div', { class: 'fr-friend fr-bandrow' }, logoIcon(g, b?.logo ?? { shape: 0, mark: 0, bg: 0, ink: 0 }, 46),
    h('span', null, h('b', null, b?.name ?? 'Your band has no name yet'), small(b ? 'On your sign, at gigs, battles and festivals' : 'Pick one, and design a logo')),
    g.btn(b ? 'Change' : 'Name it', () => editBand(g), b ? '' : 'go'));
}
export function editBand(g: G) {
  const b = g.mine.more?.band;
  g.clear();
  g.tray = 'band'; g.bandTab = 'gigs';
  g.naming = { name: b?.name ?? '', logo: { ...(b?.logo ?? { shape: Math.floor(Math.random() * 5), mark: Math.floor(Math.random() * 10), bg: Math.floor(Math.random() * 8), ink: 0 }) } };
  g.refresh();
}
export function renderNaming(g: G, t: HTMLElement, head: any) {
  const d = g.naming!, l = d.logo;
  const turn = (k: keyof Logo, n: number) => (by: number) => { l[k] = (l[k] + by + n) % n; g.refresh(); };
  const name = h('input', { type: 'text', class: 'fr-input', maxlength: '24', value: d.name, placeholder: 'The Rotting Chords', 'aria-label': 'Band name', oninput: (e: Event) => { d.name = (e.target as HTMLInputElement).value; } });
  t.replaceChildren(head('Your band', g.btn('Back', () => { g.naming = null; g.refresh(); })),
    h('div', { class: 'fr-make' }, logoIcon(g, l, 150), h('div', null, name,
      step('Symbol', LOGO_MARKS[l.mark], turn('mark', LOGO.marks)), step('Shape', LOGO_SHAPES[l.shape], turn('shape', LOGO.shapes)),
      step('Background', LOGO_BGS[l.bg], turn('bg', LOGO.bgs)), step('Symbol color', LOGO_INKS[l.ink], turn('ink', LOGO.inks)))),
    h('div', { class: 'fr-send' }, h('span', null, 'It goes on the sign by the road, and your friends see it too.'), g.btn('That’s us', () => {
      if (g.act(() => nameBand(g.mine, d.name, l))) { g.naming = null; toast(`${g.mine.more!.band!.name}! That’s going on a shirt`, 4000); g.refresh(); }
    }, 'go')));
}

// ---------- mail orders ----------
export function renderOrders(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const f = g.mine, now = g.now();
  stockOrders(f, now);
  const list = f.more?.orders ?? [];
  t.replaceChildren(head('Mail orders'), tabs, h('div', { class: 'fr-orders' }, ...list.map((o, i) => {
    if (!o.k) return h('div', { class: 'fr-order empty' }, h('b', null, 'Empty spot'), small(`Next order in ${timeLeft(Math.max(1000, o.at - now))}`));
    const c = cropOf(o.k)!, has = orderHas(f, o), ok = has >= o.n!;
    return h('div', { class: 'fr-order' + (ok ? ' ok' : '') }, cropIcon(g, o.k), h('div', null, h('b', null, `${o.n} ${c.name.toLowerCase()}`), small(CLIENTS[o.who!]),
      h('div', { class: 'fr-xp fr-long' }, h('i', { style: `width:${Math.round((has / o.n!) * 100)}%` })), small(`${has} of ${o.n} picked · ${fmt(o.pay!)} coins, ${o.xp} xp${o.rp ? ', a rare pick' : ''}`)),
      ok ? g.btn('Send', () => { const before = levelOf(f.xp).level; const s = sendOrder(f, i, g.now()); if (s) { toast(`Sent! +${fmt(s.pay!)} coins${s.rp ? ' and a rare pick' : ''}`, 3500); g.levelCheck(before); g.changed(); } }, 'go')
        : g.btn('Skip', () => { skipOrder(f, i, g.now()); g.changed(); }));
  })), p(`Everything you harvest counts for every order, and you still get paid for selling it. Skipping one brings a new order after ${timeLeft(ORDER.skip)}.`));
}
export const cropIcon = (g: G, id: any, px = 58) => g.icon(px, px, (c) => { const s = (id === 'melon' ? 0.5 : id === 'amptree' ? 0.52 : id === 'hell' || id === 'soul' ? 0.66 : id === 'cymbal' ? 0.68 : 0.78) * (px / 66); pepperColor.now = 3; c.translate(px / 2, px * 0.86); c.scale(s, s); crop(c, id, 3); });

// ---------- busking ----------
export function buskRow(g: G) {
  const f = g.mine, now = g.now(), b = f.more?.busk, z = b && f.zombies.find((q) => q.i === b.z);
  if (z) return h('div', { class: 'fr-friend' }, g.face(z), h('span', null, h('b', null, `${z.name} is playing by the road`), small(`${buskNow(f, now)} coins in the case · ${buskRate(f)} an hour, up to ${BUSK.hours} hours`)),
    g.btn('Take the tips', () => tips(g), buskNow(f, now) ? 'go' : ''), g.btn('Stop', () => { const n = stopBusk(f, g.now()); if (n) toast(`${z.name} is done for today: +${n} coins`, 3500); g.syncWalkers(); g.changed(); }));
  const free = f.zombies.filter((q) => !isAway(f, q.i) && !q.job).sort((a, c) => c.xp - a.xp)[0] ?? f.zombies.find((q) => !isAway(f, q.i));
  return h('div', { class: 'fr-friend' }, g.icon(46, 46, (c) => { c.translate(23, 30); c.scale(1.05, 1.05); guitarCase(c, 1); }), h('span', null, h('b', null, 'Busk by the road'), small('A guitar case, one zombie, small change. Watch for a crowd')),
    g.btn('Send someone', () => { g.sending = true; g.refresh(); }, '', !free));
}
export function renderSending(g: G, t: HTMLElement, head: any) {
  const f = g.mine;
  t.replaceChildren(head('Who plays by the road?', g.btn('Back', () => { g.sending = false; g.refresh(); })), h('div', { class: 'fr-friends' }, ...f.zombies.map((z) => {
    const off = isAway(f, z.i);
    return h('button', { type: 'button', class: 'fr-friend' + (off ? ' off' : ''), onclick: () => {
      if (off) { g.say(`${z.name} is busy with the band`); return; }
      if (g.act(() => startBusk(f, z.i, g.now()))) { g.sending = false; g.tray = null; g.syncWalkers(); toast(`${z.name} set up by the road`, 3000); g.refresh(); }
    } }, g.face(z), h('span', null, h('b', null, z.name), small(`Skill ${skillOf(z.xp)}${off ? ' · busy with the band' : z.job ? ' · leaves the farm job' : ''}`)), g.partTag(z.part), h('i', null, 'Send'));
  })));
}
function tips(g: G) {
  const n = takeTips(g.mine, g.now()), [x, y] = at(g.mine).busk;
  if (!n) { g.say('Nothing in the case yet'); return; }
  g.float(x, y - 0.4, `+${n}`, '#ffe08a'); g.changed();
}

// ---------- the road along the farm ----------
/** Where the things by the road stand, in tiles */
const at = (f: Farm) => ({ sign: [f.size + 0.72, f.size * 0.56], board: [f.size + 0.72, f.size * 0.86], busk: [f.size + 0.72, f.size * 0.26], gate: [f.size + 0.6, -0.4] }) as Record<string, [number, number]>;
export const drawRoad = (g: G, season: string) => road(g.c, g.view.farm.size, season);
export function roadThings(g: G, t: number, things: { k: number; draw: () => void }[]) {
  const f = g.view.farm, c = g.c, now = g.now(), mine = g.view.kind === 'mine', o = at(f);
  const put = ([x, y]: [number, number], draw: () => void) => things.push({ k: x + y, draw: () => { c.save(); c.translate(wx(x, y), wy(x, y)); draw(); c.restore(); } });
  const b = f.more?.band, name = b?.name ?? (mine ? null : g.view.kind === 'mort' ? 'Old Mort' : `${g.view.name}’s farm`);
  put(o.sign, () => g.sprite('sign' + JSON.stringify([name, b?.logo]), 60, 120, 14, (q: any) => signPost(q, name, b?.logo ?? null)));
  if (f.more?.fare) put(o.gate, () => g.sprite('gate' + f.more!.fare, 60, 130, 40, (q: any) => goldGate(q, f.more!.fare!)));
  if (mine) {
    const list = f.more?.orders ?? [], ready = list.some((q) => q.k && orderHas(f, q) >= q.n!), n = list.filter((q) => q.k).length;
    put(o.board, () => { g.sprite(`board${n}${ready}`, 40, 90, 14, (q: any) => orderBoard(q, n, ready)); if (ready) { c.translate(0, -90 + Math.sin(t * 3) * 3); g.sprite('mark', 16, 16, 16, mark); } });
  }
  const bz = f.more?.busk && f.zombies.find((q) => q.i === f.more!.busk!.z);
  if (bz) {
    const T = Date.now() / 1000, beat = Math.sin(T * 7) > 0 ? 1 : -1, crowd = crowdNow(f, now), full = buskNow(f, now) / (buskRate(f) * BUSK.hours);
    put(o.busk, () => { g.drawCrew(lookFor(bz.look, bz.g, bz.wear), { ...STAND, act: PLAY_ACTS[bz.part], beat, bang: Math.max(0, Math.sin(T * 7)) * 0.3 }); if (bz.part === 'drums') { c.scale(0.95, 0.95); g.sprite('bucket', 16, 20, 16, noteBox); } });
    const heap = Math.ceil(full * 9);
    put([o.busk[0] + 0.35, o.busk[1] + 0.45], () => g.sprite('case' + heap, 26, 16, 12, (q: any) => guitarCase(q, heap / 9)));
    things.push({ k: o.busk[0] + o.busk[1] + 0.02, draw: () => g.note(wx(...o.busk), wy(...o.busk) - 58, T / 1.4, bz.i) });
    if (crowd !== null) {
      for (const [k, [dx, dy]] of [[0.2, -1.35], [0.9, -1.55], [1.65, -1.2], [2.05, -0.35], [0.55, 1.75]].entries()) put([o.busk[0] + dx, o.busk[1] + dy], () => { c.translate(0, -Math.abs(Math.sin(T * 6 + k * 1.3)) * 5); g.drawCrew(lookFor(crowd * 7 + k * 131), { ...STAND, face: dy < 0 ? -1 : 1, horns: k % 2 === 0 }); });
      if (mine) things.push({ k: 1e4, draw: () => { c.save(); c.translate(wx(...o.busk), wy(...o.busk) - 96 + Math.sin(t * 3) * 3); g.sprite('till', 16, 16, 16, (q: any) => coin(q, 13)); c.restore(); } });
    }
  }
  if (g.driving) {
    const T = (Date.now() - g.driving) / 1000, y = -9 + T * 2.6;
    if (y > f.size + 13) g.driving = 0;
    else { const lv = levelOfBuilding(buildingOf(f, 'bus') ?? {}), look = f.more?.bus ?? { paint: 0, stripe: 0 }; put([f.size + 2.05, y], () => { c.scale(-1, 1); c.translate(0, Math.sin(T * 17) * 0.8); drawBus(g, lv, look); }); }
  }
}
export function drawBus(g: G, lv: number, look: { paint: number; stripe: number }) { g.sprite(`bus${lv}${look.paint}${look.stripe}`, 124, 150, 80, (q: any) => { busLook.now = look; tourBus(q, lv); busLook.now = { paint: 0, stripe: 0 }; }); }
function mark(c: CanvasRenderingContext2D) { c.fillStyle = '#ffd04a'; c.strokeStyle = '#241a2e'; c.lineWidth = 2.4; c.beginPath(); c.arc(0, 0, 10, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#241a2e'; c.font = '800 15px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', 0, 1); }
/** A tap on something by the road. True when it was one. */
export function tapRoad(g: G, w: { x: number; y: number }): boolean {
  const f = g.view.farm, o = at(f), mine = g.view.kind === 'mine';
  const near = ([x, y]: [number, number], half: number, up: number) => Math.abs(w.x - wx(x, y)) < half && w.y > wy(x, y) - up && w.y < wy(x, y) + 14;
  if (f.more?.busk && near([o.busk[0] + 0.15, o.busk[1] + 0.2], 34, 92)) {
    if (!mine) return false;
    const before = levelOf(f.xp).level, n = workCrowd(f, g.now());
    if (n) { g.float(o.busk[0], o.busk[1] - 0.4, `+${n}, +1 fan`, '#ffe08a'); g.levelCheck(before); g.changed(); }
    else if (buskNow(f, g.now()) >= 5) tips(g);
    else { g.clear(); g.tray = 'band'; g.bandTab = 'gigs'; g.refresh(); }
    return true;
  }
  if (mine && near(o.board, 30, 84)) { g.clear(); g.tray = 'seeds'; g.seedTab = 'orders'; g.refresh(); return true; }
  if (mine && near(o.sign, 42, 108)) { editBand(g); return true; }
  return false;
}
export function openJunk(g: G, it: Item) {
  const f = g.mine, before = levelOf(f.xp).level, r = clearJunk(f, it.i), x = it.x + 0.5, y = it.y + 0.5;
  if (!r) return;
  if (r.coins) g.float(x, y, `+${r.coins}`, '#ffe08a');
  toast(r.coins ? `Under the junk: ${r.coins} coins` : r.seeds ? `Under the junk: ${r.n} free ${r.seeds.name.toLowerCase()} seeds` : r.deco ? `Still good! ${r.n === 1 ? '' : `${r.n} × `}${decoOf(r.deco)!.name.toLowerCase()} in storage, under Decorate` : 'Under the junk: a rare pick!', 4000);
  g.levelCheck(before); g.changed();
}

// ---------- specialties ----------
export function choose(g: G, id: number) { g.clear(); g.tray = 'band'; g.bandTab = 'crew'; g.choosing = id; g.refresh(); }
export function renderPath(g: G, t: HTMLElement, head: any, z: Zombie) {
  t.replaceChildren(head(`${z.name}’s specialty`, g.btn('Back', () => { g.choosing = null; g.refresh(); })),
    p(z.p ? `${z.name} is a ${pathOf(z.p)!.name.toLowerCase()} now. Switching costs ${fmt(PATH.cost)} coins.` : `Skill ${PATH.skill} means it’s time to pick a style. The first choice is free.`),
    h('div', { class: 'fr-friends' }, ...PATHS.filter((q) => q.part === z.part).map((q) => h('div', { class: 'fr-friend' }, g.icon(46, 46, (c) => { c.fillStyle = '#fff3d6'; c.fillRect(0, 0, 46, 46); c.translate(23, 23); pathPin(c, q.id, 2.3); }),
      h('span', null, h('b', null, q.name), small(q.note)), z.p === q.id ? h('i', null, 'Current') : g.btn(z.p ? `Switch for ${fmt(PATH.cost)}` : 'Pick this', () => {
        if (g.act(() => choosePath(g.mine, z.i, q.id))) { g.choosing = null; const w = g.walkers.get(z.i); if (w) w.bang = 2.4; toast(`${z.name} is a ${q.name.toLowerCase()} now!`, 3500); g.refresh(); }
      }, 'go')))));
}
export const pathBtn = (g: G, z: Zombie) => (canChoose(z) ? [g.btn('Pick a specialty', () => choose(g, z.i), 'go')] : z.p ? [g.btn(pathOf(z.p)!.name, () => choose(g, z.i))] : []);

// ---------- mythic zombies ----------
export function mythList(g: G) {
  const have = g.mine.more?.myth ?? [];
  return [p(`Mythic zombies, ${have.length} of ${MYTHS.length} found. Combine two different rare genres. Only the right pairs click, and it has the talents of both.`),
    h('ul', { class: 'fr-found' }, ...MYTHS.map((m, n) => { const f = have.includes(m.id); return h('li', { class: f ? '' : 'unknown' }, g.icon(84, 84, (c) => {
      c.save(); c.translate(42, 78); c.scale(0.76, 0.76); zombie(c, lookFor(6 * n + 1, m.id), STAND); c.restore();
      if (!f) { c.globalCompositeOperation = 'source-in'; c.fillStyle = '#3d2210'; c.fillRect(0, 0, 84, 84); }
    }), h('b', null, f ? m.name : '???'), small(f ? genreOf(m.id)!.perk.replace('Mythic. ', '') : m.hint)); }))];
}

// ---------- a tour with the bus ----------
export function tripButton(g: G) {
  const n = busStops(g.mine), played = g.mine.tour.length;
  if (!n) return g.mine.tour.length >= 2 ? [p('A tour bus plays several cities in one trip. It’s under Decorate, Buildings.')] : [];
  return [h('div', { class: 'fr-send' }, h('span', null, played < 2 ? 'Your bus can string cities together once you’ve played two of them.' : `Your bus can do up to ${n} cities in one trip, faster and better paid.`), g.btn('Plan a bus tour', () => {
    const free = g.mine.zombies.filter((z) => !z.job && !isAway(g.mine, z.i)).sort((a, b) => b.xp - a.xp), ids = PARTS.map((q) => free.find((z) => z.part === q)?.i).filter((i): i is number => i !== undefined);
    for (const z of free) if (ids.length < MAX_BAND && !ids.includes(z.i)) ids.push(z.i);
    g.trip = { cities: [], ids }; g.refresh();
  }, 'go', played < 2))];
}
export function renderTrip(g: G, t: HTMLElement, head: any) {
  const f = g.mine, d = g.trip!, max = busStops(f), plan = planTrip(f, d.cities, d.ids), l = Math.min(430, g.w - 60), free = f.zombies.filter((z) => !z.job && !isAway(f, z.i));
  const ready = d.cities.length > 1 && d.ids.length >= plan.min;
  t.replaceChildren(head('Bus tour', g.btn('Back', () => { g.trip = null; g.refresh(); })), p(`Pick 2 to ${max} cities you’ve played before, in the order you want to go.`),
    h('div', { class: 'fr-map' }, g.icon(l, l * 0.56, (c) => tourMap(c, l, STOPS.map((u) => ({ x: u.x, y: u.y, done: f.tour.includes(u.id), open: !stopLocked(f, u) })))), ...STOPS.map((s) => {
      const k = d.cities.indexOf(s.id), ok = f.tour.includes(s.id);
      return h('button', { type: 'button', class: 'fr-stop' + (k >= 0 ? ' on' : ok ? ' done' : ' shut'), style: `left:${s.x}%;top:${s.y}%`, 'aria-label': `${s.city}${k >= 0 ? `, stop ${k + 1}` : ''}`, 'aria-pressed': String(k >= 0), onclick: () => {
        if (!ok) { g.say(`Play ${s.city} by itself first`); return; }
        if (k >= 0) d.cities.splice(k, 1); else if (d.cities.length < max) d.cities.push(s.id); else { g.say(`This bus makes it to ${max} cities`); return; }
        g.refresh();
      } }, k >= 0 ? String(k + 1) : '·');
    })),
    h('p', { class: 'fr-perk' }, d.cities.length ? d.cities.map((c) => stopOf(c)!.city).join(' → ') : 'No cities yet'),
    h('div', { class: 'fr-friends' }, ...free.map((z) => pickRow(g, z, d.ids)), ...(free.length ? [] : [p('Everyone has a farm job. Free someone up under Crew.')])),
    h('div', { class: 'fr-send' }, h('span', null, d.cities.length < 2 ? 'Pick at least 2 cities' : d.ids.length < plan.min ? `This tour needs at least ${plan.min} zombies` : `About ${fmt(plan.pay)} coins, ${plan.fans} fans. ${pct(plan.great)} chance of a great tour, ${pct(plan.rough)} of a rough one`),
      g.btn(`Roll out${d.cities.length > 1 ? `, ${timeLeft(plan.ms)}` : ''}`, () => {
        if (g.act(() => startTrip(f, d.cities, d.ids, g.now()))) { g.told = false; g.trip = null; g.tray = null; g.driving = Date.now(); g.syncWalkers(); toast(`The bus is off to ${listNames(d.cities.map((c) => stopOf(c)!.city))}. Back in ${timeLeft(plan.ms)}`, 5000); g.refresh(); }
      }, 'go', !ready)));
}
function pickRow(g: G, z: Zombie, ids: number[]) {
  const on = ids.includes(z.i);
  return h('button', { type: 'button', class: 'fr-friend' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => { if (on) ids.splice(ids.indexOf(z.i), 1); else if (ids.length < MAX_BAND) ids.push(z.i); else g.say(`${MAX_BAND} zombies is the most that fit`); g.refresh(); } },
    g.face(z), h('span', null, h('b', null, z.name), small(`${z.g ? genreOf(z.g)!.name + ' · ' : ''}Skill ${skillOf(z.xp)}`)), g.partTag(z.part), h('i', null, on ? 'In' : 'Add'));
}
export function busButtons(g: G) {
  const m = more(g.mine), set = (k: 'paint' | 'stripe', n: number) => () => { m.bus ??= { paint: 0, stripe: 0 }; m.bus[k] = (m.bus[k] + 1) % n; g.changed(); };
  return [g.btn('Drive', () => { g.driving = Date.now(); g.picked = null; g.refresh(); }), g.btn('Paint', set('paint', BUS_PAINT.length)), g.btn('Stripes', set('stripe', 4)),
    g.btn('Tour', () => { g.clear(); g.tray = 'band'; g.bandTab = 'tour'; g.refresh(); })];
}

// ---------- your own venue ----------
export function renderClub(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const f = g.mine, now = g.now(), it = buildingOf(f, 'venue'), club = f.more?.club, s = club?.show, name = CLUB.names[levelOfBuilding(it) - 1];
  if (s && showDone(f, now)) {
    t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-result great' }, h('h3', null, s.name), p('The last song is over and the floor is sticky.'), h('div', { class: 'fr-won' },
      h('span', null, g.icon(26, 26, (c) => { c.translate(13, 13); coin(c, 11); }), `+${fmt(s.pay)}`), h('span', null, `${fmt(s.crowd)} people`), s.crowd > club!.best ? h('span', { class: 'rare' }, 'House record!') : null),
    g.btn('Count the money', () => { const before = levelOf(f.xp).level, r = closeShow(f, g.now()); if (r) { g.clubTold = false; toast(`${fmt(r.crowd)} people saw ${r.name}${r.full ? '. Sold out!' : ''} +${fmt(r.pay)} coins`, 5000); g.levelCheck(before); g.changed(); } }, 'go')));
    return;
  }
  if (s) {
    const left = s.t + s.d - now;
    t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-result' }, h('h3', null, `Tonight: ${s.name}`), h('div', { class: 'fr-lineup' }, ...s.band.map((z) => bandIcon(g, z))), p(`${fmt(s.crowd)} tickets sold at ${CLUB.prices[s.price].coins} coins`),
      h('div', { class: 'fr-xp fr-long' }, h('i', { style: `width:${Math.round((1 - left / s.d) * 100)}%` })), p(`The show ends in ${timeLeft(left)}`)));
    return;
  }
  void friendBands(g);
  const price = g.price, bills: Bill[] = [...(lineupOf(f).length ? [ownBill(f)] : []), ...billsToday(f, now), ...g.bands.map((b) => friendBill(b.name, b.band, b.key))];
  t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-pickrow' }, h('span', null, 'Ticket price'), ...CLUB.prices.map((q, k) => g.btn(`${q.name}, ${q.coins}`, () => { g.price = k; g.refresh(); }, k === price ? 'go' : ''))),
    h('div', { class: 'fr-friends' }, ...bills.map((b) => {
      const c = crowdFor(f, b, price), want = Math.min(c.cap, c.want), friend = g.bands.some((q) => q.key === b.key);
      return h('div', { class: 'fr-friend' }, bandIcon(g, b.band[0]), h('span', null, h('b', null, b.name), small(`${friend ? 'Your friend’s band, and they get the fee. ' : b.key === 'own' ? 'They play for free, and still have time for gigs. ' : ''}About ${fmt(want)} people${c.want >= c.cap ? ' (full house)' : ''}, ${fmt(want * c.coins)} coins at the door`)),
        g.btn(b.fee ? `Book for ${fmt(b.fee)}` : 'Play', () => { void book(g, b, friend); }, 'go', f.coins < b.fee));
    })), p(`Your ${name.toLowerCase()} holds ${fmt(CLUB.cap[levelOfBuilding(it) - 1])} people. A show takes ${timeLeft(CLUB.ms)}. More fans and better bands fill it, cheap tickets too.${club?.n ? ` ${club.n} show${club.n === 1 ? '' : 's'} so far, best crowd ${fmt(club.best)}.` : ''}`));
}
async function friendBands(g: G) {
  if (g.bandsAt || !g.friends.length) return;
  g.bandsAt = Date.now();
  const got = await Promise.all(g.friends.slice(0, 12).map(async (q) => {
    const r = await g.call('/api/farm?of=' + encodeURIComponent(q.key)).catch(() => null), farm = r?.status === 200 ? r.body.farm : null;
    const band = farm ? lineupOf(farm).map((z: any) => cleanPlayer(z)).filter((z: any): z is Player => !!z) : [];
    return band.length ? { key: q.key, name: bandTitle(farm, q.name), band } : null;
  }));
  g.bands = got.filter((b): b is NonNullable<typeof b> => !!b);
  if (g.bands.length && g.tray === 'band' && g.bandTab === 'venue') g.refresh();
}
async function book(g: G, b: Bill, friend: boolean) {
  if (friend) {
    await g.save(); // the server looks at the saved farm for the venue
    const r = await g.call('/api/farm', { method: 'POST', body: JSON.stringify({ book: b.key }) }).catch(() => null);
    if (r?.status !== 200) { toast(r?.body?.error && r.status !== 401 && r.status !== 403 ? r.body.error : 'Can’t reach the server. Try again in a moment.'); return; }
    b = { ...friendBill(r.body.name, r.body.band, b.key), fee: r.body.fee };
  }
  if (g.act(() => openDoors(g.mine, b, g.price, g.now()))) { g.clubTold = false; toast(`Doors are open for ${b.name}!`, 4000); }
}

// ---------- the record label ----------
export function renderLabel(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const f = g.mine, now = g.now(), l = f.more?.label;
  if (!l) {
    t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-result' }, h('h3', null, 'Start a record label'), p(`Sign young bands, push their songs, and take a cut of everything they earn. If one blows up, it’s a hit: ${fmt(LABEL.hit * 2)} coins or more.`),
      g.btn(f.albums.length < LABEL.albums ? `Release ${LABEL.albums} records first (${f.albums.length} so far)` : `Open the office for ${fmt(LABEL.cost)}`, () => { if (g.act(() => foundLabel(f, g.now()))) toast('You’re a label now. Go find a band!', 4500); }, 'go', f.albums.length < LABEL.albums || f.coins < LABEL.cost)));
    return;
  }
  const due = cutsDue(f, now), day = 86_400_000;
  const act = (a: Signed) => {
    const rest = a.inv + LABEL.rest - now, left = a.t + LABEL.contract - now, known = now - a.t > day || a.inv;
    return h('div', { class: 'fr-act' }, bandIcon(g, a), h('div', null, h('b', null, a.name), small(`${genreOf(a.g)!.name} · ${known ? `talent ${'★'.repeat(a.tal)}${'☆'.repeat(5 - a.tal)}` : 'too early to tell how good'}${a.hits ? ` · ${a.hits} hit${a.hits === 1 ? '' : 's'}` : ''}`),
      h('div', { class: 'fr-xp fr-long' }, h('i', { style: `width:${Math.min(100, a.hype)}%` })), small(`Hype ${a.hype} of 100 · ${cutPerHour(a)} coins an hour · ${left > day ? `${Math.ceil(left / day)} days` : timeLeft(Math.max(1000, left))} left`),
      rest > 0 ? small(`Resting after that. Ready in ${roughly(rest)}`) : h('div', { class: 'fr-push' }, ...PUSHES.map((q) => g.btn(`${q.name} ${fmt(q.cost)}`, () => {
        const before = levelOf(f.xp).level, r = pushBand(f, a.key, q.id, g.now());
        if (r.why) { g.say(r.why); return; }
        toast(r.hit ? `${a.name} have a HIT! +${fmt(r.hit)} coins and 150 fans` : `${a.name}: +${r.up} hype`, r.hit ? 7000 : 3500); g.levelCheck(before); g.changed();
      }, '', f.coins < q.cost)))));
  };
  t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-send fr-flat' }, h('span', null, `${l.acts.length} of ${LABEL.roster} bands signed${l.hits ? ` · ${l.hits} hit${l.hits === 1 ? '' : 's'}` : ''}`), g.btn(due ? `Collect ${fmt(due)}` : 'Your cut is on its way', () => {
    const r = takeCuts(f, g.now()); if (r.left.length) toast(`${listNames(r.left)} moved on. Their contract is over`, 5000); if (r.coins) toast(`+${fmt(r.coins)} coins from your bands`, 3500); g.changed();
  }, 'go', !due)), ...l.acts.map(act), h('h3', { class: 'fr-sub' }, 'Playing the clubs today'), h('div', { class: 'fr-friends' }, ...prospects(now).map((q) => {
    const got = l.seen.includes(q.key);
    return h('div', { class: 'fr-friend' }, bandIcon(g, q), h('span', null, h('b', null, q.name), small(`${genreOf(q.g)!.name} · buzz ${'●'.repeat(q.buzz)}${'○'.repeat(5 - q.buzz)}`)), g.btn(got ? 'Signed' : `Sign for ${fmt(q.fee)}`, () => { if (g.act(() => signBand(f, q, g.now()))) toast(`${q.name} signed!`, 3500); }, 'go', got || f.coins < q.fee || l.acts.length >= LABEL.roster));
  })), p(`Buzz is what people say, not how good they are. Hype cools down over time. Your cut builds up for ${LABEL.hours} hours, so come by once a day.`));
}

// ---------- the Underworld ----------
export function goDown(g: G) {
  const v = g.view, base = v.up ?? v.farm;
  if (v.kind !== 'mine' && !base.more?.under) return;
  const fresh = v.kind === 'mine' && !base.more?.under;
  g.show({ ...v, farm: underOf(base), up: base });
  if (fresh) { g.changed(); toast('It’s warm down here. Nothing from above grows, but look at the seeds', 6000); }
}
export function goUp(g: G) { const v = g.view; if (v.up) g.show({ ...v, farm: v.up, up: undefined }); }

// ---------- the farewell tour ----------
const KEEPS = ['Your band’s name and logo', 'One zombie of your choice', 'Pets, outfits and rare picks', 'Hall of Fame, records and your label', 'The collection, mythic zombies too', 'Gig trophies, souvenirs and city stops', 'Finished goals'];
const GOES = ['Coins, level and most fans', 'Land, crops and the Underworld', 'Decorations and buildings', 'The rest of the crew'];
export function renderFarewell(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const f = g.mine, needs = farewellNeeds(f), ok = needs.every((n) => n.ok), n = f.more?.fare ?? 0, star = f.zombies.find((z) => z.i === g.keep);
  t.replaceChildren(head('Band'), tabs, h('h3', { class: 'fr-sub' }, 'The farewell tour'), p(`One last show, then an empty lot again. In return, crops and gigs pay ${pct(FAREWELL.each)} more forever, up to ${FAREWELL.most} times${n ? ` (you have ${pct(Math.min(FAREWELL.most, n) * FAREWELL.each)})` : ''}, and a gold gate goes up at your farm. This is optional: you can keep playing without it.`),
    h('div', { class: 'fr-two' }, h('div', null, h('b', null, 'You keep'), h('ul', null, ...KEEPS.map((k) => h('li', null, k)))), h('div', null, h('b', null, 'You start over with'), h('ul', null, ...GOES.map((k) => h('li', null, k))))),
    ...(ok ? [p('Who stays with you?'), h('div', { class: 'fr-friends' }, ...f.zombies.map((z) => h('button', { type: 'button', class: 'fr-friend' + (z === star ? ' on' : ''), 'aria-pressed': String(z === star), onclick: () => { g.keep = z.i; g.refresh(); } }, g.face(z), h('span', null, h('b', null, z.name), small(`${z.g ? genreOf(z.g)!.name + ' · ' : ''}Skill ${skillOf(z.xp)}`)), g.partTag(z.part), h('i', null, z === star ? 'Stays' : 'Pick')))),
      h('div', { class: 'fr-send' }, h('span', null, 'The farm as it is now is saved first, for good. You can go back to it under Friends, My farm.'), g.btn('Play the last show', () => { void last(g); }, 'go', !star))]
      : [h('ul', { class: 'fr-goals' }, ...needs.map((q) => h('li', { class: q.ok ? 'done' : '' }, small(q.ok ? 'Done' : 'To do'), h('span', null, q.text))))]));
}
async function last(g: G) {
  const z = g.mine.zombies.find((q) => q.i === g.keep);
  if (!z || !(await confirmBox('Play the farewell tour?', `Your farm starts over with ${z.name} and an empty lot. The farm you have now is kept as a copy you can go back to.`, 'One last show'))) return;
  await g.save();
  const r = g.dirty ? null : await g.call('/api/farm', { method: 'POST', body: JSON.stringify({ keep: 'farewell', rev: g.rev }) }).catch(() => null);
  if (r?.status !== 200) { toast('The farm couldn’t be saved first, so nothing changed. Try again in a moment.', 5000); return; }
  const why = farewell(g.mine, z.i);
  if (why) { g.say(why); return; }
  g.goHome(); g.changed(); void g.save();
  toast(`What a career. ${z.name} is still here, and everything pays ${pct((g.mine.more!.fare! > FAREWELL.most ? FAREWELL.most : g.mine.more!.fare!) * FAREWELL.each)} more from now on`, 9000);
}
