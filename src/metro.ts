// "Frutiger Metro": the vector-art look of 2007 music posters. One colour family (orange and black) with a little coral
// and cream: broad tone-on-tone rays, halftone screens, thin vines with spiral curls, packed concentric rings, outline
// stars, ink splatter, a city skyline, a coral stave flowing out of a guitar, speakers and headphones. All drawn here.
// The art is a backdrop and a few corner pieces behind the app (no clicks, hidden from screen readers), removed when
// another theme is picked. metro.css picks the desktop or phone pieces, moves a few corner shapes gently (the busy
// backdrop stays still, so nothing large repaints), and hides them all in a song.
import './metro.css';
import { currentTheme } from './themes';

/** The whole palette, also handed to metro.css as --mt-* variables. A green version is a change here
 *  (and to this theme's score colours in themes.ts). */
export const PALETTE = {
  cream: '#ffe6bd', light: '#ffc04d', amber: '#ffab2e', main: '#ff8a00', deep: '#f26a00', rust: '#b85a00', brown: '#4a2206',
  coral: '#ff4a2e', ink: '#0c0602', panel: '#1c0f06', raised: '#2e1a0a', page: '#170c05', line: '#6b3c12', muted: '#dcb98c',
};
const { cream: CREAM, light: LIGHT, amber: AMBER, main: MAIN, deep: DEEP, rust: RUST, brown: BROWN, coral: CORAL, ink: INK } = PALETTE;

/** Same picture every time: a small seeded random */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
const n = (v: number) => +v.toFixed(1);
type Pt = [number, number];
const poly = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('');
/** A circle as path data, so hundreds of dots can share one element */
const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0`;
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"/>`;
const ring = (x: number, y: number, r: number, color: string, w: number, dash = '') =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const at = (x: number, y: number, k: number, rot: number, html: string) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${k})">${html}</g>`;
const group = (cls: string, html: string) => `<g class="${cls}">${html}</g>`;

// ---------- thin vines with spiral curls ----------
/** A tapered tendril: it starts wide, bends by `bend` degrees and winds up into a curl of `curl` degrees */
function tendril(x: number, y: number, heading: number, len: number, bend: number, curl: number, w: number) {
  const steps = 90, left: Pt[] = [], right: Pt[] = [], spine: { p: Pt; a: number }[] = [];
  let px = x, py = y;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, deg = heading + bend * t + curl * t ** 3, a = deg * Math.PI / 180;
    const half = (w / 2) * (1 - t) ** .7 + .7;
    spine.push({ p: [px, py], a: deg });
    left.push([px - Math.sin(a) * half, py + Math.cos(a) * half]);
    right.push([px + Math.sin(a) * half, py - Math.cos(a) * half]);
    // shorter steps towards the end keep the curl tight
    const step = (len / steps) * (1.35 - .7 * t);
    px += Math.cos(a) * step; py += Math.sin(a) * step;
  }
  return { d: `${poly([...left, ...right.reverse()])}Z`, end: [px, py] as Pt, tip: w * .2 + 1.6, spine };
}
/** A main stem with smaller curls peeling off it, left and right in turn */
function vine(x: number, y: number, heading: number, len: number, bend: number, curl: number, w: number, color = INK, curls = 3) {
  const main = tendril(x, y, heading, len, bend, curl, w);
  let s = `<path d="${main.d}"/>${dot(...main.end, main.tip, color)}`;
  for (let i = 0; i < curls; i++) {
    const from = main.spine[Math.round(14 + (i * 46) / Math.max(1, curls))], side = i % 2 ? 1 : -1;
    const t = tendril(from.p[0], from.p[1], from.a + side * 24, len * (.36 - i * .04), side * 80, side * 430, w * .5);
    s += `<path d="${t.d}"/>${dot(...t.end, t.tip, color)}`;
  }
  return `<g fill="${color}">${s}</g>`;
}
function flower(x: number, y: number, r: number, fill = INK, eye = AMBER) {
  let d = '';
  for (let i = 0; i < 5; i++) { const a = (i * 72 - 90) * Math.PI / 180; d += circle(x + Math.cos(a) * r * .62, y + Math.sin(a) * r * .62, r * .46); }
  return `<path d="${d}" fill="${fill}"/>${dot(x, y, r * .34, fill)}${dot(x, y, r * .22, eye)}`;
}
const leaf = (x: number, y: number, k: number, rot: number, fill = INK) => at(x, y, k, rot, `<path d="M0 0C9-15 30-17 46 0C30 17 9 15 0 0Z" fill="${fill}"/>`);

// ---------- rings, dots, stars, ink ----------
/** Many concentric rings, dark and light in turn, like the cone of a speaker */
function target(x: number, y: number, r: number, light: string, dark = INK, bands = 7) {
  let s = dot(x, y, r + 3, light);
  for (let i = 0; i < bands; i++) s += dot(x, y, r * (1 - (i / bands) * .9), i % 2 ? light : dark);
  return s;
}
/** Rings packed against each other: [x, y, radius, light colour, bands] */
const cluster = (list: [number, number, number, string, number?][]) => list.map(([x, y, r, light, bands]) => target(x, y, r, light, INK, bands ?? (r > 45 ? 7 : 5))).join('');
/** Halftone: a dot grid that fades out from its centre */
function halftone(x: number, y: number, reach: number, color: string, gap = 13, inside?: (dx: number, dy: number) => boolean) {
  let d = '';
  for (let row = 0, dy = -reach; dy <= reach; dy += gap * .87, row++) {
    for (let dx = -reach + (row % 2 ? gap / 2 : 0); dx <= reach; dx += gap) {
      const q = 1 - Math.hypot(dx, dy) / reach;
      if (q > .1 && (!inside || inside(dx, dy))) d += circle(x + dx, y + dy, gap * .5 * Math.min(1, q * 1.3));
    }
  }
  return `<path d="${d}" fill="${color}"/>`;
}
function starPoints(x: number, y: number, r: number, rot: number) {
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * 36 - 90 + rot) * Math.PI / 180, q = i % 2 ? r * .45 : r;
    pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
  }
  return pts;
}
/** An outline star, optionally filled */
const star = (x: number, y: number, r: number, rot = 0, fill = 'none', line = INK) =>
  `<path d="${poly(starPoints(x, y, r, rot))}Z" fill="${fill}" stroke="${line}" stroke-width="${n(r * .17)}" stroke-linejoin="miter"/>`;
const stars = (x: number, y: number, k: number, fill = AMBER) =>
  star(x, y, 46 * k, -8, fill) + star(x - 54 * k, y - 26 * k, 24 * k, 12, fill) + star(x - 30 * k, y - 68 * k, 14 * k, -4, fill) + star(x + 50 * k, y - 34 * k, 18 * k, 18);
/** A big star made only of halftone dots */
function dotStar(x: number, y: number, r: number, color: string) {
  const pts = starPoints(0, 0, r, -10);
  const inside = (px: number, py: number) => pts.reduce((hit, [ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    return (ay > py) !== (by > py) && px < ((bx - ax) * (py - ay)) / (by - ay) + ax ? !hit : hit;
  }, false);
  return halftone(x, y, r * 1.7, color, r / 13, inside);
}
/** Ink splatter: a ragged blot with a spray of fine droplets around it */
function splat(x: number, y: number, r: number, color: string, seed: number) {
  const rand = rng(seed), count = 30, pts: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, q = r * (i % 2 ? .6 + rand() * .2 : .8 + rand() * .65);
    pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
  }
  const mid = (i: number): Pt => [(pts[i][0] + pts[(i + 1) % count][0]) / 2, (pts[i][1] + pts[(i + 1) % count][1]) / 2];
  let d = `M${mid(count - 1).map(n).join(' ')}`;
  for (let i = 0; i < count; i++) d += `Q${pts[i].map(n).join(' ')} ${mid(i).map(n).join(' ')}`;
  d += 'Z';
  for (let i = 0; i < 70; i++) { const a = rand() * 7, q = r * (1.2 + rand() ** 2 * 1.9); d += circle(x + Math.cos(a) * q, y + Math.sin(a) * q, r * (.015 + rand() ** 3 * .13)); }
  return `<path d="${d}" fill="${color}"/>`;
}
/** Parallel slanted bars with round ends: [x, y, length, width, colour] */
const bars = (list: [number, number, number, number, string][], angle = -34) => list.map(([x, y, len, w, color]) =>
  `<path d="M${x} ${y}l${n(Math.cos(angle * Math.PI / 180) * len)} ${n(Math.sin(angle * Math.PI / 180) * len)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`).join('');
/** A small bird sitting; the origin is its feet */
const bird = (x: number, y: number, k: number) => at(x, y, k, 0,
  `<path d="M-6-10C-16-10-24-18-24-24L-46-40L-42-43L-18-33C-12-40 2-42 8-38C8-50 24-52 27-42L38-39L27-35C28-22 18-10 4-10Z" fill="${INK}"/><path d="M-4-11V0M6-11V0M-9 0H1M2 0H12" stroke="${INK}" stroke-width="2.500" fill="none"/>${dot(19, -43, 2.2, AMBER)}`);

// ---------- the music: black silhouettes with a thin cream edge ----------
const EDGE = `stroke="${CREAM}" stroke-width="6" stroke-linejoin="round" paint-order="stroke"`;

/** A plain double-cutaway electric guitar; the origin is the middle of the body, the neck points up.
 *  Two flat echoes of its shape stand behind it. */
function guitar() {
  const body = 'M-13-84C-22-74-32-74-42-98C-50-116-72-106-70-80C-68-54-52-40-55-20C-58 0-88 14-88 54C-88 96-48 114 0 114C50 114 90 94 88 50C86 16 60 6 56-14C52-34 72-52 68-74C64-94 44-92 38-76C30-60 20-72 13-84Z';
  const head = 'M-11-286C-12-300-30-318-24-348C-20-372 6-380 18-366C26-354 16-340 18-322C20-304 12-296 11-286Z';
  const neck = 'M-12-290H12L15-40H-15Z';
  const shape = `${body} ${head} ${neck}`;
  let frets = '';
  for (let y = -272, gap = 21; y < -84; y += gap, gap *= .945) frets += `M-13 ${n(y)}H13`;
  const pegs = [-352, -330, -308].map((y) => [-1, 1].map((side) => `<path d="M${side * 12} ${y}H${side * 30}" stroke="${INK}" stroke-width="5"/><ellipse cx="${side * 32}" cy="${y}" rx="6" ry="8" fill="${INK}"/>`).join('')).join('');
  return `<path d="${shape}" transform="translate(-40 10)" fill="${MAIN}" stroke="${MAIN}" stroke-width="14"/><path d="${shape}" transform="translate(-21 5)" fill="${BROWN}"/>
<g fill="${INK}"><path d="${shape}" ${EDGE}/>${pegs}<path d="${body}"/><path d="${neck}"/><path d="${head}"/></g>
<path d="M-32-46C-8-52 22-50 34-36C44-22 26-6 34 16C42 38 66 40 62 62C58 84 30 88 10 80C-12 70-34 70-36 40Z" fill="${DEEP}"/>
<path d="${frets}" stroke="${AMBER}" stroke-width="2"/><g fill="${CREAM}"><rect x="-27" y="-30" width="54" height="17" rx="6"/><rect x="-27" y="14" width="54" height="17" rx="6"/><rect x="-25" y="52" width="50" height="13" rx="3"/><circle cx="48" cy="54" r="7"/><circle cx="62" cy="34" r="7"/></g>
<g fill="${INK}">${[-18, -11, -4, 4, 11, 18].map((x) => `<circle cx="${x}" cy="-21.500" r="2.400"/><circle cx="${x}" cy="22.500" r="2.400"/>`).join('')}</g>
<path d="${[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].map((x) => `M${x} -292V58`).join('')}" stroke="${CREAM}" stroke-width=".9"/>`;
}
/** A speaker cone seen head on */
const cone = (x: number, y: number, r: number) => dot(x, y, r, INK) + ring(x, y, r * .9, MAIN, r * .07) + [.74, .64, .55, .46].map((k) => ring(x, y, r * k, RUST, r * .025)).join('')
  + dot(x, y, r * .34, AMBER) + dot(x, y, r * .27, INK) + dot(x - r * .08, y - r * .09, r * .07, CREAM);
/** A tall speaker cabinet with two cones; the origin is the bottom middle */
const cabinet = () => `<path d="M-84 0V-290L-70-310H84V-16L70 0Z" fill="${INK}" ${EDGE}/><path d="M70 0V-290L84-310V-16Z" fill="${BROWN}"/><path d="M-84-290H70L84-310H-70Z" fill="${RUST}"/>
${cone(-7, -212, 56)}${cone(-7, -82, 66)}`;
/** Over-ear headphones; the origin is the middle */
function headphones() {
  const cup = (side: number) => `<g transform="scale(${side} 1)"><rect x="50" y="-14" width="40" height="92" rx="20" fill="${INK}" ${EDGE}/><rect x="36" y="-2" width="24" height="68" rx="11" fill="${INK}" stroke="${CREAM}" stroke-width="3"/>
<ellipse cx="72" cy="32" rx="9" ry="24" fill="${MAIN}"/></g>`;
  const band = 'M-70 0C-78-118 78-118 70 0';
  return `<path d="${band}" fill="none" stroke="${CREAM}" stroke-width="24" stroke-linecap="round"/><path d="${band}" fill="none" stroke="${INK}" stroke-width="17"/><path d="M-44-70C-24-88 24-88 44-70" fill="none" stroke="${AMBER}" stroke-width="3" stroke-linecap="round"/>${cup(-1)}${cup(1)}`;
}
/** A five-line stave along one curve, with notes riding on it */
function stave(c: [Pt, Pt, Pt, Pt], gap: number, notes: [number, number][], color = CORAL) {
  const point = (t: number): Pt => {
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * c[0][k] + 3 * u * u * t * c[1][k] + 3 * u * t * t * c[2][k] + t * t * t * c[3][k]) as Pt;
  };
  const on = (t: number, line: number): Pt => {
    const p = point(t), q = point(t + .002), a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    // the lines start together, where they leave the guitar, and spread as they go
    const off = (line - 2) * gap * Math.min(1, .15 + t * 2.2);
    return [p[0] - Math.sin(a) * off, p[1] + Math.cos(a) * off];
  };
  const lines = [0, 1, 2, 3, 4].map((line) => poly(Array.from({ length: 49 }, (_, i) => on(i / 48, line)))).join('');
  const marks = notes.map(([t, line], i) => {
    const [x, y] = on(t, line), k = gap / 9;
    const head = (hx: number) => `<ellipse cx="${hx}" cy="0" rx="8" ry="6" transform="rotate(-20 ${hx} 0)"/><path d="M${hx + 7} -1V-32" stroke="${color}" stroke-width="3"/>`;
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(k)})" fill="${color}">${head(0)}${i % 2 ? `${head(24)}<path d="M5.500-32H32.500V-25H5.500Z"/>` : `<path d="M7-32Q22-25 19-10Q18-20 7-22Z"/>`}</g>`;
  }).join('');
  return `<path d="${lines}" fill="none" stroke="${color}" stroke-width="2.200"/>${marks}`;
}
/** City skyline standing on y=0, with rows of lit windows */
function skyline(x: number, width: number, seed: number, scale = 1, color = INK, lit = true) {
  const r = rng(seed);
  let s = '', windows = '';
  for (let cx = x; cx < x + width;) {
    const w = Math.floor((30 + r() * 52) * scale), h = Math.floor((70 + r() ** 1.5 * 230) * scale), roof = Math.floor(r() * 4);
    s += `M${cx} 0V${-h}`;
    if (roof === 0) s += `H${n(cx + w * .45)}V${n(-h - 36 * scale)}H${n(cx + w * .52)}V${-h}H${cx + w}`;
    else if (roof === 1) s += `L${n(cx + w / 2)} ${n(-h - w * .34)}L${cx + w} ${-h}`;
    else if (roof === 2) s += `H${n(cx + w * .18)}V${n(-h - 16 * scale)}H${n(cx + w * .82)}V${-h}H${cx + w}`;
    else s += `L${cx + w} ${n(-h - 18 * scale)}`;
    s += 'V0Z';
    if (lit) {
      const strip = r() > .72, stepX = 9 * scale, stepY = 11 * scale;
      for (let wy = -h + 10 * scale; wy < -8; wy += stepY) {
        for (let wx = cx + 5 * scale; wx < cx + w - 6 * scale; wx += stepX) if (r() > (strip ? .15 : .45)) windows += `M${n(wx)} ${n(wy)}h${n((strip ? 2.4 : 4.5) * scale)}v${n((strip ? 9 : 5) * scale)}h${n(-(strip ? 2.4 : 4.5) * scale)}Z`;
      }
    }
    cx += w + 3;
  }
  return `<path d="${s}" fill="${color}"/>${windows ? `<path d="${windows}" fill="${AMBER}"/>` : ''}`;
}

const piece = (cls: string, box: string, fit: string, html: string) => `<svg class="${cls}" viewBox="${box}" preserveAspectRatio="${fit}" xmlns="http://www.w3.org/2000/svg">${html}</svg>`;

// ---------- the backdrop: tone on tone, broad soft rays, halftone screens and the city ----------
/** A few broad rays; three nested wedges each, so their edges are soft */
function rays(x: number, y: number, count: number) {
  let s = '';
  for (let i = 0; i < count; i++) {
    const mid = (i / count) * Math.PI * 2 - .2, half = Math.PI / count * .56;
    for (const k of [1.16, 1, .84]) {
      const a = mid - half * k, b = mid + half * k;
      s += `<path d="M${x} ${y}L${n(x + Math.cos(a) * 2400)} ${n(y + Math.sin(a) * 2400)}L${n(x + Math.cos(b) * 2400)} ${n(y + Math.sin(b) * 2400)}Z" fill="${i % 3 ? LIGHT : CREAM}" opacity=".2"/>`;
    }
  }
  return s;
}
/** The ground colour, rays, a fine dot screen over everything and a dark upper corner */
function ground(id: string, w: number, h: number, x: number, y: number) {
  return `<defs><linearGradient id="${id}g" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="${DEEP}"/><stop offset=".4" stop-color="${MAIN}"/><stop offset="1" stop-color="${AMBER}"/></linearGradient>
<radialGradient id="${id}d" cx="0" cy="0" r=".75"><stop offset="0" stop-color="${BROWN}"/><stop offset=".45" stop-color="${BROWN}" stop-opacity=".75"/><stop offset="1" stop-color="${RUST}" stop-opacity="0"/></radialGradient>
<pattern id="${id}p" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.500" fill="${BROWN}"/></pattern></defs>
<rect width="${w}" height="${h}" fill="url(#${id}g)"/>${rays(x, y, 11)}<rect width="${w}" height="${h}" fill="url(#${id}d)"/><rect width="${w}" height="${h}" fill="url(#${id}p)" opacity=".3"/>`;
}

function backWide() {
  return piece('mt-wide mt-sky', '0 0 1600 1000', 'xMidYMax slice', `${ground('mt-w', 1600, 1000, 800, 820)}
${halftone(60, 60, 430, INK, 17)}${halftone(1570, 560, 420, RUST, 21)}${halftone(360, 560, 260, BROWN, 14)}${halftone(1180, 110, 250, BROWN, 15)}
<g fill="none" stroke="${DEEP}" opacity=".65">${ring(1330, 760, 330, DEEP, 46)}${ring(1330, 760, 250, DEEP, 26)}${ring(230, 420, 190, DEEP, 30)}</g>
${dotStar(1255, 215, 180, INK)}
${bars([[970, 830, 520, 22, RUST], [1040, 860, 470, 12, BROWN], [1120, 876, 560, 30, RUST], [40, 420, 330, 16, RUST], [100, 450, 260, 9, BROWN]])}
${splat(1010, 610, 46, DEEP, 3)}${splat(420, 250, 40, CREAM, 8)}
<g transform="translate(0 1000)">${skyline(300, 1040, 23, 1.15, RUST, false)}</g>
<g transform="translate(0 1004)">${skyline(390, 850, 41, .95)}</g>
${vine(470, 700, -100, 300, 70, 420, 6, CREAM, 2)}${vine(1010, 800, -82, 440, 60, 450, 10, INK, 3)}
${stars(1090, 650, .9, LIGHT)}${stars(440, 180, .6)}
`);
}
function backTall() {
  return piece('mt-tall mt-sky', '0 0 400 860', 'xMidYMax slice', `${ground('mt-t', 400, 860, 200, 700)}
${halftone(0, 30, 250, INK, 11)}${halftone(420, 560, 210, RUST, 12)}${halftone(10, 560, 140, BROWN, 9)}
${ring(330, 620, 150, DEEP, 24)}${ring(330, 620, 105, DEEP, 12)}
${dotStar(150, 40, 70, INK)}
${bars([[210, 600, 260, 12, RUST], [250, 616, 240, 7, BROWN], [-30, 180, 150, 9, RUST]])}
${splat(40, 500, 22, CREAM, 8)}${splat(330, 500, 26, DEEP, 3)}
<g transform="translate(0 860)">${skyline(-10, 430, 23, .72, RUST, false)}</g>
<g transform="translate(0 864)">${skyline(0, 400, 41, .56)}</g>
`);
}

// ---------- the desktop poster ----------
/** Bottom left corner: rings, the guitar with headphones, and the stave that leaves its neck */
function bottomLeft() {
  return piece('mt-wide mt-bl', '0 0 600 640', 'xMinYMax meet', `
${vine(20, 640, -96, 540, 20, 440, 10, INK, 4)}${vine(60, 650, -60, 400, -60, -430, 7, CREAM, 2)}
${group('mt-pulse', cluster([[60, 440, 92, MAIN]]))}${cluster([[10, 330, 40, AMBER], [140, 360, 34, CREAM]])}${group('mt-pulse mt-late', cluster([[46, 586, 70, AMBER], [140, 556, 36, MAIN]]))}
${ring(60, 440, 112, INK, 3)}${ring(60, 440, 126, CREAM, 7, '2 12')}
${splat(330, 580, 48, INK, 5)}
${vine(410, 650, -86, 330, 40, 470, 8, INK, 3)}
${group('mt-drift', stave([[388, 292], [530, 170], [600, 540], [880, 500]], 11, [[.24, 1], [.4, 4], [.55, 0], [.7, 3], [.86, 1]]))}
${at(226, 532, .84, 34, guitar())}
${at(372, 578, .78, -16, headphones())}
${flower(330, 262, 17)}${flower(352, 296, 9)}${flower(96, 250, 13, CREAM, DEEP)}${leaf(340, 420, .8, -20)}${leaf(352, 438, .7, 26)}
${stars(470, 612, .62)}`);
}
/** Bottom right corner: speakers buried in rings, with vines, a bird and stars */
function bottomRight() {
  return piece('mt-wide mt-br', '0 0 640 680', 'xMaxYMax meet', `
${vine(420, 690, -118, 560, -40, -430, 11, INK, 4)}${vine(600, 420, -110, 300, 40, 420, 7, CREAM, 2)}
${cluster([[372, 560, 56, AMBER], [610, 366, 66, MAIN], [545, 300, 34, CREAM]])}
${at(494, 668, 1.04, 9, cabinet())}
${at(372, 682, .72, -13, cabinet())}
${group('mt-pulse', cluster([[586, 596, 104, MAIN, 9]]))}${cluster([[640, 484, 50, AMBER], [480, 650, 52, AMBER], [322, 646, 38, MAIN], [640, 680, 70, CREAM]])}${group('mt-pulse mt-late', cluster([[420, 666, 34, CREAM]]))}
${ring(586, 596, 124, INK, 3)}
<g>${ring(318, 420, 34, CORAL, 14)}${ring(268, 456, 16, CORAL, 8)}${ring(352, 368, 13, CORAL, 7)}<path d="M262 402c10-22 32-18 32-4c0 14-20 14-32 4Z" fill="${CORAL}"/></g>
${vine(250, 690, -84, 300, -30, -470, 8, INK, 3)}
${vine(330, 440, -178, 190, 14, 450, 7, INK, 2)}
${bird(254, 436, 1.35)}
${flower(316, 522, 15)}${flower(194, 470, 10, CREAM, DEEP)}${flower(590, 250, 15)}${leaf(600, 270, .8, 30)}
${stars(380, 494, .8)}${splat(560, 190, 26, INK, 14)}`);
}
/** Top right corner: a ring cluster spilling in, coral drops, vines and stars */
function topRight() {
  return piece('mt-wide mt-tr', '0 0 520 400', 'xMaxYMin meet', `
${splat(500, 34, 70, AMBER, 31)}
${vine(540, 70, 168, 420, -46, -450, 8, INK, 4)}${vine(530, 0, 120, 340, 40, 430, 6, CREAM, 2)}
${group('mt-pulse', cluster([[516, 4, 116, MAIN, 9]]))}${cluster([[398, 30, 46, AMBER], [502, 148, 40, CREAM], [350, 0, 24, MAIN], [444, 112, 22, AMBER]])}
${ring(516, 4, 138, INK, 3)}
${group('mt-drift', stars(330, 190, .72))}
${flower(268, 90, 12)}${flower(456, 232, 10, CREAM, DEEP)}`);
}
/** Top left corner: cream curls and thin black ones over the dark halftone */
function topLeft() {
  return piece('mt-wide mt-tl', '0 0 400 300', 'xMinYMin meet', `
${group('mt-drift mt-late', `${vine(-20, 190, -24, 380, -40, -440, 13, CREAM, 3)}${vine(-20, 80, 24, 300, 60, 440, 9, AMBER, 2)}`)}
${vine(-10, 260, -50, 250, 80, 460, 6, INK, 3)}
${group('mt-pulse', cluster([[0, 0, 74, AMBER]]))}${cluster([[86, 16, 30, CREAM], [30, 90, 24, MAIN]])}
${flower(208, 58, 15, CREAM, DEEP)}${flower(238, 80, 8)}${leaf(150, 190, .8, -30)}${stars(150, 246, .42)}`);
}

// ---------- the phone arrangement ----------
/** Along the bottom of a portrait screen */
function phoneBottom() {
  return piece('mt-tall mt-pb', '0 0 400 420', 'xMidYMax slice', `
${vine(20, 424, -92, 340, 30, 440, 7, INK, 4)}${vine(300, 424, -92, 340, -40, -440, 8, INK, 3)}${vine(60, 430, -52, 260, -60, -430, 5, CREAM, 2)}
${group('mt-pulse', cluster([[14, 318, 56, MAIN]]))}${cluster([[70, 256, 24, CREAM], [350, 270, 46, MAIN]])}
${at(336, 420, .72, 8, cabinet())}
${group('mt-drift', stave([[204, 152], [280, 60], [330, 250], [430, 200]], 6, [[.3, 1], [.52, 4], [.74, 0], [.9, 3]]))}
${splat(206, 356, 30, INK, 5)}
${at(120, 332, .6, 32, guitar())}
${at(230, 370, .52, -14, headphones())}
${group('mt-pulse mt-late', cluster([[390, 400, 58, AMBER, 7]]))}${cluster([[300, 412, 30, CREAM], [18, 408, 42, AMBER], [70, 428, 30, MAIN]])}
${ring(232, 232, 19, CORAL, 8)}${ring(262, 256, 8, CORAL, 5)}
${stars(300, 372, .46)}
${bird(372, 176, .46)}<path d="M350 180Q376 172 404 178" fill="none" stroke="${INK}" stroke-width="2.500"/>
${flower(184, 196, 10)}${flower(48, 196, 8, CREAM, DEEP)}${flower(262, 320, 8)}${leaf(206, 214, .5, 20)}`);
}
/** The header corner of a portrait screen */
function phoneTop() {
  return piece('mt-tall mt-pt', '0 0 200 160', 'xMaxYMin meet', `
${vine(214, 34, 166, 170, -40, -440, 4.5, INK, 3)}${vine(206, 0, 132, 130, 50, 420, 3.5, CREAM, 2)}
${group('mt-pulse', cluster([[198, 2, 52, MAIN, 7]]))}${cluster([[148, 6, 20, AMBER], [192, 68, 18, CREAM]])}
${star(116, 26, 9, -8, AMBER)}${star(98, 14, 5, 12, AMBER)}${flower(126, 66, 6)}`);
}

export function buildMetroScene(): HTMLElement {
  const scene = document.createElement('div');
  scene.className = 'mt-scene';
  scene.setAttribute('aria-hidden', 'true');
  scene.innerHTML = backWide() + backTall() + topLeft() + topRight() + bottomLeft() + bottomRight() + phoneTop() + phoneBottom();
  return scene;
}

// ---------- the variables metro.css uses ----------
const url = (w: number, opacity: number, html: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${w}"><g opacity="${opacity}">${html}</g></svg>`)}")`;
/** The quiet corner art behind the tab in a song */
function cssVars(): [string, string][] {
  return [
    ...Object.entries(PALETTE).map(([k, v]): [string, string] => [`--mt-${k}`, v]),
    ['--mt-corner-top', url(220, .22, `${halftone(220, 0, 190, RUST, 14)}${vine(226, 60, 164, 200, -50, -440, 5, MAIN, 3)}${ring(220, 0, 46, MAIN, 18)}${ring(220, 0, 80, AMBER, 9)}${ring(220, 0, 104, RUST, 6)}`)],
    ['--mt-corner-bottom', url(420, .34, `${halftone(340, 340, 180, RUST, 17)}${vine(300, 430, -112, 340, -50, -440, 8, MAIN, 4)}${vine(430, 330, -150, 300, 50, 430, 5, AMBER, 2)}${cluster([[372, 372, 70, RUST], [280, 404, 36, RUST], [412, 280, 30, RUST]])}${star(180, 372, 22, -8)}`)],
  ];
}

let scene: HTMLElement | null = null;
export function initMetroTheme() {
  const check = () => {
    const style = document.documentElement.style;
    if (currentTheme().id !== 'metro') {
      if (scene) for (const [k] of cssVars()) style.removeProperty(k);
      scene?.remove(); scene = null;
      return;
    }
    if (scene?.isConnected) return;
    for (const [k, v] of cssVars()) style.setProperty(k, v);
    scene = buildMetroScene();
    document.body.prepend(scene);
  };
  window.addEventListener('bts-theme', check);
  check();
}
