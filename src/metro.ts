// "Frutiger Metro": the vector-art look of 2007 music-player ads and club flyers. Flat crisp shapes in loud colours
// on a hot sunburst: curling flourishes, rainbow stripes that end in arrows, target rings, halftone dots, starbursts, ink
// splats, and black music silhouettes with white outlines on top. All drawn here in code.
// The art is a few corner pieces behind the app (no clicks, hidden from screen readers), removed when another theme
// is picked. metro.css picks the desktop or phone pieces, moves a few corner shapes gently (the busy full-screen
// backdrop stays still, so nothing large repaints), and hides them all in a song.
import './metro.css';
import { currentTheme } from './themes';

const PINK = '#ec008c', ORANGE = '#ff7a00', YELLOW = '#ffd400', LIME = '#8dc63f', ACID = '#a6e000', CYAN = '#00aeef', VIOLET = '#7b2ff7', INK = '#0d0b10';
const RAINBOW = [PINK, ORANGE, YELLOW, ACID, CYAN, VIOLET];

/** Same picture every time: a small seeded random */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
const HOT = '#ff2f9e';
const n = (v: number) => +v.toFixed(1);
type Pt = [number, number];
const poly = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('');
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"/>`;
const at = (x: number, y: number, k: number, rot: number, html: string) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${k})">${html}</g>`;

// ---------- flourishes ----------
/** A tapered tendril: it starts wide, bends by `bend` degrees and winds up into a curl of `curl` degrees */
function swirl(x: number, y: number, heading: number, len: number, bend: number, curl: number, w: number, fill: string, edge = true) {
  const steps = 90, left: Pt[] = [], right: Pt[] = [];
  let px = x, py = y, half = w / 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = (heading + bend * t + curl * t ** 3.2) * Math.PI / 180;
    half = (w / 2) * (1 - t) ** .75 + 1;
    left.push([px - Math.sin(a) * half, py + Math.cos(a) * half]);
    right.push([px + Math.sin(a) * half, py - Math.cos(a) * half]);
    // shorter steps towards the end keep the curl tight
    const step = (len / steps) * (1.35 - .7 * t);
    px += Math.cos(a) * step; py += Math.sin(a) * step;
  }
  return `<path d="${poly([...left, ...right.reverse()])}Z" fill="${fill}"${edge ? ' stroke="#fff" stroke-width="7" stroke-linejoin="round" paint-order="stroke"' : ''}/>` + dot(px, py, w * .14 + 2, fill);
}

// ---------- rainbow stripes with arrow heads ----------
type Curve = [Pt, Pt, Pt, Pt];
/** Parallel bands following one curve; each runs a different distance and ends in an arrow */
function stripes(c: Curve, colors: string[], w: number, ends: number[]) {
  const [a, b, d, e] = c;
  const point = (t: number): Pt => {
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * d[k] + t * t * t * e[k]) as Pt;
  };
  return colors.map((color, i) => {
    const off = (i - (colors.length - 1) / 2) * (w + 3), end = ends[i % ends.length], pts: Pt[] = [];
    let angle = 0;
    for (let s = 0; s <= 48; s++) {
      const t = (s / 48) * end, p = point(t), q = point(t + .002);
      angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
      pts.push([p[0] - Math.sin(angle) * off, p[1] + Math.cos(angle) * off]);
    }
    const [hx, hy] = pts[pts.length - 1];
    const head = `<path d="M0 ${n(-w)} L${n(w * 1.5)} 0 L0 ${n(w)} Z" fill="${color}" transform="translate(${n(hx)} ${n(hy)}) rotate(${n(angle * 180 / Math.PI)})"/>`;
    return `<path d="${poly(pts)}" fill="none" stroke="#fff" stroke-width="${w + 4}"/><path d="${poly(pts)}" fill="none" stroke="${color}" stroke-width="${w}"/>${head}`;
  }).join('');
}

// ---------- circles, dots, stars ----------
/** Concentric rings: colours alternate with white from the outside in */
function target(x: number, y: number, r: number, colors: string[], cls = '') {
  const count = colors.length * 2;
  let s = dot(x, y, r + 3, '#fff');
  for (let i = 0; i < count; i++) s += dot(x, y, r * (1 - i / count), i % 2 ? '#fff' : colors[i / 2]);
  return cls ? `<g class="${cls}">${s}</g>` : s;
}
const ring = (x: number, y: number, r: number, color: string, w: number, dash = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
/** Halftone: a dot grid that fades out from its centre */
function halftone(x: number, y: number, reach: number, color: string, gap = 13) {
  let s = '';
  for (let row = 0, dy = -reach; dy <= reach; dy += gap * .87, row++) {
    for (let dx = -reach + (row % 2 ? gap / 2 : 0); dx <= reach; dx += gap) {
      const q = 1 - Math.hypot(dx, dy) / reach;
      if (q > .08) s += dot(x + dx, y + dy, gap * .48 * Math.min(1, q * 1.25), color);
    }
  }
  return `<g>${s}</g>`;
}
function rays(x: number, y: number, r: number, color: string, count: number, cls = '') {
  let s = '';
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, b = a + Math.PI / count * .9;
    s += `M${x} ${y}L${n(x + Math.cos(a) * r)} ${n(y + Math.sin(a) * r)}L${n(x + Math.cos(b) * r)} ${n(y + Math.sin(b) * r)}Z`;
  }
  const g = `<path d="${s}" fill="${color}"/>`;
  return cls ? `<g class="${cls}">${g}</g>` : g;
}
function star(x: number, y: number, r: number, fill: string, rot = 0) {
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * 36 - 90 + rot) * Math.PI / 180, q = i % 2 ? r * .44 : r;
    pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
  }
  return `<path d="${poly(pts)}Z" fill="${fill}" stroke="#fff" stroke-width="${n(r * .22)}" stroke-linejoin="round" paint-order="stroke"/>`;
}
/** An ink splat: a lumpy blob, thrown drops and a few drips */
function splat(x: number, y: number, r: number, color: string, seed: number, drips = true) {
  const rand = rng(seed), count = 26, pts: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, q = r * (i % 2 ? .62 + rand() * .16 : .85 + rand() * .55);
    pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
  }
  const mid = (i: number): Pt => [(pts[i][0] + pts[(i + 1) % count][0]) / 2, (pts[i][1] + pts[(i + 1) % count][1]) / 2];
  let d = `M${mid(count - 1).map(n).join(' ')}`;
  for (let i = 0; i < count; i++) d += `Q${pts[i].map(n).join(' ')} ${mid(i).map(n).join(' ')}`;
  let s = `<path d="${d}Z" fill="${color}" stroke="#fff" stroke-width="8" stroke-linejoin="round" paint-order="stroke"/>`;
  for (let i = 0; i < 11; i++) { const a = rand() * 7, q = r * (1.4 + rand() * .8); s += dot(x + Math.cos(a) * q, y + Math.sin(a) * q, r * (.04 + rand() * .12), color); }
  if (drips) for (const dx of [-.45, .08, .42]) {
    const len = r * (.9 + rand() * .9), wide = r * .14;
    s += `<rect x="${n(x + dx * r - wide / 2)}" y="${n(y)}" width="${n(wide)}" height="${n(len)}" rx="${n(wide / 2)}" fill="${color}"/>` + dot(x + dx * r, y + len, wide * .8, color);
  }
  return s;
}

// ---------- small flyers ----------
const bird = (x: number, y: number, k: number, rot: number, fill = INK) => at(x, y, k, rot,
  `<path d="M24 0C18-1 14-5 8-4C2-16-10-24-28-24C-16-18-10-9-8-2C-14-1-18 0-32-7C-26 1-28 3-34 9C-22 6-16 5-8 5C-8 12-12 19-18 25C-4 21 4 13 7 5C13 6 18 4 24 0Z" fill="${fill}"/>`);
const butterfly = (x: number, y: number, k: number, rot: number, fill: string, tip: string) => at(x, y, k, rot,
  `<g stroke="#fff" stroke-width="3" paint-order="stroke"><path d="M-3-2C-10-30-42-38-40-16C-39-2-22 4-3 2Z" fill="${fill}"/><path d="M3-2C10-30 42-38 40-16C39-2 22 4 3 2Z" fill="${fill}"/><path d="M-3 3C-22 4-34 18-22 26C-12 31-4 18-2 6Z" fill="${tip}"/><path d="M3 3C22 4 34 18 22 26C12 31 4 18 2 6Z" fill="${tip}"/></g>
<circle cx="-27" cy="-17" r="5" fill="#fff"/><circle cx="27" cy="-17" r="5" fill="#fff"/><path d="M0-10V18M0-9Q-3-22-11-26M0-9Q3-22 11-26" fill="none" stroke="${INK}" stroke-width="3.500" stroke-linecap="round"/>`);
const leaf = (x: number, y: number, k: number, rot: number, fill: string) => at(x, y, k, rot,
  `<path d="M0 0C10-18 34-20 52-4C36 14 12 16 0 0Z" fill="${fill}" stroke="#fff" stroke-width="2" paint-order="stroke"/><path d="M4 0Q24-4 44-3" fill="none" stroke="#fff" stroke-width="2"/>`);

// ---------- black silhouettes, outlined in white ----------
const EDGE = 'stroke="#fff" stroke-width="15" stroke-linejoin="round" paint-order="stroke"';

/** A plain double-cutaway electric guitar; the origin is the middle of the body, the neck points up */
function guitar() {
  const body = 'M-13-84C-22-74-32-74-42-98C-50-116-72-106-70-80C-68-54-52-40-55-20C-58 0-88 14-88 54C-88 96-48 114 0 114C50 114 90 94 88 50C86 16 60 6 56-14C52-34 72-52 68-74C64-94 44-92 38-76C30-60 20-72 13-84Z';
  const head = 'M-11-286C-12-300-30-318-24-348C-20-372 6-380 18-366C26-354 16-340 18-322C20-304 12-296 11-286Z';
  const neck = 'M-12-290H12L15-40H-15Z';
  let frets = '';
  for (let y = -272, gap = 21; y < -84; y += gap, gap *= .945) frets += `M-13 ${n(y)}H13`;
  const pegs = [-352, -330, -308].map((y) => [-1, 1].map((side) => `<path d="M${side * 12} ${y}H${side * 30}" stroke="${INK}" stroke-width="5"/>` + `<ellipse cx="${side * 32}" cy="${y}" rx="6" ry="8" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke"/>`).join('')).join('');
  return `<g fill="${INK}"><path d="${body} ${head} ${neck}" ${EDGE}/>${pegs}<path d="${body}"/><path d="${neck}"/><path d="${head}"/></g>
<path d="M-32-46C-8-52 22-50 34-36C44-22 26-6 34 16C42 38 66 40 62 62C58 84 30 88 10 80C-12 70-34 70-36 40Z" fill="none" stroke="#fff" stroke-width="3"/>
<path d="${frets}" stroke="#fff" stroke-width="2"/><g fill="#fff"><rect x="-27" y="-30" width="54" height="17" rx="6"/><rect x="-27" y="14" width="54" height="17" rx="6"/><rect x="-25" y="52" width="50" height="13" rx="3"/><circle cx="48" cy="54" r="7"/><circle cx="62" cy="34" r="7"/></g>
<g fill="${INK}">${[-18, -11, -4, 4, 11, 18].map((x) => `<circle cx="${x}" cy="-21.500" r="2.400"/><circle cx="${x}" cy="22.500" r="2.400"/>`).join('')}</g>
<path d="${[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].map((x) => `M${x} -292V58`).join('')}" stroke="#fff" stroke-width=".9"/>`;
}
/** Two speaker cabinets and an amp head; the origin is the bottom middle */
function stack() {
  const cone = (x: number, y: number, r: number) => dot(x, y, r, '#fff') + dot(x, y, r - 4, INK) + ring(n(x), n(y), r * .6, '#fff', 2.5) + dot(x, y, r * .26, '#fff');
  const cab = (y: number) => `<rect x="-95" y="${y}" width="190" height="148" rx="12" fill="${INK}" ${EDGE}/>` + [-44, 44].map((x) => [38, 110].map((dy) => cone(x, y + dy, 31)).join('')).join('');
  return `${cab(-148)}${cab(-304)}<rect x="-95" y="-384" width="190" height="72" rx="12" fill="${INK}" ${EDGE}/><rect x="-80" y="-372" width="160" height="30" rx="5" fill="none" stroke="#fff" stroke-width="3"/>`
    + [-60, -36, -12, 12, 36, 60].map((x) => dot(x, -327, 6.5, '#fff')).join('');
}
/** Over-ear headphones; the origin is the middle */
function headphones(accent: string) {
  const cup = (side: number) => `<g transform="scale(${side} 1)"><rect x="50" y="-14" width="40" height="92" rx="20" fill="${INK}" ${EDGE}/><rect x="36" y="-2" width="24" height="68" rx="11" fill="${INK}" stroke="#fff" stroke-width="4"/>
<ellipse cx="72" cy="32" rx="9" ry="24" fill="${accent}"/></g>`;
  const band = 'M-70 0C-78-118 78-118 70 0';
  return `<path d="${band}" fill="none" stroke="#fff" stroke-width="28" stroke-linecap="round"/><path d="${band}" fill="none" stroke="${INK}" stroke-width="18"/><path d="M-44-70C-24-88 24-88 44-70" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>${cup(-1)}${cup(1)}`;
}
/** A lead that wanders off and winds into a swirl */
const cable = (d: string) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`;
/** City skyline standing on y=0 */
function skyline(x: number, width: number, seed: number) {
  const r = rng(seed);
  let s = '', windows = '';
  for (let cx = x; cx < x + width;) {
    const w = 24 + Math.floor(r() * 26), h = 50 + Math.floor(r() * 120);
    s += `M${cx} 0V${-h}H${cx + w * .35}V${-h - (r() > .5 ? 22 : 0)}H${cx + w * .55}V${-h}H${cx + w}V0Z`;
    for (let wy = -h + 9; wy < -10; wy += 13) for (let wx = cx + 5; wx < cx + w - 7; wx += 9) if (r() > .5) windows += `M${wx} ${wy}h4v6h-4Z`;
    cx += w + 2;
  }
  return `<path d="${s}" fill="${INK}"/><path d="${windows}" fill="#fff"/>`;
}

const grad = (id: string, from: string, to: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
const piece = (cls: string, box: string, fit: string, html: string) => `<svg class="${cls}" viewBox="${box}" preserveAspectRatio="${fit}" xmlns="http://www.w3.org/2000/svg">${html}</svg>`;

// ---------- the backdrop: no white anywhere, a hot sunburst with everything flying across it ----------
function sunburst(x: number, y: number, count: number) {
  const colors = [PINK, ORANGE, HOT, YELLOW];
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2, b = ((i + 1.04) / count) * Math.PI * 2;
    return `<path d="M${x} ${y}L${n(x + Math.cos(a) * 2400)} ${n(y + Math.sin(a) * 2400)}L${n(x + Math.cos(b) * 2400)} ${n(y + Math.sin(b) * 2400)}Z" fill="${colors[i % colors.length]}"/>`;
  }).join('');
}
const dusk = (id: string, w: number, h: number) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4410b8"/><stop offset=".22" stop-color="${VIOLET}" stop-opacity=".88"/><stop offset=".4" stop-color="#c814b0" stop-opacity=".75"/><stop offset=".62" stop-color="${PINK}" stop-opacity="0"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${id})"/>`;

function backWide() {
  return piece('mt-wide mt-sky', '0 0 1600 1000', 'xMidYMax slice', `${sunburst(800, 850, 36)}${dusk('mt-dw', 1600, 1000)}
${halftone(130, 430, 330, VIOLET, 24)}${halftone(1500, 420, 300, YELLOW, 22)}${halftone(820, 1010, 300, VIOLET, 22)}${halftone(1050, 60, 190, CYAN, 18)}
<g>${stripes([[-80, 640], [380, 180], [900, 640], [1520, 190]], [CYAN, ACID, YELLOW, PINK, VIOLET], 25, [.97, .93, 1, .95, .98])}</g>
<g>${stripes([[1680, 700], [1180, 760], [760, 420], [120, 190]], [INK, VIOLET, CYAN, ACID], 17, [.94, .88, .98, .91])}</g>
${target(300, 300, 74, [CYAN, VIOLET, INK])}${target(1290, 250, 92, [VIOLET, CYAN, ACID])}${target(96, 640, 46, [YELLOW, VIOLET])}${target(1140, 520, 40, [ACID, INK])}${target(470, 690, 52, [VIOLET, CYAN])}${target(1500, 640, 66, [INK, CYAN, VIOLET])}
${ring(300, 300, 100, '#fff', 12, '5 18')}${ring(1290, 250, 122, YELLOW, 14, '6 20')}${ring(1290, 250, 146, '#fff', 4)}
${splat(405, 505, 58, CYAN, 41, false)}${splat(1200, 690, 70, VIOLET, 47)}${splat(690, 90, 34, ACID, 53, false)}
${star(420, 170, 40, YELLOW, 10)}${star(196, 190, 22, '#fff', -8)}${star(1140, 130, 30, CYAN, 14)}${star(1420, 380, 44, '#fff', -12)}${star(372, 610, 34, INK, 6)}${star(1240, 420, 26, YELLOW)}${star(940, 66, 18, '#fff', 12)}${star(580, 820, 30, YELLOW, -10)}${star(1060, 780, 38, CYAN, 8)}
${bird(450, 300, 1.3, -20)}${bird(1180, 360, 1.1, -10)}${bird(1130, 310, .7, -26)}${butterfly(250, 520, 1.3, -14, CYAN, ACID)}${butterfly(1390, 160, 1, 20, ACID, CYAN)}`);
}
function backTall() {
  return piece('mt-tall mt-sky', '0 0 400 860', 'xMidYMax slice', `${sunburst(200, 700, 28)}${dusk('mt-dt', 400, 860)}
${halftone(400, 560, 180, VIOLET, 14)}${halftone(70, 30, 120, CYAN, 12)}
<g>${stripes([[-40, 470], [90, 640], [270, 430], [420, 540]], [CYAN, ACID, YELLOW, PINK, VIOLET], 13, [.95, .9, .98, .93, .96])}</g>
<g>${stripes([[430, 120], [300, -10], [150, 100], [-20, 40]], [INK, VIOLET, CYAN, ACID], 8, [.92, .86, .96, .9])}</g>
${target(2, 610, 46, [CYAN, VIOLET, INK])}${target(390, 470, 38, [ACID, VIOLET])}${ring(2, 610, 62, '#fff', 7, '3 11')}
${splat(264, 566, 30, CYAN, 41, false)}
${star(204, 30, 13, YELLOW, 12)}${star(386, 380, 16, CYAN)}${star(20, 190, 12, '#fff', 8)}
${butterfly(318, 525, .6, 16, CYAN, ACID)}`);
}

// ---------- the desktop poster ----------
/** Bottom left corner: rays, skyline, speaker stack and headphones */
function bottomLeft() {
  return piece('mt-wide mt-bl', '0 0 600 640', 'xMinYMax meet', `<defs>${grad('mt-l1', PINK, VIOLET)}${grad('mt-l2', YELLOW, ORANGE)}${grad('mt-l3', CYAN, VIOLET)}${grad('mt-l4', ACID, '#00a651')}</defs>
${halftone(70, 250, 130, CYAN)}
${swirl(-20, 600, -96, 560, 30, 420, 66, 'url(#mt-l3)')}${swirl(10, 610, -62, 520, -26, -430, 46, 'url(#mt-l3)')}${swirl(0, 620, -30, 520, -22, 400, 34, 'url(#mt-l4)')}${swirl(-10, 380, -70, 250, 60, 400, 26, ACID)}
${target(232, 236, 62, [PINK, ORANGE, YELLOW], 'mt-pulse')}${target(58, 176, 34, [CYAN, VIOLET])}${target(306, 340, 24, [LIME, CYAN], 'mt-pulse mt-late')}${ring(232, 236, 84, INK, 3)}${ring(232, 236, 97, '#fff', 8, '3 11')}
${splat(300, 520, 62, 'url(#mt-l2)', 5)}${splat(66, 330, 30, CYAN, 9, false)}
<g transform="translate(0 640)">${skyline(16, 250, 11)}</g>
<g transform="translate(132 628) scale(.9)">${stack()}</g>
${swirl(230, 656, -34, 330, -40, -420, 40, 'url(#mt-l1)')}
${at(330, 540, .94, -14, headphones(PINK))}
${cable('M274 566C250 650 372 668 432 626C494 582 524 546 508 512C494 484 456 496 462 522C467 540 488 538 487 525')}
${star(216, 204, 17, INK, 8)}${star(362, 438, 24, PINK, -12)}${star(330, 404, 11, CYAN, 10)}${star(36, 420, 14, ORANGE)}
${butterfly(372, 318, 1, -16, 'url(#mt-l1)', ORANGE)}${bird(150, 118, .9, -18)}${bird(206, 88, .62, -8)}${bird(116, 68, .48, -26)}
${swirl(430, 648, -8, 200, -50, -380, 24, CYAN)}`);
}
/** Bottom right corner: the rainbow sweeping up, rings and the guitar */
function bottomRight() {
  return piece('mt-wide mt-br', '0 0 640 680', 'xMaxYMax meet', `<defs>${grad('mt-r1', ORANGE, PINK)}${grad('mt-r2', ACID, CYAN)}${grad('mt-r3', VIOLET, PINK)}</defs>
${halftone(575, 250, 170, VIOLET)}
<g class="mt-drift">${stripes([[20, 720], [300, 660], [620, 560], [520, 150]], RAINBOW, 17, [.93, 1, .84, .97, .88, .8])}</g>
${swirl(660, 660, -126, 520, -20, -430, 58, 'url(#mt-r3)')}${swirl(650, 540, -158, 380, 70, 420, 36, 'url(#mt-r2)')}${swirl(600, 690, -168, 380, 40, 400, 28, 'url(#mt-r1)')}${swirl(650, 300, -120, 230, -60, -380, 26, YELLOW)}
${target(520, 420, 96, [CYAN, VIOLET, PINK], 'mt-pulse mt-late')}${ring(520, 420, 122, INK, 3)}${ring(520, 420, 137, YELLOW, 10, '4 13')}${target(286, 572, 38, [PINK, ORANGE], 'mt-pulse')}${target(604, 170, 30, [YELLOW, ORANGE])}
${splat(352, 640, 46, 'url(#mt-r2)', 21, false)}${splat(560, 610, 46, VIOLET, 33)}
${at(430, 500, .98, 27, guitar())}
${star(322, 402, 30, YELLOW, 12)}${star(372, 362, 13, VIOLET, -6)}${star(286, 452, 11, PINK, 20)}${star(598, 334, 18, INK, -14)}
${butterfly(360, 250, .86, 18, 'url(#mt-r2)', VIOLET)}${leaf(596, 540, .9, -54, LIME)}${leaf(610, 564, .8, -8, ACID)}${leaf(585, 588, .7, 36, LIME)}`);
}
/** The middle of the bottom edge: low flourishes that join the two corners without crowding the list */
function floor() {
  return piece('mt-wide mt-floor', '0 0 600 200', 'xMidYMax meet', `<defs>${grad('mt-f1', CYAN, VIOLET)}${grad('mt-f2', PINK, ORANGE)}</defs>
${halftone(300, 205, 140, VIOLET)}
<g class="mt-drift">${stripes([[20, 250], [180, 120], [380, 250], [520, 120]], [CYAN, ACID, YELLOW, ORANGE, PINK], 8, [.92, 1, .86, .97, .9])}</g>
${swirl(300, 214, -112, 210, -40, -420, 24, 'url(#mt-f1)')}${swirl(304, 214, -70, 190, 36, 420, 20, 'url(#mt-f2)')}${swirl(292, 214, -150, 170, 20, 400, 13, VIOLET)}
${target(196, 172, 22, [PINK, VIOLET], 'mt-pulse')}${target(408, 160, 15, [LIME, CYAN], 'mt-pulse mt-late')}
${star(250, 108, 10, ORANGE, 8)}${star(372, 92, 7, INK, -10)}${star(440, 128, 9, VIOLET)}${butterfly(316, 82, .42, 12, 'url(#mt-f2)', ORANGE)}`);
}
/** Top right corner: burst, rings and birds flying out of it */
function topRight() {
  return piece('mt-wide mt-tr', '0 0 520 400', 'xMaxYMin meet', `<defs>${grad('mt-t1', PINK, ORANGE)}${grad('mt-t2', CYAN, VIOLET)}</defs>
${rays(520, 0, 350, VIOLET, 40)}${halftone(420, 40, 140, YELLOW)}
${swirl(540, 40, 166, 340, -44, -420, 42, 'url(#mt-t1)')}${swirl(540, 0, 134, 330, 16, 400, 28, 'url(#mt-t2)')}${swirl(440, -20, 116, 180, 60, 390, 16, LIME)}
${target(520, 0, 118, [VIOLET, CYAN, LIME, YELLOW], 'mt-pulse')}${ring(520, 0, 148, INK, 3)}${ring(520, 0, 166, '#fff', 11, '4 14')}
${target(318, 70, 22, [PINK, VIOLET], 'mt-pulse mt-late')}
${star(360, 190, 19, ORANGE, 10)}${star(470, 232, 12, INK)}${star(288, 34, 10, CYAN, 14)}
${bird(300, 170, .84, -22)}${bird(250, 122, .6, -10)}${bird(330, 232, .48, -30)}`);
}
/** Top left corner: quieter, so the picture leans towards the bottom */
function topLeft() {
  return piece('mt-wide mt-tl', '0 0 400 300', 'xMinYMin meet', `${halftone(0, 0, 190, VIOLET, 14)}
<g class="mt-drift mt-late">${stripes([[-30, 150], [70, 140], [110, 80], [130, -30]], [CYAN, ACID, YELLOW, ORANGE, PINK], 9, [.86, .72, .8, .66, .74])}</g>
${target(176, 112, 18, [PINK, ORANGE], 'mt-pulse')}${star(128, 172, 15, VIOLET, -8)}${star(212, 56, 9, INK, 12)}${bird(62, 214, .56, 14)}`);
}

// ---------- the phone arrangement ----------
/** Along the bottom of a portrait screen */
function phoneBottom() {
  return piece('mt-tall mt-pb', '0 0 400 420', 'xMidYMax slice', `<defs>${grad('mt-p1', PINK, VIOLET)}${grad('mt-p2', ACID, CYAN)}${grad('mt-p3', YELLOW, ORANGE)}</defs>
${halftone(372, 190, 120, VIOLET, 12)}
${swirl(-14, 390, -98, 340, 40, 420, 40, 'url(#mt-p1)')}${swirl(414, 400, -108, 360, -24, -420, 34, 'url(#mt-p2)')}${swirl(0, 410, -44, 300, -34, 410, 22, CYAN)}
<g class="mt-drift">${stripes([[-30, 440], [130, 400], [330, 380], [350, 190]], RAINBOW, 11, [.93, 1, .83, .97, .88, .8])}</g>
${target(322, 290, 54, [CYAN, VIOLET, PINK], 'mt-pulse mt-late')}${ring(322, 290, 69, INK, 2)}${ring(322, 290, 78, YELLOW, 7, '3 9')}${target(190, 270, 24, [PINK, ORANGE], 'mt-pulse')}
${splat(196, 372, 34, 'url(#mt-p3)', 5)}
<g transform="translate(0 420)">${skyline(10, 130, 17)}</g>
<g transform="translate(78 414) scale(.54)">${stack()}</g>
${at(284, 326, .55, 28, guitar())}
${at(176, 362, .5, -14, headphones(PINK))}
${cable('M150 392C150 430 222 428 238 398C250 374 222 362 216 380C213 390 223 394 227 388')}
${star(150, 232, 15, YELLOW, 10)}${star(226, 318, 10, VIOLET)}${star(372, 196, 11, INK, -12)}
${butterfly(212, 210, .52, -14, 'url(#mt-p1)', ORANGE)}${bird(56, 148, .52, -18)}${bird(88, 122, .36, -8)}`);
}
/** The header corner of a portrait screen */
function phoneTop() {
  return piece('mt-tall mt-pt', '0 0 200 160', 'xMaxYMin meet', `
<g class="mt-drift mt-late">${stripes([[10, -20], [70, 40], [130, 20], [220, 110]], [YELLOW, ORANGE, PINK], 7, [.7, .82, .62])}</g>
${swirl(214, 20, 158, 150, -40, -410, 18, VIOLET)}${target(200, 0, 56, [VIOLET, CYAN, LIME], 'mt-pulse')}${ring(200, 0, 68, INK, 2)}
${star(112, 22, 8, ORANGE, 10)}${star(154, 92, 6, INK)}${bird(84, 30, .34, -18)}`);
}

export function buildMetroScene(): HTMLElement {
  const scene = document.createElement('div');
  scene.className = 'mt-scene';
  scene.setAttribute('aria-hidden', 'true');
  scene.innerHTML = backWide() + backTall() + topLeft() + topRight() + floor() + bottomLeft() + bottomRight() + phoneTop() + phoneBottom();
  return scene;
}

let scene: HTMLElement | null = null;
export function initMetroTheme() {
  const check = () => {
    if (currentTheme().id !== 'metro') { scene?.remove(); scene = null; return; }
    if (scene?.isConnected) return;
    scene = buildMetroScene();
    document.body.prepend(scene);
  };
  window.addEventListener('bts-theme', check);
  check();
}
