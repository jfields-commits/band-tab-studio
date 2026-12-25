// The Frutiger pair. "Frutiger Aero": blue sky, glossy green hills, glass city, wind turbines, an aquarium at the
// bottom and bubbles everywhere. "Frutiger Evil": the same place gone wrong, with an eclipse, smog, smokestacks,
// dead trees, bats and a lava sea. Both share one scene builder, so every happy thing has an evil twin.
// It only draws a picture behind the app (no clicks, hidden from screen readers) and removes it when another theme is
// picked. The landscape is one still SVG; the few moving parts are small layers that only use transforms, and they
// hold still while a song is open and when the device asks for reduced motion (see frutiger.css).
import './frutiger.css';
import { currentTheme } from './themes';

export type FrutigerId = 'aero' | 'evil';
const isFrutiger = (id: string): id is FrutigerId => id === 'aero' || id === 'evil';

/** Same picture every time: a small seeded random */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
const n = (v: number) => v.toFixed(1);
const lin = (id: string, stops: [number, string, number?][], dir = 'x1="0" y1="0" x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${dir}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`;
const rad = (id: string, stops: [number, string, number?][], at = '') =>
  `<radialGradient id="${id}" ${at}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</radialGradient>`;

interface Look {
  sky: [number, string][]; hillBack: [string, string]; hillMid: [string, string]; hillFront: [string, string]; gloss: number;
  tower: [string, string, string]; window: string; water: [number, string][]; shore: string; ray: string; ribbon: [string, string]; blade: [string, string];
}
const LOOK: Record<FrutigerId, Look> = {
  aero: {
    sky: [[0, '#0560c4'], [.22, '#1791ea'], [.48, '#6bcdfb'], [.68, '#dcf8ff'], [1, '#ffffff']],
    hillBack: ['#b9ef7a', '#5cc13c'], hillMid: ['#a4ee4e', '#33a51f'], hillFront: ['#c6fa55', '#1d9413'], gloss: .55,
    tower: ['#f4fdff', '#8fd8f7', '#3aa2de'], window: '#ffffff', water: [[0, '#7ff0ff'], [.16, '#2cc4f4'], [.6, '#0a86d6'], [1, '#04479a']],
    shore: '#ffffff', ray: '#e9ffff', ribbon: ['#ffffff', '#a8ff9a'], blade: ['#d9ff70', '#2b9c14'],
  },
  evil: {
    sky: [[0, '#050003'], [.25, '#2a0307'], [.5, '#7d0a0c'], [.68, '#e23a12'], [1, '#ffb04a']],
    hillBack: ['#4a1014', '#1c0407'], hillMid: ['#34090d', '#100204'], hillFront: ['#3d1014', '#060102'], gloss: .2,
    tower: ['#5a1b20', '#1f060a', '#080203'], window: '#ff5a1e', water: [[0, '#ffe07a'], [.1, '#ff7a1c'], [.42, '#c01208'], [1, '#2a0204']],
    shore: '#fff0a8', ray: '#ffb347', ribbon: ['#ff3b2a', '#ff9a3c'], blade: ['#6b2023', '#120304'],
  },
};

// ---------- the still landscape (1600 x 900) ----------
function towers(id: FrutigerId, r: () => number) {
  let s = '';
  const one = (x: number, w: number, top: number, cap: number) => {
    const base = 640;
    // aero towers have smooth curved tops; the evil ones end in spikes
    const roof = id === 'aero'
      ? `M${x} ${base} V${top + cap} C${x} ${top} ${x + w * .7} ${top - cap * .4} ${x + w} ${top + cap * .3} V${base} Z`
      : `M${x} ${base} V${top + cap} L${n(x + w * .3)} ${top + cap * .5} L${n(x + w * .5)} ${top - cap} L${n(x + w * .7)} ${top + cap * .5} L${x + w} ${top + cap} V${base} Z`;
    s += `<path d="${roof}" fill="url(#fr-tower)"/>`;
    for (let y = top + cap + 14; y < base - 40; y += 13) {
      for (let cx = x + 7; cx < x + w - 8; cx += 11) {
        const lit = r();
        if (id === 'evil' ? lit > .62 : lit > .25) s += `<rect x="${n(cx)}" y="${n(y)}" width="7" height="${id === 'evil' ? 5 : 8}" fill="${LOOK[id].window}" opacity="${n(.25 + r() * .6)}"/>`;
      }
    }
    s += `<path d="M${x + 3} ${base} V${top + cap + 2} H${n(x + w * .3)} V${base} Z" fill="#fff" opacity="${id === 'aero' ? .4 : .08}"/>`;
  };
  one(1262, 58, 392, 30); one(1470, 62, 420, 30); one(1326, 74, 300, 44); one(1410, 54, 356, 34); one(1536, 50, 372, 30);
  one(870, 34, 500, 18); one(908, 42, 462, 22); one(956, 30, 508, 16);
  return s;
}

function ballTree(x: number, y: number, k: number) {
  return `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="4" cy="2" rx="34" ry="6" fill="#0a5a12" opacity=".3"/><rect x="-4" y="-34" width="8" height="36" rx="3" fill="#8a5a2c"/>
<circle cx="0" cy="-62" r="36" fill="url(#fr-leaf)"/><ellipse cx="-6" cy="-79" rx="22" ry="12" fill="#fff" opacity=".6"/></g>`;
}
function deadTree(x: number, y: number, k: number, r: () => number) {
  let s = '';
  const branch = (bx: number, by: number, a: number, len: number, w: number) => {
    const ex = bx + Math.cos(a) * len, ey = by + Math.sin(a) * len;
    s += `<path d="M${n(bx)} ${n(by)} Q${n((bx + ex) / 2 + (r() - .5) * len * .4)} ${n((by + ey) / 2)} ${n(ex)} ${n(ey)}" stroke-width="${n(w)}"/>`;
    if (w < 1.1) return;
    branch(ex, ey, a - .25 - r() * .5, len * .74, w * .62);
    branch(ex, ey, a + .25 + r() * .5, len * .7, w * .62);
  };
  branch(0, 0, -Math.PI / 2, 46, 9);
  return `<g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke="#0a0203" stroke-linecap="round">${s}</g>`;
}

function grass(id: FrutigerId, r: () => number) {
  let s = '';
  for (let x = -10; x < 1610; x += 6 + r() * 7) {
    const y = shoreY(x) + 7, hgt = 16 + r() * (x < 330 || x > 1270 ? 46 : 22), lean = (r() - .5) * 26;
    s += `<path d="M${n(x)} ${n(y)} Q${n(x + lean * .2)} ${n(y - hgt * .6)} ${n(x + lean)} ${n(y - hgt)} Q${n(x + 5 + lean * .2)} ${n(y - hgt * .5)} ${n(x + 6)} ${n(y)} Z"/>`;
    // dew on some of the blades
    if (id === 'aero' && r() > .82) s += `<circle cx="${n(x + lean)}" cy="${n(y - hgt)}" r="3.4" fill="url(#fr-dew)"/>`;
  }
  return `<g fill="url(#fr-blade)">${s}</g>`;
}
/** The waterline, left to right */
const shoreY = (x: number) => 726 + Math.sin(x / 190) * 9 + Math.sin(x / 71) * 3;

function landscape(id: FrutigerId) {
  const c = LOOK[id], r = rng(id === 'aero' ? 7 : 13);
  const evil = id === 'evil';
  let shore = '';
  for (let x = 0; x <= 1600; x += 20) shore += `${x ? 'L' : 'M'}${x} ${n(shoreY(x))} `;
  const sun = evil
    // an eclipse
    ? `<circle cx="1330" cy="190" r="330" fill="url(#fr-glow)"/><circle cx="1330" cy="190" r="92" fill="#ffd9a0" filter="url(#fr-b6)"/><circle cx="1330" cy="190" r="84" fill="#060002"/><path d="M1262 148 A80 80 0 0 1 1372 122" stroke="#ff8d6a" stroke-width="5" stroke-linecap="round" fill="none" opacity=".6" filter="url(#fr-b2)"/>`
    : `<circle cx="1330" cy="150" r="380" fill="url(#fr-glow)"/><circle cx="1330" cy="150" r="56" fill="#fff" filter="url(#fr-b6)"/>`
      + [[1180, 246, 26, .3], [1090, 304, 54, .16], [960, 388, 18, .4], [860, 452, 78, .12], [700, 556, 34, .2]].map(([x, y, q, o]) => `<circle cx="${x}" cy="${y}" r="${q}" fill="url(#fr-flare)" opacity="${o * 2}"/>`).join('');
  const ribbons = [
    'M-40 330 C260 120 520 420 880 250 S1420 60 1660 210 V262 C1420 130 1180 300 880 304 S280 210 -40 400 Z',
    'M-40 210 C240 330 480 90 820 170 S1380 330 1660 90 V120 C1380 380 1100 220 820 206 S240 390 -40 262 Z',
  ].map((d, i) => `<path d="${d}" fill="url(#fr-rib${i})" filter="url(#fr-b6)"/>`).join('');
  const hills = `<path d="M-20 640 C180 520 420 560 640 620 S1100 540 1300 590 S1560 560 1620 600 V800 H-20 Z" fill="url(#fr-h1)"/>
<path d="M-20 600 C120 520 330 560 520 660 S1000 700 1180 640 S1500 600 1620 650 V820 H-20 Z" fill="url(#fr-h2)"/>
<path d="M-20 606 C120 528 330 566 520 664 C360 610 140 580 -20 668 Z" fill="${evil ? '#ff4a30' : '#fff'}" opacity="${c.gloss}" filter="url(#fr-b2)"/>
<path d="M-20 724 C260 640 520 668 800 700 S1340 640 1620 694 V830 H-20 Z" fill="url(#fr-h3)"/>
<path d="M-20 730 C260 648 520 674 800 706 S1340 648 1620 700 C1340 668 1060 724 800 724 S260 676 -20 752 Z" fill="${evil ? '#ff4a30' : '#fff'}" opacity="${c.gloss}" filter="url(#fr-b2)"/>`;
  const stacks = evil ? [[196, 470, 40], [256, 440, 46], [322, 494, 34]].map(([x, y, w]) =>
    `<path d="M${x} 640 L${x + 6} ${y} H${x + w - 6} L${x + w} 640 Z" fill="url(#fr-tower)"/><rect x="${x + 4}" y="${y - 5}" width="${w - 8}" height="9" rx="4" fill="#160406"/><rect x="${x + 7}" y="${y + 16}" width="${w - 14}" height="7" fill="#ff3b1e" opacity=".75"/>`).join('') : '';
  const plants = evil
    ? deadTree(96, 668, 1.5, r) + deadTree(420, 690, 1.05, r) + deadTree(1210, 690, 1.15, r) + deadTree(1540, 690, 1.6, r) + deadTree(720, 704, .8, r)
    : ballTree(60, 652, 1.15) + ballTree(330, 650, .8) + ballTree(392, 680, 1.05) + ballTree(1216, 690, 1.1) + ballTree(1560, 690, 1.35) + ballTree(1500, 676, .8) + ballTree(700, 700, .7);
  let rays = '';
  for (let i = 0; i < 9; i++) { const x = 40 + i * 185 + r() * 70; rays += `<path d="M${n(x)} 736 L${n(x + 46)} 736 L${n(x - 60)} 900 L${n(x - 160)} 900 Z" opacity="${n(.2 + r() * .4)}"/>`; }
  let bed = '';
  for (let x = -20; x < 1620; x += 24 + r() * 30) {
    const q = 14 + r() * 24;
    bed += evil ? `<path d="M${n(x - q)} 902 L${n(x - q * .3)} ${n(888 - q)} L${n(x + q * .4)} ${n(880 - q * .5)} L${n(x + q)} 902 Z" fill="#140203"/>`
      : `<ellipse cx="${n(x)}" cy="900" rx="${n(q)}" ry="${n(q * .7)}" fill="url(#fr-stone)"/>`;
  }
  let weed = '';
  if (!evil) for (const x of [70, 104, 138, 262, 1300, 1420, 1452, 1488, 640, 960]) { const q = 60 + r() * 60; weed += `<path d="M${x} 900 C${x - 22} ${n(900 - q * .4)} ${x + 24} ${n(900 - q * .6)} ${x} ${n(900 - q)} C${x + 34} ${n(900 - q * .6)} ${x - 6} ${n(900 - q * .4)} ${x + 14} 900 Z" fill="url(#fr-blade)" opacity=".85"/>`; }
  return `<svg class="fr-land" viewBox="0 0 1600 900" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><defs>
${lin('fr-sky', c.sky)}${lin('fr-h1', [[0, c.hillBack[0]], [1, c.hillBack[1]]])}${lin('fr-h2', [[0, c.hillMid[0]], [.7, c.hillMid[1]]])}${lin('fr-h3', [[0, c.hillFront[0]], [.8, c.hillFront[1]]])}
${lin('fr-tower', [[0, c.tower[0]], [.45, c.tower[1]], [1, c.tower[2]]], 'x1="0" y1="0" x2="1" y2=".6"')}${lin('fr-water', c.water)}${lin('fr-blade', [[0, c.blade[0]], [1, c.blade[1]]])}
${lin('fr-ray', [[0, c.ray, .55], [1, c.ray, 0]])}${lin('fr-rib0', [[0, c.ribbon[0], 0], [.45, c.ribbon[0], .6], [1, c.ribbon[1], .1]], '')}${lin('fr-rib1', [[0, c.ribbon[1], .45], [.6, c.ribbon[0], .4], [1, c.ribbon[0], 0]], '')}
${rad('fr-glow', evil ? [[0, '#ff7a2a', .95], [.35, '#e0200e', .5], [1, '#5a0408', 0]] : [[0, '#ffffff', 1], [.2, '#fffbd0', .75], [1, '#ffffff', 0]])}
${rad('fr-flare', [[0, '#ffffff', .15], [.8, '#d8ffe0', .5], [1, '#ffffff', 0]])}${rad('fr-leaf', [[0, '#d8ff6a'], [.6, '#58c422'], [1, '#1d7d12']], 'cx=".4" cy=".25" r=".85"')}
${rad('fr-dew', [[0, '#ffffff'], [.6, '#c9f6ff'], [1, '#4cc0ee']], 'cx=".35" cy=".3"')}${rad('fr-stone', [[0, '#e9fbff'], [.6, '#6fb8d8'], [1, '#2a6f9c']], 'cx=".4" cy=".2"')}
<filter id="fr-b2"><feGaussianBlur stdDeviation="2.5"/></filter><filter id="fr-b6" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="8"/></filter></defs>
<rect width="1600" height="900" fill="url(#fr-sky)"/>${evil ? ribbons + sun : sun + ribbons}${stacks}${towers(id, r)}${hills}${plants}${grass(id, r)}
<path d="${shore}V900 H0 Z" fill="url(#fr-water)"/><g fill="url(#fr-ray)">${rays}</g>${weed}${bed}
<path d="${shore}" fill="none" stroke="${c.shore}" stroke-width="7" opacity=".45" filter="url(#fr-b2)"/><path d="${shore}" fill="none" stroke="${c.shore}" stroke-width="2.5" opacity=".95"/></svg>`;
}

// ---------- moving parts ----------
const CLOUD = `<svg viewBox="0 0 300 130"><g filter="url(#fr-b2)"><g class="fr-puff"><circle cx="80" cy="82" r="36"/><circle cx="128" cy="58" r="46"/><circle cx="182" cy="66" r="40"/><circle cx="224" cy="86" r="30"/><rect x="50" y="80" width="204" height="38" rx="19"/></g><g class="fr-shine"><ellipse cx="122" cy="38" rx="30" ry="15"/><ellipse cx="180" cy="48" rx="22" ry="11"/></g></g></svg>`;
const rotor = (evil: boolean) => `<svg viewBox="-60 -60 120 120">${(evil ? [0, 120] : [0, 120, 240]).map((a) => `<path transform="rotate(${a})" d="M-3 0 C-8 -14 -4 -40 0 -58 C3 -40 5 -14 3 0 Z"/>`).join('')}<circle r="5.5"/></svg>`;
const FISH = `<svg viewBox="0 0 120 70"><defs>${lin('fr-fish', [[0, '#ffe45c'], [.5, '#ff9a1f'], [1, '#f2560d']])}</defs><path d="M30 35 L4 12 Q12 35 4 58 Z" fill="#ff8a1a"/><path d="M52 14 Q70 -4 88 16 Z" fill="#ffc53a"/><ellipse cx="68" cy="36" rx="42" ry="24" fill="url(#fr-fish)"/><path d="M60 13 Q50 36 60 59 L72 60 Q62 36 72 12 Z" fill="#fff" opacity=".9"/><ellipse cx="72" cy="23" rx="28" ry="8" fill="#fff" opacity=".5"/><circle cx="94" cy="32" r="6" fill="#fff"/><circle cx="96" cy="32" r="3.4" fill="#0b2a4a"/></svg>`;
const PIRANHA = `<svg viewBox="0 0 120 70"><path d="M30 35 L4 8 L14 35 L4 62 Z" fill="#1a0305"/><path d="M44 16 L56 -2 L64 10 L76 0 L84 16 Z" fill="#1a0305"/><path d="M26 35 C40 4 92 4 112 28 L88 40 L112 46 C92 66 40 66 26 35 Z" fill="#240507" stroke="#ff5a2a" stroke-width="1.5"/><path d="M110 29 L106 37 L102 31 L98 40 L94 34 L89 40 L95 47 L98 41 L103 48 L106 42 L110 46" fill="#fff3d8"/><ellipse cx="66" cy="21" rx="26" ry="6" fill="#ff8d6a" opacity=".45"/><circle cx="86" cy="24" r="6" fill="#ffdf4a"/><path d="M86 18 V30" stroke="#000" stroke-width="2.4"/><path d="M76 14 L93 20" stroke="#ff5a2a" stroke-width="3"/></svg>`;
const BALLOON = `<svg viewBox="0 0 120 170"><defs>${lin('fr-bal', [[0, '#19b5ff'], [.25, '#ffffff'], [.5, '#7ddc2e'], [.75, '#ffffff'], [1, '#0a84de']], '')}</defs><path d="M60 4 C100 4 116 34 114 60 C112 90 82 112 74 128 H46 C38 112 8 90 6 60 C4 34 20 4 60 4 Z" fill="url(#fr-bal)"/><ellipse cx="44" cy="36" rx="24" ry="22" fill="#fff" opacity=".55"/><path d="M47 128 L51 146 M73 128 L69 146" stroke="#7a5228" stroke-width="2"/><rect x="48" y="146" width="24" height="18" rx="4" fill="#b87a3a"/></svg>`;
const BAT = `<svg viewBox="0 0 120 60"><path d="M60 18 L54 8 L52 20 C40 8 20 6 2 14 C14 20 16 30 16 40 C24 32 32 34 36 44 C42 36 50 38 60 54 C70 38 78 36 84 44 C88 34 96 32 104 40 C104 30 106 20 118 14 C100 6 80 8 68 20 L66 8 Z" fill="#0a0102"/><circle cx="56" cy="24" r="2" fill="#ff3b1e"/><circle cx="64" cy="24" r="2" fill="#ff3b1e"/></svg>`;
const BUTTERFLY = `<svg viewBox="0 0 120 90"><defs>${lin('fr-wing', [[0, '#8ff0ff'], [1, '#0a7fe0']])}</defs><g fill="url(#fr-wing)" stroke="#fff" stroke-width="2"><path d="M58 44 C44 4 8 2 6 24 C4 42 34 50 58 46 Z"/><path d="M62 44 C76 4 112 2 114 24 C116 42 86 50 62 46 Z"/><path d="M58 48 C36 50 18 64 30 78 C42 90 58 66 59 50 Z"/><path d="M62 48 C84 50 102 64 90 78 C78 90 62 66 61 50 Z"/></g><rect x="57" y="30" width="6" height="36" rx="3" fill="#0b2a4a"/></svg>`;

/** Everything behind the app for one of the two themes */
export function buildScene(id: FrutigerId): HTMLElement {
  const evil = id === 'evil', r = rng(29);
  const scene = document.createElement('div');
  scene.className = `fr-scene fr-${id}`;
  scene.setAttribute('aria-hidden', 'true');
  const put = (cls: string, style: string, html = '') => `<div class="${cls}" style="${style}">${html}</div>`;
  let s = landscape(id);
  for (const [x, y, w, d] of [[2, 9, 21, 95], [27, 3, 15, 130], [56, 13, 18, 110], [72, 25, 23, 85]]) s += put('fr-cloud', `left:${x}%;top:${y}%;width:${w}%;animation-duration:${d}s;animation-delay:-${d / 3}s`, CLOUD);
  if (evil) for (const [x, y] of [[13.4, 51], [17.4, 47.6], [21, 53.6]]) for (let i = 0; i < 6; i++) s += put('fr-smoke', `left:${x}%;top:${y}%;animation-delay:-${i * 1.7 + x / 5}s`);
  for (const [x, y, k, d] of evil ? [[5.5, 47, 9, 19], [46, 57, 5, 27]] : [[8, 40, 11, 9], [16.5, 47, 8, 7], [22.5, 53, 5.5, 6], [46, 57, 5, 7]])
    s += put('fr-pole', `left:${x}%;top:${y}%;height:${78 - y}%`) + put('fr-rotor', `left:${x}%;top:${y}%;width:${k}%;animation-duration:${d}s`, rotor(evil));
  if (evil) for (const [x, y, w, d] of [[7, 22, 5, 17], [14, 31, 3, 13], [84, 34, 4.4, 15], [78, 12, 2.8, 19], [45, 16, 3.4, 21]]) s += put('fr-flyer', `left:${x}%;top:${y}%;width:${w}%;animation-duration:${d}s`, put('fr-flap', '', BAT));
  else {
    s += put('fr-balloon', 'left:14%;top:13%;width:6.4%', BALLOON) + put('fr-balloon', 'left:90%;top:20%;width:3.4%;animation-delay:-5s', BALLOON);
    for (const [x, y, w, d] of [[5, 66, 2.6, 16], [83, 64, 2.2, 13]]) s += put('fr-flyer', `left:${x}%;top:${y}%;width:${w}%;animation-duration:${d}s`, put('fr-flap', '', BUTTERFLY));
  }
  for (const [y, w, d, o] of [[86, 5.4, 38, 4], [91, 3.6, 52, 30], [88.5, 4.4, 45, 18], [84.5, 2.6, 60, 47]]) s += put('fr-fish', `top:${y}%;animation-duration:${d}s;animation-delay:-${o}s`, `<div style="width:${w * 1.0}cqmax">${evil ? PIRANHA : FISH}</div>`);
  for (let i = 0; i < 20; i++) {
    const w = i < 5 ? 4.5 + r() * 4 : .8 + r() * 2.4, d = 16 + r() * 22;
    s += put('fr-bubble', `left:${n(i % 2 ? r() * 24 : 76 + r() * 22)}%;width:${n(w)}%;animation-duration:${n(d)}s;animation-delay:-${n(r() * d)}s`);
  }
  if (evil) for (let i = 0; i < 22; i++) s += put('fr-ember', `left:${n(r() * 100)}%;animation-duration:${n(6 + r() * 9)}s;animation-delay:-${n(r() * 14)}s`);
  scene.innerHTML = `<div class="fr-stage">${s}</div>`;
  return scene;
}

let scene: HTMLElement | null = null;
let shown = '';
export function initFrutigerTheme() {
  const check = () => {
    const id = currentTheme().id;
    if (id === shown) return;
    scene?.remove(); scene = null; shown = '';
    if (!isFrutiger(id)) return;
    scene = buildScene(id); shown = id;
    document.body.prepend(scene);
  };
  window.addEventListener('bts-theme', check);
  check();
}
