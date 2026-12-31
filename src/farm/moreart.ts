// Drawings for the early, mid and late game that came with version 4: new crops, junk, the road with its sign and order board,
// logos, the tour bus, the venue, mythic zombies and everything in the Underworld. Same style as art.ts: bold outlines, two-tone shading.
import { INK, P, SKULL, TAU, ampBox, axe, box, dark, flames, glow, hornsHand, inBold, inside, leaf, light, lin, mix, onLeft, onRight, oval, pick, poly, reseed, rr, shadow, shape, speaker, st, stem, tuft, wheel, coin } from './art';
import { EFFECTS, mythOf, pathOf, type Logo } from './early';
import type { Bus } from './big';

type C = CanvasRenderingContext2D;
const FONT = '"Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';

// ---------- crops ----------
function bulb(c: C, x: number, y: number, s: number, ripe: boolean, gold: boolean) {
  c.save(); c.translate(x, y); c.scale(s, s);
  if (ripe) glow(c, 0, -10, 24, gold ? '#ffe45c' : '#ff9a3a');
  shape(c, () => c.roundRect(-6, -3, 12, 7, 2), '#3a3040', INK, 1.2);
  shape(c, () => { c.moveTo(-6, -3); c.bezierCurveTo(-9, -16, -7, -25, 0, -27); c.bezierCurveTo(7, -25, 9, -16, 6, -3); c.closePath(); }, ripe ? lin(c, -8, 0, 8, 0, gold ? '#fff6b0' : '#ffe9c0', gold ? '#ffd23a' : '#ffb066', gold ? '#d68a10' : '#d8642a') : '#cfe0d0', INK, 1.4);
  shape(c, () => c.rect(-2.6, -18, 5.2, 13), ripe ? '#7a3a1a' : '#8a9a90', INK, 0.9);
  if (ripe) st(c, [0, -17, 0, -6], '#fff3b0', 1.6);
  st(c, [-4.6, -20, -5.4, -11], '#ffffffcc', 1.5);
  c.restore();
}
function pepper(c: C, x: number, y: number, r: number, col: string, ripe: boolean, gold: boolean) {
  c.save(); c.translate(x, y); c.rotate(r);
  if (gold) glow(c, 0, 9, 20, '#fff0a0');
  const k = ripe ? col : '#8fc25a';
  shape(c, () => { c.moveTo(-7, 0); c.bezierCurveTo(-10, 10, -6, 22, 3, 25); c.bezierCurveTo(2, 19, 9, 12, 7, 0); c.closePath(); }, lin(c, -8, 0, 8, 0, light(k, 0.5), k, dark(k, 0.4)), INK, 1.4);
  shape(c, () => c.ellipse(0, 0, 7.4, 3.4, 0, 0, TAU), '#4e9a34', INK, 1.1); st(c, [0, -1, 1, -6], '#2f6d23', 2.4);
  if (ripe) { oval(c, -2.4, 7, 2, 2, '#f4f0e2', INK, 0.8); oval(c, 2.8, 7.6, 2, 2, '#f4f0e2', INK, 0.8); oval(c, 0.4, 13.4, 1.9, 1.9, '#3a3040', INK, 0.7); }
  c.restore();
}
/** Which effect the peppers being drawn have; set by the farm screen, since every plot has its own */
export const pepperColor = { now: 0 };
export function moreCrop(c: C, id: string, ripe: boolean, gold: boolean): boolean {
  const k = ripe ? 1 : 0.72;
  if (id === 'tube') {
    for (const [x, y] of [[-15, -8], [15, -9], [0, -20]]) { stem(c, [0, 0, x * 0.7, y * 0.4, x, y]); leaf(c, x * 0.5, y * 0.4, 10, x < 0 ? -2.7 : -0.4); }
    bulb(c, -15, -8, 0.8 * k, ripe, gold); bulb(c, 15, -9, 0.8 * k, ripe, gold); bulb(c, 0, -20, k, ripe, gold); return true;
  }
  if (id === 'pepper') {
    const col = gold ? '#ffd23a' : EFFECTS[pepperColor.now].color;
    stem(c, [0, 0, -2, -16, 0, -34]); stem(c, [0, -14, -10, -24, -17, -27]); stem(c, [0, -14, 10, -24, 17, -28]);
    for (const [x, y, a] of [[-9, -20, -2.6], [9, -21, -0.5], [0, -34, -1.9], [2, -34, -1.1]]) leaf(c, x, y, 13, a);
    pepper(c, -17, -25 , 0.15, col, ripe, gold); pepper(c, 17, -26, -0.15, col, ripe, gold); pepper(c, 1, -21, 0, col, ripe, gold); return true;
  }
  if (id === 'ember') {
    for (const [i, [x, y]] of [[-14, -18], [14, -20], [0, -33]].entries()) { st(c, [0, 0, x * 0.6, y * 0.4, x, y + 9], '#2a1418', 3.4); st(c, [0, 0, x * 0.6, y * 0.4, x, y + 9], gold ? '#4fc8ff' : '#ff6a2a', 1.3); if (ripe) glow(c, x, y, 20, gold ? '#5fd0ff' : '#ff7a2a'); if (ripe) pick(c, x, y, 0.98, [-0.3, 0.3, 0][i], 0); else oval(c, x, y + 5, 4, 5, '#8a2a1a'); if (ripe) { c.save(); c.globalAlpha = 0.55; pickTint(c, x, y, gold ? '#38b6ff' : '#ff5a1a'); c.restore(); } }
    return true;
  }
  if (id === 'bone') {
    const b = gold ? ['#fff3b0', '#ffd23a', '#c98a1a'] : ['#ffffff', '#e9e2cc', '#a89c82'];
    for (const [x, r, h] of [[-13, -0.3, 30], [13, 0.3, 32], [0, 0, 44]]) {
      const H = h * k; c.save(); c.translate(x * 0.6, -2); c.rotate(r); if (gold && ripe) glow(c, 0, -H, 18, '#ffe06a');
      shape(c, () => { c.moveTo(-3.6, 0); c.lineTo(-3.2, -H); c.lineTo(3.2, -H); c.lineTo(3.6, 0); c.closePath(); }, lin(c, -4, 0, 4, 0, ...b), INK, 1.4);
      for (const s of [-1, 1]) oval(c, s * 3.3, -H - 1.5, 4, 4, b[0], INK, 1.3);
      if (ripe) for (let n = 0; n < 4; n++) oval(c, 0, -H * 0.3 - n * 6, 1.3, 1.6, '#3a2a24', null);
      c.restore();
    } return true;
  }
  if (id === 'soul') {
    const g = gold ? '#ff6ad0' : '#5ff0d8';
    st(c, [-16, 0, -20, -20, -4, -26, 10, -34, 4, -48], '#1c3a40', 5); st(c, [-16, 0, -20, -20, -4, -26, 10, -34, 4, -48], g, 2);
    st(c, [15, 0, 22, -14, 14, -30], '#1c3a40', 5); st(c, [15, 0, 22, -14, 14, -30], g, 2);
    if (ripe) for (const [x, y, s] of [[-13, -25, 1], [14, -33, 1.1], [3, -50, 1.25]]) {
      glow(c, x, y, 18, g);
      shape(c, () => { c.moveTo(x - 6 * s, y + 7 * s); c.bezierCurveTo(x - 8 * s, y - 9 * s, x + 8 * s, y - 9 * s, x + 6 * s, y + 7 * s); c.lineTo(x + 3 * s, y + 4 * s); c.lineTo(x, y + 8 * s); c.lineTo(x - 3 * s, y + 4 * s); c.closePath(); }, light(g, 0.55), INK, 1.3);
      oval(c, x - 2.2 * s, y - 0.5, 1.3, 1.9, INK, null); oval(c, x + 2.2 * s, y - 0.5, 1.3, 1.9, INK, null); oval(c, x, y + 3.2, 1.2, gold ? 2.2 : 1, INK, null);
    } return true;
  }
  if (id === 'hell') {
    const m = gold ? ['#fff3b0', '#ffc02a', '#b8720c'] : ['#ffb08a', '#e0402a', '#7a1210'];
    if (ripe) glow(c, 0, -38, 40, gold ? '#ffe06a' : '#ff5a2a');
    for (const s of [-1, 1]) {
      const X = (n: number) => s * n * k;
      st(c, [0, 0, X(6), -14, X(8), -24], '#3a1a1a', 5);
      shape(c, () => { c.moveTo(X(4), -20 * k); c.bezierCurveTo(X(10), -34 * k, X(14), -40 * k, X(28), -46 * k); c.bezierCurveTo(X(26), -34 * k, X(22), -26 * k, X(12), -16 * k); c.closePath(); }, lin(c, 0, -44, 0, -16, ...m), INK, 1.6);
      if (ripe) { oval(c, X(26), -41 * k, 5, 8, '#2a0808', INK, 1.6, s * -0.7); st(c, [X(11), -26, X(20), -36], '#ffffff88', 1.8); }
    }
    if (ripe) { c.save(); c.translate(0, 8); c.scale(0.8, 0.8); flames(c, 0.4); c.restore(); }
    return true;
  }
  return false;
}
function pickTint(c: C, x: number, y: number, col: string) { c.fillStyle = col; c.beginPath(); c.moveTo(x - 8, y - 7); c.quadraticCurveTo(x, y - 12, x + 8, y - 7); c.quadraticCurveTo(x + 8, y + 4, x, y + 11); c.quadraticCurveTo(x - 8, y + 4, x - 8, y - 7); c.fill(); }

/** Crops with a shape of their own at every stage. The melon is drawn from the middle of its four plots. */
export function bigCrop(c: C, id: string, stage: number, gold: boolean): boolean {
  if (id === 'melon') {
    if (stage === 0) { for (const [x, y] of [P(-0.4, 0), P(0.4, 0), P(0, 0.4), P(0, -0.4)]) { oval(c, x, y, 8, 4, '#9d6638', '#472511', 0.8); oval(c, x, y - 1.5, 2.6, 1.7, '#3a3040', INK, 0.8); } return true; }
    const s = [0, 0.42, 0.72, 1][stage], R = 33 * s;
    shadow(c, 46 * s + 8, 21 * s + 4, 0, 4);
    st(c, [-44 * s, 4, -30 * s, -8, -14 * s, 3], '#3f8b2a', 4); st(c, [44 * s, 2, 34 * s, -10, 16 * s, 4], '#3f8b2a', 4);
    for (const [x, y, a] of [[-42, 2, -2.6], [40, 0, -0.5], [-26, -6, -1.9], [30, -8, -1.2]]) leaf(c, x * s, y, 17 * s + 4, a);
    if (gold) glow(c, 0, -R, R * 1.7, '#ffd84a');
    const g = gold ? ['#fff0a0', '#ffc62e', '#c07c10'] : ['#a8e05a', '#4f9e35', '#1f5a26'];
    shape(c, () => c.ellipse(-R * 0.25, -R * 0.85, R * 1.02, R * 0.95, 0, 0, TAU), lin(c, -R, -R * 1.7, R * 0.4, 0, ...g), INK, 2.4);
    inside(c, () => c.ellipse(-R * 0.25, -R * 0.85, R * 1.02, R * 0.95, 0, 0, TAU), () => { for (const k of [-1.05, -0.55, 0]) st(c, [k * R, -R * 1.8, k * R * 1.5 - 4, -R * 0.9, k * R, 2], dark(g[1], 0.4), 4.5 * s); });
    // the drum head on the front
    c.save(); c.translate(R * 0.34, -R * 0.72); c.rotate(-0.12);
    shape(c, () => c.ellipse(0, 0, R * 0.72, R * 0.86, 0, 0, TAU), '#8a5a2a', INK, 2.2);
    shape(c, () => c.ellipse(1.5 * s, 0, R * 0.6, R * 0.73, 0, 0, TAU), gold ? '#fff6d8' : '#ff6a5a', INK, 1.4);
    shape(c, () => c.ellipse(1.5 * s, 0, R * 0.47, R * 0.58, 0, 0, TAU), '#fff3e6', null);
    if (stage === 3) { for (let n = 0; n < 8; n++) { const a = (n * TAU) / 8 + 0.3; oval(c, 1.5 + Math.cos(a) * R * 0.33, Math.sin(a) * R * 0.41, 1.6, 2.4, '#2a2028', null, 0, a); } hornsHand(c, 1.5, 6, 0.62, false); for (const a of [0.7, 2.4, 3.9, 5.5]) oval(c, Math.cos(a) * R * 0.68, Math.sin(a) * R * 0.82, 2.6, 2.6, '#dfe3ee', INK, 1); }
    c.restore();
    st(c, [-R * 0.3, -R * 1.75, -R * 0.2, -R * 2.05], '#2f6d23', 5 * s); leaf(c, -R * 0.25, -R * 1.85, 16 * s, -0.4);
    return true;
  }
  if (id !== 'amptree' || stage === 0) return false;
  const s = [0, 0.45, 0.78, 1][stage];
  shadow(c, 28 * s, 12 * s, 0, 2);
  c.save(); c.scale(s, s);
  shape(c, () => { c.moveTo(-9, 2); c.quadraticCurveTo(-5, -14, -6, -34); c.lineTo(6, -34); c.quadraticCurveTo(5, -14, 10, 2); c.quadraticCurveTo(0, 6, -9, 2); c.closePath(); }, lin(c, -8, 0, 8, 0, '#c08a55', '#875429', '#472610'), INK, 1.8);
  st(c, [-2, -4, -1, -26], '#472610', 1.4);
  const amp = (x: number, y: number, k: number) => { c.save(); c.translate(x, y); c.scale(k, k); shape(c, () => c.roundRect(-11, -11, 22, 22, 2.5), gold ? '#d89a1a' : '#3b3443', INK, 1.8); shape(c, () => c.rect(-9, -4, 18, 13), gold ? '#fff0a8' : '#c9a25a', INK, 1); speaker(c, -4.2, 2.6, 4); speaker(c, 4.6, 2.6, 4); for (let n = 0; n < 4; n++) oval(c, -6.5 + n * 4.3, -7.4, 1.3, 1.3, n === 3 ? '#ff4f42' : '#fff6dc', null); c.restore(); };
  for (const [x, y, r] of [[-20, -44, 16], [20, -45, 16], [0, -58, 21], [-10, -70, 13], [12, -69, 13]]) { shape(c, () => c.arc(x, y, r, 0, TAU), rrad(c, x, y, r), INK, 2); }
  for (const [x, y, r] of [[-20, -44, 13], [20, -45, 13], [0, -56, 17]]) { c.fillStyle = '#5da52f'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  if (stage === 3) { if (gold) glow(c, 0, -52, 46, '#ffd84a'); amp(-19, -39, 0.92); amp(19, -41, 0.92); amp(0, -61, 1.12); }
  else if (stage === 2) for (const [x, y] of [[-18, -40], [18, -42], [0, -58]]) shape(c, () => c.roundRect(x - 5, y - 5, 10, 10, 2), '#6d6679', INK, 1.3);
  c.restore();
  return true;
}
const rrad = (c: C, x: number, y: number, r: number) => { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, 1, x, y, r); g.addColorStop(0, '#b7e35a'); g.addColorStop(0.55, '#5da52f'); g.addColorStop(1, '#2f6d23'); return g; };

// ---------- things that stand on the farm ----------
export const BUS_PAINT = ['#d8432f', '#2f6fb8', '#3f9a4a', '#7a45b8', '#2b2733', '#f08a1f', '#e85a9a', '#e8e2d0'];
export const busLook: { now: Bus } = { now: { paint: 0, stripe: 0 } };
export function tourBus(c: C, lv: number) {
  const { paint, stripe } = busLook.now, b = BUS_PAINT[paint], trim = paint === 7 ? '#d8432f' : '#fff3d6';
  const x = -1.8, y = -0.68, w = 3.6, d = 1.36, z = 9, h = lv > 1 ? 52 : 40;
  shadow(c, 92, 40, 0, 3);
  for (const wx of [-1.25, 1.05]) { const [X, Y] = P(wx, y + d, 0); wheel(c, X + 3, Y - 3); }
  box(c, x, y, w, d, z, h, [light(b, 0.28), b, dark(b, 0.34)]);
  onLeft(c, x, y + d, z, () => {
    const W = w * 32;
    if (stripe === 0) { shape(c, () => c.rect(0, -13, W, 5), trim, null); st(c, [0, -6, W, -6], trim, 1.6); }
    if (stripe === 1) inside(c, () => c.rect(0, -h, W, h), () => { for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#ffd04a' : '#ff8a1f'; c.beginPath(); c.moveTo(k * 11, 0); c.quadraticCurveTo(22 + k * 13, -20, 42 + k * 12, -17 + (k % 3) * 3); c.quadraticCurveTo(26 + k * 13, -10, 17 + k * 12, 0); c.fill(); } });
    if (stripe === 2) inside(c, () => c.rect(0, -h, W, h), () => { c.fillStyle = trim; c.beginPath(); c.moveTo(0, -4); for (let k = 0; k <= 9; k++) c.lineTo((k * W) / 9, k % 2 ? -14 : -5); c.lineTo(W, 0); c.lineTo(0, 0); c.fill(); });
    if (stripe === 3) for (let k = 0; k < 5; k++) oval(c, 14 + k * 23, -9, 4.6, 4.6, k % 2 ? '#ffd04a' : trim, null);
    const row = (Y: number) => { shape(c, () => c.roundRect(9, Y, W - 34, 13, 3), lin(c, 0, Y, 0, Y + 13, '#cfeeff', '#5aa0c8'), INK, 1.8); for (let k = 1; k < 4; k++) st(c, [9 + (k * (W - 34)) / 4, Y, 9 + (k * (W - 34)) / 4, Y + 13], INK, 1.6); st(c, [13, Y + 9, 20, Y + 3], '#ffffffcc', 1.6); };
    row(-h + 6); if (lv > 1) row(-h + 24);
    shape(c, () => c.roundRect(W - 21, -h + (lv > 1 ? 24 : 8), 14, h - (lv > 1 ? 27 : 11), 2), dark(b, 0.2), INK, 1.8); shape(c, () => c.rect(W - 19, -h + (lv > 1 ? 27 : 11), 10, 10), '#8fd0ee', INK, 1);
  });
  onRight(c, x + w, y + d, z, () => {
    const W = d * 32;
    shape(c, () => c.roundRect(4, -h + 6, W - 8, 17, 3), lin(c, 0, -h, 0, -h + 24, '#dff5ff', '#6ab0d4'), INK, 1.8); st(c, [9, -h + 18, 17, -h + 9], '#ffffffdd', 2);
    if (lv > 1) shape(c, () => c.roundRect(4, -h + 27, W - 8, 10, 2), '#6ab0d4', INK, 1.4);
    shape(c, () => c.roundRect(5, -13, W - 10, 8, 2), lv > 2 ? '#ffd04a' : '#cfd5e2', INK, 1.4);
    for (const X of [9, W - 9]) oval(c, X, -4, 3.4, 3.4, '#fff3b0', INK, 1.3);
  });
  const T = z + h;
  if (lv > 1) { const [X, Y] = P(x + 0.9, y + 0.6, T); shape(c, () => c.roundRect(X - 13, Y - 9, 26, 9, 2), '#8a5a2f', INK, 1.6); shape(c, () => c.roundRect(X - 8, Y - 17, 19, 9, 2), '#3b3443', INK, 1.6); }
  if (lv > 2) { const [X, Y] = P(x + w - 0.6, y + d / 2, T); c.save(); c.translate(X, Y - 2); c.scale(0.95, 0.95); hornsHand(c, 0, 0, 1, false); c.restore(); for (const k of [1.4, 2]) { const [a, b2] = P(x + k, y + 0.7, T); oval(c, a, b2 - 5, 7, 4, '#ffd04a', INK, 1.6, -0.5); } }
}
export function venueShape(c: C, lv: number) {
  const col = [['#5a4a72', '#8a6fb0', '#54427a'], ['#8f2f3a', '#c9474a', '#8a2a36'], ['#2f4a72', '#3f74a8', '#2a4a78']][lv - 1], h = [58, 74, 82][lv - 1], x = -1.85, y = -1.35, w = 3.7, d = 2.7;
  shadow(c, 118, 56, 0, 4);
  box(c, x, y, w, d, 0, h, [col[0], col[1], col[2]]);
  if (lv === 2) { box(c, x + 0.15, y + 0.15, w - 0.3, d - 0.3, h, 7, ['#ffe0a0', '#ffd04a', '#c98a1a']); box(c, x + 0.6, y + 0.5, w - 1.2, d - 1, h + 7, 16, col); }
  if (lv === 3) { box(c, x + 0.3, y + 0.3, w - 0.6, d - 0.6, h, 10, ['#cfd5e2', '#9fb0c8', '#6a7a98']); const [X, Y] = P(0, 0, h + 10); shape(c, () => { c.ellipse(X, Y, 78, 38, 0, Math.PI, 0); c.bezierCurveTo(X + 74, Y + 20, X - 74, Y + 20, X - 78, Y); }, lin(c, X, Y - 38, X, Y + 14, '#f4f8ff', '#a9bcd8', '#5a6f94'), INK, 2.4); for (const k of [-0.6, -0.2, 0.2, 0.6]) st(c, [X + k * 78, Y + 9 - Math.abs(k) * 6, X + k * 44, Y - 20, X + k * 6, Y - 38], '#5a6f9488', 1.6); }
  onLeft(c, x, y + d, 0, () => {
    const W = w * 32;
    // marquee with light bulbs, doors, posters
    shape(c, () => c.roundRect(20, -h + 6, W - 40, 21, 3), '#fff6dc', INK, 2.2); shape(c, () => c.roundRect(23, -h + 9, W - 46, 15, 2), '#2b1a2c', null);
    c.fillStyle = '#ffd04a'; c.font = `900 11px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(['TONIGHT', 'LIVE HERE', 'SOLD OUT?'][lv - 1], W / 2, -h + 17);
    for (let k = 0; k < 12; k++) for (const Y of [-h + 6, -h + 27]) oval(c, 22 + (k * (W - 44)) / 11, Y, 1.9, 1.9, k % 2 ? '#fff3b0' : '#ff8a5a', INK, 0.7);
    for (const X of [W / 2 - 17, W / 2 + 1]) { shape(c, () => c.roundRect(X, -29, 16, 29, 2), '#e8554a', INK, 1.8); shape(c, () => c.roundRect(X + 3, -25, 10, 11, 2), '#ffe0a0', INK, 1); }
    for (const [X, a, b2] of [[8, '#5fd1ff', '#2f6fb8'], [W - 24, '#ffd04a', '#d8641b']] as [number, string, string][]) { shape(c, () => c.rect(X, -27, 15, 20), lin(c, 0, -27, 0, -7, a, b2), INK, 1.5); c.save(); c.translate(X + 7.5, -11); c.scale(0.42, 0.42); shape(c, () => SKULL(c), '#fff6e6', INK, 2.4); c.restore(); }
  });
  onRight(c, x + w, y + d, 0, () => { const W = d * 32; for (let k = 0; k < 3; k++) { shape(c, () => c.roundRect(9 + k * 25, -h + 18, 15, 19, 7), '#ffd98a', INK, 1.8); st(c, [16.5 + k * 25, -h + 18, 16.5 + k * 25, -h + 37], INK, 1.3); } shape(c, () => c.roundRect(W - 25, -26, 15, 26, 2), '#3a3040', INK, 1.8); });
  const [sx, sy] = P(x + 0.35, y + d - 0.2, h); // the vertical sign
  shape(c, () => c.roundRect(sx - 8, sy - 34, 17, 48, 4), '#ff5a8a', INK, 2.2); c.save(); c.translate(sx + 0.5, sy - 2); c.scale(0.62, 0.62); axe(c, false, -2, 2, -1.57, 1); c.restore();
}
export function portalShape(c: C) {
  shadow(c, 50, 24, 0, 3);
  shape(c, () => c.ellipse(0, 0, 44, 21, 0, 0, TAU), '#4a4250', INK, 2.2); shape(c, () => c.ellipse(0, -2, 37, 17, 0, 0, TAU), '#2a1a22', INK, 1.4);
  c.save(); c.translate(0, -4);
  glow(c, 0, -30, 52, '#ff5a2a');
  shape(c, () => { c.moveTo(-23, 2); c.lineTo(-23, -36); c.bezierCurveTo(-22, -66, 22, -66, 23, -36); c.lineTo(23, 2); c.closePath(); }, lin(c, 0, -60, 0, 2, '#3a0a2a', '#c8281a', '#ff9a2a', '#ffe45c'), INK, 2);
  for (const [r, a] of [[17, '#ffd04a88'], [11, '#fff3b0aa'], [5, '#ffffffcc']] as [number, string][]) shape(c, () => c.ellipse(0, -22, r * 0.8, r, 0.3, 0.4, TAU), null, a, 2.2);
  const stone = ['#8f8798', '#6a6274', '#453e50'];
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) shape(c, () => c.roundRect(s * 28 - 7, -9 - k * 10 + 1, 14, 10, 2.5), stone[k % 3], INK, 1.8);
  for (let k = 0; k < 7; k++) { const a = Math.PI + (k * Math.PI) / 6; c.save(); c.translate(Math.cos(a) * 28, -44 + Math.sin(a) * 25); c.rotate(a + Math.PI / 2); shape(c, () => c.roundRect(-7.5, -6.5, 15, 13, 2.5), stone[(k + 1) % 3], INK, 1.8); c.restore(); }
  for (const s of [-1, 1]) shape(c, () => { c.moveTo(s * 18, -68); c.quadraticCurveTo(s * 34, -74, s * 33, -94); c.quadraticCurveTo(s * 24, -82, s * 10, -76); c.closePath(); }, lin(c, 0, -94, 0, -68, '#fff3d6', '#c9a870'), INK, 2);
  c.save(); c.translate(0, -58); c.scale(0.78, 0.78); shape(c, () => SKULL(c), '#f4f0e2', INK, 2.2); oval(c, -7, -17, 4.6, 5, '#ff5a2a', INK, 1.4); oval(c, 7, -17, 4.6, 5, '#ff5a2a', INK, 1.4); grin(c); c.restore();
  c.restore();
}
export function junkPile(c: C, v: number) {
  reseed(40 + v);
  shadow(c, 25, 11, 0, 2);
  oval(c, 0, 1, 24, 10, '#7a5a34', INK, 1.4);
  const tire = (x: number, y: number) => { shape(c, () => c.ellipse(x, y, 14, 8, 0, 0, TAU), '#2b2733', INK, 1.8); shape(c, () => c.ellipse(x, y - 5, 14, 8, 0, 0, TAU), '#4a4654', INK, 1.8); shape(c, () => c.ellipse(x, y - 5, 6.5, 3.6, 0, 0, TAU), '#17131c', INK, 1.2); };
  if (v === 0) { tire(-6, -4); tire(-4, -14); shape(c, () => c.roundRect(7, -15, 13, 14, 2), '#c9ccd8', INK, 1.6); st(c, [9, -10, 18, -10], '#8a8ea0', 1.4); st(c, [-14, -24, -20, -36, -10, -40], '#8a8ea0', 2.6); }
  if (v === 1) { c.save(); c.rotate(-0.2); ampBox(c, -0.35, -0.3, 0.7, 0.55, 1, 27); c.restore(); st(c, [14, -4, 22, -14, 14, -22, 24, -28], '#2b2733', 2.4); shape(c, () => c.rect(12, -8, 11, 8), '#b0743b', INK, 1.5); st(c, [-8, -20, 2, -12], '#ff5d4a', 2); }
  if (v === 2) { shape(c, () => c.roundRect(-21, -15, 20, 15, 2), '#d9a262', INK, 1.7); st(c, [-21, -10, -1, -10], '#855226', 1.4); shape(c, () => { c.moveTo(0, -1); c.lineTo(4, -22); c.lineTo(20, -20); c.lineTo(19, 0); c.closePath(); }, '#8fa0b8', INK, 1.7); oval(c, 11, -21, 8, 3, '#cfd5e2', INK, 1.4); c.save(); c.translate(-9, -13); c.rotate(0.7); axe(c, false, 0, 0, -1.2, 0.72); c.restore(); }
  oval(c, 13, 5, 3, 1.6, '#c9ccd8', INK, 0.9); tuft(c, -20, 7, 0.6); tuft(c, 21, 5, 0.5);
}
export function underDeco(c: C, id: string): boolean {
  if (id === 'lavalamp') {
    shadow(c, 16, 7); glow(c, 0, -28, 30, '#ff6a2a');
    shape(c, () => { c.moveTo(-11, 2); c.lineTo(-7, -12); c.lineTo(7, -12); c.lineTo(11, 2); c.quadraticCurveTo(0, 6, -11, 2); c.closePath(); }, lin(c, -10, 0, 10, 0, '#e8ecf6', '#9aa2b8', '#5a6078'), INK, 1.8);
    shape(c, () => { c.moveTo(-8, -12); c.bezierCurveTo(-13, -30, -7, -46, -5, -50); c.lineTo(5, -50); c.bezierCurveTo(7, -46, 13, -30, 8, -12); c.closePath(); }, lin(c, 0, -50, 0, -12, '#7a1a5a', '#e0402a', '#ffb02a'), INK, 1.8);
    for (const [x, y, r] of [[-2, -20, 4.6], [3, -31, 3.6], [-1, -42, 2.6]]) oval(c, x, y, r, r * 1.2, '#ffe45c', null);
    st(c, [-6, -42, -8, -26], '#ffffff99', 2); shape(c, () => c.roundRect(-5.5, -57, 11, 7, 2), '#9aa2b8', INK, 1.7); return true;
  }
  if (id === 'crystal') {
    shadow(c, 22, 10); glow(c, 0, -22, 34, '#8f6bff');
    for (const [x, r, h, w, col] of [[-11, -0.42, 28, 7, '#5fd0ff'], [12, 0.4, 32, 7.5, '#ff7ad8'], [0, 0.03, 48, 9.5, '#a98bff']] as [number, number, number, number, string][]) { c.save(); c.translate(x * 0.6, 1); c.rotate(r); poly(c, [[-w, 0], [-w, -h + w], [0, -h - 3], [w, -h + w], [w, 0], [0, 4]], lin(c, -w, 0, w, 0, light(col, 0.7), col, dark(col, 0.4)), INK, 1.8); st(c, [0, 2, 0, -h + 2], light(col, 0.6), 1.4); c.restore(); }
    return true;
  }
  if (id === 'skullfount') {
    shadow(c, 54, 26, 0, 4);
    shape(c, () => c.ellipse(0, 4, 50, 25, 0, 0, TAU), '#5a5166', INK, 2.2); shape(c, () => c.ellipse(0, -4, 50, 25, 0, 0, TAU), '#857b96', INK, 2.2); shape(c, () => c.ellipse(0, -4, 42, 20, 0, 0, TAU), lin(c, 0, -24, 0, 16, '#ffd04a', '#ff7a2a', '#d8321a'), INK, 1.6);
    glow(c, 0, -8, 50, '#ff7a2a'); shape(c, () => c.roundRect(-10, -26, 20, 24, 4), '#857b96', INK, 2);
    for (const s of [-1, 1]) { st(c, [s * 9, -42, s * 22, -40, s * 25, -8], '#ff8a2a', 6); st(c, [s * 9, -42, s * 22, -40, s * 25, -8], '#ffe45c', 2.4); }
    c.save(); c.translate(0, -22); c.scale(1.35, 1.35); shape(c, () => SKULL(c), '#f4f0e2', INK, 1.8); oval(c, -7, -17, 4.6, 5, '#ff7a2a', INK, 1.2); oval(c, 7, -17, 4.6, 5, '#ff7a2a', INK, 1.2); grin(c); c.restore(); return true;
  }
  if (id === 'throne') {
    shadow(c, 26, 12); box(c, -0.42, -0.42, 0.84, 0.84, 0, 9, ['#6a6274', '#524a5c', '#3a3342']);
    shape(c, () => { c.moveTo(-17, -9); c.lineTo(-20, -58); c.lineTo(-10, -50); c.lineTo(0, -66); c.lineTo(10, -50); c.lineTo(20, -58); c.lineTo(17, -9); c.closePath(); }, lin(c, -18, 0, 18, 0, '#4a4256', '#2f2938', '#17131c'), INK, 2.2);
    for (const [k, col] of ['#ff5d4a', '#5fd1ff', '#ffd04a', '#c9ccd8', '#5fd12f'].entries()) st(c, [-15 + k * 7, -14, -12 + k * 5, -30 - (k % 2) * 6, -16 + k * 8, -46], col, 2.4);
    box(c, -0.32, -0.2, 0.64, 0.6, 9, 12, ['#c9284a', '#a01a38', '#6b0f24']); for (const s of [-1, 1]) { shape(c, () => c.roundRect(s * 18 - 4, -31, 8, 21, 3), '#3a3342', INK, 1.8); oval(c, s * 18, -32, 5, 4, '#ffd04a', INK, 1.5); } return true;
  }
  if (id === 'organ') {
    shadow(c, 84, 40, 0, 4); box(c, -1.4, -0.85, 2.8, 1, 0, 34, ['#4a2a3a', '#6d3a4a', '#40202e']);
    for (let k = 0; k < 9; k++) { const [x, y] = P(-1.25 + k * 0.31, -0.42, 34), H = 24 + (4 - Math.abs(4 - k)) * 11; shape(c, () => c.roundRect(x - 5, y - H, 10, H + 3, 3), lin(c, x - 5, 0, x + 5, 0, '#ffffff', '#e9e2cc', '#a89c82'), INK, 1.8); oval(c, x, y - H, 5.4, 3.2, '#3a2a24', INK, 1.4); shape(c, () => c.roundRect(x - 2.4, y - 13, 4.8, 6, 1), '#3a2a24', null); }
    box(c, -0.9, 0.1, 1.8, 0.42, 14, 6, ['#fff6e6', '#6d3a4a', '#40202e']); onLeft(c, -0.9, 0.52, 20, () => { for (let k = 0; k < 11; k++) st(c, [3 + k * 5, 0, 3 + k * 5, -1], INK, 1.2); });
    for (let k = 0; k < 9; k++) { const [x, y] = P(-0.8 + k * 0.2, 0.16, 20); shape(c, () => c.rect(x - 1.2, y - 1, 3, 4), '#17131c', null); }
    onLeft(c, -1.4, 0.15, 0, () => { c.save(); c.translate(45, -7); c.scale(0.75, 0.75); shape(c, () => SKULL(c), '#f4f0e2', INK, 2); c.restore(); }); return true;
  }
  return false;
}

// ---------- the band's logo ----------
export const LOGO_BG = ['#d8432f', '#2b2733', '#ffb52e', '#2f7fb8', '#4f9e35', '#7a45b8', '#ff7fb4', '#fff3d6'], LOGO_INK = ['#fff6dc', '#17131c', '#ffd04a', '#ff5d4a', '#7ff0d8'];
export const LOGO_SHAPES = ['Round', 'Shield', 'Pick', 'Square', 'Star'], LOGO_MARKS = ['Skull', 'Horns', 'Guitar', 'Bolt', 'Flame', 'Eye', 'Bat', 'Heart', 'Crossed sticks', 'Cat'], LOGO_BGS = ['Red', 'Black', 'Gold', 'Blue', 'Green', 'Purple', 'Pink', 'Cream'], LOGO_INKS = ['White', 'Black', 'Gold', 'Red', 'Mint'];
export function logoArt(c: C, s: number, l: Logo) {
  c.save(); c.translate(s / 2, s / 2); c.scale(s / 64, s / 64);
  const bg = LOGO_BG[l.bg] ?? LOGO_BG[0], ink = LOGO_INK[l.ink] ?? LOGO_INK[0];
  const out = [() => c.arc(0, 0, 28, 0, TAU), () => { c.moveTo(-25, -26); c.quadraticCurveTo(0, -32, 25, -26); c.quadraticCurveTo(29, 12, 0, 30); c.quadraticCurveTo(-29, 12, -25, -26); c.closePath(); }, () => { c.moveTo(-27, -21); c.quadraticCurveTo(0, -36, 27, -21); c.quadraticCurveTo(26, 8, 0, 30); c.quadraticCurveTo(-26, 8, -27, -21); c.closePath(); }, () => c.roundRect(-26, -26, 52, 52, 7), () => { for (let k = 0; k < 20; k++) { const a = (k * TAU) / 20 - Math.PI / 2, r = k % 2 ? 25 : 31; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }][l.shape];
  shape(c, out, lin(c, 0, -28, 0, 30, light(bg, 0.25), bg, dark(bg, 0.22)), INK, 3);
  c.save(); c.scale(0.86, 0.86); shape(c, out, null, ink, 1.8); c.restore();
  c.fillStyle = c.strokeStyle = ink; c.lineCap = c.lineJoin = 'round';
  const hole = bg;
  switch (l.mark) {
    case 0: c.save(); c.translate(0, 15); c.scale(1.02, 1.02); c.beginPath(); SKULL(c); c.fill(); oval(c, -7, -17, 4.6, 5, hole, null); oval(c, 7, -17, 4.6, 5, hole, null); poly(c, [[0, -12], [2.4, -7.5], [-2.4, -7.5]], hole, null); c.restore(); break;
    case 1: c.lineWidth = 7; for (const [x, y] of [[-10, -17], [10, -17]]) { c.beginPath(); c.moveTo(x, 6); c.lineTo(x, y); c.stroke(); } c.beginPath(); c.roundRect(-13.5, -2, 27, 18, 6); c.fill(); c.beginPath(); c.moveTo(-13, 9); c.lineTo(-18, 0); c.stroke(); c.strokeStyle = hole; c.lineWidth = 2; for (const x of [-4, 4]) { c.beginPath(); c.moveTo(x, -1); c.lineTo(x, 7); c.stroke(); } break;
    case 2: c.save(); c.translate(-4, 6); c.rotate(-0.8); c.beginPath(); c.ellipse(-6, 0, 10, 8, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(3, 0, 7.5, 6.5, 0, 0, 7); c.fill(); c.fillRect(6, -1.8, 21, 3.6); c.beginPath(); c.roundRect(25, -4, 9, 8, 2); c.fill(); oval(c, -4, 0, 2.6, 2.6, hole, null); c.restore(); break;
    case 3: poly(c, [[5, -21], [-13, 3], [-2, 3], [-7, 21], [13, -5], [2, -5]], ink, null); break;
    case 4: c.beginPath(); c.moveTo(0, -22); c.bezierCurveTo(3, -10, 17, -6, 13, 10); c.bezierCurveTo(11, 22, -11, 22, -13, 9); c.bezierCurveTo(-14, 1, -8, -3, -7, -9); c.bezierCurveTo(-3, -6, -1, -12, 0, -22); c.fill(); c.fillStyle = hole; c.beginPath(); c.moveTo(1, 1); c.bezierCurveTo(8, 8, 6, 16, 0, 16); c.bezierCurveTo(-7, 16, -6, 8, 1, 1); c.fill(); break;
    case 5: c.beginPath(); c.moveTo(-21, 0); c.quadraticCurveTo(0, -21, 21, 0); c.quadraticCurveTo(0, 21, -21, 0); c.fill(); oval(c, 0, 0, 8, 8, hole, null); oval(c, 0, 0, 3.4, 3.4, ink, null); break;
    case 6: c.beginPath(); c.moveTo(0, -5); c.lineTo(-4, -11); c.lineTo(-6, -4); c.quadraticCurveTo(-16, -14, -24, -8); c.quadraticCurveTo(-20, -1, -20, 7); c.quadraticCurveTo(-14, 2, -10, 8); c.quadraticCurveTo(-4, 6, 0, 13); c.quadraticCurveTo(4, 6, 10, 8); c.quadraticCurveTo(14, 2, 20, 7); c.quadraticCurveTo(20, -1, 24, -8); c.quadraticCurveTo(16, -14, 6, -4); c.lineTo(4, -11); c.closePath(); c.fill(); break;
    case 7: c.beginPath(); c.moveTo(0, 18); c.bezierCurveTo(-28, -2, -15, -22, 0, -9); c.bezierCurveTo(15, -22, 28, -2, 0, 18); c.fill(); st(c, [-1, -8, 4, -1, -3, 4, 2, 12], hole, 2.6); break;
    case 8: c.lineWidth = 4.6; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * -15, 16); c.lineTo(s * 13, -14); c.stroke(); oval(c, s * 15, -16, 4.6, 3.6, ink, null, 0, s * -0.8); } break;
    default: c.beginPath(); c.moveTo(-15, -17); c.lineTo(-7, -10); c.lineTo(7, -10); c.lineTo(15, -17); c.quadraticCurveTo(19, 15, 0, 17); c.quadraticCurveTo(-19, 15, -15, -17); c.fill(); for (const s of [-1, 1]) { oval(c, s * 6.5, 0, 2.8, 3.4, hole, null); st(c, [s * 9, 9, s * 20, 7], hole, 1.6); } poly(c, [[-2, 6], [2, 6], [0, 9]], hole, null);
  }
  c.restore();
}

// ---------- the road ----------
/** From the top right edge of the map to the bottom: x runs from the lot's edge outwards */
export function road(c: C, n: number, season: string) {
  const [a, b, e] = season === 'winter' ? ['#cfd9e4', '#e6edf5', '#aebccb'] : season === 'fall' ? ['#a5713f', '#c08a52', '#7c5129'] : season === 'spooky' ? ['#7a5a44', '#957053', '#574030'] : ['#b98a52', '#d2a669', '#8f6536'];
  const N = 160, strip = (x0: number, x1: number, col: string, w = 0.05) => {
    c.beginPath();
    for (let k = 0; k <= N; k++) { const y = -14 + (k * (n + 30)) / N; c.lineTo(...P(x0 + Math.sin(y * 0.7) * w + Math.sin(y * 2.1) * w * 0.4, y)); }
    for (let k = N; k >= 0; k--) { const y = -14 + (k * (n + 30)) / N; c.lineTo(...P(x1 + Math.sin(y * 0.8 + 2) * w + Math.sin(y * 1.9) * w * 0.4, y)); }
    c.closePath(); c.fillStyle = col; c.fill();
  };
  strip(n + 1.28, n + 2.82, e); strip(n + 1.36, n + 2.74, a); strip(n + 1.6, n + 1.86, b, 0.03); strip(n + 2.24, n + 2.5, b, 0.03);
}
export function signPost(c: C, name: string | null, logo: Logo | null) {
  inBold(() => {
    shadow(c, 34, 12, 0, 2);
    for (const x of [-25, 25]) shape(c, () => c.roundRect(x - 3.5, -50, 7, 51, 2), lin(c, x - 4, 0, x + 4, 0, '#c08a55', '#875429'), INK, 1.8);
    shape(c, () => c.roundRect(-38, -72, 76, 44, 5), '#855226', INK, 2.4); shape(c, () => c.roundRect(-34, -68, 68, 36, 4), logo ? '#fff3d6' : '#d9a262', INK, 1.2);
    if (!logo) { for (const y of [-58, -48, -40]) st(c, [-28, y, 28, y - 1], '#b0743b', 1.4); }
  });
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (logo) { c.save(); c.translate(-14, -95); logoArt(c, 28, logo); c.restore(); }
  const text = name ?? 'Name your band', words = text.split(' '); let rows = [text];
  c.font = `900 12px ${FONT}`;
  if (c.measureText(text).width > 60 && words.length > 1) { let best = 1; for (let k = 1; k < words.length; k++) if (Math.abs(words.slice(0, k).join(' ').length - words.slice(k).join(' ').length) < Math.abs(words.slice(0, best).join(' ').length - words.slice(best).join(' ').length)) best = k; rows = [words.slice(0, best).join(' '), words.slice(best).join(' ')]; }
  let px = 13; const fits = () => { c.font = `900 ${px}px ${FONT}`; return rows.every((r) => c.measureText(r).width <= 62); };
  while (px > 6 && !fits()) px -= 0.5;
  c.fillStyle = '#3d2210'; rows.forEach((r, i) => c.fillText(r, 0, -50 + (i - (rows.length - 1) / 2) * (px + 2)));
}
export function orderBoard(c: C, n: number, ready: boolean) {
  inBold(() => {
    shadow(c, 24, 9, 0, 2);
    shape(c, () => c.roundRect(-3.5, -40, 7, 42, 2), lin(c, -4, 0, 4, 0, '#c08a55', '#875429'), INK, 1.8);
    shape(c, () => c.roundRect(-23, -64, 46, 34, 4), '#855226', INK, 2.2); shape(c, () => c.roundRect(-19, -60, 38, 26, 2), '#c79a5e', INK, 1.1);
    for (let k = 0; k < n; k++) { c.save(); c.translate(-12 + k * 12, -48); c.rotate((k - 1) * 0.12); shape(c, () => c.rect(-5, -7, 10, 14), ready && k === 0 ? '#c9f29b' : '#fff6dc', INK, 1.2); for (const y of [-3, 0, 3]) st(c, [-3, y, 3, y], '#8a6a4a', 1); oval(c, 0, -7, 1.6, 1.6, '#e8443f', INK, 0.7); c.restore(); }
    shape(c, () => { c.moveTo(-27, -62); c.lineTo(0, -76); c.lineTo(27, -62); c.lineTo(24, -58); c.lineTo(0, -70); c.lineTo(-24, -58); c.closePath(); }, '#c93b34', INK, 1.8);
  });
}
export function guitarCase(c: C, fill: number) {
  inBold(() => {
    shape(c, () => { c.moveTo(-17, 0); c.quadraticCurveTo(-19, -8, -8, -8); c.lineTo(14, -9); c.quadraticCurveTo(21, -4, 14, 2); c.lineTo(-7, 6); c.quadraticCurveTo(-16, 6, -17, 0); c.closePath(); }, '#2b2733', INK, 1.8);
    shape(c, () => { c.moveTo(-13, -1); c.quadraticCurveTo(-14, -5, -7, -5); c.lineTo(12, -6); c.quadraticCurveTo(16, -3, 12, 0); c.lineTo(-6, 3); c.quadraticCurveTo(-12, 3, -13, -1); c.closePath(); }, '#c9284a', INK, 1);
    for (let k = 0; k < Math.ceil(fill * 9); k++) { c.save(); c.translate(-7 + ((k * 7) % 19), -2 - ((k * 5) % 4)); c.scale(0.26, 0.26); coin(c, 11); c.restore(); }
  });
}
export function goldGate(c: C, n: number) {
  inBold(() => {
    for (const s of [-1, 1]) { const x = s * 34, y = s * 17; shape(c, () => c.roundRect(x - 7, y - 66, 14, 68, 3), lin(c, x - 7, 0, x + 7, 0, '#fff3b0', '#ffc62e', '#b8720c'), INK, 2.2); oval(c, x, y - 70, 9, 9, '#ffd84a', INK, 2); }
    shape(c, () => { c.moveTo(-34, -78); c.quadraticCurveTo(0, -112, 34, -44); c.lineTo(34, -56); c.quadraticCurveTo(0, -128, -34, -92); c.closePath(); }, lin(c, 0, -112, 0, -50, '#fff3b0', '#ffc62e', '#b8720c'), INK, 2.2);
    for (let k = 0; k < Math.min(5, n); k++) star(c, -16 + k * 8, -101 + Math.abs(k - 2) * 1 + k * 5, 6, '#fff6dc');
  });
}
const star = (c: C, x: number, y: number, r: number, col: string) => { shape(c, () => { for (let k = 0; k < 10; k++) { const a = (k * TAU) / 10 - Math.PI / 2, q = k % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); }, col, INK, 1.4); };

// ---------- mythic zombies and specialties ----------
/** Behind a mythic zombie: wings, rays or a cloud, in its own colour */
export function mythBack(c: C, id: string) {
  const m = mythOf(id); if (!m) return;
  glow(c, 0, -34, 46, m.color);
  if (id === 'vamp' || id === 'dragon') for (const s of [-1, 1]) shape(c, () => { c.moveTo(s * 8, -26); c.quadraticCurveTo(s * 22, -52, s * 44, -50); c.quadraticCurveTo(s * 40, -38, s * 43, -26); c.quadraticCurveTo(s * 35, -30, s * 31, -18); c.quadraticCurveTo(s * 24, -24, s * 18, -10); c.quadraticCurveTo(s * 13, -14, s * 8, -12); c.closePath(); }, lin(c, 0, -52, 0, -10, light(m.color, 0.3), dark(m.color, 0.45)), INK, 1.8);
  if (id === 'crush') for (let k = 0; k < 9; k++) { const a = Math.PI + (k * Math.PI) / 8; poly(c, [[Math.cos(a) * 20 - 3, -34 + Math.sin(a) * 26], [Math.cos(a) * 40, -34 + Math.sin(a) * 40], [Math.cos(a) * 20 + 3, -34 + Math.sin(a) * 26]], k % 2 ? '#ffd04a' : m.color, INK, 1.5); }
  if (id === 'frost') for (const [x, y, r, h] of [[-24, -22, -0.5, 20], [24, -22, 0.5, 20], [-19, -42, -0.7, 17], [21, -42, 0.7, 17]]) { c.save(); c.translate(x, y); c.rotate(r); poly(c, [[-4, 0], [-4, -h + 5], [0, -h], [4, -h + 5], [4, 0]], lin(c, -4, 0, 4, 0, '#ffffff', m.color, '#3a8ac0'), INK, 1.5); c.restore(); }
}
/** Over a mythic zombie's head: a crown that isn't quite touching it */
export function mythFront(c: C, id: string, hat: boolean) {
  const m = mythOf(id); if (!m) return;
  c.save(); c.translate(0, hat ? -90 : id === 'dragon' || id === 'frost' || id === 'gloom' || id === 'wizard' ? -76 : -68);
  if (id === 'gloom') { shape(c, () => { c.moveTo(-15, 4); c.arc(-9, -1, 6, 2.4, 4.6); c.arc(0, -5, 8, 3.5, 6); c.arc(10, 0, 6, 4.7, 1.2); c.closePath(); }, '#8a90b8', INK, 1.6); for (const x of [-9, 0, 9]) st(c, [x, 8, x - 1, 13], '#7fc8ff', 2.2); }
  else if (id === 'cyber') { shape(c, () => c.ellipse(0, 0, 15, 5, 0, 0, TAU), null, INK, 5); shape(c, () => c.ellipse(0, 0, 15, 5, 0, 0, TAU), null, m.color, 2.6); for (const x of [-15, 0, 15]) shape(c, () => c.rect(x - 2.4, x ? -2.4 : 2.6, 4.8, 4.8), '#ffffff', INK, 1.2); }
  else if (id === 'wizard') { for (const [x, y, r] of [[-14, 2, 4], [0, -5, 6], [14, 1, 4]]) star(c, x, y, r, '#ffe45c'); }
  else shape(c, () => { c.moveTo(-13, 4); c.lineTo(-15, -8); c.lineTo(-7, -2); c.lineTo(0, -12); c.lineTo(7, -2); c.lineTo(15, -8); c.lineTo(13, 4); c.quadraticCurveTo(0, 8, -13, 4); c.closePath(); }, lin(c, 0, -12, 0, 6, light(m.color, 0.5), m.color, dark(m.color, 0.3)), INK, 1.7);
  c.restore();
}
/** A pin in the colour of a zombie's specialty, for menus and the farm */
export function pathPin(c: C, id: string, s = 1) {
  const p = pathOf(id); if (!p) return;
  c.save(); c.scale(s, s);
  oval(c, 0, 0, 7, 7, p.color, INK, 1.8);
  c.strokeStyle = c.fillStyle = INK; c.lineWidth = 1.8; c.lineCap = c.lineJoin = 'round'; c.beginPath();
  if (id === 'shred') { c.moveTo(1.5, -4); c.lineTo(-2.5, 0.5); c.lineTo(1.5, 0.5); c.lineTo(-1.5, 4); }
  if (id === 'riff') { c.moveTo(-3.5, 2.5); c.lineTo(-1.2, -2.5); c.lineTo(1.2, 2.5); c.lineTo(3.5, -2.5); }
  if (id === 'groove') { c.moveTo(-4, 0); c.quadraticCurveTo(-2, -5, 0, 0); c.quadraticCurveTo(2, 5, 4, 0); }
  if (id === 'low') { c.moveTo(0, -3.5); c.lineTo(0, 3.5); c.moveTo(-2.8, 0.8); c.lineTo(0, 3.5); c.lineTo(2.8, 0.8); }
  if (id === 'blast') { c.moveTo(-3, -3); c.lineTo(3, 3); c.moveTo(3, -3); c.lineTo(-3, 3); }
  if (id === 'time') { c.moveTo(0, -3.6); c.lineTo(0, 0); c.lineTo(2.6, 1.6); }
  if (id === 'scream') { c.ellipse(0, 0, 2.2, 3.4, 0, 0, 7); }
  if (id === 'front') { for (let k = 0; k < 10; k++) { const a = (k * TAU) / 10 - Math.PI / 2, q = k % 2 ? 1.7 : 4; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); }
  c.stroke(); c.restore();
}

// ---------- the Underworld ----------
/** Nose and teeth, so a skull reads as one */
function grin(c: C) { poly(c, [[0, -12.5], [2.6, -7.8], [-2.6, -7.8]], INK, null); for (const x of [-4.5, 0, 4.5]) st(c, [x, -4.6, x, -0.6], INK, 1.6); }
export function lavaTexture(c: C, s: number, floor: boolean) {
  reseed(floor ? 71 : 72);
  c.fillStyle = floor ? '#4a3448' : '#26161f'; c.fillRect(0, 0, s, s);
  const wrap = (x: number, y: number, r: number, fn: (x: number, y: number) => void) => { for (const dx of [0, -s, s]) for (const dy of [0, -s, s]) if (x + dx > -r && x + dx < s + r && y + dy > -r && y + dy < s + r) fn(x + dx, y + dy); };
  for (let k = 0; k < 150; k++) { const x = rr(0, s), y = rr(0, s), r = rr(8, 30), col = floor ? ['#553c52', '#402c40', '#5d4359'][k % 3] : ['#301c27', '#1e1119', '#3a222c'][k % 3]; wrap(x, y, r, (X, Y) => { c.fillStyle = col; c.beginPath(); c.ellipse(X, Y, r, r * 0.5, 0, 0, 7); c.fill(); }); }
  for (let k = 0; k < (floor ? 5 : 16); k++) {
    let x = rr(0, s), y = rr(0, s); const p = [x, y]; for (let i = 0; i < 5; i++) { x += rr(-34, 34); y += rr(-14, 14); p.push(x, y); }
    for (const [w, col] of (floor ? [[4, '#2a1826'], [1.6, '#c8421a']] : [[9, '#7a1a10'], [5, '#ff6a1a'], [2, '#ffd84a']]) as [number, string][]) wrap(p[0], p[1], 180, (X, Y) => { c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; const at = (i: number): [number, number] => [p[i * 2] - p[0] + X, p[i * 2 + 1] - p[1] + Y]; c.beginPath(); c.moveTo(X, Y); for (let i = 1; i < 5; i++) { const [a, b] = at(i), [d, e] = at(i + 1); c.quadraticCurveTo(a, b, (a + d) / 2, (b + e) / 2); } c.stroke(); });
  }
  if (floor) for (let k = 0; k < 40; k++) { const x = rr(4, s - 4), y = rr(4, s - 4); oval(c, x, y, rr(1, 2.6), rr(0.8, 1.5), '#6d5068', null); }
}
export function hellPlot(c: C, _wet: boolean) {
  const q = (k: number, z = 0) => [P(-k, -k, z), P(k, -k, z), P(k, k, z), P(-k, k, z)];
  poly(c, q(0.472), '#1a0d14', '#c8421a', 1.6); poly(c, q(0.42, 1), '#331a26', null);
  for (let k = 0; k < 4; k++) { const m = -0.34 + k * 0.225; st(c, [...P(-0.4, m, 2), ...P(0.4, m, 2)], '#5a2f3e', 5); st(c, [...P(-0.4, m - 0.05, 2.6), ...P(0.4, m - 0.05, 2.6)], '#7d4658', 1.6); st(c, [...P(-0.38, m + 0.1, 1.4), ...P(0.38, m + 0.1, 1.4)], '#ff6a1a', 1); }
}
/** What stands around the lot down there: 0 and 1 tall, the rest low */
export function crag(c: C, kind: number) {
  reseed(90 + kind);
  if (kind === 0) { shadow(c, 26, 11); poly(c, [[-24, 2], [-13, -34], [-7, -26], [1, -76], [10, -36], [16, -44], [25, 1], [0, 8]], lin(c, -22, 0, 22, 0, '#7a5a72', '#4f364a', '#2a1a2a'), INK, 2.2); st(c, [1, -70, -3, -34, 4, -8], '#2a1a2a', 2); st(c, [-9, -20, -4, -8, -8, 0], '#ff6a1a', 2.2); }
  if (kind === 1) { shadow(c, 28, 12); shape(c, () => { c.moveTo(-9, 3); c.quadraticCurveTo(-6, -20, -10, -44); c.lineTo(-24, -62); c.lineTo(-7, -54); c.lineTo(-3, -80); c.lineTo(3, -54); c.lineTo(21, -68); c.lineTo(9, -42); c.quadraticCurveTo(5, -18, 11, 3); c.closePath(); }, lin(c, -10, 0, 10, 0, '#5a4048', '#38262e', '#1c1016'), INK, 2.2); for (const [x, y] of [[-24, -62], [-3, -80], [21, -68]]) { glow(c, x, y, 13, '#ff7a2a'); oval(c, x, y, 3, 3.4, '#ffd04a', INK, 1.2); } }
  if (kind === 2) { shadow(c, 17, 7); for (const [x, r, h, col] of [[-6, -0.3, 19, '#5fd0ff'], [6, 0.3, 22, '#a98bff'], [0, 0, 29, '#ff7ad8']] as [number, number, number, string][]) { c.save(); c.translate(x, 0); c.rotate(r); poly(c, [[-4.5, 0], [-4.5, -h + 5], [0, -h], [4.5, -h + 5], [4.5, 0]], lin(c, -4, 0, 4, 0, light(col, 0.6), col, dark(col, 0.4)), INK, 1.6); c.restore(); } }
  if (kind === 3) { shadow(c, 18, 7); for (const [x, y, s] of [[-9, 0, 0.6], [9, 1, 0.62], [0, -9, 0.7]]) { c.save(); c.translate(x, y); c.scale(s, s); shape(c, () => SKULL(c), '#e9e2cc', INK, 2.2); oval(c, -7, -17, 4.6, 5, INK, null); oval(c, 7, -17, 4.6, 5, INK, null); grin(c); c.restore(); } }
  if (kind === 4) { shape(c, () => c.ellipse(0, 0, 30, 13, 0, 0, TAU), '#7a1a10', INK, 2); shape(c, () => c.ellipse(0, 1, 25, 10, 0, 0, TAU), lin(c, 0, -9, 0, 11, '#ffe45c', '#ff8a1a', '#e0401a'), null); glow(c, 0, 0, 30, '#ff7a2a'); oval(c, -8, 1, 5, 2.6, '#fff3a0', '#e0401a', 1); oval(c, 9, 3, 3.4, 1.8, '#fff3a0', '#e0401a', 1); }
}
export function chainPost(c: C) { shape(c, () => c.roundRect(-3.5, -24, 7, 26, 2), '#3a2a36', INK, 1.8); oval(c, 0, -26, 5, 5, '#8a7a88', INK, 1.7); }
export { mix };
