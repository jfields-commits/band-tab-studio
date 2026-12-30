// Drawings for the late game: the album studio, legend statues, record covers.
import { INK, P, SKULL, axe, box, coin, dark, deco, flames, hornsHand, inBold, inside, light, lin, lookFor, onLeft, onRight, oval, pick, poly, shadow, shape, st, zombie } from './art';
import type { Album, Cover, Player } from './late';

const PI2 = Math.PI * 2;
type C = CanvasRenderingContext2D;

/** The album studio: one floor with a big window onto the desk, a second floor at level 2, a gold record sign at level 3 */
export function studio(c: C, lv: number) {
  shadow(c, 88, 42, 0, 4);
  const x = -1.28, y = -0.82, w = 2.5, d = 1.5, h = [46, 52, 54][lv - 1];
  box(c, x, y, w, d, 0, h, ['#4d3a63', '#6f5590', '#4a3763']);
  // brick lines
  onLeft(c, x, y + d, 0, () => { for (let k = 0; k < 5; k++) st(c, [2, -6 - k * 9, w * 32 - 2, -6 - k * 9], '#4a376355', 1); });
  onLeft(c, x, y + d, 0, () => {
    const W = w * 32;
    // the control room window
    shape(c, () => c.roundRect(8, -h + 9, 44, 25, 3), lin(c, 0, -h + 9, 0, -h + 34, '#ffe9a8', '#ffbf5a'), INK, 2.2);
    inside(c, () => c.rect(9.5, -h + 10.5, 41, 22), () => {
      shape(c, () => c.rect(9, -h + 24, 44, 10), '#3a2a24', INK, 1);
      for (let k = 0; k < 7; k++) { st(c, [14 + k * 5.4, -h + 26, 14 + k * 5.4, -h + 32], '#8a7466', 1.4); oval(c, 14 + k * 5.4, -h + 27 + ((k * 5) % 4), 1.5, 1.1, k % 3 ? '#ff6b5a' : '#7fe06a', null); }
      for (const sx of [13, 41]) { shape(c, () => c.rect(sx, -h + 12, 7, 11), '#2b2433', INK, 1); oval(c, sx + 3.5, -h + 18.5, 2.3, 2.3, '#cfd5e2'); }
      oval(c, 30.5, -h + 19, 5, 5.4, '#8fb95c'); st(c, [25.5, -h + 18, 26, -h + 13.5, 35, -h + 13.5, 35.5, -h + 18], '#231c2b', 2);
    });
    // the door
    shape(c, () => c.roundRect(W - 20, -29, 14, 29, 2), '#e8554a', INK, 2);
    oval(c, W - 9.5, -14, 1.3, 1.3, '#ffd04a');
    // on air
    shape(c, () => c.roundRect(W - 24, -40, 22, 8, 2), '#2b1a1a', INK, 1.4);
    shape(c, () => c.roundRect(W - 22, -38.4, 18, 4.8, 1), '#ff4f42', null);
  });
  onRight(c, x + w, y + d, 0, () => {
    const W = d * 32;
    // a tape reel painted on the side
    for (const rx of [W * 0.3, W * 0.7]) { oval(c, rx, -h * 0.55, 8, 8, '#cfd5e2'); for (let k = 0; k < 3; k++) oval(c, rx + Math.cos((k * PI2) / 3) * 4, -h * 0.55 + Math.sin((k * PI2) / 3) * 4, 1.9, 1.9, '#4a3763', INK, 0.7); oval(c, rx, -h * 0.55, 1.4, 1.4, INK, null); }
    st(c, [W * 0.3, -h * 0.55 + 8, W * 0.7, -h * 0.55 + 8], INK, 1.6);
  });
  if (lv > 1) {
    box(c, x + 0.35, y + 0.2, w - 0.95, d - 0.45, h, 24, ['#3f9aa3', '#5fc6cc', '#3a8f98']);
    onLeft(c, x + 0.35, y + d - 0.25, h, () => { for (let k = 0; k < 3; k++) shape(c, () => c.roundRect(5 + k * 15, -18, 10, 11, 1.5), '#ffe08a', INK, 1.5); });
  }
  const top = lv > 1 ? h + 24 : h;
  // the dish and mast on the roof
  const [mx, my] = P(x + 0.7, y + 0.6, top);
  st(c, [mx, my, mx, my - 20], INK, 4); st(c, [mx, my, mx, my - 20], '#cfd5e2', 2);
  oval(c, mx + 1, my - 20, 8, 5, '#eef2fa', INK, 1.6, -0.6); oval(c, mx + 2, my - 21, 1.6, 1.6, '#ff4f42');
  if (lv > 2) {
    const [gx, gy] = P(x + w - 1, y + d - 0.6, top);
    st(c, [gx, gy, gx, gy - 8], INK, 5);
    oval(c, gx, gy - 21, 15, 15, '#ffd04a', INK, 2.4);
    for (const r of [11.5, 8.5]) oval(c, gx, gy - 21, r, r, undefined, '#c98a1a', 1);
    oval(c, gx, gy - 21, 5, 5, '#fff3d6'); oval(c, gx, gy - 21, 1.3, 1.3, INK, null);
  }
}

const ACTS: Record<string, any> = { guitar: 'guitar', bass: 'bass', drums: 'sing', vocals: 'sing' };
/** Turns a drawing to metal: bronze, or gold for a rare zombie */
export function toMetal(cv: HTMLCanvasElement, gold: boolean) {
  const c = cv.getContext('2d')!, im = c.getImageData(0, 0, cv.width, cv.height), d = im.data;
  const [a, b, e] = gold ? [[92, 52, 10], [226, 158, 38], [255, 240, 170]] : [[48, 34, 26], [156, 104, 62], [236, 200, 150]];
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const v = (d[i] * 0.35 + d[i + 1] * 0.5 + d[i + 2] * 0.15) / 255;
    if (v < 0.13) continue; // keep the outline
    const [p, q, k] = v < 0.55 ? [a, b, (v - 0.13) / 0.42] : [b, e, (v - 0.55) / 0.45];
    for (let n = 0; n < 3; n++) d[i + n] = p[n] + (q[n] - p[n]) * k;
  }
  c.putImageData(im, 0, 0);
}
export function pedestal(c: C, gold: boolean) {
  inBold(() => {
    shadow(c, 26, 12, 0, 3);
    box(c, -0.36, -0.36, 0.72, 0.72, 0, 6, ['#e4e0d2', '#b9b4a8', '#858079']);
    box(c, -0.28, -0.28, 0.56, 0.56, 6, 14, ['#f0ecdf', '#c6c1b4', '#908b83']);
    onLeft(c, -0.28, 0.28, 6, () => shape(c, () => c.roundRect(3, -11, 12, 7, 1), gold ? '#ffd04a' : '#c98a50', INK, 1));
  });
}
export function statueFigure(c: C, z: Player) {
  c.save(); c.translate(0, -19); c.scale(0.86, 0.86);
  zombie(c, lookFor(z.look, z.g, z.wear), { act: ACTS[z.part], beat: 1, walk: 0, bang: 0, face: 1, back: false, horns: false, blink: false });
  c.restore();
}
/** For menus and before one is placed: a statue of nobody in particular */
export function statueIcon(c: C) {
  pedestal(c, false);
  c.save(); c.translate(0, -22); c.scale(1.25, 1.25); hornsHand(c, 0, 0, 1, false); c.restore();
}

export const BGS: [string, string][] = [['#d8432f', '#7d1a1a'], ['#ffb52e', '#d8641b'], ['#5fae3a', '#1f5a34'], ['#2fa7b8', '#0b4a5d'], ['#7a55c9', '#2f1d5c'], ['#ff7fb4', '#a02a6a'], ['#f4ecd8', '#c9b48a'], ['#3a3346', '#120d18']];
export const ART_NAMES = ['The singer', 'Skull', 'Pick', 'Guitar', 'Tour van', 'Fire', 'Koi pond', 'Horns', 'Gold coin', 'Main stage'];
export const PAT_NAMES = ['Plain', 'Rays', 'Moon', 'Checkers'];
/** A record cover, s by s */
export function albumCover(c: C, s: number, a: { name: string; cover: Cover; star?: Player }) {
  const [hi, lo] = BGS[a.cover.bg] ?? BGS[0], ink = a.cover.bg === 6 ? '#3d2210' : '#fff6dc';
  c.save(); c.beginPath(); c.rect(0, 0, s, s); c.clip(); c.scale(s / 100, s / 100);
  const g = c.createLinearGradient(0, 0, 0, 100); g.addColorStop(0, hi); g.addColorStop(1, lo); c.fillStyle = g; c.fillRect(0, 0, 100, 100);
  if (a.cover.pat === 1) { c.fillStyle = light(hi, 0.45) + '66'; for (let k = 0; k < 12; k++) { const r = (k * PI2) / 12; c.beginPath(); c.moveTo(50, 56); c.lineTo(50 + Math.cos(r) * 110, 56 + Math.sin(r) * 110); c.lineTo(50 + Math.cos(r + 0.26) * 110, 56 + Math.sin(r + 0.26) * 110); c.fill(); } }
  if (a.cover.pat === 2) { c.fillStyle = light(hi, 0.7); c.beginPath(); c.arc(50, 52, 33, 0, 7); c.fill(); }
  if (a.cover.pat === 3) { c.fillStyle = dark(lo, 0.45) + '99'; for (let i = 0; i < 10; i++) for (let j = 7; j < 10; j++) if ((i + j) % 2) c.fillRect(i * 10, j * 10, 10, 10); }
  c.save(); c.translate(50, 60);
  const put = (dy: number, k: number, fn: () => void) => { c.translate(0, dy); c.scale(k, k); fn(); };
  switch (a.cover.art) {
    case 0: put(66, 1.75, () => zombie(c, lookFor(a.star?.look ?? 1, a.star?.g, a.star?.wear), { walk: 0, bang: 0, face: 1, back: false, horns: true, blink: false })); break;
    case 1: put(22, 1.45, () => { shape(c, () => SKULL(c), '#f4f0e2', INK, 1.6); oval(c, -7, -17, 4.6, 5, INK, null); oval(c, 7, -17, 4.6, 5, INK, null); poly(c, [[0, -12], [2.4, -7.5], [-2.4, -7.5]], INK, null); }); break;
    case 2: put(0, 3, () => pick(c, 0, 0, 1, 0.12, 0)); break;
    case 3: put(4, 1.5, () => axe(c, false, -6, 6, -0.9, 1)); break;
    case 4: put(14, 0.85, () => deco(c, 'van')); break;
    case 5: put(44, 2, () => flames(c, 1.2)); break;
    case 6: put(0, 0.85, () => deco(c, 'pond')); break;
    case 7: put(18, 2.5, () => hornsHand(c, 0, 0, 1, false)); break;
    case 8: put(0, 1, () => coin(c, 26)); break;
    default: put(22, 0.5, () => deco(c, 'stage'));
  }
  c.restore();
  // the title: shrinks to fit, never cut off
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  let px = 15; const font = () => { c.font = `900 ${px}px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif`; };
  for (font(); px > 6 && c.measureText(a.name).width > 90; font()) px -= 0.5;
  c.strokeStyle = a.cover.bg === 6 ? '#fff6dc' : INK; c.lineWidth = px / 4; c.strokeText(a.name, 50, 13); c.fillStyle = ink; c.fillText(a.name, 50, 13);
  c.restore();
  c.strokeStyle = INK; c.lineWidth = Math.max(1.5, s / 34); c.strokeRect(c.lineWidth / 2, c.lineWidth / 2, s - c.lineWidth, s - c.lineWidth);
}
export const drawAlbum = (c: C, s: number, a: Album) => albumCover(c, s, a);
/** Somebody nobody knows yet */
export function stranger(c: C) {
  c.fillStyle = '#2f5a20'; c.beginPath(); c.arc(23, 22, 13, 0, 7); c.fill(); c.fillRect(13, 34, 20, 14);
  c.fillStyle = '#c9f29b'; c.font = '900 20px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 23, 23);
}
