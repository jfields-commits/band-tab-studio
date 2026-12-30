
import { h } from '../ui';

import { INK, coin, deco, lookFor, zombie } from './art';


export const INTRO = 1.8;

export const TURN_TIME = 2;

export const PAUSE = 1.3;

export const ROUND = TURN_TIME * 2 + PAUSE;

export const PART_ACTS: Record<string, any> = { guitar: 'guitar', bass: 'bass', drums: 'drum', vocals: 'sing' };

export const FONT = '"Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';

export class BattleShow {
  constructor(t?: any, o?: any, a?: any, n?: any, r?: any) {
    this.b = o;
    this.mine = a;
    this.calm = n;
    this.done = r;
    this.foot.append(
      h(
        'button',
        {
          type: 'button',
          class: 'fr-btn',
          onclick: () => {
            this.t = INTRO + ROUND * 3;
          },
        },
        'Skip to the result',
      ),
    );
    this.root = h('div', { class: 'fr-battle', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Battle of the bands against ${o.foe}` }, this.cv, this.live, this.foot);
    t.append(this.root);
    (this.foot.firstChild as HTMLElement).focus();
    this.raf = requestAnimationFrame(this.frame);
  }
  b: any;
  mine: any;
  calm: any;
  done: any;
  root: any;
  cv = h('canvas', { 'aria-hidden': 'true' });
  c = this.cv.getContext('2d')!;
  live = h('div', { class: 'fr-live', 'aria-live': 'polite' });
  foot = h('div', { class: 'fr-foot' });
  raf = 0;
  t = 0;
  last = 0;
  over = false;
  told = -1;
  sprites = new Map();
  voices() {
    let t = this.turn();
    return t < 0 ? [] : (t ? this.b.b : this.b.a).map(({ part: o, g: a }: any) => ({ part: o, g: a }));
  }
  turn() {
    if (this.over) return this.b.won ? 0 : 1;
    let t = this.t - INTRO;
    if (t < 0) return -1;
    let o = t % ROUND;
    return o < TURN_TIME ? 0 : o < TURN_TIME * 2 ? 1 : -1;
  }
  close() {
    cancelAnimationFrame(this.raf);
    this.root.remove();
  }
  frame = (t?: any) => {
    this.raf = requestAnimationFrame(this.frame);
    if (t - this.last < 30) return;
    this.t += Math.min(0.1, (t - (this.last || t)) / 1_000);
    this.last = t;
    let o = Math.floor((this.t - INTRO) / ROUND);
    if (o !== this.told && o >= 0 && o < 3) {
      this.told = o;
      this.live.textContent = `Round ${o + 1}: ${this.b.rounds[o].name}`;
    }
    if (!this.over && this.t >= INTRO + ROUND * 3) {
      this.finish();
    }
    this.draw();
  };
  finish() {
    this.over = true;
    let t = this.b,
      o = (r?: any, i?: any, s?: any) => {
        let f = h('canvas', { width: String(r * 2), height: String(i * 2), 'aria-hidden': 'true', style: `width:${r}px;height:${i}px` }),
          l = f.getContext('2d')!;
        l.scale(2, 2);
        s(l);
        return f;
      },
      a = t.won
        ? h(
            'div',
            { class: 'fr-won' },
            h(
              'span',
              null,
              o(26, 26, (r: any) => {
                r.translate(13, 13);
                coin(r, 11);
              }),
              `+${t.coins.toLocaleString('en-US')}`,
            ),
            h('span', null, `+${t.fans} fans`),
            t.prize ? h('span', { class: 'rare' }, `You won: ${t.prize.name}`) : null,
          )
        : h('p', null, 'Nobody goes home empty: everyone who played got better at it.'),
      n = h('button', { type: 'button', class: 'fr-btn go', onclick: () => this.done(false) }, 'Back to the farm');
    this.foot.replaceChildren(
      h(
        'div',
        { class: 'fr-result' },
        h('h3', null, t.won ? `You beat ${t.foe}!` : `${t.foe} won this time`),
        h('ul', { class: 'fr-rounds' }, ...t.rounds.map((r: any) => h('li', { class: r.a > r.b ? 'won' : '' }, h('span', null, r.name), h('b', null, `${r.a} : ${r.b}`)))),
        a,
        t.pals ? h('p', null, 'Best friends in the lineup played extra tight.') : null,
        h('button', { type: 'button', class: 'fr-btn', onclick: () => this.done(true) }, 'Another battle'),
        ' ',
        n,
      ),
    );
    this.live.textContent = t.won ? `You beat ${t.foe}` : `${t.foe} won`;
    n.focus();
  }
  sprite(t?: any, o?: any, a?: any) {
    let n = this.sprites.get(t),
      r = 74,
      i = 112,
      s = 24;
    if (!n) {
      n = document.createElement('canvas');
      n.width = r * 2 * 3;
      n.height = (i + s) * 3;
      let f = n.getContext('2d')!;
      f.scale(3, 3);
      f.translate(r, i);
      a(f);
      this.sprites.set(t, n);
    }
    this.c.drawImage(n, -r * o, -i * o, r * 2 * o, (i + s) * o);
  }
  player(t?: any, o?: any, a?: any, n?: any, r?: any, i?: any, s?: any, f?: any) {
    let l = this.c,
      d = Math.sin(this.t * (i ? 15 : 3) + s) > 0 ? 1 : -1,
      h = i ? Math.round(Math.max(0, Math.sin(this.t * 11 + s)) * 4) : 0,
      u = lookFor(t.look, t.g, t.wear),
      b = r < 0 && (t.g === 'beat' || !!t.wear?.shirt);
    l.save();
    l.translate(o, a - (i && !this.calm && t.part !== 'drums' ? Math.abs(Math.sin(this.t * 7 + s)) * 4 * n : 0));
    l.scale(r, 1);
    let m = PART_ACTS[t.part];
    this.sprite(`${u.key}${m}${d}${h}${b ? 'm' : ''}${f ? 's' : ''}`, n, (g: any) => {
      if (m === 'drum') {
        g.translate(0, -11);
      }
      zombie(g, u, { act: m, beat: d, bang: (h / 4) * 0.7, walk: 0, face: 1, mirror: b, back: false, horns: false, blink: f });
    });
    if (m === 'drum') {
      this.sprite('kit', n, (g: any) => deco(g, 'drums'));
    }
    l.restore();
  }
  draw() {
    let t = Math.min(2.5, window.devicePixelRatio || 1),
      o = this.root.clientWidth,
      a = this.root.clientHeight,
      n = this.c,
      r = this.b,
      i = this.t;
    if (this.cv.width !== Math.round(o * t) || this.cv.height !== Math.round(a * t)) {
      this.cv.width = Math.round(o * t);
      this.cv.height = Math.round(a * t);
    }
    n.setTransform(t, 0, 0, t, 0, 0);
    let s = this.turn(),
      f = Math.min(1.7, Math.max(a < 520 ? 0.7 : 1.02, Math.min(o / 520, a / 560))),
      l = a * (this.over ? (a < 620 ? 0.3 : 0.38) : 0.56),
      d = l - 74 * f,
      h = o / 2;
    n.fillStyle = '#2a1d3a';
    n.fillRect(0, 0, o, a);
    n.fillStyle = '#35264a';
    for (let x = ((o / 2) % (64 * f)) - 64 * f; x < o; x += 64 * f) n.fillRect(x, 0, 32 * f, d);
    let u = [
      [o * 0.14, '#ff5db0'],
      [o * 0.36, '#ffd04a'],
      [o * 0.64, '#5fe6ff'],
      [o * 0.86, '#b58aff'],
    ];
    for (let [x, [M, v]] of (u as [number, string][]).entries()) {
      let y = s < 0 ? M : (s ? o * 0.74 : o * 0.26) + (this.calm ? 0 : Math.sin(i * 2.4 + x * 1.7) * o * 0.14);
      n.beginPath();
      n.moveTo(M - 5, 62);
      n.lineTo(M + 5, 62);
      n.lineTo(y + 46 * f, l + 26 * f);
      n.lineTo(y - 46 * f, l + 26 * f);
      n.closePath();
      n.fillStyle = v + (s < 0 ? '22' : '40');
      n.fill();
      n.fillStyle = '#17121d';
      n.beginPath();
      n.roundRect(M - 11, 46, 22, 20, 5);
      n.fill();
      n.fillStyle = v;
      n.beginPath();
      n.ellipse(M, 66, 8, 4, 0, 0, 7);
      n.fill();
    }
    n.fillStyle = '#b0743b';
    n.beginPath();
    n.moveTo(o * 0.04, d);
    n.lineTo(o * 0.96, d);
    n.lineTo(o + 8, l + 26 * f);
    n.lineTo(-8, l + 26 * f);
    n.closePath();
    n.fill();
    n.strokeStyle = INK;
    n.lineWidth = 3;
    n.stroke();
    n.strokeStyle = '#7d4a22';
    n.lineWidth = 1.5;
    for (let x = 1; x < 4; x++) {
      let M = d + ((l + 26 * f - d) * x) / 4;
      n.beginPath();
      n.moveTo(0, M);
      n.lineTo(o, M);
      n.stroke();
    }
    n.fillStyle = '#5a3218';
    n.fillRect(0, l + 26 * f, o, 26 * f);
    n.strokeStyle = INK;
    n.lineWidth = 3;
    n.strokeRect(-4, l + 26 * f, o + 8, 26 * f);
    for (let [x, M] of [r.a, r.b].entries()) {
      let v = [M.filter((E: any) => E.part === 'drums'), M.filter((E: any) => E.part !== 'drums')],
        y = x ? o * 0.755 : o * 0.245,
        T = o * 0.44,
        P = this.over && (x ? r.won : !r.won);
      for (let [E, O] of v.entries())
        O.forEach((N: any, q: any) => {
          let Z = Math.min(66 * f, T / Math.max(1, O.length));
          this.player(N, y + (q - (O.length - 1) / 2) * Z, E ? l + 14 * f + (q % 2) * 7 * f : d + 26 * f, f * (E ? 1 : 0.88), x ? -1 : 1, s === x, q + x * 5, P);
        });
    }
    let b = Math.ceil(o / (34 * f)) + 1,
      m = s < 0 ? 0.3 : 1,
      g = this.over ? 2 : Math.min(9, Math.ceil((a - l - 60 * f) / (30 * f)));
    for (let x = 0; x < g; x++)
      for (let M = 0; M < b; M++) {
        let v = (M + (x % 2) * 0.5) * 34 * f,
          y = l + (86 + x * 30) * f - (this.calm ? 0 : Math.abs(Math.sin(i * 6 + M * 1.9 + x)) * 9 * f * m),
          T = (M * 7 + x * 3) % 6;
        n.save();
        n.translate(v, y);
        this.sprite('crowd' + T, f * 0.9, (P: any) => {
          zombie(P, lookFor(T * 13 + 2), { walk: 0, bang: 0, face: 1, back: true, horns: T % 2 === 0, blink: false });
          P.globalCompositeOperation = 'source-atop';
          P.fillStyle = '#1a1028b0';
          P.fillRect(-80, -120, 160, 160);
        });
        n.restore();
      }
    n.fillStyle = '#1a1028';
    n.fillRect(0, l + (58 + g * 30) * f, o, a);
    this.board(o, h, f);
  }
  board(t?: any, o?: any, a?: any) {
    let n = this.c,
      r = this.b,
      i = this.t - INTRO,
      s = Math.min(2, Math.max(0, Math.floor(i / ROUND))),
      f = i - s * ROUND,
      l = r.rounds[s],
      d = 14,
      h = Math.min(300, t / 2 - 40),
      u = (T?: any, P?: any, E?: any, O?: any, N?: any, q: CanvasTextAlign = 'center', Z?: any) => {
        n.font = `800 ${O}px ${FONT}`;
        n.textAlign = q;
        n.textBaseline = 'middle';
        n.lineJoin = 'round';
        n.strokeStyle = INK;
        n.lineWidth = O / 4;
        n.strokeText(T, P, E, Z);
        n.fillStyle = N;
        n.fillText(T, P, E, Z);
      };
    n.fillStyle = '#38231a';
    n.fillRect(0, 0, t, 46);
    n.strokeStyle = INK;
    n.lineWidth = 3;
    n.strokeRect(-4, -4, t + 8, 50);
    u(this.mine, o - 28, d, 15, '#fff6dc', 'right', h);
    u(r.foe, o + 28, d, 15, '#fff6dc', 'left', h);
    u('VS', o, 23, 15, '#ffd04a');
    let b = Math.max(l.a, l.b) * 1.08,
      m = (T?: any) => 1 - (1 - Math.max(0, Math.min(1, T))) ** 2,
      g = i < 0 ? [0, 0] : [(l.a / b) * m(f / TURN_TIME), (l.b / b) * m((f - TURN_TIME) / TURN_TIME)];
    for (let T of [0, 1]) {
      let P = T ? o + 28 : o - 28 - h;
      n.fillStyle = '#1d0f07';
      n.beginPath();
      n.roundRect(P, 26, h, 14, 7);
      n.fill();
      let E = Math.max(0, (h - 5) * g[T]);
      if (E > 2) {
        n.fillStyle = T ? '#e8554a' : '#7fd63a';
        n.beginPath();
        n.roundRect(T ? P + 2.5 : P + h - 2.5 - E, 28.5, E, 9, 4.5);
        n.fill();
      }
    }
    let x = this.over ? 3 : i < 0 ? 0 : s + (f > TURN_TIME * 2 ? 1 : 0),
      M = (T?: any, P?: any, E?: any) => {
        n.beginPath();
        for (let O = 0; O < 10; O++) {
          let N = (O * Math.PI) / 5 - 1.57,
            q = O % 2 ? 4 : 9;
          n.lineTo(T + Math.cos(N) * q, P + Math.sin(N) * q);
        }
        n.closePath();
        n.fillStyle = E ? '#ffd04a' : '#ffffff22';
        n.strokeStyle = INK;
        n.lineWidth = 2;
        n.stroke();
        n.fill();
      },
      v = [0, 0];
    for (let T of r.rounds.slice(0, x)) v[T.a > T.b ? 0 : 1]++;
    for (let T of [0, 1]) for (let P = 0; P < 2; P++) M(o + (T ? 1 : -1) * (40 + P * 24), 84, v[T] > P);
    if (this.over) {
      u(r.won ? 'YOU WIN!' : 'SO CLOSE!', o, 124, 34 * Math.min(1.3, a), r.won ? '#ffd04a' : '#ff9a8a', 'center', t - 20);
      return;
    }
    let y = 124;
    if (i < 0) {
      u('Battle of the bands', o, y, 26 * Math.min(1.3, a), '#ffd04a', 'center', t - 20);
      return;
    }
    u(`Round ${s + 1}: ${l.name}`, o, y, 22 * Math.min(1.3, a), '#ffd04a', 'center', t - 20);
    if (f > TURN_TIME * 2) {
      u(`${l.a > l.b ? this.mine : r.foe} take it!`, o, y + 30, 18, l.a > l.b ? '#c9f29b' : '#ff9a8a', 'center', t - 20);
    }
  }
}
