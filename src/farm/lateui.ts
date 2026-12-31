// Menus for the late game (records, festival day, Hall of Fame) and "My farm": name, PIN and saved copies.
import { ourBand } from './early';
import { confirmBox, h, promptText, toast } from '../ui';
import { fmt, listNames, roughly, timeLeft, PART_NAME, type FarmGame } from './farm';
import { albumCover, ART_NAMES, BGS, pedestal, PAT_NAMES, statueFigure, toMetal } from './lateart';
import { type Album, type Cover, type Fest, FEST, HALL, HALL_PERKS, type Legend, MAX_ALBUMS, RECORDS, ROYALTY_MS, actOf, actTitle, canRetire, collectRoyalties, fameBonus, festLive, festPay, hasStage, placeStatue, planRecord, recordDone, recordOf, releaseRecord, retire, royaltiesDue, startRecord, statueOf } from './late';
import { MAX_BAND, PARTS, genreOf, isAway, skillOf, summary, type Farm } from './rules';
import { pinInput } from './gate';
import { farmCall, farmKey, farmPost, setFarmKey } from './key';
import { coin } from './art';

type G = FarmGame;
export interface Draft { kind: string; name: string; cover: Cover; ids: number[] }
const stars = (q: number) => '★'.repeat(q) + '☆'.repeat(5 - q);
const p = (...t: (string | Node)[]) => h('p', null, ...t);
const coins = (g: G, n: number) => h('span', null, g.icon(26, 26, (c) => { c.translate(13, 13); coin(c, 11); }), `+${fmt(n)}`);
const when = (ms: number) => (ms < 24 * 3_600_000 ? roughly(ms) : `${Math.round(ms / 86_400_000)} day${Math.round(ms / 86_400_000) === 1 ? '' : 's'}`);

// ---------- records ----------
export function renderRecords(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const f = g.mine, now = g.now(), s = f.rec, has = f.items.some((i) => i.k === 'studio');
  const cover = (a: { name: string; cover: Cover; star?: any }, px: number) => { const cv = g.icon(px, px, (c) => albumCover(c, px, a)); cv.classList.add('fr-cover'); return cv; };
  if (s && recordDone(f, now)) {
    t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-result great' }, h('h3', null, `“${s.name}” is ready`), cover({ ...s, star: f.zombies.find((z) => s.crew.includes(z.i) && z.part === 'vocals') ?? f.zombies.find((z) => s.crew.includes(z.i)) }, 132), h('div'),
      g.btn('Release it', () => {
        const a = releaseRecord(f, g.now());
        if (!a) return;
        g.syncWalkers(); g.changed();
        toast(`“${a.name}” is out! ${stars(a.q)} +${a.fans} fans, and ${fmt(a.total)} coins in royalties over the next week`, 7000);
      }, 'go')));
    return;
  }
  if (s) {
    const left = s.t + s.d - now;
    t.replaceChildren(head('Band'), tabs, h('div', { class: 'fr-result' }, h('h3', null, `In the studio: “${s.name}”`), p(String(listNames(f.zombies.filter((z) => s.crew.includes(z.i)).map((z) => z.name)))),
      h('div', { class: 'fr-xp fr-long' }, h('i', { style: `width:${Math.round((1 - left / s.d) * 100)}%` })), p(`Done in ${timeLeft(left)}`)), shelf());
    return;
  }
  const d = g.draft;
  if (d) {
    const r = recordOf(d.kind)!, plan = planRecord(f, d.kind, d.ids), lead = f.zombies.filter((z) => d.ids.includes(z.i)).sort((a, b) => Number(b.part === 'vocals') - Number(a.part === 'vocals') || b.xp - a.xp)[0];
    const step = (label: string, names: string[] | null, key: keyof Cover, n: number) => {
      const turn = (by: number) => { d.cover = { ...d.cover, [key]: (d.cover[key] + by + n) % n }; g.refresh(); };
      return h('div', { class: 'fr-step' }, h('button', { type: 'button', class: 'fr-btn', 'aria-label': `${label}: previous`, onclick: () => turn(-1) }, '‹'),
        h('span', null, h('small', null, label), names ? names[d.cover[key]] : `${d.cover[key] + 1} of ${n}`), h('button', { type: 'button', class: 'fr-btn', 'aria-label': `${label}: next`, onclick: () => turn(1) }, '›'));
    };
    const free = f.zombies.filter((z) => !z.job && !isAway(f, z.i));
    t.replaceChildren(head(r.name, g.btn('Back', () => { g.draft = null; g.refresh(); })),
      h('div', { class: 'fr-make' }, cover({ name: d.name || 'Untitled', cover: d.cover, star: lead }, 150),
        h('div', null, g.btn(d.name ? `“${d.name}”` : 'Name the record', () => { void nameIt(); }, d.name ? '' : 'go'),
          step('Picture', ART_NAMES, 'art', ART_NAMES.length), step('Color', null, 'bg', BGS.length), step('Background', PAT_NAMES, 'pat', PAT_NAMES.length))),
      p(`Who plays on it? At least ${r.min}. Skill, different instruments${plan.same ? '' : ' and one shared genre'} make it better.`),
      h('div', { class: 'fr-friends' }, ...(free.length ? free.map((z) => {
        const on = d.ids.includes(z.i);
        return h('button', { type: 'button', class: 'fr-friend' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => {
          if (on) d.ids = d.ids.filter((i) => i !== z.i); else if (d.ids.length < MAX_BAND) d.ids.push(z.i); else g.say(`${MAX_BAND} zombies is the most that fit in the studio`);
          g.refresh();
        } }, g.face(z), h('span', null, h('b', null, z.name), h('small', null, `${z.g ? genreOf(z.g)!.name + ' · ' : ''}Skill ${skillOf(z.xp)}`)), g.partTag(z.part), h('i', null, on ? 'In' : 'Add'));
      }) : [p('Everyone is busy. Free someone up under Crew.')])),
      h('div', { class: 'fr-send' }, h('span', null, d.ids.length < r.min ? `Pick at least ${r.min} zombies` : `Expect ${plan.lo === plan.hi ? plan.lo : `${plan.lo} to ${plan.hi}`} stars`),
        g.btn(`Record it for ${fmt(r.cost)}, ${timeLeft(plan.ms)}`, () => {
          if (!d.name) { void nameIt(); return; }
          if (g.act(() => startRecord(f, d.kind, d.name, d.cover, d.ids, g.now()))) { g.draft = null; g.recTold = false; g.syncWalkers(); toast(`Tape is rolling on “${d.name}”`, 4000); g.refresh(); }
        }, 'go', d.ids.length < r.min || f.coins < r.cost)));
    return;
    async function nameIt() { const n = await promptText('Name the record', d!.name, 'Up to 28 letters'); if (n !== null && g.draft === d) { d!.name = n.trim().slice(0, 28); g.refresh(); } }
  }
  t.replaceChildren(head('Band'), tabs,
    ...(has ? [h('div', { class: 'fr-cards' }, ...RECORDS.map((r) => g.card(cover({ name: r.name, cover: { bg: RECORDS.indexOf(r) * 2, art: [2, 3, 1][RECORDS.indexOf(r)], pat: 1 } }, 66), r.name, [`${timeLeft(planRecord(f, r.id, []).ms)} · ${r.min}+ zombies`, r.note], fmt(r.cost), () => {
      const free = f.zombies.filter((z) => !z.job && !isAway(f, z.i)).sort((a, b) => b.xp - a.xp), ids = PARTS.map((q) => free.find((z) => z.part === q)?.i).filter((i): i is number => i !== undefined);
      for (const z of free) if (ids.length < r.min && !ids.includes(z.i)) ids.push(z.i);
      g.draft = { kind: r.id, name: '', cover: { bg: Math.floor(Math.random() * BGS.length), art: Math.floor(Math.random() * ART_NAMES.length), pat: Math.floor(Math.random() * PAT_NAMES.length) }, ids };
      g.refresh();
    }, f.coins < r.cost ? `You need ${fmt(r.cost - f.coins)} more coins` : f.albums.length >= MAX_ALBUMS ? `${MAX_ALBUMS} records is all the shelf holds` : '')))]
      : [p('Build the album studio to record music. It’s under Decorate, Buildings.')]), shelf());

  function shelf() {
    const due = royaltiesDue(f, now), list = [...f.albums].reverse();
    if (!list.length) return h('div', null, ...(has ? [p('Records pay royalties every hour for a week after they come out.')] : []));
    return h('div', null, h('div', { class: 'fr-send' }, h('span', null, `${list.length} record${list.length === 1 ? '' : 's'} out`), g.btn(due ? `Collect ${fmt(due)}` : 'Royalties are on their way', () => royalties(g), 'go', !due)),
      h('ul', { class: 'fr-shelf' }, ...list.map((a: Album) => {
        const left = a.t + ROYALTY_MS - now;
        return h('li', { title: `By ${listNames(a.by)}` }, cover(a, 104), h('b', null, a.name), h('small', { 'aria-label': `${a.q} of 5 stars` }, stars(a.q)), h('small', null, left > 0 ? `Pays for ${when(left)}` : `Earned ${fmt(a.total)}`));
      })));
  }
}
export function royalties(g: G) {
  const n = collectRoyalties(g.mine, g.now()), it = g.mine.items.find((i) => i.k === 'studio');
  if (!n) return;
  if (it) g.float(it.x + 1.5, it.y + 1, `+${fmt(n)}`, '#ffe08a');
  g.changed();
}

// ---------- Hall of Fame ----------
export const legendIcon = (g: G, l: Legend) => g.icon(74, 92, (c) => { c.translate(37, 80); c.drawImage(statuePic(l), -40, -100, 80, 120); });
const pics = new Map<string, HTMLCanvasElement>();
/** One legend cast in metal, 80 by 120 with its feet at 40, 100 */
export function statuePic(l: Legend) {
  const id = JSON.stringify([l.look, l.g, l.part, l.wear]);
  let cv = pics.get(id);
  if (!cv) {
    const make = () => { const v = document.createElement('canvas'); v.width = 200; v.height = 300; const c = v.getContext('2d')!; c.scale(2.5, 2.5); c.translate(40, 100); return [v, c] as const; };
    const [fig, fc] = make(); statueFigure(fc, l); toMetal(fig, !!l.g);
    const [all, ac] = make(); pedestal(ac, !!l.g); ac.setTransform(1, 0, 0, 1, 0, 0); ac.drawImage(fig, 0, 0);
    pics.set(id, cv = all);
  }
  return cv;
}
export function renderHall(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const f = g.mine, ready = f.zombies.filter((z) => skillOf(z.xp) >= HALL.skill), pct = (n: number) => Math.round(n * 100);
  const perks = PARTS.filter((q) => fameBonus(f, q)).map((q) => `+${pct(fameBonus(f, q))}% ${HALL_PERKS[q]}`);
  t.replaceChildren(head('Band'), tabs,
    p(`A zombie with skill ${HALL.skill} can retire here. It leaves the crew for good, gets a statue, and adds ${pct(HALL.each)}% forever: guitar to gig pay, bass to crop prices, drums to growing speed, vocals to new fans. Rare zombies turn to gold and add ${pct(HALL.rare)}%.`),
    ...(perks.length ? [h('p', { class: 'fr-perk' }, perks.join(', '))] : []),
    ...(ready.length ? [h('div', { class: 'fr-friends' }, ...ready.map((z) => h('div', { class: 'fr-friend' }, g.face(z), h('span', null, h('b', null, z.name), h('small', null, `${z.g ? genreOf(z.g)!.name + ' · ' : ''}Skill ${HALL.skill}`)), g.partTag(z.part), g.btn('Retire', () => { void go(z.i); }, 'go'))))] : []),
    ...(f.fame.length ? [h('ul', { class: 'fr-shelf fr-legends' }, ...f.fame.map((l) => h('li', null, legendIcon(g, l), h('b', null, l.name), h('small', null, `${l.g ? genreOf(l.g)!.name + ', ' : ''}${PART_NAME[l.part].toLowerCase()}`),
      statueOf(f, l.i) ? h('small', null, 'On the farm') : g.btn('Place statue', () => { if (g.view.up) g.goHome(); g.pick('statue'); if (g.tool?.t === 'ghost') g.tool.h = l.i; g.refresh(); }))))]
      : ready.length ? [] : [p('Nobody is ready yet. Gigs, battles and the practice garage build skill.')]));
  async function go(id: number) {
    const why = canRetire(f, id), z = f.zombies.find((q) => q.i === id);
    if (why || !z) { g.say(why); return; }
    if (!(await confirmBox(`Retire ${z.name}?`, `${z.name} leaves the crew for good and can’t come back. You get a statue and +${pct(z.g ? HALL.rare : HALL.each)}% ${HALL_PERKS[z.part]}, forever.`, 'Into the Hall of Fame'))) return;
    if (g.act(() => retire(g.mine, id, g.now()))) { g.syncWalkers(); toast(`${z.name} is a legend now. Place the statue on your farm!`, 5000); g.refresh(); }
  }
}
export { placeStatue };

// ---------- festival day ----------
export function renderFestival(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const now = g.now(), me = farmKey()?.id ?? '', open = g.fests.filter((q) => now < q.end), mine = open.find((q) => q.host === me), f = g.mine;
  const last = g.fests.filter((q) => q.host === me).at(-1), rest = last ? last.start + FEST.every - now : 0;
  const card = (q: Fest) => {
    const live = festLive(q, now), host = q.host === me, on = q.acts.some((a) => a.key === me), pay = festPay(q, me);
    return h('div', { class: 'fr-fest' + (live ? ' live' : '') }, h('h3', null, host ? 'Your festival' : `${q.name}’s festival`),
      p(live ? `On now, ${timeLeft(q.end - now)} left` : `Starts in ${when(q.start - now)}`), p(`On the bill: ${listNames([...q.acts.map(actTitle), 'Old Mort’s band'])}`),
      ...(pay ? [p(`You get ${fmt(pay.coins)} coins and ${pay.fans} fans when it’s over`)] : []),
      ...(host ? (live ? [] : [p('Tell your bandmates to send a band. Each one pays you both more.')]) : [
        ...(live || on ? [] : [g.btn(`Send ${ourBand(g.mine, 'your band')}`, () => { void g.fest({ play: q.id }, `${ourBand(g.mine, 'Your band')} got a spot at ${q.name}’s festival`); }, 'go', !actOf(f).length)]),
        ...(on && !live ? [h('small', null, `${ourBand(g.mine, 'Your band')} will play. Everyone stays home and works until then.`)] : []),
        ...(live ? [g.btn('Go and watch', () => { void g.visit({ key: q.host, name: q.name }); }, 'go')] : [])]));
  };
  t.replaceChildren(head('Band'), tabs, ...open.map(card), ...(mine ? [] : !hasStage(f) ? [p('Build the festival main stage to host a festival of your own. Friends send their bands, and everyone gets paid.')]
    : rest > 0 ? [p(`You can host the next one in ${when(rest)}. The grass has to grow back.`)]
      : [h('div', { class: 'fr-fest' }, h('h3', null, 'Host a festival day'), p(`Friends can send their bands until it starts. The show lasts ${FEST.show / 3_600_000} hours on your main stage, and everyone who played gets paid.`),
        h('div', { class: 'fr-gate-btns' }, ...FEST.waits.map((w) => g.btn(`In ${when(w)}`, () => { void g.fest({ fest: { wait: w } }, `Festival in ${when(w)}! Your bandmates can see it now`); }, 'go'))))]));
}

// ---------- my farm ----------
export function renderMyFarm(g: G, t: HTMLElement, head: any, tabs: HTMLElement) {
  const key = farmKey(), err = h('p', { class: 'fr-err', role: 'alert' });
  const pin = pinInput('New PIN');
  const post = async (body: unknown) => { const r = await farmPost(body).catch(() => ({ status: 0, body: { error: 'Can’t reach the server. Try again in a moment.' } })); if (r.status !== 200) err.textContent = r.body.error ?? 'That didn’t work'; return r.status === 200 ? r.body : null; };
  const back = h('div', { class: 'fr-friends' });
  t.replaceChildren(head('Friends'), tabs,
    h('div', { class: 'fr-mine' }, h('b', null, g.user), g.btn('Rename', async () => {
      const n = await promptText('Farm name', g.user, 'Up to 24 letters');
      if (!n?.trim()) return;
      const r = await post({ rename: n });
      if (r && key) { g.user = r.name; setFarmKey({ ...key, name: r.name }); toast(`Your farm is called ${r.name} now`); g.refresh(); }
    })),
    h('form', { class: 'fr-mine', onsubmit: async (e: Event) => { e.preventDefault(); const r = await post({ pin: pin.value }); if (r) { setFarmKey({ id: r.id, key: r.key, name: r.name }); toast('PIN changed. Your other devices will ask for the new one.', 5000); pin.value = ''; err.textContent = ''; } } },
      h('label', null, 'New farm PIN', pin), h('button', { type: 'submit', class: 'fr-btn' }, 'Change PIN')),
    ...(g.keeper && g.friends.length ? [p('You’re the farm keeper: if someone forgets their PIN, you can give them a new one.'), h('div', { class: 'fr-friends' }, ...g.friends.map((q) => h('div', { class: 'fr-friend' }, h('span', null, h('b', null, q.name)), g.btn('New PIN', async () => {
      if (!(await confirmBox(`New PIN for ${q.name}?`, 'Their old PIN stops working, and every device they play on asks for the new one.', 'Make a new PIN'))) return;
      const r = await post({ reset: q.key });
      if (r) await confirmBox(`${r.name}’s new PIN is ${r.pin}`, 'Send it to them now. It isn’t shown again. They can change it under Friends, My farm.', 'Got it');
    }))))] : []),
    p('A copy of your farm is kept for each of the last 7 days you played.'), h('div', null, g.btn('Show saved copies', async () => {
      const r = await farmCall('?backups=1').catch(() => null);
      if (r?.status !== 200) { err.textContent = 'Can’t reach the server. Try again in a moment.'; return; }
      back.replaceChildren(...(r.body.backups.length ? r.body.backups.map((b: any) => h('div', { class: 'fr-friend' }, h('span', null, h('b', null, (String(b.id).startsWith('farewell-') ? 'Before your farewell tour, ' : '') + new Date(b.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })), h('small', null, `Level ${b.level} · ${fmt(b.coins)} coins · ${b.zombies} zombies`)), g.btn('Go back to this', async () => {
        if (!(await confirmBox('Go back to this copy?', 'Your farm becomes what it was then. The farm you have now is kept as a copy too.', 'Go back'))) return;
        await g.save();
        const q = await post({ restore: b.id });
        if (q) { g.restored(q.farm, q.rev); toast('Your farm is back to that copy'); }
      }))) : [p('No copies yet. The first one is made on your second day.')]));
    })), back, err);
}
export const describeFarm = (f: Farm) => { const s = summary(f); return `Level ${s.level}, ${fmt(f.coins)} coins, ${s.zombies} zombie${s.zombies === 1 ? '' : 's'}`; };
