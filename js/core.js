/* Fuseline: shared maths, random numbers and small helpers. No DOM use, so the
   simulation files can also run outside a browser. */
'use strict';
globalThis.FL = {};
(() => {
  const PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const wrap = a => { a = (a + PI) % TAU; return a < 0 ? a + PI : a - PI; };
  const hypot2 = (x, z) => Math.sqrt(x * x + z * z);
  const dist3 = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return Math.sqrt(x * x + y * y + z * z); };
  const dist2 = (a, b) => hypot2(a.x - b.x, a.z - b.z);
  /* Yaw 0 looks along -z (north on the plans) and grows to the left. */
  const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
  const fwd = (yaw, pitch, o = {}) => {
    const c = Math.cos(pitch);
    o.x = -Math.sin(yaw) * c; o.y = Math.sin(pitch); o.z = -Math.cos(yaw) * c;
    return o;
  };

  class Rng {
    constructor(seed = 1) { this.s = (seed >>> 0) || 1; }
    next() {
      let t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(n) { return Math.floor(this.next() * n); }
    pick(a) { return a[Math.floor(this.next() * a.length)]; }
    chance(p) { return this.next() < p; }
    gauss() { return Math.sqrt(-2 * Math.log(1 - this.next() * 0.999999)) * Math.cos(TAU * this.next()); }
    shuffle(a) {
      for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1);[a[i], a[j]] = [a[j], a[i]]; }
      return a;
    }
  }

  /* Column-major 4x4 matrices in Float32Array(16). */
  const M4 = {
    make: () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    ident(m) { m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    copy(o, a) { o.set(a); return o; },
    mul(o, a, b) {
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7],
        a8 = a[8], a9 = a[9], a10 = a[10], a11 = a[11], a12 = a[12], a13 = a[13], a14 = a[14], a15 = a[15];
      for (let i = 0; i < 16; i += 4) {
        const x = b[i], y = b[i + 1], z = b[i + 2], w = b[i + 3];
        o[i] = a0 * x + a4 * y + a8 * z + a12 * w;
        o[i + 1] = a1 * x + a5 * y + a9 * z + a13 * w;
        o[i + 2] = a2 * x + a6 * y + a10 * z + a14 * w;
        o[i + 3] = a3 * x + a7 * y + a11 * z + a15 * w;
      }
      return o;
    },
    persp(o, fovy, asp, n, f) {
      const t = 1 / Math.tan(fovy / 2);
      o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
      return o;
    },
    ortho(o, l, r, b, t, n, f) {
      o.fill(0); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    },
    look(o, ex, ey, ez, cx, cy, cz, ux = 0, uy = 1, uz = 0) {
      let zx = ex - cx, zy = ey - cy, zz = ez - cz, l = 1 / (Math.hypot(zx, zy, zz) || 1);
      zx *= l; zy *= l; zz *= l;
      let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
      l = Math.hypot(xx, xy, xz);
      if (l < 1e-5) { xx = 1; xy = 0; xz = 0; l = 1; }
      xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0; o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
      o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
      o[12] = -(xx * ex + xy * ey + xz * ez); o[13] = -(yx * ex + yy * ey + yz * ez); o[14] = -(zx * ex + zy * ey + zz * ez); o[15] = 1;
      return o;
    },
    /* Camera view matrix from eye position and yaw / pitch / roll. */
    view(o, x, y, z, yaw, pitch, roll = 0) {
      const f = fwd(yaw, pitch), cr = Math.cos(roll), sr = Math.sin(roll);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const ux = -f.z * 0 + (0 * f.z - rz * f.y) * 1, uy = rz * f.x - rx * f.z, uz = rx * f.y;
      const Rx = rx * cr + ux * sr, Ry = uy * sr, Rz = rz * cr + uz * sr;
      const Ux = ux * cr - rx * sr, Uy = uy * cr, Uz = uz * cr - rz * sr;
      o[0] = Rx; o[1] = Ux; o[2] = -f.x; o[3] = 0; o[4] = Ry; o[5] = Uy; o[6] = -f.y; o[7] = 0;
      o[8] = Rz; o[9] = Uz; o[10] = -f.z; o[11] = 0;
      o[12] = -(Rx * x + Ry * y + Rz * z); o[13] = -(Ux * x + Uy * y + Uz * z); o[14] = f.x * x + f.y * y + f.z * z; o[15] = 1;
      return o;
    },
    inv(o, m) {
      const a = m, b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4],
        b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6],
        b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12],
        b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
      let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!d) return M4.ident(o);
      d = 1 / d;
      const r = [
        (a[5] * b11 - a[6] * b10 + a[7] * b09) * d, (a[2] * b10 - a[1] * b11 - a[3] * b09) * d,
        (a[13] * b05 - a[14] * b04 + a[15] * b03) * d, (a[10] * b04 - a[9] * b05 - a[11] * b03) * d,
        (a[6] * b08 - a[4] * b11 - a[7] * b07) * d, (a[0] * b11 - a[2] * b08 + a[3] * b07) * d,
        (a[14] * b02 - a[12] * b05 - a[15] * b01) * d, (a[8] * b05 - a[10] * b02 + a[11] * b01) * d,
        (a[4] * b10 - a[5] * b08 + a[7] * b06) * d, (a[1] * b08 - a[0] * b10 - a[3] * b06) * d,
        (a[12] * b04 - a[13] * b02 + a[15] * b00) * d, (a[9] * b02 - a[8] * b04 - a[11] * b00) * d,
        (a[5] * b07 - a[4] * b09 - a[6] * b06) * d, (a[0] * b09 - a[1] * b07 + a[2] * b06) * d,
        (a[13] * b01 - a[12] * b03 - a[14] * b00) * d, (a[8] * b03 - a[9] * b01 + a[10] * b00) * d];
      o.set(r);
      return o;
    },
    /* Translation, then yaw (Y), pitch (X), roll (Z), then uniform scale. */
    trs(o, x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
      o[0] = (cy * cz + sy * sx * sz) * s; o[1] = cx * sz * s; o[2] = (-sy * cz + cy * sx * sz) * s; o[3] = 0;
      o[4] = (-cy * sz + sy * sx * cz) * s; o[5] = cx * cz * s; o[6] = (sy * sz + cy * sx * cz) * s; o[7] = 0;
      o[8] = sy * cx * s; o[9] = -sx * s; o[10] = cy * cx * s; o[11] = 0;
      o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
      return o;
    },
    /* Basis from a point, a Y axis (along the bone) and a Z hint. */
    bone(o, px, py, pz, yx, yy, yz, hx, hy, hz) {
      let l = 1 / (Math.hypot(yx, yy, yz) || 1); yx *= l; yy *= l; yz *= l;
      let xx = yy * hz - yz * hy, xy = yz * hx - yx * hz, xz = yx * hy - yy * hx;
      l = Math.hypot(xx, xy, xz);
      if (l < 1e-5) { xx = 1; xy = 0; xz = 0; l = 1; }
      xx /= l; xy /= l; xz /= l;
      const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx;
      o[0] = xx; o[1] = xy; o[2] = xz; o[3] = 0; o[4] = yx; o[5] = yy; o[6] = yz; o[7] = 0;
      o[8] = zx; o[9] = zy; o[10] = zz; o[11] = 0; o[12] = px; o[13] = py; o[14] = pz; o[15] = 1;
      return o;
    },
    point(m, x, y, z, o = [0, 0, 0]) {
      o[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
      o[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      o[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      return o;
    },
    dir(m, x, y, z, o = [0, 0, 0]) {
      o[0] = m[0] * x + m[4] * y + m[8] * z; o[1] = m[1] * x + m[5] * y + m[9] * z; o[2] = m[2] * x + m[6] * y + m[10] * z;
      return o;
    }
  };

  const hex = h => { const n = typeof h === 'number' ? h : parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const lin = c => c.map(v => Math.pow(v, 2.2));

  Object.assign(FL, { PI, TAU, DEG, clamp, lerp, smooth, wrap, hypot2, dist2, dist3, yawTo, fwd, Rng, M4, hex, lin });
})();
