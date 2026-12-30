// Riff Ranch artwork: everything is drawn with canvas paths, no image files.
// Things on tiles are drawn around the middle of their tile (0,0), y up the screen is negative. A tile is TW x TH.
import type { CropId } from './rules';

export const TW = 64, TH = 32;
type C = CanvasRenderingContext2D;
export const INK = '#241a2e';
const TAU = Math.PI * 2;

/** Tile coordinates (relative, may be fractions) and height to pixels */
const P = (x: number, y: number, z = 0): [number, number] => [(x - y) * TW / 2, (x + y) * TH / 2 - z];

function poly(c: C, pts: [number, number][], fill?: string | CanvasGradient, stroke: string | null = INK, lw = 1.6) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
}
function oval(c: C, x: number, y: number, rx: number, ry: number, fill?: string | null, stroke: string | null = INK, lw = 1.6, rot = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}
function line(c: C, pts: [number, number][], color: string, lw: number) {
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
}
/** An outlined stroke: dark underneath, colour on top */
function tube(c: C, draw: () => void, color: string, lw: number, edge = 3) {
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); draw(); c.strokeStyle = INK; c.lineWidth = lw + edge; c.stroke();
  c.beginPath(); draw(); c.strokeStyle = color; c.lineWidth = lw; c.stroke();
}
/** A box standing on the ground: corner (x,y), size (w,d) in tiles, from height z, h tall. Colours: top, left face, right face. */
function box(c: C, x: number, y: number, w: number, d: number, z: number, h: number, [top, left, right]: string[]) {
  poly(c, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], left);
  poly(c, [P(x + w, y + d, z), P(x + w, y, z), P(x + w, y, z + h), P(x + w, y + d, z + h)], right);
  poly(c, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], top);
}
/** Draw on a box's left face as if it were flat: u runs along x, v is height (pixels) */
function onLeft(c: C, x: number, y: number, z: number, fn: () => void) {
  const [px, py] = P(x, y, z);
  c.save(); c.transform(1, TH / TW, 0, 1, px, py); fn(); c.restore();
}
function onRight(c: C, x: number, y: number, z: number, fn: () => void) {
  const [px, py] = P(x, y, z);
  c.save(); c.transform(1, -TH / TW, 0, 1, px, py); fn(); c.restore();
}
const shadow = (c: C, rx: number, ry: number, x = 0, y = 2) => oval(c, x, y, rx, ry, '#1d2a1840', null);

// ---------- ground ----------
export function grassTile(c: C, x: number, y: number, seed: number) {
  const base = (x + y) % 2 ? '#8cc152' : '#83b84b';
  poly(c, [[0, -TH / 2], [TW / 2, 0], [0, TH / 2], [-TW / 2, 0]], base, base, 1);
  const r = (n: number) => ((seed * (n * 31 + 7)) % 97) / 97;
  for (let i = 0; i < 2 + seed % 2; i++) {
    const gx = (r(i) - .5) * 34, gy = (r(i + 5) - .5) * 14;
    line(c, [[gx - 2, gy - 3], [gx, gy], [gx + 2, gy - 4]], '#6ba23c', 1.3);
  }
  if (seed % 11 === 0) { oval(c, 9, 2, 2, 2, '#fff3d6', null); oval(c, 9, 2, .8, .8, '#ffc93c', null); }
  if (seed % 17 === 0) { oval(c, -10, -2, 2, 2, '#ff8f7e', null); oval(c, -10, -2, .8, .8, '#fff3d6', null); }
}
export function plotTile(c: C, wet: boolean) {
  const s = .46;
  const soil = wet ? ['#5a3a30', '#432a26', '#3a2422'] : ['#8a5a3c', '#6b4430', '#5c392a'];
  box(c, -s, -s, s * 2, s * 2, 0, 4, soil);
  for (const t of [-.25, 0, .25]) line(c, [P(-s + .1, t, 4), P(s - .1, t, 4)], wet ? '#3f2723' : '#6b4430', 2.4);
}

// ---------- crops ----------
const PICKS = ['#ff5d4a', '#2fb8ac', '#ffc93c', '#8f6bd6'];
function pickShape(c: C, x: number, y: number, s: number, rot: number, fill: string) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  c.beginPath(); c.moveTo(0, 8); c.quadraticCurveTo(-3, 6, -7, -2); c.quadraticCurveTo(-9, -8, 0, -8); c.quadraticCurveTo(9, -8, 7, -2); c.quadraticCurveTo(3, 6, 0, 8); c.closePath();
  c.fillStyle = fill; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6 / s; c.stroke();
  c.beginPath(); c.moveTo(-4, -5); c.quadraticCurveTo(0, -6.500, 3, -5.500); c.strokeStyle = '#ffffff99'; c.lineWidth = 1.3; c.stroke();
  c.restore();
}
function leaf(c: C, x: number, y: number, len: number, ang: number, fill = '#4e9a3f') {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len / 2, -len * .38, len, 0); c.quadraticCurveTo(len / 2, len * .3, 0, 0); c.closePath();
  c.fillStyle = fill; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.4; c.stroke(); c.restore();
}
function sprout(c: C, x: number, y: number) {
  line(c, [[x, y], [x, y - 6]], INK, 3.6); line(c, [[x, y], [x, y - 6]], '#4e9a3f', 1.8);
  leaf(c, x, y - 5, 7, -.5, '#7cc552'); leaf(c, x, y - 5, 7, Math.PI + .5, '#7cc552');
}
/** stage 0 seeds, 1 sprout, 2 half grown, 3 ready */
export function crop(c: C, id: CropId, stage: number) {
  c.save(); c.translate(0, -4); c.scale(1.18, 1.18);
  if (stage === 0) { for (const [x, y] of [P(-.22, -.1), P(.18, -.18), P(.1, .22), P(-.12, .24)]) { oval(c, x, y, 5, 2.6, '#a87048', INK, 1.2); } c.restore(); return; }
  if (stage === 1) { for (const [x, y] of [P(-.2, -.12), P(.22, -.1), P(.02, .24)]) sprout(c, x, y); c.restore(); return; }
  const full = stage === 3;
  if (id === 'pick') {
    for (const [i, [x, y]] of [P(-.24, -.14), P(.2, -.2), P(.04, .24)].entries()) {
      const tall = full ? 15 + (i === 2 ? 3 : 0) : 10;
      tube(c, () => { c.moveTo(x, y); c.quadraticCurveTo(x + 2, y - tall / 2, x, y - tall); }, '#4e9a3f', 2);
      leaf(c, x, y - 4, 8, -.4); leaf(c, x, y - 4, 8, Math.PI + .4);
      pickShape(c, x, y - tall - 3, full ? 1 : .55, (i - 1) * .22 + Math.PI * 0, full ? PICKS[i] : '#a8d672');
    }
  } else if (id === 'stick') {
    for (const [i, [x, y]] of [P(-.26, -.1), P(.02, -.22), P(.26, -.02), P(-.02, .22)].entries()) {
      const tall = (full ? 36 : 20) - (i % 2) * 5, lean = (i - 1.5) * 1.6;
      tube(c, () => { c.moveTo(x, y); c.lineTo(x + lean, y - tall); }, full ? '#efc88b' : '#c3cf7c', 4);
      for (const t of [.33, .66]) line(c, [[x + lean * t - 2, y - tall * t], [x + lean * t + 2, y - tall * t]], '#a9783f', 1.2);
      if (full) oval(c, x + lean, y - tall - 2, 3.200, 4, '#fff0cf', INK, 1.5);
      leaf(c, x, y - 2, 9, -.35); leaf(c, x, y - 2, 9, Math.PI + .35);
    }
  } else if (id === 'string') {
    // a headstock for a trellis, with wound strings growing round it
    const h = full ? 40 : 26;
    tube(c, () => { c.moveTo(0, 2); c.lineTo(0, -h); }, '#8a5a3c', 6);
    if (full) poly(c, [[-5, -h + 4], [-8, -h - 8], [-3, -h - 16], [6, -h - 13], [7, -h + 1], [4, -h + 6]], '#5b3a29');
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      const y = -h - 9 + i * 6; if (full) { line(c, [[s * 5, y], [s * 10, y]], INK, 2.4); oval(c, s * 11, y, 2.8, 2, '#d9dde6', INK, 1.2); }
    }
    for (const [i, col] of ['#d3d8e2', '#e0a94f', '#d3d8e2'].entries()) {
      tube(c, () => { c.moveTo(-14 + i * 13, 3 + (i === 1 ? 4 : 0)); for (let k = 0; k < (full ? 4 : 2); k++) { const y = -2 - k * 9 - i * 2, s = (k + i) % 2 ? 1 : -1; c.quadraticCurveTo(s * 14, y - 2, s * -4, y - 7); } }, col, 1.9, 2.4);
    }
    if (full) for (const [x, y] of [[-10, -12], [11, -20], [-9, -30]]) { oval(c, x, y, 5, 5, null, INK, 4.4); oval(c, x, y, 5, 5, null, '#ffd873', 2); }
    leaf(c, -2, 0, 11, Math.PI + .3); leaf(c, 2, 0, 11, -.3);
  } else if (id === 'cymbal') {
    const h = full ? 38 : 22;
    tube(c, () => { c.moveTo(0, 2); c.quadraticCurveTo(4, -h / 2, 0, -h); }, '#4e9a3f', 3.4);
    leaf(c, 1, -7, 15, -.45); leaf(c, 1, -12, 15, Math.PI + .5);
    if (full) {
      for (let i = 0; i < 13; i++) { const a = i / 13 * TAU; c.save(); c.translate(Math.cos(a) * 14, -h - 6 + Math.sin(a) * 13); c.rotate(a); oval(c, 0, 0, 6.500, 3.600, i % 2 ? '#ffb52e' : '#ffc93c', INK, 1.3); c.restore(); }
      const g = c.createRadialGradient(-4, -h - 11, 1, 0, -h - 6, 15); g.addColorStop(0, '#fff6c9'); g.addColorStop(.45, '#eebc4a'); g.addColorStop(1, '#b57a22');
      oval(c, 0, -h - 6, 13, 12, null); c.fillStyle = g; c.fill();
      for (const r of [10, 7.500]) oval(c, 0, -h - 6, r, r * .92, null, '#8f5d1888', .9);
      oval(c, 0, -h - 6, 4, 3.700, '#ffe39a', INK, 1.2); oval(c, 0, -h - 6, 1.200, 1.100, INK, null);
    } else oval(c, 0, -h - 4, 7, 8, '#7cc552');
  } else {
    // a little grave with something stirring in it
    oval(c, 0, 2, 20, 8, '#6b4430');
    poly(c, [[-12, 0], [-12, -20], [-9, -27], [0, -30], [9, -27], [12, -20], [12, 0]], '#9a9bb0');
    line(c, [[-6, -19], [0, -11], [6, -19]], '#5d5b78', 2); line(c, [[0, -24], [0, -11]], '#5d5b78', 2);
    line(c, [[-9, -4], [-5, -7], [-7, -10]], '#6f6e8a', 1.3);
    if (full) hornsHand(c, 14, 4, 1);
    else oval(c, 14, 4, 4, 2.500, '#8a5a3c', INK, 1.2);
  }
  c.restore();
}
function hornsHand(c: C, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s);
  oval(c, 0, 1, 8, 3.500, '#8a5a3c');
  tube(c, () => { c.moveTo(0, 0); c.lineTo(0, -10); }, '#9fce8b', 5);
  tube(c, () => { c.moveTo(-3.500, -13); c.lineTo(-5, -22); }, '#9fce8b', 2.6);
  tube(c, () => { c.moveTo(3.500, -13); c.lineTo(5, -21); }, '#9fce8b', 2.6);
  oval(c, 0, -12, 5.500, 5, '#9fce8b'); line(c, [[-2, -13], [2, -13]], INK, 1.2);
  poly(c, [[-4.500, -7], [4.500, -7], [4.500, -3], [-4.500, -3]], '#2b2438', INK, 1.200);
  for (const i of [-2.500, 0, 2.500]) oval(c, i, -5, .9, .9, '#e8e9f2', null);
  c.restore();
}

// ---------- decorations. (0,0) is the middle of the footprint; w and d are its size in tiles, unflipped ----------
/** Lamps that glow after dark: x, y, radius, colour (from the middle of the footprint) */
export const GLOWS: Record<string, [number, number, number, string][]> = {
  lights: [[0, -46, 70, '#ffcf6b']], barrel: [[0, -28, 80, '#ff8a3c']], amp: [[4, -14, 26, '#ff5d4a']], van: [[38, 2, 46, '#ffe9a8']], wall: [[0, -30, 60, '#ff5d4a']],
  stage: [[-60, -80, 120, '#ff5d9a'], [10, -60, 130, '#5dd7ff'], [70, -90, 110, '#ffc93c']], pond: [[0, 0, 60, '#5dd7ff']],
};
function speaker(c: C, x: number, y: number, r: number) { oval(c, x, y, r, r, '#3b3348', INK, 1.3); oval(c, x, y, r * .62, r * .62, '#57506b', null); oval(c, x, y, r * .26, r * .26, '#231c30', null); }
function ampBox(c: C, x: number, y: number, w: number, d: number, z: number, h: number, skin = ['#3a3350', '#2c2640', '#221d33']) {
  box(c, x, y, w, d, z, h, skin);
  const pw = w * TW / 2;
  onLeft(c, x, y + d, z, () => {
    poly(c, [[3, -3], [pw - 3, -3], [pw - 3, -h + 9], [3, -h + 9]], '#c9b48a', INK, 1.2);
    c.save(); c.beginPath(); c.rect(3.500, -h + 9.500, pw - 7, h - 13); c.clip();
    for (let i = -h; i < pw; i += 3) line(c, [[i, 0], [i + h, -h]], '#a08a62', .7);
    c.restore();
    for (let i = 0; i < 4; i++) oval(c, 6 + i * (pw - 12) / 3, -h + 5, 1.500, 1.500, '#ffe39a', null);
    oval(c, pw - 5, -h + 5, 1.300, 1.300, '#ff5d4a', null);
  });
}
function wheel(c: C, x: number, y: number) { oval(c, x, y, 6.500, 8, '#2b2438'); oval(c, x, y, 3, 3.800, '#d9dde6', INK, 1); }

export function deco(c: C, id: string, t = 0) {
  switch (id) {
    case 'fence': {
      for (const [x, y] of [P(-.42, 0), P(.42, 0)]) {
        // a quarter-inch jack standing on its cable end
        shadow(c, 7, 3, x, y + 1);
        poly(c, [[x - 4.500, y], [x - 4.500, y - 14], [x + 4.500, y - 14], [x + 4.500, y]], '#3a3350');
        line(c, [[x - 2, y - 3], [x - 2, y - 11]], '#6f6788', 1.4);
        poly(c, [[x - 3, y - 14], [x - 3, y - 24], [x + 3, y - 24], [x + 3, y - 14]], '#d9dde6'); line(c, [[x - 3, y - 18], [x + 3, y - 18]], INK, 1.6);
        poly(c, [[x - 2, y - 24], [x - 3, y - 27], [x, y - 31], [x + 3, y - 27], [x + 2, y - 24]], '#eef0f6');
      }
      const [a, b] = [P(-.42, 0), P(.42, 0)];
      for (const z of [6, 12]) tube(c, () => { c.moveTo(a[0] + 4, a[1] - z); c.quadraticCurveTo(0, 5 - z + 3, b[0] - 4, b[1] - z); }, '#ff5d4a', 2.2, 2.4);
      break;
    }
    case 'vinyl': {
      oval(c, 0, 1.500, 25, 12.500, '#14101c', null); oval(c, 0, 0, 25, 12.500, '#2b2438');
      for (const r of [21, 17, 13]) oval(c, 0, 0, r, r / 2, null, '#4a4260', 1);
      oval(c, 0, 0, 9, 4.500, '#ff5d4a', INK, 1.2); oval(c, 0, 0, 1.600, .9, '#fff3d6', null);
      c.beginPath(); c.ellipse(0, 0, 19, 9.500, 0, -2.6, -2); c.strokeStyle = '#ffffff55'; c.lineWidth = 3; c.stroke();
      break;
    }
    case 'lights': {
      shadow(c, 9, 4);
      tube(c, () => { c.moveTo(0, 0); c.lineTo(0, -52); }, '#8a5a3c', 4);
      const ends: [number, number][] = [[-27, -26], [27, -26], [-13, -14], [13, -14]];
      for (const [x, y] of ends) { c.beginPath(); c.moveTo(0, -52); c.quadraticCurveTo(x * .35, (y - 52) / 2 + 12, x, y); c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke(); }
      let n = 0;
      for (const [x, y] of ends) for (const k of [.35, .68, 1]) {
        const qx = 2 * (1 - k) * k * x * .35 + k * k * x, qy = (1 - k) ** 2 * -52 + 2 * (1 - k) * k * ((y - 52) / 2 + 12) + k * k * y;
        oval(c, qx, qy + 3, 3.200, 3.800, ['#ffe08a', '#ff8f7e', '#8fe3d8', '#ffe08a', '#c3a6ff'][n++ % 5], INK, 1.2);
      }
      oval(c, 0, -54, 3.500, 3.500, '#ffc93c');
      break;
    }
    case 'amp': shadow(c, 24, 11); ampBox(c, -.33, -.25, .66, .5, 0, 30); tube(c, () => { const [x, y] = P(0, 0, 30); c.moveTo(x - 6, y); c.quadraticCurveTo(x, y - 7, x + 6, y); }, '#c9b48a', 2, 2.4); break;
    case 'barrel': {
      shadow(c, 18, 8);
      poly(c, [[-13, -2], [-13, -26], [13, -26], [13, -2]], '#7a5a4c', null);
      c.beginPath(); c.ellipse(0, -2, 13, 6, 0, 0, Math.PI); c.fillStyle = '#7a5a4c'; c.fill();
      line(c, [[-13, -26], [-13, -2]], INK, 1.6); line(c, [[13, -26], [13, -2]], INK, 1.6);
      for (const y of [-2, -10, -18]) { c.beginPath(); c.ellipse(0, y, 13, 6, 0, 0, Math.PI); c.strokeStyle = y === -2 ? INK : '#5a4038'; c.lineWidth = 1.7; c.stroke(); }
      for (const [x, y] of [[-6, -10], [1, -8], [7, -11]]) oval(c, x, y, 1.900, 2.600, '#ffb52e', INK, 1);
      oval(c, 0, -26, 13, 6, '#3a2422');
      const f = Math.sin(t * 7) * 2, f2 = Math.cos(t * 9) * 2;
      c.beginPath(); c.moveTo(-10, -26); c.quadraticCurveTo(-13, -38, -5 + f, -46 - f2); c.quadraticCurveTo(-3, -39, 0, -41); c.quadraticCurveTo(1 + f2, -50, 5 - f, -53); c.quadraticCurveTo(6, -42, 10, -37); c.quadraticCurveTo(12, -30, 9, -25); c.quadraticCurveTo(0, -21, -10, -26);
      c.fillStyle = '#ff7a2f'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
      c.beginPath(); c.moveTo(-5, -25); c.quadraticCurveTo(-6, -33, 0 + f / 2, -39); c.quadraticCurveTo(6, -32, 5, -25); c.closePath(); c.fillStyle = '#ffd45c'; c.fill();
      break;
    }
    case 'drums': {
      shadow(c, 29, 13);
      oval(c, 0, -2, 28, 13, '#a3465f', INK, 1.4); oval(c, 0, -2, 23, 10.500, null, '#ffcf6b', 1.2);
      line(c, [[-21, -4], [-19, -40]], INK, 2); line(c, [[21, -4], [19, -42]], INK, 2);
      const drum = (x: number, y: number, r: number, h: number) => { poly(c, [[x - r, y], [x - r, y - h], [x + r, y - h], [x + r, y]], '#2fb8ac', null); c.beginPath(); c.ellipse(x, y, r, r * .45, 0, 0, Math.PI); c.fillStyle = '#2fb8ac'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke(); line(c, [[x - r, y], [x - r, y - h]], INK, 1.6); line(c, [[x + r, y], [x + r, y - h]], INK, 1.6); oval(c, x, y - h, r, r * .45, '#fff3d6'); };
      oval(c, 1, -17, 15, 15, '#20867e'); oval(c, -2, -15, 14.500, 14.500, '#2fb8ac'); oval(c, -2, -15, 11.500, 11.500, '#fff3d6', INK, 1.4);
      pickShape(c, -2, -15, .7, 0, '#ff5d4a');
      drum(-9, -30, 7.500, 7); drum(8, -31, 7.500, 7); drum(19, -5, 8, 12); drum(-19, -5, 7.500, 8);
      oval(c, -19, -41, 12, 3.800, '#eebc4a', INK, 1.5, -.18); oval(c, 19, -43, 12, 3.800, '#eebc4a', INK, 1.5, .18);
      break;
    }
    case 'pond': {
      // a guitar-shaped pool, neck pointing up the farm
      const g = (grow: number) => {
        c.beginPath(); c.moveTo(-30 - grow, 12); c.bezierCurveTo(-44 - grow, 30 + grow * .5, 8, 34 + grow, 12 + grow, 16);
        c.bezierCurveTo(14, 9, 30 + grow, 14 + grow, 31 + grow, 0); c.bezierCurveTo(31, -12 - grow, 10, -13 - grow, 0, -6 - grow * .6);
        c.bezierCurveTo(-8, -2 - grow, -24, 0 - grow, -30 - grow, 12); c.closePath();
      };
      const stone = '#b9b7c6';
      poly(c, [[14, -4], [44, -21], [50, -18], [22, 1]], stone); poly(c, [[17, -4], [44, -19], [47, -17.500], [22, -2]], '#4cc0e0', null);
      poly(c, [[43, -21], [50, -27], [57, -23], [51, -17]], '#8a5a3c');
      g(4); c.fillStyle = stone; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.7; c.stroke();
      g(0); c.fillStyle = '#4cc0e0'; c.fill(); c.strokeStyle = '#2a7d9c'; c.lineWidth = 1.4; c.stroke();
      oval(c, 6, 6, 7, 3.500, '#2a7d9c', null); oval(c, 6, 6, 5, 2.300, '#1f6480', null);
      for (const [k, col] of ['#ff7a2f', '#fff3d6', '#ff5d4a'].entries()) {
        const a = t * .5 + k * 2.1, x = -10 + Math.cos(a) * 15, y = 14 + Math.sin(a) * 6, r = Math.atan2(Math.cos(a) * 6, -Math.sin(a) * 15);
        c.save(); c.translate(x, y); c.rotate(r); poly(c, [[-5, 0], [-9, -3], [-9, 3]], col, null); oval(c, 0, 0, 5.500, 2.400, col, null); c.restore();
      }
      c.beginPath(); c.ellipse(-16, 11, 9, 3, -.2, Math.PI, 5); c.strokeStyle = '#ffffff99'; c.lineWidth = 1.6; c.stroke();
      oval(c, 20, 0, 6, 3, '#4e9a3f', INK, 1.2); oval(c, 21, -2, 2.500, 2, '#ff9ac0', INK, 1);
      break;
    }
    case 'van': {
      shadow(c, 50, 22);
      const a: [number, number, number, number] = [-.92, -.36, 1.84, .72];
      box(c, ...a, 6, 17, ['#f2e4c4', '#e46a4e', '#c9533c']);
      box(c, -.9, -.34, 1.5, .68, 23, 17, ['#fff3d6', '#f2e4c4', '#dcc9a0']);
      onLeft(c, -.9, .34, 23, () => { for (const x of [4, 19, 34]) poly(c, [[x, -3], [x + 11, -3], [x + 11, -13], [x, -13]], '#7fd0e0', INK, 1.3); });
      onRight(c, .6, .34, 23, () => poly(c, [[2, -2], [20, -2], [19, -13], [3, -13]], '#a8e4ee', INK, 1.3));
      onLeft(c, -.92, .36, 6, () => { line(c, [[1, -11], [57, -11]], '#fff3d6', 2.4); line(c, [[26, -1], [26, -16]], '#8f3626', 1.2); pickShape(c, 40, -6, .55, 0, '#ffc93c'); });
      onRight(c, .92, .36, 6, () => { oval(c, 4, -9, 2.700, 3, '#ffe9a8', INK, 1.2); oval(c, 18.500, -9, 2.700, 3, '#ffe9a8', INK, 1.2); line(c, [[8, -7], [15, -7]], INK, 2); line(c, [[1, -2], [22, -2]], '#d9dde6', 2.6); });
      const w1 = P(-.55, .37, 5), w2 = P(.5, .37, 5); wheel(c, ...w1); wheel(c, ...w2);
      box(c, -.6, -.2, .5, .4, 40, 7, ['#8a5a3c', '#6b4430', '#5c392a']); box(c, 0, -.2, .4, .4, 40, 9, ['#3a3350', '#2c2640', '#221d33']);
      break;
    }
    case 'ramp': {
      shadow(c, 78, 36);
      const prof = (k: number): number => 34 * Math.pow(Math.abs(k), 2.6) + 2; // height across x, k from -1 to 1
      const xs = Array.from({ length: 25 }, (_, i) => -1.4 + i * 2.8 / 24), z = (x: number) => prof(Math.min(1, Math.max(-1, x / 1.15)));
      const back = -.85, front = .85;
      // surface, strip by strip
      for (let i = 0; i < xs.length - 1; i++) {
        const k = (xs[i] + 1.4) / 2.8; const l = 74 + Math.round(10 * Math.cos(k * Math.PI));
        const col = `hsl(32 46% ${l - 6}%)`;
        poly(c, [P(xs[i], back, z(xs[i])), P(xs[i + 1], back, z(xs[i + 1])), P(xs[i + 1], front, z(xs[i + 1])), P(xs[i], front, z(xs[i]))], col, col, 1);
      }
      for (const y of [-.4, .1, .5]) line(c, xs.map((x) => P(x, y, z(x))), '#a9783f66', 1);
      poly(c, [P(-1.4, front, 0), ...xs.map((x) => P(x, front, z(x))), P(1.4, front, 0)], '#8f6bd6');
      poly(c, [P(1.4, front, 0), P(1.4, back, 0), P(1.4, back, z(1.4)), P(1.4, front, z(1.4))], '#6f4fb0');
      line(c, xs.map((x) => P(x, back, z(x))), INK, 1.6);
      for (const x of [-1.15, 1.15]) { line(c, [P(x, back, z(x)), P(x, front, z(x))], INK, 4); line(c, [P(x, back, z(x)), P(x, front, z(x))], '#d9dde6', 2); }
      onLeft(c, -1.4, front, 0, () => { pickShape(c, 9, -11, .8, .3, '#ffc93c'); pickShape(c, 81, -11, .8, -.3, '#ff5d4a'); });
      break;
    }
    case 'wall': {
      shadow(c, 48, 21);
      for (const z of [0, 24, 48]) for (const x of [-.92, -.3, .32]) {
        box(c, x, -.34, .6, .68, z, 24, ['#3a3350', '#2c2640', '#221d33']);
        onLeft(c, x, .34, z, () => { if (z === 48) { poly(c, [[2, -4], [17, -4], [17, -20], [2, -20]], '#e8c36a', INK, 1.1); for (let i = 0; i < 4; i++) oval(c, 4.500 + i * 3.400, -8, 1.300, 1.300, INK, null); line(c, [[4, -15], [15, -15]], '#a9783f', 2.4); } else for (const [a, b] of [[5.500, -6.500], [13.500, -6.500], [5.500, -17], [13.500, -17]]) speaker(c, a, b, 4.200); });
      }
      const p = P(.1, 0, 72); hornsHand(c, p[0], p[1] + 2, 1.1);
      break;
    }
    case 'stage': {
      shadow(c, 118, 56, 0, 4);
      box(c, -1.9, -1.4, 3.8, 2.8, 0, 16, ['#7b5f8a', '#4a3a63', '#3a2d50']);
      for (let i = 1; i < 8; i++) line(c, [P(-1.9 + i * .475, -1.4, 16), P(-1.9 + i * .475, 1.4, 16)], '#6a5079', 1.2);
      // screen at the back
      poly(c, [P(-1.8, -1.3, 16), P(1.8, -1.3, 16), P(1.8, -1.3, 96), P(-1.8, -1.3, 96)], '#231c30');
      onLeft(c, -1.7, -1.3, 24, () => {
        const g = c.createLinearGradient(0, -66, 0, 0); g.addColorStop(0, '#ff5d9a'); g.addColorStop(.55, '#ff8a3c'); g.addColorStop(1, '#ffc93c');
        poly(c, [[0, 0], [109, 0], [109, -66], [0, -66]], g, INK, 1.4);
        c.save(); c.translate(54, -34); for (let i = 0; i < 14; i++) { c.rotate(TAU / 14); poly(c, [[-3, -14], [3, -14], [7, -60], [-7, -60]], '#ffffff20', null); } c.restore();
        c.save(); c.translate(54, -20); c.scale(1.9, 1.9); hornsHand(c, 0, 9, 1); c.restore();
      });
      // side truss and roof
      const pole = (x: number, y: number) => { const a = P(x, y, 16), b = P(x, y, 106); line(c, [a, b], INK, 7); line(c, [a, b], '#d9dde6', 4); for (let i = 0; i < 9; i++) line(c, [[a[0] - 2, a[1] - i * 10], [a[0] + 2, a[1] - i * 10 - 6]], '#7d7a94', 1.2); };
      pole(-1.8, -1.3); pole(1.8, -1.3);
      const roof = ['#ff5d4a', '#d8432f', '#b8321f'];
      box(c, -1.95, -1.45, 3.9, .2, 104, 9, roof); box(c, -1.95, -1.25, .2, 2.45, 104, 9, roof);
      ampBox(c, -1.55, -1.05, .7, .45, 16, 34); ampBox(c, .8, -1.05, .7, .45, 16, 34);
      c.save(); const dp = P(0, -.35, 16); c.translate(dp[0], dp[1]); c.scale(.9, .9); deco(c, 'drums'); c.restore();
      pole(-1.8, 1.25); pole(1.8, 1.25);
      box(c, 1.75, -1.25, .2, 2.45, 104, 9, roof); box(c, -1.95, 1.2, 3.9, .2, 104, 9, roof);
      onLeft(c, -1.95, 1.4, 104, () => { for (let i = 0; i < 13; i++) poly(c, [[i * 9.600, 0], [i * 9.600 + 9.600, 0], [i * 9.600 + 4.800, 9]], i % 2 ? '#ffc93c' : '#fff3d6', INK, 1.1); });
      for (const [i, x] of [-1.4, -.5, .4, 1.3].entries()) { const [px, py] = P(x, 1.35, 100); const col = ['#ff9ac0', '#8fe3ff', '#ffe08a', '#c3a6ff'][i]; const [gx, gy] = P(x * .8, .2, 16); c.globalAlpha = .2 + .1 * Math.sin(t * 2 + i); poly(c, [[px - 3, py], [px + 3, py], [gx + 16, gy], [gx - 16, gy]], col, null); c.globalAlpha = 1; oval(c, px, py, 5, 5, '#2c2640'); oval(c, px, py + 2, 3, 2.600, col, null); }
      const m = P(.1, .95, 16); line(c, [m, [m[0], m[1] - 26]], INK, 2.2); oval(c, m[0], m[1] - 28, 3.200, 4, '#8a8aa0', INK, 1.3); oval(c, m[0], m[1], 6, 3, '#2c2640', INK, 1);
      break;
    }
  }
}

// ---------- metalhead zombies ----------
export interface Look { skin: string; hair: string; vest: string; tee: string; pants: string; patch: string }
export function lookOf(n: number): Look {
  const pick = <T>(a: T[], k: number) => a[Math.floor(n / k) % a.length];
  return {
    skin: pick(['#9fce8b', '#a9c9a4', '#8fc4a0', '#b4cf8a'], 1), hair: pick(['#2b2438', '#6b3a26', '#c98b3a', '#8d2f3c', '#3b4a6b'], 4),
    vest: pick(['#4d6f9e', '#3a3350', '#5c7fa8'], 20), tee: pick(['#2b2438', '#7a2f45', '#3c3a4f'], 60), pants: pick(['#3b4a6b', '#4a4260', '#2c2640'], 180), patch: pick(['#ff5d4a', '#ffc93c', '#2fb8ac', '#ff9ac0'], 540),
  };
}
export interface Pose { walk: number; bang: number; face: 1 | -1; back: boolean; horns: boolean; blink: boolean }
/** walk: phase in radians (0 standing); bang: 0..1 how far the head is thrown forward */
export function zombie(c: C, L: Look, p: Pose) {
  const s = Math.sin(p.walk), bob = Math.abs(Math.cos(p.walk)) * 1.5 * (p.walk ? 1 : 0);
  oval(c, 0, 0, 12, 5, '#1d2a1850', null);
  c.save(); c.scale(p.face, 1);
  // legs, a shuffle more than a step
  for (const k of [-1, 1]) { const lift = Math.max(0, s * k) * 3; poly(c, [[k * 4.500 - 3.500, -10], [k * 4.500 + 3.500, -10], [k * 4.500 + 3.500 + s * k, -1 - lift], [k * 4.500 - 3.500 + s * k, -1 - lift]], L.pants, INK, 1.4); oval(c, k * 4.500 + 1 + s * k, -1 - lift, 5, 2.800, '#f4efe4', INK, 1.4); }
  c.translate(0, -bob);
  const arm = (x: number, up: boolean) => {
    if (up) { tube(c, () => { c.moveTo(x, -19); c.lineTo(x + Math.sign(x) * 5, -33); }, L.skin, 4); c.save(); c.translate(x + Math.sign(x) * 5, -35); tube(c, () => { c.moveTo(-2, -2); c.lineTo(-3, -8); c.moveTo(2, -2); c.lineTo(3, -8); }, L.skin, 1.8, 2.2); oval(c, 0, 0, 3.600, 3.400, L.skin, INK, 1.3); c.restore(); }
    else tube(c, () => { c.moveTo(x, -19); c.quadraticCurveTo(x + 6, -17 + s * 1.5, x + 9, -19 + s * 2); }, L.skin, 4);
  };
  arm(-8, p.horns);
  // body: tee under an open vest
  c.beginPath(); c.moveTo(-8, -9); c.quadraticCurveTo(-10, -20, -6, -23); c.lineTo(6, -23); c.quadraticCurveTo(10, -20, 8, -9); c.closePath(); c.fillStyle = p.back ? L.vest : L.tee; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
  if (p.back) { poly(c, [[-5, -20], [5, -20], [5, -12], [-5, -12]], L.patch, INK, 1); pickShape(c, 0, -16, .38, 0, '#fff3d6'); }
  else {
    poly(c, [[-8.300, -9], [-9, -19], [-6, -23], [-3, -23], [-3.500, -9]], L.vest, INK, 1.3); poly(c, [[8.300, -9], [9, -19], [6, -23], [3, -23], [3.500, -9]], L.vest, INK, 1.3);
    oval(c, 6, -16, 1.800, 1.800, L.patch, null); poly(c, [[-7.500, -18], [-4.500, -18], [-4.500, -15], [-7.500, -15]], L.patch, null);
    line(c, [[-1.500, -18], [0, -14], [1.500, -18]], '#e8e9f2', 1);
  }
  if (!p.back) arm(7, p.horns);
  // big head, hung a little; it swings down when headbanging
  c.translate(1 + p.bang * 5, -24 + p.bang * 5); c.rotate(p.bang * .75 + (p.walk ? s * .05 : 0));
  const sway = p.walk ? s * 1.5 : 0, fly = p.bang * 9;
  // hair behind
  c.beginPath(); c.moveTo(-13, -12); c.bezierCurveTo(-19 - fly * .3, 0, -16 + sway, 9 - fly, -13 + sway, 11 - fly * .6); c.lineTo(-8 + sway, 7); c.lineTo(-4 + sway, 12 - fly * .3); c.lineTo(3 + sway, 7); c.lineTo(9 + sway, 11); c.bezierCurveTo(16, 6, 16, -4, 13, -12); c.closePath(); c.fillStyle = L.hair; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
  if (!p.back) {
    oval(c, 0, -9, 13.500, 12.500, L.skin);
    oval(c, 12, -7, 2.600, 3.400, L.skin, INK, 1.3);
    // one sleepy eye; the other is behind the hair
    if (p.blink) line(c, [[3, -8], [6, -7], [9, -8]], INK, 1.6);
    else { oval(c, 6, -8.500, 4.300, 4.600, '#fffbe9', INK, 1.4); oval(c, 7, -7.500, 1.800, 2, INK, null); oval(c, 7.600, -8.300, .6, .6, '#fff', null); c.beginPath(); c.ellipse(6, -8.500, 4.300, 4.600, 0, Math.PI, TAU); c.fillStyle = shade(L.skin); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.4; c.stroke(); line(c, [[1.700, -8.500], [10.300, -8.500]], INK, 1.4); }
    oval(c, 9, -3, 2.200, 1.300, '#ff9a8a88', null);
    line(c, [[1, -1.500], [4, -.5], [7, -1.500]], INK, 1.4); poly(c, [[3, -.8], [5, -.8], [4.600, 1.300], [3.300, 1.300]], '#fffbe9', INK, .9);
    line(c, [[10, -15], [6.500, -17]], '#5d8a55', 1.2);
    // fringe falling over half the face
    c.beginPath(); c.moveTo(12.500, -14); c.bezierCurveTo(9, -25, -10, -26, -14, -13); c.bezierCurveTo(-17, -4, -14 + sway, 4, -11 + sway, 8 - fly * .4); c.lineTo(-8 + sway, 3); c.lineTo(-5 + sway, 7 - fly * .3); c.bezierCurveTo(-1, 0, -1, -9, 3, -15); c.quadraticCurveTo(8, -17, 12.500, -14); c.closePath();
  } else { c.beginPath(); c.moveTo(14, -12); c.bezierCurveTo(11, -26, -11, -26, -14, -12); c.bezierCurveTo(-17, 0, -14 + sway, 9, -10 + sway, 11); c.lineTo(-5 + sway, 7); c.lineTo(0 + sway, 12); c.lineTo(5 + sway, 7); c.lineTo(10 + sway, 11); c.bezierCurveTo(15, 6, 16, -4, 14, -12); c.closePath(); }
  c.fillStyle = L.hair; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
  c.beginPath(); c.moveTo(-9, -16); c.quadraticCurveTo(-4, -21, 3, -20); c.strokeStyle = '#ffffff40'; c.lineWidth = 2; c.stroke();
  c.restore();
}
const shade = (hex: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * .84).toString(16).padStart(2, '0')).join('');

// ---------- around the farm ----------
export function pine(c: C, s = 1) {
  c.save(); c.scale(s, s); oval(c, 0, 1, 18, 7, '#1d2a1838', null);
  poly(c, [[-4, 0], [-4, -12], [4, -12], [4, 0]], '#6b4430');
  for (const [w, y, h] of [[22, -9, 26], [18, -24, 23], [13, -38, 20]]) { c.beginPath(); c.moveTo(-w, y); c.quadraticCurveTo(0, y + 7, w, y); c.quadraticCurveTo(5, y - h * .6, 0, y - h); c.quadraticCurveTo(-5, y - h * .6, -w, y); c.closePath(); c.fillStyle = '#4b8a5a'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.7; c.stroke(); }
  c.restore();
}
/** A coin with a pick on it (menus use it too) */
export function coin(c: C, r: number) { oval(c, 0, 0, r, r, '#ffc93c', INK, r * .16); oval(c, 0, 0, r * .74, r * .74, null, '#c98b1e', r * .1); pickShape(c, 0, 0, r / 17, 0, '#c98b1e'); }
