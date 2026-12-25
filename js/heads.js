/* Fuseline: the heads of the people who play, after the choices in looks.js. The face is a picture laid over the front of
   the head: the person's photo, or one painted here. Same space as the bodies in models.js, looking along -z. */
'use strict';
(() => {
  const { Rng, FACE, SHADES, CLOTHS, clamp, lerp, smooth, hex, lin } = FL;
  const PIC = { w: 0.168, h: 0.21, y: 1.545 }; // the part of the head that the picture covers, in metres
  const EYE = 1.672, MOUTH = 1.607;            // where a photo has to have its eyes and its mouth
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const bump = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
  /* Reads a table of [at, value, ...] rows as a smooth curve. */
  const curve = (rows, at, col = 1) => {
    const n = rows.length - 1;
    let i = rows.findIndex(r => r[0] > at) - 1;
    if (i === -2) i = n - 1;
    i = clamp(i, 0, n - 1);
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map(k => rows[clamp(k, 0, n)][col]);
    const t = clamp((at - rows[i][0]) / (rows[i + 1][0] - rows[i][0]), 0, 1);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  };

  /* ---------- the shape of a head ---------- */

  /* Rings from under the jaw to the crown: number, height, half the width, depth in front, depth behind. */
  const MAN = [[1.585, 0.03, 0.02, 0.045], [1.566, 0.04, 0.052, 0.05], [1.557, 0.034, 0.072, 0.046], [1.562, 0.04, 0.083, 0.05],
    [1.575, 0.052, 0.0885, 0.056], [1.592, 0.06, 0.0865, 0.064], [1.607, 0.0645, 0.089, 0.07], [1.628, 0.0685, 0.0885, 0.08],
    [1.65, 0.0715, 0.089, 0.09], [1.672, 0.0725, 0.088, 0.096], [1.69, 0.0735, 0.0912, 0.099], [1.712, 0.0745, 0.0915, 0.101],
    [1.735, 0.074, 0.0875, 0.1], [1.757, 0.069, 0.0775, 0.094], [1.776, 0.059, 0.062, 0.081], [1.791, 0.043, 0.042, 0.06],
    [1.8, 0.023, 0.021, 0.033], [1.802, 0, 0, 0.006]].map((r, i) => [i, ...r]);
  const WOMAN = MAN.map(([i, y, x, f, b]) => [i, y + (i > 1 && i < 5 ? 0.003 : 0), x * (i < 3 ? 0.86 : i < 7 ? 0.89 : 0.955),
    f - (i > 1 && i < 6 ? 0.0035 : 0.002), b * 0.975]);
  /* How far the nose stands out, from its root down to the lip. */
  const NOSE = [[1.612, 0], [1.62, 0.002], [1.626, 0.011], [1.633, 0.0215], [1.64, 0.02], [1.655, 0.0125], [1.672, 0.0065], [1.686, 0.002], [1.7, 0]];

  /* The way straight up from the scalp at a point of the head. */
  const away = p => { const n = [p[0] / 0.0055, (p[1] - 1.7) / 0.0105, p[2] / 0.009], l = Math.hypot(...n) || 1; return n.map(v => v / l); };

  /* fine: made for looking at from close up. In a match, fewer triangles do. */
  class Head {
    constructor(look, fine = true) {
      this.look = look;
      this.fine = fine;
      this.woman = look.body === 1;
      this.beard = look.photo ? 0 : look.beard; // a photo has its own
      this.R = this.woman ? WOMAN : MAN;
    }
    /* The bare skull at ring s and angle a. 0 is the front, a grows to the person's left. */
    skull(s, a) {
      const [y, w, f, b] = [1, 2, 3, 4].map(c => curve(this.R, s, c)), c = Math.cos(a), e = 0.94;
      return [w * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e, y, (c > 0 ? -f : b) * Math.abs(c) ** e];
    }
    /* The ring at a height, above the chin. */
    ring(y) {
      let lo = 3, hi = 17;
      for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (curve(this.R, m, 1) < y) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }
    /* What a face adds to the skull, straight ahead, in metres. */
    features(x, y) {
      const w = this.woman, X = Math.abs(x), wide = lerp(0.0062, 0.0105, smooth(1.67, 1.636, y));
      return curve(NOSE, y) * (w ? 0.84 : 1) * Math.exp(-((x / wide) ** 2)) + 0.0055 * bump(X, y, 0.0115, 1.631, 0.0055, 0.0065)
        - 0.008 * bump(X, y, 0.031, EYE + 0.001, 0.0165, 0.011) + 0.0035 * bump(X, y, 0.031, EYE - 0.001, 0.0105, 0.0075)
        + (w ? 0.0012 : 0.0034) * bump(X, y, 0.027, 1.691, 0.019, 0.006) + (w ? 0.0048 : 0.0038) * bump(x, y, 0, 1.6115, 0.017, 0.0048)
        + (w ? 0.0052 : 0.004) * bump(x, y, 0, 1.6015, 0.0145, 0.005) + 0.0025 * bump(x, y, 0, 1.572, 0.013, 0.009)
        + 0.003 * bump(X, y, 0.044, 1.651, 0.016, 0.013);
    }
    /* How much of a beard grows at a point of the face: 0 to 1. a is the angle there. */
    growth(x, y, a) {
      const X = Math.abs(x), A = Math.abs(a), kind = this.beard;
      if (!kind || A > 1.95) return 0;
      const lip = Math.hypot(x / 0.025, (y - MOUTH) / 0.01), clear = smooth(0.92, 1.12, lip);
      const wide = kind === 2 ? 0.0275 : 0.04, sink = 6 * X * X, ends = smooth(wide + 0.0045, wide - 0.0035, X);
      const over = ends * smooth(1.6085, 1.6125, y + sink) * smooth(1.6275, 1.622, y + sink + X * 0.08) * (1 - 0.35 * bump(X, 0, 0, 0, 0.0035, 1));
      if (kind === 2) return over * clear;
      const top = curve([[0, 1.5935], [0.014, 1.5945], [0.026, 1.612], [0.034, 1.622], [0.05, 1.619], [0.06, 1.628], [0.075, 1.65]], X);
      const back = curve([[1.56, 1.85], [1.585, 1.72], [1.61, 1.52], [1.635, 1.42], [1.67, 1.38]], y);
      const side = Math.max(smooth(top + 0.0055, top - 0.0045, y), smooth(1.08, 1.26, A) * smooth(1.676, 1.658, y));
      return Math.max(over, side * smooth(back + 0.08, back - 0.08, A)) * clear;
    }
    /* How much of the picture shows at a point: all of it in the middle, nothing towards ears and hair. */
    shows(x, y, a) {
      const u = x / PIC.w / 0.45, v = ((y - PIC.y) / PIC.h - 0.5) / 0.505;
      return smooth(1, 0.74, Math.hypot(u, v)) * smooth(0.12, 0.45, Math.cos(a));
    }

    /* ---------- the parts ---------- */

    face(m) {
      const skin = lin(hex(this.look.skin)), hair = lin(hex(SHADES[this.look.shade])), deep = [0, 0.5, 1, 1.5, 2, 2.5], from = m.v.length;
      const { fine } = this, main = fine ? Array.from({ length: 36 }, (_, i) => 3 + i * 0.25) : [3, 3.5, 4, 4.5, 5, 5.4, 5.8, 6.1, 6.4, 6.7, 6.95, 7.2, 7.5, 7.9, 8.4, 8.8, 9.2, 9.6, 10, 10.6, 11.3];
      const rows = [...deep, ...main, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5, 16, 17].filter((s, i) => fine || s < 12 || i % 2), cols = fine ? (this.beard ? 97 : 65) : 47;
      const angle = i => { const u = i / (cols - 1) * 2 - 1; return Math.PI * (0.55 * u + 0.45 * u ** 3); };
      const shaved = FL.LOOKS.hair[this.look.hair] === 'Shaved', long = this.beard === 4 ? 1 : 0, thick = [0, 0, 0.002, 0.0042, 0.008][this.beard];
      m.grid(rows.length, cols, (j, i) => {
        const s = rows[j], a = angle(i), p = this.skull(s, a), front = smooth(0, 0.5, Math.cos(a));
        if (s >= 2.75) p[2] -= this.features(p[0], p[1]) * front;
        const g = this.growth(p[0], Math.max(p[1], 1.566), a);
        if (g > 0) { // a beard makes the jaw larger, and a full one the chin longer
          const low = smooth(1.612, 1.57, p[1]), t = g * (thick + long * low * 0.007 * front);
          p[0] *= 1 + t * 7;
          p[2] -= t * (0.3 + 0.7 * front);
          p[1] -= g * long * low * 0.017 * front;
        }
        return p;
      }, (v, u, p) => {
        const a = Math.atan2(p[0], -p[2] * 0.8), shade = 1 - 0.3 * smooth(1.578, 1.556, p[1]);
        const g = this.growth(p[0], Math.max(p[1], 1.566), a) * (this.beard === 1 ? 0.42 : 0.98);
        const top = shaved ? 0.62 * smooth(-0.009, 0.009, p[1] - this.line(Math.abs(a))) : 0;
        return mix(skin.map(c => c * shade), hair, Math.max(g, top));
      }, 0.06);
      for (let k = from; k < m.v.length; k++) {
        const [x, y, z] = m.v[k][0];
        m.v[k][6] = 0.08 + 0.92 * this.shows(x, y, Math.atan2(x, -z * 0.8)); // more than nothing: this is skin
      }
      const soft = from2 => { for (let k = from2; k < m.v.length; k++) m.v[k][6] = 0.08; }, n = m.v.length;
      if (!/Long|Bob|Headscarf/.test(FL.LOOKS.hair[this.look.hair])) for (const s of [-1, 1]) { // ears
        m.at(s * (this.woman ? 0.0715 : 0.076), 1.654, 0.014, s * 0.42, 0.1);
        m.loft([[-0.03, 0.002, 0.004, 0, -0.005], [-0.027, 0.0045, 0.0085, 0, -0.005], [-0.015, 0.0055, 0.0105, 0, -0.003], [0, 0.0062, 0.0145],
          [0.013, 0.0068, 0.0185, 0, 0.002], [0.023, 0.0055, 0.0165, 0, 0.002], [0.029, 0.0035, 0.01, 0, 0.001], [0.031, 0.001, 0.003]], mix(skin, [0.5, 0.1, 0.06], 0.1), { segs: 14, g: 0.12 });
        m.loft([[-0.013, 0.002, 0.004, s * 0.0045, -0.001], [0, 0.0025, 0.0085, s * 0.005, 0], [0.013, 0.0025, 0.0125, s * 0.0055, 0.002], [0.022, 0.002, 0.009, s * 0.0045, 0.002]],
          skin.map(c => c * 0.62), { segs: 10, g: 0.05 });
      }
      m.at();
      const k = this.woman ? 0.85 : 1;
      m.loft([[1.47, 0.07, 0.072, 0, 0.01], [1.505, 0.059, 0.062, 0, 0.012], [1.54, 0.0545, 0.0585, 0, 0.013], [1.572, 0.054, 0.0585, 0, 0.014],
        [1.606, 0.052, 0.056, 0, 0.018]].map(([y, x, z, ox, oz]) => [y, x * k, z * k, ox, oz]), skin.map(c => c * 0.86),
      { segs: 18, g: 0.2, bf: p => [1, 2, smooth(1.48, 1.56, p[1])] });
      soft(n);
    }

    /* Where hair begins at an angle A from the front: forehead, temple, before and behind the ear, neck. */
    line(A) {
      const w = this.woman;
      return 0.0012 * Math.sin(A * 13) + 0.0008 * Math.sin(A * 23) + curve([[0, 1.741], [0.4, 1.7425], [0.7, 1.739], [0.95, w ? 1.724 : 1.728], [1.12, w ? 1.703 : 1.706],
        [1.28, w ? 1.672 : 1.664], [1.45, 1.668], [1.72, 1.69], [1.95, 1.66], [2.3, 1.612], [3.15, 1.6]], A);
    }
    /* Something that follows the skull from a lower edge up to the crown. edge(a) is the height of that edge, thick(p, t, a)
       how far it stands off, with t from 0 at the edge to 1 at the crown. */
    cap(m, edge, thick, color, { rows = 15, cols = 65, g = 0.25 } = {}) {
      if (!this.fine) { rows = Math.ceil(rows * 0.6); cols = Math.ceil(cols * 0.6) | 1; }
      const at = [], angle = i => (i / (cols - 1) * 2 - 1) * Math.PI;
      for (let i = 0; i < cols; i++) at.push(this.ring(edge(Math.abs(angle(i)), angle(i))));
      m.grid(rows, cols, (j, i) => {
        const a = angle(i), t = j / (rows - 1), p = this.skull(lerp(at[i], 17, t), a);
        const n = away(p), h = thick(p, t, a);
        return p.map((v, q) => v + n[q] * h);
      }, color, g);
    }
    hair(m) {
      const { hair: style, shade, cloth: dye } = this.look, w = this.woman, r = new Rng(9), name = FL.LOOKS.hair[style];
      if (name === 'Bald' || name === 'Shaved') return; // face() colours a shaved head
      const cloth = name === 'Turban' || name === 'Headscarf', base = lin(hex(cloth ? CLOTHS[dye] : SHADES[shade])), strands = Array.from({ length: 97 }, () => r.range(0.85, 1.15));
      const color = (v, u, p) => base.map(c => c * strands[Math.round(u * 96)] * (0.8 + 0.35 * smooth(1.66, 1.8, p[1])));
      const line = A => this.line(A), first = m.v.length;
      let loose = 0; // points at the end that hang free of the head
      const up = p => smooth(1.7, 1.79, p[1]), soft = t => smooth(0, 0.13, t), strand = a => 0.0007 * Math.sin(a * 41) + 0.0005 * Math.sin(a * 67);
      const tail = (pts, rad) => {
        const n = m.v.length, L = pts.length - 1, T = Array.from({ length: L * 5 + 1 }, (_, i) => i / 5), rows = pts.map((p, i) => [i, ...p, rad[i]]);
        m.tube(T.map(t => [1, 2, 3].map(k => curve(rows, t, k))), T.map(t => curve(rows, t, 4)), base.map(c => c * 0.95), { segs: this.fine ? 16 : 9, g: 0.2, up: [1, 0, 0] });
        for (let k = n; k < m.v.length; k++) { const y = m.v[k][0][1]; m.v[k][4] = [2, 1, smooth(1.62, 1.46, y) * 0.8]; }
        loose = m.v.length - n;
      };
      /* Hair that hangs down from the cap, from an angle open on both sides around the back, to height low. */
      const hang = (low, out, open, n = this.fine ? 56 : 32) => m.grid(15, n + 1, (j, i) => {
        const u = i / n * 2 - 1, t = 1 - j / 14, curl = low > 1.5 ? smooth(0.7, 1, t) : 0, y = lerp(1.714, low + 0.012 * curl * u ** 6 + 0.002 * Math.sin(i * 1.3), t);
        const a = Math.PI + u * (Math.PI - open - 0.3 * smooth(1.69, 1.45, y)), p = this.skull(this.ring(Math.max(y, 1.66)), a), e = away([p[0], 1.7, p[2]]);
        const o = out - 0.004 * smooth(1.7, 1.714, y) - 0.007 * curl + strand(a) * 2 + 0.03 * smooth(1.62, 1.48, y) * smooth(0.2, 1, (p[2] + 0.05) / 0.12);
        return [p[0] + e[0] * o, y, p[2] + e[2] * o];
      }, color, 0.25, p => [2, 1, smooth(1.6, 1.45, p[1]) * 0.85]);
      switch (name) {
        case 'Short': this.cap(m, line, (p, t, a) => soft(t) * (0.0055 + 0.008 * up(p)) + strand(a), color); break;
        case 'Side part': {
          const part = p => bump(p[0], 0, -0.03, 0, 0.005, 1) * smooth(1.735, 1.765, p[1]) * smooth(0.06, 0, p[2]);
          this.cap(m, line, (p, t, a) => soft(t) * (0.006 + 0.013 * up(p) * (1 + 0.5 * smooth(-0.05, 0.05, p[0])) + 0.012 * bump(a, t, 0.12, 0.3, 0.75, 0.3)
            - 0.009 * part(p)) + strand(a), color, { rows: 21, cols: 81 });
          break;
        }
        case 'Curly': {
          const locks = Array.from({ length: 210 }, (_, i) => { // spread evenly over the scalp
            const a = i * 2.39996 % (Math.PI * 2) - Math.PI, low = this.ring(line(Math.abs(a)));
            return [...this.skull(lerp(low, 17, 1 - Math.sqrt(1 - (i + 0.5) / 210)), a), r.range(0.0095, 0.0135), r.range(0.7, 1.3)];
          });
          const near = p => { // the lock a point belongs to, and how far up on it the point is
            let best = locks[0], h = -1;
            for (const q of locks) { const e = 1 - ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2) / (q[3] * q[3]); if (e > h) { h = e; best = q; } }
            return [best, Math.sqrt(Math.max(0, h))];
          };
          let last;
          this.cap(m, line, (p, t) => { last = near(p); return soft(t) * (0.005 + 0.012 * up(p) + 0.0125 * last[1]); }, color, { rows: 45, cols: 113, g: 0.08 });
          for (let k = first; k < m.v.length; k++) { const [q, h] = near(m.v[k][0].map((v, i) => (i === 1 ? 1.7 + (v - 1.7) * 0.89 : v * 0.87))); m.v[k][2] = base.map(c => c * q[4] * (0.35 + 0.8 * h)); }
          break;
        }
        case 'Long': case 'Bob': {
          const bob = name === 'Bob', open = bob ? 1.02 : 1.16, out = bob ? 0.0165 : 0.014, side = A => smooth(open - 0.12, open + 0.06, A);
          const front = A => (bob ? lerp(1.708, line(A), smooth(0.75, 1.05, A)) : line(A)), part = p => (bob ? 0 : 0.004 * bump(p[0], 0, 0, 0, 0.005, 1) * smooth(0.06, -0.03, p[2]));
          this.cap(m, A => lerp(front(A), 1.7, side(A)), (p, t, a) => {
            const s1 = side(Math.abs(a));
            return lerp(soft(t) * 0.009, out, s1) + soft(t) * 0.006 * up(p) - part(p) + strand(a);
          }, color, { rows: 19, cols: 81 });
          hang(bob ? 1.566 : 1.405, out, open);
          break;
        }
        case 'Bun':
          this.cap(m, line, (p, t, a) => soft(t) * (0.005 + 0.003 * up(p)) + strand(a), color);
          m.at(0, 1.772, 0.088, 0, -0.75);
          m.loft(Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * 2.9; return [0.004 + Math.sin(a) * 0.027, Math.cos(a) * 0.036 + 0.002, Math.cos(a) * 0.035 + 0.002]; }),
            (v, u) => base.map(c => c * (0.9 + 0.22 * Math.sin(u * 44 + v * 9))), { segs: 36, g: 0.2 });
          m.at();
          break;
        case 'Ponytail':
          this.cap(m, line, (p, t, a) => soft(t) * (0.0055 + 0.004 * up(p)) + strand(a), color);
          tail([[0, 1.748, 0.092], [0, 1.756, 0.122], [0, 1.735, 0.146], [0, 1.68, 0.156], [0, 1.6, 0.152], [0, 1.53, 0.146], [0, 1.47, 0.144]], [0.013, 0.016, 0.022, 0.026, 0.025, 0.018, 0.006]);
          break;
        case 'Turban': {
          const edge = A => curve([[0, 1.744], [0.5, 1.727], [1.1, 1.7], [1.7, 1.692], [2.4, 1.68], [3.15, 1.676]], A);
          this.cap(m, edge, (p, t, a) => {
            const fold = Math.abs(Math.sin((p[1] * 105 + Math.abs(p[0]) * 62 * smooth(0.1, -0.06, p[2])))), high = smooth(0, 0.35, t);
            return 0.007 + high * (0.03 + 0.012 * bump(a, 0, 0, 0, 0.9, 1)) * (1 - 0.35 * smooth(0.75, 1, t)) + 0.0045 * fold * high;
          }, (v, u, p) => base.map(c => c * (0.72 + 0.4 * Math.abs(Math.sin(p[1] * 95 + Math.abs(p[0]) * 58 * smooth(0.1, -0.06, p[2]))))), { rows: 31, cols: 65, g: 0.12 });
          break;
        }
        case 'Headscarf': {
          /* Half of the opening for the face, as an angle, at each height: an oval, narrower at the chin. */
          const open = y => { const q = (y - 1.6488) / 0.0982; return q * q < 1 ? 1.1 * Math.sqrt(1 - q * q) * (q < 0 ? 1 - 0.28 * q * q : 1) : 0; };
          const at = [1.44, 1.455, 1.47, 1.485, 1.5, 1.513, 1.525, 1.536, 1.544, 1.55, 1.5506, 1.553, 1.557, 1.563, 1.572, 1.584, 1.6, 1.62, 1.64, 1.66, 1.68, 1.695, 1.707,
            1.717, 1.7255, 1.7325, 1.738, 1.742, 1.7448, 1.7464, 1.747, 1.7476, 1.756, 1.766, 1.776], top = this.ring(1.776), cols = this.fine ? 57 : 37;
          m.grid(at.length + 6, cols, (j, i) => {
            const y = at[j] ?? 1.776, u = i / (cols - 1) * 2 - 1, a = Math.PI + u * (Math.PI - open(y));
            const p = this.skull(j < at.length ? this.ring(Math.max(y, 1.585)) : lerp(top, 17, (j - at.length + 1) / 6), a), n = away(p), l = Math.hypot(p[0], p[2]) || 1;
            if (y >= 1.6) return p.map((v, k) => v + n[k] * 0.0095);
            const neck = smooth(1.6, 1.52, y), wide = smooth(1.53, 1.44, y);
            const near = lerp(l + 0.0095 + 0.003 * Math.sin(a * 9 + y * 60) * neck, 0.087 + 0.051 * wide + 0.0035 * Math.sin(a * 7), neck); // clear of the collar below
            return [p[0] / l * near, y, p[2] / l * near + 0.008 * neck];
          }, (v, u, p) => base.map(c => c * (0.86 + 0.16 * Math.sin(u * 60 + p[1] * 130) * smooth(1.6, 1.5, p[1]))), 0.12, p => [2, 1, smooth(1.56, 1.46, p[1])]);
          break;
        }
        default:
      }
      if (!cloth) for (let k = first; k < m.v.length - loose; k++) m.v[k][6] = -1; // the shader draws strands on it
    }
    glasses(m) {
      const kind = this.look.glasses, k = this.woman ? 0.955 : 1;
      if (!kind) return;
      const dark = kind === 3, frame = dark ? '#15161a' : '#241d1a', square = kind !== 1, rx = square ? 0.0225 : 0.0195, ry = square ? 0.0165 : 0.0195, q = square ? 0.42 : 1;
      const rim = (a, s) => { const c = Math.cos(a), d = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** q * rx * s, Math.sign(d) * Math.abs(d) ** q * ry * s, 0]; };
      for (const s of [-1, 1]) {
        m.at(s * 0.0315 * k, EYE - 0.003, -0.0985, s * 0.16);
        m.tube(Array.from({ length: 25 }, (_, i) => rim(i / 24 * Math.PI * 2, 1)), dark ? 0.0021 : 0.00165, frame, { segs: 6, g: 0.75, round: false });
        if (dark) m.grid(4, 25, (j, i) => { const p = rim(i / 24 * Math.PI * 2, j / 3); return [p[0], p[1], -0.0035 * (1 - (j / 3) ** 2)]; }, '#07080b', 0.98);
        m.at();
        const X = s * (0.0315 * k + rx * 0.98);
        m.tube([[X, EYE + 0.002, -0.0945], [s * 0.0735 * k, EYE + 0.003, -0.07], [s * 0.0785 * k, EYE + 0.002, -0.02], [s * 0.079 * k, EYE - 0.002, 0.012], [s * 0.077 * k, EYE - 0.016, 0.024]], 0.0016, frame, { segs: 6, g: 0.7 });
      }
      m.tube([[-0.0125, EYE + 0.001, -0.1015], [0, EYE + 0.0045, -0.1045], [0.0125, EYE + 0.001, -0.1015]], 0.0017, frame, { segs: 6, g: 0.75 });
    }
    build(m) {
      m.bone = 2;
      this.face(m);
      this.hair(m);
      this.glasses(m);
      return m;
    }
  }

  /* ---------- a painted face ---------- */

  /* The face of someone without a photo, on a canvas of k times the size of a photo. Measures are in millimetres from the
     middle of the lower edge, going up. */
  function paintFace(look, k = 2) {
    const c = document.createElement('canvas'), w = look.body === 1, head = new Head(look), W = c.width = FACE.w * k, H = c.height = FACE.h * k;
    const g = c.getContext('2d', { willReadFrequently: true }), S = W / (PIC.w * 1000), rgb = (v, a = 1) => `rgba(${v.map(q => Math.round(clamp(q, 0, 1) * 255)).join()},${a})`;
    const skin = hex(look.skin), hair = hex(SHADES[look.shade]), lip = mix(skin, w ? [0.66, 0.2, 0.2] : [0.55, 0.23, 0.2], w ? 0.55 : 0.34);
    g.setTransform(S, 0, 0, -S, W / 2, H);
    g.lineCap = g.lineJoin = 'round';
    g.fillStyle = rgb(skin);
    g.fillRect(-100, 0, 200, 220);
    /* A soft spot of colour, on both sides when it is not in the middle. */
    const spot = (x, y, rx, ry, color, a, how = 'multiply') => {
      for (const s of x ? [-1, 1] : [1]) {
        g.save();
        g.globalCompositeOperation = how;
        g.translate(x * s, y);
        g.scale(rx, ry);
        const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        f.addColorStop(0, rgb(color, a));
        f.addColorStop(0.5, rgb(color, a * 0.5));
        f.addColorStop(1, rgb(color, 0));
        g.fillStyle = f;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      }
    };
    const dusk = [0.42, 0.22, 0.17], light = [1, 0.93, 0.86], red = [0.95, 0.42, 0.36];
    spot(0, 176, 52, 30, light, 0.13, 'soft-light');
    spot(45, 96, 25, 20, red, w ? 0.2 : 0.12);
    spot(31, 131, 27, 17, dusk, w ? 0.3 : 0.38);
    spot(18, 128, 9, 13, dusk, 0.35);
    spot(12, 104, 8, 26, dusk, 0.24);
    spot(68, 62, 30, 62, dusk, 0.34);
    spot(0, 108, 5.5, 32, light, 0.5, 'soft-light');
    spot(0, 91, 9, 8, light, 0.5, 'soft-light');
    spot(48, 106, 20, 10, light, 0.35, 'soft-light');
    spot(0, 79, 17, 7, dusk, 0.5);
    spot(15.5, 86, 4.5, 6, dusk, 0.42);
    spot(6.4, 83, 4.6, 2.9, [0.16, 0.05, 0.04], 0.95);
    spot(0, 47, 19, 6.5, dusk, 0.42);
    spot(0, 29, 13, 10, light, 0.3, 'soft-light');
    spot(26.5, 62, 6, 6, dusk, 0.32);

    /* eyes */
    const tall = w ? 7.3 : 6.2, iris = mix([[0.3, 0.17, 0.09], [0.24, 0.13, 0.07], [0.3, 0.2, 0.1], [0.32, 0.33, 0.2], [0.24, 0.38, 0.46], [0.27, 0.38, 0.27], [0.36, 0.42, 0.46], [0.34, 0.44, 0.52]][look.shade], [0.24, 0.13, 0.07], 0.35);
    for (const s of [-1, 1]) {
      const upper = () => { g.moveTo(s * 16.2, 125.2); g.bezierCurveTo(s * 21, 127 + tall, s * 37, 127.6 + tall, s * 46.5, 128.6); };
      const lower = () => g.bezierCurveTo(s * 40, 121.4, s * 25, 120.6, s * 16.2, 125.2);
      g.save();
      g.beginPath(); upper(); lower(); g.closePath();
      g.fillStyle = '#efe5da';
      g.fill();
      g.clip();
      spot(0, 0, 0.001, 0.001, dusk, 0);
      g.fillStyle = rgb([0.75, 0.38, 0.33], 0.6);
      g.beginPath(); g.arc(s * 17, 125.2, 2.3, 0, 7); g.fill();
      const x = s * 31, y = 127, f = g.createRadialGradient(x, y - 1.5, 0.5, x, y, 6.4);
      f.addColorStop(0, rgb(iris.map(v => v * 1.6)));
      f.addColorStop(0.72, rgb(iris));
      f.addColorStop(1, rgb(iris.map(v => v * 0.35)));
      g.fillStyle = f;
      g.beginPath(); g.arc(x, y, 6.4, 0, 7); g.fill();
      g.fillStyle = '#0d0706';
      g.beginPath(); g.arc(x, y, 2.9, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.beginPath(); g.arc(x + 2, y + 2.4, 1.35, 0, 7); g.fill();
      const v = g.createLinearGradient(0, 128 + tall * 0.72, 0, 126); // the lid throws a shadow on the eye
      v.addColorStop(0, 'rgba(40,18,12,.62)');
      v.addColorStop(1, 'rgba(40,18,12,0)');
      g.fillStyle = v;
      g.fillRect(-60, 110, 120, 40);
      g.restore();
      const stroke = (path, width, color) => { g.beginPath(); path(); g.lineWidth = width; g.strokeStyle = color; g.stroke(); };
      stroke(() => { g.moveTo(s * 16.2, 125.2); lowerBack(g, s); }, 0.9, rgb(mix(skin, [0.25, 0.08, 0.06], 0.55), 0.7));
      stroke(upper, w ? 2.5 : 1.7, 'rgba(28,14,10,.94)');
      if (w) stroke(() => { g.moveTo(s * 43, 130.6); g.quadraticCurveTo(s * 48, 130, s * 51, 133.2); }, 1.5, 'rgba(28,14,10,.94)');
      stroke(() => { g.moveTo(s * 18, 131 + tall * 0.35); g.bezierCurveTo(s * 24, 131.6 + tall, s * 38, 132 + tall, s * 47.5, 132.6); }, 1.1, rgb(mix(skin, [0.2, 0.07, 0.05], 0.6), 0.65));

      /* brows, hair by hair */
      const r = new Rng(3), brow = mix(hair, [0.12, 0.07, 0.05], look.shade > 3 ? 0.45 : 0.15);
      for (let i = 0; i < 90; i++) {
        const t = i / 89, bx = lerp(13, 51, t), by = 141.5 + 7.5 * Math.sin(Math.min(1, t * 1.25) * 1.75) - 5 * Math.max(0, t - 0.62) * 2.3, half = (w ? 1.9 : 3.1) * (1 - t * 0.72) * (0.55 + Math.min(1, t * 6) * 0.45);
        const o = r.range(-half, half), dx = lerp(1.2, 5, t);
        g.beginPath(); g.moveTo(s * bx, by + o - 1); g.lineTo(s * (bx + dx), by + o + lerp(3.4, -0.6, t));
        g.lineWidth = w ? 0.85 : 1.05; g.strokeStyle = rgb(brow.map(q => q * r.range(0.75, 1.15)), 0.85); g.stroke();
      }
    }

    /* mouth */
    const wide = w ? 22 : 24, up = w ? 6.4 : 4.6, down = w ? 8.4 : 6.6;
    const line = () => { g.moveTo(-wide, 63.4); g.bezierCurveTo(-wide * 0.5, 60.6, -5, 62.8, 0, 61.7); g.bezierCurveTo(5, 62.8, wide * 0.5, 60.6, wide, 63.4); };
    const part = (path, color) => { g.beginPath(); line(); path(); g.closePath(); g.fillStyle = color; g.fill(); };
    const rose = g.createLinearGradient(0, 61.5, 0, 61.5 - down);
    rose.addColorStop(0, rgb(lip.map(v => v * 0.9)));
    rose.addColorStop(0.45, rgb(mix(lip, [1, 0.8, 0.75], 0.16)));
    rose.addColorStop(1, rgb(mix(lip, skin, 0.35)));
    part(() => { g.bezierCurveTo(wide * 0.72, 63.6 + up * 0.35, 7, 62 + up * 1.35, 0, 62 + up * 0.72); g.bezierCurveTo(-7, 62 + up * 1.35, -wide * 0.72, 63.6 + up * 0.35, -wide, 63.4); }, rgb(lip.map(v => v * 0.82)));
    part(() => { g.bezierCurveTo(wide * 0.66, 61.4 - down * 0.7, 9, 61.6 - down * 1.1, 0, 61.6 - down); g.bezierCurveTo(-9, 61.6 - down * 1.1, -wide * 0.66, 61.4 - down * 0.7, -wide, 63.4); }, rose);
    g.beginPath(); line();
    g.lineWidth = 1.25; g.strokeStyle = rgb(mix(lip, [0.14, 0.03, 0.03], 0.75), 0.92); g.stroke();

    /* pores, and a beard grown point by point with the same rule as on the model */
    const im = g.getImageData(0, 0, W, H), D = im.data, r = new Rng(5), full = [0, 0.5, 0.95, 0.94, 0.985][head.beard];
    const grain = Float32Array.from({ length: 4096 }, () => r.next()), GX = 80, GY = 100, grow = new Float32Array((GX + 2) * (GY + 2));
    if (head.beard) for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) {
      const X = (i / GX - 0.5) * PIC.w;
      grow[j * (GX + 2) + i] = head.growth(X, PIC.y + (1 - j / GY) * PIC.h, Math.asin(clamp(X / 0.071, -1, 1)));
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, n = grain[(x * 7 + y * 131 + (x * y >> 5)) & 4095], q = 0.975 + n * 0.05;
      let R = D[i] * q, G = D[i + 1] * q, B = D[i + 2] * q;
      if (head.beard) {
        const u = x / W * GX, v = y / H * GY, k0 = (v | 0) * (GX + 2) + (u | 0), fu = u % 1, fv = v % 1;
        const a = lerp(lerp(grow[k0], grow[k0 + 1], fu), lerp(grow[k0 + GX + 2], grow[k0 + GX + 3], fu), fv);
        if (a > 0.01) {
          const hairs = grain[((x + (y >> 3) * 3) * 37 + (y >> 2) * 5) & 4095], e = a * full * (head.beard === 1 ? 0.35 + 0.65 * (n > 0.45) : 0.87 + 0.13 * hairs), t = 0.7 + 0.6 * hairs;
          R = lerp(R, hair[0] * 255 * t, e); G = lerp(G, hair[1] * 255 * t, e); B = lerp(B, hair[2] * 255 * t, e);
        }
      }
      D[i] = R; D[i + 1] = G; D[i + 2] = B;
    }
    g.putImageData(im, 0, 0);
    return c;
  }
  const lowerBack = (g, s) => g.bezierCurveTo(s * 25, 120.6, s * 40, 121.4, s * 46.5, 128.6);

  /* ---------- photos ---------- */

  /* People's photos by address: { picture, ready }. picture is null until it has arrived, and ready is a promise for that. */
  const photos = new Map();
  const photoOf = where => {
    if (!photos.has(where)) {
      const p = { picture: null };
      p.ready = fetch(`api/photo/${where}`).then(r => (r.ok ? r.blob() : Promise.reject(r.status))).then(b => createImageBitmap(b))
        .then(picture => { p.picture = picture; }).catch(() => { setTimeout(() => photos.delete(where), 20000); }); // then try again
      photos.set(where, p);
      if (photos.size > 40) photos.delete(photos.keys().next().value);
    }
    return photos.get(where);
  };

  Object.assign(FL, { PIC, EYE, MOUTH, paintFace, photos, photoOf, buildHead: (m, look, fine) => new Head(look, fine).build(m) });
})();
