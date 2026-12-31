import { junkPile, portalShape, tourBus, underDeco, venueShape } from './moreart';
import { statueIcon, studio } from './lateart';
import {
  CHROME,
  INK,
  P,
  ampBox,
  blob,
  box,
  dark,
  deco,
  glow,
  hornsHand,
  inBold,
  inside,
  leaf,
  lin,
  onLeft,
  onRight,
  oval,
  pick,
  poly,
  rad,
  reseed,
  rr,
  shadow,
  shape,
  skirt,
  st,
  stem,
  tube,
} from './art';


export const TURN = Math.PI * 2;

export function seasonCrop(e?: any, t?: any, o?: any, a?: any) {
  if (t === 'bell') {
    skirt(e, o ? 1 : 0.8);
    for (let [n, r, i] of (o
      ? [
          [-15, -20, -0.25],
          [15, -22, 0.25],
          [0, -36, 0],
        ]
      : [
          [-9, -12, -0.2],
          [9, -13, 0.2],
        ]) as any[]) {
      stem(e, [0, 0, n * 0.6, r * 0.5, n, r]);
      if (a) {
        glow(e, n, r, 22, '#ffd84d');
      }
      e.save();
      e.translate(n, r);
      e.rotate(i);
      let s = o ? 1 : 0.6;
      e.scale(s, s);
      let f = a ? ['#fff3a8', '#ffc928', '#b0760f'] : ['#dff6ff', '#7fc4e8', '#3a7cae'];
      tube(
        e,
        () => {
          e.moveTo(-4, -9);
          e.quadraticCurveTo(0, -16, 4, -9);
        },
        a ? '#e8a922' : '#8fa4bd',
        2,
      );
      oval(e, 0, 9, 2.6, 2.6, '#3a3444');
      poly(
        e,
        [
          [-6, -10],
          [6, -10],
          [10, 8],
          [-10, 8],
        ],
        lin(e, -9, 0, 9, 0, ...f),
        a ? '#6b420e' : '#1d4568',
        1.2,
      );
      st(e, [-8.6, 3, 8.6, 3], a ? '#8a5a14' : '#ffffff', 1.4);
      st(e, [-3.4, -7, -5, 2], '#ffffffcc', 1.5);
      if (!a && o)
        for (let [l, d] of [
          [-7, 5],
          [-2, 8],
          [4, 6],
        ] as any[])
          poly(
            e,
            [
              [l - 1.6, 8],
              [l + 1.6, 8],
              [l, 8 + d],
            ],
            '#e8faff',
            '#3a7cae',
            0.7,
          );
      e.restore();
    }
    leaf(e, -4, 4, 15, Math.PI + 0.1);
    leaf(e, 4, 5, 15, 0.1);
    return true;
  }
  if (t === 'pumpkin') {
    skirt(e, o ? 0.9 : 0.7);
    let n = o ? 1 : 0.55,
      r = a ? ['#ffffff', '#dfe9f4', '#93a4bd'] : ['#ffb84a', '#f07f1f', '#a8440c'],
      i = a ? '#3a4a66' : '#4d1c06';
    if (a) {
      glow(e, 0, -16, 34, '#bfe0ff');
    }
    e.save();
    e.translate(0, 2);
    e.scale(n, n);
    for (let [s, f] of [
      [-13, 11],
      [13, 11],
      [-6, 13],
      [6, 13],
      [0, 13],
    ] as any[])
      shape(e, () => e.ellipse(s, -15, f, 17, 0, 0, TURN), lin(e, s - f, -30, s + f, 0, ...r), i, 1.2);
    tube(
      e,
      () => {
        e.moveTo(0, -31);
        e.quadraticCurveTo(1, -38, 7, -40);
      },
      '#5da52f',
      3.4,
    );
    if (o) {
      for (let f = 0; f < 4; f++) oval(e, -10 + f * 6.6, -26, 2, 2, '#2c2430', '#0d0912', 0.7);
      let s = a ? '#5fe6ff' : '#ffe45c';
      poly(
        e,
        [
          [-13, -15],
          [-5, -13],
          [-8, -21],
        ],
        s,
        i,
        1,
      );
      poly(
        e,
        [
          [13, -15],
          [5, -13],
          [8, -21],
        ],
        s,
        i,
        1,
      );
      poly(
        e,
        [
          [-14, -9],
          [-8, -7],
          [-5, -10],
          [-1, -6.5],
          [3, -10],
          [7, -7],
          [14, -9],
          [8, -1],
          [-8, -1],
        ],
        s,
        i,
        1.1,
      );
    }
    e.restore();
    leaf(e, -6, 5, 15, Math.PI + 0.1);
    leaf(e, 6, 5, 15, 0.1);
    return true;
  }
  if (t === 'keys') {
    skirt(e, o ? 0.95 : 0.75);
    let n = o ? 5 : 3;
    if (a) {
      glow(e, 0, -30, 34, '#ff5d4a');
    }
    for (let l = 0; l < n; l++) {
      st(e, [-3, -4 - l * 8, 3, -4 - l * 8], INK, 7);
      st(e, [-3, -4 - l * 8, 3, -4 - l * 8], a ? '#ff8a7a' : '#f3ecd8', 4.4);
    }
    let r = o ? 50 : 30,
      i = o ? 21 : 12,
      s = a ? '#ffd8d0' : '#fffbe8';
    poly(
      e,
      [
        [-i, -r],
        [i, -r],
        [i, -r + 22],
        [-i, -r + 22],
      ],
      s,
      INK,
      1.2,
    );
    let f = o ? 7 : 4;
    for (let l = 1; l < f; l++) st(e, [-i + (l * 2 * i) / f, -r, -i + (l * 2 * i) / f, -r + 22], INK, 1);
    for (let l = 1; l < f; l++) {
      if (l % 3) {
        poly(
          e,
          [
            [-i + (l * 2 * i) / f - 1.7, -r],
            [-i + (l * 2 * i) / f + 1.7, -r],
            [-i + (l * 2 * i) / f + 1.7, -r + 13],
            [-i + (l * 2 * i) / f - 1.7, -r + 13],
          ],
          a ? '#8e0d12' : '#241a2e',
          INK,
          0.7,
        );
      }
    }
    if (o)
      for (let l of [-1, 1]) {
        oval(e, l * i, -r, 3.6, 3.4, s, INK, 1);
        oval(e, l * i, -r + 22, 3.6, 3.4, s, INK, 1);
      }
    leaf(e, -5, 4, 15, Math.PI + 0.15);
    leaf(e, 5, 5, 15, 0.1);
    return true;
  }
  return false;
}

export const SEASON_GLOW: Record<string, any> = { bell: '#9fd8f4', pumpkin: '#f0953a', keys: '#fffbe8', tube: '#ffcf8a', pepper: '#ffe9b0', ember: '#ff7a2a', bone: '#fff6e0', soul: '#7ff0dc', hell: '#ff4a2a', amptree: '#c9a25a' };

export const CREAM = '#fff6e0';

export function gableRoof(e?: any, t?: any, o?: any, a?: any, n?: any, r?: any, i?: any, s?: any, f = 0.1) {
  let l = (a + n) / 2;
  poly(e, [P(o, n, r), P(o, a, r), P(o, l, r + i)], dark(s, 0.2));
  let d = [P(t - f, n + f, r - 3), P(o + f, n + f, r - 3), P(o + f, l, r + i), P(t - f, l, r + i)];
  poly(e, d, s);
  for (let h of [0.25, 0.5, 0.75]) st(e, [...P(t - f, n + f + (l - n - f) * h, r - 3 + (i + 3) * h), ...P(o + f, n + f + (l - n - f) * h, r - 3 + (i + 3) * h)], dark(s, 0.4), 1.1);
  for (let [h, u] of [
    [4.6, '#1d0f07'],
    [2.3, CREAM],
  ] as any[]) {
    st(e, [...P(o + f, n + f, r - 4), ...P(o + f, l, r + i - 1), ...P(o + f, l, r + i - 1), ...P(o + f, a - f, r - 4)], u, h);
    st(e, [...P(t - f, n + f, r - 4), ...P(o + f, n + f, r - 4)], u, h);
  }
}

export function barn(e?: any, t?: any) {
  shadow(e, 92, 44, 0, 4);
  let o = [0.74, 0.88, 1][t - 1],
    a = -1.3 * o,
    n = (t > 1 ? 1 : 1.3) * o,
    r = -0.8 * o,
    i = 0.8 * o,
    s = [36, 46, 56][t - 1];
  if (t > 1) {
    let [d, h] = P(1.12, -0.45, 0),
      u = s + 26;
    shape(
      e,
      () => {
        e.moveTo(d - 15, h);
        e.lineTo(d - 15, h - u);
        e.lineTo(d + 15, h - u);
        e.lineTo(d + 15, h);
        e.quadraticCurveTo(d, h + 9, d - 15, h);
        e.closePath();
      },
      lin(e, d - 15, 0, d + 15, 0, '#f4f6fb', '#b9c0d0', '#767e92'),
      INK,
      1.2,
    );
    for (let b = 1; b < 6; b++)
      shape(
        e,
        () => {
          e.moveTo(d - 15, h - (b * u) / 6);
          e.quadraticCurveTo(d, h - (b * u) / 6 + 8, d + 15, h - (b * u) / 6);
        },
        null,
        '#5b616f',
        1.2,
      );
    shape(
      e,
      () => {
        e.moveTo(d - 16, h - u);
        e.bezierCurveTo(d - 14, h - u - 22, d + 14, h - u - 22, d + 16, h - u);
        e.quadraticCurveTo(d, h - u + 8, d - 16, h - u);
      },
      lin(e, d - 14, 0, d + 14, 0, '#ff8a78', '#d8342f', '#7c1220'),
      INK,
      1.2,
    );
  }
  box(e, a, r, n - a, i - r, 0, s, ['#e8554a', '#cf3a30', '#93231f']);
  let f = (n - a) * 32,
    l = (i - r) * 32;
  onLeft(e, a, i, 0, () => {
    for (let b = 6; b < f; b += 6) st(e, [b, -1, b, -s + 1], '#8e1f1b', 1);
    let d = f * 0.3,
      h = f * 0.4,
      u = s * 0.72;
    poly(
      e,
      [
        [d, 0],
        [d + h, 0],
        [d + h, -u],
        [d, -u],
      ],
      '#a82a22',
      CREAM,
      2.4,
    );
    st(e, [d + h / 2, 0, d + h / 2, -u], CREAM, 2);
    for (let b of [0, 1]) {
      let m = d + (b * h) / 2 + 2,
        g = m + h / 2 - 4;
      st(e, [m, -2, g, -u + 2], CREAM, 1.8);
      st(e, [g, -2, m, -u + 2], CREAM, 1.8);
    }
    if (t > 1)
      for (let b of [f * 0.08, f * 0.78]) {
        poly(
          e,
          [
            [b, -s * 0.4],
            [b + 9, -s * 0.4],
            [b + 9, -s * 0.7],
            [b, -s * 0.7],
          ],
          '#ffd86a',
          CREAM,
          1.6,
        );
        st(e, [b + 4.5, -s * 0.4, b + 4.5, -s * 0.7], CREAM, 1.2);
      }
    for (let b of [1.2, f - 1.2]) st(e, [b, 0, b, -s], CREAM, 2.2);
  });
  onRight(e, n, i, 0, () => {
    for (let d = 6; d < l; d += 6) st(e, [d, -1, d, -s + 1], '#6b1512', 1);
    st(e, [l - 1.2, 0, l - 1.2, -s], CREAM, 2);
  });
  gableRoof(e, a, n, r, i, s, 26 + t * 5, '#6b5a66');
  onRight(e, n + 0.01, (r + i) / 2 + 0.16, s, () => {
    poly(
      e,
      [
        [0, -3],
        [10, -3],
        [10, -14],
        [0, -14],
      ],
      '#ffd86a',
      CREAM,
      1.8,
    );
  });
  {
    let [d, h] = P(a + 0.25, i + 0.22, 0);
    for (let [u, b] of [
      [0, 0],
      [9, 4],
      [4, -7],
    ] as any[]) {
      oval(e, d + u, h + b - 6, 8, 6.5, '#f0c84a', '#6b4a10', 1.1);
      oval(e, d + u, h + b - 6, 4, 3, null, '#b0831f', 1);
    }
  }
  if (t > 2) {
    let [d, h] = P(0, (r + i) / 2, s + 41);
    tube(
      e,
      () => {
        e.moveTo(d, h);
        e.lineTo(d, h - 17);
      },
      '#3a3444',
      1.8,
    );
    hornsHand(e, d, h - 10, 0.75, false);
  }
}

export function garage(e?: any, t?: any) {
  shadow(e, 64, 31, 0, 4);
  let o = [0.8, 0.92, 0.96][t - 1],
    a = [38, 44, 50][t - 1];
  box(e, -o, -o, 2 * o, 1.55 * o, 0, a, ['#7d8aa0', '#93a4bd', '#5f6d86']);
  let n = 0.55 * o,
    r = 2 * o * 32;
  onLeft(e, -o, n, 0, () => {
    poly(
      e,
      [
        [6, 0],
        [r - 6, 0],
        [r - 6, -a + 9],
        [6, -a + 9],
      ],
      '#241f2c',
      '#f4f0e2',
      2.6,
    );
    inside(
      e,
      () => e.rect(7, -a + 10, r - 14, a - 10),
      () => {
        for (let s = 0; s < 4; s++) shape(e, () => e.arc(r * (0.2 + s * 0.2), -a + 9, 16, 0, TURN), '#ffd98a22');
      },
    );
    for (let s = 0; s < 3; s++) st(e, [7, -a + 12 + s * 2.6, r - 7, -a + 12 + s * 2.6], '#cfd5e2', 1.2);
    if (t > 1) {
      e.save();
      e.translate(r - 14, -16);
      e.rotate(0.08);
      poly(
        e,
        [
          [-4, -6],
          [4, -6],
          [4, 6],
          [-4, 6],
        ],
        '#ff8ac0',
        INK,
        0.9,
      );
      st(e, [-2, -2, 2, -2], INK, 1);
      e.restore();
    }
  });
  {
    let s = P(-0.12, 0.3, 0);
    e.save();
    e.translate(s[0], s[1]);
    e.scale(0.68, 0.68);
    deco(e, 'drums');
    e.restore();
  }
  ampBox(e, -0.74, 0.28, 0.34, 0.3, 0, 18);
  if (t > 1) {
    ampBox(e, 0.4, 0.4, 0.46, 0.34, 0, 24);
    ampBox(e, 0.4, 0.4, 0.46, 0.34, 24, 14);
  }
  onRight(e, o, n, 0, () => {
    let s = 1.55 * o * 32;
    poly(
      e,
      [
        [s * 0.3, -14],
        [s * 0.7, -14],
        [s * 0.7, -a + 9],
        [s * 0.3, -a + 9],
      ],
      '#ffd86a',
      '#f4f0e2',
      2,
    );
    st(e, [s * 0.5, -14, s * 0.5, -a + 9], '#f4f0e2', 1.5);
  });
  let i = [P(-o - 0.06, n + 0.1, a), P(o + 0.06, n + 0.1, a), P(o + 0.06, -o - 0.06, a), P(-o - 0.06, -o - 0.06, a)];
  poly(e, i, '#4a5568');
  for (let s of [-0.4, 0, 0.3]) st(e, [...P(-o, s * o, a), ...P(o, s * o, a)], '#333c4c', 1);
  for (let [s, f] of [
    [5, '#1d0f07'],
    [2.6, '#f4f0e2'],
  ] as any[])
    st(e, [...P(-o - 0.06, n + 0.1, a), ...P(o + 0.06, n + 0.1, a), ...P(o + 0.06, n + 0.1, a), ...P(o + 0.06, -o - 0.06, a)].slice(0, 4), f, s);
  if (t > 2)
    onLeft(e, -0.62, n + 0.1, a + 4, () => {
      poly(
        e,
        [
          [0, 0],
          [40, 0],
          [40, -18],
          [0, -18],
        ],
        '#1b1428',
        INK,
        1.4,
      );
      for (let [s, f] of [
        ['#ff4fa066', 5],
        ['#ff8ac8', 2],
      ] as any[]) {
        st(e, [6, -14, 6, -4, 6, -4, 11, -4], s, f);
        shape(e, () => e.ellipse(16, -9, 3, 5, 0, 0, TURN), null, s, f);
        st(e, [22, -14, 22, -6, 27, -6, 27, -14], s, f);
        st(e, [32, -14, 32, -4, 36, -9, 32, -14], s, f);
      }
    });
  else {
    let [s, f] = P(0.5, -0.4, a);
    tube(
      e,
      () => {
        e.moveTo(s, f);
        e.lineTo(s, f - 14);
      },
      '#8b92a5',
      1.6,
    );
    st(e, [s - 6, f - 14, s + 6, f - 10], '#3a3f4d', 1.6);
  }
}

export function merchStand(e?: any, t?: any) {
  shadow(e, 48, 23, 2, 3);
  let o = [40, 48, 54][t - 1];
  for (let r of [-0.86, 0.86]) {
    let [i, s] = P(r, -0.34, 0);
    tube(
      e,
      () => {
        e.moveTo(i, s);
        e.lineTo(i, s - o - 5);
      },
      '#b0743b',
      3,
    );
  }
  let a = (r?: any, i?: any, s?: any, f?: any, l?: any) => {
    let [d, h] = P(r, i, s);
    e.save();
    e.translate(d, h);
    e.transform(1, 0.5, 0, 1, 0, 0);
    poly(
      e,
      [
        [-4, 0],
        [4, 0],
        [9, 4],
        [6.5, 8],
        [5, 6.6],
        [5, 17],
        [-5, 17],
        [-5, 6.6],
        [-6.5, 8],
        [-9, 4],
      ],
      f,
      INK,
      1,
    );
    if (l % 2) {
      pick(e, 0, 9, 0.28, 0, l % 5);
    } else {
      st(e, [-2.6, 7, -1, 11, 0, 7, 1, 11, 2.6, 7], '#fff6e0', 1.2);
    }
    e.restore();
  };
  st(e, [...P(-0.86, -0.34, o - 6), ...P(0.86, -0.34, o - 6)], '#3a3444', 1.6);
  ['#2b2533', '#c0281f', '#2f6fd0', '#2b2533', '#3f9a50'].slice(0, 2 + t).forEach((r, i) => a(-0.64 + i * [0.62, 0.42, 0.32][t - 1], -0.34, o - 6, r, i));
  box(e, -0.92, 0.02, 1.84, 0.4, 0, 17, ['#d9a262', '#8a5230', '#6b3c20']);
  onLeft(e, -0.92, 0.42, 0, () => {
    poly(
      e,
      [
        [14, -3],
        [46, -3],
        [46, -14],
        [14, -14],
      ],
      '#1b1428',
      INK,
      1,
    );
    let r = (...i: any) => {
      for (let s = 0; s + 3 < i.length; s += 2) st(e, [i[s], i[s + 1], i[s + 2], i[s + 3]], '#ffd04a', 1.5);
    };
    r(17, -12, 23, -12);
    r(20, -12, 20, -5);
    for (let i of [25.5, 32]) {
      r(i + 4, -12, i, -12, i, -5, i + 4, -5);
      r(i, -8.5, i + 3.4, -8.5);
    }
    r(43, -12, 38.6, -12, 38.6, -8.6, 43, -8.6, 43, -5, 38.4, -5);
  });
  for (let [r, i] of [
    [-0.7, '#e8443f'],
    [-0.5, '#ffd04a'],
    [0.5, '#46d0b8'],
  ] as any[]) {
    let [s, f] = P(r, 0.22, 17);
    poly(
      e,
      [
        [s - 6, f],
        [s + 1, f + 3],
        [s + 6, f],
        [s - 1, f - 3],
      ],
      i,
      INK,
      0.9,
    );
  }
  {
    let [r, i] = P(0.02, 0.2, 17);
    oval(e, r, i - 1, 8, 4, '#2b2533', INK, 1);
    oval(e, r, i - 1.4, 2.6, 1.3, '#e8443f', INK, 0.6);
  }
  for (let r of [-0.92, 0.92]) {
    let [i, s] = P(r, 0.42, 0);
    tube(
      e,
      () => {
        e.moveTo(i, s);
        e.lineTo(i, s - o + 6);
      },
      '#d9a262',
      2.6,
    );
  }
  let n = 8;
  for (let r = 0; r < n; r++) {
    let i = -1 + (r * 2) / n,
      s = i + 2 / n;
    poly(e, [P(i, -0.42, o + 7), P(s, -0.42, o + 7), P(s, 0.52, o - 5), P(i, 0.52, o - 5)], r % 2 ? '#fff6e0' : ['#e8443f', '#3f7fd0', '#8a45c8'][t - 1], INK, 1.1);
    let [f, l] = P((i + s) / 2, 0.52, o - 5);
    shape(e, () => e.arc(f, l, 5.2, 0.35, Math.PI + 0.35), r % 2 ? '#fff6e0' : ['#e8443f', '#3f7fd0', '#8a45c8'][t - 1], INK, 1);
  }
  if (t > 2) {
    let [r, i] = P(0, 0, o + 7);
    shape(e, () => e.arc(r, i - 12, 12, 0, TURN), '#2b2338', INK, 1.4);
    pick(e, r, i - 11, 0.85, 0, 4);
  }
}

export function building(e?: any, t?: any) {
  let o = Number(t.at(-1)) || 1,
    a = t.replace(/\d$/, '');
  reseed(a.length * 19 + a.charCodeAt(0));
  if (a === 'barn') barn(e, o);
  else if (a === 'garage') garage(e, o);
  else if (a === 'merch') merchStand(e, o);
  else if (a === 'studio') studio(e, o);
  else if (a === 'bus') tourBus(e, o);
  else if (a === 'venue') venueShape(e, o);
  else if (a === 'portal') portalShape(e);
  else if (a === 'junk') junkPile(e, Math.max(0, o - 1));
  else if (underDeco(e, a)) return;
  else if (a === 'statue') statueIcon(e);
  else if (a === 'boot') {
    shadow(e, 24, 11);
    shape(
      e,
      () => {
        e.moveTo(-11, -46);
        e.quadraticCurveTo(-3, -40, 0, -44);
        e.quadraticCurveTo(3, -40, 9, -46);
        e.lineTo(8, -20);
        e.quadraticCurveTo(20, -14, 26, -6);
        e.lineTo(25, 0);
        e.lineTo(0, 0);
        e.lineTo(-3, -5);
        e.lineTo(-3, 3);
        e.lineTo(-13, 3);
        e.lineTo(-12, -14);
        e.closePath();
      },
      lin(e, -12, 0, 22, 0, '#d98a4a', '#a85a28', '#6b3414'),
      '#33180a',
      1.3,
    );
    st(e, [-3, 1, 0, 1.4, 25, 1.4], '#33180a', 2.4);
    for (let r of [-36, -29]) st(e, [-8, r, -1, r + 7, 6, r], '#ffd98a', 1.5);
    st(e, [-1, -22, 6, -16, 18, -9], '#ffd98a', 1.5);
    poly(
      e,
      [
        [-1, -35],
        [1, -31],
        [5, -31],
        [2, -28],
        [3, -24],
        [-1, -26],
        [-5, -24],
        [-4, -28],
        [-7, -31],
        [-3, -31],
      ],
      '#ffd04a',
      '#6b420e',
      0.9,
    );
  } else if (a === 'calavera') {
    shadow(e, 22, 10);
    shape(
      e,
      () => {
        e.moveTo(-19, -26);
        e.bezierCurveTo(-20, -52, 20, -52, 19, -26);
        e.quadraticCurveTo(19, -15, 12, -13);
        e.lineTo(11, -1);
        e.lineTo(-11, -1);
        e.lineTo(-12, -13);
        e.quadraticCurveTo(-19, -15, -19, -26);
        e.closePath();
      },
      rad(e, 0, -28, 24, '#ffffff', '#f6f0e2', '#c9bda4'),
      INK,
      1.4,
    );
    for (let r of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        let s = (i / 9) * TURN;
        oval(e, r * 8.4 + Math.cos(s) * 6.8, -25 + Math.sin(s) * 6.8, 2.1, 2.1, i % 2 ? '#ff5db0' : '#ffb84a', INK, 0.6);
      }
      oval(e, r * 8.4, -25, 5.4, 5.4, '#241a2e');
      oval(e, r * 8.4, -25, 1.6, 1.6, '#5fe6ff', null);
      st(e, [r * 15, -14, r * 18, -18, r * 15, -21], '#2fa49a', 1.6);
    }
    poly(
      e,
      [
        [0, -19],
        [-3, -13.6],
        [0, -14.8],
        [3, -13.6],
      ],
      '#241a2e',
      null,
    );
    st(e, [-9, -7, 9, -7], INK, 1.3);
    for (let r = -8; r < 9; r += 4) st(e, [r, -10, r, -4], INK, 1.2);
    for (let [r, i] of [
      [5, '#e8443f'],
      [2.4, '#ffd04a'],
    ] as any[])
      shape(
        e,
        () => {
          for (let s = 0; s < 5; s++) {
            let f = (s / 5) * TURN - 1.57;
            e.moveTo(0, -41);
            e.ellipse(Math.cos(f) * r, -41 + Math.sin(f) * r, r * 0.8, r * 0.8, 0, 0, TURN);
          }
        },
        i,
        INK,
        0.8,
      );
    st(e, [-14, -36, -9, -41, -6, -38], '#8a45c8', 1.6);
    st(e, [14, -36, 9, -41, 6, -38], '#8a45c8', 1.6);
  } else if (a === 'booth') {
    shadow(e, 23, 11);
    box(e, -0.32, -0.32, 0.64, 0.64, 0, 62, ['#f26a50', '#d8342f', '#96242a']);
    let n = () => {
      poly(
        e,
        [
          [3, -6],
          [17.4, -6],
          [17.4, -48],
          [3, -48],
        ],
        '#a9dcec',
        '#7c1220',
        1.2,
      );
      for (let r = 13; r < 48; r += 8.4) st(e, [3, -r, 17.4, -r], '#d8342f', 1.6);
      for (let r of [7.6, 12.8]) st(e, [r, -6, r, -48], '#d8342f', 1.6);
      poly(
        e,
        [
          [2.4, -52],
          [18, -52],
          [18, -58],
          [2.4, -58],
        ],
        '#fff6e0',
        '#7c1220',
        0.9,
      );
    };
    onLeft(e, -0.32, 0.32, 0, () => {
      n();
      st(e, [5, -55, 15.5, -55], '#241a2e', 1.8);
    });
    onRight(e, 0.32, 0.32, 0, n);
    box(e, -0.36, -0.36, 0.72, 0.72, 62, 4, ['#ff8a70', '#d8342f', '#96242a']);
    hornsHand(e, 0, -66, 0.6, false);
  } else if (a === 'bear') {
    shadow(e, 21, 10);
    box(e, -0.36, -0.36, 0.72, 0.72, 0, 6, ['#8b92a5', '#6b7080', '#4a4f5c']);
    let n = ['#c08a55', '#8a5429', '#54300f'],
      r = '#241206';
    for (let i of [-1, 1]) {
      shape(e, () => e.ellipse(i * 7, -9, 6, 8, 0, 0, TURN), rad(e, i * 7, -10, 9, ...n), r, 1.2);
      let s = [i * 9, -30, i * 21, -32, i * 22, -46];
      st(e, s, r, 10);
      st(e, s, n[1], 7);
      oval(e, i * 22, -47, 4.8, 4.6, n[1], r, 1.2);
    }
    shape(e, () => e.ellipse(0, -23, 13, 15, 0, 0, TURN), rad(e, 0, -24, 16, ...n), r, 1.3);
    oval(e, 0, -20, 7.6, 9.4, '#dcb07c', null);
    for (let i of [-1, 1]) oval(e, i * 9, -54, 4, 4, n[1], r, 1.2);
    shape(e, () => e.ellipse(0, -45, 12.4, 11, 0, 0, TURN), rad(e, 0, -46, 13, ...n), r, 1.3);
    oval(e, 0, -41, 5.6, 4.4, '#dcb07c', r, 1);
    oval(e, 0, -43, 2.2, 1.6, '#17101a', null);
    poly(
      e,
      [
        [-11, -51],
        [11, -51],
        [9.4, -45],
        [2.4, -45],
        [0, -48],
        [-2.4, -45],
        [-9.4, -45],
      ],
      '#17121d',
      INK,
      1,
    );
    st(e, [-8, -49.6, -5, -47], '#ffffff', 1.2);
    st(e, [-3, -38.6, 0, -37, 3, -38.6], r, 1.2);
    st(e, [-8, -34, 0, -27, 8, -34], '#ffd04a', 2);
    pick(e, 0, -25, 0.4, 0, 0);
  } else if (a === 'ice') {
    shadow(e, 24, 11);
    let n = () => {
      e.moveTo(-18, 2);
      e.lineTo(-20, -30);
      e.lineTo(-11, -49);
      e.lineTo(4, -55);
      e.lineTo(17, -44);
      e.lineTo(20, -18);
      e.lineTo(16, 3);
      e.lineTo(2, 8);
      e.closePath();
    };
    e.save();
    e.translate(0, -14);
    e.scale(0.92, 0.92);
    shape(
      e,
      () => {
        e.moveTo(-3, -10);
        e.bezierCurveTo(-11, -14, -11, -4, -8, -2);
        e.bezierCurveTo(-14, 4, -9, 12, 0, 11);
        e.bezierCurveTo(9, 12, 14, 4, 8, -2);
        e.bezierCurveTo(11, -5, 10, -14, 3, -9);
        e.closePath();
      },
      '#e8443f',
      INK,
      1.3,
    );
    poly(
      e,
      [
        [-1.9, -8],
        [-1.5, -32],
        [1.5, -32],
        [1.9, -8],
      ],
      '#5a3420',
      INK,
      1,
    );
    poly(
      e,
      [
        [-3, -32],
        [-4, -39],
        [4, -40],
        [3, -32],
      ],
      '#d8904a',
      INK,
      1,
    );
    e.restore();
    shape(e, n, lin(e, -18, -40, 18, 0, '#eafaffb0', '#9fdcf6a0', '#5aa9d6b0'), '#1d5a86', 1.6);
    st(e, [-20, -30, -8, -26, -8, -26, 4, -55], '#ffffffcc', 1.4);
    st(e, [-8, -26, -4, 5], '#ffffffaa', 1.3);
    st(e, [-14, -30, -15, -10], '#ffffff', 2.4);
    for (let [r, i] of [
      [-20, 3],
      [17, 5],
      [9, 9],
    ] as any[])
      oval(e, r, i, 6, 3.4, '#ffffff', '#6fa9cc', 1);
  } else if (a === 'parrot') {
    shadow(e, 14, 6);
    oval(e, 0, 1, 11, 4.6, '#3b3443');
    tube(
      e,
      () => {
        e.moveTo(0, 0);
        e.lineTo(0, -28);
      },
      '#aab1c2',
      2.4,
    );
    st(e, [2, -16, 8, -40, 14, -46], '#17121d', 2);
    oval(e, 15, -48, 3.8, 3.8, '#aab1c2');
    for (let [n, r] of [
      [-6, '#2f6fd0'],
      [-2, '#e8443f'],
      [2, '#ffd04a'],
    ] as any[])
      shape(
        e,
        () => {
          e.moveTo(n - 2, -28);
          e.lineTo(n - 5, -10);
          e.lineTo(n, -8);
          e.lineTo(n + 3, -28);
          e.closePath();
        },
        r,
        INK,
        1,
      );
    shape(
      e,
      () => {
        e.moveTo(-10, -30);
        e.bezierCurveTo(-14, -48, -8, -60, 2, -60);
        e.bezierCurveTo(12, -60, 12, -48, 9, -40);
        e.bezierCurveTo(7, -30, 0, -26, -10, -30);
        e.closePath();
      },
      lin(e, -10, -56, 10, -30, '#8fe86a', '#3fae3a', '#1c6b2a'),
      '#0f3314',
      1.3,
    );
    shape(
      e,
      () => {
        e.moveTo(-10, -44);
        e.quadraticCurveTo(-1, -42, 1, -30);
        e.quadraticCurveTo(-7, -24, -13, -20);
        e.quadraticCurveTo(-14, -34, -10, -44);
        e.closePath();
      },
      lin(e, -12, -44, 0, -22, '#5fa8ff', '#2f6fd0', '#1a3f86'),
      '#0d1f44',
      1.1,
    );
    oval(e, 4, -52, 3.6, 3.8, '#ffffff', INK, 1);
    oval(e, 4.6, -51.6, 1.3, 1.4, '#17101a', null);
    shape(
      e,
      () => {
        e.moveTo(8, -56);
        e.quadraticCurveTo(17, -55, 14, -46);
        e.quadraticCurveTo(11, -49, 8, -49);
        e.closePath();
      },
      '#ffb84a',
      '#5d360a',
      1.1,
    );
    st(e, [-1, -60, -5, -67], '#ffd04a', 2.6);
    st(e, [2, -60, 2, -68], '#e8443f', 2.6);
  } else if (a === 'cat') {
    shadow(e, 21, 9);
    let n = ['#ffffff', '#f6f0e2', '#cbbfa8'],
      r = INK;
    shape(
      e,
      () => {
        e.moveTo(-15, 1);
        e.bezierCurveTo(-21, -22, -8, -28, 0, -28);
        e.bezierCurveTo(8, -28, 21, -22, 15, 1);
        e.quadraticCurveTo(0, 7, -15, 1);
        e.closePath();
      },
      rad(e, 0, -14, 18, ...n),
      r,
      1.3,
    );
    for (let i of [-1, 1]) oval(e, i * 8, 1, 5.6, 3.6, '#ffffff', r, 1);
    st(e, [14, -20, 22, -26, 20, -42], r, 9);
    st(e, [14, -20, 22, -26, 20, -42], '#fbf6ea', 6.4);
    for (let i of [-3, 3]) {
      st(e, [20 + i, -44, 20 + i * 1.4, -51], r, 5);
      st(e, [20 + i, -44, 20 + i * 1.4, -51], '#fbf6ea', 2.8);
    }
    for (let i of [-1, 1]) {
      poly(
        e,
        [
          [i * 14, -40],
          [i * 13, -56],
          [i * 3, -49],
        ],
        '#fbf6ea',
        r,
        1.3,
      );
      poly(
        e,
        [
          [i * 11.6, -44],
          [i * 11.4, -52],
          [i * 6, -48],
        ],
        '#ff8a78',
        null,
      );
    }
    shape(e, () => e.ellipse(0, -36, 16.4, 13.6, 0, 0, TURN), rad(e, 0, -38, 18, ...n), r, 1.3);
    for (let i of [-1, 1]) {
      shape(e, () => e.arc(i * 6.4, -37, 3, Math.PI, TURN), null, r, 1.8);
      st(e, [i * 9, -32, i * 17, -33], r, 1);
      st(e, [i * 9, -30, i * 16, -28.6], r, 1);
    }
    st(e, [-3, -30, 0, -32, 3, -30], r, 1.4);
    st(e, [-11, -24, 0, -20, 11, -24], '#d8342f', 3.4);
    oval(e, 0, -19, 3.6, 3.6, '#ffd04a');
    oval(e, 0, -7, 7.6, 9, '#ffd04a', '#7a480c', 1.2);
    pick(e, 0, -7, 0.55, 0, 0);
  } else if (a === 'surf') {
    shadow(e, 17, 8);
    for (let r of [-1, 1]) st(e, [r * 10, 3, 0, -14], '#8d5a34', 3);
    let n = () => {
      e.moveTo(0, -72);
      e.bezierCurveTo(14, -52, 13, -14, 5, 1);
      e.lineTo(-5, 1);
      e.bezierCurveTo(-13, -14, -14, -52, 0, -72);
      e.closePath();
    };
    shape(e, n, lin(e, -11, 0, 11, 0, '#ffe9a0', '#ff8a3c', '#e0407a'), '#4d1020', 1.4);
    inside(e, n, () => {
      poly(
        e,
        [
          [-16, -22],
          [16, -32],
          [16, -24],
          [-16, -14],
        ],
        '#46d0b8',
        null,
      );
      poly(
        e,
        [
          [-16, -12],
          [16, -22],
          [16, -18],
          [-16, -8],
        ],
        '#fff6e0',
        null,
      );
    });
    shape(e, n, null, '#4d1020', 1.8);
    poly(
      e,
      [
        [-1.8, -26],
        [-1.5, -60],
        [1.5, -60],
        [1.8, -26],
      ],
      '#5a3420',
      INK,
      1,
    );
    for (let r = -31; r > -58; r -= 5) st(e, [-1.6, r, 1.6, r], '#d9dde6', 1);
    oval(e, 0, -20, 4, 4, '#241a2e');
    for (let r of [-0.8, 0.8]) st(e, [r, -8, r, -60], '#ffffffcc', 0.5);
    poly(
      e,
      [
        [-4, -9],
        [4, -9],
        [4, -6.6],
        [-4, -6.6],
      ],
      CHROME,
      INK,
      0.7,
    );
  }
}

export const BUILDING_GLOWS: Record<string, any> = {
  venue: [[-20, -50, 90, '#ffd98a'], [50, -40, 60, '#ff9ad0']],
  bus: [[-20, -30, 60, '#bfe6ff']],
  portal: [[0, -34, 66, '#ff7a3a']],
  barn: [[10, -50, 44, '#ffc85a']],
  garage: [[-6, -20, 52, '#ffd98a']],
  studio: [[-26, -22, 48, '#ffd98a']],
  merch: [[0, -30, 46, '#ffd9a0']],
  booth: [[0, -30, 40, '#ffe9a8']],
  ice: [[0, -26, 42, '#7fd8ff']],
  cat: [[0, -20, 30, '#ffc85a']],
};

export function hat(e?: any, t?: any, o?: any) {
  let a = INK;
  if (t === 'party') {
    poly(
      e,
      [
        [-9, -31],
        [4, -62],
        [13, -32],
      ],
      '#ff5db0',
      a,
      1.3,
    );
    for (let [n, r, i] of [
      [-2, -36, '#ffd04a'],
      [6, -40, '#5fe6ff'],
      [2, -48, '#ffd04a'],
      [9, -34, '#ffffff'],
    ] as any[])
      oval(e, n, r, 1.8, 1.8, i, null);
    blob(e, 4, -62, 5, ['#fff8c0', '#ffd04a', '#c98a14']);
    st(e, [-9, -31, 2, -28, 13, -32], '#c02a7c', 2);
  } else if (t === 'chef') {
    for (let [n, r, i] of [
      [-9, -49, 9],
      [11, -49, 9],
      [1, -53, 10],
    ] as any[])
      oval(e, n, r, i, i * 0.9, '#ffffff', '#4a4658', 1.2);
    shape(
      e,
      () => {
        e.moveTo(-14, -28);
        e.lineTo(-13, -46);
        e.lineTo(15, -46);
        e.lineTo(16, -28);
        e.quadraticCurveTo(1, -34, -14, -28);
        e.closePath();
      },
      lin(e, -14, 0, 16, 0, '#ffffff', '#f2f2f8', '#b9bccb'),
      '#4a4658',
      1.3,
    );
    for (let n of [-6, 1, 8]) st(e, [n, -34, n, -44], '#b9bccb', 1.2);
  } else if (t === 'beret') {
    shape(
      e,
      () => {
        e.moveTo(-17, -27);
        e.bezierCurveTo(-30, -42, 8, -48, 20, -32);
        e.quadraticCurveTo(22, -27, 16, -25);
        e.quadraticCurveTo(1, -32, -17, -27);
        e.closePath();
      },
      lin(e, -16, -44, 14, -26, '#e8554a', '#a82a2a', '#5b0d17'),
      a,
      1.4,
    );
    st(e, [-2, -41, -3, -46], '#5b0d17', 2.6);
  } else if (t === 'cowboy') {
    shape(
      e,
      () => {
        e.moveTo(-31, -29);
        e.quadraticCurveTo(-18, -22, 1, -24);
        e.quadraticCurveTo(20, -22, 33, -29);
        e.quadraticCurveTo(26, -36, 14, -33);
        e.lineTo(-12, -33);
        e.quadraticCurveTo(-26, -37, -31, -29);
        e.closePath();
      },
      lin(e, 0, -35, 0, -23, '#c98a52', '#8a5429'),
      '#33180a',
      1.4,
    );
    shape(
      e,
      () => {
        e.moveTo(-13, -31);
        e.quadraticCurveTo(-13, -52, -5, -51);
        e.quadraticCurveTo(1, -46, 7, -51);
        e.quadraticCurveTo(15, -52, 15, -31);
        e.quadraticCurveTo(1, -28, -13, -31);
        e.closePath();
      },
      lin(e, -12, 0, 14, 0, '#dca066', '#a8693a', '#6b3d18'),
      '#33180a',
      1.4,
    );
    st(e, [-13, -33, 1, -30.4, 15, -33], '#33180a', 3);
    if (!o) {
      oval(e, 1, -32, 2.4, 2, '#ffd04a');
    }
  } else if (t === 'viking') {
    for (let n of [-1, 1])
      shape(
        e,
        () => {
          e.moveTo(1 + n * 14, -29);
          e.quadraticCurveTo(1 + n * 30, -32, 1 + n * 26, -51);
          e.quadraticCurveTo(1 + n * 20, -40, 1 + n * 11, -38);
          e.closePath();
        },
        '#fbf3dc',
        a,
        1.3,
      );
    shape(
      e,
      () => {
        e.moveTo(-17, -21);
        e.bezierCurveTo(-18, -45, 20, -45, 18.6, -21);
        e.quadraticCurveTo(1, -29, -17, -21);
        e.closePath();
      },
      lin(e, -14, -40, 16, -22, '#f4f6fb', '#9aa2b5', '#5b6276'),
      a,
      1.4,
    );
    st(e, [-17, -22, 1, -29.4, 18.6, -22], '#c98a2e', 3.6);
    st(e, [1, -42, 1, -28], '#c98a2e', 3);
    if (!o) for (let n of [-11, -4, 6, 13]) oval(e, n, -26 + Math.abs(n - 1) * 0.16, 1, 1, '#fff0b8', null);
  } else if (t === 'halo')
    for (let [n, r] of [
      ['#ffe45c55', 9],
      [INK, 5.6],
      ['#ffd84d', 3.6],
      ['#fffbd0', 1.2],
    ] as any[])
      shape(e, () => e.ellipse(1, -45, 14, 4.6, 0, 0, TURN), null, n, r);
  else if (t === 'jester') {
    for (let [n, r, i] of [
      [-24, -34, '#8a45c8'],
      [26, -34, '#46b84a'],
      [1, -56, '#e8443f'],
    ] as any[]) {
      shape(
        e,
        () => {
          e.moveTo(1 - (n ? 14 : 9), -27);
          e.quadraticCurveTo(n * 0.6, r - 16, n, r);
          e.quadraticCurveTo(n * 0.5 + 6, -34, 14, -27);
          e.closePath();
        },
        i,
        a,
        1.3,
      );
      oval(e, n, r, 3.2, 3.2, '#ffd04a');
    }
    st(e, [-16, -25, 1, -31, 17, -25], INK, 5);
    st(e, [-16, -25, 1, -31, 17, -25], '#ffd04a', 2.8);
  } else if (t === 'crown') {
    poly(
      e,
      [
        [-15, -27],
        [-18, -46],
        [-8, -36],
        [1, -50],
        [10, -36],
        [20, -46],
        [17, -27],
        [1, -31],
      ],
      lin(e, -14, -46, 14, -28, '#fff3a8', '#ffc928', '#b0760f'),
      '#5d360a',
      1.4,
    );
    for (let [n, r, i] of [
      [-8, -31, '#e8443f'],
      [1, -34, '#5fe6ff'],
      [10, -31, '#e8443f'],
    ] as any[])
      oval(e, n, r, 2.3, 2.3, i, INK, 0.8);
    for (let [n, r] of [
      [-18, -46],
      [1, -50],
      [20, -46],
    ] as any[])
      oval(e, n, r, 2.2, 2.2, '#fff3a8', '#5d360a', 0.9);
  }
}

export function facePaint(e?: any, t?: any, o?: any) {
  let a = [
    [-6.6, -10.4],
    [8.6, -10.4],
  ];
  if (!o) {
    if (t === 'corpse') {
      shape(e, () => e.ellipse(1, -11, 16.5, 19, 0, 0, TURN), '#eef0f6e0');
      for (let [n, r] of a)
        shape(
          e,
          () => {
            e.moveTo(n - 9, r);
            e.lineTo(n - 3, r - 7);
            e.lineTo(n, r - 16);
            e.lineTo(n + 3, r - 7);
            e.lineTo(n + 9, r);
            e.lineTo(n + 3, r + 6);
            e.lineTo(n, r + 14);
            e.lineTo(n - 3, r + 6);
            e.closePath();
          },
          '#17121d',
        );
    } else if (t === 'star') {
      let [n, r] = a[1];
      shape(
        e,
        () => {
          for (let i = 0; i < 10; i++) {
            let s = (i * Math.PI) / 5 - 1.57,
              f = i % 2 ? 7.6 : 15;
            e.lineTo(n + Math.cos(s) * f, r + Math.sin(s) * f);
          }
          e.closePath();
        },
        '#ff4fa8',
        '#5b0d37',
        1.2,
      );
    } else if (t === 'tiger') {
      shape(e, () => e.ellipse(1, -12, 16.4, 18, 0, 0, TURN), '#ff9a3ccc');
      for (let n of [-1, 1])
        for (let r of [-20, -13, -5])
          poly(
            e,
            [
              [1 + n * 17, r - 1.6],
              [1 + n * 17, r + 1.8],
              [1 + n * 10.4, r + 1],
            ],
            '#17121d',
            null,
          );
      for (let n of [-4, 1, 6])
        poly(
          e,
          [
            [n - 1.5, -31],
            [n + 1.5, -31],
            [n, -23],
          ],
          '#17121d',
          null,
        );
    }
    return;
  }
  if (t === 'shades') {
    st(e, [-17, -13, 19, -13], INK, 2.6);
    for (let [n] of a)
      shape(
        e,
        () => {
          e.moveTo(n - 7.4, -15);
          e.lineTo(n + 7.4, -15);
          e.lineTo(n + 5.8, -5.6);
          e.quadraticCurveTo(n, -3, n - 5.8, -5.6);
          e.closePath();
        },
        lin(e, n - 6, -15, n + 6, -4, '#5a5068', '#241f2e', '#120d18'),
        INK,
        1.6,
      );
    for (let [n] of a) st(e, [n - 4, -12.6, n - 1, -8], '#ffffffcc', 1.5);
  } else if (t === 'stache')
    shape(
      e,
      () => {
        e.moveTo(1, -2.6);
        e.bezierCurveTo(-4, -5, -10, -3, -15, -6.6);
        e.bezierCurveTo(-14, 3, -4, 3.6, 1, 0.4);
        e.bezierCurveTo(6, 3.6, 16, 3, 17, -6.6);
        e.bezierCurveTo(12, -3, 6, -5, 1, -2.6);
        e.closePath();
      },
      lin(e, 0, -6, 0, 3, '#8a5a34', '#4a2a14'),
      INK,
      1.3,
    );
  else if (t === 'mask') {
    shape(
      e,
      () => {
        e.moveTo(-15, -22);
        e.quadraticCurveTo(1, -32, 17, -22);
        e.quadraticCurveTo(19, 0, 1, 9);
        e.quadraticCurveTo(-17, 0, -15, -22);
        e.closePath();
      },
      lin(e, -14, -26, 16, 6, '#ffffff', '#ece6d2', '#b5ab8f'),
      INK,
      1.5,
    );
    for (let [n, r] of a) {
      shape(e, () => e.ellipse(n, r, 4.4, 4, 0, 0, TURN), '#120d18', INK, 1);
      oval(e, n, r, 1.6, 1.6, '#fffef2', null);
    }
    for (let [n, r] of [
      [-4, -1],
      [1, -1],
      [6, -1],
      [-2, 3],
      [4, 3],
      [-4, -20],
      [6, -20],
      [1, -22],
    ] as any[])
      shape(e, () => e.arc(n, r, 0.95, 0, TURN), '#120d18');
    poly(
      e,
      [
        [1, -25],
        [4, -18.6],
        [-2, -18.6],
      ],
      '#d8342f',
      INK,
      0.8,
    );
  }
}

export const SHIRT_CLOTH: Record<string, any> = { tiedye: '', hawaii: '', tux: '#26222e', bones: '#241f2c', varsity: '#f4f0e2', golden: '#f2b92e' };

export function shirt(e?: any, t?: any, o?: any, a?: any) {
  let n = (i?: any, s?: any) => shape(e, o, lin(e, -9, -28, 9, -10, ...i), s, 1.2),
    r = (i?: any) => {
      inside(e, o, i);
      shape(e, o, null, INK, 1.7);
    };
  if (t === 'tiedye') {
    n(['#ffffff', '#ffffff'], INK);
    r(() => {
      let i = ['#ff5db0', '#ffb84a', '#ffe45c', '#46d0b8', '#5f8bff', '#a05dff'];
      for (let s = 18; s > 1; s -= 2.6)
        shape(
          e,
          () => {
            for (let f = 0; f <= 14; f++) {
              let l = (f / 14) * TURN,
                d = s * (1 + 0.14 * Math.sin(l * 5 + s));
              e.lineTo(Math.cos(l) * d, -19 + Math.sin(l) * d);
            }
            e.closePath();
          },
          i[Math.round(s / 2.6) % 6],
        );
    });
  } else {
    if (t === 'hawaii') {
      n(['#5fd0e8', '#2f9fc4', '#176a8c'], INK);
      r(() => {
        for (let [i, s, f] of [
          [-7, -24, '#ff5db0'],
          [6, -21, '#ffd04a'],
          [-3, -15, '#ffd04a'],
          [8, -13, '#ff5db0'],
          [-9, -13, '#fff6e0'],
          [2, -25, '#fff6e0'],
        ] as any[])
          for (let l = 0; l < 5; l++) {
            let d = (l / 5) * TURN;
            shape(e, () => e.arc(i + Math.cos(d) * 1.7, s + Math.sin(d) * 1.7, 1.3, 0, TURN), f);
          }
        if (!a) {
          poly(
            e,
            [
              [-4, -29],
              [0, -20],
              [4, -29],
            ],
            '#9fd08a',
            INK,
            1,
          );
          st(e, [0, -20, 0, -9], INK, 1.1);
        }
      });
    } else {
      if (t === 'tux') {
        n(['#4a4454', '#26222e', '#0d0a12'], INK);
        if (!a) {
          r(() => {
            poly(
              e,
              [
                [-5, -29],
                [0, -12],
                [5, -29],
              ],
              '#ffffff',
              INK,
              1,
            );
            for (let i of [-20, -16.6]) shape(e, () => e.arc(0, i, 0.8, 0, TURN), INK);
            for (let i of [-1, 1])
              poly(
                e,
                [
                  [0, -26],
                  [i * 5, -28.6],
                  [i * 5, -23.4],
                ],
                '#e8443f',
                INK,
                0.9,
              );
          });
        }
      } else {
        if (t === 'bones') {
          n(['#4a4454', '#241f2c', '#0d0a12'], INK);
          r(() => {
            st(e, [0, -27, 0, -10], '#fffbe8', 1.8);
            for (let i of [-24, -20.4, -16.8]) st(e, [-7, i + 1.6, 0, i - 1, 7, i + 1.6], '#fffbe8', 1.7);
          });
        } else {
          if (t === 'varsity') {
            n(['#4f86d8', '#2558a8', '#132f63'], INK);
            r(() => {
              poly(
                e,
                [
                  [-13, -12.6],
                  [13, -12.6],
                  [13, -8],
                  [-13, -8],
                ],
                '#ffd04a',
                INK,
                0.9,
              );
              if (a) st(e, [-4, -24, 0, -15, 4, -24], '#ffd04a', 2.4);
              else {
                st(e, [0, -28, 0, -10], INK, 1.2);
                poly(
                  e,
                  [
                    [3.4, -24],
                    [7.6, -24],
                    [5.4, -18],
                  ],
                  null,
                  '#ffd04a',
                  1.6,
                );
                for (let i of [-22, -17]) oval(e, -2, i, 0.9, 0.9, '#ffffff', null);
              }
            });
          } else {
            n(['#fff6b0', '#f2b92e', '#a8690f'], '#4d2f08');
            r(() => {
              for (let [i, s] of [
                [-6, -24],
                [5, -22],
                [-2, -17],
                [7, -14],
                [-8, -14],
              ] as any[]) {
                st(e, [i - 1.8, s, i + 1.8, s], '#ffffff', 0.9);
                st(e, [i, s - 1.8, i, s + 1.8], '#ffffff', 0.9);
              }
              if (!a) {
                poly(
                  e,
                  [
                    [-4, -29],
                    [0, -19],
                    [4, -29],
                  ],
                  '#241f2c',
                  '#4d2f08',
                  1.1,
                );
                st(e, [0, -19, 0, -9], '#4d2f08', 1.2);
              }
            });
          }
        }
      }
    }
  }
}

export function fancyAxe(e?: any, t?: any, o?: any, a?: any, n?: any) {
  e.save();
  e.translate(o, a);
  e.rotate(n);
  if (t === 'keytar') {
    poly(
      e,
      [
        [-14, -6],
        [18, -5],
        [34, -3],
        [34, 1],
        [18, 5],
        [-14, 6],
      ],
      '#e8443f',
      INK,
      1.2,
    );
    poly(
      e,
      [
        [-11, -1],
        [15, -1],
        [15, 4.6],
        [-11, 4.6],
      ],
      '#ffffff',
      INK,
      1,
    );
    for (let r = -8; r < 15; r += 3) st(e, [r, 0, r, 4.4], INK, 0.9);
    for (let r of [-9, -5, 0, 4, 9]) st(e, [r, -0.6, r, 2], INK, 1.6);
    for (let [r, i] of [
      [-9, '#5fe6ff'],
      [-5, '#ffe45c'],
      [-1, '#8fff6a'],
    ] as any[])
      oval(e, r, -3.4, 1.1, 1.1, i, INK, 0.5);
    e.restore();
    return;
  }
  poly(
    e,
    [
      [4, -1.7],
      [27, -1.4],
      [27, 1.4],
      [4, 1.7],
    ],
    t === 'bone' ? '#fffbe8' : '#5a3420',
    INK,
    0.9,
  );
  for (let r = 9; r < 27; r += 3.4) st(e, [r, -1.3, r, 1.3], t === 'bone' ? '#8a7a5a' : '#d9dde6', 0.7);
  if (t === 'bone') {
    oval(e, 30, 0, 4.4, 4, '#fffbe8', INK, 1);
  } else {
    poly(
      e,
      [
        [27, -2],
        [34, -4],
        [35, 1.4],
        [27, 2],
      ],
      t === 'vee' ? '#241f2c' : '#d8904a',
      INK,
      0.9,
    );
  }
  if (t === 'vee')
    poly(
      e,
      [
        [8, -3],
        [-16, -13],
        [-14, -5],
        [-6, 0],
        [-14, 5],
        [-16, 13],
        [8, 3],
      ],
      '#ffffff',
      INK,
      1.2,
    );
  else if (t === 'battleaxe') {
    shape(
      e,
      () => {
        e.moveTo(5, -4);
        e.quadraticCurveTo(2, -10, 6, -15);
        e.quadraticCurveTo(-10, -16, -15, -5);
        e.quadraticCurveTo(-9, -6, -7, 0);
        e.quadraticCurveTo(-9, 6, -15, 5);
        e.quadraticCurveTo(-10, 16, 6, 15);
        e.quadraticCurveTo(2, 10, 5, 4);
        e.closePath();
      },
      lin(e, -12, -12, 6, 12, '#ffffff', '#a9b1c4', '#5b6276'),
      INK,
      1.3,
    );
    st(e, [2, -13, -9, -11, -13, -5], '#ffffff', 1.4);
  } else if (t === 'bone') {
    shape(e, () => e.ellipse(-3, 0, 10, 8.6, 0, 0, TURN), rad(e, -3, 0, 11, '#ffffff', '#f3ecd8', '#b8ab88'), INK, 1.3);
    for (let r of [-1, 1]) oval(e, -5, r * 3.6, 2.5, 2.2, '#17121d', null);
    poly(
      e,
      [
        [1, -1.2],
        [3, 0],
        [1, 1.2],
      ],
      '#17121d',
      null,
    );
  } else {
    let r = () => {
      e.moveTo(6, -3);
      e.bezierCurveTo(9, -9, 1, -9, 0, -6);
      e.bezierCurveTo(-5, -11, -13, -7, -12, 0);
      e.bezierCurveTo(-13, 8, -4, 9, 0, 5.5);
      e.bezierCurveTo(2, 9, 8, 8, 6, 3);
      e.closePath();
    };
    shape(e, r, t === 'pink' ? rad(e, -3, 0, 13, '#ffe0f2', '#ff7ac4', '#c02a7c') : '#1d1826', INK, 1.2);
    inside(e, r, () => {
      if (t === 'pink')
        for (let [i, s] of [
          [-8, -4],
          [-4, 5],
          [2, -6],
          [3, 4],
          [-10, 2],
        ] as any[])
          shape(e, () => e.arc(i, s, 0.9, 0, TURN), '#ffffff');
      else {
        poly(
          e,
          [
            [-13, 9],
            [-14, -8],
            [-8, -3],
            [-7, -9],
            [-2, -2],
            [2, -8],
            [4, 0],
            [9, -2],
            [6, 9],
          ],
          '#ff8a1f',
          null,
        );
        poly(
          e,
          [
            [-13, 9],
            [-12, -1],
            [-7, 2],
            [-4, -2],
            [0, 3],
            [5, 2],
            [5, 9],
          ],
          '#ffe45c',
          null,
        );
      }
    });
  }
  for (let r of [-3, 1.5]) st(e, [r, -2.2, r, 2.2], '#17121d', 1.8);
  for (let r of [-0.6, 0, 0.6]) st(e, [-7, r, 27, r], '#ffffffaa', 0.3);
  e.restore();
}

export function pet(e?: any, t?: any, o?: any, a = false) {
  inBold(() => petShape(e, t, o, a));
}

export function petShape(e?: any, t?: any, o?: any, a?: any) {
  let n = Math.sin(o),
    r = '#17101a',
    i = (s?: any, f?: any, l = 2.7) => {
      oval(e, s, f, l, l, '#fffef2', r, 1);
      shape(e, () => e.arc(s + 0.7, f + 0.3, l * 0.42, 0, TURN), '#0d0a0c');
    };
  if (t === 'bat') {
    shadow(e, 9, 4, 0, 0, 0.4);
    e.save();
    e.translate(0, -36 + n * 3);
    for (let s of [-1, 1])
      shape(
        e,
        () => {
          let f = n * 9;
          e.moveTo(s * 4, -2);
          e.quadraticCurveTo(s * 14, -14 - f, s * 26, -8 - f);
          e.quadraticCurveTo(s * 21, -3 - f * 0.5, s * 22, 3 - f * 0.4);
          e.quadraticCurveTo(s * 16, -1, s * 13, 6);
          e.quadraticCurveTo(s * 9, 1, s * 4, 6);
          e.closePath();
        },
        lin(e, 0, -14, s * 22, 6, '#8a5fc0', '#54307f'),
        r,
        1.3,
      );
    for (let s of [-1, 1])
      poly(
        e,
        [
          [s * 2, -8],
          [s * 8, -17],
          [s * 9, -5],
        ],
        '#6a4a94',
        r,
        1.2,
      );
    shape(e, () => e.ellipse(0, 0, 9, 9.6, 0, 0, TURN), rad(e, 0, -1, 10, '#a98ad0', '#6a4a94', '#38225a'), r, 1.3);
    i(-2.8, -2);
    i(4, -2);
    poly(
      e,
      [
        [-1, 4],
        [1, 4],
        [0, 6.6],
      ],
      '#ffffff',
      r,
      0.6,
    );
    poly(
      e,
      [
        [3, 4],
        [5, 4],
        [4, 6.6],
      ],
      '#ffffff',
      r,
      0.6,
    );
    st(e, [-3, 3.6, 1, 4.6, 6, 3.4], r, 1.2);
    e.restore();
    return;
  }
  shadow(e, 16, 6, 0, 1, 0.5);
  e.save();
  if (a) {
    e.translate(3, 2);
    e.rotate(0.3);
  }
  if (t === 'dog') {
    let s = ['#f0c890', '#c98a4a', '#7d4f22'];
    for (let [f, l] of [
      [-9, 1],
      [7, -1],
      [10.5, 1],
    ] as any[]) {
      let d = f + n * l * 2.4;
      st(e, [f, -9, d, -1], r, 6.4);
      st(e, [f, -9, d, -1], s[1], 3.8);
      oval(e, d + 1, -0.6, 2.8, 1.9, '#fff6e0', r, 0.9);
    }
    st(e, [-13, -14, -20, -18, -20 + n * 2, -25], r, 6);
    st(e, [-13, -14, -20, -18, -20 + n * 2, -25], s[1], 3.4);
    shape(e, () => e.ellipse(-1, -12, 14, 7.6, -0.05, 0, TURN), rad(e, -1, -13, 14, ...s), r, 1.3);
    oval(e, -5, -14, 4.6, 3.4, '#fff6e0', null);
    shape(e, () => e.ellipse(13, -21, 9.6, 8.8, 0, 0, TURN), rad(e, 13, -22, 10, ...s), r, 1.3);
    shape(
      e,
      () => {
        e.moveTo(6, -27);
        e.quadraticCurveTo(0, -29, 1, -17);
        e.quadraticCurveTo(6, -16, 8, -22);
        e.closePath();
      },
      s[2],
      r,
      1.2,
    );
    oval(e, 19, -18, 5.4, 4.2, '#fff6e0', r, 1);
    oval(e, 22, -20, 2.2, 1.7, '#17101a', null);
    i(11, -23);
    i(17, -24);
    st(e, [6, -13.6, 12, -11.6, 18, -14], '#d8342f', 2.6);
    oval(e, 13, -10.6, 2, 2, '#e6e9f2', INK, 0.7);
    st(e, [18, -14.4, 19, -11], '#ff8a9a', 2.6);
  } else {
    let s = ['#e4e4ec', '#a5a6b6', '#5f6076'];
    st(e, [-13, -8, -26, -4, -27, -16 + n], r, 4.6);
    st(e, [-13, -8, -26, -4, -27, -16 + n], '#ffb0b8', 2.4);
    for (let [f, l] of [
      [-8, 1],
      [-4, -1],
      [6, 1],
      [9, -1],
    ] as any[]) {
      let d = f + n * l * 2;
      st(e, [f, -6, d, -1], r, 5);
      st(e, [f, -6, d, -1], '#4a4658', 2.8);
    }
    shape(e, () => e.ellipse(-2, -10, 13.6, 8, 0, 0, TURN), rad(e, -2, -12, 14, ...s), r, 1.3);
    for (let [f, l] of [
      [-10, -14],
      [-4, -16],
      [2, -14],
    ] as any[])
      st(e, [f, l, f - 3, l - 3], s[2], 1.1);
    for (let f of [6.4, 13.4]) oval(e, f, -21.6, 3.4, 3.6, '#3a3444', r, 1);
    shape(
      e,
      () => {
        e.moveTo(3, -14);
        e.bezierCurveTo(3, -23, 15, -23, 17, -17);
        e.quadraticCurveTo(23, -14, 24, -11.6);
        e.quadraticCurveTo(16, -7, 9, -8);
        e.quadraticCurveTo(3, -9, 3, -14);
        e.closePath();
      },
      lin(e, 4, -20, 20, -8, '#ffffff', '#ecebf2', '#b5b5c6'),
      r,
      1.3,
    );
    oval(e, 24, -12, 2, 1.8, '#ff8a9a', r, 0.9);
    i(9, -15.6);
    i(15.6, -15.4);
    st(e, [13, -9.6, 17, -8.8, 21, -10.4], r, 1.1);
  }
  e.restore();
  if (a)
    for (let s = 0; s < 5; s++) {
      let f = (((o * 0.16 + s * 0.2) % 1) + 1) % 1;
      shape(e, () => e.ellipse(16 - f * 24 + s * 2, -2 - Math.sin(f * Math.PI) * 17, 2.4, 1.9, 0, 0, TURN), s % 2 ? '#7d4a27' : '#a06a3b', '#3a2010', 0.8);
    }
}

export const CONTINENTS = [
  [6, 12, 14, 7, 27, 8, 33, 13, 28, 19, 25, 24, 20, 27, 18, 31, 22, 34, 20, 35, 14, 30, 11, 24, 7, 19],
  [34, 5, 40, 4, 41, 8, 36, 11],
  [23, 35, 30, 35, 37, 40, 34, 47, 29, 54, 26, 52, 26, 43],
  [45, 21, 47, 13, 53, 9, 62, 10, 75, 7, 88, 10, 92, 15, 85, 19, 82, 26, 76, 30, 72, 34, 68, 28, 63, 27, 58, 25, 52, 23],
  [44, 26, 54, 25, 60, 30, 64, 33, 59, 40, 55, 49, 51, 47, 50, 38, 43, 33],
  [43, 14, 46, 12, 47, 17, 44, 18],
  [87, 19, 90, 20, 88, 26, 85, 27],
  [80, 42, 88, 38, 94, 43, 92, 49, 84, 49],
  [76, 35, 84, 36, 82, 39, 77, 38],
];

export function tourMap(e?: any, t?: any, o?: any) {
  inBold(() => {
    let a = t / 100;
    e.save();
    e.scale(a, a);
    reseed(7);
    shape(e, () => e.rect(0, 0, 100, 56), '#8fd0e4');
    for (let n = 0; n < 26; n++) {
      let r = rr(3, 95),
        i = rr(3, 53);
      st(e, [r, i, r + 1, i - 0.7, r + 2, i], '#ffffff88', 0.35);
    }
    for (let n of CONTINENTS) {
      let r = n.length / 2,
        i = () => {
          for (let s = 0; s < r; s++) {
            let f = n[s * 2],
              l = n[s * 2 + 1],
              d = n[(s * 2 + 2) % n.length],
              h = n[(s * 2 + 3) % n.length];
            if (!s) {
              e.moveTo((f + d) / 2, (l + h) / 2);
            }
            let u = n[(s * 2 + 4) % n.length],
              b = n[(s * 2 + 5) % n.length];
            e.quadraticCurveTo(d, h, (d + u) / 2, (h + b) / 2);
          }
          e.closePath();
        };
      e.save();
      e.translate(0.3, 1);
      shape(e, i, '#3f7f96');
      e.restore();
      shape(e, i, '#a5cf62', null);
      shape(e, i, null, '#3a5a1e', 0.55);
      inside(e, i, () => {
        for (let s = 0; s < 9; s++) shape(e, () => e.ellipse(rr(2, 98), rr(4, 52), 5, 2, 0, 0, TURN), '#8aba4c');
      });
    }
    e.setLineDash([1.3, 1.1]);
    for (let n = 1; n < o.length; n++) {
      let r = o[n - 1],
        i = o[n],
        s = r.y * 0.56,
        f = i.y * 0.56;
      e.beginPath();
      e.moveTo(r.x, s);
      e.quadraticCurveTo((r.x + i.x) / 2, Math.min(s, f) - 6, i.x, f);
      e.strokeStyle = r.done ? '#d8342f' : '#3d221088';
      e.lineWidth = r.done ? 0.9 : 0.6;
      e.stroke();
    }
    e.setLineDash([]);
    e.restore();
  });
}

export const seasonTint = (e?: any) => (e === 'winter' ? 'snow' : e === 'fall' || e === 'spooky' ? 'fall' : '');

export function snowOver(e?: any, t?: any, o = 1) {
  let a = e.getContext('2d')!,
    n = e.width,
    r = e.height,
    i = a.getImageData(0, 0, n, r),
    s = i.data,
    f = (m?: any, g?: any) => s[(g * n + m) * 4 + 3] > 235,
    l = new Int32Array(n).fill(-1),
    d = r,
    h = 0;
  for (let m = 0; m < n; m++)
    for (let g = 0; g < r; g++)
      if (f(m, g)) {
        l[m] = g;
        if (g < d) {
          d = g;
        }
        if (g > h) {
          h = g;
        }
        break;
      }
  let u = 4.4 * t * o,
    b = 1.5 * t;
  for (let m = 0; m < n; m++) {
    let g = l[m];
    if (g < 0 || g > d + (h - d) * 0.8 + t) continue;
    let x = u * (0.72 + 0.28 * Math.sin((m / t) * 0.55) + 0.14 * Math.sin((m / t) * 1.7));
    if (!(Math.abs((l[Math.min(n - 1, m + 2)] ?? g) - (l[Math.max(0, m - 2)] ?? g)) > 14 * t))
      for (let v = Math.round(g + b); v < g + b + x && !(v >= r || !f(m, v)); v++) {
        let y = (v * n + m) * 4,
          T = v > g + b + x * 0.68;
        s[y] = T ? 178 : 250;
        s[y + 1] = T ? 208 : 253;
        s[y + 2] = T ? 232 : 255;
      }
  }
  a.putImageData(i, 0, 0);
}

export function turnLeaves(e?: any, t?: any) {
  let o = e.getContext('2d')!,
    a = document.createElement('canvas');
  a.width = e.width;
  a.height = e.height;
  a.getContext('2d')!.drawImage(e, 0, 0);
  o.save();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.globalCompositeOperation = 'color';
  o.fillStyle = ['#e07a1f', '#d8462a', '#e0a82a', '#c8641b'][t % 4];
  o.globalAlpha = 0.82;
  o.fillRect(0, 0, e.width, e.height * 0.8);
  o.globalAlpha = 1;
  o.globalCompositeOperation = 'destination-in';
  o.drawImage(a, 0, 0);
  o.restore();
}

export function noteBox(e?: any) {
  inBold(() => {
    oval(e, 0, 9, 11, 4, '#00000033', null);
    poly(
      e,
      [
        [-11, -8],
        [11, -8],
        [8, 8],
        [-8, 8],
      ],
      lin(e, -10, 0, 10, 0, '#ffffff', '#dfe3ec', '#98a0b2'),
      INK,
      1.3,
    );
    oval(e, 0, -8, 11, 4, '#f4f6fb', INK, 1.2);
    st(e, [-9.6, -2, 9.6, -2], '#e8443f', 2.2);
  });
}

export function rarePick(e?: any, t?: any, o?: any, a?: any) {
  inBold(() => {
    glow(e, t, o, 14 * a, '#b58aff');
    pick(e, t, o, a, 0.15, 3);
  });
}
