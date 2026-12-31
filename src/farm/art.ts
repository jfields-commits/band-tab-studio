
import { bigCrop, moreCrop, mythBack, mythFront } from './moreart';
import { BUILDING_GLOWS, SEASON_GLOW, SHIRT_CLOTH, building, facePaint, fancyAxe, hat, seasonCrop, shirt } from './props';

export type C = CanvasRenderingContext2D;
export type Pt = number[];
export type Fill = string | CanvasGradient;
// ---------- metalhead zombies ----------
export type Gear = 'bald' | 'bandana' | 'cap' | 'beanie' | 'spikes' | 'phones';
export interface Look {
  skin: string[];
  gear: Gear;
  cloth: string;
  vest: string[];
  tee: string;
  pants: string[];
  patch: string[];
  key: string;
}
/** What a zombie is busy with: playing, or working on the farm */
export type Act = 'guitar' | 'bass' | 'sing' | 'drum' | 'skate' | 'fish' | 'warm' | 'water' | 'pick' | 'nap' | 'shred' | 'stomp' | 'mill' | 'porch' | 'selfie' | 'lift';
export interface Pose {
  act?: Act;
  beat?: number;
  walk: number;
  bang: number;
  face: 1 | -1;
  back: boolean;
  horns: boolean;
  blink: boolean;
}
export const TW = 64;

export const TH = 32;

export const INK = '#2c1a10';

export const TAU = Math.PI * 2;

export const P = (x?: any, y?: any, z = 0): [number, number] => [((x - y) * TW) / 2, ((x + y) * TH) / 2 - z];

// the same "random" details every time a thing is drawn
export let seed = 1;

export const R = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

export const rr = (a: number, b: number) => a + R() * (b - a);

export const reseed = (n: number) => {
  seed = ((n * 7919 + 101) % 2147483646) + 1;
  for (let i = 0; i < 4; i++) R();
};

// ---------- shading ----------
export const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);

export const mix = (a: string, b: string, k: number) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

export const light = (s: string, k: number) => mix(s, '#fff6d0', k);

export const dark = (s: string, k: number) => mix(s, '#1c0f1e', k);

export const edgeOf = (fill: unknown) => (isHex(fill) ? dark(fill, 0.68) : INK);

export let bold = false;

export const inBold = (e?: any) => {
  let t = bold;
  bold = true;
  e();
  bold = t;
};

export const stops = (e?: any, t?: any) => (
  t.forEach((o: any, a: any) => {
    if (bold) {
      e.addColorStop(a ? a / t.length + 0.015 : 0, o);
      e.addColorStop(a < t.length - 1 ? (a + 1) / t.length - 0.015 : 1, o);
    } else {
      e.addColorStop(a / (t.length - 1), o);
    }
  }),
  e
);

export const boldInk = (e?: any) => (isHex(e) ? mix(e, '#0d0806', 0.72) : e);

export function lin(c?: any, x0?: any, y0?: any, x1?: any, y1?: any, ...s: any) {
  return stops(c.createLinearGradient(x0, y0, x1, y1), s);
}

export function rad(c?: any, x?: any, y?: any, r?: any, ...s: any) {
  return stops(c.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.05, x, y, r), s);
}

export function shape(c?: any, d?: any, fill?: any, edge?: any, lw = 1.1) {
  c.beginPath();
  d();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (edge) {
    let r = bold && fill && lw >= 0.7;
    c.strokeStyle = r ? boldInk(edge) : edge;
    c.lineWidth = r ? lw * 1.65 : lw;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.stroke();
  }
}

export function inside(c: C, d: () => void, f: () => void) {
  c.save();
  c.beginPath();
  d();
  c.clip();
  f();
  c.restore();
}

/** A stroke through points; six numbers make a curve */
export function st(c: C, p: number[], col: string, lw: number) {
  c.beginPath();
  c.moveTo(p[0], p[1]);
  if (p.length === 6) c.quadraticCurveTo(p[2], p[3], p[4], p[5]);
  else for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.strokeStyle = col;
  c.lineWidth = lw;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}

/** A plain colour becomes light at the top left and dark at the bottom right, with an outline in its own dark shade */
export function poly(c: C, pts: Pt[], fill?: Fill | null, stroke: string | null = INK, lw = 1.1) {
  let f = fill;
  if (isHex(fill) && stroke !== fill) {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    f = lin(c, Math.min(...xs), Math.min(...ys), Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * 0.4, Math.max(...ys), light(fill, 0.26), fill, dark(fill, 0.24));
  }
  shape(
    c,
    () => {
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
    },
    f,
    stroke === INK ? edgeOf(fill) : stroke,
    lw,
  );
}

export function oval(c: C, x: number, y: number, rx: number, ry: number, fill?: Fill | null, stroke: string | null = INK, lw = 1.1, rot = 0) {
  let f = fill;
  if (isHex(fill) && Math.max(rx, ry) > 1.8) {
    const r = Math.max(rx, ry);
    f = rad(c, x, y, r * 1.1, light(fill, 0.5), fill, dark(fill, 0.3));
  }
  shape(c, () => c.ellipse(x, y, rx, ry, rot, 0, TAU), f, stroke === INK ? edgeOf(fill) : stroke, lw);
}

export function tube(c?: any, draw?: any, color?: any, lw?: any) {
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (let [col, w] of [
    [bold ? boldInk(dark(color, 0.66)) : dark(color, 0.66), lw + (bold ? 3 : 2)],
    [color, lw],
  ] as any[]) {
    c.beginPath();
    draw();
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  }
  c.save();
  c.translate(-lw * 0.17, -lw * 0.17);
  c.beginPath();
  draw();
  c.strokeStyle = light(color, 0.55);
  c.lineWidth = lw * 0.3;
  c.stroke();
  c.restore();
}

/** A box standing on the ground: corner (x,y), size (w,d) in tiles, from height z, h tall. Colours: top, left face, right face. */
export function box(c: C, x: number, y: number, w: number, d: number, z: number, h: number, [top, left, right]: string[]) {
  poly(c, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], left);
  poly(c, [P(x + w, y + d, z), P(x + w, y, z), P(x + w, y, z + h), P(x + w, y + d, z + h)], right);
  poly(c, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], top);
  st(c, [...P(x + 0.02, y + d, z + h - 0.8), ...P(x + w, y + d, z + h - 0.8), ...P(x + w, y + 0.02, z + h - 0.8)], '#ffffff59', 1);
}

export function onLeft(c?: any, x?: any, y?: any, z?: any, fn?: any) {
  let [px, py] = P(x, y, z);
  c.save();
  c.transform(1, TH / TW, 0, 1, px, py);
  fn();
  c.restore();
}

export function onRight(c?: any, x?: any, y?: any, z?: any, fn?: any) {
  let [px, py] = P(x, y, z);
  c.save();
  c.transform(1, -TH / TW, 0, 1, px, py);
  fn();
  c.restore();
}

export function shadow(c?: any, rx?: any, ry?: any, x = 0, y = 2, a = 0.5) {
  c.save();
  c.translate(x, y);
  c.scale(1, ry / rx);
  let g2 = c.createRadialGradient(0, 0, 0, 0, 0, rx * 1.12);
  g2.addColorStop(0, `rgba(18,30,12,${a})`);
  g2.addColorStop(0.66, `rgba(18,30,12,${a * 0.72})`);
  g2.addColorStop(1, 'rgba(18,30,12,0)');
  if (bold) {
    c.fillStyle = `rgba(14,26,10,${a * 0.62})`;
    c.beginPath();
    c.arc(0, 0, rx * 0.86, 0, TAU);
    c.fill();
  } else {
    c.fillStyle = g2;
    c.fillRect(-rx * 1.2, -rx * 1.2, rx * 2.4, rx * 2.4);
  }
  c.restore();
}

export function grassTexture(c?: any, s?: any, bright?: any) {
  reseed(bright ? 5 : 9);
  c.fillStyle = bright ? '#6cab48' : '#54903d';
  c.fillRect(0, 0, s, s);
  let wrap = (x?: any, y?: any, r?: any, f?: any) => {
      for (let dx of [-s, 0, s])
        for (let dy of [-s, 0, s]) {
          if (x + dx > -r && x + dx < s + r && y + dy > -r && y + dy < s + r) {
            c.save();
            c.translate(x + dx, y + dy);
            f();
            c.restore();
          }
        }
    },
    [n, r, i] = bright ? ['#649f42', '#76b551', '#4f8a35'] : ['#4c8537', '#5d9b45', '#3d7230'];
  for (let i = 0; i < 30; i++) {
    let r2 = rr(26, 62),
      k = rr(0, s),
      d = rr(0, s),
      r3 = i % 2 ? n : r,
      u = Array.from({ length: 5 }, () => [rr(-r2 * 0.5, r2 * 0.5), rr(-r2 * 0.2, r2 * 0.2), rr(r2 * 0.35, r2 * 0.6)]);
    wrap(k, d, r2 * 1.2, () => {
      c.globalAlpha = 0.45;
      c.fillStyle = r3;
      c.beginPath();
      for (let [b, m, g] of u) {
        c.moveTo(b + g, m);
        c.ellipse(b, m, g, g * 0.45, 0, 0, TAU);
      }
      c.fill();
    });
  }
  for (let i2 = 0; i2 < (s * s) / 900; i2++) {
    let x = rr(0, s),
      y = rr(0, s),
      h2 = 2 + Math.floor(R() * 3),
      h = Array.from({ length: h2 }, () => rr(2.5, 5)),
      w = R() < 0.7 ? i : r;
    wrap(x, y, 9, () => h.forEach((h3, a) => st(c, [a * 2.2 - h2, 0, a * 2.2 - h2 + (a - h2 / 2) * 0.4, -h3 * 0.6, a * 2.2 - h2 + (a - h2 / 2) * 0.9, -h3], w, 1.15)));
  }
}

export function tuft(c: C, x: number, y: number, s = 1) {
  for (let i = -3; i < 4; i++)
    st(c, [x + i * 1.3 * s, y, x + i * 1.8 * s, y - 5 * s, x + i * 3 * s, y - (10 - Math.abs(i) * 1.6) * s], ['#4f8a24', '#7dbb35', '#a5d64a'][Math.abs(i) % 3], 1.7 * s);
}

export function flower(c: C, x: number, y: number, n: number) {
  const col = ['#ffffff', '#ffd84d', '#d9a6ff', '#ffa9b8'][n % 4];
  for (let k = 0; k < 5; k++) shape(c, () => c.ellipse(x + Math.cos((k * TAU) / 5) * 1.9, y + Math.sin((k * TAU) / 5) * 1.4, 1.4, 1.1, 0, 0, TAU), col);
  shape(c, () => c.ellipse(x, y, 1.1, 0.9, 0, 0, TAU), '#f0a020');
}

export const STONE = ['#e4e0d2', '#b9b4a8', '#858079'];

export function rail(e?: any, t?: any, o?: any, a?: any) {
  inBold(() => {
    reseed(a + 3);
    let [n, r] = P(...t),
      [i, s] = P(...o);
    for (let f of [6, 15]) {
      let l = rr(-0.8, 0.8),
        d = rr(-0.8, 0.8);
      poly(
        e,
        [
          [n, r - f - 3 + l],
          [i, s - f - 3 + d],
          [i, s - f + 3 + d],
          [n, r - f + 3 + l],
        ],
        STONE[1],
        '#3a3733',
        1,
      );
      st(e, [n, r - f - 1.7 + l, i, s - f - 1.7 + d], STONE[0], 1.5);
      let h = rr(0.25, 0.6),
        u = (b?: any) => [n + (i - n) * b, r + (s - r) * b - f + 0.9 + l * (1 - b) + d * b];
      st(e, [...u(h), ...u(h + 0.22)], STONE[2], 1);
    }
    if ((t[0] + t[1]) % 2 === 0) {
      post(e, n, r);
    }
  });
}

export function post(e?: any, t?: any, o?: any) {
  inBold(() => {
    shadow(e, 10, 4.5, t + 3, o + 1, 0.4);
    poly(
      e,
      [
        [t - 5, o - 1],
        [t, o + 1.6],
        [t, o - 23],
        [t - 5, o - 25.6],
      ],
      STONE[0],
      '#3a3733',
      1,
    );
    poly(
      e,
      [
        [t, o + 1.6],
        [t + 5, o - 1],
        [t + 5, o - 25.6],
        [t, o - 23],
      ],
      STONE[2],
      '#3a3733',
      1,
    );
    poly(
      e,
      [
        [t - 5, o - 25.6],
        [t, o - 28.2],
        [t + 5, o - 25.6],
        [t, o - 23],
      ],
      '#f6f3e8',
      '#3a3733',
      1,
    );
    st(e, [t - 3.2, o - 5, t - 3, o - 12], STONE[1], 1);
    st(e, [t - 1.6, o - 14, t - 1.8, o - 19], STONE[1], 1);
  });
}

export function plotTile(e?: any, t?: any) {
  reseed(31);
  let [o, a, n, r, i] = t ? ['#120804', '#26140b', '#3a2114', '#523322', '#6d4a36'] : ['#1d0c05', '#3a1c0d', '#60321a', '#844a28', '#a4663c'],
    s = 0.472,
    f = (h?: any) => () => {
      h.forEach(([u, b]: any, m: any) => (m ? e.lineTo(u, b) : e.moveTo(u, b)));
      e.closePath();
    },
    l = (h?: any) =>
      Array.from({ length: 9 }, (u, b) => {
        let [m, g] = h((b / 9) * 2 * s - s);
        return P(m + rr(-0.008, 0.008), g + rr(-0.008, 0.008));
      }),
    d = f([...l((h: any) => [h, -s]), ...l((h: any) => [s, h]), ...l((h: any) => [-h, s]), ...l((h: any) => [-s, -h])]);
  shape(e, d, o, '#3c6219', 1.3);
  inside(e, d, () => {
    for (let b = 0; b < 4; b++) {
      let m = -0.5 + (b + 0.5) / 4,
        g = (x?: any, M?: any, v?: any, y?: any) => [
          ...Array.from({ length: 23 }, (T, P2) => P(-0.52 + (P2 / 22) * 1.04, m + x + rr(-v, v), y)),
          ...Array.from({ length: 23 }, (T, P2) => P(0.52 - (P2 / 22) * 1.04, m + M + rr(-v, v), y)),
        ];
      shape(e, f(g(-0.085, 0.1, 0.012, 0.6)), a);
      shape(e, f(g(-0.09, 0.05, 0.016, 1.4)), n);
      shape(e, f(g(-0.095, -0.02, 0.02, 2)), r);
      for (let x = 0; x < 15; x++) {
        let [M, v] = P(rr(-0.48, 0.48), m + rr(-0.1, 0.08), 1.6),
          y = rr(0.6, 1.5);
        shape(e, () => e.ellipse(M, v, y, y * 0.66, 0, 0, TAU), [i, a, r][x % 3]);
      }
      for (let x = 0; x < 5; x++) {
        let M = rr(-0.46, 0.36),
          v = m - 0.085 + rr(-0.01, 0.01);
        st(e, [...P(M, v, 2), ...P(M + rr(0.04, 0.1), v, 2)], i, 0.9);
      }
    }
    if (t)
      for (let [b, m] of [
        [-9, -3.5],
        [7, 3.5],
        [11, -4],
        [-3, 7],
      ] as any[])
        shape(e, () => e.ellipse(b, m, 3.2, 1, 0.46, 0, TAU), '#a9d4ee55');
  });
}

export const LEAF = ['#b7e35a', '#5da52f', '#2f6d23'];

export const LEAF_BACK = ['#8fcb45', '#3f8b2a', '#1f5520'];

export function leaf(c: C, x: number, y: number, l: number, a: number, w = 0.36, cols = LEAF) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  shape(
    c,
    () => {
      c.moveTo(0, 0);
      c.bezierCurveTo(l * 0.25, -l * w, l * 0.7, -l * w, l, 0);
      c.bezierCurveTo(l * 0.7, l * w * 0.8, l * 0.25, l * w * 0.8, 0, 0);
    },
    lin(c, 0, -l * w, 0, l * w, ...cols),
    '#24511c',
    0.9,
  );
  st(c, [l * 0.08, 0, l * 0.5, -l * 0.06, l * 0.88, 0], '#d6f28a88', 0.8);
  c.restore();
}

export const stem = (c?: any, p?: any, w = 2.2) => {
  st(c, p, '#0e1a09', w + 2.8);
  st(c, p, '#6fb53a', w);
  st(
    c,
    p.map((v: any, i: any) => (i % 2 ? v : v - w * 0.22)),
    '#b7e35a',
    w * 0.3,
  );
};

export const pickPath = (c: C) => {
  c.moveTo(0, 10);
  c.bezierCurveTo(-3, 9, -9, -1, -9, -5);
  c.bezierCurveTo(-9, -10, 9, -10, 9, -5);
  c.bezierCurveTo(9, -1, 3, 9, 0, 10);
  c.closePath();
};

export const PICKS = [
  ['#ffcf5c', '#c8641b', '#5a230c'],
  ['#b9fff2', '#23a99b', '#0b5a5d'],
  ['#ffb0a0', '#dd2f35', '#74101f'],
  ['#f3d5ff', '#9a55d8', '#4a1f86'],
  ['#fffbd0', '#ffc928', '#a8690f'],
];

export function pick(c?: any, x?: any, y?: any, s?: any, r?: any, kind?: any) {
  let k = PICKS[kind === 4 ? 4 : kind % 4],
    d = () => pickPath(c);
  c.save();
  c.translate(x, y);
  c.rotate(r);
  c.scale(s, s);
  shape(c, d, rad(c, 0, -1, 12, ...k), dark(k[2], 0.3), 1.1 / Math.max(0.7, s));
  inside(c, d, () => {
    for (let i = 0; i < 9; i++) {
      let X = rr(-8, 8),
        Y = rr(-8, 8);
      shape(
        c,
        () => {
          c.moveTo(X - 3, Y);
          c.bezierCurveTo(X - 2, Y - 3, X + 2, Y - 2, X + 3.5, Y + rr(-2, 2));
          c.bezierCurveTo(X + 1, Y + 2.5, X - 2, Y + 2, X - 3, Y);
        },
        kind % 4 === 0 ? (i % 2 ? '#4a1a08aa' : '#ffb43888') : i % 2 ? '#ffffff50' : k[2] + '50',
      );
    }
    shape(
      c,
      () => {
        c.moveTo(-9, -12);
        c.lineTo(9, -12);
        c.lineTo(9, -7);
        c.quadraticCurveTo(0, -5, -7, 0);
        c.lineTo(-10, 0);
        c.closePath();
      },
      lin(c, 0, -9, 0, 0, bold ? '#ffffff70' : '#ffffffb0', '#ffffff10'),
    );
  });
  st(c, [-6.5, -4, -6, -7.3, -1, -8], '#ffffffdd', 1.3);
  c.restore();
}

export function sprout(c: C, x: number, y: number, s = 1) {
  stem(c, [x, y, x, y - 7 * s], 1.8);
  leaf(c, x, y - 6 * s, 9 * s, -0.5, 0.42);
  leaf(c, x, y - 6 * s, 9 * s, Math.PI + 0.5, 0.42);
}

/** The leafy skirt most crops stand in */
export function skirt(c: C, s: number) {
  for (const [x, y, l, a] of [
    [-3, 0, 21, Math.PI + 0.3],
    [3, 0, 21, -0.3],
    [-2, -2, 19, Math.PI + 0.8],
    [2, -2, 19, -0.8],
    [0, 3, 17, Math.PI - 0.25],
    [0, 3, 17, 0.25],
  ])
    leaf(c, x * s, y * s, l * s, a, 0.34, LEAF_BACK);
}

export function glow(e?: any, t?: any, o?: any, a?: any, n?: any) {
  let r = e.createRadialGradient(t, o, 0, t, o, a);
  r.addColorStop(0, n + 'aa');
  r.addColorStop(0.45, n + '55');
  r.addColorStop(1, n + '00');
  e.fillStyle = r;
  e.fillRect(t - a, o - a, 2 * a, 2 * a);
}

export function glowStick(e?: any, t?: any, o?: any, a?: any, n?: any, r?: any) {
  let i = t + n,
    s = o - a;
  for (let [f, l] of [
    [r + '30', 15],
    [r + '50', 10],
    [dark(r, 0.5), 6.4],
    [r, 4.8],
    ['#ffffffdd', 1.8],
  ] as any[])
    st(e, [t, o, i, s], f, l);
  glow(e, i, s - 3, 13, r);
  shape(e, () => e.ellipse(i, s - 3, 3.9, 5, n * 0.03, 0, TAU), rad(e, i, s - 3, 5.5, '#ffffff', light(r, 0.4), r), dark(r, 0.5), 1);
}

export function stringTree(e?: any) {
  let t = ['#c9f27a', '#5fae3a', '#1f5a34'],
    o = [t[1], t[2], dark(t[2], 0.35)];
  for (let [a, n, r] of [
    [-17, -42, 13],
    [18, -43, 13],
    [0, -37, 12],
  ] as any[])
    blob(e, a, n, r, o);
  shape(
    e,
    () => {
      e.moveTo(-13, 5);
      e.quadraticCurveTo(-6, 1, -5.5, -12);
      e.lineTo(-5, -62);
      e.lineTo(5, -62);
      e.lineTo(5.5, -12);
      e.quadraticCurveTo(6, 1, 14, 6);
      e.quadraticCurveTo(5, 4, 1, 8);
      e.quadraticCurveTo(-5, 4, -13, 5);
      e.closePath();
    },
    lin(e, -6, 0, 6, 0, '#8a5fc0', '#4b2a78', '#26123f'),
    '#160a26',
    1.1,
  );
  for (let a = -8; a > -58; a -= 6) st(e, [-5, a, 5, a], '#e6e9f2', 1);
  for (let a of [-17, -29, -41]) oval(e, 0, a, 1.3, 1.3, '#9ff5e6', null);
  for (let [a, n, r] of [
    [-20, -57, 13],
    [20, -58, 13],
    [-10, -69, 12],
    [11, -70, 12],
  ] as any[])
    blob(e, a, n, r, t);
  shape(
    e,
    () => {
      e.moveTo(-5, -62);
      e.lineTo(-9, -70);
      e.lineTo(-6, -90);
      e.lineTo(9, -84);
      e.lineTo(7, -68);
      e.lineTo(5, -62);
      e.closePath();
    },
    lin(e, -8, -88, 8, -64, '#a77be0', '#5a3390', '#2b1549'),
    '#160a26',
    1.1,
  );
  for (let a = 0; a < 7; a++) {
    let n = a < 4,
      r = n ? -67.5 - a * 5.6 : -68 - (a - 4) * 6,
      i = n ? -8.4 + a * 0.5 : 7.4 + (a - 4) * 0.5,
      s = n ? -1 : 1;
    st(e, [i, r, i + s * 4, r], '#3a3646', 2.2);
    st(e, [i, r, i + s * 4, r], '#cfd4e2', 1.1);
    oval(e, i + s * 5, r, 2.3, 1.8, '#ffe28a', '#5d360a', 0.7);
  }
  for (let a = 0; a < 7; a++) st(e, [-3.9 + a * 1.3, -4, -3.9 + a * 1.3, -63, -3.9 + a * 1.3, -63, -4.5 + a * 1.5, -74], '#f4f6ffcc', 0.5);
  for (let [a, n, r, i] of [
    [-23, -34, 1.75, 0],
    [22, -35, 1.4, 1],
    [-11, -24, 1.65, 1],
    [13, -25, 1.5, 0],
  ] as any[]) {
    st(e, [a, n - 12, a, n - 6], '#24511c', 1.6);
    axe(e, !!i, a, n, r, 0.56);
  }
}

export function drumstick(c?: any, x?: any, y?: any, tall?: any, lean?: any, ripe?: any) {
  let X = x + lean,
    Y = y - tall,
    w = ripe ? 5 : 3.6,
    b2 = ripe ? '#e3ab64' : '#b9c96a';
  st(c, [x, y, X, Y], '#170d07', w + 3.2);
  st(c, [x, y, X, Y], b2, w);
  st(c, [x + w * 0.24, y, X + w * 0.24, Y], dark(b2, 0.3), w * 0.4);
  st(c, [x - w * 0.24, y, X - w * 0.24, Y], light(b2, 0.65), w * 0.26);
  if (ripe) {
    shape(c, () => c.ellipse(X, Y - 3, 3.7, 4.8, lean * 0.03, 0, TAU), rad(c, X, Y - 3, 5, '#fffdf0', '#f0d29a', '#b5803f'), '#5d3a16', 1);
    st(c, [x + lean * 0.3 - 2, y - tall * 0.3, x + lean * 0.3 + 2, y - tall * 0.3 - 0.6], '#8d2f2a', 1.6);
    st(c, [x + lean * 0.36 - 2, y - tall * 0.36, x + lean * 0.36 + 2, y - tall * 0.36 - 0.6], '#8d2f2a', 0.8);
  } else {
    leaf(c, X, Y, 8, -1.2, 0.45);
  }
}

export function cymbalBloom(c?: any, x?: any, y?: any, s?: any, n = false) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  for (let [n2, len, cols] of [
    [14, 21, ['#ffd23f', '#f09a1a', '#b0560c']],
    [13, 18, ['#fff08a', '#ffc62e', '#d8820f']],
  ] as any[])
    for (let i = 0; i < n2; i++) {
      let a = (i / n2) * TAU + (n2 === 13 ? 0.2 : 0);
      c.save();
      c.rotate(a);
      shape(
        c,
        () => {
          c.moveTo(9, -3.4);
          c.quadraticCurveTo(len * 0.8, -5, len, 0);
          c.quadraticCurveTo(len * 0.8, 5, 9, 3.4);
          c.closePath();
        },
        n ? lin(c, 8, 0, len, 0, `hsl(${(a / TAU) * 360 + 30} 85% 42%)`, `hsl(${(a / TAU) * 360} 95% ${n2 === 13 ? 70 : 58}%)`) : lin(c, 8, 0, len, 0, cols[2], cols[1], cols[0]),
        n ? '#4a2456' : '#8a420a',
        n2 === 14 ? 0.7 : 0.6,
      );
      c.restore();
    }
  shape(
    c,
    () => c.ellipse(0, 0, 13, 12.4, 0, 0, TAU),
    n ? lin(c, -12, -12, 12, 12, '#ffe9a0', '#ff8fc0', '#8f7bff', '#4fd8e8', '#b7f27a') : rad(c, 0, 0, 14, '#fff7c4', '#e9b444', '#8f5a14'),
    n ? '#4a2456' : '#5d360a',
    1.1,
  );
  inside(
    c,
    () => c.ellipse(0, 0, 13, 12.4, 0, 0, TAU),
    () => {
      for (let [a, w] of [
        [-2.4, 0.34],
        [0.75, 0.3],
        [2.2, 0.12],
        [-0.8, 0.12],
      ] as any[])
        shape(
          c,
          () => {
            c.moveTo(0, 0);
            c.arc(0, 0, 14, a - w, a + w);
            c.closePath();
          },
          '#fffbe055',
        );
      for (let r of [11, 9.4, 7.8, 6.2]) shape(c, () => c.ellipse(0, 0, r, r * 0.95, 0, 0, TAU), null, '#7a480c66', 0.6);
    },
  );
  shape(c, () => c.ellipse(0, 0, 4.4, 4.1, 0, 0, TAU), rad(c, 0, 0, 5, '#fffce0', '#f2c659', '#a56a18'), '#6b420e', 0.8);
  shape(c, () => c.ellipse(0, 0, 1.3, 1.2, 0, 0, TAU), '#2c1a10');
  c.restore();
}

/** A hand throwing the horns, coming out of the dirt at (x,y) */
export function hornsHand(c: C, x: number, y: number, s: number, dirt = true) {
  const skin = ['#d6eb9b', '#8fb95c', '#4d7338'],
    E = '#26311c';
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  if (dirt) {
    shadow(c, 13, 5, 0, 2, 0.5);
    oval(c, 0, 1, 11, 4.6, '#7d4a27');
  }
  st(c, [0, 0, 0, -11], E, 7);
  st(c, [0, 0, 0, -11], skin[1], 5.2);
  st(c, [-1.4, 0, -1.4, -10], skin[0], 1.4);
  for (const o of [-3.7, 3.9]) {
    st(c, [o, -15, o * 1.4, -25], E, 4.4);
    st(c, [o, -15, o * 1.4, -25], skin[1], 2.8);
    st(c, [o - 0.5, -15, o * 1.4 - 0.5, -25], skin[0], 0.9);
  }
  shape(c, () => c.ellipse(0, -14, 6.3, 5.6, 0, 0, TAU), rad(c, 0, -14, 7, ...skin), E, 1);
  st(c, [-2.8, -16.5, -2.2, -13, 2.8, -13.5], E, 1);
  st(c, [0.4, -16.8, 0.5, -13.8], E, 0.9);
  st(c, [-5, -12, 0, -10.5, 4, -12.6], E, 1.1);
  poly(
    c,
    [
      [-4.6, -7.5],
      [4.6, -7.5],
      [4.6, -3],
      [-4.6, -3],
    ],
    '#332c3b',
  );
  for (const i of [-3, 0, 3])
    poly(
      c,
      [
        [i - 1.3, -4.2],
        [i, -8],
        [i + 1.3, -4.2],
      ],
      '#dfe3ee',
      '#4a4658',
      0.6,
    );
  if (dirt)
    for (const [a, b] of [
      [-7, 1],
      [6, 2.4],
      [1, 4],
    ])
      oval(c, a, b, 2.4, 1.6, '#a06a3b', null);
  c.restore();
}

export function vestOnStone(c?: any, c2?: any) {
  shape(
    c,
    () => {
      c.moveTo(-14, -30);
      c.quadraticCurveTo(-8, -35, -4, -31);
      c.lineTo(0, -21);
      c.lineTo(4, -31);
      c.quadraticCurveTo(8, -35, 14, -30);
      c.quadraticCurveTo(11.5, -24, 13, -11);
      c.lineTo(10, -12.5);
      c.lineTo(7.5, -10);
      c.lineTo(5, -12);
      c.lineTo(1.4, -10);
      c.lineTo(0, -20);
      c.lineTo(-1.4, -10);
      c.lineTo(-5, -12);
      c.lineTo(-7.5, -10);
      c.lineTo(-10, -12.5);
      c.lineTo(-13, -11);
      c.quadraticCurveTo(-11.5, -24, -14, -30);
      c.closePath();
    },
    c2 ? lin(c, -12, -34, 12, -10, '#8a5fc0', '#3d2360', '#1b0f2e') : lin(c, -12, -34, 12, -10, '#9cbde2', '#4f76a6', '#24406a'),
    c2 ? '#120820' : '#16243f',
    1.1,
  );
  for (let s of [-1, 1]) {
    st(c, [s * 3.6, -29, s * 1.6, -13], '#d9e7f888', 0.7);
    st(c, [s * 11.8, -28, s * 11, -15], '#d9e7f866', 0.7);
  }
  poly(
    c,
    [
      [-10.5, -26],
      [-5.5, -26],
      [-5.5, -21],
      [-10.5, -21],
    ],
    '#e8443f',
    INK,
    0.7,
  );
  st(c, [-9.4, -22.5, -8.6, -24.8, -8, -22, -7.2, -24.8, -6.5, -22.5], '#fff3d8', 0.7);
  oval(c, 7.8, -23.5, 2.9, 2.9, '#ffd04a', INK, 0.7);
  poly(
    c,
    [
      [5.5, -17],
      [10.5, -17],
      [8, -13.4],
    ],
    '#4ac2b5',
    INK,
    0.7,
  );
  for (let x of [-11.5, -9, -6.5, 6.5, 9, 11.5]) oval(c, x, -30.4 - (Math.abs(x) < 10 ? 1.6 : 0), 1, 1, '#f3f5fb', '#5a5a6a', 0.4);
}

export function crop(e?: any, t?: any, o?: any, a = false) {
  inBold(() => cropShape(e, t, o, a));
}

export function cropShape(c?: any, id?: any, stage?: any, full?: any) {
  reseed(id.length * 13 + id.charCodeAt(0));
  c.save();
  c.translate(0, -2);
  let vest = id === 'vest';
  if (bigCrop(c, id, stage, !!full && stage === 3)) {
    c.restore();
    return;
  }
  if (stage === 0) {
    for (let [x, y] of [P(-0.24, -0.08), P(0.16, -0.2), P(0.14, 0.2), P(-0.14, 0.26)] as any[]) {
      oval(c, x, y + 0.5, 6.5, 3.2, '#9d6638', '#472511', 0.8);
      if (vest) {
        oval(c, x, y - 1, 2, 1.6, '#c9ccd8', '#4a4658', 0.7);
      } else {
        if (id === 'pick') {
          c.save();
          c.translate(x, y - 2);
          c.scale(0.26, 0.26);
          shape(c, () => pickPath(c), '#ffcf5c', '#5a230c', 3);
          c.restore();
        } else {
          shape(
            c,
            () => c.ellipse(x, y - 1, 2.2, 1.3, 0.5, 0, TAU),
            SEASON_GLOW[id] ? SEASON_GLOW[id] : id === 'cymbal' ? '#ffc62e' : id === 'string' ? '#dfe3ee' : '#f0d29a',
            '#4a2813',
            0.7,
          );
        }
      }
    }
    c.restore();
    return;
  }
  if (stage === 1) {
    if (vest) {
      shadow(c, 14, 6, 0, 2);
      oval(c, 0, 1, 15, 6, '#7d4a27');
      poly(
        c,
        [
          [-7, 0],
          [-7, -7],
          [-4, -11],
          [3, -11.5],
          [7, -8],
          [7, 0],
        ],
        '#a3a5b8',
      );
      sprout(c, -14, 4, 0.7);
      sprout(c, 14, 3, 0.7);
    } else for (let [x, y] of [P(-0.24, -0.1), P(0.2, -0.16), P(0.05, 0.24)] as any[]) sprout(c, x, y);
    c.restore();
    return;
  }
  let full2 = stage === 3;
  full &&= full2;
  if (full && id === 'string') {
    shadow(c, 32, 14, 0, 2, 0.55);
    stringTree(c);
    tuft(c, -17, 7, 0.6);
    tuft(c, 16, 8, 0.5);
    c.restore();
    return;
  }
  if (!vest) {
    shadow(c, full2 ? 27 : 20, full2 ? 12 : 9, 0, 2, 0.5);
  }
  if (!moreCrop(c, id, full2, !!full) && !seasonCrop(c, id, full2, full))
    if (id === 'pick') {
      skirt(c, full2 ? 1 : 0.8);
      (full2
        ? [
            [-14, -19],
            [14, -20],
            [1, -33],
            [0, -13],
          ]
        : [
            [-10, -12],
            [10, -13],
            [0, -21],
          ]
      ).forEach(([x, y], i) => {
        stem(c, [0, 0, x * 0.7, y * 0.3, x, y + (full2 ? 10 : 5)]);
        leaf(c, x, y + 11, 9, -2.75, 0.4);
        leaf(c, x, y + 11, 9, -0.4, 0.4);
        if (full) {
          glow(c, x, y, 19, '#ffd84d');
        }
        if (full2) {
          pick(c, x, y, full ? 1.14 : 1.02, [-0.3, 0.3, 0.04, -0.08][i], full ? 4 : i);
        } else {
          c.save();
          c.translate(x, y);
          c.rotate([-0.3, 0.3, 0][i]);
          c.scale(0.55, 0.62);
          shape(c, () => pickPath(c), rad(c, 0, -2, 12, '#e6f59a', '#8dc548', '#3f7d28'), '#24511c', 1.8);
          c.restore();
        }
      });
      leaf(c, -3, 3, 14, Math.PI + 0.1);
      leaf(c, 4, 4, 14, 0.12);
    } else if (id === 'stick') {
      skirt(c, full2 ? 0.95 : 0.75);
      let k = full2 ? 1 : 0.55;
      for (let [x, y, h2, l] of [
        [-9, -4, 40, -6],
        [8, -5, 44, 5],
        [0, -6, 50, 0],
        [-14, 1, 30, -8],
        [14, 1, 32, 8],
        [-4, 4, 34, -3],
        [5, 5, 30, 4],
      ] as any[]) {
        if (full) {
          glowStick(c, x, y, h2, l, ['#4fe8ff', '#ff5db0', '#9dff4a', '#ffd23f'][Math.abs(x) % 4]);
        } else {
          drumstick(c, x * (full2 ? 1 : 0.85), y, h2 * k, l * k, full2);
        }
      }
      leaf(c, -5, 5, 15, Math.PI + 0.15);
      leaf(c, 5, 6, 15, 0.05);
      leaf(c, 0, 6, 11, 1.3, 0.4);
    } else if (id === 'string') {
      let h2 = full2 ? 34 : 20;
      skirt(c, full2 ? 1 : 0.8);
      poly(
        c,
        [
          [-4.2, 3],
          [-3.6, -h2],
          [3.6, -h2],
          [4.2, 3],
        ],
        '#5a3420',
      );
      for (let y = -4; y > -h2 + 2; y -= 6.5) st(c, [-3.7, y, 3.7, y], '#d9dde6', 1);
      oval(c, 0, -h2 * 0.5, 1.1, 1.1, '#fffbe9', null);
      if (full2) {
        shape(
          c,
          () => {
            c.moveTo(-3.8, -h2);
            c.quadraticCurveTo(-9, -h2 - 4, -7.5, -h2 - 12);
            c.quadraticCurveTo(-7, -h2 - 21, -2, -h2 - 20);
            c.quadraticCurveTo(2, -h2 - 17, 5, -h2 - 21);
            c.quadraticCurveTo(10, -h2 - 18, 7.5, -h2 - 10);
            c.quadraticCurveTo(8, -h2 - 3, 3.8, -h2);
            c.closePath();
          },
          lin(c, -8, -h2 - 20, 8, -h2, '#d8904a', '#9a5526', '#542a10'),
          '#2f1608',
          1.1,
        );
        for (let i = 0; i < 3; i++)
          for (let s of [-1, 1]) {
            let y = -h2 - 4.5 - i * 5.5;
            st(c, [s * 6.5, y, s * 11, y], '#3a3646', 2.4);
            st(c, [s * 6.5, y, s * 11, y], '#cfd4e2', 1.2);
            oval(c, s * 12.5, y, 2.7, 2, '#f1f3fa', '#3a3646', 0.8);
            oval(c, s * 3.5, y, 1.3, 1.3, '#f1f3fa', '#3a3646', 0.5);
          }
      }
      for (let [k, [x, y, turn]] of [
        [-14, 3, 1],
        [13, 4, -1],
        [-3, 6, 1],
      ].entries()) {
        let col = ['#d9deea', '#e2a146', '#d9deea'][k],
          n = full2 ? 4 : 2,
          d = () => {
            c.moveTo(x, y);
            for (let i = 0; i < n; i++) {
              let Y = y - 5 - i * 8.5,
                s = (i % 2 ? -1 : 1) * turn;
              c.bezierCurveTo(s * 17, Y + 3, s * 15, Y - 5, s * -3, Y - 4);
            }
          };
        c.lineCap = 'round';
        for (let [q, w] of [
          [dark(col, 0.72), 3.6],
          [col, 2.1],
        ] as any[]) {
          c.beginPath();
          d();
          c.strokeStyle = q;
          c.lineWidth = w;
          c.stroke();
        }
        c.save();
        c.setLineDash([1, 1.7]);
        c.lineCap = 'butt';
        c.beginPath();
        d();
        c.strokeStyle = dark(col, 0.4) + '99';
        c.lineWidth = 2;
        c.stroke();
        c.restore();
      }
      let loops = full2
        ? [
            [-13, -17],
            [14, -25],
            [12, -9],
            [-10, -33],
          ]
        : [
            [-9, -12],
            [9, -16],
          ];
      for (let [x, y] of loops) {
        for (let [q, w] of [
          ['#4d3510', 4.4],
          ['#f2c95e', 2.6],
          ['#fff5c2', 0.8],
        ] as any[])
          shape(c, () => c.ellipse(x, y, full2 ? 5.6 : 3.6, full2 ? 5.2 : 3.4, 0, 0, TAU), null, q, w);
        leaf(c, x, y + 5, 7, x < 0 ? -2.6 : -0.5, 0.45);
      }
      leaf(c, -4, 5, 14, Math.PI + 0.1);
      leaf(c, 4, 6, 14, 0.1);
    } else if (id === 'cymbal') {
      skirt(c, full2 ? 1.05 : 0.85);
      let at = full2
        ? [
            [-14, -27, 0.62],
            [14, -30, 0.66],
            [0, -48, 1],
          ]
        : [
            [-9, -16, 0.5],
            [9, -18, 0.5],
            [0, -27, 0.7],
          ];
      for (let [x, y, s] of at) {
        stem(c, [x * 0.15, 0, x * 0.3, y * 0.5, x, y], full2 ? 3.2 : 2.6);
        leaf(c, x * 0.35, y * 0.35, 13, x > 0 ? -0.4 : Math.PI + 0.4, 0.42);
        if (full) {
          glow(c, x, y, 30 * s, '#d9a6ff');
        }
        if (full2) cymbalBloom(c, x, y, s, full);
        else {
          shape(c, () => c.ellipse(x, y - 2, 9 * s, 10 * s, 0, 0, TAU), rad(c, x, y - 2, 11 * s, ...LEAF), '#24511c', 1);
          for (let a of [-0.5, 0, 0.5]) st(c, [x + a * 9 * s, y + 5 * s, x + a * 12 * s, y - 3 * s, x + a * 7 * s, y - 10 * s], '#ffd23f', 1.3);
        }
      }
      leaf(c, -4, 4, 16, Math.PI + 0.12);
      leaf(c, 4, 5, 16, 0.08);
    } else {
      if (full) {
        glow(c, 0, -14, 30, '#a05dff');
      }
      shadow(c, 25, 11, 0, 3);
      oval(c, 0, 3, 23, 9, '#7d4a27');
      let stone = () => {
        c.moveTo(-12.5, 2);
        c.lineTo(-13, -24);
        c.bezierCurveTo(-13, -41, 13, -41, 13, -24);
        c.lineTo(12.5, 2);
        c.closePath();
      };
      shape(
        c,
        () => {
          c.moveTo(-8, 3);
          c.lineTo(-8, -25);
          c.bezierCurveTo(-8, -41, 17, -40, 17, -24);
          c.lineTo(17, 0);
          c.closePath();
        },
        '#565669',
        '#2b2a38',
        1.1,
      );
      shape(c, stone, lin(c, -13, -36, 13, 2, '#dcdfe8', '#a3a5b8', '#6c6d84'), '#33323f', 1.1);
      inside(c, stone, () => {
        for (let i = 0; i < 26; i++) shape(c, () => c.ellipse(rr(-13, 13), rr(-36, 2), rr(0.5, 1.5), rr(0.4, 1), 0, 0, TAU), i % 2 ? '#ffffff55' : '#4a4a6040');
        for (let [x, y, r] of [
          [-11, 0, 6],
          [9, 1, 5],
          [-12, -20, 3],
          [11, -30, 4],
        ] as any[])
          shape(c, () => c.ellipse(x, y, r, r * 0.7, 0, 0, TAU), '#7fb23fbb');
      });
      if (full2) {
        vestOnStone(c, full);
      } else {
        pick(c, 0, -21, 0.85, 0, 2);
        st(c, [-7, -7, 7, -7], '#5d5b78', 1.2);
        st(c, [-5, -4, 5, -4], '#5d5b78', 1.2);
      }
      if (full2) hornsHand(c, 17, 7, 0.92);
      else {
        oval(c, 15, 6, 6, 3.2, '#a06a3b');
        for (let o of [-2, 1, 4]) st(c, [14 + o, 5, 14 + o, 1.5], '#8fb95c', 2);
      }
      tuft(c, -17, 7, 0.55);
      tuft(c, 2, 10, 0.4);
    }
  c.restore();
}

export const GLOWS: Record<string, any> = {
  board: [
    [-20, -22, 22, '#8fe3ff'],
    [14, -8, 22, '#ff9ad0'],
  ],
  pc: [[-12, -34, 46, '#9fc4ff']],
  hall: [[0, -20, 50, '#ffd9a0']],
  house: [
    [-2, -58, 34, '#ffc85a'],
    [-24, -22, 40, '#ffc85a'],
    [44, -60, 26, '#ffc85a'],
  ],
  lights: [[0, -36, 78, '#ffcf6b']],
  barrel: [[0, -34, 86, '#ff8a3c']],
  amp: [[-6, -20, 26, '#ff5d4a']],
  van: [[38, 2, 46, '#ffe9a8']],
  wall: [[0, -36, 64, '#ff5d4a']],
  neon: [[0, -34, 74, '#ff5db0']],
  ...BUILDING_GLOWS,
  stage: [
    [-60, -80, 120, '#ff5d9a'],
    [10, -60, 130, '#5dd7ff'],
    [70, -90, 110, '#ffc93c'],
  ],
  pond: [[0, 4, 62, '#5dd7ff']],
};

export const TOLEX = ['#5a5162', '#3b3443', '#28222f'];

export const CHROME = '#cfd5e2';

export const WOOD = ['#d9a262', '#b0743b', '#855226'];

export function speaker(c: C, x: number, y: number, r: number) {
  oval(c, x, y, r, r, '#4a4354', '#120d18', 0.9);
  oval(c, x, y, r * 0.7, r * 0.7, '#6b6376', '#1d1826', 0.5);
  oval(c, x, y, r * 0.3, r * 0.3, '#2a2430', null);
  shape(c, () => c.arc(x, y, r * 0.82, 3.5, 4.8), null, '#ffffff77', 0.8);
}

/** Little marks scattered over a face w wide and h high */
export function grit(c: C, w: number, h: number, n: number, cols: string[], r = 0.5) {
  for (let i = 0; i < n; i++) shape(c, () => c.ellipse(rr(1, w - 1), -rr(1, h - 1), rr(r * 0.6, r * 1.5), rr(r * 0.5, r), 0, 0, TAU), cols[i % cols.length]);
}

export function ampBox(c?: any, x?: any, y?: any, w?: any, d?: any, z?: any, h2?: any) {
  box(c, x, y, w, d, z, h2, TOLEX);
  let pw = (w * TW) / 2,
    pd = (d * TW) / 2;
  onRight(c, x + w, y + d, z, () => {
    grit(c, pd, h2, 26, ['#ffffff22', '#0000003a']);
    for (let v of [-2.5, -h2 + 2.5]) {
      oval(c, 1.8, v, 2, 2, CHROME, INK, 0.5);
      oval(c, pd - 1.8, v, 2, 2, CHROME, INK, 0.5);
    }
  });
  onLeft(c, x, y + d, z, () => {
    grit(c, pw, h2, 20, ['#ffffff22', '#0000003a']);
    let g2 = () => c.rect(3, -h2 + 10, pw - 6, h2 - 13);
    shape(c, g2, lin(c, 0, -h2 + 10, pw * 0.5, -3, '#f0dca8', '#c9a869', '#92743f'), '#2b2016', 1.2);
    inside(c, g2, () => {
      for (let i = -h2; i < pw + h2; i += 2.2) {
        st(c, [i, 0, i + h2, -h2], '#7a5f3055', 0.7);
        st(c, [i, -h2, i + h2, 0], '#fff2c844', 0.7);
      }
      shape(c, () => c.ellipse(pw / 2, -h2 / 2 + 4, pw * 0.3, h2 * 0.28, 0, 0, TAU), '#3a2c1838');
    });
    shape(c, () => c.rect(3, -h2 + 3, pw - 6, 5.5), lin(c, 0, -h2 + 3, 0, -h2 + 8.5, '#fff0b8', '#d3a03a'), '#5d3f10', 0.7);
    for (let i = 0; i < 4; i++) oval(c, 5.8 + (i * (pw - 15)) / 3, -h2 + 5.8, 1.5, 1.5, '#2c2430', '#0d0912', 0.5);
    shape(c, () => c.ellipse(pw - 5, -h2 + 5.8, 1.5, 1.5, 0, 0, TAU), rad(c, pw - 5, -h2 + 5.8, 1.7, '#fff', '#ff4a3a', '#8e0d12'), '#5b0d17', 0.5);
    for (let v of [-2, -h2 + 2]) for (let u of [1.6, pw - 1.6]) oval(c, u, v, 1.9, 1.9, CHROME, INK, 0.5);
  });
}

export function wheel(c: C, x: number, y: number) {
  oval(c, x, y, 6.8, 8.2, '#3a3440');
  oval(c, x, y, 3.6, 4.5, CHROME, INK, 0.8);
  oval(c, x, y, 1.3, 1.6, '#6b7080', null);
}

export function flames(c: C, t: number) {
  const f = Math.sin(t * 7) * 2,
    f2 = Math.cos(t * 9) * 2;
  shape(
    c,
    () => {
      c.moveTo(-10, -28);
      c.quadraticCurveTo(-14, -40, -5 + f, -49 - f2);
      c.quadraticCurveTo(-3, -42, 0, -44);
      c.quadraticCurveTo(1 + f2, -53, 5 - f, -58);
      c.quadraticCurveTo(6, -45, 10, -40);
      c.quadraticCurveTo(13, -32, 9, -27);
      c.quadraticCurveTo(0, -23, -10, -28);
    },
    lin(c, 0, -57, 0, -25, '#ffd84a', '#ff8a1f', '#e0331c'),
    '#a3260f',
    1,
  );
  shape(
    c,
    () => {
      c.moveTo(-6, -27);
      c.quadraticCurveTo(-7, -36, 0 + f / 2, -44);
      c.quadraticCurveTo(7, -35, 6, -27);
      c.quadraticCurveTo(0, -24, -6, -27);
    },
    lin(c, 0, -43, 0, -26, '#fffbd0', '#ffe04f', '#ffae2b'),
  );
  for (let i = 0; i < 4; i++) {
    const k = (t * 0.55 + i * 0.27) % 1;
    shape(c, () => c.ellipse(Math.sin(k * 7 + i * 2) * 8, -44 - k * 30, 1.3 * (1 - k) + 0.3, 1.3 * (1 - k) + 0.3, 0, 0, TAU), '#ffc23c');
  }
}

export function decoLive(e?: any, t?: any, o?: any) {
  inBold(() => decoLiveShape(e, t, o));
}

export function decoLiveShape(c?: any, id?: any, t?: any) {
  if (id === 'barrel') flames(c, t);
  else if (id === 'pond') {
    for (let [k2, col] of ['#ff7a2f', '#fff3e0', '#ff4f42'].entries()) {
      let a = t * 0.5 + k2 * 2.1,
        x = -9 + Math.cos(a) * 14,
        y = 15 + Math.sin(a) * 5.5,
        r = Math.atan2(Math.cos(a) * 5.5, -Math.sin(a) * 14),
        w = Math.sin(t * 6 + k2) * 1.5;
      c.save();
      c.translate(x, y);
      c.rotate(r);
      shape(c, () => c.ellipse(1, 2, 7, 2.6, 0, 0, TAU), '#0d3a5544');
      shape(
        c,
        () => {
          c.moveTo(-4, 0);
          c.lineTo(-10, -3 + w);
          c.lineTo(-8.5, w);
          c.lineTo(-10, 3 + w);
          c.closePath();
        },
        col,
      );
      oval(c, 0, 0, 6.2, 2.7, col, dark(col, 0.45), 0.6);
      if (k2 < 2) {
        shape(c, () => c.ellipse(-1, -0.4, 2, 1.3, 0, 0, TAU), k2 ? '#ff7a2f' : '#fff3e0');
      }
      c.restore();
    }
    let k = (t * 0.35) % 1;
    shape(c, () => c.ellipse(-20, 15, 3 + k * 9, 1.2 + k * 3.5, 0, 0, TAU), null, `rgba(255,255,255,${0.5 * (1 - k)})`, 1);
  } else if (id === 'board')
    for (let a = 0; a < 4; a++) {
      let n = Math.sin(t * 3 - a * 1.5) > -0.2,
        [r, i] = P(-0.67 + a * 0.44, 0.02, 18);
      if (!n) continue;
      let s = ['#ff5a4a', '#8fff6a', '#5fe6ff', '#ffe04f'][a];
      shape(c, () => c.arc(r, i, 5, 0, TAU), s + '55');
      shape(c, () => c.arc(r, i, 1.9, 0, TAU), s);
      shape(c, () => c.arc(r - 0.5, i - 0.5, 0.7, 0, TAU), '#ffffff');
    }
  else if (id === 'pc') {
    onLeft(c, -0.8, 0.2, 10, () => {
      if (t % 1.2 < 0.7) {
        shape(c, () => c.rect(24, -13, 1.6, 3.6), '#ff4fa8');
      }
      let a = (t * 0.5) % 1;
      shape(c, () => c.rect(4.6, -7.4, 42 * a, 2), '#ff4fa8');
    });
    for (let a = 0; a < 2; a++) {
      let n = (t * 0.3 + a * 0.5) % 1,
        r = -30 + a * 22 + Math.sin(n * 7 + a) * 4,
        i = -48 - n * 24,
        s = 2.6 * Math.sin(n * Math.PI);
      if (s > 0.3) {
        shape(
          c,
          () => {
            c.moveTo(r, i + s * 1.4);
            c.bezierCurveTo(r - s * 2.4, i - s * 0.4, r - s, i - s * 1.7, r, i - s * 0.5);
            c.bezierCurveTo(r + s, i - s * 1.7, r + s * 2.4, i - s * 0.4, r, i + s * 1.4);
          },
          '#ff4fa8',
          '#5b0d37',
          0.8,
        );
      }
    }
  } else if (id === 'house') {
    let [a, n] = P(-0.85, -0.55, 122);
    for (let r = 0; r < 3; r++) {
      let i = (t * 0.16 + r / 3) % 1;
      c.globalAlpha = 0.55 * (1 - i);
      shape(c, () => c.arc(a + Math.sin(i * 5 + r) * 4 + i * 8, n - i * 26, 2.5 + i * 5, 0, TAU), '#f4f4fa');
    }
    c.globalAlpha = 1;
  } else if (id === 'stage')
    for (let [i, x] of [-1.4, -0.5, 0.4, 1.3].entries()) {
      let [px, py] = P(x, 1.3, 102),
        [gx, gy] = P(x * 0.8, 0.2, 16),
        col = ['#ff7fb4', '#7fe0ff', '#ffe07a', '#c09aff'][i],
        sw = Math.sin(t * 0.8 + i * 1.7) * 14,
        g2 = c.createLinearGradient(px, py, gx + sw, gy);
      g2.addColorStop(0, col + 'aa');
      g2.addColorStop(1, col + '10');
      c.globalAlpha = 0.55 + 0.2 * Math.sin(t * 2 + i);
      shape(
        c,
        () => {
          c.moveTo(px - 3, py);
          c.lineTo(px + 3, py);
          c.lineTo(gx + sw + 17, gy);
          c.lineTo(gx + sw - 17, gy);
          c.closePath();
        },
        g2,
      );
      c.globalAlpha = 1;
      oval(c, px, py - 1, 5, 5, '#3b3443');
      shape(c, () => c.ellipse(px, py + 1.5, 3.2, 2.6, 0, 0, TAU), rad(c, px, py + 1.5, 3.4, '#ffffff', col), INK, 0.5);
    }
}

export const ROOF = ['#f26a50', '#c93b34', '#96242a'];

export function deco(e?: any, t?: any) {
  inBold(() => decoShape(e, t));
}

export function decoShape(c?: any, id?: any) {
  let pole = (x?: any, y?: any) => {
    let a = P(x, y, 16),
      b2 = P(x, y, 107);
    tube(
      c,
      () => {
        c.moveTo(a[0] - 3, a[1]);
        c.lineTo(b2[0] - 3, b2[1]);
      },
      CHROME,
      1.7,
    );
    tube(
      c,
      () => {
        c.moveTo(a[0] + 3, a[1]);
        c.lineTo(b2[0] + 3, b2[1]);
      },
      '#a4abbc',
      1.7,
    );
    for (let i = 0; i < 11; i++) st(c, [a[0] - 3, a[1] - i * 8.3, a[0] + 3, a[1] - i * 8.3 - 7], '#8b92a5', 1.2);
  };
  switch ((reseed(id.length * 17 + id.charCodeAt(0)), id)) {
    case 'fence': {
      let a = P(-0.42, 0),
        b2 = P(0.42, 0);
      for (let [x, y] of [a, b2] as any[]) {
        shadow(c, 9, 4, x + 1, y + 1);
        tube(
          c,
          () => {
            c.moveTo(x, y - 1);
            c.lineTo(x, y - 14);
          },
          '#3b3443',
          7.5,
        );
        for (let z of [4, 7, 10]) st(c, [x - 3.5, y - z, x + 3.5, y - z], '#17121d88', 0.8);
        poly(
          c,
          [
            [x - 4.2, y - 15],
            [x - 4.2, y - 18],
            [x + 4.2, y - 18],
            [x + 4.2, y - 15],
          ],
          '#e2ab3c',
          INK,
          0.8,
        );
        poly(
          c,
          [
            [x - 2.7, y - 18],
            [x - 2.7, y - 28],
            [x + 2.7, y - 28],
            [x + 2.7, y - 18],
          ],
          CHROME,
          INK,
          0.8,
        );
        st(c, [x - 2.7, y - 22.5, x + 2.7, y - 22.5], '#1d1826', 1.3);
        st(c, [x - 1.2, y - 19, x - 1.2, y - 27.5], '#ffffff', 1);
        shape(
          c,
          () => {
            c.moveTo(x - 2, y - 28);
            c.quadraticCurveTo(x - 4.5, y - 31, x, y - 35);
            c.quadraticCurveTo(x + 4.5, y - 31, x + 2, y - 28);
            c.closePath();
          },
          rad(c, x, y - 31, 4.5, '#ffffff', CHROME, '#7b8296'),
          '#3a3f4d',
          0.8,
        );
      }
      for (let [z, col] of [
        [7, '#e2503f'],
        [14, '#3f9fc4'],
      ] as any[])
        tube(
          c,
          () => {
            c.moveTo(a[0] + 4, a[1] - z);
            c.quadraticCurveTo(0, 7 - z, b2[0] - 4, b2[1] - z);
          },
          col,
          2.4,
        );
      break;
    }
    case 'vinyl': {
      for (let g2 of [3, 1.5]) shape(c, () => c.ellipse(0, 1.5, 25 + g2, 12.5 + g2 * 0.5, 0, 0, TAU), '#26380f44');
      shape(c, () => c.ellipse(0, 1.8, 25, 12.5, 0, 0, TAU), '#0d0a12');
      shape(c, () => c.ellipse(0, 0, 25, 12.5, 0, 0, TAU), lin(c, -20, -10, 20, 10, '#574f63', '#2b2533', '#17131c'), '#0d0a12', 1);
      for (let r = 22.5; r > 11; r -= 1.9) shape(c, () => c.ellipse(0, 0, r, r / 2, 0, 0, TAU), null, r % 3 > 1.5 ? '#6b637a66' : '#0d0a1288', 0.7);
      inside(
        c,
        () => c.ellipse(0, 0, 24, 12, 0, 0, TAU),
        () => {
          for (let s of [1, -1])
            shape(
              c,
              () => {
                c.moveTo(0, 0);
                c.lineTo(-24 * s, -6 * s);
                c.lineTo(-13 * s, -13 * s);
                c.closePath();
              },
              '#ffffff30',
            );
        },
      );
      oval(c, 0, 0, 9, 4.5, '#e8443f');
      shape(c, () => c.ellipse(0, 0, 6.3, 3.1, 0, 0, TAU), null, '#ffd04a', 0.8);
      oval(c, 0, 0, 1.5, 0.8, '#fff3d6', '#5b0d17', 0.5);
      break;
    }
    case 'lights': {
      shadow(c, 13, 6, 1, 1);
      for (let [x, y] of [
        [-5, 2],
        [4, 3],
        [0, 4],
      ] as any[])
        oval(c, x, y, 4, 2.6, '#a3a5b8');
      tube(
        c,
        () => {
          c.moveTo(0, 1);
          c.lineTo(0, -56);
        },
        '#b0743b',
        4.6,
      );
      for (let y of [-10, -24, -37]) st(c, [-1.5, y, 1.2, y - 3], '#6b4220', 0.8);
      let ends = [
          [-28, -27],
          [28, -27],
          [-15, -13],
          [15, -13],
        ],
        n = 0;
      for (let [x, y] of ends) {
        c.beginPath();
        c.moveTo(0, -55);
        c.quadraticCurveTo(x * 0.35, (y - 52) / 2 + 12, x, y);
        c.strokeStyle = '#2f3a22';
        c.lineWidth = 1.4;
        c.stroke();
      }
      for (let [x, y] of ends)
        for (let k of [0.32, 0.55, 0.78, 1]) {
          let qx = 2 * (1 - k) * k * x * 0.35 + k * k * x,
            qy = (1 - k) ** 2 * -55 + 2 * (1 - k) * k * ((y - 52) / 2 + 12) + k * k * y,
            col = ['#ffd23f', '#ff5a4a', '#46d0b8', '#ff9ad0', '#8f7bff'][n++ % 5];
          shape(c, () => c.ellipse(qx, qy + 4, 6, 6, 0, 0, TAU), col + '33');
          shape(c, () => c.rect(qx - 1.3, qy - 0.5, 2.6, 2.4), '#3a3f4d');
          shape(c, () => c.ellipse(qx, qy + 4.5, 2.9, 3.7, 0, 0, TAU), rad(c, qx, qy + 4.5, 4, '#fffef0', col, dark(col, 0.25)), dark(col, 0.55), 0.8);
        }
      pick(c, 0, -60, 0.62, Math.PI, 0);
      break;
    }
    case 'amp':
      shadow(c, 27, 13, 1, 2);
      ampBox(c, -0.35, -0.27, 0.7, 0.54, 0, 33);
      tube(
        c,
        () => {
          let [x, y] = P(0, 0, 33);
          c.moveTo(x - 7, y);
          c.quadraticCurveTo(x, y - 9, x + 7, y);
        },
        '#8d5a34',
        2.4,
      );
      {
        let [x, y] = P(-0.35, 0.27, 0);
        st(c, [x + 9, y + 6, x - 4, y + 12, x - 12, y + 4], '#17121d', 2.2);
      }
      break;
    case 'barrel': {
      shadow(c, 21, 10);
      let d = () => {
        c.moveTo(-13.5, -28);
        c.lineTo(-13.5, -2);
        c.bezierCurveTo(-13, 6, 13, 6, 13.5, -2);
        c.lineTo(13.5, -28);
        c.closePath();
      };
      shape(c, d, lin(c, -13, 0, 13, 0, '#c98a5a', '#96573a', '#5c2f22', '#7b4430'), '#2c140d', 1.2);
      inside(c, d, () => {
        for (let i = 0; i < 34; i++) shape(c, () => c.ellipse(rr(-13, 13), rr(-28, 5), rr(1, 3.2), rr(0.7, 2.2), 0, 0, TAU), ['#e2a06a55', '#40201666', '#d9713855'][i % 3]);
      });
      for (let y of [-19, -10]) {
        shape(
          c,
          () => {
            c.moveTo(-13.5, y);
            c.quadraticCurveTo(0, y + 10, 13.5, y);
          },
          null,
          '#3f1d13',
          2.6,
        );
        shape(
          c,
          () => {
            c.moveTo(-13.5, y - 1);
            c.quadraticCurveTo(0, y + 9, 13.5, y - 1);
          },
          null,
          '#d79a6c',
          1,
        );
      }
      for (let [x, y] of [
        [-7, -9],
        [1, -5.5],
        [8, -9],
        [-3, -16],
        [5, -15],
      ] as any[])
        shape(c, () => c.ellipse(x, y, 1.8, 2.6, 0, 0, TAU), rad(c, x, y, 3, '#fff3a0', '#ff8a1f'), '#2c140d', 0.8);
      oval(c, 0, -28, 13.5, 6, '#6b3a2a');
      shape(c, () => c.ellipse(0, -27.5, 11, 4.5, 0, 0, TAU), '#2c140d');
      for (let [x, a] of [
        [-5, -0.5],
        [4, 0.4],
        [0, 0],
      ] as any[]) {
        c.save();
        c.translate(x, -28);
        c.rotate(a);
        poly(
          c,
          [
            [-1.8, 1],
            [-1.8, -9],
            [1.8, -9],
            [1.8, 1],
          ],
          '#8d5a34',
        );
        c.restore();
      }
      break;
    }
    case 'drums': {
      shadow(c, 32, 15);
      oval(c, 0, -1, 31, 14.5, '#a3364a');
      shape(c, () => c.ellipse(0, -1, 26.5, 12, 0, 0, TAU), null, '#ffcf6b', 1.2);
      shape(c, () => c.ellipse(0, -1, 23.5, 10.5, 0, 0, TAU), null, '#ffcf6b88', 0.8);
      for (let [a, b2] of [
        [
          [-22, -3],
          [-20, -42],
        ],
        [
          [22, -3],
          [20, -45],
        ],
      ] as any[]) {
        tube(
          c,
          () => {
            c.moveTo(...a);
            c.lineTo(...b2);
          },
          '#aab1c2',
          1.5,
        );
        st(c, [a[0] - 4, a[1] + 1, a[0], a[1] - 6, a[0], a[1] - 6, a[0] + 4, a[1] + 1], '#565c6b', 1.3);
      }
      let S = ['#7ff0e0', '#1f9d92', '#0c4f52'],
        drum = (x?: any, y?: any, r?: any, h2?: any) => {
          let d = () => {
            c.moveTo(x - r, y - h2);
            c.lineTo(x - r, y);
            c.quadraticCurveTo(x, y + r * 0.95, x + r, y);
            c.lineTo(x + r, y - h2);
            c.closePath();
          };
          shape(c, d, lin(c, x - r, 0, x + r, 0, S[0], S[1], S[2]), '#062a2e', 1);
          inside(c, d, () => {
            for (let i = 0; i < 14; i++) shape(c, () => c.arc(rr(x - r, x + r), rr(y - h2, y + 3), 0.5, 0, TAU), '#ffffffaa');
          });
          for (let q of [-0.6, 0, 0.6]) st(c, [x + q * r, y - h2 + 3, x + q * r, y + 1], CHROME, 0.9);
          shape(c, () => c.ellipse(x, y - h2, r, r * 0.45, 0, 0, TAU), rad(c, x, y - h2, r, '#ffffff', '#f3ecd8', '#c9bd9c'), '#4a4f5c', 1.5);
        };
      shape(c, () => c.ellipse(2, -17, 16, 16, 0, 0, TAU), lin(c, -14, -30, 18, 0, S[1], S[2]), '#062a2e', 1.1);
      shape(c, () => c.ellipse(-2, -15.5, 15.5, 15.5, 0, 0, TAU), lin(c, -16, -30, 12, 0, '#ffffff', CHROME, '#777f92'), '#2b303b', 1);
      shape(c, () => c.ellipse(-2, -15.5, 13, 13, 0, 0, TAU), rad(c, -2, -15.5, 14, '#ffffff', '#f6efdc', '#cfc3a2'), '#4a4f5c', 0.8);
      pick(c, -2, -15.5, 0.92, 0, 2);
      drum(-9.5, -32, 8, 7);
      drum(8.5, -33, 8, 7);
      drum(20, -4, 8.5, 13);
      drum(-20, -4, 8, 8);
      for (let [x, y, a] of [
        [-20, -44, -0.18],
        [20, -47, 0.18],
      ] as any[]) {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        shape(c, () => c.ellipse(0, 0, 13.5, 4.2, 0, 0, TAU), lin(c, -13, 0, 13, 0, '#a86f18', '#fff0a8', '#dba032', '#fff3b8', '#a86f18'), '#5d360a', 1);
        shape(c, () => c.ellipse(0, 0, 8.5, 2.5, 0, 0, TAU), null, '#8a5a1477', 0.7);
        oval(c, 0, -1, 3.2, 1.8, '#f2c659', '#6b420e', 0.6);
        c.restore();
      }
      for (let a of [-0.35, 0.3]) {
        c.save();
        c.translate(-20, -13);
        c.rotate(a);
        tube(
          c,
          () => {
            c.moveTo(-9, 0);
            c.lineTo(9, 0);
          },
          '#e3ab64',
          1.5,
        );
        c.restore();
      }
      break;
    }
    case 'pond': {
      let g2 = (q?: any) => () => {
        c.moveTo(-30 - q, 12);
        c.bezierCurveTo(-44 - q, 30 + q * 0.5, 8, 34 + q, 12 + q, 16);
        c.bezierCurveTo(14, 9, 30 + q, 14 + q, 31 + q, 0);
        c.bezierCurveTo(31, -12 - q, 10, -13 - q, 0, -6 - q * 0.6);
        c.bezierCurveTo(-8, -2 - q, -24, 0 - q, -30 - q, 12);
        c.closePath();
      };
      for (let q of [9, 7, 5]) shape(c, g2(q), '#2f461633');
      poly(
        c,
        [
          [12, -4],
          [44, -23],
          [52, -19],
          [22, 3],
        ],
        '#8b8797',
      );
      poly(
        c,
        [
          [16, -4],
          [44, -20.5],
          [48.5, -18.3],
          [22, -1],
        ],
        '#2f9fc4',
        null,
      );
      for (let i = 0; i < 5; i++) st(c, [20 + i * 5.5, -7 - i * 3.2, 24.5 + i * 5.5, -4.5 - i * 3.2], '#e6e9f2', 1.1);
      poly(
        c,
        [
          [43, -22],
          [51, -30],
          [60, -25],
          [53, -17],
        ],
        '#a8642e',
      );
      for (let [x, y] of [
        [48, -29],
        [52, -31.5],
        [56, -20],
        [59, -22.5],
      ] as any[])
        oval(c, x, y, 1.8, 1.5, '#f1f3fa', '#3a3646', 0.6);
      shape(c, g2(3), '#5b586a', '#2b2936', 1);
      shape(c, g2(0), lin(c, -20, -8, 10, 28, '#8fe6f2', '#2fa4cc', '#15608f'), '#134a68', 1.2);
      inside(c, g2(0), () => {
        shape(c, () => c.ellipse(-14, 24, 24, 9, 0, 0, TAU), '#0d476e55');
        shape(c, () => c.ellipse(5, 6, 8, 4, 0, 0, TAU), rad(c, 5, 6, 8, '#0a3350', '#0f4a70'));
        for (let [x, y, l] of [
          [-22, 9, 10],
          [-5, 25, 9],
          [14, -4, 8],
          [22, 6, 5],
          [-26, 19, 6],
        ] as any[])
          st(c, [x, y, x + l / 2, y - 2, x + l, y], '#ffffff88', 1.1);
      });
      let N = 34,
        rock = (x?: any, y?: any, r?: any) => oval(c, x, y, r, r * 0.72, ['#c9c6d2', '#a7a4b4', '#b9ae9e'][Math.floor(R() * 3)], '#45424f', 0.8),
        cub = (a?: any, b2?: any, d?: any, e?: any, k?: any) => [0, 1].map((i) => (1 - k) ** 3 * a[i] + 3 * (1 - k) ** 2 * k * b2[i] + 3 * (1 - k) * k * k * d[i] + k ** 3 * e[i]),
        pts = [
          [
            [12, 18],
            [30, 15],
            [33, 13],
            [33, 0],
          ],
          [
            [33, 0],
            [32, -14],
            [10, -15],
            [0, -8],
          ],
          [
            [0, -8],
            [-8, -4],
            [-26, -2],
            [-32, 12],
          ],
          [
            [-32, 12],
            [-47, 32],
            [8, 37],
            [13, 18],
          ],
        ]
          .flatMap((q) => Array.from({ length: Math.round(N / 4) }, (_, i) => cub(...q, i / Math.round(N / 4))))
          .filter(([x, y]) => !(x > 11 && x < 24 && y < 0))
          .sort((a, b2) => a[1] - b2[1]);
      for (let [x, y] of pts) rock(x, y, rr(2.8, 4.3));
      for (let [x, y, s] of [
        [21, -1, 1],
        [-27, 14, 0.8],
      ] as any[]) {
        shape(
          c,
          () => {
            c.ellipse(x, y, 6 * s, 3.2 * s, 0, 0.3, TAU - 0.1);
            c.lineTo(x, y);
            c.closePath();
          },
          rad(c, x, y, 6 * s, '#b7e35a', '#4e9a2c', '#2a6420'),
          '#1f4a18',
          0.8,
        );
        if (s === 1)
          for (let i = 0; i < 6; i++) {
            c.save();
            c.translate(x, y - 2);
            c.rotate(-Math.PI + (i * Math.PI) / 5);
            oval(c, 2.8, 0, 2.9, 1.3, '#ffb0d0', '#a33c6b', 0.5);
            c.restore();
          }
      }
      for (let x of [-38, -35, -32.5]) {
        st(c, [x, 24, x - 1, 10, x + (x + 35) * 0.4, 1], '#4e8a2c', 1.3);
        tube(
          c,
          () => {
            c.moveTo(x + (x + 35) * 0.4, 3);
            c.lineTo(x + (x + 35) * 0.4, -3);
          },
          '#8d5a34',
          2.4,
        );
      }
      break;
    }
    case 'van': {
      shadow(c, 54, 25, 2, 3, 0.55);
      box(c, -0.92, -0.36, 1.84, 0.72, 6, 18, ['#fff0cc', '#3fa7a0', '#2d827e']);
      box(c, -0.9, -0.34, 1.5, 0.68, 24, 18, ['#fffaf0', '#fbeccb', '#e6d2a4']);
      onLeft(c, -0.9, 0.34, 24, () => {
        for (let x of [3.5, 19, 34.5]) {
          poly(
            c,
            [
              [x, -3],
              [x + 12, -3],
              [x + 12, -14],
              [x, -14],
            ],
            '#5cb4cf',
            '#33424e',
            1.2,
          );
          poly(
            c,
            [
              [x + 1.5, -4],
              [x + 5, -4],
              [x + 9.5, -13],
              [x + 6, -13],
            ],
            '#ffffff66',
            null,
          );
        }
        poly(
          c,
          [
            [20.5, -3],
            [20.5, -12],
            [24, -13.5],
            [24, -3],
          ],
          '#e8443faa',
          null,
        );
      });
      onRight(c, 0.6, 0.34, 24, () => {
        poly(
          c,
          [
            [1.5, -2],
            [20, -2],
            [19, -15],
            [2.5, -15],
          ],
          '#6cc4dc',
          '#33424e',
          1.2,
        );
        poly(
          c,
          [
            [4, -3],
            [8, -3],
            [14, -14],
            [10, -14],
          ],
          '#ffffff66',
          null,
        );
        st(c, [6, -3, 11, -8], '#22242c', 0.9);
      });
      onLeft(c, -0.92, 0.36, 6, () => {
        shape(c, () => c.rect(0, -12.5, 59, 3), '#fff6e0');
        st(c, [26, -1, 26, -17], '#1b5553', 1);
        st(c, [28, -13.5, 31, -13.5], CHROME, 1.5);
        for (let [x, y, r] of [
          [5, -1, 4],
          [47, -0.5, 4],
          [57, -3, 3],
        ] as any[])
          for (let i = 0; i < 5; i++) shape(c, () => c.ellipse(x + rr(-r, r), y - rr(0, r), rr(0.8, 2), rr(0.6, 1.5), 0, 0, TAU), '#a3552acc');
        pick(c, 40, -6, 0.5, 0.2, 2);
        poly(
          c,
          [
            [16.5, -8],
            [23, -8],
            [23, -3],
            [16.5, -3],
          ],
          '#ffd04a',
          INK,
          0.7,
        );
        st(c, [18, -4, 19, -7, 20, -4, 21, -7, 22, -4], '#22242c', 0.7);
      });
      onRight(c, 0.92, 0.36, 6, () => {
        for (let x of [4.2, 18.8]) {
          oval(c, x, -9.5, 3.4, 3.7, CHROME, INK, 0.8);
          shape(c, () => c.ellipse(x, -9.5, 2.3, 2.6, 0, 0, TAU), rad(c, x, -9.5, 3, '#ffffff', '#ffeaa0', '#d8a63c'));
        }
        for (let y of [-10.5, -8.8, -7]) st(c, [8.5, y, 14.5, y], '#123c3a', 1);
        shape(c, () => c.rect(0.5, -4, 22, 3.2), lin(c, 0, -4, 0, -1, '#ffffff', CHROME, '#6b7080'), '#2b303b', 0.7);
        poly(
          c,
          [
            [8.5, -4.5],
            [14.5, -4.5],
            [14.5, -1],
            [8.5, -1],
          ],
          '#fff6e0',
          INK,
          0.5,
        );
      });
      wheel(c, ...P(-0.55, 0.38, 5));
      wheel(c, ...P(0.5, 0.38, 5));
      for (let [a, b2] of [
        [-0.75, -0.26],
        [0.35, -0.26],
        [-0.75, 0.26],
        [0.35, 0.26],
      ] as any[]) {
        let q = P(a, b2, 42);
        st(c, [q[0], q[1], q[0], q[1] - 3], '#3a3f4d', 1.5);
      }
      poly(c, [P(-0.8, -0.3, 45), P(0.42, -0.3, 45), P(0.42, 0.3, 45), P(-0.8, 0.3, 45)], '#6b7080');
      box(c, -0.7, -0.22, 0.5, 0.44, 45, 8, WOOD);
      ampBox(c, -0.1, -0.22, 0.44, 0.44, 45, 12);
      {
        let [x, y] = P(-0.45, 0, 54);
        st(c, [x - 10, y + 4, x, y - 5, x + 10, y + 4], '#c9a869', 1.2);
      }
      break;
    }
    case 'ramp': {
      shadow(c, 84, 40, 2, 3, 0.5);
      let z = (x?: any) => 34 * Math.pow(Math.min(1, Math.abs(x) / 1.15), 2.6) + 2,
        xs = Array.from({ length: 25 }, (_, i) => -1.4 + (i * 2.8) / 24),
        back = -0.85,
        front = 0.85;
      for (let i = 0; i < xs.length - 1; i++) {
        let col = `hsl(33 ${50 + (i % 3) * 3}% ${66 + 14 * Math.cos((i / 24) * Math.PI)}%)`;
        poly(c, [P(xs[i], back, z(xs[i])), P(xs[i + 1], back, z(xs[i + 1])), P(xs[i + 1], front, z(xs[i + 1])), P(xs[i], front, z(xs[i]))], col, col, 1);
      }
      for (let y of [-0.42, 0, 0.43])
        st(
          c,
          xs.flatMap((x) => P(x, y, z(x))),
          '#8a5a2c77',
          0.9,
        );
      for (let i = 0; i < 26; i++) {
        let x = rr(-1.2, 1),
          y = rr(-0.8, 0.8),
          l = rr(0.08, 0.25);
        st(c, [...P(x, y, z(x)), ...P(x + l, y, z(x + l))], '#a9713755', 0.8);
      }
      for (let i = 0; i < 6; i++) {
        let x = rr(-0.9, 0.5),
          y = rr(-0.6, 0.6);
        st(c, [...P(x, y, z(x)), ...P(x + 0.3, y + 0.06, z(x + 0.3))], '#4a4354aa', 1.3);
      }
      poly(c, [P(-1.4, front, 0), ...xs.map((x) => P(x, front, z(x))), P(1.4, front, 0)], '#a86e3a');
      poly(c, [P(1.4, front, 0), P(1.4, back, 0), P(1.4, back, z(1.4)), P(1.4, front, z(1.4))], '#8a5629');
      inside(
        c,
        () => {
          [P(-1.4, front, 0), ...xs.map((x) => P(x, front, z(x))), P(1.4, front, 0)].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
          c.closePath();
        },
        () =>
          onLeft(c, -1.4, front, 0, () => {
            for (let v of [8, 17, 26]) st(c, [0, -v, 90, -v], '#5d361799', 1);
            grit(c, 90, 36, 40, ['#d9a26255', '#4d2c1255'], 1.2);
            st(c, [3, -7, 7, -18, 9, -8, 12, -19, 15, -7], '#ff5a4a', 2.6);
            st(c, [70, -6, 78, -20, 87, -9], '#46d0b8', 2.6);
          }),
      );
      st(
        c,
        xs.flatMap((x) => P(x, front, z(x) - 0.4)),
        '#f0c88a',
        1.3,
      );
      onRight(c, 1.4, front, 0, () => {
        for (let v of [12, 24]) st(c, [0, -v, 54, -v], '#4d2c12aa', 1);
        for (let u = 4; u < 54; u += 11) for (let v of [6, 18, 30]) oval(c, u, -v, 0.9, 0.9, CHROME, null);
        hornsHand(c, 27, -7, 0.8, false);
      });
      for (let x of [-1.15, 1.15])
        tube(
          c,
          () => {
            c.moveTo(...P(x, back, z(x) + 1));
            c.lineTo(...P(x, front, z(x) + 1));
          },
          CHROME,
          2.4,
        );
      {
        let [x, y] = P(1.27, 0.1, 37);
        c.save();
        c.translate(x, y);
        c.rotate(-0.45);
        for (let a of [-6, 6]) oval(c, a, 2, 1.9, 1.9, '#ffd04a', INK, 0.6);
        shape(
          c,
          () => {
            c.moveTo(-10, -2);
            c.quadraticCurveTo(-8, 1, -5, 1);
            c.lineTo(5, 1);
            c.quadraticCurveTo(8, 1, 10, -2);
          },
          null,
          '#241a2e',
          2.6,
        );
        c.restore();
      }
      break;
    }
    case 'rampfront': {
      let a = (i?: any) => 34 * Math.pow(Math.min(1, Math.abs(i) / 1.15), 2.6) + 2,
        r = [
          ...Array.from({ length: 25 }, (i, s) => -1.4 + (s * 2.55) / 24).map((i) => P(i, 0.85, a(i) + 0.7)),
          P(1.15, 0.85, 39.5),
          P(1.15, -0.88, 39.5),
          P(1.45, -0.88, 39.5),
          P(1.45, -0.88, -3),
          P(1.42, 0.88, -3),
          P(-1.45, 0.88, -3),
        ];
      inside(
        c,
        () => {
          r.forEach(([i, s], f) => (f ? c.lineTo(i, s) : c.moveTo(i, s)));
          c.closePath();
        },
        () => deco(c, 'ramp'),
      );
      break;
    }
    case 'wall': {
      shadow(c, 52, 24, 2, 3, 0.55);
      for (let v of [0, 24, 48])
        for (let x of [-0.92, -0.3, 0.32]) {
          box(c, x, -0.34, 0.6, 0.68, v, v === 48 ? 19 : 24, TOLEX);
          onLeft(c, x, 0.34, v, () => {
            grit(c, 19, v === 48 ? 19 : 24, 12, ['#ffffff20', '#00000033']);
            if (v === 48) {
              shape(c, () => c.rect(2, -16, 15.2, 13), lin(c, 0, -16, 0, -3, '#ffe9a6', '#d29a34', '#8f611a'), '#2b2016', 0.9);
              for (let i = 0; i < 5; i++) oval(c, 3.8 + i * 2.9, -6.5, 1.2, 1.2, '#2c2430', '#0d0912', 0.4);
              st(c, [4, -12, 5.5, -13.5, 7, -11, 8.5, -13.5, 10, -11, 11.5, -13.5, 13, -11.5], '#5d2a12', 1.2);
              shape(c, () => c.arc(15.3, -12, 1.1, 0, TAU), '#ff4a3a');
            } else {
              shape(c, () => c.rect(1.7, -22.5, 15.8, 21), '#1b161f', '#0d0912', 0.8);
              for (let [a, b2] of [
                [5.6, -6.5],
                [13.6, -6.5],
                [5.6, -17],
                [13.6, -17],
              ] as any[])
                speaker(c, a, b2, 3.9);
            }
          });
        }
      onRight(c, 0.92, 0.34, 0, () => {
        grit(c, 22, 66, 40, ['#ffffff20', '#00000033']);
        for (let v of [12, 36]) shape(c, () => c.rect(7, -v - 2, 8, 4), '#120d18', CHROME, 0.8);
      });
      {
        let p = P(0.1, 0, 67);
        hornsHand(c, p[0], p[1] + 2, 0.95, false);
      }
      break;
    }
    case 'stage': {
      shadow(c, 126, 61, 0, 5, 0.5);
      box(c, -1.9, -1.4, 3.8, 2.8, 0, 16, WOOD);
      for (let i = 1; i < 12; i++) {
        let x = -1.9 + i * 0.317;
        st(c, [...P(x, -1.4, 16), ...P(x, 1.4, 16)], '#6b421f99', 1);
        for (let y of [-1.2, 1.2]) oval(c, ...P(x + 0.05, y, 16), 0.7, 0.5, '#5a3516', null);
      }
      for (let i = 0; i < 40; i++) {
        let x = rr(-1.8, 1.8),
          y = rr(-1.3, 1),
          l = rr(0.1, 0.3);
        st(c, [...P(x, y, 16), ...P(x, y + l, 16)], i % 2 ? '#f0c88a55' : '#7a4c2455', 0.8);
      }
      onLeft(c, -1.9, 1.4, 0, () => {
        inside(
          c,
          () => c.rect(1, -14.5, 119.5, 13),
          () => {
            shape(c, () => c.rect(0, -15, 122, 15), '#3d1c2c');
            for (let i = 0; i < 20; i++) shape(c, () => c.rect(i * 6.2, -15, 3, 15), '#5b2a40');
          },
        );
      });
      onRight(c, 1.9, 1.4, 0, () => {
        inside(
          c,
          () => c.rect(1, -14.5, 87.5, 13),
          () => {
            shape(c, () => c.rect(0, -15, 90, 15), '#2f1522');
            for (let i = 0; i < 15; i++) shape(c, () => c.rect(i * 6.2, -15, 3, 15), '#472033');
          },
        );
      });
      poly(c, [P(-1.8, -1.3, 16), P(1.8, -1.3, 16), P(1.8, -1.3, 98), P(-1.8, -1.3, 98)], '#2a2430');
      onLeft(c, -1.7, -1.3, 24, () => {
        shape(c, () => c.rect(0, -68, 109, 68), lin(c, 0, -68, 0, 0, '#5b1f8a', '#e0366f', '#ff8a2f', '#ffd84a'), '#0d0912', 1.2);
        inside(
          c,
          () => c.rect(0, -68, 109, 68),
          () => {
            c.save();
            c.translate(54, -26);
            for (let i = 0; i < 16; i++) {
              c.rotate(TAU / 16);
              shape(
                c,
                () => {
                  c.moveTo(-3, -8);
                  c.lineTo(3, -8);
                  c.lineTo(10, -80);
                  c.lineTo(-10, -80);
                  c.closePath();
                },
                '#fff3a02c',
              );
            }
            c.restore();
            shape(
              c,
              () => {
                c.moveTo(0, 0);
                for (let x = 0; x <= 109; x += 5) c.lineTo(x, -8 - ((x * 7) % 11));
                c.lineTo(109, 0);
                c.closePath();
              },
              '#2a0f2ecc',
            );
            for (let x of [14, 34, 76, 96]) st(c, [x, -8, x, -19, x, -19, x - 2.5, -25], '#2a0f2e', 3);
            c.save();
            c.translate(54, -15);
            hornsHand(c, 0, 9, 2, false);
            c.restore();
          },
        );
      });
      pole(-1.8, -1.3);
      pole(1.8, -1.3);
      box(c, -1.95, -1.45, 3.9, 0.2, 106, 9, ROOF);
      box(c, -1.95, -1.25, 0.2, 2.45, 106, 9, ROOF);
      for (let x of [-1.6, 0.85]) {
        ampBox(c, x, -1.1, 0.72, 0.46, 16, 24);
        ampBox(c, x, -1.1, 0.72, 0.46, 40, 20);
      }
      {
        let s = seed,
          p = P(0, -0.35, 16);
        c.save();
        c.translate(p[0], p[1]);
        c.scale(0.92, 0.92);
        deco(c, 'drums');
        c.restore();
        seed = s;
      }
      for (let x of [-0.75, 0.85]) {
        let m = P(x, 0.95, 16);
        oval(c, m[0], m[1], 6, 3, '#3b3443');
        tube(
          c,
          () => {
            c.moveTo(m[0], m[1]);
            c.lineTo(m[0], m[1] - 26);
          },
          '#aab1c2',
          1.3,
        );
        oval(c, m[0], m[1] - 29, 3.2, 3.9, '#8b92a5');
      }
      box(c, -1.5, 0.65, 0.4, 0.3, 16, 7, TOLEX);
      box(c, 1.1, 0.65, 0.4, 0.3, 16, 7, TOLEX);
      break;
    }
    case 'gold': {
      shadow(c, 18, 8);
      for (let [x, y] of [
        [-13, 3],
        [13, 3],
        [0, -5],
      ] as any[])
        tube(
          c,
          () => {
            c.moveTo(x, y);
            c.lineTo(x * 0.3, -44);
          },
          '#8d5a34',
          2.2,
        );
      poly(
        c,
        [
          [-17, -10],
          [17, -10],
          [17, -44],
          [-17, -44],
        ],
        '#8d5a34',
      );
      poly(
        c,
        [
          [-14, -13],
          [14, -13],
          [14, -41],
          [-14, -41],
        ],
        '#2a2f4a',
        INK,
        0.8,
      );
      shape(c, () => c.arc(0, -29, 10.5, 0, TAU), lin(c, -10, -39, 10, -19, '#fff8c4', '#f2b92e', '#fff0a0', '#c07f16'), '#7a480c', 0.9);
      for (let q of [8.5, 6.8, 5.2]) shape(c, () => c.arc(0, -29, q, 0, TAU), null, '#a8690f88', 0.6);
      oval(c, 0, -29, 3.4, 3.4, '#e8443f', INK, 0.5);
      oval(c, 0, -29, 0.8, 0.8, '#2c1a10', null);
      poly(
        c,
        [
          [-7, -14],
          [7, -14],
          [7, -17],
          [-7, -17],
        ],
        '#f2c659',
        INK,
        0.5,
      );
      poly(
        c,
        [
          [-12, -40],
          [-6, -40],
          [4, -14],
          [-2, -14],
        ],
        '#ffffff30',
        null,
      );
      break;
    }
    case 'gnome': {
      shadow(c, 16, 7);
      poly(
        c,
        [
          [-10, 2],
          [-9, -4],
          [9, -4],
          [10, 2],
        ],
        '#4a4354',
      );
      shape(
        c,
        () => {
          c.moveTo(-9, -3);
          c.quadraticCurveTo(-11, -18, -5, -20);
          c.lineTo(5, -20);
          c.quadraticCurveTo(11, -18, 9, -3);
          c.closePath();
        },
        lin(c, -9, -20, 9, -3, '#6d8fc0', '#3d5688', '#22335c'),
        '#17213d',
        1.1,
      );
      poly(
        c,
        [
          [-9.5, -8],
          [9.5, -8],
          [9.5, -11],
          [-9.5, -11],
        ],
        '#2a2430',
      );
      oval(c, 0, -9.5, 2.4, 2, '#f2c659', INK, 0.5);
      hornsHand(c, 13, -14, 0.62, false);
      tube(
        c,
        () => {
          c.moveTo(-8, -16);
          c.lineTo(-13, -8);
        },
        '#3d5688',
        3.6,
      );
      oval(c, -13.5, -7, 2.8, 2.6, '#f0b892');
      oval(c, 0, -24, 8, 7, '#f0b892');
      shape(
        c,
        () => {
          c.moveTo(-8.5, -25);
          c.bezierCurveTo(-10, -12, -4, -8, 0, -6);
          c.bezierCurveTo(4, -8, 10, -12, 8.5, -25);
          c.quadraticCurveTo(4, -20, 0, -21.5);
          c.quadraticCurveTo(-4, -20, -8.5, -25);
          c.closePath();
        },
        lin(c, -8, -24, 8, -8, '#ffffff', '#dfe3ea', '#a5abba'),
        '#5b616f',
        1,
      );
      oval(c, 0, -23, 2.6, 2.2, '#e8907a');
      for (let x of [-3.4, 3.4]) oval(c, x, -26, 1, 1.3, '#1a100c', null);
      shape(
        c,
        () => {
          c.moveTo(-10, -27);
          c.quadraticCurveTo(-4, -34, 1, -52);
          c.quadraticCurveTo(7, -34, 10, -27);
          c.quadraticCurveTo(0, -31, -10, -27);
          c.closePath();
        },
        lin(c, -8, -50, 9, -27, '#ff8a78', '#d8342f', '#7c1220'),
        '#5b0d17',
        1.1,
      );
      pick(c, 1, -34, 0.4, 0, 0);
      break;
    }
    case 'neon': {
      shadow(c, 24, 9);
      for (let x of [-15, 15])
        tube(
          c,
          () => {
            c.moveTo(x, 2);
            c.lineTo(x, -44);
          },
          '#6b7080',
          2.6,
        );
      poly(
        c,
        [
          [-23, -16],
          [23, -16],
          [23, -52],
          [-23, -52],
        ],
        '#2b2338',
      );
      poly(
        c,
        [
          [-20.5, -18.5],
          [20.5, -18.5],
          [20.5, -49.5],
          [-20.5, -49.5],
        ],
        '#1b1428',
        '#4a4060',
        0.8,
      );
      let G = () => {
        c.moveTo(-3, -31);
        c.bezierCurveTo(-7, -36, -16, -33, -15, -27);
        c.bezierCurveTo(-15, -20, -6, -20, -3.5, -24);
        c.bezierCurveTo(2, -21, 5, -27, 0, -29.5);
        c.lineTo(13, -42);
        c.lineTo(17, -44);
      };
      for (let [q, w] of [
        ['#ff4fa055', 7],
        ['#ff6fb4', 3],
        ['#fff0f8', 1.1],
      ] as any[])
        shape(c, G, null, q, w);
      let B = () => {
        c.moveTo(8, -33);
        c.lineTo(5, -28);
        c.lineTo(9, -28);
        c.lineTo(6, -22);
      };
      for (let [q, w] of [
        ['#4fe0ff55', 6],
        ['#5fe6ff', 2.6],
        ['#f0ffff', 1],
      ] as any[])
        shape(c, B, null, q, w);
      break;
    }
    case 'gym': {
      shadow(c, 30, 14, 0, 2);
      for (let [a, n] of ['#3a3444', '#e8443f', '#3a3444', '#ffd04a', '#3a3444'].entries()) {
        let r = -4 - a * 6,
          i = [15, 14, 14, 11, 9][a],
          s = -10 + [0, 1.5, -1, 0.5, -0.5][a];
        shape(
          c,
          () => {
            c.moveTo(s - i, r - 5);
            c.lineTo(s - i, r);
            c.ellipse(s, r, i, i * 0.46, 0, Math.PI, 0, true);
            c.lineTo(s + i, r - 5);
            c.closePath();
          },
          lin(c, s - i, 0, s + i, 0, light(n, 0.25), n, dark(n, 0.35)),
          dark(n, 0.6),
          1,
        );
        oval(c, s, r - 5, i, i * 0.46, n, INK, 1);
        shape(c, () => c.ellipse(s, r - 5, i * 0.62, i * 0.28, 0, 0, TAU), null, light(n, 0.4), 0.9);
        oval(c, s, r - 5, 2.6, 1.3, '#120d18', null);
      }
      tube(
        c,
        () => {
          c.moveTo(10, -1);
          c.lineTo(21, -20);
        },
        '#aab1c2',
        1.8,
      );
      tube(
        c,
        () => {
          c.moveTo(24, 4);
          c.lineTo(11, -16);
        },
        '#aab1c2',
        1.8,
      );
      tube(
        c,
        () => {
          c.moveTo(20, -18);
          c.quadraticCurveTo(29, -27, 25, -39);
        },
        '#aab1c2',
        1.8,
      );
      tube(
        c,
        () => {
          c.moveTo(10, -21);
          c.quadraticCurveTo(19, -29, 14, -41);
        },
        '#aab1c2',
        1.8,
      );
      poly(
        c,
        [
          [6, -14],
          [18, -9],
          [25, -16],
          [13, -21],
        ],
        '#8b6a4a',
        INK,
        1.1,
      );
      poly(
        c,
        [
          [14, -40],
          [25.5, -38],
          [27.5, -28],
          [18, -31],
        ],
        '#8b6a4a',
        INK,
        1.1,
      );
      st(c, [18, -39, 20, -35, 18.5, -33.5, 21, -30.5], '#2c1a10', 1.2);
      tube(
        c,
        () => {
          c.moveTo(27, 8);
          c.lineTo(35, 3);
        },
        '#aab1c2',
        1.8,
      );
      tube(
        c,
        () => {
          c.arc(1, 1, 4.4, Math.PI, 0);
        },
        '#3a3444',
        2.2,
      );
      oval(c, 1, 7, 7, 6, '#2f6fd0');
      shape(c, () => c.ellipse(1, 8, 2.8, 2.6, 0, 0, TAU), '#f4f4fa');
      break;
    }
    case 'board': {
      shadow(c, 50, 23, 2, 3);
      poly(c, [P(-0.94, 0.42, 0), P(0.94, 0.42, 0), P(0.94, 0.42, 5), P(-0.94, 0.42, 5)], '#2b2533');
      poly(c, [P(0.94, 0.42, 0), P(0.94, -0.42, 0), P(0.94, -0.42, 13), P(0.94, 0.42, 5)], '#1d1826');
      poly(c, [P(-0.94, -0.42, 13), P(0.94, -0.42, 13), P(0.94, 0.42, 5), P(-0.94, 0.42, 5)], '#4a4354');
      for (let n of [-0.2, 0.02, 0.24]) st(c, [...P(-0.92, n, 9 - (n - 0) * 9.5), ...P(0.92, n, 9 - (n - 0) * 9.5)], '#17121d', 1.6);
      let a = [
        ['#4fe0d0', '#1f9d92', '#12655f'],
        ['#ffb04a', '#e0761f', '#93470f'],
        ['#b58aff', '#7a45c8', '#4a2484'],
        ['#ff8ac0', '#d83f86', '#8a1d50'],
      ];
      for (let n = 0; n < 4; n++) {
        let r = -0.85 + n * 0.44;
        box(c, r, -0.32, 0.36, 0.62, 7, 10, a[n]);
        for (let [d, h] of (n % 2
          ? [[0.18, -0.18]]
          : [
              [0.09, -0.2],
              [0.27, -0.2],
            ]) as any[]) {
          let [u, b] = P(r + d, h, 17),
            m = n % 2 ? 4.6 : 3.1;
          oval(c, u, b + 1, m, m * 0.62, '#17121d', INK, 0.9);
          oval(c, u, b - 1.4, m * 0.86, m * 0.52, '#f4f4fa', INK, 0.8);
          st(c, [u, b - 1.4, u + m * 0.4, b - 2.4], '#17121d', 0.9);
        }
        let [i, s] = P(r + 0.18, 0.02, 18);
        oval(c, i, s, 1.9, 1.5, '#5b1220', INK, 0.6);
        let [f, l] = P(r + 0.18, 0.18, 17);
        oval(c, f, l, 3.8, 2.3, '#8b92a5', INK, 0.8);
        oval(c, f, l - 1.6, 2.5, 1.5, '#ffffff', INK, 0.7);
        onLeft(c, r, 0.3, 7, () => {
          if (n === 0) {
            st(c, [2, -3, 4, -7, 6, -3, 8, -7, 10, -3], '#ffffff', 1.2);
          } else {
            if (n === 1) {
              poly(
                c,
                [
                  [6, -8],
                  [3, -4.4],
                  [5.6, -4.4],
                  [4.6, -1.6],
                  [9, -5.4],
                  [6.4, -5.4],
                ],
                '#ffffff',
                null,
              );
            } else {
              if (n === 2) {
                shape(c, () => c.arc(5.8, -4.8, 2.6, 0, TAU), null, '#ffffff', 1.2);
              } else {
                poly(
                  c,
                  [
                    [2.4, -2],
                    [5.8, -8],
                    [9.2, -2],
                  ],
                  null,
                  '#ffffff',
                  1.2,
                );
              }
            }
          }
        });
      }
      {
        let [n, r] = P(0.94, 0.1, 6);
        tube(
          c,
          () => {
            c.moveTo(n, r);
            c.bezierCurveTo(n + 9, r + 2, n + 2, r + 15, n - 10, r + 14);
          },
          '#e8443f',
          2,
        );
      }
      break;
    }
    case 'pc': {
      shadow(c, 48, 23, 2, 3);
      let a = ['#fff3d8', '#e6d8b4', '#b5a37c'];
      box(c, -0.86, -0.44, 1.72, 0.72, 0, 10, a);
      onLeft(c, -0.86, 0.28, 0, () => {
        poly(
          c,
          [
            [5, -7],
            [22, -7],
            [22, -4],
            [5, -4],
          ],
          '#6b6452',
          INK,
          0.7,
        );
        poly(
          c,
          [
            [27, -7.4],
            [38, -7.4],
            [38, -3.4],
            [27, -3.4],
          ],
          '#cdbd95',
          INK,
          0.7,
        );
        st(c, [29, -5.4, 36, -5.4], '#3a3444', 1);
        oval(c, 48, -5.4, 2.2, 2.2, '#8fff6a', INK, 0.7);
      });
      box(c, -0.8, -0.4, 1.6, 0.6, 10, 46, a);
      onRight(c, 0.8, 0.2, 10, () => {
        for (let n = 0; n < 6; n++) st(c, [4, -38 + n * 4, 15, -38 + n * 4], '#7d6d49', 1.3);
      });
      onLeft(c, -0.8, 0.2, 10, () => {
        let n = () => c.roundRect(3.4, -42.5, 44.4, 36.5, 3);
        shape(c, n, '#f4f8ff', '#2a2432', 1.6);
        inside(c, n, () => {
          poly(
            c,
            [
              [0, -46],
              [52, -46],
              [52, -37],
              [0, -37],
            ],
            '#2558b8',
            null,
          );
          for (let [r, i] of [
            [7, '#ffffff'],
            [11, '#ff8ac0'],
            [15, '#ffffff'],
          ] as any[])
            shape(c, () => c.arc(r, -39.8, 1.3, 0, TAU), i);
          st(c, [27, -39.8, 44, -39.8], '#8fb4f0', 1.6);
          poly(
            c,
            [
              [5.6, -35],
              [21, -35],
              [21, -18.5],
              [5.6, -18.5],
            ],
            '#ffb8dc',
            '#2a2432',
            0.8,
          );
          oval(c, 13.4, -24.6, 5, 5.4, '#93c257', '#0f130b', 0.8);
          poly(
            c,
            [
              [7, -24],
              [6.2, -30],
              [9.4, -29.4],
              [10, -34],
              [13.4, -30.6],
              [17.4, -34],
              [17.4, -29.4],
              [20.6, -29.6],
              [19.6, -23.6],
              [17, -27],
              [13, -25.6],
              [10, -28],
            ],
            '#1f1a28',
            '#0d0a12',
            0.7,
          );
          st(c, [13.4, -31, 14.6, -28], '#ff4fa8', 1.7);
          for (let r of [11.4, 15.6]) {
            oval(c, r, -24, 1.7, 1.8, '#fffef2', '#0f130b', 0.7);
            shape(c, () => c.arc(r, -23.8, 0.6, 0, TAU), '#0d0a0c');
          }
          for (let [r, i] of [
            [-33.6, 18],
            [-30.6, 21],
            [-27.6, 14],
          ] as any[])
            st(c, [25, r, 25 + i, r], '#8a94ac', 1.3);
          for (let r = 0; r < 8; r++) {
            let i = 24.4 + (r % 4) * 5.7,
              s = -24.6 + Math.floor(r / 4) * 5.8;
            poly(
              c,
              [
                [i, s],
                [i + 4.4, s],
                [i + 4.4, s + 4.5],
                [i, s + 4.5],
              ],
              ['#ff8ac0', '#4ff0d0', '#ffd04a', '#b58aff', '#8fff6a', '#ff7a4a', '#5fe6ff', '#e8443f'][r],
              '#2a2432',
              0.6,
            );
          }
          st(c, [5.4, -14.6, 20, -14.6], '#8a94ac', 1.3);
          poly(
            c,
            [
              [4, -8],
              [47.4, -8],
              [47.4, -4.6],
              [4, -4.6],
            ],
            '#d5dcea',
            '#2a2432',
            0.6,
          );
          poly(
            c,
            [
              [34, -46],
              [44, -46],
              [26, -4],
              [16, -4],
            ],
            '#ffffff2e',
            null,
          );
        });
      });
      poly(c, [P(-0.72, 0.34, 2), P(0.5, 0.34, 2), P(0.5, 0.62, 2), P(-0.72, 0.62, 2)], a[0]);
      poly(c, [P(-0.72, 0.62, 0), P(0.5, 0.62, 0), P(0.5, 0.62, 2), P(-0.72, 0.62, 2)], a[2]);
      for (let n = 0; n < 3; n++)
        for (let r = 0; r < 9; r++) {
          let [i, s] = P(-0.62 + r * 0.123, 0.4 + n * 0.08, 2.6);
          oval(c, i, s, 1.7, 0.95, r === 4 && n === 2 ? '#ff8ac0' : '#cdbd95', '#6b5f43', 0.5);
        }
      {
        let [n, r] = P(0.72, 0.5, 2);
        tube(
          c,
          () => {
            c.moveTo(n, r);
            c.quadraticCurveTo(n + 9, r - 6, n + 6, r - 11);
          },
          '#8d8468',
          1.2,
        );
        oval(c, n, r, 4.4, 3, a[0]);
        st(c, [n - 0.5, r - 2.6, n - 0.5, r - 0.6], '#6b5f43', 0.8);
      }
      break;
    }
    case 'hall': {
      shadow(c, 64, 31, 0, 4);
      box(c, -0.96, -0.96, 1.92, 1.92, 0, 9, WOOD);
      for (let a = 1; a < 6; a++) st(c, [...P(-0.96 + a * 0.32, -0.95, 9), ...P(-0.96 + a * 0.32, 0.95, 9)], '#6b421f99', 1);
      for (let [a, n, r] of [
        [-0.5, 0.5, 0.4],
        [0.3, 0.3, 0.3],
        [0.1, 0.75, 0.4],
      ] as any[])
        st(c, [...P(a, n, 9.2), ...P(a + r, n + 0.06, 9.2)], '#4a4354aa', 1.4);
      poly(c, [P(-0.94, -0.92, 9), P(0.94, -0.92, 9), P(0.94, -0.92, 66), P(-0.94, -0.92, 66)], '#a87442');
      poly(c, [P(0.94, -0.92, 9), P(0.94, -0.99, 9), P(0.94, -0.99, 66), P(0.94, -0.92, 66)], '#6b421f');
      onLeft(c, -0.94, -0.92, 9, () => {
        for (let a = 6; a < 60; a += 6) st(c, [a, -1, a, -56], '#6b421f', 1);
        poly(
          c,
          [
            [7, -50],
            [53, -50],
            [53, -27],
            [7, -27],
          ],
          '#f4f0e2',
          '#17121d',
          1.2,
        );
        for (let a of [15, 45]) for (let n of [1, -1]) st(c, [a - 4.6, -38.5 - 6 * n, a + 4.6, -38.5 + 6 * n], '#17121d', 3.2);
        hornsHand(c, 30, -30.5, 0.95, false);
        for (let a of [7, 53]) oval(c, a + (a < 30 ? 1.6 : -1.6), -48.4, 1.1, 1.1, '#8b92a5', INK, 0.5);
        for (let [a, n, r, i] of [
          [12, -18, '#ff8ac0', -0.1],
          [49, -17, '#8fff6a', 0.12],
        ] as any[]) {
          c.save();
          c.translate(a, n);
          c.rotate(i);
          poly(
            c,
            [
              [-3.4, -4.6],
              [3.4, -4.6],
              [3.4, 4.6],
              [-3.4, 4.6],
            ],
            r,
            INK,
            0.7,
          );
          st(c, [-1.8, -2, 1.8, -2], '#17121d', 0.9);
          st(c, [-1.8, 0.4, 1, 0.4], '#17121d', 0.9);
          c.restore();
        }
      });
      ampBox(c, -0.88, -0.78, 0.58, 0.4, 9, 21);
      {
        let a = seed,
          n = P(0.26, -0.36, 9);
        c.save();
        c.translate(n[0], n[1]);
        c.scale(0.74, 0.74);
        deco(c, 'drums');
        c.restore();
        seed = a;
      }
      for (let [a, n] of [
        [-0.9, 0.62],
        [0.62, 0.62],
      ] as any[])
        box(c, a, n, 0.3, 0.28, 9, 8, TOLEX);
      {
        let [a, n] = P(0.12, 0.56, 9);
        oval(c, a, n, 5, 2.6, '#3b3443');
        tube(
          c,
          () => {
            c.moveTo(a, n);
            c.lineTo(a + 1, n - 25);
          },
          '#aab1c2',
          1.3,
        );
        oval(c, a + 1, n - 28, 3.1, 3.7, '#8b92a5');
      }
      {
        let [a, n] = P(-0.2, 0.96, 0);
        st(c, [a - 6, n - 9, a - 12, n + 3, a + 4, n + 7], '#17121d', 1.8);
      }
      break;
    }
    case 'house': {
      shadow(c, 92, 44, 0, 4);
      let a = ['#a9c3b4', '#7f9f90', '#567264'],
        n = -1.3,
        r = 1.3,
        i = 0.22,
        s = -0.95,
        f = '#f4f0e2',
        l = (m?: any, g?: any, x?: any, M?: any, v?: any) => {
          poly(
            c,
            [
              [m - 1.6, g + 1.6],
              [m + x + 1.6, g + 1.6],
              [m + x + 1.6, g - M - 1.6],
              [m - 1.6, g - M - 1.6],
            ],
            f,
            '#2a2632',
            1,
          );
          poly(
            c,
            [
              [m, g],
              [m + x, g],
              [m + x, g - M],
              [m, g - M],
            ],
            v ? '#ffd86a' : '#5d7f96',
            '#2a2632',
            0.8,
          );
          if (v)
            for (let y of [0, 1])
              poly(
                c,
                y
                  ? [
                      [m + x, g - M],
                      [m + x, g],
                      [m + x - 3, g],
                      [m + x - 1.4, g - M],
                    ]
                  : [
                      [m, g - M],
                      [m, g],
                      [m + 3, g],
                      [m + 1.4, g - M],
                    ],
                '#d8785a',
                null,
              );
          else
            poly(
              c,
              [
                [m + 1, g - 1],
                [m + 4, g - 1],
                [m + x - 1, g - M + 1],
                [m + x - 4, g - M + 1],
              ],
              '#ffffff50',
              null,
            );
          st(c, [m, g - M / 2, m + x, g - M / 2], f, 1.2);
          st(c, [m + x / 2, g, m + x / 2, g - M], f, 1.2);
        };
      box(c, -0.95, -0.66, 0.22, 0.22, 86, 34, ['#c9705a', '#a5503c', '#73331f']);
      box(c, n, s, r - n, i - s, 0, 84, a);
      onLeft(c, n, i, 0, () => {
        for (let m = 5; m < 84; m += 4.2) st(c, [1, -m, 82, -m], a[2] + '99', 0.9);
        for (let m of [1.4, 81.8]) st(c, [m, 0, m, -83], f, 2);
        l(8, -57.5, 14, 13.5, false);
        l(34, -57.5, 14, 13.5, true);
        l(61, -57.5, 14, 13.5, false);
        l(10, -21, 22, 16, true);
        poly(
          c,
          [
            [52, -8],
            [67, -8],
            [67, -35],
            [52, -35],
          ],
          f,
          '#2a2632',
          1,
        );
        poly(
          c,
          [
            [53.6, -8],
            [65.4, -8],
            [65.4, -33.4],
            [53.6, -33.4],
          ],
          '#b8463c',
          '#2a2632',
          0.8,
        );
        poly(
          c,
          [
            [56, -22],
            [63, -22],
            [63, -31],
            [56, -31],
          ],
          '#ffd86a',
          '#2a2632',
          0.7,
        );
        oval(c, 63.4, -18, 1.1, 1.1, '#ffd04a', INK, 0.5);
      });
      onRight(c, r, i, 0, () => {
        for (let m = 5; m < 84; m += 4.2) st(c, [1, -m, 36, -m], '#3d5449aa', 0.9);
        l(11, -56, 14, 17, true);
        l(11, -18, 14, 17, false);
      });
      poly(c, [P(r, i, 84), P(r, s, 84), P(r, (s + i) / 2, 110)], a[2]);
      {
        let [m, g] = P(r, (s + i) / 2, 93);
        oval(c, m, g, 3.6, 4.4, '#ffd86a', '#2a2632', 1.2);
      }
      let d = (s + i) / 2,
        h = [P(n - 0.1, i + 0.12, 81), P(r + 0.1, i + 0.12, 81), P(r + 0.1, d, 112), P(n - 0.1, d, 112)];
      poly(c, h, '#7a5a52');
      inside(
        c,
        () => {
          h.forEach(([m, g], x) => (x ? c.lineTo(m, g) : c.moveTo(m, g)));
          c.closePath();
        },
        () => {
          for (let m = 1; m < 7; m++) {
            let g = m / 7,
              x = i + 0.12 + (d - i - 0.12) * g,
              M = 81 + 31 * g;
            st(c, [...P(n - 0.1, x, M), ...P(r + 0.1, x, M)], '#4a322d', 1.1);
            for (let v = 0; v < 15; v++) {
              let y = n - 0.1 + (v + (m % 2) * 0.5) * 0.19;
              st(c, [...P(y, x, M), ...P(y, x + 0.09, M - 4.4)], '#4a322d99', 0.9);
            }
          }
        },
      );
      st(c, [...P(r + 0.1, i + 0.12, 80), ...P(r + 0.1, d, 111), ...P(r + 0.1, d, 111), ...P(r + 0.1, s - 0.06, 82)], '#2a1a16', 4.6);
      st(c, [...P(r + 0.1, i + 0.12, 80), ...P(r + 0.1, d, 111), ...P(r + 0.1, d, 111), ...P(r + 0.1, s - 0.06, 82)], f, 2.2);
      st(c, [...P(n - 0.1, i + 0.12, 80), ...P(r + 0.1, i + 0.12, 80)], '#2a1a16', 4.6);
      st(c, [...P(n - 0.1, i + 0.12, 80), ...P(r + 0.1, i + 0.12, 80)], f, 2.2);
      box(c, n, i, r - n, 0.64, 0, 8, WOOD);
      for (let m = 1; m < 13; m++) st(c, [...P(n + m * 0.2, i, 8), ...P(n + m * 0.2, i + 0.64, 8)], '#6b421f88', 0.8);
      let u = ['#f2c659', '#d99a2e', '#9a6418'];
      box(c, -1.12, 0.3, 0.9, 0.13, 8, 15, u);
      box(c, -1.12, 0.43, 0.9, 0.24, 8, 7, u);
      for (let m of [-1.2, -0.24]) box(c, m, 0.32, 0.1, 0.37, 8, 11, u);
      onLeft(c, -1.12, 0.67, 8, () => {
        for (let m of [8, 15, 22]) st(c, [m, -1, m, -6], '#a3502c', 1.3);
      });
      {
        let [m, g] = P(1.02, 0.66, 8);
        poly(
          c,
          [
            [m - 4, g],
            [m + 4, g],
            [m + 5, g - 7],
            [m - 5, g - 7],
          ],
          '#c9705a',
        );
        for (let [x, M] of [
          [-5, -15],
          [0, -19],
          [5, -14],
        ] as any[])
          shape(
            c,
            () => {
              c.moveTo(m, g - 6);
              c.quadraticCurveTo(m + x * 1.6, g + M * 0.6, m + x, g + M);
              c.quadraticCurveTo(m + x * 0.2, g + M * 0.7, m, g - 6);
            },
            '#7a8a4a',
            '#2f3a1c',
            0.8,
          );
      }
      box(c, 0.3, i + 0.64, 0.56, 0.12, 0, 4, WOOD);
      for (let m of [n + 0.06, -0.08, 0.98 + 0.26]) {
        let [g, x] = P(m, i + 0.6, 8);
        poly(
          c,
          [
            [g - 1.7, x],
            [g + 1.7, x],
            [g + 1.7, x - 41],
            [g - 1.7, x - 41],
          ],
          f,
          '#2a2632',
          1,
        );
      }
      for (let [m, g] of [[n + 0.06, -0.08]] as any[])
        for (let x of [19]) {
          let M = P(m, i + 0.62, x),
            v = P(g, i + 0.62, x);
          if (x === 19) {
            st(c, [...M, ...v], '#2a2632', 3.8);
            st(c, [...M, ...v], f, 1.9);
          }
        }
      let b = [P(n - 0.1, i + 0.72, 48), P(r + 0.1, i + 0.72, 48), P(r + 0.1, i, 54), P(n - 0.1, i, 54)];
      poly(c, b, '#7a5a52');
      for (let m of [0.33, 0.66]) st(c, [...P(n - 0.1, i + 0.72 * (1 - m), 48 + 6 * m), ...P(r + 0.1, i + 0.72 * (1 - m), 48 + 6 * m)], '#4a322d', 1.1);
      poly(c, [P(r + 0.1, i + 0.72, 48), P(r + 0.1, i, 54), P(r + 0.1, i, 48)], a[2]);
      st(c, [...P(n - 0.1, i + 0.72, 47), ...P(r + 0.1, i + 0.72, 47)], '#2a1a16', 4.6);
      st(c, [...P(n - 0.1, i + 0.72, 47), ...P(r + 0.1, i + 0.72, 47)], f, 2.2);
      break;
    }
    default:
      building(c, id);
      break;
    case 'stagefront': {
      pole(-1.8, 1.25);
      pole(1.8, 1.25);
      box(c, 1.75, -1.25, 0.2, 2.45, 106, 9, ROOF);
      box(c, -1.95, 1.2, 3.9, 0.2, 106, 9, ROOF);
      onLeft(c, -1.95, 1.4, 106, () => {
        for (let i = 0; i < 13; i++)
          poly(
            c,
            [
              [i * 9.6, 0],
              [i * 9.6 + 9.6, 0],
              [i * 9.6 + 4.8, 10],
            ],
            ['#ffd04a', '#fff6e0', '#46d0b8'][i % 3],
            INK,
            0.8,
          );
      });
      onRight(c, 1.95, 1.4, 106, () => {
        for (let i = 0; i < 9; i++)
          poly(
            c,
            [
              [i * 9.6, 0],
              [i * 9.6 + 9.6, 0],
              [i * 9.6 + 4.8, 10],
            ],
            ['#46d0b8', '#ffd04a', '#fff6e0'][i % 3],
            INK,
            0.8,
          );
      });
      break;
    }
  }
}

export const GEAR: Gear[] = ['bald', 'bandana', 'cap', 'beanie', 'spikes', 'phones'];

export const GENRE_LOOKS: Record<string, any> = {
  thrash: {
    gear: 'flip',
    cloth: '#2f7fd8',
    vest: ['#c4dcf5', '#6f9ccf', '#2f568a'],
    tee: '#f3efe2',
    pants: ['#55505e', '#2f2a37', '#15111b'],
    patch: ['#e8443f', '#ffd04a', '#5fd45a'],
    shoe: ['#ffffff', '#cfd5e2'],
  },
  black: {
    gear: 'spikes',
    cloth: '#2a2532',
    skin: ['#ffffff', '#dfe1ea', '#8b8ca0'],
    vest: ['#5a5464', '#26212e', '#0d0a12'],
    tee: '#17131c',
    pants: ['#4a4454', '#221d29', '#0d0a12'],
    patch: ['#dfe1ea', '#8b8ca0', '#dfe1ea'],
  },
  doom: {
    gear: 'hood',
    cloth: '#6a3fa0',
    vest: ['#8f63c8', '#54307f', '#27133f'],
    tee: '#54307f',
    pants: ['#54307f', '#3a2059', '#1d0e30'],
    patch: ['#c9f27a', '#c9f27a', '#c9f27a'],
    sleeve: '#5d378c',
  },
  hair: {
    gear: 'poof',
    cloth: '#ffcf4a',
    vest: ['#ffe3a0', '#eab04a', '#9a6418'],
    tee: '#e0468f',
    pants: ['#ff9ad0', '#e0468f', '#7c1f52'],
    patch: ['#4fd8e8', '#ff5db0', '#ffffff'],
    shoe: ['#ffffff', '#ff9ad0'],
  },
  prog: {
    gear: 'neat',
    cloth: '#5a3a22',
    vest: ['#4a4654', '#2a2733', '#15131b'],
    tee: '#2a2733',
    pants: ['#6a7690', '#3e4a63', '#222a3b'],
    patch: ['#4fe0e8', '#a05dff', '#4fe0e8'],
    shoe: ['#e8eaf2', '#a9afc0'],
  },
  beat: {
    gear: 'snap',
    cloth: '#23202b',
    vest: ['#e8554a', '#c0281f', '#6b0f1a'],
    tee: '#c0281f',
    pants: ['#8d9a5c', '#66733f', '#39431f'],
    patch: ['#ffffff', '#ffffff', '#ffffff'],
    shoe: ['#ffffff', '#cfd5e2'],
  },
  hard: {
    gear: 'buzz',
    cloth: '#2a2532',
    vest: ['#4f86d8', '#2558a8', '#132f63'],
    tee: '#f3efe2',
    pants: ['#6d6679', '#3f394a', '#1b1722'],
    patch: ['#ffffff', '#ffd04a', '#ffffff'],
    shoe: ['#ffffff', '#cfd5e2'],
    sleeve: '#2558a8',
  },
  emo: {
    gear: 'beanie',
    cloth: '#c98a2e',
    vest: ['#a8795a', '#7d5239', '#472a1b'],
    tee: '#efe6d0',
    pants: ['#7f98bd', '#4f6a94', '#2c3f60'],
    patch: ['#efe6d0', '#c98a2e', '#efe6d0'],
    shoe: ['#b8463c', '#7a2a24'],
    sleeve: '#7d5239',
  },
  scene: {
    gear: 'scene',
    cloth: '#1f1a28',
    vest: ['#3a3444', '#1f1a28', '#0d0a12'],
    tee: '#1f1a28',
    pants: ['#ff7ac4', '#e8358f', '#8a1656'],
    patch: ['#4ff0d0', '#ff4fa8', '#d8ff4a'],
    shoe: ['#f4f4fa', '#9aa0b4'],
  },
  nu: {
    gear: 'cap',
    cloth: '#d8342f',
    vest: ['#ff7a6b', '#c8322f', '#6b0f1a'],
    tee: '#f3efe2',
    pants: ['#6a6778', '#3a3744', '#18161e'],
    patch: ['#fff6e0', '#ffffff', '#2b2833'],
    shoe: ['#ffffff', '#d5d8e2'],
    sleeve: '#b92c2c',
  },
};

/** Mythic zombies dress like one of their two genres, in colours of their own */
export const MYTH_LOOKS: Record<string, any> = {
  gloom: { base: 'doom', cloth: '#4a58b8', vest: ['#8a98f0', '#4a58b8', '#222a66'], tee: '#39458f', pants: ['#39458f', '#262f66', '#131838'], patch: ['#cfe0ff', '#ff7a9a', '#cfe0ff'], sleeve: '#4150a8', skin: ['#d8e4ff', '#94a4d8', '#4a568e'] },
  frost: { base: 'hair', cloth: '#d8f4ff', skin: ['#ffffff', '#cfe6f4', '#7a9ab8'], vest: ['#e8faff', '#7fd0f0', '#2f7aa8'], tee: '#2a3a5c', pants: ['#9fe8ff', '#4aa8d8', '#1f5a88'], patch: ['#ffffff', '#5fd1ff', '#ffffff'], shoe: ['#ffffff', '#9fe8ff'] },
  cyber: { base: 'prog', cloth: '#123a44', vest: ['#2a5a66', '#123a44', '#081c22'], tee: '#0f2a30', pants: ['#2ff0c0', '#128a78', '#0a443e'], patch: ['#2ff0c0', '#ff4fd8', '#2ff0c0'], shoe: ['#2ff0c0', '#128a78'], skin: ['#d0fff0', '#7fd0b8', '#357a68'] },
  crush: { base: 'beat', cloth: '#8a1a10', vest: ['#ff9a5a', '#e0401a', '#7a1a08'], tee: '#2b1a16', pants: ['#4a4040', '#2b2424', '#141010'], patch: ['#ffd04a', '#ffd04a', '#ffd04a'], shoe: ['#ffd04a', '#c98a14'], skin: ['#ffb08a', '#d8603a', '#7a2a1a'] },
  turbo: { base: 'scene', cloth: '#ff4fd8', vest: ['#ffe45c', '#ff9a1f', '#a84a08'], tee: '#2a1a4a', pants: ['#5fd1ff', '#2f7fd8', '#1a3f7a'], patch: ['#5fff8a', '#ff4fd8', '#5fd1ff'], shoe: ['#5fff8a', '#1fa84a'] },
  wizard: { base: 'doom', cloth: '#5a2fc8', vest: ['#b98aff', '#6a3fd8', '#2f1a78'], tee: '#4a28a0', pants: ['#4a28a0', '#30186e', '#180a3c'], patch: ['#ffe45c', '#ffe45c', '#ffe45c'], sleeve: '#5a34c0', skin: ['#f0e0ff', '#b89ad8', '#6a4a92'] },
  vamp: { base: 'black', cloth: '#7a0f26', skin: ['#fff4f4', '#e4d4dc', '#94788a'], vest: ['#c8284a', '#7a0f26', '#360410'], tee: '#1c0a10', pants: ['#4a2430', '#2a1018', '#120408'], patch: ['#ffd0da', '#ff5d7a', '#ffd0da'] },
  dragon: { base: 'hair', cloth: '#ff8a1f', skin: ['#d0f08a', '#6fb83a', '#2f6a1c'], vest: ['#fff0a0', '#ffc02a', '#a8640a'], tee: '#8a1a10', pants: ['#ff7a4a', '#d8321a', '#6a0f08'], patch: ['#5fd1ff', '#ffffff', '#5fd1ff'], shoe: ['#ffd84a', '#c98a14'] },
};

export function lookFor(e?: any, t?: any, o?: any) {
  let a = lookOf(e),
    n = t ? (MYTH_LOOKS[t] ? { ...a, ...GENRE_LOOKS[MYTH_LOOKS[t].base], ...MYTH_LOOKS[t], genre: MYTH_LOOKS[t].base, myth: t, key: t + a.key[1] } : { ...a, ...GENRE_LOOKS[t], genre: t, key: t + a.key[1] }) : a;
  return o
    ? {
        ...n,
        wear: o,
        key: `${o.hat ?? ''}.${o.shirt ?? ''}.${o.face ?? ''}.${o.axe ?? ''}.${n.key}`,
        ...(o.hat ? { gear: 'bald' } : {}),
        ...(o.shirt ? { sleeve: SHIRT_CLOTH[o.shirt] || undefined } : {}),
      }
    : n;
}

export function lookOf(n: number): Look {
  const at = [Math.floor(n) % 6, Math.floor(n / 6) % 5, Math.floor(n / 30) % 4, Math.floor(n / 120) % 3, Math.floor(n / 360) % 3];
  return {
    key: at.join(''),
    gear: GEAR[at[0]],
    skin: [
      ['#dcf09a', '#93c257', '#4b7a35'],
      ['#c9ead0', '#7fb592', '#3f6b58'],
      ['#e9eea4', '#adbd5c', '#626f33'],
      ['#d5dcec', '#94a0bd', '#525d7c'],
      ['#c4ec8c', '#6fae4c', '#33662f'],
    ][at[1]],
    cloth: ['#d8342f', '#2f3440', '#7a45b8', '#e8932a'][at[2]],
    vest: [
      ['#94b7de', '#4c719f', '#22395c'],
      ['#6d6679', '#3a3442', '#17131c'],
      ['#b7cde4', '#6f90b4', '#33496a'],
    ][at[3]],
    tee: ['#2b2533', '#6d1f2a', '#3c3a55'][at[4]],
    pants: [
      ['#6f8fc2', '#3d5688', '#22335c'],
      ['#6d6679', '#3f394a', '#1b1722'],
      ['#8d9a76', '#5a6647', '#2f3724'],
    ][at[4]],
    patch: [
      ['#e8443f', '#ffd04a', '#4ac2b5'],
      ['#fff3d8', '#e8443f', '#b46be0'],
      ['#4ac2b5', '#fff3d8', '#e8443f'],
    ][at[3]],
  };
}

export function zombie(e?: any, t?: any, o?: any) {
  inBold(() => {
    if (t.myth) mythBack(e, t.myth);
    zombieShape(e, t, o);
    if (t.myth && o.act !== 'nap') mythFront(e, t.myth, !!t.wear?.hat);
  });
}

export function zombieShape(e?: any, t?: any, o?: any) {
  let a = o.act === 'nap',
    n = o.act === 'porch' || a,
    r = o.act === 'shred',
    i = (o.beat || 1) > 0;
  if (a) {
    o = { ...o, act: undefined, blink: true, bang: 0.3 };
  } else {
    if (n || r) {
      o = { ...o, act: 'guitar' };
    }
  }
  if (n && !a)
    for (let [v, y, T, P, E, O] of [
      [-29, -15, 58, 15, '#9a6a40', '#c08a58'],
      [-33, -4, 66, 7, '#b07a4a', '#d29c68'],
    ] as any[]) {
      poly(
        e,
        [
          [v, y],
          [v + T, y],
          [v + T, y + P],
          [v, y + P],
        ],
        E,
        '#3a2414',
        1,
      );
      st(e, [v + 2, y + 1.8, v + T - 2, y + 1.8], O, 1.8);
    }
  let s = !o.back && (o.act === 'warm' || o.act === 'water' || o.act === 'pick' || o.act === 'fish'),
    f = o.beat ?? 0,
    l = Math.sin(o.walk),
    d = o.walk ? 1 : 0,
    h = Math.abs(Math.cos(o.walk)) * 1.6 * d,
    u = '#0f130b';
  if (o.act !== 'skate' && (!n || a)) {
    shadow(e, t.genre === 'beat' ? 25 : 17, t.genre === 'beat' ? 9 : 7, 1, 1, 0.55);
  }
  e.save();
  e.scale(o.face * 0.86, 0.86);
  if (o.act === 'skate') {
    for (let v of [-8, 9]) oval(e, v, 5, 2.4, 2.4, '#ffd04a', INK, 0.7);
    shape(
      e,
      () => {
        e.moveTo(-16, -1.5);
        e.quadraticCurveTo(-13, 2.5, -9, 2.5);
        e.lineTo(10, 2.5);
        e.quadraticCurveTo(14, 2.5, 17, -1.5);
      },
      null,
      '#241a2e',
      4,
    );
    shape(
      e,
      () => {
        e.moveTo(-15.5, -2);
        e.quadraticCurveTo(-13, 1.6, -9, 1.6);
        e.lineTo(10, 1.6);
        e.quadraticCurveTo(14, 1.6, 16.5, -2);
      },
      null,
      '#e8443f',
      2,
    );
  }
  let b = t.genre === 'nu' ? 2.6 : t.genre === 'beat' ? 2.4 : t.genre === 'scene' ? -0.9 : 0;
  for (let v of [-1, 1]) {
    let y = o.act === 'stomp' && v > 0 && i ? 9 : Math.max(0, l * v) * 3.5,
      T = v * (5 + b * 0.5 + (t.genre === 'beat' ? 4.5 : 0)) + l * v * 1.5 + (o.act === 'stomp' && v > 0 && i ? 5 : 0),
      P = -y;
    shape(
      e,
      () => {
        e.moveTo(v * 5 - 4.4, -13);
        e.lineTo(v * 5 + 4.4, -13);
        e.lineTo(T + 4 + b, P - 3 + b * 0.8);
        e.lineTo(T + 1.5, P - 4.4 + b);
        e.lineTo(T - 0.5, P - 2.6 + b);
        e.lineTo(T - 4 - b, P - 4 + b);
        e.closePath();
      },
      lin(e, T - 4, 0, T + 4, 0, ...t.pants),
      dark(t.pants[2], 0.4),
      1,
    );
    if (t.genre === 'hair') for (let E of [-11, -8, -5]) st(e, [T - 3.6, P + E, T, P + E + 1.6, T + 3.4, P + E - 0.4], '#7c1f52', 1.1);
    else if (t.genre === 'beat') {
      for (let [E, O, N] of [
        [-2.5, -10.5, '#39431f'],
        [2.6, -8.6, '#b3a56c'],
        [-1, -7.6, '#39431f'],
      ] as any[])
        shape(e, () => e.ellipse(v * 6 + (T - v * 6) * 0.5 + E, O + P * 0.5, 2, 1.2, 0.3, 0, TAU), N);
      poly(
        e,
        [
          [T - 3.4, P - 7],
          [T + 3.4, P - 7],
          [T + 3.2, P - 2],
          [T - 3.2, P - 2],
        ],
        '#f6f4ec',
        '#2a2632',
        0.9,
      );
      st(e, [T - 3, P - 5.4, T + 3, P - 5.4], '#c0281f', 1);
    } else {
      if (v < 0 && !t.genre) {
        poly(
          e,
          [
            [T - 2.5, P - 9],
            [T + 2, P - 9.6],
            [T + 1.5, P - 7],
            [T - 2, P - 6.6],
          ],
          t.skin[1],
          null,
        );
        st(e, [T - 2.5, P - 9, T + 2, P - 9.6], '#e2ecf8', 0.7);
      }
    }
    shape(
      e,
      () => {
        e.moveTo(T - 4, P - 4.5);
        e.lineTo(T + 2, P - 4.8);
        e.quadraticCurveTo(T + 7.5, P - 3, T + 7.3, P + 0.3);
        e.lineTo(T - 4.3, P + 0.6);
        e.closePath();
      },
      lin(e, 0, P - 5, 0, P + 1, ...(t.shoe ?? ['#5c5466', '#1d1826'])),
      t.shoe ? '#4a4658' : '#100c16',
      1,
    );
    if (t.genre === 'thrash') {
      poly(
        e,
        [
          [T - 4, P - 4],
          [T - 3.8, P - 8.5],
          [T + 2.4, P - 8.8],
          [T + 2.4, P - 4],
        ],
        '#f1f3fa',
        '#4a4658',
        0.9,
      );
      st(e, [T - 3.4, P - 6.4, T + 2, P - 6.6], '#e8443f', 1.3);
    }
    st(e, [T - 4, P + 0.3, T + 7, P], '#f4eee0', 1.9);
    if (!o.back) {
      st(e, [T + 0.5, P - 3.7, T + 3, P - 2.6], '#f4eee0', 0.8);
    }
  }
  e.translate(0, -h + (n ? 5 : 0));
  let m = (v?: any, y?: any) => {
      let T =
          o.act === 'lift'
            ? i
              ? [v * 9, -24, v * 25, -26, v * 27, -41]
              : [v * 9, -24, v * 16, -20, v * 14, -13]
            : o.act === 'stomp'
              ? [v * 9, -24, v * 19, -19, v * (i ? 20 : 21), i ? -30 : -17]
              : o.act === 'mill'
                ? v > 0 === i
                  ? [v * 9, -24, v * 22, -31, v * 31, -45]
                  : [v * 9, -24, v * 22, -20, v * 30, -10]
                : o.act === 'selfie' && v > 0
                  ? [9, -24, 25, -23, 32, -35]
                  : o.act === 'drum'
                    ? [v * 9, -24, v * 17, -20, v * 19, v * f > 0 ? -29 : -19]
                    : o.act === 'sing' && v > 0
                      ? [9, -24, 22, -14, 15, -17]
                      : o.act === 'skate'
                        ? [v * 9, -24, v * 20, -24, v * 25, -21 + f * v * 3]
                        : o.act === 'guitar' || o.act === 'bass'
                          ? v > 0
                            ? [9, -24, 18, -15, 22 + (r ? f * 4 : 0), -19 + (r ? -f * 1.4 : f)]
                            : [-9, -24, -15, -15, -2, -12 + f * 1.6]
                          : !y && s
                            ? [v * 8, -24, v * 8 + 8, -25, v * 7 + 19, -20 + v * 2 + l * 2]
                            : y
                              ? [v * 9, -24, v * 25, -20, v * 28, -35]
                              : [v * 9, -25, v * 15, -22 + l, v * 13.5 + (v > 0 ? 2 : 0), -14 + l * 1.5 * v],
        P = T[4],
        E = T[5];
      st(e, T, u, 8.2);
      st(e, T, t.skin[1], 5.4);
      st(
        e,
        T.map((q, Z) => (Z % 2 ? q : q - 1)),
        t.skin[0],
        1.5,
      );
      if (t.sleeve) {
        let q = [T[0], T[1], T[2], T[3], (T[2] + P) / 2, (T[3] + E) / 2];
        st(e, q, dark(t.sleeve, 0.6), 8.4);
        st(e, q, t.sleeve, 6.6);
        if (t.genre === 'nu') {
          st(
            e,
            q.map((Z, Te) => (Te % 2 ? Z - 1.2 : Z)),
            '#f4f4fa',
            1.1,
          );
        }
      }
      if (y)
        for (let q of [-2.8, 2.8]) {
          st(e, [P + q, E - 2, P + q * 1.35, E - 9.5], u, 5);
          st(e, [P + q, E - 2, P + q * 1.35, E - 9.5], t.skin[1], 2.6);
        }
      else
        for (let q of [-2, 0, 2]) {
          st(e, [P + q, E + 1, P + q * 1.2, E + 4.5], u, 4);
          st(e, [P + q, E + 1, P + q * 1.2, E + 4.5], t.skin[1], 2);
        }
      shape(e, () => e.ellipse(P, E, 4.3, 4, 0, 0, TAU), t.skin[1], u, 1);
      let O = T[0] * 0.1 + T[2] * 0.3 + P * 0.6,
        N = T[1] * 0.1 + T[3] * 0.3 + E * 0.6;
      poly(
        e,
        [
          [O - 3.3, N - 1.8],
          [O + 3.3, N - 1.8],
          [O + 3.3, N + 1.9],
          [O - 3.3, N + 1.9],
        ],
        '#332c3b',
        INK,
        0.7,
      );
      for (let q of [-1.8, 1.8]) shape(e, () => e.arc(O + q, N, 0.8, 0, TAU), '#eef0f8');
      if (t.genre === 'hard' && (st(e, [P - 2, E - 2, P + 2, E + 2], '#120d18', 1.5), st(e, [P + 2, E - 2, P - 2, E + 2], '#120d18', 1.5), o.act === 'mill' && v > 0 === i)) {
        let q = [P + v * 2, E - 3, P + v * 6, E - 11];
        st(e, q, u, 5);
        st(e, q, t.skin[1], 2.6);
      }
      if (t.genre === 'scene')
        for (let [q, Z] of [
          [-1.6, '#4ff0d0'],
          [0.2, '#ff4fa8'],
          [2, '#d8ff4a'],
        ] as any[])
          st(e, [O - 3.2, N + q, O + 3.2, N + q], Z, 1.3);
      if (t.genre === 'black')
        for (let q of [-2.6, 0, 2.6])
          poly(
            e,
            [
              [O + q - 1, N - 1.6],
              [O + q, N - 6],
              [O + q + 1, N - 1.6],
            ],
            '#dfe3ee',
            '#2a2632',
            0.6,
          );
    },
    g = (v?: any) => {
      tube(
        e,
        () => {
          e.moveTo(-37, v);
          e.lineTo(37, v);
        },
        '#c3c9d6',
        2,
      );
      for (let y of [-1, 1])
        for (let [T, P, E] of [
          [32, 8.5, '#e8443f'],
          [27 + 8.5, 6.5, '#3a3444'],
        ] as any[])
          poly(
            e,
            [
              [y * T - 1.7, v - P],
              [y * T + 1.7, v - P],
              [y * T + 1.7, v + P],
              [y * T - 1.7, v + P],
            ],
            E,
            INK,
            1,
          );
    };
  e.save();
  if (t.genre === 'beat') {
    e.scale(1.85, 1.3);
  }
  if (o.act === 'lift' && i) {
    g(-41);
  }
  m(-1, o.horns || o.act === 'selfie');
  let x = () => {
      e.moveTo(-8.5, -11);
      e.quadraticCurveTo(-12, -22, -8, -28);
      e.lineTo(8, -28);
      e.quadraticCurveTo(12, -22, 8.5, -11);
      e.quadraticCurveTo(0, -8.5, -8.5, -11);
    },
    M = () => {
      shape(
        e,
        () => {
          e.moveTo(-7.5, -28);
          e.quadraticCurveTo(-12, -16, -13.5, -3 + l);
          e.quadraticCurveTo(-8, -0.5, -4, -2.5);
          e.quadraticCurveTo(0, 0, 4, -2.5);
          e.quadraticCurveTo(8, -0.5, 13.5, -3 - l);
          e.quadraticCurveTo(12, -16, 7.5, -28);
          e.closePath();
        },
        lin(e, -11, -26, 11, -3, ...t.vest),
        dark(t.vest[2], 0.3),
        1.1,
      );
      for (let v of [-7, 6.5]) st(e, [v * 0.7, -20, v, -11, v * 1.15, -4], dark(t.vest[2], 0.1) + '88', 1);
    };
  if (t.wear?.shirt) shirt(e, t.wear.shirt, x, o.back);
  else if (t.genre === 'doom') {
    M();
    if (!o.back) {
      tube(
        e,
        () => {
          e.moveTo(-10, -14);
          e.quadraticCurveTo(0, -11, 10, -14);
        },
        '#d9b36a',
        1.4,
      );
      st(e, [2, -12.6, 3, -7], '#d9b36a', 1.4);
      reseed(4);
      st(e, [-5, -27, 0, -21, 5, -27], '#e6e9f2', 0.8);
      pick(e, 0, -19, 0.42, 0, 4);
    }
  } else if (o.back) {
    shape(e, x, lin(e, -9, -28, 9, -10, ...t.vest), dark(t.vest[2], 0.3), 1.1);
    if (t.genre === 'beat') {
      e.save();
      if (o.mirror) {
        e.scale(-1, 1);
      }
      for (let [v, y] of [
        [3.2, '#1d0508'],
        [1.8, '#ffffff'],
      ] as any[]) {
        st(e, [-4.6, -20, -3.2, -21.2, -3.2, -21.2, -3.2, -14.6], y, v);
        st(e, [0.6, -21, 4.4, -21, 4.4, -21, 2, -14.6], y, v);
      }
      e.restore();
    } else if (t.genre === 'hard') {
      inside(e, x, () => {
        poly(
          e,
          [
            [-13, -20.5],
            [13, -20.5],
            [13, -16.5],
            [-13, -16.5],
          ],
          '#f4f4fa',
        );
        st(e, [-13, -14.8, 13, -14.8], '#ffd04a', 1.2);
      });
      shape(e, x, null, '#0d1a33', 1.1);
    } else if (t.genre === 'emo') {
      for (let v of [-5, 0, 5]) st(e, [v, -26, v * 1.1, -12], dark(t.vest[2], 0.1) + '88', 0.9);
      st(e, [-8.6, -11.8, 0, -9.8, 8.6, -11.8], t.vest[0], 1.4);
    } else if (t.genre === 'scene') {
      inside(e, x, () =>
        poly(
          e,
          [
            [-12, -13.4],
            [12, -13.4],
            [12, -9],
            [-12, -9],
          ],
          '#f4f4fa',
          '#120d18',
          0.8,
        ),
      );
      for (let v of [-7.6, -4.8, -2, 0.8, 3.6, 6.4])
        poly(
          e,
          [
            [v, -12.8],
            [v + 1.5, -11.4],
            [v, -10],
            [v - 1.5, -11.4],
          ],
          v > 0 ? '#ff4fa8' : '#4ff0d0',
          '#120d18',
          0.5,
        );
    } else if (t.genre === 'prog')
      for (let [v, y] of [
        [5.6, '#4fe0e8'],
        [3.4, '#a05dff'],
        [1.4, '#ffffff'],
      ] as any[])
        poly(
          e,
          [
            [0, -19 - v],
            [v, -19 + v * 0.75],
            [-v, -19 + v * 0.75],
          ],
          null,
          y,
          0.9,
        );
    else {
      poly(
        e,
        [
          [-6, -24],
          [6, -24],
          [6, -14],
          [-6, -14],
        ],
        t.patch[0],
        INK,
        0.8,
      );
      reseed(4);
      pick(e, 0, -19, 0.4, 0, 0);
      for (let v of [-7.5, -5, 5, 7.5]) oval(e, v, -26.5, 0.95, 0.95, '#f3f5fb', '#5a5a6a', 0.4);
    }
  } else if (t.genre === 'prog') {
    shape(e, x, lin(e, -8, 0, 9, 0, ...t.vest), '#0d0a12', 1.1);
    for (let [v, y] of [
      [5.6, '#4fe0e8'],
      [3.4, '#a05dff'],
      [1.4, '#ffffff'],
    ] as any[])
      poly(
        e,
        [
          [0, -19 - v],
          [v, -19 + v * 0.75],
          [-v, -19 + v * 0.75],
        ],
        null,
        y,
        0.9,
      );
  } else if (t.genre === 'beat') {
    shape(e, x, lin(e, -9, 0, 10, 0, ...t.vest), '#1d0508', 1.1);
    st(e, [-8.6, -27, -9.6, -18, -8.2, -11.4], '#ffffff', 1.2);
    st(e, [8.6, -27, 9.6, -18, 8.2, -11.4], '#ffffff', 1.2);
    e.save();
    if (o.mirror) {
      e.scale(-1, 1);
    }
    for (let [v, y] of [
      [3.2, '#1d0508'],
      [1.8, '#ffffff'],
    ] as any[]) {
      st(e, [-4.6, -20, -3.2, -21.2, -3.2, -21.2, -3.2, -14.6], y, v);
      st(e, [0.6, -21, 4.4, -21, 4.4, -21, 2, -14.6], y, v);
    }
    e.restore();
  } else if (t.genre === 'hard') {
    shape(e, x, lin(e, -9, 0, 10, 0, ...t.vest), dark(t.vest[2], 0.4), 1.1);
    inside(e, x, () => {
      poly(
        e,
        [
          [-13, -20.5],
          [13, -20.5],
          [13, -16.5],
          [-13, -16.5],
        ],
        '#f4f4fa',
      );
      st(e, [-13, -14.8, 13, -14.8], '#ffd04a', 1.2);
    });
    shape(e, x, null, '#0d1a33', 1.1);
    st(e, [0, -27, 0, -10.4], '#0d1a33', 1.5);
    st(e, [0, -27, 0, -10.4], '#dfe3ee', 0.6);
    for (let v of [-1, 1]) st(e, [v * 1.8, -22.5, v * 1.6, -11.5], '#ffffffcc', 0.7);
  } else if (t.genre === 'emo') {
    shape(e, x, t.tee, '#2a1a10', 1.1);
    inside(e, x, () => {
      for (let v of [-21, -17.6, -14.2]) st(e, [-6, v, 6, v], '#7a9a86', 1.4);
    });
    for (let v of [-1, 1]) {
      shape(
        e,
        () => {
          e.moveTo(v * 9, -9.4);
          e.quadraticCurveTo(v * 12.8, -21, v * 9, -28.3);
          e.lineTo(v * 5, -28.3);
          e.quadraticCurveTo(v * 4.6, -20, v * 2, -16);
          e.lineTo(v * 2.4, -9);
          e.closePath();
        },
        lin(e, -10, -28, 10, -10, ...t.vest),
        '#23130b',
        1.1,
      );
      st(e, [v * 6.4, -13, v * 9, -13], '#efe6d0', 0.9);
    }
    for (let v of [-14.6, -11.6]) oval(e, 2.6, v, 1, 1, '#efe6d0', '#23130b', 0.5);
  } else if (t.genre === 'scene') {
    shape(e, x, lin(e, -8, 0, 9, 0, ...t.vest), '#0d0a12', 1.1);
    e.save();
    e.translate(0, 3.2);
    e.scale(0.8, 0.8);
    blob(e, 0, -19, 4.4, ['#d8ff4a', '#4ff0a0', '#1f9a7a']);
    for (let v of [-1, 1]) {
      oval(e, v * 1.7, -20, 1.2, 1.4, '#ffffff', '#120d18', 0.5);
      shape(e, () => e.arc(v * 1.7, -19.8, 0.5, 0, TAU), '#120d18');
    }
    st(e, [-2.2, -17, -1, -16.2, 0, -17, 1, -16.2, 2.2, -17], '#120d18', 0.8);
    e.restore();
    inside(e, x, () =>
      poly(
        e,
        [
          [-12, -13.4],
          [12, -13.4],
          [12, -9],
          [-12, -9],
        ],
        '#f4f4fa',
        '#120d18',
        0.8,
      ),
    );
    for (let v of [-7.6, -4.8, -2, 0.8, 3.6, 6.4])
      poly(
        e,
        [
          [v, -12.8],
          [v + 1.5, -11.4],
          [v, -10],
          [v - 1.5, -11.4],
        ],
        v > 0 ? '#ff4fa8' : '#4ff0d0',
        '#120d18',
        0.5,
      );
  } else {
    shape(e, x, lin(e, -8, 0, 9, 0, light(t.tee, 0.2), t.tee, dark(t.tee, 0.35)), '#120d18', 1.1);
    st(e, [-3.6, -19, -2, -17.5, -1, -20, 0, -16, 1, -20, 2, -17.5, 3.6, -19], '#f3efe2', 0.95);
    for (let v of [-1, 1]) {
      shape(
        e,
        () => {
          e.moveTo(v * 9.2, -10.2);
          e.quadraticCurveTo(v * 12.7, -21, v * 9, -28.3);
          e.lineTo(v * 4, -28.3);
          e.lineTo(v * 5, -19);
          e.lineTo(v * 4.3, -10);
          e.lineTo(v * 5.6, -11.2);
          e.lineTo(v * 6.8, -9.6);
          e.lineTo(v * 8, -11);
          e.closePath();
        },
        lin(e, -10, -28, 10, -10, ...t.vest),
        dark(t.vest[2], 0.3),
        1.1,
      );
      st(e, [v * 5.7, -26.5, v * 6, -19, v * 5.3, -12], '#ffffff66', 0.6);
    }
    poly(
      e,
      [
        [-9.7, -21],
        [-5.9, -21],
        [-5.9, -17],
        [-9.7, -17],
      ],
      t.patch[0],
      INK,
      0.6,
    );
    oval(e, 8, -20.5, 2.2, 2.2, t.patch[1], INK, 0.6);
    poly(
      e,
      [
        [6, -16],
        [10, -16],
        [8, -12.5],
      ],
      t.patch[2],
      INK,
      0.6,
    );
    if (t.genre === 'hair')
      for (let [v, y] of [
        [-8, -24.5],
        [-9, -14],
        [-6.6, -12],
        [7.4, -25],
        [9.4, -17.4],
        [6, -11.6],
      ] as any[])
        shape(e, () => e.ellipse(v, y, 1.2, 0.9, 0.4, 0, TAU), '#7a4310');
    if (t.genre === 'nu') {
      st(e, [-5, -26, 0, -20.5, 5, -26], '#5d636f', 2);
      st(e, [-5, -26, 0, -20.5, 5, -26], '#e6e9f2', 1);
      st(e, [6, -11, 12, -4, 8.5, -8], '#e6e9f2', 1);
    }
  }
  if (!o.back) {
    if (n) for (let v of [-1, 1]) oval(e, v * 6.5, -10, 5, 4.4, t.pants[1], '#0f130b', 1.2);
    if (t.wear?.axe && (o.act === 'guitar' || o.act === 'bass')) {
      fancyAxe(e, t.wear.axe, 1, -13, -0.22);
    } else {
      if (t.genre === 'prog' && o.act === 'guitar') {
        mic(e, 0, -14, -0.34);
      } else {
        if (o.act === 'guitar' || o.act === 'bass') {
          axe(e, o.act === 'bass', 1, -13, -0.22, 1);
        }
      }
    }
    if (o.act === 'lift' && !i) {
      g(-12);
      m(-1, false);
    }
    m(1, o.horns);
    if (o.act === 'guitar' || o.act === 'bass') {
      m(-1, false);
    }
    if (o.act === 'water') {
      wateringCan(e, 30, -20 + l, f);
    }
    if (o.act === 'fish') {
      tube(
        e,
        () => {
          e.moveTo(20, -17);
          e.lineTo(46, -40 + f);
        },
        '#b0743b',
        1.6,
      );
      st(e, [46, -40 + f, 50, -20, 51, 2 + f], '#ffffffcc', 0.7);
      oval(e, 51, 3 + f, 2, 2.4, '#e8443f', INK, 0.6);
    }
    if (o.act === 'pick') {
      e.save();
      e.translate(28, -13);
      e.rotate(0.2);
      pick(e, 0, 0, 0.7, 0, f > 0 ? 2 : 1);
      e.restore();
    }
  }
  e.restore();
  if (
    o.act === 'selfie' &&
    (e.save(),
    e.translate(34, -43),
    e.rotate(-0.15),
    poly(
      e,
      [
        [-6, -5],
        [6, -5],
        [6, 4],
        [-6, 4],
      ],
      '#ff7ac4',
      '#120d18',
      1.2,
    ),
    oval(e, -0.5, -0.4, 2.8, 2.8, '#cfe8ff', '#120d18', 0.9),
    shape(e, () => e.arc(-0.5, -0.4, 1.1, 0, TAU), '#2f3440'),
    poly(
      e,
      [
        [3, -4],
        [5, -4],
        [5, -2.4],
        [3, -2.4],
      ],
      '#fff6b0',
      '#120d18',
      0.5,
    ),
    e.restore(),
    i)
  )
    for (let v = 0; v < 6; v++) {
      let y = -2.6 + v * 0.42;
      st(e, [38 + Math.cos(y) * 8, -47 + Math.sin(y) * 8, 38 + Math.cos(y) * 13, -47 + Math.sin(y) * 13], '#fff6b0', 1.6);
    }
  e.translate(0.5 + o.bang * 6, (t.genre === 'beat' ? -39 : -31) + o.bang * 7);
  e.rotate(o.bang * 0.72 - 0.03 + l * 0.06 * d);
  e.scale(1.24, 1.24);
  head(e, t, o);
  e.restore();
  if (r && i)
    for (let [v, y] of [
      [27, -33],
      [32, -30],
      [37, -26],
    ] as any[])
      st(e, [v, y, v + 4, y - 6], '#fff6b0', 1.5);
  if (o.act === 'mill') {
    let v = i ? 1 : -1;
    for (let y of [40, 44]) shape(e, () => e.arc(v * 2, -24, y, i ? -0.5 : Math.PI - 0.35, i ? 0.35 : Math.PI + 0.5), null, '#ffffffcc', 1.8);
  }
  if (o.act === 'stomp' && !i) {
    for (let v of [
      [-14, 2, -23, 4, -29, 1, -40, 3],
      [-9, 4, -16, 7, -27, 7],
      [3, 3, 14, 7, 26, 4, 40, 6],
    ])
      st(e, v, '#24401a', 1.8);
    for (let [v, y] of [
      [32, -3],
      [38, -8],
      [-31, -4],
      [-37, -9],
    ] as any[])
      st(e, [v, y, v * 1.14, y * 1.6], '#f3dca2', 1.9);
  }
  if (o.act === 'sing' || o.act === 'drum') {
    e.save();
    e.scale(o.face * 0.86, 0.86);
    e.translate(0, -h);
    let v = t.genre === 'beat';
    if (o.act === 'sing') {
      if (v) {
        e.translate(6, -9);
      }
      let y = v ? [22, -12, 10, -24] : [16, -14, 10, -24];
      st(e, y, '#120d18', 4.4);
      st(e, y, '#5a5162', 2.6);
      oval(e, 8.8, -25.5, 4, 4, '#aab1c2');
    } else
      for (let y of [-1, 1]) {
        let T = (y * f > 0 ? -29 : -19) * (v ? 1.3 : 1),
          P = v ? 35 : 19,
          E = [y * P, T, y * (P - 13), T + (y * f > 0 ? -9 : 5)];
        st(e, E, '#5d3a16', 3.2);
        st(e, E, '#f0d29a', 1.8);
      }
    e.restore();
  }
}

export function mic(e?: any, t?: any, o?: any, a?: any) {
  e.save();
  e.translate(t, o);
  e.rotate(a);
  poly(
    e,
    [
      [3, -2.8],
      [31, -2.2],
      [31, 2.2],
      [3, 2.8],
    ],
    '#2a2030',
    INK,
    0.9,
  );
  for (let n = 0; n < 9; n++) st(e, [8 + n * 2.6, -2.5, 7.4 + n * 2.7, 2.5], '#c9cedb', 0.6);
  poly(
    e,
    [
      [30, -2.8],
      [33.5, -2.8],
      [33.5, 2.8],
      [30, 2.8],
    ],
    '#4a4654',
    INK,
    0.8,
  );
  shape(
    e,
    () => {
      e.moveTo(7, -3);
      e.quadraticCurveTo(10, -10, 5, -9.5);
      e.quadraticCurveTo(-2, -5, -9, -7.5);
      e.quadraticCurveTo(-14, -8, -12.5, -2);
      e.lineTo(-10, 0);
      e.lineTo(-13, 3);
      e.quadraticCurveTo(-13, 9, -7, 7.6);
      e.quadraticCurveTo(0, 4.6, 5, 8.6);
      e.quadraticCurveTo(9.5, 8, 7, 3);
      e.closePath();
    },
    lin(e, -12, -8, 8, 8, '#6ff0e8', '#3f7fe0', '#7a3fd0'),
    INK,
    1.1,
  );
  for (let n of [-4.5, 2])
    poly(
      e,
      [
        [n - 1.2, -3],
        [n + 1, -3],
        [n + 0.4, 3],
        [n - 1.8, 3],
      ],
      '#15131b',
      INK,
      0.4,
    );
  poly(
    e,
    [
      [-9.5, -2.8],
      [-7.4, -2.8],
      [-7.8, 2.8],
      [-9.9, 2.8],
    ],
    '#cfd5e2',
    INK,
    0.5,
  );
  for (let n = 0; n < 4; n++) st(e, [-8, -1.8 + n * 1.2, 31, -1.6 + n * 1.05], '#ffffffaa', 0.3);
  e.restore();
}

/** An electric guitar or bass, neck to the right */
export function axe(c: C, bass: boolean, x: number, y: number, rot: number, k: number) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(k, k);
  const n = bass ? 33 : 27;
  poly(
    c,
    [
      [4, -1.6],
      [n, -1.3],
      [n, 1.3],
      [4, 1.6],
    ],
    '#5a3420',
    INK,
    0.8,
  );
  for (let i = 9; i < n; i += 3.4) st(c, [i, -1.3, i, 1.3], '#d9dde6', 0.7);
  poly(
    c,
    [
      [n, -2],
      [n + 7, -3.4],
      [n + 8, 1.4],
      [n, 2],
    ],
    bass ? '#2f3440' : '#d8904a',
    INK,
    0.8,
  );
  for (const i of [2, 4.5, 6.5]) oval(c, n + i, -3.8, 1, 1, '#f1f3fa', '#3a3646', 0.4);
  shape(
    c,
    () => {
      c.moveTo(6, -3);
      c.bezierCurveTo(9, -9, 1, -9, 0, -6);
      c.bezierCurveTo(-5, -11, -13, -7, -12, 0);
      c.bezierCurveTo(-13, 8, -4, 9, 0, 5.5);
      c.bezierCurveTo(2, 9, 8, 8, 6, 3);
      c.closePath();
    },
    bass ? rad(c, -3, 0, 13, '#9fe8ff', '#2f7fc4', '#123a6b') : rad(c, -3, 0, 13, '#ffb39a', '#e2342f', '#6b0f1a'),
    INK,
    1,
  );
  shape(
    c,
    () => {
      c.moveTo(5, -2.6);
      c.lineTo(-5, -3);
      c.quadraticCurveTo(-8, 1, -4, 4);
      c.lineTo(4, 2.6);
      c.closePath();
    },
    '#fff6e0',
    '#6b5b2c',
    0.5,
  );
  for (const i of [-3, 1.5]) st(c, [i, -2, i, 2], '#2a2430', 1.8);
  oval(c, -7, 0, 1.4, 1.4, '#cfd5e2', INK, 0.4);
  for (const o of [-0.6, 0, 0.6]) st(c, [-7, o, n, o], '#ffffffaa', 0.3);
  c.restore();
}

export function wateringCan(c: C, x: number, y: number, beat: number) {
  c.save();
  c.translate(x, y);
  c.rotate(0.35 + beat * 0.08);
  shape(c, () => c.ellipse(-4, -3, 6, 5, 0, Math.PI, TAU), null, '#3a6b78', 1.8);
  st(c, [4, 2, 11, -3, 15, -5], '#20434d', 3.6);
  st(c, [4, 2, 11, -3, 15, -5], '#6fb6c4', 2);
  poly(
    c,
    [
      [-7, -4],
      [5, -4],
      [6, 6],
      [-8, 6],
    ],
    '#5fa9b8',
  );
  oval(c, -1, -4, 6, 1.8, '#3a6b78');
  c.restore();
  for (let i = 0; i < 5; i++) st(c, [x + 14 + i * 1.6, y + 2 + (i % 2) * 3 + beat * 2, x + 16 + i * 2, y + 9 + (i % 2) * 4 + beat * 2], '#9be4ffcc', 1.1);
}

export function partIcon(e?: any, t?: any) {
  inBold(() => partIconShape(e, t));
}

export function partIconShape(c?: any, part?: any) {
  reseed(3);
  if (part === 'guitar' || part === 'bass') axe(c, part === 'bass', -5, 5, -0.75, 0.78);
  else if (part === 'drums') {
    c.save();
    c.translate(0, 13);
    c.scale(0.42, 0.42);
    deco(c, 'drums');
    c.restore();
  } else {
    st(c, [-6, 11, 3, -2], '#120d18', 6.4);
    st(c, [-6, 11, 3, -2], '#5a5162', 4.4);
    oval(c, 5.5, -6, 6.5, 6.5, '#aab1c2');
    for (let o of [-3, 0, 3]) {
      st(c, [1 + o, -10, 9 + o, -1], '#5b616f88', 0.6);
      st(c, [9 + o, -10, 1 + o, -1], '#5b616f88', 0.6);
    }
  }
}

export const SKULL = (c?: any) => {
  c.moveTo(-17, -17);
  c.bezierCurveTo(-18.5, -40, 19, -40, 18, -17);
  c.bezierCurveTo(18.8, 0, 11.5, 9, 0.5, 9);
  c.bezierCurveTo(-10.5, 9, -17.8, 0, -17, -17);
  c.closePath();
};

export function head(e?: any, t?: any, o?: any) {
  let a = dark(t.skin[2], 0.38),
    [n, r, i] = t.skin,
    s = t.cloth,
    f = dark(s, 0.65),
    l = (m?: any, g = 0.9) => st(e, m, dark(s, 0.4) + 'aa', g),
    d = (m?: any, g?: any) => {
      shape(e, () => e.ellipse(m, -13, 3.8, 5.2, g, 0, TAU), rad(e, m, -13, 6, n, r, i), a, 1.1);
      shape(e, () => e.ellipse(m + Math.sign(m) * 0.4, -12.6, 1.7, 2.9, g, 0, TAU), i + '99');
    },
    h = (m?: any, g?: any, x?: any) => {
      for (let M of [-0.45, 0, 0.4]) {
        let v = m + Math.cos(x + M) * 6,
          y = g + Math.sin(x + M) * 6;
        st(e, [m, g, (m + v) / 2 + M * 3, (g + y) / 2, v, y], a, 1.5);
      }
    };
  if (t.gear === 'poof') {
    reseed(12);
    let m = [light(s, 0.55), s, dark(s, 0.42)];
    for (let [g, x, M] of [
      [-18, -21, 9],
      [19, -21, 9],
      [-15, -31, 11],
      [16, -31, 11],
      [0, -36, 12],
    ] as any[])
      blob(e, g, x, M, m);
  }
  if (t.gear === 'cap' && !o.back) {
    shape(
      e,
      () => {
        e.moveTo(-15, -24);
        e.quadraticCurveTo(-26, -24, -25, -18.5);
        e.quadraticCurveTo(-19, -17, -14, -19);
        e.closePath();
      },
      dark(s, 0.3),
      f,
      1.1,
    );
  }
  if (t.gear === 'bandana')
    for (let [m, g] of [
      [-24, -14],
      [-21, -9.5],
    ] as any[])
      shape(
        e,
        () => {
          e.moveTo(-15, -21);
          e.quadraticCurveTo(m - 1, -21, m, g);
          e.quadraticCurveTo(m + 4, g - 3, -14, -17);
          e.closePath();
        },
        lin(e, m, -21, -14, -12, light(s, 0.2), dark(s, 0.2)),
        f,
        0.9,
      );
  d(-17, -0.2);
  d(17.8, 0.2);
  shape(e, () => e.arc(18.6, -8, 1.7, 0, TAU), null, '#e9ecf5', 1);
  shape(e, () => SKULL(e), r, a, 1.4);
  inside(
    e,
    () => SKULL(e),
    () => {
      for (let [m, g, x] of [
        [-11, -25, 3.2],
        [13, -21, 2.4],
        [-6, 2, 2.4],
      ] as any[])
        shape(e, () => e.ellipse(m, g, x, x * 0.75, 0, 0, TAU), i + '55');
      shape(
        e,
        () => {
          e.moveTo(22, -26);
          e.quadraticCurveTo(15, 0, -4, 3.5);
          e.quadraticCurveTo(-13, 5, -20, 1);
          e.lineTo(-20, 12);
          e.lineTo(24, 12);
          e.closePath();
        },
        mix(r, i, 0.5),
      );
      shape(e, () => e.ellipse(-8, -27, 7.5, 4.4, -0.5, 0, TAU), light(r, 0.3));
    },
  );
  if (!o.back) {
    let g = t.key.charCodeAt(t.key.length - 1) % 2 ? 1 : -1;
    if (t.genre === 'black')
      for (let v of [-1, 1]) {
        let y = 1 + v * 7.6;
        shape(
          e,
          () => {
            e.moveTo(y - 8.4, -10.6 - 1);
            e.quadraticCurveTo(y - 5, -10.6 - 9, y + v, -10.6 - 15);
            e.quadraticCurveTo(y + 5, -10.6 - 9, y + 8.4, -10.6 - 1);
            e.quadraticCurveTo(y + 6, -10.6 + 7, y + v * 3.5, -10.6 + 11.5);
            e.quadraticCurveTo(y - 6, -10.6 + 7, y - 8.4, -10.6 - 1);
            e.closePath();
          },
          '#1d1826',
        );
      }
    if (t.wear?.face) {
      facePaint(e, t.wear.face, false);
    }
    for (let v of [-1, 1]) {
      let y = v === g ? 7.3 : 6.1,
        T = 1 + v * 7.6,
        P = -10.6 + (v === g ? 0 : 0.7),
        E = () => e.ellipse(T, P, y, y * 1.02, 0, 0, TAU);
      if (t.genre !== 'black') {
        shape(e, () => e.ellipse(T, P + 1.7, y + 1.5, y + 0.9, 0, 0, TAU), t.genre === 'scene' ? '#2a2030' : mix(r, '#4a2f52', 0.38));
      }
      if (o.blink) {
        shape(e, E, r, a, 1.2);
        st(e, [T - y * 0.85, P + 1, T, P + y * 0.7, T + y * 0.85, P + 1], '#0f130b', 1.8);
        continue;
      }
      shape(e, E, '#fffef2', a, 1.3);
      inside(e, E, () => {
        shape(e, () => e.ellipse(T + 1, P + y * 0.95, y, y * 0.5, 0, 0, TAU), '#dcd9bd');
        let O = t.genre === 'black' ? '#3b3446' : light(r, 0.12);
        shape(
          e,
          () => {
            e.moveTo(T - y - 2, P - y - 3);
            e.lineTo(T + y + 2, P - y - 3);
            e.lineTo(T + y + 2, P - y * (v > 0 ? 0.3 : 0.52));
            e.lineTo(T - y - 2, P - y * (v > 0 ? 0.52 : 0.3));
            e.closePath();
          },
          O,
          a,
          1.1,
        );
      });
      shape(e, E, null, '#0f130b', 1.9);
      shape(e, () => e.ellipse(T - v * 1.2, P + 1.3, 1.75, 1.85, 0, 0, TAU), '#0d0a0c');
      shape(e, () => e.ellipse(T - v * 1.2 - 0.55, P + 0.7, 0.55, 0.55, 0, 0, TAU), '#ffffff');
    }
    for (let v of [-0.2, 2.4]) shape(e, () => e.ellipse(v, -3.9, 0.75, 1.05, v > 1 ? -0.3 : 0.3, 0, TAU), '#0f130b');
    let x =
      t.genre === 'emo' && o.act !== 'sing'
        ? () => {
            e.moveTo(-6, 4.6);
            e.quadraticCurveTo(1, -3, 8.6, 4);
            e.quadraticCurveTo(1.4, 2.6, -6, 4.6);
            e.closePath();
          }
        : o.act === 'sing'
          ? () => {
              e.ellipse(1, 2.6, 6.2, 4.4, 0, 0, TAU);
            }
          : () => {
              e.moveTo(-9.5, -0.9);
              e.quadraticCurveTo(1, 1.6, 11.8, -1.6);
              e.quadraticCurveTo(12.4, 4.6, 6.5, 5.5);
              e.quadraticCurveTo(0, 6.4, -5.5, 5.3);
              e.quadraticCurveTo(-10.4, 4.2, -9.5, -0.9);
              e.closePath();
            };
    shape(e, x, '#4a1420', a, 1.3);
    inside(e, x, () => {
      let v = (y?: any, T?: any, P?: any, E?: any) => shape(e, () => e.rect(y, T, P, E), '#fbf3cc', '#2a1a10', 0.65);
      if (o.act === 'sing') {
        shape(e, () => e.ellipse(1.4, 6.2, 4, 2.4, 0, 0, TAU), '#e0647a');
        v(-3.4, -2.4, 3.8, 3.4);
        v(1.4, -2.4, 3.4, 2.8);
      } else if (t.genre === 'emo') v(1.6, -0.6, 3, 2.6);
      else {
        for (let [y, T, P] of [
          [-8, 4, 3.4],
          [-3.4, 4.2, 4],
          [4.6, 4, 3.6],
        ] as any[])
          v(y, -1.4, T, P);
        for (let [y, T, P] of [
          [-6, 3.6, 2.3],
          [0.9, 4, 3.4],
        ] as any[])
          v(y, 6.2 - P, T, P + 1);
      }
    });
    shape(e, x, null, '#0f130b', 1.7);
    let M = (v?: any, y?: any) => {
      for (let T of [-1, 1]) st(e, [1 + T * 13, -18.4 - v, 1 + T * 3.4, -18.4 + v], '#0f130b', y);
    };
    if (t.genre === 'emo') {
      M(-1.6, 2);
    }
    if (t.genre === 'hard') {
      M(1.8, 3);
    }
    if (t.genre === 'beat') {
      M(1.4, 3.2);
    }
    if (t.genre === 'emo') {
      shape(
        e,
        () => {
          e.moveTo(-11.6, -3.6);
          e.quadraticCurveTo(-14.2, 0.6, -11.6, 1.4);
          e.quadraticCurveTo(-9.2, 0.6, -11.6, -3.6);
          e.closePath();
        },
        '#9be4ff',
        '#2f6f9a',
        0.7,
      );
    }
    if (t.genre === 'scene') {
      shape(e, () => e.arc(7.6, 6.4, 1.1, 0, TAU), '#eef0f8', '#120d18', 0.6);
    }
    if (t.genre === 'nu') {
      poly(
        e,
        [
          [-2.6, 6.6],
          [4.6, 6.6],
          [2.8, 11.4],
          [1, 13.2],
          [-0.8, 11.4],
        ],
        '#2a2028',
        '#120d18',
        0.8,
      );
    }
    if (t.wear?.face) {
      facePaint(e, t.wear.face, true);
    }
  }
  let u = (m?: any) => shape(e, m, lin(e, -12, -38, 13, -20, light(s, 0.35), s, dark(s, 0.35)), f, 1.2),
    b = (m?: any, g?: any, x?: any, M?: any) => {
      st(e, [m, g, x, M], a, 1);
      for (let v of [0.12, 0.4, 0.68, 0.95]) {
        let y = m + (x - m) * v,
          T = g + (M - g) * v;
        st(e, [y - 1.4, T - 1.6, y + 0.6, T + 1.8], a, 0.9);
      }
    };
  if (t.gear === 'hood') {
    shape(
      e,
      () => {
        e.moveTo(-20, 4);
        e.bezierCurveTo(-27, -20, -17, -42, -2, -44);
        e.quadraticCurveTo(8, -50, 15, -44);
        e.quadraticCurveTo(10, -42, 13, -37);
        e.bezierCurveTo(24, -28, 25, -12, 21, 4);
        if (o.back) {
          e.quadraticCurveTo(1, 9, -20, 4);
        } else {
          e.quadraticCurveTo(18, 5, 14.5, 2);
          e.bezierCurveTo(21, -9, 18, -27, 1, -27);
          e.bezierCurveTo(-16, -27, -19, -9, -13, 2);
          e.quadraticCurveTo(-16, 5, -20, 4);
        }
        e.closePath();
      },
      lin(e, -16, -42, 18, 0, light(s, 0.35), s, dark(s, 0.45)),
      f,
      1.3,
    );
    if (o.back) {
      l([0, -40, -4, -22, -2, 3]);
      l([10, -38, 14, -20, 10, 3]);
    } else {
      shape(
        e,
        () => {
          e.moveTo(-13, 2);
          e.bezierCurveTo(-19, -9, -16, -27, 1, -27);
          e.bezierCurveTo(18, -27, 21, -9, 14.5, 2);
        },
        null,
        '#c9f27a',
        1.2,
      );
      l([-17, -26, -8, -37, 3, -38]);
      l([19, -24, 17, -31, 11, -35]);
    }
  } else if (t.gear === 'poof') {
    reseed(8);
    let m = [light(s, 0.6), s, dark(s, 0.34)];
    if (o.back)
      for (let [g, x, M] of [
        [-9, -20, 11],
        [11, -20, 11],
        [1, -15, 11],
        [1, -30, 13],
      ] as any[])
        blob(e, g, x, M, m);
    else {
      for (let [g, x, M] of [
        [-9, -31, 8.5],
        [11, -31, 8.5],
        [1, -33, 10],
      ] as any[])
        blob(e, g, x, M, m);
      shape(
        e,
        () => {
          e.moveTo(-17, -22);
          e.quadraticCurveTo(1, -30, 18, -22);
          e.lineTo(17.6, -18.6);
          e.quadraticCurveTo(1, -26, -16.8, -18.6);
          e.closePath();
        },
        lin(e, -16, 0, 18, 0, '#ff9ad0', '#ff4fa0', '#a81f66'),
        '#5b0d37',
        1,
      );
      for (let g of [-10, -3, 5, 12]) shape(e, () => e.arc(g, -23.6 + (g - 1) ** 2 * 0.012, 0.9, 0, TAU), '#fff6e0');
    }
  } else if (t.gear === 'neat') {
    u(() => {
      e.moveTo(-17.4, -15);
      e.bezierCurveTo(-20, -43, 21, -43, 18.4, -15);
      if (o.back) {
        e.quadraticCurveTo(1, 2, -17.4, -15);
      } else {
        e.lineTo(15.6, -20);
        e.quadraticCurveTo(12, -26.5, 1, -26);
        e.quadraticCurveTo(-7, -25.4, -10, -29);
        e.quadraticCurveTo(-13, -26, -14.8, -19.4);
      }
      e.closePath();
    });
    l([-10, -29, -2, -34, 11, -31]);
    l([-5, -28, 3, -31, 14, -27]);
    if (!o.back) {
      for (let [m, g] of [
        [3.4, '#0f130b'],
        [1.7, '#e8c25a'],
      ] as any[])
        for (let x of [-1, 1]) {
          shape(e, () => e.arc(1 + x * 8.5, -10.4, 8.5, 0, TAU), null, g, m);
          st(e, [1 + x * 17, -11.6, 1 + x * 18.6, -13], g, m);
        }
      for (let m of [-1, 1]) st(e, [1 + m * 8.5 + 2.4, -5, 1 + m * 8.5 + 5.6, -8.6], '#ffffffcc', 1.3);
    }
  } else if (t.gear === 'snap') {
    u(() => {
      e.moveTo(-17, -20);
      e.bezierCurveTo(-19, -44, 20, -44, 18, -20);
      e.quadraticCurveTo(1, -27, -17, -20);
      e.closePath();
    });
    l([1, -38, -8, -34, -11, -24]);
    l([1, -38, 10, -34, 13, -24]);
    oval(e, 1, -38, 1.8, 1.1, s);
    if (!o.back) {
      shape(
        e,
        () => {
          e.moveTo(-18.5, -22.4);
          e.quadraticCurveTo(1, -28.6, 20, -22.4);
          e.lineTo(24.5, -19.4);
          e.quadraticCurveTo(1, -25, -22.5, -19.4);
          e.closePath();
        },
        '#c0281f',
        '#1d0508',
        1.3,
      );
      st(e, [-17, -21.4, 1, -26, 19, -21.4], '#ff8a7a', 0.8);
      oval(e, 12, -22.6, 2.2, 1.1, '#ffd04a', '#6b4a10', 0.5);
      for (let [m, g] of [
        [3.4, '#0d0a12'],
        [1.8, '#ffffff'],
      ] as any[]) {
        st(e, [-3, -34, 5, -28.6], g, m);
        st(e, [5, -34, -3, -28.6], g, m);
      }
    }
  } else if (t.gear === 'buzz') {
    let m = () => {
      e.moveTo(-24, -20);
      e.lineTo(-24, -46);
      e.lineTo(26, -46);
      e.lineTo(26, -20);
      if (o.back) {
        e.quadraticCurveTo(1, -2, -24, -20);
      } else {
        e.lineTo(16, -21);
        e.lineTo(12.5, -26.5);
        e.quadraticCurveTo(1, -28.5, -10.5, -26.5);
        e.lineTo(-15, -21);
      }
      e.closePath();
    };
    inside(
      e,
      () => SKULL(e),
      () => {
        shape(e, m, mix(r, '#241f2c', 0.55));
        reseed(21);
        for (let g = 0; g < 46; g++) {
          let x = rr(-15, 16),
            M = rr(-34, -28);
          shape(e, () => e.arc(x, M, 0.5, 0, TAU), '#1a1620aa');
        }
        shape(e, () => e.ellipse(-7, -31, 6, 2.2, -0.4, 0, TAU), light(r, 0.1) + '55');
      },
    );
    shape(e, () => SKULL(e), null, '#0f130b', 2.3);
  } else if (t.gear === 'scene') {
    let m = [
        [-17, -12],
        [-24, -14],
        [-20, -20],
        [-28, -24],
        [-21, -28],
        [-26, -37],
        [-15, -35],
        [-15, -46],
        [-5, -39],
        [3, -49],
        [7, -40],
        [17, -45],
        [17, -36],
        [28, -36],
        [21, -28],
        [29, -23],
        [20, -20],
        [25, -13],
        [17.6, -13],
      ],
      g = () => {
        m.forEach(([x, M], v) => (v ? e.lineTo(x, M) : e.moveTo(x, M)));
        if (o.back) e.quadraticCurveTo(1, 6, -17, -12);
        else
          for (let [x, M] of [
            [15.6, -20],
            [12, -22],
            [8.5, -19.6],
            [4, -24],
            [-0.5, -21],
            [-6, -27.5],
            [-13.6, -20],
          ] as any[])
            e.lineTo(x, M);
        e.closePath();
      };
    shape(e, g, lin(e, -10, -46, 10, -16, '#4a4258', s, '#120d18'), '#0d0a12', 1.3);
    inside(e, g, () => {
      poly(
        e,
        [
          [-6, -28],
          [3, -49],
          [9, -39],
          [4, -23],
        ],
        '#ff4fa8',
      );
      poly(
        e,
        [
          [10, -20],
          [14, -34],
          [30, -37],
          [20, -27],
          [14, -20],
        ],
        '#4ff0d0',
      );
      poly(
        e,
        [
          [-13, -22],
          [-18, -30],
          [-30, -25],
          [-19, -18],
        ],
        '#ff4fa8',
      );
    });
    shape(e, g, null, '#0d0a12', 1.6);
    if (!o.back) {
      for (let x of [
        [-6, -27.5, -4, -36, -10, -42],
        [4, -24, 6, -33, 12, -40],
        [12, -22, 16, -28, 23, -32],
      ])
        st(e, x, '#0d0a12', 1);
      st(e, [-15, -29, -8, -34], '#0d0a12', 3.2);
      st(e, [-15, -29, -8, -34], '#d8ff4a', 1.7);
    }
  } else if (t.gear === 'flip') {
    u(() => {
      e.moveTo(-17, -20);
      e.bezierCurveTo(-17.5, -41, 18, -41, 18, -20);
      e.quadraticCurveTo(1, -27, -17, -20);
      e.closePath();
    });
    l([1, -36, -8, -32, -11, -23]);
    l([1, -36, 11, -32, 13, -23]);
    if (o.back) {
      shape(e, () => e.ellipse(1, -24, 5.6, 3, 0, Math.PI, TAU), rad(e, 1, -26, 6, n, r), f, 1);
    } else {
      shape(
        e,
        () => {
          e.moveTo(-12, -23.5);
          e.quadraticCurveTo(1, -27.5, 14, -23.5);
          e.quadraticCurveTo(17, -34, 11, -38.5);
          e.quadraticCurveTo(1, -42, -9, -38.5);
          e.quadraticCurveTo(-15, -34, -12, -23.5);
          e.closePath();
        },
        lin(e, 0, -40, 0, -24, '#ffffff', '#e4e8f2', '#aab4cc'),
        f,
        1.2,
      );
      st(e, [-8, -29, -6, -35, -4, -30, -2, -35.5, 0, -30, 2, -36, 4, -30, 6, -35, 8, -29.5, 10, -34], '#d8342f', 1.4);
    }
  } else if (t.gear === 'bald' && t.wear?.hat) hat(e, t.wear.hat, o.back);
  else if (t.gear === 'bald') {
    h(-3, -33.5, -1.9);
    h(5, -34, -1.2);
    if (o.back) {
      b(-6, -22, 6, -20);
    } else {
      b(4, -27, 13, -25);
    }
  } else if (t.gear === 'spikes') {
    let m = [
      [-15.5, -21],
      [-20, -28],
      [-13, -28],
      [-15, -37],
      [-8, -32.5],
      [-6, -42],
      [-1, -34],
      [4, -43],
      [6, -34],
      [13, -39],
      [12, -30],
      [19, -31],
      [16, -22],
    ];
    shape(
      e,
      () => {
        m.forEach(([g, x], M) => (M ? e.lineTo(g, x) : e.moveTo(g, x)));
        if (o.back) {
          e.bezierCurveTo(17, -6, -16, -6, -15.5, -21);
        } else {
          e.lineTo(11, -25.5);
          e.lineTo(8, -23);
          e.lineTo(3.5, -26.5);
          e.lineTo(-1, -23.5);
          e.lineTo(-6, -26.5);
          e.lineTo(-10, -23);
        }
        e.closePath();
      },
      lin(e, -8, -42, 8, -20, light(s, 0.3), s, dark(s, 0.45)),
      f,
      1.2,
    );
    for (let [g, x, M, v] of [
      [-6, -27, -6, -38],
      [3, -28, 4, -39],
      [-11, -26, -13, -34],
      [10, -27, 12, -36],
    ] as any[])
      st(e, [g, x, M, v], light(s, 0.5) + '88', 1);
  } else if (t.gear === 'phones') {
    h(-2, -34, -1.7);
    for (let [m, g] of [
      [5, '#120d18'],
      [3.2, '#3a3442'],
    ] as any[])
      shape(
        e,
        () => {
          e.moveTo(-17.5, -16);
          e.bezierCurveTo(-19, -43, 19.5, -43, 18.3, -16);
        },
        null,
        g,
        m,
      );
    shape(
      e,
      () => {
        e.moveTo(-14, -30);
        e.bezierCurveTo(-8, -37, 4, -37.5, 9, -34.5);
      },
      null,
      '#ffffff66',
      1.1,
    );
    for (let m of [-17.6, 18.2]) {
      shape(e, () => e.ellipse(m, -13, 4.8, 6.8, 0, 0, TAU), rad(e, m, -13, 8, light(s, 0.5), s, dark(s, 0.4)), f, 1.2);
      shape(e, () => e.ellipse(m, -13, 2.4, 3.6, 0, 0, TAU), '#2a2430', '#120d18', 0.7);
    }
  } else if (t.gear === 'bandana') {
    u(() => {
      e.moveTo(-16.6, -18.5);
      e.bezierCurveTo(-17, -40.5, 17.5, -40.5, 17.6, -18.5);
      e.quadraticCurveTo(10, -25.5, 1, -25.2);
      e.quadraticCurveTo(-8, -25, -16.6, -18.5);
      e.closePath();
    });
    for (let [m, g] of [
      [-9, -28],
      [-3, -32],
      [4, -29],
      [10, -30],
      [13.3, -24.5],
      [-13, -23.5],
      [1, -36],
    ] as any[]) {
      shape(e, () => e.arc(m, g, 1.2, 0, TAU), '#fff6e0');
      shape(e, () => e.arc(m, g, 2.2, 0, TAU), null, '#fff6e077', 0.6);
    }
    l([-15, -21, 1, -29, 16, -21]);
    oval(e, -16, -19, 2.7, 2.4, s);
  } else if (t.gear === 'cap') {
    u(() => {
      e.moveTo(-17, -20);
      e.bezierCurveTo(-17.5, -41, 18, -41, 18, -20);
      e.quadraticCurveTo(1, -27, -17, -20);
      e.closePath();
    });
    l([1, -36, -6, -32, -8, -23.5]);
    l([1, -36, 9, -32, 10, -23.5]);
    oval(e, 1, -36, 1.6, 1, s);
    if (o.back) {
      shape(
        e,
        () => {
          e.moveTo(-14, -22);
          e.quadraticCurveTo(1, -12, 16, -22);
          e.quadraticCurveTo(13, -9, 1, -9.5);
          e.quadraticCurveTo(-11, -9, -14, -22);
          e.closePath();
        },
        lin(e, 0, -20, 0, -9, s, dark(s, 0.35)),
        f,
        1.1,
      );
    } else {
      shape(e, () => e.ellipse(1, -24.6, 5.6, 3, 0, Math.PI, TAU), rad(e, 1, -26, 6, n, r), f, 1);
      st(e, [-4.4, -24, 1, -25, 6.4, -24], f, 1.6);
    }
  } else {
    u(() => {
      e.moveTo(-16.5, -24);
      e.bezierCurveTo(-16, -43, 17, -43, 17.5, -24);
      e.closePath();
    });
    for (let m of [-9, -3, 3.5, 10]) l([m, -25, m * 0.85, -32, m * 0.5 + 0.4, -38], 0.8);
    shape(
      e,
      () => {
        e.moveTo(-17.6, -20.5);
        e.quadraticCurveTo(0, -27.5, 18.6, -20.5);
        e.lineTo(18, -26.5);
        e.quadraticCurveTo(0, -33, -17, -26.5);
        e.closePath();
      },
      lin(e, -14, -28, 16, -20, light(s, 0.3), dark(s, 0.1), dark(s, 0.4)),
      f,
      1.1,
    );
    for (let m = -14; m < 18; m += 3.2) {
      let g = -28.6 + (m * m) / 82;
      st(e, [m, g, m + 0.2, g + 4.6], dark(s, 0.5) + '88', 0.8);
    }
    if (!o.back) {
      reseed(4);
      pick(e, 1, -27, 0.3, 0, 0);
    }
  }
}

export const GREENS = [
  ['#86c04a', '#569a37', '#33702c'],
  ['#6aad4c', '#3f8238', '#235a2f'],
  ['#e0b04a', '#b97f2c', '#7d4f1d'],
];

export function blob(c?: any, x?: any, y?: any, r?: any, cols?: any) {
  let n = Math.max(7, Math.round(r / 2.4)),
    o = R() * TAU,
    d = () => {
      for (let i = 0; i <= n; i++) {
        let a = o + (i / n) * TAU,
          b2 = a - TAU / n / 2;
        if (i) {
          c.quadraticCurveTo(x + Math.cos(b2) * r * 1.2, y + Math.sin(b2) * r * 1.04, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.86);
        } else {
          c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.86);
        }
      }
      c.closePath();
    };
  shape(c, d, rad(c, x, y, r * 1.15, ...cols), cols[cols.length - 1], 1);
  inside(c, d, () => {
    for (let i = 0; i < r * 0.55; i++) {
      let a = R() * TAU,
        q = Math.sqrt(R()) * r,
        X = x + Math.cos(a) * q,
        Y = y + Math.sin(a) * q * 0.86,
        up = (Y - y) / r + ((X - x) / r) * 0.5;
      st(c, [X - 2.4, Y - 1, X, Y + 1.6, X, Y + 1.6, X + 2.4, Y - 1], up < -0.15 ? cols[1] : dark(cols[2], 0.25), 1.3);
    }
  });
}

export function trunk(c: C, h: number, w: number, cols = ['#c08a55', '#875429', '#472610']) {
  const d = () => {
    c.moveTo(-w * 1.9, 3);
    c.quadraticCurveTo(-w * 0.9, -2, -w * 0.75, -h * 0.4);
    c.lineTo(-w * 0.8, -h);
    c.lineTo(w * 0.8, -h);
    c.lineTo(w * 0.7, -h * 0.4);
    c.quadraticCurveTo(w, -1, w * 2.1, 4);
    c.quadraticCurveTo(w * 0.7, 2, w * 0.2, 5);
    c.quadraticCurveTo(-w * 0.6, 2, -w * 1.9, 3);
    c.closePath();
  };
  shape(c, d, lin(c, -w, 0, w, 0, ...cols), dark(cols[2], 0.4), 1.2);
  inside(c, d, () => {
    for (let i = 0; i < 6; i++) st(c, [-w + i * w * 0.42, 4, -w + i * w * 0.4 + 2, -h * 0.5, -w + i * w * 0.4, -h], dark(cols[2], 0.4) + '66', 0.9);
  });
}

export function shroom(c: C, x: number, y: number, s: number) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  shadow(c, 9, 4, 0, 1);
  shape(
    c,
    () => {
      c.moveTo(-2.5, 0);
      c.lineTo(-2, -8);
      c.lineTo(2, -8);
      c.lineTo(3, 0);
      c.closePath();
    },
    lin(c, -3, 0, 3, 0, '#fffbe5', '#cdb890'),
    '#6e5a3b',
    0.9,
  );
  shape(
    c,
    () => {
      c.moveTo(-8, -7);
      c.bezierCurveTo(-8, -17, 8, -17, 8, -7);
      c.quadraticCurveTo(0, -4, -8, -7);
    },
    rad(c, 0, -10, 9, '#ff9a83', '#d62f33', '#7c1220'),
    '#5b0d17',
    1,
  );
  for (const [a, b, r] of [
    [-3.5, -10, 1.5],
    [2, -12.5, 1.6],
    [4.5, -8.3, 1.1],
  ])
    shape(c, () => c.ellipse(a, b, r, r * 0.8, 0, 0, TAU), '#fff3d8');
  c.restore();
}

export const LOW_WOODS = [6, 7, 8, 9];

export function woods(e?: any, t?: any) {
  inBold(() => woodsShape(e, t));
}

export function woodsShape(c?: any, kind?: any) {
  reseed(kind * 5 + 2);
  if (kind < 4) {
    shadow(c, 37, 16, 2, 2, 0.55);
    trunk(c, 32, 6.5);
    let G = GREENS[kind === 3 ? 1 : kind],
      D = [G[1], G[2], dark(G[2], 0.35)],
      up = kind === 3 ? 12 : 0;
    for (let [x, y, r] of [
      [-20, -34, 16],
      [21, -35, 16],
      [0, -31, 15],
    ] as any[])
      blob(c, x, y, r, D);
    for (let [x, y, r] of [
      [-16, -50 - up * 0.4, 18],
      [17, -51 - up * 0.4, 17],
      [0, -43, 17],
      [1, -65 - up, 18],
    ] as any[])
      blob(c, x, y, r, G);
    if (up) {
      blob(c, -2, -58, 16, G);
    }
  } else if (kind < 6 || kind === 10) {
    shadow(c, 27, 11, 2, 2, 0.55);
    let cols = ['#a98d98', '#6b5061', '#33222f'];
    c.save();
    if (kind === 5) {
      c.scale(-1, 1);
    }
    let b2 = (p?: any, w?: any) => {
      st(c, p, '#140c12', w + 3.4);
      st(c, p, '#75596a', w);
      st(
        c,
        p.map((v: any, i: any) => (i % 2 ? v : v - w * 0.22)),
        '#a98d98',
        w * 0.32,
      );
    };
    trunk(c, 37, 6.5, cols);
    b2([3, -33, 18, -44, 24, -64], 5);
    b2([20, -52, 30, -54, 34, -62], 2.4);
    b2([-3, -32, -18, -42, -27, -58], 5);
    b2([-17, -45, -27, -44, -34, -48], 2.4);
    b2([-24, -54, -24, -62, -19, -70], 2);
    b2([0, -30, 4, -52, -2, -72], 7);
    b2([1, -56, 8, -62, 9, -72], 2);
    if (kind === 4) {
      shape(c, () => c.ellipse(0, -20, 3.8, 5.2, 0, 0, TAU), '#1b1019', '#33222f', 1.2);
      for (let x of [-1.3, 1.5]) shape(c, () => c.ellipse(x, -21, 0.9, 1.1, 0, 0, TAU), '#ffd84d');
      st(c, [27, -55, 24, -46, 23, -40], '#eee', 1);
      st(c, [28, -55, 31, -46, 30, -37], '#eee', 1);
      for (let [x, y] of [
        [22, -37],
        [30, -34],
      ] as any[]) {
        shape(
          c,
          () => {
            c.moveTo(x - 3, y - 5);
            c.lineTo(x + 1, y - 5);
            c.quadraticCurveTo(x + 2, y - 1, x + 7, y);
            c.lineTo(x + 7, y + 2);
            c.lineTo(x - 3, y + 2);
            c.closePath();
          },
          lin(c, x, y - 5, x, y + 2, '#ff7a6b', '#c22a33'),
          '#571018',
          1,
        );
        st(c, [x - 3, y + 2, x + 7, y + 2], '#fff', 1.6);
      }
    } else if (kind === 5) {
      c.save();
      c.translate(-13, 1);
      c.rotate(0.2);
      poly(
        c,
        [
          [-1.6, -14],
          [-1.4, -36],
          [1.4, -36],
          [1.6, -14],
        ],
        '#5a3420',
      );
      poly(
        c,
        [
          [-2.4, -36],
          [-3, -43],
          [3.4, -44],
          [2.4, -36],
        ],
        '#d8904a',
      );
      shape(
        c,
        () => {
          c.moveTo(-3, -17);
          c.bezierCurveTo(-9, -20, -9, -10, -7, -9);
          c.bezierCurveTo(-13, -4, -9, 4, 0, 3.5);
          c.bezierCurveTo(9, 4, 13, -4, 7, -9);
          c.bezierCurveTo(9, -11, 9, -20, 3, -15);
          c.closePath();
        },
        rad(c, 0, -6, 13, '#ffd873', '#e0532f', '#5b1310'),
        '#2c0a08',
        1.1,
      );
      poly(
        c,
        [
          [-3, -12],
          [3, -12],
          [3, -10],
          [-3, -10],
        ],
        '#f3efe2',
        INK,
        0.5,
      );
      poly(
        c,
        [
          [-3, -6],
          [3, -6],
          [3, -4],
          [-3, -4],
        ],
        '#f3efe2',
        INK,
        0.5,
      );
      for (let x of [-0.8, 0, 0.8]) st(c, [x, -2, x, -37], '#e6e9f2aa', 0.35);
      c.restore();
    }
    c.restore();
    tuft(c, 10, 5, 0.7);
  } else if (kind < 8) {
    shadow(c, 23, 9, 0, 2, 0.5);
    let G = GREENS[kind - 6];
    blob(c, -10, -8, 11, G);
    blob(c, 10, -8, 11, G);
    blob(c, 0, -14, 13, G);
    if (kind === 7)
      for (let [x, y, n] of [
        [-9, -10, 3],
        [3, -17, 0],
        [10, -7, 3],
        [-2, -6, 0],
      ] as any[])
        flower(c, x, y, n);
  } else if (kind === 8) {
    shadow(c, 18, 8);
    shape(
      c,
      () => {
        c.moveTo(-10, 2);
        c.lineTo(-8, -10);
        c.lineTo(8, -10);
        c.lineTo(11, 3);
        c.quadraticCurveTo(0, 7, -10, 2);
      },
      lin(c, -9, 0, 9, 0, '#b88452', '#7c4c26', '#472610'),
      '#33190a',
      1.1,
    );
    oval(c, 0, -10, 8.3, 4, '#e8bd80', '#5d3818', 1);
    for (let r of [5.5, 2.8]) shape(c, () => c.ellipse(0, -10, r, r * 0.48, 0, 0, TAU), null, '#a8733e', 0.8);
    tuft(c, -13, 5, 0.8);
    shroom(c, 14, 5, 0.55);
  } else {
    tuft(c, -8, 5, 0.7);
    shroom(c, 0, 0, 1);
    shroom(c, 10, 4, 0.65);
    shroom(c, -7, 5, 0.45);
  }
}

export function coin(e?: any, t?: any) {
  inBold(() => coinShape(e, t));
}

export function coinShape(c?: any, r?: any) {
  reseed(2);
  shape(c, () => c.arc(0, 0, r, 0, TAU), lin(c, -r, -r, r, r, '#fff6b0', '#f2b92e', '#a8690f'), '#5d360a', r * 0.1);
  shape(c, () => c.arc(0, 0, r * 0.76, 0, TAU), rad(c, 0, 0, r * 0.8, '#ffe57a', '#e8a922'), '#a8690f', r * 0.07);
  pick(c, 0, 0, r / 17, 0, 0);
}
