// Riff Ranch artwork: everything is drawn with canvas paths, no image files. The style is a lush early-iPhone farm game: soft light
// from the top left, thin outlines in a darker shade of the thing itself, textured ground, chunky plants, big-headed sleepy zombies.
// Things on tiles are drawn around the middle of their tile (0,0), y up the screen is negative. A tile is TW x TH.
// No ctx.filter in here: Safari doesn't have it.
import type { CropId } from './rules';

export const TW = 64, TH = 32;
type C = CanvasRenderingContext2D;
type Pt = [number, number];
export const INK = '#2c1a10';
const TAU = Math.PI * 2;
/** Tile coordinates (relative, may be fractions) and height to pixels */
const P = (x: number, y: number, z = 0): Pt => [(x - y) * TW / 2, (x + y) * TH / 2 - z];

// the same "random" details every time a thing is drawn
let seed = 1;
const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rr = (a: number, b: number) => a + R() * (b - a);
const reseed = (n: number) => { seed = (n * 7919 + 101) % 2147483646 + 1; for (let i = 0; i < 4; i++) R(); };

// ---------- shading ----------
const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const light = (s: string, k: number) => mix(s, '#fff6d0', k);
const dark = (s: string, k: number) => mix(s, '#1c0f1e', k);
const edgeOf = (fill: unknown) => (isHex(fill) ? dark(fill, .68) : INK);
type Fill = string | CanvasGradient;
function lin(c: C, x0: number, y0: number, x1: number, y1: number, ...s: string[]) { const g = c.createLinearGradient(x0, y0, x1, y1); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g; }
function rad(c: C, x: number, y: number, r: number, ...s: string[]) { const g = c.createRadialGradient(x - r * .35, y - r * .45, r * .05, x, y, r); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g; }

function shape(c: C, d: () => void, fill?: Fill | null, edge?: string | null, lw = 1.1) {
  c.beginPath(); d();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (edge) { c.strokeStyle = edge; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
}
function inside(c: C, d: () => void, f: () => void) { c.save(); c.beginPath(); d(); c.clip(); f(); c.restore(); }
/** A stroke through points; six numbers make a curve */
function st(c: C, p: number[], col: string, lw: number) {
  c.beginPath(); c.moveTo(p[0], p[1]);
  if (p.length === 6) c.quadraticCurveTo(p[2], p[3], p[4], p[5]); else for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
}
/** A plain colour becomes light at the top left and dark at the bottom right, with an outline in its own dark shade */
function poly(c: C, pts: Pt[], fill?: Fill, stroke: string | null = INK, lw = 1.1) {
  let f = fill;
  if (isHex(fill) && stroke !== fill) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    f = lin(c, Math.min(...xs), Math.min(...ys), Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * .4, Math.max(...ys), light(fill, .26), fill, dark(fill, .24));
  }
  shape(c, () => { pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }, f, stroke === INK ? edgeOf(fill) : stroke, lw);
}
function oval(c: C, x: number, y: number, rx: number, ry: number, fill?: Fill | null, stroke: string | null = INK, lw = 1.1, rot = 0) {
  let f = fill;
  if (isHex(fill) && Math.max(rx, ry) > 1.8) { const r = Math.max(rx, ry); f = rad(c, x, y, r * 1.1, light(fill, .5), fill, dark(fill, .3)); }
  shape(c, () => c.ellipse(x, y, rx, ry, rot, 0, TAU), f, stroke === INK ? edgeOf(fill) : stroke, lw);
}
const line = (c: C, pts: Pt[], color: string, lw: number) => st(c, pts.length === 3 ? [...pts[0], ...pts[1], ...pts[1], ...pts[2]] : pts.flat(), color, lw);
/** A rounded rod: dark edge, body, and a line of light */
function tube(c: C, draw: () => void, color: string, lw: number) {
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const [col, w] of [[dark(color, .66), lw + 2], [color, lw]] as [string, number][]) { c.beginPath(); draw(); c.strokeStyle = col; c.lineWidth = w; c.stroke(); }
  c.save(); c.translate(-lw * .17, -lw * .17); c.beginPath(); draw(); c.strokeStyle = light(color, .55); c.lineWidth = lw * .3; c.stroke(); c.restore();
}
/** A box standing on the ground: corner (x,y), size (w,d) in tiles, from height z, h tall. Colours: top, left face, right face. */
function box(c: C, x: number, y: number, w: number, d: number, z: number, h: number, [top, left, right]: string[]) {
  poly(c, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], left);
  poly(c, [P(x + w, y + d, z), P(x + w, y, z), P(x + w, y, z + h), P(x + w, y + d, z + h)], right);
  poly(c, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], top);
  st(c, [...P(x + .02, y + d, z + h - .8), ...P(x + w, y + d, z + h - .8), ...P(x + w, y + .02, z + h - .8)], '#ffffff59', 1);
}
/** Draw on a box's left face as if it were flat: u runs along x, v is height (pixels) */
function onLeft(c: C, x: number, y: number, z: number, fn: () => void) { const [px, py] = P(x, y, z); c.save(); c.transform(1, TH / TW, 0, 1, px, py); fn(); c.restore(); }
function onRight(c: C, x: number, y: number, z: number, fn: () => void) { const [px, py] = P(x, y, z); c.save(); c.transform(1, -TH / TW, 0, 1, px, py); fn(); c.restore(); }
/** Soft shade on the ground */
function shadow(c: C, rx: number, ry: number, x = 0, y = 2, a = .5) {
  c.save(); c.translate(x, y); c.scale(1, ry / rx);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx * 1.12); g.addColorStop(0, `rgba(18,30,12,${a})`); g.addColorStop(.66, `rgba(18,30,12,${a * .72})`); g.addColorStop(1, 'rgba(18,30,12,0)');
  c.fillStyle = g; c.fillRect(-rx * 1.2, -rx * 1.2, rx * 2.4, rx * 2.4); c.restore();
}

// ---------- ground ----------
/** One repeating square of grass, s x s. Blades that cross an edge are drawn on the other side too. */
export function grassTexture(c: C, s: number, bright: boolean) {
  reseed(bright ? 5 : 9);
  c.fillStyle = bright ? '#7dba37' : '#5b962a'; c.fillRect(0, 0, s, s);
  const wrap = (x: number, y: number, r: number, f: () => void) => { for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) if (x + dx > -r && x + dx < s + r && y + dy > -r && y + dy < s + r) { c.save(); c.translate(x + dx, y + dy); f(); c.restore(); } };
  for (let i = 0; i < 26; i++) {
    const r = rr(40, 95), k = i % 2 ? '255,240,120' : '10,60,20';
    wrap(rr(0, s), rr(0, s), r, () => { c.scale(1, .5); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(${k},.11)`); g.addColorStop(1, `rgba(${k},0)`); c.fillStyle = g; c.fillRect(-r, -r, 2 * r, 2 * r); });
  }
  const cols = bright ? ['#619f27', '#91cd43', '#abdd57', '#6fae2d', '#c5e971'] : ['#477f20', '#70ab33', '#87bd40', '#518c26'];
  for (let i = 0; i < s * s / 40; i++) {
    const x = rr(0, s), y = rr(0, s), h = rr(2, 5.5), a = rr(-1, 1), b = rr(-2.4, 2.4), col = cols[Math.floor(R() * cols.length)], w = rr(.6, 1.15);
    wrap(x, y, 6, () => st(c, [0, 0, a, -h * .6, b, -h], col, w));
  }
}
export function tuft(c: C, x: number, y: number, s = 1) { for (let i = -3; i < 4; i++) st(c, [x + i * 1.3 * s, y, x + i * 1.8 * s, y - 5 * s, x + i * 3 * s, y - (10 - Math.abs(i) * 1.6) * s], ['#4f8a24', '#7dbb35', '#a5d64a'][Math.abs(i) % 3], 1.7 * s); }
export function flower(c: C, x: number, y: number, n: number) {
  const col = ['#ffffff', '#ffd84d', '#d9a6ff', '#ffa9b8'][n % 4];
  for (let k = 0; k < 5; k++) shape(c, () => c.ellipse(x + Math.cos(k * TAU / 5) * 1.9, y + Math.sin(k * TAU / 5) * 1.4, 1.4, 1.1, 0, 0, TAU), col);
  shape(c, () => c.ellipse(x, y, 1.1, .9, 0, 0, TAU), '#f0a020');
}
/** One stretch of split-rail fence between two tile corners, with a post at the first */
export function rail(c: C, a: Pt, b: Pt, n: number) {
  reseed(n + 3);
  const [x0, y0] = P(...a), [x1, y1] = P(...b);
  for (const z of [7, 14]) { const j = rr(-1, 1); shape(c, () => { c.moveTo(x0, y0 - z - 2 + j); c.lineTo(x1, y1 - z - 2); c.lineTo(x1, y1 - z + 2); c.lineTo(x0, y0 - z + 2 + j); c.closePath(); }, lin(c, 0, Math.min(y0, y1) - z - 2, 0, Math.max(y0, y1) - z + 4, '#dcaa6c', '#8f5e33'), '#4d2f17', 1); }
  post(c, x0, y0);
}
export function post(c: C, x: number, y: number) {
  shadow(c, 9, 4, x + 3, y + 1, .4);
  shape(c, () => { c.moveTo(x - 3, y + 1); c.lineTo(x - 3.4, y - 19); c.lineTo(x - .5, y - 22); c.lineTo(x + 3.2, y - 19); c.lineTo(x + 3, y + 1); c.closePath(); }, lin(c, x - 3, 0, x + 3, 0, '#e2b377', '#b07a45', '#71451f'), '#4d2f17', 1.1);
  st(c, [x - 1, y - 3, x - 1, y - 14], '#8a5a3088', .8);
}
export function plotTile(c: C, wet: boolean) {
  reseed(31);
  const q = (g: number) => () => { c.moveTo(-29 - g, -2); c.quadraticCurveTo(-15, -11 - g * .6, 0, -17 - g * .6); c.quadraticCurveTo(16, -10 - g * .6, 29 + g, -2); c.quadraticCurveTo(29 + g, 2, 15, 8 + g * .6); c.lineTo(0, 15.5 + g * .6); c.quadraticCurveTo(-16, 9 + g * .6, -29 - g, 2); c.closePath(); };
  for (const g of [3, 2, 1]) shape(c, q(g), '#33470f38');
  const base = wet ? ['#5f3a22', '#452614', '#2c170b'] : ['#8b572f', '#6a3d1f', '#472511'];
  shape(c, q(0), lin(c, 0, -16, 0, 16, ...base), '#2f1a0b', 1);
  inside(c, q(-1), () => {
    for (let r = -1; r <= 1; r++) {
      const [ox, oy] = P(0, r * .29);
      shape(c, () => { c.moveTo(ox - 17, oy - 11); c.quadraticCurveTo(ox + 1, oy - 7, ox + 16, oy + 6); c.quadraticCurveTo(ox + 19, oy + 9, ox + 13, oy + 9); c.quadraticCurveTo(ox - 4, oy + 1, ox - 20, oy - 7); c.closePath(); }, lin(c, 0, oy - 10, 0, oy + 9, ...(wet ? ['#80502f', '#4f2d19'] : ['#bb8350', '#7d4a27'])));
      st(c, [ox - 15, oy - 10, ox + 1, oy - 6, ox + 14, oy + 4], wet ? '#a5704699' : '#dba46b99', 1);
    }
    for (let i = 0; i < 22; i++) { const [x, y] = P(rr(-.42, .42), rr(-.42, .42)); shape(c, () => c.ellipse(x, y - 1, rr(.7, 1.8), rr(.5, 1.1), 0, 0, TAU), (wet ? ['#8a5a38', '#28140a', '#6b4025'] : ['#cc9865', '#4a2813', '#9d6638'])[i % 3]); }
    if (wet) for (const [x, y] of [[-9, -2], [8, 4], [10, -5]]) shape(c, () => c.ellipse(x, y, 3.2, 1.2, .3, 0, TAU), '#b9dcf066');
  });
}

// ---------- plants ----------
const LEAF = ['#b7e35a', '#5da52f', '#2f6d23'], LEAF_BACK = ['#8fcb45', '#3f8b2a', '#1f5520'];
function leaf(c: C, x: number, y: number, l: number, a: number, w = .36, cols = LEAF) {
  c.save(); c.translate(x, y); c.rotate(a);
  shape(c, () => { c.moveTo(0, 0); c.bezierCurveTo(l * .25, -l * w, l * .7, -l * w, l, 0); c.bezierCurveTo(l * .7, l * w * .8, l * .25, l * w * .8, 0, 0); }, lin(c, 0, -l * w, 0, l * w, ...cols), '#24511c', .9);
  st(c, [l * .08, 0, l * .5, -l * .06, l * .88, 0], '#d6f28a88', .8); c.restore();
}
const stem = (c: C, p: number[], w = 2.2) => { st(c, p, '#24511c', w + 1.6); st(c, p, '#6fb53a', w); st(c, p.map((v, i) => (i % 2 ? v : v - w * .22)), '#b7e35a', w * .3); };
const pickPath = (c: C) => { c.moveTo(0, 10); c.bezierCurveTo(-3, 9, -9, -1, -9, -5); c.bezierCurveTo(-9, -10, 9, -10, 9, -5); c.bezierCurveTo(9, -1, 3, 9, 0, 10); c.closePath(); };
const PICKS = [['#ffcf5c', '#c8641b', '#5a230c'], ['#b9fff2', '#23a99b', '#0b5a5d'], ['#ffb0a0', '#dd2f35', '#74101f'], ['#f3d5ff', '#9a55d8', '#4a1f86']];
/** A guitar pick in marbled celluloid */
function pick(c: C, x: number, y: number, s: number, r: number, kind: number) {
  const k = PICKS[kind % 4], d = () => pickPath(c);
  c.save(); c.translate(x, y); c.rotate(r); c.scale(s, s);
  shape(c, d, rad(c, 0, -1, 12, ...k), dark(k[2], .3), 1.1 / Math.max(.7, s));
  inside(c, d, () => {
    for (let i = 0; i < 9; i++) { const X = rr(-8, 8), Y = rr(-8, 8); shape(c, () => { c.moveTo(X - 3, Y); c.bezierCurveTo(X - 2, Y - 3, X + 2, Y - 2, X + 3.5, Y + rr(-2, 2)); c.bezierCurveTo(X + 1, Y + 2.5, X - 2, Y + 2, X - 3, Y); }, kind % 4 === 0 ? (i % 2 ? '#4a1a08aa' : '#ffb43888') : (i % 2 ? '#ffffff50' : k[2] + '50')); }
    shape(c, () => { c.moveTo(-9, -12); c.lineTo(9, -12); c.lineTo(9, -7); c.quadraticCurveTo(0, -5, -7, 0); c.lineTo(-10, 0); c.closePath(); }, lin(c, 0, -9, 0, 0, '#ffffffb0', '#ffffff10'));
  });
  st(c, [-6.5, -4, -6, -7.3, -1, -8], '#ffffffdd', 1.3); c.restore();
}
function sprout(c: C, x: number, y: number, s = 1) { stem(c, [x, y, x, y - 7 * s], 1.8); leaf(c, x, y - 6 * s, 9 * s, -.5, .42); leaf(c, x, y - 6 * s, 9 * s, Math.PI + .5, .42); }
/** The leafy skirt most crops stand in */
function skirt(c: C, s: number) { for (const [x, y, l, a] of [[-3, 0, 21, Math.PI + .3], [3, 0, 21, -.3], [-2, -2, 19, Math.PI + .8], [2, -2, 19, -.8], [0, 3, 17, Math.PI - .25], [0, 3, 17, .25]]) leaf(c, x * s, y * s, l * s, a, .34, LEAF_BACK); }
function drumstick(c: C, x: number, y: number, tall: number, lean: number, ripe: boolean) {
  const X = x + lean, Y = y - tall, w = ripe ? 5 : 3.6, b = ripe ? '#e3ab64' : '#b9c96a';
  st(c, [x, y, X, Y], dark(b, .66), w + 2); st(c, [x, y, X, Y], b, w); st(c, [x + w * .24, y, X + w * .24, Y], dark(b, .3), w * .4); st(c, [x - w * .24, y, X - w * .24, Y], light(b, .65), w * .26);
  if (ripe) { shape(c, () => c.ellipse(X, Y - 3, 3.7, 4.8, lean * .03, 0, TAU), rad(c, X, Y - 3, 5, '#fffdf0', '#f0d29a', '#b5803f'), '#5d3a16', 1); st(c, [x + lean * .3 - 2, y - tall * .3, x + lean * .3 + 2, y - tall * .3 - .6], '#8d2f2a', 1.6); st(c, [x + lean * .36 - 2, y - tall * .36, x + lean * .36 + 2, y - tall * .36 - .6], '#8d2f2a', .8); }
  else leaf(c, X, Y, 8, -1.2, .45);
}
function cymbalBloom(c: C, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s);
  for (const [n, len, cols] of [[14, 21, ['#ffd23f', '#f09a1a', '#b0560c']], [13, 18, ['#fff08a', '#ffc62e', '#d8820f']]] as [number, number, string[]][]) for (let i = 0; i < n; i++) { const a = i / n * TAU + (n === 13 ? .2 : 0); c.save(); c.rotate(a); shape(c, () => { c.moveTo(9, -3.4); c.quadraticCurveTo(len * .8, -5, len, 0); c.quadraticCurveTo(len * .8, 5, 9, 3.4); c.closePath(); }, lin(c, 8, 0, len, 0, cols[2], cols[1], cols[0]), '#8a420a', .8); c.restore(); }
  shape(c, () => c.ellipse(0, 0, 13, 12.4, 0, 0, TAU), rad(c, 0, 0, 14, '#fff7c4', '#e9b444', '#8f5a14'), '#5d360a', 1.1);
  inside(c, () => c.ellipse(0, 0, 13, 12.4, 0, 0, TAU), () => { // light sweeping round the bronze
    for (const [a, w] of [[-2.4, .34], [.75, .3], [2.2, .12], [-.8, .12]]) shape(c, () => { c.moveTo(0, 0); c.arc(0, 0, 14, a - w, a + w); c.closePath(); }, '#fffbe055');
    for (const r of [11, 9.4, 7.8, 6.2]) shape(c, () => c.ellipse(0, 0, r, r * .95, 0, 0, TAU), null, '#7a480c66', .6);
  });
  shape(c, () => c.ellipse(0, 0, 4.4, 4.1, 0, 0, TAU), rad(c, 0, 0, 5, '#fffce0', '#f2c659', '#a56a18'), '#6b420e', .8);
  shape(c, () => c.ellipse(0, 0, 1.3, 1.2, 0, 0, TAU), '#2c1a10'); c.restore();
}
/** A hand throwing the horns, coming out of the dirt at (x,y) */
function hornsHand(c: C, x: number, y: number, s: number, dirt = true) {
  const skin = ['#d6eb9b', '#8fb95c', '#4d7338'], E = '#26311c';
  c.save(); c.translate(x, y); c.scale(s, s);
  if (dirt) { shadow(c, 13, 5, 0, 2, .5); oval(c, 0, 1, 11, 4.6, '#7d4a27'); }
  st(c, [0, 0, 0, -11], E, 7); st(c, [0, 0, 0, -11], skin[1], 5.2); st(c, [-1.4, 0, -1.4, -10], skin[0], 1.4);
  for (const o of [-3.7, 3.9]) { st(c, [o, -15, o * 1.4, -25], E, 4.4); st(c, [o, -15, o * 1.4, -25], skin[1], 2.8); st(c, [o - .5, -15, o * 1.4 - .5, -25], skin[0], .9); }
  shape(c, () => c.ellipse(0, -14, 6.3, 5.6, 0, 0, TAU), rad(c, 0, -14, 7, ...skin), E, 1);
  st(c, [-2.8, -16.5, -2.2, -13, 2.8, -13.5], E, 1); st(c, [.4, -16.8, .5, -13.8], E, .9); st(c, [-5, -12, 0, -10.5, 4, -12.6], E, 1.1);
  poly(c, [[-4.6, -7.5], [4.6, -7.5], [4.6, -3], [-4.6, -3]], '#332c3b');
  for (const i of [-3, 0, 3]) poly(c, [[i - 1.3, -4.2], [i, -8], [i + 1.3, -4.2]], '#dfe3ee', '#4a4658', .6);
  if (dirt) for (const [a, b] of [[-7, 1], [6, 2.4], [1, 4]]) oval(c, a, b, 2.4, 1.6, '#a06a3b', null);
  c.restore();
}
function vestOnStone(c: C) {
  // a denim vest hung over the gravestone
  const v = () => { c.moveTo(-14, -30); c.quadraticCurveTo(-8, -35, -4, -31); c.lineTo(0, -21); c.lineTo(4, -31); c.quadraticCurveTo(8, -35, 14, -30); c.quadraticCurveTo(11.5, -24, 13, -11); c.lineTo(10, -12.5); c.lineTo(7.5, -10); c.lineTo(5, -12); c.lineTo(1.4, -10); c.lineTo(0, -20); c.lineTo(-1.4, -10); c.lineTo(-5, -12); c.lineTo(-7.5, -10); c.lineTo(-10, -12.5); c.lineTo(-13, -11); c.quadraticCurveTo(-11.5, -24, -14, -30); c.closePath(); };
  shape(c, v, lin(c, -12, -34, 12, -10, '#9cbde2', '#4f76a6', '#24406a'), '#16243f', 1.1);
  for (const s of [-1, 1]) { st(c, [s * 3.6, -29, s * 1.6, -13], '#d9e7f888', .7); st(c, [s * 11.8, -28, s * 11, -15], '#d9e7f866', .7); }
  poly(c, [[-10.5, -26], [-5.5, -26], [-5.5, -21], [-10.5, -21]], '#e8443f', INK, .7); st(c, [-9.4, -22.5, -8.6, -24.8, -8, -22, -7.2, -24.8, -6.5, -22.5], '#fff3d8', .7);
  oval(c, 7.8, -23.5, 2.9, 2.9, '#ffd04a', INK, .7); poly(c, [[5.5, -17], [10.5, -17], [8, -13.4]], '#4ac2b5', INK, .7);
  for (const x of [-11.5, -9, -6.5, 6.5, 9, 11.5]) oval(c, x, -30.4 - (Math.abs(x) < 10 ? 1.6 : 0), 1, 1, '#f3f5fb', '#5a5a6a', .4);
}
/** stage 0 seeds, 1 sprout, 2 half grown, 3 ready */
export function crop(c: C, id: CropId, stage: number) {
  reseed(id.length * 13 + id.charCodeAt(0));
  c.save(); c.translate(0, -2);
  const vest = id === 'vest';
  if (stage === 0) {
    for (const [x, y] of [P(-.24, -.08), P(.16, -.2), P(.14, .2), P(-.14, .26)]) { oval(c, x, y + .5, 6.5, 3.2, '#9d6638', '#472511', .8); if (vest) { oval(c, x, y - 1, 2, 1.6, '#c9ccd8', '#4a4658', .7); } else if (id === 'pick') { c.save(); c.translate(x, y - 2); c.scale(.26, .26); shape(c, () => pickPath(c), '#ffcf5c', '#5a230c', 3); c.restore(); } else shape(c, () => c.ellipse(x, y - 1, 2.2, 1.3, .5, 0, TAU), id === 'cymbal' ? '#ffc62e' : id === 'string' ? '#dfe3ee' : '#f0d29a', '#4a2813', .7); }
    c.restore(); return;
  }
  if (stage === 1) {
    if (vest) { shadow(c, 14, 6, 0, 2); oval(c, 0, 1, 15, 6, '#7d4a27'); poly(c, [[-7, 0], [-7, -7], [-4, -11], [3, -11.5], [7, -8], [7, 0]], '#a3a5b8'); sprout(c, -14, 4, .7); sprout(c, 14, 3, .7); } else for (const [x, y] of [P(-.24, -.1), P(.2, -.16), P(.05, .24)]) sprout(c, x, y);
    c.restore(); return;
  }
  const full = stage === 3;
  if (!vest) shadow(c, full ? 27 : 20, full ? 12 : 9, 0, 2, .5);
  if (id === 'pick') {
    skirt(c, full ? 1 : .8);
    const at: Pt[] = full ? [[-14, -19], [14, -20], [1, -33], [0, -13]] : [[-10, -12], [10, -13], [0, -21]];
    at.forEach(([x, y], i) => { stem(c, [0, 0, x * .7, y * .3, x, y + (full ? 10 : 5)]); leaf(c, x, y + 11, 9, -2.75, .4); leaf(c, x, y + 11, 9, -.4, .4); if (full) pick(c, x, y, 1.02, [-.3, .3, .04, -.08][i], i); else { c.save(); c.translate(x, y); c.rotate([-.3, .3, 0][i]); c.scale(.55, .62); shape(c, () => pickPath(c), rad(c, 0, -2, 12, '#e6f59a', '#8dc548', '#3f7d28'), '#24511c', 1.8); c.restore(); } });
    leaf(c, -3, 3, 14, Math.PI + .1); leaf(c, 4, 4, 14, .12);
  } else if (id === 'stick') {
    skirt(c, full ? .95 : .75);
    const k = full ? 1 : .55;
    for (const [x, y, h, l] of [[-9, -4, 40, -6], [8, -5, 44, 5], [0, -6, 50, 0], [-14, 1, 30, -8], [14, 1, 32, 8], [-4, 4, 34, -3], [5, 5, 30, 4]]) drumstick(c, x * (full ? 1 : .85), y, h * k, l * k, full);
    leaf(c, -5, 5, 15, Math.PI + .15); leaf(c, 5, 6, 15, .05); leaf(c, 0, 6, 11, 1.3, .4);
  } else if (id === 'string') {
    const h = full ? 34 : 20; skirt(c, full ? 1 : .8);
    // a guitar neck for a stake
    poly(c, [[-4.2, 3], [-3.6, -h], [3.6, -h], [4.2, 3]], '#5a3420');
    for (let y = -4; y > -h + 2; y -= 6.5) st(c, [-3.7, y, 3.7, y], '#d9dde6', 1); oval(c, 0, -h * .5, 1.1, 1.1, '#fffbe9', null);
    if (full) {
      shape(c, () => { c.moveTo(-3.8, -h); c.quadraticCurveTo(-9, -h - 4, -7.5, -h - 12); c.quadraticCurveTo(-7, -h - 21, -2, -h - 20); c.quadraticCurveTo(2, -h - 17, 5, -h - 21); c.quadraticCurveTo(10, -h - 18, 7.5, -h - 10); c.quadraticCurveTo(8, -h - 3, 3.8, -h); c.closePath(); }, lin(c, -8, -h - 20, 8, -h, '#d8904a', '#9a5526', '#542a10'), '#2f1608', 1.1);
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const y = -h - 4.5 - i * 5.5; st(c, [s * 6.5, y, s * 11, y], '#3a3646', 2.4); st(c, [s * 6.5, y, s * 11, y], '#cfd4e2', 1.2); oval(c, s * 12.5, y, 2.7, 2, '#f1f3fa', '#3a3646', .8); oval(c, s * 3.5, y, 1.3, 1.3, '#f1f3fa', '#3a3646', .5); }
    }
    for (const [k, [x, y, turn]] of ([[-14, 3, 1], [13, 4, -1], [-3, 6, 1]] as number[][]).entries()) {
      const col = ['#d9deea', '#e2a146', '#d9deea'][k], n = full ? 4 : 2, d = () => { c.moveTo(x, y); for (let i = 0; i < n; i++) { const Y = y - 5 - i * 8.5, s = (i % 2 ? -1 : 1) * turn; c.bezierCurveTo(s * 17, Y + 3, s * 15, Y - 5, s * -3, Y - 4); } };
      c.lineCap = 'round'; for (const [q, w] of [[dark(col, .72), 3.6], [col, 2.1]] as [string, number][]) { c.beginPath(); d(); c.strokeStyle = q; c.lineWidth = w; c.stroke(); }
      c.save(); c.setLineDash([1, 1.7]); c.lineCap = 'butt'; c.beginPath(); d(); c.strokeStyle = dark(col, .4) + '99'; c.lineWidth = 2; c.stroke(); c.restore(); // windings
    }
    const loops: Pt[] = full ? [[-13, -17], [14, -25], [12, -9], [-10, -33]] : [[-9, -12], [9, -16]];
    for (const [x, y] of loops) { for (const [q, w] of [['#4d3510', 4.4], ['#f2c95e', 2.6], ['#fff5c2', .8]] as [string, number][]) shape(c, () => c.ellipse(x, y, full ? 5.6 : 3.6, full ? 5.2 : 3.4, 0, 0, TAU), null, q, w); leaf(c, x, y + 5, 7, x < 0 ? -2.6 : -.5, .45); }
    leaf(c, -4, 5, 14, Math.PI + .1); leaf(c, 4, 6, 14, .1);
  } else if (id === 'cymbal') {
    skirt(c, full ? 1.05 : .85);
    const at: number[][] = full ? [[-14, -27, .62], [14, -30, .66], [0, -48, 1]] : [[-9, -16, .5], [9, -18, .5], [0, -27, .7]];
    for (const [x, y, s] of at) { stem(c, [x * .15, 0, x * .3, y * .5, x, y], full ? 3.2 : 2.6); leaf(c, x * .35, y * .35, 13, x > 0 ? -.4 : Math.PI + .4, .42); if (full) cymbalBloom(c, x, y, s); else { shape(c, () => c.ellipse(x, y - 2, 9 * s, 10 * s, 0, 0, TAU), rad(c, x, y - 2, 11 * s, ...LEAF), '#24511c', 1); for (const a of [-.5, 0, .5]) st(c, [x + a * 9 * s, y + 5 * s, x + a * 12 * s, y - 3 * s, x + a * 7 * s, y - 10 * s], '#ffd23f', 1.3); } }
    leaf(c, -4, 4, 16, Math.PI + .12); leaf(c, 4, 5, 16, .08);
  } else {
    shadow(c, 25, 11, 0, 3); oval(c, 0, 3, 23, 9, '#7d4a27');
    const stone = () => { c.moveTo(-12.5, 2); c.lineTo(-13, -24); c.bezierCurveTo(-13, -41, 13, -41, 13, -24); c.lineTo(12.5, 2); c.closePath(); };
    shape(c, () => { c.moveTo(-8, 3); c.lineTo(-8, -25); c.bezierCurveTo(-8, -41, 17, -40, 17, -24); c.lineTo(17, 0); c.closePath(); }, '#565669', '#2b2a38', 1.1);
    shape(c, stone, lin(c, -13, -36, 13, 2, '#dcdfe8', '#a3a5b8', '#6c6d84'), '#33323f', 1.1);
    inside(c, stone, () => { for (let i = 0; i < 26; i++) shape(c, () => c.ellipse(rr(-13, 13), rr(-36, 2), rr(.5, 1.5), rr(.4, 1), 0, 0, TAU), i % 2 ? '#ffffff55' : '#4a4a6040'); for (const [x, y, r] of [[-11, 0, 6], [9, 1, 5], [-12, -20, 3], [11, -30, 4]]) shape(c, () => c.ellipse(x, y, r, r * .7, 0, 0, TAU), '#7fb23fbb'); });
    if (full) vestOnStone(c); else { pick(c, 0, -21, .85, 0, 2); st(c, [-7, -7, 7, -7], '#5d5b78', 1.2); st(c, [-5, -4, 5, -4], '#5d5b78', 1.2); }
    if (full) hornsHand(c, 17, 7, .92); else { oval(c, 15, 6, 6, 3.2, '#a06a3b'); for (const o of [-2, 1, 4]) st(c, [14 + o, 5, 14 + o, 1.5], '#8fb95c', 2); }
    tuft(c, -17, 7, .55); tuft(c, 2, 10, .4);
  }
  c.restore();
}

// ---------- decorations. (0,0) is the middle of the footprint; w and d are its size in tiles, unflipped ----------
/** Lamps that glow after dark: x, y, radius, colour (from the middle of the footprint) */
export const GLOWS: Record<string, [number, number, number, string][]> = {
  lights: [[0, -36, 78, '#ffcf6b']], barrel: [[0, -34, 86, '#ff8a3c']], amp: [[-6, -20, 26, '#ff5d4a']], van: [[38, 2, 46, '#ffe9a8']], wall: [[0, -36, 64, '#ff5d4a']],
  neon: [[0, -34, 74, '#ff5db0']],
  stage: [[-60, -80, 120, '#ff5d9a'], [10, -60, 130, '#5dd7ff'], [70, -90, 110, '#ffc93c']], pond: [[0, 4, 62, '#5dd7ff']],
};
const TOLEX = ['#5a5162', '#3b3443', '#28222f'], CHROME = '#cfd5e2', WOOD = ['#d9a262', '#b0743b', '#855226'];
function speaker(c: C, x: number, y: number, r: number) { oval(c, x, y, r, r, '#4a4354', '#120d18', .9); oval(c, x, y, r * .7, r * .7, '#6b6376', '#1d1826', .5); oval(c, x, y, r * .3, r * .3, '#2a2430', null); shape(c, () => c.arc(x, y, r * .82, 3.5, 4.8), null, '#ffffff77', .8); }
/** Little marks scattered over a face w wide and h high */
function grit(c: C, w: number, h: number, n: number, cols: string[], r = .5) { for (let i = 0; i < n; i++) shape(c, () => c.ellipse(rr(1, w - 1), -rr(1, h - 1), rr(r * .6, r * 1.5), rr(r * .5, r), 0, 0, TAU), cols[i % cols.length]); }
function ampBox(c: C, x: number, y: number, w: number, d: number, z: number, h: number) {
  box(c, x, y, w, d, z, h, TOLEX);
  const pw = w * TW / 2, pd = d * TW / 2;
  onRight(c, x + w, y + d, z, () => { grit(c, pd, h, 26, ['#ffffff22', '#0000003a']); for (const v of [-2.5, -h + 2.5]) { oval(c, 1.8, v, 2, 2, CHROME, INK, .5); oval(c, pd - 1.8, v, 2, 2, CHROME, INK, .5); } });
  onLeft(c, x, y + d, z, () => {
    grit(c, pw, h, 20, ['#ffffff22', '#0000003a']);
    const g = () => c.rect(3, -h + 10, pw - 6, h - 13);
    shape(c, g, lin(c, 0, -h + 10, pw * .5, -3, '#f0dca8', '#c9a869', '#92743f'), '#2b2016', 1.2);
    inside(c, g, () => { for (let i = -h; i < pw + h; i += 2.2) { st(c, [i, 0, i + h, -h], '#7a5f3055', .7); st(c, [i, -h, i + h, 0], '#fff2c844', .7); } shape(c, () => c.ellipse(pw / 2, -h / 2 + 4, pw * .3, h * .28, 0, 0, TAU), '#3a2c1838'); });
    shape(c, () => c.rect(3, -h + 3, pw - 6, 5.5), lin(c, 0, -h + 3, 0, -h + 8.5, '#fff0b8', '#d3a03a'), '#5d3f10', .7);
    for (let i = 0; i < 4; i++) { oval(c, 5.8 + i * (pw - 15) / 3, -h + 5.8, 1.5, 1.5, '#2c2430', '#0d0912', .5); }
    shape(c, () => c.ellipse(pw - 5, -h + 5.8, 1.5, 1.5, 0, 0, TAU), rad(c, pw - 5, -h + 5.8, 1.7, '#fff', '#ff4a3a', '#8e0d12'), '#5b0d17', .5);
    for (const v of [-2, -h + 2]) for (const u of [1.6, pw - 1.6]) oval(c, u, v, 1.9, 1.9, CHROME, INK, .5);
  });
}
function wheel(c: C, x: number, y: number) { oval(c, x, y, 6.8, 8.2, '#3a3440'); oval(c, x, y, 3.6, 4.5, CHROME, INK, .8); oval(c, x, y, 1.3, 1.6, '#6b7080', null); }

function flames(c: C, t: number) {
  const f = Math.sin(t * 7) * 2, f2 = Math.cos(t * 9) * 2;
  shape(c, () => { c.moveTo(-10, -28); c.quadraticCurveTo(-14, -40, -5 + f, -49 - f2); c.quadraticCurveTo(-3, -42, 0, -44); c.quadraticCurveTo(1 + f2, -53, 5 - f, -58); c.quadraticCurveTo(6, -45, 10, -40); c.quadraticCurveTo(13, -32, 9, -27); c.quadraticCurveTo(0, -23, -10, -28); }, lin(c, 0, -57, 0, -25, '#ffd84a', '#ff8a1f', '#e0331c'), '#a3260f', 1);
  shape(c, () => { c.moveTo(-6, -27); c.quadraticCurveTo(-7, -36, 0 + f / 2, -44); c.quadraticCurveTo(7, -35, 6, -27); c.quadraticCurveTo(0, -24, -6, -27); }, lin(c, 0, -43, 0, -26, '#fffbd0', '#ffe04f', '#ffae2b'));
  for (let i = 0; i < 4; i++) { const k = (t * .55 + i * .27) % 1; shape(c, () => c.ellipse(Math.sin(k * 7 + i * 2) * 8, -44 - k * 30, 1.3 * (1 - k) + .3, 1.3 * (1 - k) + .3, 0, 0, TAU), '#ffc23c'); }
}
/** The moving part of a decoration, drawn over its still picture on every frame */
export function decoLive(c: C, id: string, t: number) {
  if (id === 'barrel') flames(c, t);
  else if (id === 'pond') {
    for (const [k, col] of ['#ff7a2f', '#fff3e0', '#ff4f42'].entries()) {
      const a = t * .5 + k * 2.1, x = -9 + Math.cos(a) * 14, y = 15 + Math.sin(a) * 5.5, r = Math.atan2(Math.cos(a) * 5.5, -Math.sin(a) * 14), w = Math.sin(t * 6 + k) * 1.5;
      c.save(); c.translate(x, y); c.rotate(r); shape(c, () => c.ellipse(1, 2, 7, 2.6, 0, 0, TAU), '#0d3a5544'); shape(c, () => { c.moveTo(-4, 0); c.lineTo(-10, -3 + w); c.lineTo(-8.5, w); c.lineTo(-10, 3 + w); c.closePath(); }, col); oval(c, 0, 0, 6.2, 2.7, col, dark(col, .45), .6); if (k < 2) shape(c, () => c.ellipse(-1, -.4, 2, 1.3, 0, 0, TAU), k ? '#ff7a2f' : '#fff3e0'); c.restore();
    }
    const k = (t * .35) % 1; shape(c, () => c.ellipse(-20, 15, 3 + k * 9, 1.2 + k * 3.5, 0, 0, TAU), null, `rgba(255,255,255,${.5 * (1 - k)})`, 1);
  } else if (id === 'stage') {
    for (const [i, x] of [-1.4, -.5, .4, 1.3].entries()) {
      const [px, py] = P(x, 1.3, 102), [gx, gy] = P(x * .8, .2, 16), col = ['#ff7fb4', '#7fe0ff', '#ffe07a', '#c09aff'][i], sw = Math.sin(t * .8 + i * 1.7) * 14;
      const g = c.createLinearGradient(px, py, gx + sw, gy); g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '10');
      c.globalAlpha = .55 + .2 * Math.sin(t * 2 + i); shape(c, () => { c.moveTo(px - 3, py); c.lineTo(px + 3, py); c.lineTo(gx + sw + 17, gy); c.lineTo(gx + sw - 17, gy); c.closePath(); }, g); c.globalAlpha = 1;
      oval(c, px, py - 1, 5, 5, '#3b3443'); shape(c, () => c.ellipse(px, py + 1.5, 3.2, 2.6, 0, 0, TAU), rad(c, px, py + 1.5, 3.4, '#ffffff', col), INK, .5);
    }
  }
}
const ROOF = ['#f26a50', '#c93b34', '#96242a'];
export function deco(c: C, id: string) {
  const pole = (x: number, y: number) => { const a = P(x, y, 16), b = P(x, y, 107); tube(c, () => { c.moveTo(a[0] - 3, a[1]); c.lineTo(b[0] - 3, b[1]); }, CHROME, 1.7); tube(c, () => { c.moveTo(a[0] + 3, a[1]); c.lineTo(b[0] + 3, b[1]); }, '#a4abbc', 1.7); for (let i = 0; i < 11; i++) st(c, [a[0] - 3, a[1] - i * 8.3, a[0] + 3, a[1] - i * 8.3 - 7], '#8b92a5', 1.2); };
  reseed(id.length * 17 + id.charCodeAt(0));
  switch (id) {
    case 'fence': {
      const a = P(-.42, 0), b = P(.42, 0);
      for (const [x, y] of [a, b]) {
        // a quarter-inch jack standing on its cable end
        shadow(c, 9, 4, x + 1, y + 1);
        tube(c, () => { c.moveTo(x, y - 1); c.lineTo(x, y - 14); }, '#3b3443', 7.5); for (const z of [4, 7, 10]) st(c, [x - 3.5, y - z, x + 3.5, y - z], '#17121d88', .8);
        poly(c, [[x - 4.2, y - 15], [x - 4.2, y - 18], [x + 4.2, y - 18], [x + 4.2, y - 15]], '#e2ab3c', INK, .8);
        poly(c, [[x - 2.7, y - 18], [x - 2.7, y - 28], [x + 2.7, y - 28], [x + 2.7, y - 18]], CHROME, INK, .8); st(c, [x - 2.7, y - 22.5, x + 2.7, y - 22.5], '#1d1826', 1.3); st(c, [x - 1.2, y - 19, x - 1.2, y - 27.5], '#ffffff', 1);
        shape(c, () => { c.moveTo(x - 2, y - 28); c.quadraticCurveTo(x - 4.5, y - 31, x, y - 35); c.quadraticCurveTo(x + 4.5, y - 31, x + 2, y - 28); c.closePath(); }, rad(c, x, y - 31, 4.5, '#ffffff', CHROME, '#7b8296'), '#3a3f4d', .8);
      }
      for (const [z, col] of [[7, '#e2503f'], [14, '#3f9fc4']] as [number, string][]) tube(c, () => { c.moveTo(a[0] + 4, a[1] - z); c.quadraticCurveTo(0, 7 - z, b[0] - 4, b[1] - z); }, col, 2.4);
      break;
    }
    case 'vinyl': {
      for (const g of [3, 1.5]) shape(c, () => c.ellipse(0, 1.5, 25 + g, 12.5 + g * .5, 0, 0, TAU), '#26380f44');
      shape(c, () => c.ellipse(0, 1.8, 25, 12.5, 0, 0, TAU), '#0d0a12'); shape(c, () => c.ellipse(0, 0, 25, 12.5, 0, 0, TAU), lin(c, -20, -10, 20, 10, '#574f63', '#2b2533', '#17131c'), '#0d0a12', 1);
      for (let r = 22.5; r > 11; r -= 1.9) shape(c, () => c.ellipse(0, 0, r, r / 2, 0, 0, TAU), null, r % 3 > 1.5 ? '#6b637a66' : '#0d0a1288', .7);
      inside(c, () => c.ellipse(0, 0, 24, 12, 0, 0, TAU), () => { for (const s of [1, -1]) shape(c, () => { c.moveTo(0, 0); c.lineTo(-24 * s, -6 * s); c.lineTo(-13 * s, -13 * s); c.closePath(); }, '#ffffff30'); });
      oval(c, 0, 0, 9, 4.5, '#e8443f'); shape(c, () => c.ellipse(0, 0, 6.3, 3.1, 0, 0, TAU), null, '#ffd04a', .8); oval(c, 0, 0, 1.5, .8, '#fff3d6', '#5b0d17', .5);
      break;
    }
    case 'lights': {
      shadow(c, 13, 6, 1, 1); for (const [x, y] of [[-5, 2], [4, 3], [0, 4]]) oval(c, x, y, 4, 2.6, '#a3a5b8');
      tube(c, () => { c.moveTo(0, 1); c.lineTo(0, -56); }, '#b0743b', 4.6); for (const y of [-10, -24, -37]) st(c, [-1.5, y, 1.2, y - 3], '#6b4220', .8);
      const ends: Pt[] = [[-28, -27], [28, -27], [-15, -13], [15, -13]]; let n = 0;
      for (const [x, y] of ends) { c.beginPath(); c.moveTo(0, -55); c.quadraticCurveTo(x * .35, (y - 52) / 2 + 12, x, y); c.strokeStyle = '#2f3a22'; c.lineWidth = 1.4; c.stroke(); }
      for (const [x, y] of ends) for (const k of [.32, .55, .78, 1]) {
        const qx = 2 * (1 - k) * k * x * .35 + k * k * x, qy = (1 - k) ** 2 * -55 + 2 * (1 - k) * k * ((y - 52) / 2 + 12) + k * k * y, col = ['#ffd23f', '#ff5a4a', '#46d0b8', '#ff9ad0', '#8f7bff'][n++ % 5];
        shape(c, () => c.ellipse(qx, qy + 4, 6, 6, 0, 0, TAU), col + '33'); shape(c, () => c.rect(qx - 1.3, qy - .5, 2.6, 2.4), '#3a3f4d'); shape(c, () => c.ellipse(qx, qy + 4.5, 2.9, 3.7, 0, 0, TAU), rad(c, qx, qy + 4.5, 4, '#fffef0', col, dark(col, .25)), dark(col, .55), .8);
      }
      pick(c, 0, -60, .62, Math.PI, 0);
      break;
    }
    case 'amp': shadow(c, 27, 13, 1, 2); ampBox(c, -.35, -.27, .7, .54, 0, 33); tube(c, () => { const [x, y] = P(0, 0, 33); c.moveTo(x - 7, y); c.quadraticCurveTo(x, y - 9, x + 7, y); }, '#8d5a34', 2.4); { const [x, y] = P(-.35, .27, 0); st(c, [x + 9, y + 6, x - 4, y + 12, x - 12, y + 4], '#17121d', 2.2); } break;
    case 'barrel': {
      shadow(c, 21, 10);
      const d = () => { c.moveTo(-13.5, -28); c.lineTo(-13.5, -2); c.bezierCurveTo(-13, 6, 13, 6, 13.5, -2); c.lineTo(13.5, -28); c.closePath(); };
      shape(c, d, lin(c, -13, 0, 13, 0, '#c98a5a', '#96573a', '#5c2f22', '#7b4430'), '#2c140d', 1.2);
      inside(c, d, () => { for (let i = 0; i < 34; i++) shape(c, () => c.ellipse(rr(-13, 13), rr(-28, 5), rr(1, 3.2), rr(.7, 2.2), 0, 0, TAU), ['#e2a06a55', '#40201666', '#d9713855'][i % 3]); });
      for (const y of [-19, -10]) { shape(c, () => { c.moveTo(-13.5, y); c.quadraticCurveTo(0, y + 10, 13.5, y); }, null, '#3f1d13', 2.6); shape(c, () => { c.moveTo(-13.5, y - 1); c.quadraticCurveTo(0, y + 9, 13.5, y - 1); }, null, '#d79a6c', 1); }
      for (const [x, y] of [[-7, -9], [1, -5.5], [8, -9], [-3, -16], [5, -15]]) shape(c, () => c.ellipse(x, y, 1.8, 2.6, 0, 0, TAU), rad(c, x, y, 3, '#fff3a0', '#ff8a1f'), '#2c140d', .8);
      oval(c, 0, -28, 13.5, 6, '#6b3a2a'); shape(c, () => c.ellipse(0, -27.5, 11, 4.5, 0, 0, TAU), '#2c140d'); for (const [x, a] of [[-5, -.5], [4, .4], [0, 0]]) { c.save(); c.translate(x, -28); c.rotate(a); poly(c, [[-1.8, 1], [-1.8, -9], [1.8, -9], [1.8, 1]], '#8d5a34'); c.restore(); }
      break;
    }
    case 'drums': {
      shadow(c, 32, 15); oval(c, 0, -1, 31, 14.5, '#a3364a'); shape(c, () => c.ellipse(0, -1, 26.5, 12, 0, 0, TAU), null, '#ffcf6b', 1.2); shape(c, () => c.ellipse(0, -1, 23.5, 10.5, 0, 0, TAU), null, '#ffcf6b88', .8);
      for (const [a, b] of [[[-22, -3], [-20, -42]], [[22, -3], [20, -45]]] as [Pt, Pt][]) { tube(c, () => { c.moveTo(...a); c.lineTo(...b); }, '#aab1c2', 1.5); st(c, [a[0] - 4, a[1] + 1, a[0], a[1] - 6, a[0], a[1] - 6, a[0] + 4, a[1] + 1], '#565c6b', 1.3); }
      const S = ['#7ff0e0', '#1f9d92', '#0c4f52'];
      const drum = (x: number, y: number, r: number, h: number) => { const d = () => { c.moveTo(x - r, y - h); c.lineTo(x - r, y); c.quadraticCurveTo(x, y + r * .95, x + r, y); c.lineTo(x + r, y - h); c.closePath(); }; shape(c, d, lin(c, x - r, 0, x + r, 0, S[0], S[1], S[2]), '#062a2e', 1); inside(c, d, () => { for (let i = 0; i < 14; i++) shape(c, () => c.arc(rr(x - r, x + r), rr(y - h, y + 3), .5, 0, TAU), '#ffffffaa'); }); for (const q of [-.6, 0, .6]) st(c, [x + q * r, y - h + 3, x + q * r, y + 1], CHROME, .9); shape(c, () => c.ellipse(x, y - h, r, r * .45, 0, 0, TAU), rad(c, x, y - h, r, '#ffffff', '#f3ecd8', '#c9bd9c'), '#4a4f5c', 1.5); };
      shape(c, () => c.ellipse(2, -17, 16, 16, 0, 0, TAU), lin(c, -14, -30, 18, 0, S[1], S[2]), '#062a2e', 1.1); shape(c, () => c.ellipse(-2, -15.5, 15.5, 15.5, 0, 0, TAU), lin(c, -16, -30, 12, 0, '#ffffff', CHROME, '#777f92'), '#2b303b', 1); shape(c, () => c.ellipse(-2, -15.5, 13, 13, 0, 0, TAU), rad(c, -2, -15.5, 14, '#ffffff', '#f6efdc', '#cfc3a2'), '#4a4f5c', .8);
      pick(c, -2, -15.5, .92, 0, 2);
      drum(-9.5, -32, 8, 7); drum(8.5, -33, 8, 7); drum(20, -4, 8.5, 13); drum(-20, -4, 8, 8);
      for (const [x, y, a] of [[-20, -44, -.18], [20, -47, .18]]) { c.save(); c.translate(x, y); c.rotate(a); shape(c, () => c.ellipse(0, 0, 13.5, 4.2, 0, 0, TAU), lin(c, -13, 0, 13, 0, '#a86f18', '#fff0a8', '#dba032', '#fff3b8', '#a86f18'), '#5d360a', 1); shape(c, () => c.ellipse(0, 0, 8.5, 2.5, 0, 0, TAU), null, '#8a5a1477', .7); oval(c, 0, -1, 3.2, 1.8, '#f2c659', '#6b420e', .6); c.restore(); }
      for (const a of [-.35, .3]) { c.save(); c.translate(-20, -13); c.rotate(a); tube(c, () => { c.moveTo(-9, 0); c.lineTo(9, 0); }, '#e3ab64', 1.5); c.restore(); }
      break;
    }
    case 'pond': {
      // a guitar-shaped pool, the neck a little stream
      const g = (q: number) => () => { c.moveTo(-30 - q, 12); c.bezierCurveTo(-44 - q, 30 + q * .5, 8, 34 + q, 12 + q, 16); c.bezierCurveTo(14, 9, 30 + q, 14 + q, 31 + q, 0); c.bezierCurveTo(31, -12 - q, 10, -13 - q, 0, -6 - q * .6); c.bezierCurveTo(-8, -2 - q, -24, 0 - q, -30 - q, 12); c.closePath(); };
      for (const q of [9, 7, 5]) shape(c, g(q), '#2f461633');
      poly(c, [[12, -4], [44, -23], [52, -19], [22, 3]], '#8b8797'); poly(c, [[16, -4], [44, -20.5], [48.5, -18.3], [22, -1]], '#2f9fc4', null); for (let i = 0; i < 5; i++) st(c, [20 + i * 5.5, -7 - i * 3.2, 24.5 + i * 5.5, -4.5 - i * 3.2], '#e6e9f2', 1.1);
      poly(c, [[43, -22], [51, -30], [60, -25], [53, -17]], '#a8642e'); for (const [x, y] of [[48, -29], [52, -31.5], [56, -20], [59, -22.5]]) oval(c, x, y, 1.8, 1.5, '#f1f3fa', '#3a3646', .6);
      shape(c, g(3), '#5b586a', '#2b2936', 1); shape(c, g(0), lin(c, -20, -8, 10, 28, '#8fe6f2', '#2fa4cc', '#15608f'), '#134a68', 1.2);
      inside(c, g(0), () => { shape(c, () => c.ellipse(-14, 24, 24, 9, 0, 0, TAU), '#0d476e55'); shape(c, () => c.ellipse(5, 6, 8, 4, 0, 0, TAU), rad(c, 5, 6, 8, '#0a3350', '#0f4a70')); for (const [x, y, l] of [[-22, 9, 10], [-5, 25, 9], [14, -4, 8], [22, 6, 5], [-26, 19, 6]]) st(c, [x, y, x + l / 2, y - 2, x + l, y], '#ffffff88', 1.1); });
      // rocks all round the edge
      const N = 34;
      const rock = (x: number, y: number, r: number) => oval(c, x, y, r, r * .72, ['#c9c6d2', '#a7a4b4', '#b9ae9e'][Math.floor(R() * 3)], '#45424f', .8);
      const cub = (a: Pt, b: Pt, d: Pt, e: Pt, k: number): Pt => [0, 1].map((i) => (1 - k) ** 3 * a[i] + 3 * (1 - k) ** 2 * k * b[i] + 3 * (1 - k) * k * k * d[i] + k ** 3 * e[i]) as Pt;
      const seg: [Pt, Pt, Pt, Pt][] = [[[12, 18], [30, 15], [33, 13], [33, 0]], [[33, 0], [32, -14], [10, -15], [0, -8]], [[0, -8], [-8, -4], [-26, -2], [-32, 12]], [[-32, 12], [-47, 32], [8, 37], [13, 18]]];
      const pts = seg.flatMap((q) => Array.from({ length: Math.round(N / 4) }, (_, i) => cub(...q, i / Math.round(N / 4)))).filter(([x, y]) => !(x > 11 && x < 24 && y < 0)).sort((a, b) => a[1] - b[1]);
      for (const [x, y] of pts) rock(x, y, rr(2.8, 4.3));
      for (const [x, y, s] of [[21, -1, 1], [-27, 14, .8]]) { shape(c, () => { c.ellipse(x, y, 6 * s, 3.2 * s, 0, .3, TAU - .1); c.lineTo(x, y); c.closePath(); }, rad(c, x, y, 6 * s, '#b7e35a', '#4e9a2c', '#2a6420'), '#1f4a18', .8); if (s === 1) for (let i = 0; i < 6; i++) { c.save(); c.translate(x, y - 2); c.rotate(-Math.PI + i * Math.PI / 5); oval(c, 2.8, 0, 2.9, 1.3, '#ffb0d0', '#a33c6b', .5); c.restore(); } }
      for (const x of [-38, -35, -32.5]) { st(c, [x, 24, x - 1, 10, x + (x + 35) * .4, 1], '#4e8a2c', 1.3); tube(c, () => { c.moveTo(x + (x + 35) * .4, 3); c.lineTo(x + (x + 35) * .4, -3); }, '#8d5a34', 2.4); }
      break;
    }
    case 'van': {
      shadow(c, 54, 25, 2, 3, .55);
      box(c, -.92, -.36, 1.84, .72, 6, 18, ['#fff0cc', '#3fa7a0', '#2d827e']); box(c, -.9, -.34, 1.5, .68, 24, 18, ['#fffaf0', '#fbeccb', '#e6d2a4']);
      onLeft(c, -.9, .34, 24, () => { for (const x of [3.5, 19, 34.5]) { poly(c, [[x, -3], [x + 12, -3], [x + 12, -14], [x, -14]], '#5cb4cf', '#33424e', 1.2); poly(c, [[x + 1.5, -4], [x + 5, -4], [x + 9.5, -13], [x + 6, -13]], '#ffffff66', null); } poly(c, [[20.5, -3], [20.5, -12], [24, -13.5], [24, -3]], '#e8443faa', null); });
      onRight(c, .6, .34, 24, () => { poly(c, [[1.5, -2], [20, -2], [19, -15], [2.5, -15]], '#6cc4dc', '#33424e', 1.2); poly(c, [[4, -3], [8, -3], [14, -14], [10, -14]], '#ffffff66', null); st(c, [6, -3, 11, -8], '#22242c', .9); });
      onLeft(c, -.92, .36, 6, () => {
        shape(c, () => c.rect(0, -12.5, 59, 3), '#fff6e0'); st(c, [26, -1, 26, -17], '#1b5553', 1); st(c, [28, -13.5, 31, -13.5], CHROME, 1.5);
        for (const [x, y, r] of [[5, -1, 4], [47, -.5, 4], [57, -3, 3]]) for (let i = 0; i < 5; i++) shape(c, () => c.ellipse(x + rr(-r, r), y - rr(0, r), rr(.8, 2), rr(.6, 1.5), 0, 0, TAU), '#a3552acc');
        pick(c, 40, -6, .5, .2, 2); poly(c, [[16.5, -8], [23, -8], [23, -3], [16.5, -3]], '#ffd04a', INK, .7); st(c, [18, -4, 19, -7, 20, -4, 21, -7, 22, -4], '#22242c', .7);
      });
      onRight(c, .92, .36, 6, () => { for (const x of [4.2, 18.8]) { oval(c, x, -9.5, 3.4, 3.7, CHROME, INK, .8); shape(c, () => c.ellipse(x, -9.5, 2.3, 2.6, 0, 0, TAU), rad(c, x, -9.5, 3, '#ffffff', '#ffeaa0', '#d8a63c')); } for (const y of [-10.5, -8.8, -7]) st(c, [8.5, y, 14.5, y], '#123c3a', 1); shape(c, () => c.rect(.5, -4, 22, 3.2), lin(c, 0, -4, 0, -1, '#ffffff', CHROME, '#6b7080'), '#2b303b', .7); poly(c, [[8.5, -4.5], [14.5, -4.5], [14.5, -1], [8.5, -1]], '#fff6e0', INK, .5); });
      wheel(c, ...P(-.55, .38, 5)); wheel(c, ...P(.5, .38, 5));
      // roof rack with the gear on it
      for (const [a, b] of [[-.75, -.26], [.35, -.26], [-.75, .26], [.35, .26]]) { const q = P(a, b, 42); st(c, [q[0], q[1], q[0], q[1] - 3], '#3a3f4d', 1.5); }
      poly(c, [P(-.8, -.3, 45), P(.42, -.3, 45), P(.42, .3, 45), P(-.8, .3, 45)], '#6b7080'); box(c, -.7, -.22, .5, .44, 45, 8, WOOD); ampBox(c, -.1, -.22, .44, .44, 45, 12);
      { const [x, y] = P(-.45, 0, 54); st(c, [x - 10, y + 4, x, y - 5, x + 10, y + 4], '#c9a869', 1.2); }
      break;
    }
    case 'ramp': {
      shadow(c, 84, 40, 2, 3, .5);
      const z = (x: number) => 34 * Math.pow(Math.min(1, Math.abs(x) / 1.15), 2.6) + 2, xs = Array.from({ length: 25 }, (_, i) => -1.4 + i * 2.8 / 24), back = -.85, front = .85;
      for (let i = 0; i < xs.length - 1; i++) { const col = `hsl(33 ${50 + (i % 3) * 3}% ${66 + 14 * Math.cos(i / 24 * Math.PI)}%)`; poly(c, [P(xs[i], back, z(xs[i])), P(xs[i + 1], back, z(xs[i + 1])), P(xs[i + 1], front, z(xs[i + 1])), P(xs[i], front, z(xs[i]))], col, col, 1); }
      for (const y of [-.42, 0, .43]) st(c, xs.flatMap((x) => P(x, y, z(x))), '#8a5a2c77', .9);
      for (let i = 0; i < 26; i++) { const x = rr(-1.2, 1), y = rr(-.8, .8), l = rr(.08, .25); st(c, [...P(x, y, z(x)), ...P(x + l, y, z(x + l))], '#a9713755', .8); }
      for (let i = 0; i < 6; i++) { const x = rr(-.9, .5), y = rr(-.6, .6); st(c, [...P(x, y, z(x)), ...P(x + .3, y + .06, z(x + .3))], '#4a4354aa', 1.3); }
      poly(c, [P(-1.4, front, 0), ...xs.map((x) => P(x, front, z(x))), P(1.4, front, 0)], '#a86e3a'); poly(c, [P(1.4, front, 0), P(1.4, back, 0), P(1.4, back, z(1.4)), P(1.4, front, z(1.4))], '#8a5629');
      inside(c, () => { [P(-1.4, front, 0), ...xs.map((x) => P(x, front, z(x))), P(1.4, front, 0)].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }, () => onLeft(c, -1.4, front, 0, () => { for (const v of [8, 17, 26]) st(c, [0, -v, 90, -v], '#5d361799', 1); grit(c, 90, 36, 40, ['#d9a26255', '#4d2c1255'], 1.2); // spray paint
        st(c, [3, -7, 7, -18, 9, -8, 12, -19, 15, -7], '#ff5a4a', 2.6); st(c, [70, -6, 78, -20, 87, -9], '#46d0b8', 2.6); }));
      st(c, xs.flatMap((x) => P(x, front, z(x) - .4)), '#f0c88a', 1.3);
      onRight(c, 1.4, front, 0, () => { for (const v of [12, 24]) st(c, [0, -v, 54, -v], '#4d2c12aa', 1); for (let u = 4; u < 54; u += 11) for (const v of [6, 18, 30]) oval(c, u, -v, .9, .9, CHROME, null); hornsHand(c, 27, -7, .8, false); });
      for (const x of [-1.15, 1.15]) tube(c, () => { c.moveTo(...P(x, back, z(x) + 1)); c.lineTo(...P(x, front, z(x) + 1)); }, CHROME, 2.4);
      { const [x, y] = P(1.27, .1, 37); c.save(); c.translate(x, y); c.rotate(-.45); for (const a of [-6, 6]) oval(c, a, 2, 1.9, 1.9, '#ffd04a', INK, .6); shape(c, () => { c.moveTo(-10, -2); c.quadraticCurveTo(-8, 1, -5, 1); c.lineTo(5, 1); c.quadraticCurveTo(8, 1, 10, -2); }, null, '#241a2e', 2.6); c.restore(); }
      break;
    }
    case 'wall': {
      shadow(c, 52, 24, 2, 3, .55);
      for (const v of [0, 24, 48]) for (const x of [-.92, -.3, .32]) {
        box(c, x, -.34, .6, .68, v, v === 48 ? 19 : 24, TOLEX);
        onLeft(c, x, .34, v, () => {
          grit(c, 19, v === 48 ? 19 : 24, 12, ['#ffffff20', '#00000033']);
          if (v === 48) { shape(c, () => c.rect(2, -16, 15.2, 13), lin(c, 0, -16, 0, -3, '#ffe9a6', '#d29a34', '#8f611a'), '#2b2016', .9); for (let i = 0; i < 5; i++) oval(c, 3.8 + i * 2.9, -6.5, 1.2, 1.2, '#2c2430', '#0d0912', .4); st(c, [4, -12, 5.5, -13.5, 7, -11, 8.5, -13.5, 10, -11, 11.5, -13.5, 13, -11.5], '#5d2a12', 1.2); shape(c, () => c.arc(15.3, -12, 1.1, 0, TAU), '#ff4a3a'); } else { shape(c, () => c.rect(1.7, -22.5, 15.8, 21), '#1b161f', '#0d0912', .8); for (const [a, b] of [[5.6, -6.5], [13.6, -6.5], [5.6, -17], [13.6, -17]]) speaker(c, a, b, 3.9); }
        });
      }
      onRight(c, .92, .34, 0, () => { grit(c, 22, 66, 40, ['#ffffff20', '#00000033']); for (const v of [12, 36]) { shape(c, () => c.rect(7, -v - 2, 8, 4), '#120d18', CHROME, .8); } });
      { const p = P(.1, 0, 67); hornsHand(c, p[0], p[1] + 2, .95, false); }
      break;
    }
    case 'stage': {
      shadow(c, 126, 61, 0, 5, .5);
      box(c, -1.9, -1.4, 3.8, 2.8, 0, 16, WOOD);
      for (let i = 1; i < 12; i++) { const x = -1.9 + i * .317; st(c, [...P(x, -1.4, 16), ...P(x, 1.4, 16)], '#6b421f99', 1); for (const y of [-1.2, 1.2]) oval(c, ...P(x + .05, y, 16), .7, .5, '#5a3516', null); }
      for (let i = 0; i < 40; i++) { const x = rr(-1.8, 1.8), y = rr(-1.3, 1), l = rr(.1, .3); st(c, [...P(x, y, 16), ...P(x, y + l, 16)], i % 2 ? '#f0c88a55' : '#7a4c2455', .8); }
      onLeft(c, -1.9, 1.4, 0, () => { inside(c, () => c.rect(1, -14.5, 119.5, 13), () => { shape(c, () => c.rect(0, -15, 122, 15), '#3d1c2c'); for (let i = 0; i < 20; i++) shape(c, () => c.rect(i * 6.2, -15, 3, 15), '#5b2a40'); }); });
      onRight(c, 1.9, 1.4, 0, () => { inside(c, () => c.rect(1, -14.5, 87.5, 13), () => { shape(c, () => c.rect(0, -15, 90, 15), '#2f1522'); for (let i = 0; i < 15; i++) shape(c, () => c.rect(i * 6.2, -15, 3, 15), '#472033'); }); });
      poly(c, [P(-1.8, -1.3, 16), P(1.8, -1.3, 16), P(1.8, -1.3, 98), P(-1.8, -1.3, 98)], '#2a2430');
      onLeft(c, -1.7, -1.3, 24, () => {
        shape(c, () => c.rect(0, -68, 109, 68), lin(c, 0, -68, 0, 0, '#5b1f8a', '#e0366f', '#ff8a2f', '#ffd84a'), '#0d0912', 1.2);
        inside(c, () => c.rect(0, -68, 109, 68), () => { c.save(); c.translate(54, -26); for (let i = 0; i < 16; i++) { c.rotate(TAU / 16); shape(c, () => { c.moveTo(-3, -8); c.lineTo(3, -8); c.lineTo(10, -80); c.lineTo(-10, -80); c.closePath(); }, '#fff3a02c'); } c.restore(); shape(c, () => { c.moveTo(0, 0); for (let x = 0; x <= 109; x += 5) c.lineTo(x, -8 - ((x * 7) % 11)); c.lineTo(109, 0); c.closePath(); }, '#2a0f2ecc'); for (const x of [14, 34, 76, 96]) st(c, [x, -8, x, -19, x, -19, x - 2.5, -25], '#2a0f2e', 3); c.save(); c.translate(54, -15); hornsHand(c, 0, 9, 2, false); c.restore(); });
      });
      pole(-1.8, -1.3); pole(1.8, -1.3); box(c, -1.95, -1.45, 3.9, .2, 106, 9, ROOF); box(c, -1.95, -1.25, .2, 2.45, 106, 9, ROOF);
      for (const x of [-1.6, .85]) { ampBox(c, x, -1.1, .72, .46, 16, 24); ampBox(c, x, -1.1, .72, .46, 40, 20); }
      { const s = seed, p = P(0, -.35, 16); c.save(); c.translate(p[0], p[1]); c.scale(.92, .92); deco(c, 'drums'); c.restore(); seed = s; }
      for (const x of [-.75, .85]) { const m = P(x, .95, 16); oval(c, m[0], m[1], 6, 3, '#3b3443'); tube(c, () => { c.moveTo(m[0], m[1]); c.lineTo(m[0], m[1] - 26); }, '#aab1c2', 1.3); oval(c, m[0], m[1] - 29, 3.2, 3.9, '#8b92a5'); }
      box(c, -1.5, .65, .4, .3, 16, 7, TOLEX); box(c, 1.1, .65, .4, .3, 16, 7, TOLEX);
      break;
    }
    case 'gold': { // gig-only: a gold record in a frame, on an easel
      shadow(c, 18, 8); for (const [x, y] of [[-13, 3], [13, 3], [0, -5]]) tube(c, () => { c.moveTo(x, y); c.lineTo(x * .3, -44); }, '#8d5a34', 2.2);
      poly(c, [[-17, -10], [17, -10], [17, -44], [-17, -44]], '#8d5a34'); poly(c, [[-14, -13], [14, -13], [14, -41], [-14, -41]], '#2a2f4a', INK, .8);
      shape(c, () => c.arc(0, -29, 10.5, 0, TAU), lin(c, -10, -39, 10, -19, '#fff8c4', '#f2b92e', '#fff0a0', '#c07f16'), '#7a480c', .9); for (const q of [8.5, 6.8, 5.2]) shape(c, () => c.arc(0, -29, q, 0, TAU), null, '#a8690f88', .6); oval(c, 0, -29, 3.4, 3.4, '#e8443f', INK, .5); oval(c, 0, -29, .8, .8, '#2c1a10', null);
      poly(c, [[-7, -14], [7, -14], [7, -17], [-7, -17]], '#f2c659', INK, .5); poly(c, [[-12, -40], [-6, -40], [4, -14], [-2, -14]], '#ffffff30', null); break;
    }
    case 'gnome': { // gig-only: a garden gnome throwing the horns
      shadow(c, 16, 7); poly(c, [[-10, 2], [-9, -4], [9, -4], [10, 2]], '#4a4354'); shape(c, () => { c.moveTo(-9, -3); c.quadraticCurveTo(-11, -18, -5, -20); c.lineTo(5, -20); c.quadraticCurveTo(11, -18, 9, -3); c.closePath(); }, lin(c, -9, -20, 9, -3, '#6d8fc0', '#3d5688', '#22335c'), '#17213d', 1.1); poly(c, [[-9.5, -8], [9.5, -8], [9.5, -11], [-9.5, -11]], '#2a2430'); oval(c, 0, -9.5, 2.4, 2, '#f2c659', INK, .5);
      hornsHand(c, 13, -14, .62, false); tube(c, () => { c.moveTo(-8, -16); c.lineTo(-13, -8); }, '#3d5688', 3.6); oval(c, -13.5, -7, 2.8, 2.6, '#f0b892');
      oval(c, 0, -24, 8, 7, '#f0b892'); shape(c, () => { c.moveTo(-8.5, -25); c.bezierCurveTo(-10, -12, -4, -8, 0, -6); c.bezierCurveTo(4, -8, 10, -12, 8.5, -25); c.quadraticCurveTo(4, -20, 0, -21.5); c.quadraticCurveTo(-4, -20, -8.5, -25); c.closePath(); }, lin(c, -8, -24, 8, -8, '#ffffff', '#dfe3ea', '#a5abba'), '#5b616f', 1); oval(c, 0, -23, 2.6, 2.2, '#e8907a'); for (const x of [-3.4, 3.4]) oval(c, x, -26, 1, 1.3, '#1a100c', null);
      shape(c, () => { c.moveTo(-10, -27); c.quadraticCurveTo(-4, -34, 1, -52); c.quadraticCurveTo(7, -34, 10, -27); c.quadraticCurveTo(0, -31, -10, -27); c.closePath(); }, lin(c, -8, -50, 9, -27, '#ff8a78', '#d8342f', '#7c1220'), '#5b0d17', 1.1); pick(c, 1, -34, .4, 0, 0); break;
    }
    case 'neon': { // gig-only: a neon guitar sign
      shadow(c, 24, 9); for (const x of [-15, 15]) tube(c, () => { c.moveTo(x, 2); c.lineTo(x, -44); }, '#6b7080', 2.6);
      poly(c, [[-23, -16], [23, -16], [23, -52], [-23, -52]], '#2b2338'); poly(c, [[-20.5, -18.5], [20.5, -18.5], [20.5, -49.5], [-20.5, -49.5]], '#1b1428', '#4a4060', .8);
      const G = () => { c.moveTo(-3, -31); c.bezierCurveTo(-7, -36, -16, -33, -15, -27); c.bezierCurveTo(-15, -20, -6, -20, -3.5, -24); c.bezierCurveTo(2, -21, 5, -27, 0, -29.5); c.lineTo(13, -42); c.lineTo(17, -44); }; for (const [q, w] of [['#ff4fa055', 7], ['#ff6fb4', 3], ['#fff0f8', 1.1]] as [string, number][]) shape(c, G, null, q, w);
      const B = () => { c.moveTo(8, -33); c.lineTo(5, -28); c.lineTo(9, -28); c.lineTo(6, -22); }; for (const [q, w] of [['#4fe0ff55', 6], ['#5fe6ff', 2.6], ['#f0ffff', 1]] as [string, number][]) shape(c, B, null, q, w); break;
    }
    case 'stagefront': { // drawn after whoever is playing on it
      pole(-1.8, 1.25); pole(1.8, 1.25); box(c, 1.75, -1.25, .2, 2.45, 106, 9, ROOF); box(c, -1.95, 1.2, 3.9, .2, 106, 9, ROOF);
      onLeft(c, -1.95, 1.4, 106, () => { for (let i = 0; i < 13; i++) poly(c, [[i * 9.6, 0], [i * 9.6 + 9.6, 0], [i * 9.6 + 4.8, 10]], ['#ffd04a', '#fff6e0', '#46d0b8'][i % 3], INK, .8); });
      onRight(c, 1.95, 1.4, 106, () => { for (let i = 0; i < 9; i++) poly(c, [[i * 9.6, 0], [i * 9.6 + 9.6, 0], [i * 9.6 + 4.8, 10]], ['#46d0b8', '#ffd04a', '#fff6e0'][i % 3], INK, .8); });
      break;
    }
  }
}

// ---------- metalhead zombies ----------
export type Gear = 'bald' | 'bandana' | 'cap' | 'beanie' | 'spikes' | 'phones';
const GEAR: Gear[] = ['bald', 'bandana', 'cap', 'beanie', 'spikes', 'phones'];
export interface Look { skin: string[]; gear: Gear; cloth: string; vest: string[]; tee: string; pants: string[]; patch: string[]; key: string }
export function lookOf(n: number): Look {
  const at = [Math.floor(n) % 6, Math.floor(n / 6) % 5, Math.floor(n / 30) % 4, Math.floor(n / 120) % 3, Math.floor(n / 360) % 3];
  return {
    key: at.join(''), gear: GEAR[at[0]],
    skin: [['#dcf09a', '#93c257', '#4b7a35'], ['#c9ead0', '#7fb592', '#3f6b58'], ['#e9eea4', '#adbd5c', '#626f33'], ['#d5dcec', '#94a0bd', '#525d7c'], ['#c4ec8c', '#6fae4c', '#33662f']][at[1]],
    cloth: ['#d8342f', '#2f3440', '#7a45b8', '#e8932a'][at[2]],
    vest: [['#94b7de', '#4c719f', '#22395c'], ['#6d6679', '#3a3442', '#17131c'], ['#b7cde4', '#6f90b4', '#33496a']][at[3]],
    tee: ['#2b2533', '#6d1f2a', '#3c3a55'][at[4]], pants: [['#6f8fc2', '#3d5688', '#22335c'], ['#6d6679', '#3f394a', '#1b1722'], ['#8d9a76', '#5a6647', '#2f3724']][at[4]],
    patch: [['#e8443f', '#ffd04a', '#4ac2b5'], ['#fff3d8', '#e8443f', '#b46be0'], ['#4ac2b5', '#fff3d8', '#e8443f']][at[3]],
  };
}
/** What a zombie is busy with: playing, or working on the farm */
export type Act = 'guitar' | 'bass' | 'sing' | 'drum' | 'skate' | 'fish' | 'warm' | 'water' | 'pick';
export interface Pose { act?: Act; beat?: number; walk: number; bang: number; face: 1 | -1; back: boolean; horns: boolean; blink: boolean }
/** walk: phase in radians (0 standing); bang: 0..1 how far the head is thrown forward */
export function zombie(c: C, L: Look, p: Pose) {
  const reach = !p.back && (p.act === 'warm' || p.act === 'water' || p.act === 'pick' || p.act === 'fish'), beat = p.beat ?? 0;
  const s = Math.sin(p.walk), step = p.walk ? 1 : 0, bob = Math.abs(Math.cos(p.walk)) * 1.6 * step, E = '#26311c';
  if (p.act !== 'skate') shadow(c, 17, 7, 1, 1, .55);
  c.save(); c.scale(p.face * .86, .86);
  if (p.act === 'skate') { for (const x of [-8, 9]) oval(c, x, 5, 2.4, 2.4, '#ffd04a', INK, .7); shape(c, () => { c.moveTo(-16, -1.5); c.quadraticCurveTo(-13, 2.5, -9, 2.5); c.lineTo(10, 2.5); c.quadraticCurveTo(14, 2.5, 17, -1.5); }, null, '#241a2e', 4); shape(c, () => { c.moveTo(-15.5, -2); c.quadraticCurveTo(-13, 1.6, -9, 1.6); c.lineTo(10, 1.6); c.quadraticCurveTo(14, 1.6, 16.5, -2); }, null, '#e8443f', 2); }
  for (const k of [-1, 1]) {
    const lift = Math.max(0, s * k) * 3.5, x = k * 5 + s * k * 1.5, y = -lift;
    shape(c, () => { c.moveTo(k * 5 - 4.4, -13); c.lineTo(k * 5 + 4.4, -13); c.lineTo(x + 4, y - 3); c.lineTo(x + 1.5, y - 4.4); c.lineTo(x - .5, y - 2.6); c.lineTo(x - 4, y - 4); c.closePath(); }, lin(c, x - 4, 0, x + 4, 0, ...L.pants), dark(L.pants[2], .4), 1);
    if (k < 0) { poly(c, [[x - 2.5, y - 9], [x + 2, y - 9.6], [x + 1.5, y - 7], [x - 2, y - 6.6]], L.skin[1], null); st(c, [x - 2.5, y - 9, x + 2, y - 9.6], '#e2ecf8', .7); }
    shape(c, () => { c.moveTo(x - 4, y - 4.5); c.lineTo(x + 2, y - 4.8); c.quadraticCurveTo(x + 7.5, y - 3, x + 7.3, y + .3); c.lineTo(x - 4.3, y + .6); c.closePath(); }, lin(c, 0, y - 5, 0, y + 1, '#5c5466', '#1d1826'), '#100c16', 1);
    st(c, [x - 4, y + .3, x + 7, y], '#f4eee0', 1.9); if (!p.back) st(c, [x + .5, y - 3.7, x + 3, y - 2.6], '#f4eee0', .8);
  }
  c.translate(0, -bob);
  const arm = (k: number, up: boolean) => {
    const q = p.act === 'drum' ? [k * 9, -24, k * 17, -20, k * 19, k * beat > 0 ? -29 : -19] : p.act === 'sing' && k > 0 ? [9, -24, 22, -14, 15, -17] : p.act === 'skate' ? [k * 9, -24, k * 20, -24, k * 25, -21 + beat * k * 3] : (p.act === 'guitar' || p.act === 'bass') ? (k > 0 ? [9, -24, 18, -15, 22, -19 + beat] : [-9, -24, -15, -15, -2, -12 + beat * 1.6]) : !up && reach ? [k * 8, -24, k * 8 + 8, -25, k * 7 + 19, -20 + k * 2 + s * 2] : up ? [k * 9, -24, k * 25, -20, k * 28, -35] : [k * 9, -25, k * 15, -22 + s, k * 13.5 + (k > 0 ? 2 : 0), -14 + s * 1.5 * k], hx = q[4], hy = q[5];
    st(c, q, E, 6.6); st(c, q, L.skin[1], 4.8); st(c, q.map((v, i) => (i % 2 ? v : v - 1)), L.skin[0], 1.5);
    if (up) for (const o of [-2.8, 2.8]) { st(c, [hx + o, hy - 2, hx + o * 1.35, hy - 9.5], E, 3.6); st(c, [hx + o, hy - 2, hx + o * 1.35, hy - 9.5], L.skin[0], 2.2); }
    else for (const o of [-2, 0, 2]) { st(c, [hx + o, hy + 1, hx + o * 1.2, hy + 4.5], E, 2.8); st(c, [hx + o, hy + 1, hx + o * 1.2, hy + 4.5], L.skin[1], 1.5); }
    shape(c, () => c.ellipse(hx, hy, 3.9, 3.6, 0, 0, TAU), rad(c, hx, hy, 4, ...L.skin), E, 1);
    const wx = (q[0] * .1 + q[2] * .3 + hx * .6), wy = (q[1] * .1 + q[3] * .3 + hy * .6); poly(c, [[wx - 3.3, wy - 1.8], [wx + 3.3, wy - 1.8], [wx + 3.3, wy + 1.9], [wx - 3.3, wy + 1.9]], '#332c3b', INK, .7); for (const o of [-1.8, 1.8]) shape(c, () => c.arc(wx + o, wy, .8, 0, TAU), '#eef0f8');
  };
  arm(-1, p.horns);
  const body = () => { c.moveTo(-8.5, -11); c.quadraticCurveTo(-12, -22, -8, -28); c.lineTo(8, -28); c.quadraticCurveTo(12, -22, 8.5, -11); c.quadraticCurveTo(0, -8.5, -8.5, -11); };
  if (p.back) {
    shape(c, body, lin(c, -9, -28, 9, -10, ...L.vest), dark(L.vest[2], .3), 1.1);
    poly(c, [[-6, -24], [6, -24], [6, -14], [-6, -14]], L.patch[0], INK, .8); reseed(4); pick(c, 0, -19, .4, 0, 0); for (const x of [-7.5, -5, 5, 7.5]) oval(c, x, -26.5, .95, .95, '#f3f5fb', '#5a5a6a', .4);
  } else {
    shape(c, body, lin(c, -8, 0, 9, 0, light(L.tee, .2), L.tee, dark(L.tee, .35)), '#120d18', 1.1);
    st(c, [-3.6, -19, -2, -17.5, -1, -20, 0, -16, 1, -20, 2, -17.5, 3.6, -19], '#f3efe2', .95); // a band logo nobody can read
    for (const k of [-1, 1]) { shape(c, () => { c.moveTo(k * 9.2, -10.2); c.quadraticCurveTo(k * 12.7, -21, k * 9, -28.3); c.lineTo(k * 4, -28.3); c.lineTo(k * 5, -19); c.lineTo(k * 4.3, -10); c.lineTo(k * 5.6, -11.2); c.lineTo(k * 6.8, -9.6); c.lineTo(k * 8, -11); c.closePath(); }, lin(c, -10, -28, 10, -10, ...L.vest), dark(L.vest[2], .3), 1.1); st(c, [k * 5.7, -26.5, k * 6, -19, k * 5.3, -12], '#ffffff66', .6); }
    poly(c, [[-9.7, -21], [-5.9, -21], [-5.9, -17], [-9.7, -17]], L.patch[0], INK, .6); oval(c, 8, -20.5, 2.2, 2.2, L.patch[1], INK, .6); poly(c, [[6, -16], [10, -16], [8, -12.5]], L.patch[2], INK, .6);
    if (p.act === 'guitar' || p.act === 'bass') axe(c, p.act === 'bass', 1, -13, -.22, 1);
    arm(1, p.horns);
    if (p.act === 'guitar' || p.act === 'bass') arm(-1, false);
    if (p.act === 'water') wateringCan(c, 30, -20 + s, beat);
    if (p.act === 'fish') { tube(c, () => { c.moveTo(20, -17); c.lineTo(46, -40 + beat); }, '#b0743b', 1.6); st(c, [46, -40 + beat, 50, -20, 51, 2 + beat], '#ffffffcc', .7); oval(c, 51, 3 + beat, 2, 2.4, '#e8443f', INK, .6); }
    if (p.act === 'pick') { c.save(); c.translate(28, -13); c.rotate(.2); pick(c, 0, 0, .7, 0, beat > 0 ? 2 : 1); c.restore(); }
  }
  // the head: far too big, hung a little, thrown down when headbanging
  c.translate(.5 + p.bang * 6, -26 + p.bang * 6); c.rotate(p.bang * .72 - .03 + s * .06 * step); c.scale(1.34, 1.34);
  head(c, L, p);
  c.restore();
  if (p.act === 'sing' || p.act === 'drum') { // things held in front of the head
    c.save(); c.scale(p.face * .86, .86); c.translate(0, -bob);
    if (p.act === 'sing') { st(c, [16, -14, 9, -22], '#120d18', 4); st(c, [16, -14, 9, -22], '#5a5162', 2.6); oval(c, 7.5, -23.5, 4, 4, '#aab1c2'); }
    else for (const k of [-1, 1]) { const y = k * beat > 0 ? -29 : -19; st(c, [k * 19, y, k * 6, y + (k * beat > 0 ? -9 : 5)], '#5d3a16', 3.2); st(c, [k * 19, y, k * 6, y + (k * beat > 0 ? -9 : 5)], '#f0d29a', 1.8); }
    c.restore();
  }
}
/** An electric guitar or bass, neck to the right */
export function axe(c: C, bass: boolean, x: number, y: number, rot: number, k: number) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(k, k); const n = bass ? 33 : 27;
  poly(c, [[4, -1.6], [n, -1.3], [n, 1.3], [4, 1.6]], '#5a3420', INK, .8); for (let i = 9; i < n; i += 3.4) st(c, [i, -1.3, i, 1.3], '#d9dde6', .7);
  poly(c, [[n, -2], [n + 7, -3.4], [n + 8, 1.4], [n, 2]], bass ? '#2f3440' : '#d8904a', INK, .8); for (const i of [2, 4.5, 6.5]) oval(c, n + i, -3.8, 1, 1, '#f1f3fa', '#3a3646', .4);
  shape(c, () => { c.moveTo(6, -3); c.bezierCurveTo(9, -9, 1, -9, 0, -6); c.bezierCurveTo(-5, -11, -13, -7, -12, 0); c.bezierCurveTo(-13, 8, -4, 9, 0, 5.5); c.bezierCurveTo(2, 9, 8, 8, 6, 3); c.closePath(); }, bass ? rad(c, -3, 0, 13, '#9fe8ff', '#2f7fc4', '#123a6b') : rad(c, -3, 0, 13, '#ffb39a', '#e2342f', '#6b0f1a'), INK, 1);
  shape(c, () => { c.moveTo(5, -2.6); c.lineTo(-5, -3); c.quadraticCurveTo(-8, 1, -4, 4); c.lineTo(4, 2.6); c.closePath(); }, '#fff6e0', '#6b5b2c', .5); for (const i of [-3, 1.5]) st(c, [i, -2, i, 2], '#2a2430', 1.8); oval(c, -7, 0, 1.4, 1.4, '#cfd5e2', INK, .4);
  for (const o of [-.6, 0, .6]) st(c, [-7, o, n, o], '#ffffffaa', .3); c.restore();
}
function wateringCan(c: C, x: number, y: number, beat: number) {
  c.save(); c.translate(x, y); c.rotate(.35 + beat * .08); shape(c, () => c.ellipse(-4, -3, 6, 5, 0, Math.PI, TAU), null, '#3a6b78', 1.8); st(c, [4, 2, 11, -3, 15, -5], '#20434d', 3.6); st(c, [4, 2, 11, -3, 15, -5], '#6fb6c4', 2);
  poly(c, [[-7, -4], [5, -4], [6, 6], [-8, 6]], '#5fa9b8'); oval(c, -1, -4, 6, 1.8, '#3a6b78'); c.restore();
  for (let i = 0; i < 5; i++) st(c, [x + 14 + i * 1.6, y + 2 + (i % 2) * 3 + beat * 2, x + 16 + i * 2, y + 9 + (i % 2) * 4 + beat * 2], '#9be4ffcc', 1.1);
}
/** Little pictures of what each band member plays */
export function partIcon(c: C, part: string) {
  reseed(3);
  if (part === 'guitar' || part === 'bass') axe(c, part === 'bass', -5, 5, -.75, .78);
  else if (part === 'drums') { c.save(); c.translate(0, 13); c.scale(.42, .42); deco(c, 'drums'); c.restore(); }
  else { st(c, [-6, 11, 3, -2], '#120d18', 6.4); st(c, [-6, 11, 3, -2], '#5a5162', 4.4); oval(c, 5.5, -6, 6.5, 6.5, '#aab1c2'); for (const o of [-3, 0, 3]) { st(c, [1 + o, -10, 9 + o, -1], '#5b616f88', .6); st(c, [9 + o, -10, 1 + o, -1], '#5b616f88', .6); } }
}
const SKULL = (c: C) => { c.moveTo(-17, -17); c.bezierCurveTo(-18.5, -40, 19, -40, 18, -17); c.bezierCurveTo(20, -5.5, 13, 4.5, .5, 4.5); c.bezierCurveTo(-12, 4.5, -19, -5.5, -17, -17); c.closePath(); };
function head(c: C, L: Look, p: Pose) {
  const E = dark(L.skin[2], .38), [hi, mid, lo] = L.skin, cloth = L.cloth, clothE = dark(cloth, .65), fold = (q: number[], w = .9) => st(c, q, dark(cloth, .4) + 'aa', w);
  const ear = (x: number, r: number) => { shape(c, () => c.ellipse(x, -13, 3.8, 5.2, r, 0, TAU), rad(c, x, -13, 6, hi, mid, lo), E, 1.1); shape(c, () => c.ellipse(x + Math.sign(x) * .4, -12.6, 1.7, 2.9, r, 0, TAU), lo + '99'); };
  const tuft3 = (x: number, y: number, a: number) => { for (const o of [-.45, 0, .4]) { const X = x + Math.cos(a + o) * 6, Y = y + Math.sin(a + o) * 6; st(c, [x, y, (x + X) / 2 + o * 3, (y + Y) / 2, X, Y], E, 1.5); } };
  if (L.gear === 'cap' && !p.back) shape(c, () => { c.moveTo(-15, -24); c.quadraticCurveTo(-26, -24, -25, -18.5); c.quadraticCurveTo(-19, -17, -14, -19); c.closePath(); }, dark(cloth, .3), clothE, 1.1); // the bill, at the back
  if (L.gear === 'bandana') for (const [x, y] of [[-24, -14], [-21, -9.5]]) shape(c, () => { c.moveTo(-15, -21); c.quadraticCurveTo(x - 1, -21, x, y); c.quadraticCurveTo(x + 4, y - 3, -14, -17); c.closePath(); }, lin(c, x, -21, -14, -12, light(cloth, .2), dark(cloth, .2)), clothE, .9);
  ear(-17, -.2); ear(17.8, .2); shape(c, () => c.arc(18.6, -8, 1.7, 0, TAU), null, '#e9ecf5', 1);
  shape(c, () => SKULL(c), rad(c, 1, -16, 25, hi, mid, lo), E, 1.3);
  inside(c, () => SKULL(c), () => { for (const [x, y, r] of [[-11, -25, 3.2], [13, -21, 2.4], [-6, 2, 2.4]]) shape(c, () => c.ellipse(x, y, r, r * .75, 0, 0, TAU), lo + '55'); shape(c, () => c.ellipse(1, 8, 15, 5, 0, 0, TAU), lo + '88'); });
  if (!p.back) {
    const ex = 7.4, ey = -9.8, er = 6.2;
    for (const k of [-1, 1]) {
      const x = 1 + k * ex, eye = () => c.ellipse(x, ey, er, er * 1.08, 0, 0, TAU);
      if (p.blink) { st(c, [x - er * .85, ey, x, ey + er * .75, x + er * .85, ey], E, 1.7); continue; }
      shape(c, eye, rad(c, x, ey, er * 1.25, '#ffffff', '#fffdf0', '#e2dcc0'), E, 1.1);
      inside(c, eye, () => {
        const pr = er * .4, px = x - k * .5, py = ey + 1.9;
        shape(c, () => c.ellipse(px, py, pr, pr * 1.06, 0, 0, TAU), rad(c, px, py + pr * .5, pr * 1.3, '#a86a3c', '#4a2417', '#1d0f12')); shape(c, () => c.ellipse(px, py + .1, pr * .62, pr * .68, 0, 0, TAU), '#140a0d');
        shape(c, () => c.ellipse(px - pr * .36, py - pr * .42, pr * .33, pr * .36, 0, 0, TAU), '#ffffff'); shape(c, () => c.ellipse(px + pr * .36, py + pr * .42, pr * .16, pr * .16, 0, 0, TAU), '#ffffffcc');
        // heavy lids, lower on the outside
        shape(c, () => { c.moveTo(x - er - 1, ey - er - 3); c.lineTo(x + er + 1, ey - er - 3); c.lineTo(x + er + 1, ey - er * (k > 0 ? .2 : .42)); c.quadraticCurveTo(x, ey - er * .62, x - er - 1, ey - er * (k > 0 ? .42 : .2)); c.closePath(); }, lin(c, 0, ey - er, 0, ey, light(mid, .3), mid), E, 1.2);
      });
      shape(c, eye, null, E, 1.1);
    }
    for (const k of [-1, 1]) { const x = 1 + k * 13.2; shape(c, () => c.ellipse(x, -2.6, 3.3, 2.1, k * -.25, 0, TAU), '#ff8f86aa'); shape(c, () => c.ellipse(x - .8, -3.2, 1, .6, 0, 0, TAU), '#ffffff66'); }
    const tooth = (x: number, y: number, h: number, w: number) => shape(c, () => { c.moveTo(x - w, y); c.lineTo(x - w * .8, y + h * .8); c.quadraticCurveTo(x, y + h * 1.25, x + w * .8, y + h * .8); c.lineTo(x + w, y); c.closePath(); }, '#fffdec', '#6b5b2c', .6);
    if (p.act === 'sing') { shape(c, () => c.ellipse(1, .2, 3.4, 2.8, 0, 0, TAU), '#5b1a26', E, 1.2); shape(c, () => c.ellipse(1, 1.7, 2.2, 1.1, 0, 0, TAU), '#f0728a'); tooth(-.6, -2.2, 1.6, .9); }
    else { st(c, [-3.2, -1.4, -1, .9, 1, -1], E, 1.4); st(c, [1, -1, 3, .9, 5.2, -1.4], E, 1.4); tooth(-1.2, -.2, 1.9, 1); tooth(3.4, -.2, 1.5, .9); }
    for (const k of [-1, 1]) st(c, [1 + k * ex - 3, ey - er - 2.7 + k * -.1, 1 + k * ex, ey - er - 3.8, 1 + k * ex + 3, ey - er - 2.7 + k * .1], E + '99', 1.2);
  }
  const crown = (d: () => void) => shape(c, d, lin(c, -12, -38, 13, -20, light(cloth, .35), cloth, dark(cloth, .35)), clothE, 1.2);
  const stitches = (x: number, y: number, x2: number, y2: number) => { st(c, [x, y, x2, y2], E, 1); for (const k of [.12, .4, .68, .95]) { const X = x + (x2 - x) * k, Y = y + (y2 - y) * k; st(c, [X - 1.4, Y - 1.6, X + .6, Y + 1.8], E, .9); } };
  if (L.gear === 'bald') { tuft3(-3, -33.5, -1.9); tuft3(5, -34, -1.2); if (!p.back) stitches(4, -27, 13, -25); else stitches(-6, -22, 6, -20); }
  else if (L.gear === 'spikes') {
    const pts: Pt[] = [[-15.5, -21], [-20, -28], [-13, -28], [-15, -37], [-8, -32.5], [-6, -42], [-1, -34], [4, -43], [6, -34], [13, -39], [12, -30], [19, -31], [16, -22]];
    shape(c, () => { pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (p.back) c.bezierCurveTo(17, -6, -16, -6, -15.5, -21); else { c.lineTo(11, -25.5); c.lineTo(8, -23); c.lineTo(3.5, -26.5); c.lineTo(-1, -23.5); c.lineTo(-6, -26.5); c.lineTo(-10, -23); } c.closePath(); }, lin(c, -8, -42, 8, -20, light(cloth, .3), cloth, dark(cloth, .45)), clothE, 1.2);
    for (const [x, y, X, Y] of [[-6, -27, -6, -38], [3, -28, 4, -39], [-11, -26, -13, -34], [10, -27, 12, -36]]) st(c, [x, y, X, Y], light(cloth, .5) + '88', 1);
  } else if (L.gear === 'phones') {
    tuft3(-2, -34, -1.7);
    for (const [w, col] of [[5, '#120d18'], [3.2, '#3a3442']] as [number, string][]) shape(c, () => { c.moveTo(-17.5, -16); c.bezierCurveTo(-19, -43, 19.5, -43, 18.3, -16); }, null, col, w); shape(c, () => { c.moveTo(-14, -30); c.bezierCurveTo(-8, -37, 4, -37.5, 9, -34.5); }, null, '#ffffff66', 1.1);
    for (const x of [-17.6, 18.2]) { shape(c, () => c.ellipse(x, -13, 4.8, 6.8, 0, 0, TAU), rad(c, x, -13, 8, light(cloth, .5), cloth, dark(cloth, .4)), clothE, 1.2); shape(c, () => c.ellipse(x, -13, 2.4, 3.6, 0, 0, TAU), '#2a2430', '#120d18', .7); }
  } else if (L.gear === 'bandana') {
    crown(() => { c.moveTo(-16.6, -18.5); c.bezierCurveTo(-17, -40.5, 17.5, -40.5, 17.6, -18.5); c.quadraticCurveTo(10, -25.5, 1, -25.2); c.quadraticCurveTo(-8, -25, -16.6, -18.5); c.closePath(); });
    for (const [x, y] of [[-9, -28], [-3, -32], [4, -29], [10, -30], [13.3, -24.5], [-13, -23.5], [1, -36]]) { shape(c, () => c.arc(x, y, 1.2, 0, TAU), '#fff6e0'); shape(c, () => c.arc(x, y, 2.2, 0, TAU), null, '#fff6e077', .6); }
    fold([-15, -21, 1, -29, 16, -21]); oval(c, -16, -19, 2.7, 2.4, cloth);
  } else if (L.gear === 'cap') {
    crown(() => { c.moveTo(-17, -20); c.bezierCurveTo(-17.5, -41, 18, -41, 18, -20); c.quadraticCurveTo(1, -27, -17, -20); c.closePath(); });
    fold([1, -36, -6, -32, -8, -23.5]); fold([1, -36, 9, -32, 10, -23.5]); oval(c, 1, -36, 1.6, 1, cloth);
    if (p.back) shape(c, () => { c.moveTo(-14, -22); c.quadraticCurveTo(1, -12, 16, -22); c.quadraticCurveTo(13, -9, 1, -9.5); c.quadraticCurveTo(-11, -9, -14, -22); c.closePath(); }, lin(c, 0, -20, 0, -9, cloth, dark(cloth, .35)), clothE, 1.1);
    else { shape(c, () => c.ellipse(1, -24.6, 5.6, 3, 0, Math.PI, TAU), rad(c, 1, -26, 6, hi, mid), clothE, 1); st(c, [-4.4, -24, 1, -25, 6.4, -24], clothE, 1.6); }
  } else {
    crown(() => { c.moveTo(-16.5, -24); c.bezierCurveTo(-16, -43, 17, -43, 17.5, -24); c.closePath(); });
    for (const x of [-9, -3, 3.5, 10]) fold([x, -25, x * .85, -32, x * .5 + .4, -38], .8);
    shape(c, () => { c.moveTo(-17.6, -20.5); c.quadraticCurveTo(0, -27.5, 18.6, -20.5); c.lineTo(18, -26.5); c.quadraticCurveTo(0, -33, -17, -26.5); c.closePath(); }, lin(c, -14, -28, 16, -20, light(cloth, .3), dark(cloth, .1), dark(cloth, .4)), clothE, 1.1);
    for (let i = -14; i < 18; i += 3.2) { const y = -28.6 + (i * i) / 82; st(c, [i, y, i + .2, y + 4.6], dark(cloth, .5) + '88', .8); }
    if (!p.back) { reseed(4); pick(c, 1, -27, .3, 0, 0); }
  }
}

// ---------- the woods around the farm ----------
const GREENS = [['#d2ea62', '#6fae2e', '#2f6a22'], ['#b5df6a', '#4f9a3a', '#1f5530'], ['#f5d25c', '#c48a2a', '#6d4417']];
function blob(c: C, x: number, y: number, r: number, cols: string[]) {
  const n = Math.max(7, Math.round(r / 2.4)), o = R() * TAU;
  const d = () => { for (let i = 0; i <= n; i++) { const a = o + i / n * TAU, b = a - TAU / n / 2; if (!i) c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * .86); else c.quadraticCurveTo(x + Math.cos(b) * r * 1.2, y + Math.sin(b) * r * 1.04, x + Math.cos(a) * r, y + Math.sin(a) * r * .86); } c.closePath(); };
  shape(c, d, rad(c, x, y, r * 1.15, ...cols), cols[cols.length - 1], 1);
  inside(c, d, () => { for (let i = 0; i < r * 1.7; i++) { const a = R() * TAU, q = Math.sqrt(R()) * r, X = x + Math.cos(a) * q, Y = y + Math.sin(a) * q * .86, up = (Y - y) / r + (X - x) / r * .5; st(c, [X - 1.8, Y + 1, X, Y - 1.6, X, Y - 1.6, X + 1.8, Y + 1], up < -.15 ? cols[0] + 'cc' : up < .4 ? cols[1] : cols[2] + 'bb', 1.2); } });
}
function trunk(c: C, h: number, w: number, cols = ['#c08a55', '#875429', '#472610']) {
  const d = () => { c.moveTo(-w * 1.9, 3); c.quadraticCurveTo(-w * .9, -2, -w * .75, -h * .4); c.lineTo(-w * .8, -h); c.lineTo(w * .8, -h); c.lineTo(w * .7, -h * .4); c.quadraticCurveTo(w, -1, w * 2.1, 4); c.quadraticCurveTo(w * .7, 2, w * .2, 5); c.quadraticCurveTo(-w * .6, 2, -w * 1.9, 3); c.closePath(); };
  shape(c, d, lin(c, -w, 0, w, 0, ...cols), dark(cols[2], .4), 1.2); inside(c, d, () => { for (let i = 0; i < 6; i++) st(c, [-w + i * w * .42, 4, -w + i * w * .4 + 2, -h * .5, -w + i * w * .4, -h], dark(cols[2], .4) + '66', .9); });
}
function shroom(c: C, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s); shadow(c, 9, 4, 0, 1);
  shape(c, () => { c.moveTo(-2.5, 0); c.lineTo(-2, -8); c.lineTo(2, -8); c.lineTo(3, 0); c.closePath(); }, lin(c, -3, 0, 3, 0, '#fffbe5', '#cdb890'), '#6e5a3b', .9);
  shape(c, () => { c.moveTo(-8, -7); c.bezierCurveTo(-8, -17, 8, -17, 8, -7); c.quadraticCurveTo(0, -4, -8, -7); }, rad(c, 0, -10, 9, '#ff9a83', '#d62f33', '#7c1220'), '#5b0d17', 1);
  for (const [a, b, r] of [[-3.5, -10, 1.5], [2, -12.5, 1.6], [4.5, -8.3, 1.1]]) shape(c, () => c.ellipse(a, b, r, r * .8, 0, 0, TAU), '#fff3d8'); c.restore();
}
export const LOW_WOODS = [6, 7, 8, 9]; // small enough to stand in front of the farm
/** 0-2 trees, 3 tall tree, 4-5 dead trees with something in them, 6-7 bushes, 8 stump, 9 toadstools, 10 dead tree. Fits in 48 left and right, 112 up, 16 down. */
export function woods(c: C, kind: number) {
  reseed(kind * 5 + 2);
  if (kind < 4) {
    shadow(c, 37, 16, 2, 2, .55); trunk(c, 32, 6.5);
    const G = GREENS[kind === 3 ? 1 : kind], D = [G[1], G[2], dark(G[2], .35)], up = kind === 3 ? 12 : 0;
    for (const [x, y, r] of [[-20, -34, 16], [21, -35, 16], [0, -31, 15]]) blob(c, x, y, r, D);
    for (const [x, y, r] of [[-16, -50 - up * .4, 18], [17, -51 - up * .4, 17], [0, -43, 17], [1, -65 - up, 18]]) blob(c, x, y, r, G);
    if (up) blob(c, -2, -58, 16, G);
  } else if (kind < 6 || kind === 10) {
    shadow(c, 27, 11, 2, 2, .55); const cols = ['#a98d98', '#6b5061', '#33222f']; c.save(); if (kind === 5) c.scale(-1, 1);
    const b = (p: number[], w: number) => { st(c, p, '#2f1f2c', w + 2.4); st(c, p, '#75596a', w); st(c, p.map((v, i) => (i % 2 ? v : v - w * .22)), '#a98d98', w * .32); };
    trunk(c, 37, 6.5, cols); b([3, -33, 18, -44, 24, -64], 5); b([20, -52, 30, -54, 34, -62], 2.4); b([-3, -32, -18, -42, -27, -58], 5); b([-17, -45, -27, -44, -34, -48], 2.4); b([-24, -54, -24, -62, -19, -70], 2); b([0, -30, 4, -52, -2, -72], 7); b([1, -56, 8, -62, 9, -72], 2);
    if (kind === 4) { // sneakers thrown over a branch
      shape(c, () => c.ellipse(0, -20, 3.8, 5.2, 0, 0, TAU), '#1b1019', '#33222f', 1.2); for (const x of [-1.3, 1.5]) shape(c, () => c.ellipse(x, -21, .9, 1.1, 0, 0, TAU), '#ffd84d');
      st(c, [27, -55, 24, -46, 23, -40], '#eee', 1); st(c, [28, -55, 31, -46, 30, -37], '#eee', 1);
      for (const [x, y] of [[22, -37], [30, -34]]) { shape(c, () => { c.moveTo(x - 3, y - 5); c.lineTo(x + 1, y - 5); c.quadraticCurveTo(x + 2, y - 1, x + 7, y); c.lineTo(x + 7, y + 2); c.lineTo(x - 3, y + 2); c.closePath(); }, lin(c, x, y - 5, x, y + 2, '#ff7a6b', '#c22a33'), '#571018', 1); st(c, [x - 3, y + 2, x + 7, y + 2], '#fff', 1.6); }
    } else if (kind === 5) { // a guitar left leaning on the trunk
      c.save(); c.translate(-13, 1); c.rotate(.2); poly(c, [[-1.6, -14], [-1.4, -36], [1.4, -36], [1.6, -14]], '#5a3420'); poly(c, [[-2.4, -36], [-3, -43], [3.4, -44], [2.4, -36]], '#d8904a');
      shape(c, () => { c.moveTo(-3, -17); c.bezierCurveTo(-9, -20, -9, -10, -7, -9); c.bezierCurveTo(-13, -4, -9, 4, 0, 3.5); c.bezierCurveTo(9, 4, 13, -4, 7, -9); c.bezierCurveTo(9, -11, 9, -20, 3, -15); c.closePath(); }, rad(c, 0, -6, 13, '#ffd873', '#e0532f', '#5b1310'), '#2c0a08', 1.1); poly(c, [[-3, -12], [3, -12], [3, -10], [-3, -10]], '#f3efe2', INK, .5); poly(c, [[-3, -6], [3, -6], [3, -4], [-3, -4]], '#f3efe2', INK, .5); for (const x of [-.8, 0, .8]) st(c, [x, -2, x, -37], '#e6e9f2aa', .35); c.restore();
    }
    c.restore(); tuft(c, 10, 5, .7);
  } else if (kind < 8) { shadow(c, 23, 9, 0, 2, .5); const G = GREENS[kind - 6]; blob(c, -10, -8, 11, G); blob(c, 10, -8, 11, G); blob(c, 0, -14, 13, G); if (kind === 7) for (const [x, y, n] of [[-9, -10, 3], [3, -17, 0], [10, -7, 3], [-2, -6, 0]]) flower(c, x, y, n); }
  else if (kind === 8) { shadow(c, 18, 8); shape(c, () => { c.moveTo(-10, 2); c.lineTo(-8, -10); c.lineTo(8, -10); c.lineTo(11, 3); c.quadraticCurveTo(0, 7, -10, 2); }, lin(c, -9, 0, 9, 0, '#b88452', '#7c4c26', '#472610'), '#33190a', 1.1); oval(c, 0, -10, 8.3, 4, '#e8bd80', '#5d3818', 1); for (const r of [5.5, 2.8]) shape(c, () => c.ellipse(0, -10, r, r * .48, 0, 0, TAU), null, '#a8733e', .8); tuft(c, -13, 5, .8); shroom(c, 14, 5, .55); }
  else { tuft(c, -8, 5, .7); shroom(c, 0, 0, 1); shroom(c, 10, 4, .65); shroom(c, -7, 5, .45); }
}
/** A coin with a pick on it (menus use it too) */
export function coin(c: C, r: number) {
  reseed(2); shape(c, () => c.arc(0, 0, r, 0, TAU), lin(c, -r, -r, r, r, '#fff6b0', '#f2b92e', '#a8690f'), '#5d360a', r * .1); shape(c, () => c.arc(0, 0, r * .76, 0, TAU), rad(c, 0, 0, r * .8, '#ffe57a', '#e8a922'), '#a8690f', r * .07); pick(c, 0, 0, r / 17, 0, 0);
}
