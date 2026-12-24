/* Fuseline: level construction kit. A map is a plan of rectangles (streets, rooms,
   houses) plus props. The kit turns that into collision brushes and drawable faces,
   so what you see is always what stops you. */
'use strict';
(() => {
  const { World, Rng, DEG, hex, lin, ALL, MOVE, SHOT, SIGHT, NADE } = FL;

  /* s = metres per texture tile, surf = physical surface. Order fixes the texture layer. */
  const MATS = {
    plain: { s: 2, surf: 'stone' }, plaster: { s: 3.2, surf: 'stone' }, plasterOld: { s: 3.6, surf: 'stone' },
    ashlar: { s: 2.4, surf: 'stone' }, brick: { s: 1.7, surf: 'brick' }, concrete: { s: 3.2, surf: 'stone' },
    concFloor: { s: 4, surf: 'stone' }, paving: { s: 3.2, surf: 'stone' }, dirt: { s: 4.5, surf: 'dirt' },
    planks: { s: 1.8, surf: 'wood' }, crate: { s: 1, fit: true, surf: 'wood' }, corrug: { s: 1.6, surf: 'sheet' },
    plate: { s: 2, surf: 'metal' }, tread: { s: 1, surf: 'metal' }, rooftile: { s: 2, surf: 'tile' },
    tiles: { s: 1.2, surf: 'tile' }, salt: { s: 3.4, surf: 'salt' }, snow: { s: 5, surf: 'snow' },
    ice: { s: 4, surf: 'tile' }, asphalt: { s: 3.4, surf: 'stone' }, cloth: { s: 1.4, surf: 'cloth' },
    stripe: { s: 1.2, surf: 'cloth' }, rust: { s: 2, surf: 'metal' }, panel: { s: 2.4, surf: 'sheet' },
    window: { s: 1, fit: true, surf: 'tile' }, shutter: { s: 1, fit: true, surf: 'wood' }, door: { s: 1, fit: true, surf: 'wood' },
    lattice: { s: 1.2, surf: 'stone' }, container: { s: 1.3, surf: 'sheet' }, card: { s: 1, fit: true, surf: 'wood' },
    glow: { s: 1, surf: 'tile' }, water: { s: 5, surf: 'water' }
  };
  Object.keys(MATS).forEach((k, i) => { MATS[k].id = i; MATS[k].name = k; });

  const WHITE = [1, 1, 1];
  const col = c => c == null ? WHITE : typeof c === 'string' || typeof c === 'number' ? lin(hex(c)) : c;
  const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f];

  class Kit {
    constructor(def) {
      this.def = def; this.w = def.w; this.d = def.d; this.base = def.base ?? -8;
      this.world = new World(-3, -3, def.w + 3, def.d + 3);
      this.quads = []; this.hulls = []; this.meshes = []; this.signs = []; this.lamps = []; this.cards = [];
      this.rng = new Rng(def.seed || 7); this.edges = []; this.pools = [];
    }
    /* ---------- drawable faces ---------- */
    poly(pts, o = {}) {
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
      }
      const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return;
      const n = [nx / l, ny / l, nz / l], m = MATS[o.mat || 'plain'];
      if (!m) throw new Error('unknown material ' + o.mat);
      this.quads.push({ p: pts, n, ns: o.ns, mat: m.id, s: o.s || m.s, fit: o.fit ?? m.fit, tint: col(o.tint), em: o.em || 0, wrap: o.wrap, rot: o.rot, flat: o.flat });
    }
    boxVis(x0, y0, z0, x1, y1, z1, o = {}) {
      const sk = o.skip || '', side = o, top = o.top ? { ...o, ...o.top } : o;
      if (!sk.includes('t')) this.poly([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], top);
      if (!sk.includes('b')) this.poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], side);
      if (!sk.includes('s')) this.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], side);
      if (!sk.includes('n')) this.poly([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], side);
      if (!sk.includes('e')) this.poly([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], side);
      if (!sk.includes('w')) this.poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], side);
    }
    box(x0, y0, z0, x1, y1, z1, o = {}) {
      const b = this.world.box(x0, y0, z0, x1, y1, z1, o.surf || MATS[o.mat || 'plain'].surf, o.mask ?? ALL);
      if (o.nav === false) b.noNav = true; b.col = col(o.tint); if (o.mat === 'crate') b.col = shade([0.62, 0.4, 0.2], 1);
      if (!o.hidden) this.boxVis(x0, y0, z0, x1, y1, z1, o);
      return b;
    }
    clip(x0, y0, z0, x1, y1, z1, mask = MOVE) { const b = this.world.box(x0, y0, z0, x1, y1, z1, 'stone', mask); b.noNav = true; return b; }
    /* Any convex solid from its faces (arrays of points); winding is fixed here. */
    solid(faces, o = {}) {
      let c = [0, 0, 0], k = 0, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const f of faces) for (const p of f) { k++; for (let i = 0; i < 3; i++) { c[i] += p[i]; lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } }
      c = c.map(v => v / k);
      const planes = [], out = [];
      for (let f of faces) {
        let n = [0, 0, 0], m = [0, 0, 0];
        f.forEach((a, i) => { const b = f[(i + 1) % f.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); for (let q = 0; q < 3; q++) m[q] += a[q] / f.length; });
        const l = Math.hypot(...n); if (l < 1e-9) continue;
        n = n.map(v => v / l);
        if (n[0] * (m[0] - c[0]) + n[1] * (m[1] - c[1]) + n[2] * (m[2] - c[2]) < 0) { n = n.map(v => -v); f = f.slice().reverse(); }
        planes.push([n[0], n[1], n[2], n[0] * m[0] + n[1] * m[1] + n[2] * m[2]]); out.push([f, n]);
      }
      let b = null;
      if (!o.ghost) { b = this.world.convex(planes, ...lo, ...hi, o.surf || MATS[o.mat || 'plain'].surf, o.mask ?? ALL); if (o.nav === false) b.noNav = true; }
      if (!o.hidden) for (const [f, n] of out) {
        if (o.noBottom && n[1] < -0.9) continue;
        if (o.noTop && n[1] > 0.9) continue;
        const q = n[1] > 0.6 && o.top ? { ...o, ...o.top } : o;
        this.poly(f, q);
      }
      return b;
    }
    prism(axis, pts, a, b, o = {}) {
      const at = axis === 'y' ? (p, v) => [p[0], v, p[1]] : axis === 'x' ? (p, v) => [v, p[1], p[0]] : (p, v) => [p[0], p[1], v];
      const faces = [pts.map(p => at(p, a)), pts.map(p => at(p, b))];
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; faces.push([at(p, a), at(q, a), at(q, b), at(p, b)]); });
      return this.solid(faces, o);
    }
    /* Box rotated about its vertical axis. */
    rbox(cx, y0, cz, w, h, d, yaw, o = {}) {
      if (!yaw) return this.box(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, o);
      const c = Math.cos(yaw), s = Math.sin(yaw), P = (x, z) => [cx + x * c + z * s, cz - x * s + z * c];
      return this.prism('y', [P(-w / 2, d / 2), P(w / 2, d / 2), P(w / 2, -d / 2), P(-w / 2, -d / 2)], y0, y0 + h, o);
    }
    /* Upright round column; r1 is the top radius. Smooth-shaded sides. */
    cyl(cx, cz, r, y0, y1, o = {}) {
      const n = o.segs || 12, r1 = o.r1 ?? r, P = (i, q) => { const a = i / n * Math.PI * 2 + (o.turn || 0); return [cx + Math.cos(a) * q, cz - Math.sin(a) * q]; };
      if (!o.ghost) {
        const k = Math.min(n, 12), hull = []; const R = Math.max(r, r1);
        for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2; hull.push([cx + Math.cos(a) * R, cz - Math.sin(a) * R]); }
        this.prism('y', hull, y0, y1, { ...o, hidden: true });
      }
      const slope = (r - r1) / (y1 - y0);
      for (let i = 0; i < n; i++) {
        const a = P(i, r), b = P(i + 1, r), c = P(i + 1, r1), d = P(i, r1);
        const N = j => { const t = j / n * Math.PI * 2 + (o.turn || 0), l = Math.hypot(1, slope); return [Math.cos(t) / l, slope / l, -Math.sin(t) / l]; };
        this.poly([[a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]], { ...o, ns: o.flat ? null : [N(i), N(i + 1), N(i + 1), N(i)], wrap: [i, n, r * Math.PI * 2] });
      }
      if (!o.noTop && r1 > 0.02) { const t = []; for (let i = 0; i < n; i++) { const p = P(i, r1); t.push([p[0], y1, p[1]]); } this.poly(t, o.top ? { ...o, ...o.top } : o); }
      if (o.under) { const t = []; for (let i = n; i > 0; i--) { const p = P(i, r); t.push([p[0], y0, p[1]]); } this.poly(t, o); }
    }
    ramp(x0, z0, x1, z1, dir, lo, hi, base, o = {}) {
      const p = dir === 'e' ? [[x0, base], [x1, base], [x1, hi], [x0, lo]] : dir === 'w' ? [[x0, base], [x1, base], [x1, lo], [x0, hi]]
        : dir === 's' ? [[z0, base], [z1, base], [z1, hi], [z0, lo]] : [[z0, base], [z1, base], [z1, lo], [z0, hi]];
      const q = lo - base < 0.01 ? p.filter((v, i) => !((dir === 'e' || dir === 's') ? i === 3 : i === 2)) : p;
      return dir === 'e' || dir === 'w' ? this.prism('z', q, z0, z1, o) : this.prism('x', q, x0, x1, o);
    }
    /* Steps you see, with a smooth slope to walk on. */
    stairs(x0, z0, x1, z1, dir, lo, hi, o = {}) {
      const run = dir === 'e' || dir === 'w' ? x1 - x0 : z1 - z0, n = Math.max(2, Math.round((hi - lo) / (o.rise || 0.19))), dh = (hi - lo) / n, dr = run / n;
      this.ramp(x0, z0, x1, z1, dir, lo + dh * 0.35, hi + dh * 0.1, o.base ?? lo - 0.3, { ...o, hidden: true });
      for (let i = 0; i < n; i++) {
        const a = i * dr, b = run, y1 = lo + dh * (i + 1), y0 = o.solidSteps === false ? y1 - dh * 2 : Math.min(lo, o.base ?? lo);
        const v = { mat: o.mat, tint: o.tint, top: o.top, skip: 'b' };
        const Y0 = Math.max(y0, y1 - dh * 1.02);
        if (dir === 'e') { this.boxVis(x0 + a, Y0, z0, x0 + b, y1, z1, { ...v, skip: 'bt' }); this.boxVis(x0 + a, y1 - 0.01, z0, x0 + a + dr, y1, z1, { ...v, skip: 'bnsew' }); }
        if (dir === 'w') { this.boxVis(x0, Y0, z0, x1 - a, y1, z1, { ...v, skip: 'bt' }); this.boxVis(x1 - a - dr, y1 - 0.01, z0, x1 - a, y1, z1, { ...v, skip: 'bnsew' }); }
        if (dir === 's') { this.boxVis(x0, Y0, z0 + a, x1, y1, z1, { ...v, skip: 'bt' }); this.boxVis(x0, y1 - 0.01, z0 + a, x1, y1, z0 + a + dr, { ...v, skip: 'bnsew' }); }
        if (dir === 'n') { this.boxVis(x0, Y0, z0, x1, y1, z1 - a, { ...v, skip: 'bt' }); this.boxVis(x0, y1 - 0.01, z1 - a - dr, x1, y1, z1 - a, { ...v, skip: 'bnsew' }); }
      }
    }
    /* Semi-circular arch filling the top of an opening. axis = direction you walk through. */
    arch(axis, a0, a1, c0, c1, ySpring, yTop, o = {}) {
      const mid = (a0 + a1) / 2, r = (a1 - a0) / 2, n = 8, rise = Math.min(yTop - 0.05 - ySpring, r * (o.rise || 1));
      for (let i = 0; i < n; i++) {
        const t0 = Math.PI * i / n, t1 = Math.PI * (i + 1) / n, xa = mid - Math.cos(t0) * r, xb = mid - Math.cos(t1) * r;
        const ya = ySpring + Math.sin(t0) * rise, yb = ySpring + Math.sin(t1) * rise;
        const p = [[xa, ya], [xb, yb], [xb, yTop], [xa, yTop]];
        this.prism(axis === 'z' ? 'z' : 'x', p, c0, c1, { ...o, noTop: true });
      }
    }
    /* ---------- vertex-lit meshes: curved or small things ---------- */
    mesh(o) { this.meshes.push(o); return o; }
    lathe(cx, cy, cz, prof, o = {}) {
      const n = o.segs || 14, p = [], nn = [], idx = [], uv = [], c = col(o.tint), cc = [];
      const sx = o.sx || 1, sz = o.sz || 1;
      prof.forEach(([r, y, t], j) => {
        const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)];
        let dy = b[1] - a[1], dr = b[0] - a[0]; const l = Math.hypot(dy, dr) || 1;
        const cl = t ? col(t) : c;
        for (let i = 0; i <= n; i++) {
          const u = i / n * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
          p.push(cx + cu * r * sx, cy + y, cz + su * r * sz); nn.push(cu * dy / l, -dr / l, su * dy / l); uv.push(i / n * (o.uw || 3), y); cc.push(...cl);
        }
      });
      for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      return this.mesh({ p, n: nn, uv, c: cc, idx, mat: MATS[o.mat || 'plain'].id, em: o.em || 0 });
    }
    blob(cx, cy, cz, rx, ry, rz, o = {}) {
      const n = o.segs || 10, m = Math.max(4, n >> 1), prof = [];
      for (let j = 0; j <= m; j++) { const a = -Math.PI / 2 + Math.PI * j / m; prof.push([Math.max(0.0001, Math.pow(Math.cos(a), o.sq || 1)), Math.sin(a) * ry]); }
      return this.lathe(cx, cy, cz, prof, { ...o, segs: n, sx: rx, sz: rz });
    }
    /* Round tube through points, for cables, pipes and rails. */
    tube(pts, r, o = {}) {
      const n = o.segs || 6, p = [], nn = [], uv = [], cc = [], idx = [], c = col(o.tint); let len = 0;
      pts.forEach((q, j) => {
        const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
        let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...t) || 1; t = t.map(v => v / l);
        const up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        let s = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const sl = Math.hypot(...s); s = s.map(v => v / sl);
        const w = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
        if (j) len += Math.hypot(q[0] - pts[j - 1][0], q[1] - pts[j - 1][1], q[2] - pts[j - 1][2]);
        for (let i = 0; i <= n; i++) { const u = i / n * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u), N = [0, 1, 2].map(k => s[k] * cu + w[k] * su); p.push(q[0] + N[0] * r, q[1] + N[1] * r, q[2] + N[2] * r); nn.push(...N); uv.push(i / n, len); cc.push(...c); }
      });
      for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      return this.mesh({ p, n: nn, uv, c: cc, idx, mat: MATS[o.mat || 'plain'].id, em: o.em || 0 });
    }
    cable(a, b, sag = 0.6, o = {}) {
      const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t]); }
      this.tube(pts, o.r || 0.018, { tint: '#2b2a2c', segs: 4, ...o }); return pts;
    }
    /* Flat cut-out card: cloth, bunting, leaves. wind = sway amount at each corner. */
    card(pts, art, o = {}) { this.cards.push({ p: pts, art, tint: col(o.tint), wind: o.wind || [0, 0, 0, 0], em: o.em || 0, uv: o.uv }); }
    /* Painted or printed sign. dir = n,s,e,w the sign faces, or 'up' for ground paint. */
    sign(art, x, y, z, w, h, dir, o = {}) { this.signs.push({ art, x, y, z, w, h, dir, tint: col(o.tint), a: o.a ?? 1, yaw: o.yaw || 0 }); }
    lamp(x, y, z, color, power, radius, o = {}) { this.lamps.push({ x, y, z, c: lin(hex(color)), p: power, r: radius, ...o }); }

    /* ---------- the plan ---------- */
    plan(list) {
      const W = this.w, D = this.d, base = this.base;
      const items = [{ r: [0, 0, W, D], solid: true, H: this.def.H || 8, style: this.def.style || {} }, ...list];
      const xs = [...new Set(items.flatMap(i => [i.r[0], i.r[2]]))].sort((a, b) => a - b), zs = [...new Set(items.flatMap(i => [i.r[1], i.r[3]]))].sort((a, b) => a - b);
      const nx = xs.length - 1, nz = zs.length - 1, own = new Int16Array(nx * nz);
      items.forEach((it, k) => { for (let i = 0; i < nz; i++) { if (zs[i] < it.r[1] || zs[i] >= it.r[3]) continue; for (let j = 0; j < nx; j++) if (xs[j] >= it.r[0] && xs[j] < it.r[2]) own[i * nx + j] = k; } });
      const floorAt = (it, x, z) => {
        if (it.solid) return it.H;
        if (!it.ramp) return it.y || 0;
        const [d, a, b] = it.ramp, r = it.r, t = d === 'e' ? (x - r[0]) / (r[2] - r[0]) : d === 'w' ? (r[2] - x) / (r[2] - r[0]) : d === 's' ? (z - r[1]) / (r[3] - r[1]) : (r[3] - z) / (r[3] - r[1]);
        return a + (b - a) * t;
      };
      /* Merge cells with one owner into big rectangles. */
      const used = new Uint8Array(nx * nz);
      for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) {
        if (used[i * nx + j]) continue;
        const k = own[i * nx + j]; let j2 = j, i2 = i;
        while (j2 + 1 < nx && own[i * nx + j2 + 1] === k && !used[i * nx + j2 + 1]) j2++;
        grow: while (i2 + 1 < nz) { for (let q = j; q <= j2; q++) if (own[(i2 + 1) * nx + q] !== k || used[(i2 + 1) * nx + q]) break grow; i2++; }
        for (let a = i; a <= i2; a++) for (let q = j; q <= j2; q++) used[a * nx + q] = 1;
        this._slab(items[k], xs[j], zs[i], xs[j2 + 1], zs[i2 + 1], floorAt, base);
      }
      /* Vertical faces wherever solid meets air across a cell border. */
      const air = it => it.solid ? [['H', 1e6]] : it.roof ? [['f', it.roof[0]], [it.roof[1], 1e6]] : [['f', 1e6]];
      const sol = it => it.solid ? [[-1e6, 'H', 'wall']] : it.roof ? [[-1e6, 'f', 'floor'], [it.roof[0], it.roof[1], 'roof']] : [[-1e6, 'f', 'floor']];
      const val = (v, it, x, z) => v === 'H' ? it.H : v === 'f' ? floorAt(it, x, z) : v;
      const emit = (A, B, x0, z0, x1, z1, dir) => {
        for (const [al, ah] of air(A)) for (const [bl, bh, kind] of sol(B)) {
          const lo0 = Math.max(val(al, A, x0, z0), val(bl, B, x0, z0)), hi0 = Math.min(val(ah, A, x0, z0), val(bh, B, x0, z0));
          const lo1 = Math.max(val(al, A, x1, z1), val(bl, B, x1, z1)), hi1 = Math.min(val(ah, A, x1, z1), val(bh, B, x1, z1));
          if (hi0 - lo0 < 0.005 && hi1 - lo1 < 0.005) continue;
          this._wall(A, B, kind, x0, z0, x1, z1, lo0, Math.max(hi0, lo0), lo1, Math.max(hi1, lo1), dir, (!!A.roof || !!A.indoor) && al === 'f');
        }
      };
      for (let i = 0; i <= nz; i++) { // borders running along x
        for (let j = 0; j < nx;) {
          const a = i > 0 ? own[(i - 1) * nx + j] : -1, b = i < nz ? own[i * nx + j] : -1; let e = j + 1;
          while (e < nx && (i > 0 ? own[(i - 1) * nx + e] : -1) === a && (i < nz ? own[i * nx + e] : -1) === b) e++;
          if (a !== b && a >= 0 && b >= 0) { emit(items[a], items[b], xs[j], zs[i], xs[e], zs[i], 'n'); emit(items[b], items[a], xs[j], zs[i], xs[e], zs[i], 's'); }
          j = e;
        }
      }
      for (let j = 0; j <= nx; j++) { // borders running along z
        for (let i = 0; i < nz;) {
          const a = j > 0 ? own[i * nx + j - 1] : -1, b = j < nx ? own[i * nx + j] : -1; let e = i + 1;
          while (e < nz && (j > 0 ? own[e * nx + j - 1] : -1) === a && (j < nx ? own[e * nx + j] : -1) === b) e++;
          if (a !== b && a >= 0 && b >= 0) { emit(items[a], items[b], xs[j], zs[i], xs[j], zs[e], 'w'); emit(items[b], items[a], xs[j], zs[i], xs[j], zs[e], 'e'); }
          i = e;
        }
      }
      this.items = items;
    }
    _slab(it, x0, z0, x1, z1, floorAt, base) {
      if (it.solid) {
        const b = this.world.box(x0, base, z0, x1, it.H, z1, MATS[it.style.mat || 'plaster'].surf); b.noNav = it.H > 2.2; this.hulls.push([x0, base, z0, x1, it.H, z1]); b.col = col(it.style.tint); b.top = col((it.style.roof || { tint: '#b9a88f' }).tint);
        this.poly([[x0, it.H, z1], [x1, it.H, z1], [x1, it.H, z0], [x0, it.H, z0]], it.style.roof || { mat: 'concFloor', tint: '#b9a88f' });
        return;
      }
      const fl = it.floor || { mat: 'paving' }, surf = MATS[fl.mat || 'paving'].surf;
      if (it.ramp) {
        const [d] = it.ramp, lo = Math.min(floorAt(it, x0, z0), floorAt(it, x1, z1)), hi = Math.max(floorAt(it, x0, z0), floorAt(it, x1, z1));
        if (it.steps) this.stairs(x0, z0, x1, z1, d, lo, hi, { mat: fl.mat || 'paving', tint: fl.tint, base, rise: it.rise });
        else this.ramp(x0, z0, x1, z1, d, lo, hi, base, { mat: fl.mat || 'paving', tint: fl.tint, noBottom: true });
      } else {
        const g = this.world.box(x0, base, z0, x1, it.y || 0, z1, surf); g.col = col(fl.tint);
        if (it.floor !== null) { const y = it.y || 0; this.poly([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], fl); }
      }
      if (it.roof) {
        const [a, b] = it.roof, br = this.world.box(x0, a, z0, x1, b, z1, MATS[(it.ceil || {}).mat || 'planks'].surf); br.noNav = b > 3; this.hulls.push([x0, a, z0, x1, b, z1]); br.col = col((it.ceil || { tint: '#cbbfae' }).tint);
        this.poly([[x0, a, z0], [x1, a, z0], [x1, a, z1], [x0, a, z1]], it.ceil || { mat: 'plaster', tint: '#cbbfae' });
        this.poly([[x0, b, z1], [x1, b, z1], [x1, b, z0], [x0, b, z0]], it.over || (it.style || {}).roof || { mat: 'concFloor', tint: '#b9a88f' });
      }
    }
    _wall(A, B, kind, x0, z0, x1, z1, lo0, hi0, lo1, hi1, dir, inside) {
      const st = B.style || {}, face = inside ? (A.wall || { mat: 'plaster' }) : kind === 'floor' ? (B.riser || { mat: 'ashlar' }) : kind === 'roof' && !B.style ? (B.wall || { mat: 'plaster' }) : { mat: st.mat || 'plaster', tint: st.tint };
      let p = [[x0, lo0, z0], [x1, lo1, z1], [x1, hi1, z1], [x0, hi0, z0]];
      if (dir === 'n' || dir === 'e') p = [[x1, lo1, z1], [x0, lo0, z0], [x0, hi0, z0], [x1, hi1, z1]];
      this.poly(p, face);
      const flat = Math.abs(lo0 - lo1) < 0.01 && Math.abs(hi0 - hi1) < 0.01;
      const e = { x0, z0, x1, z1, lo: lo0, hi: hi0, dir, L: Math.hypot(x1 - x0, z1 - z0), A, B, kind, inside, flat };
      this.edges.push(e);
      if (inside) { if (A.trim !== null && flat && kind === 'wall') this._skirting(e, A.trim || {}); } else if (kind !== 'floor' && B.style && flat) this._dress(e, st);
    }
    /* Box in wall-local space: s along the wall, y up, d out of the wall. */
    wbox(e, s0, s1, y0, y1, d0, d1, o = {}) {
      const X = (s, d) => e.dir === 'n' || e.dir === 's' ? [e.x0 + s, e.z0 + (e.dir === 's' ? d : -d)] : [e.x0 + (e.dir === 'e' ? d : -d), e.z0 + s];
      const a = X(s0, d0), b = X(s1, d1), back = { n: 's', s: 'n', e: 'w', w: 'e' }[e.dir];
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
      const op = { ...o, skip: (o.skip || '') + (d0 <= 0.001 ? back : '') };
      if (o.solid) this.box(x0, y0, z0, x1, y1, z1, op); else this.boxVis(x0, y0, z0, x1, y1, z1, op);
    }
    _skirting(e, t) {
      if (e.L < 0.3 || e.hi - e.lo < 1) return;
      this.wbox(e, 0, e.L, e.lo, e.lo + 0.14, 0, 0.03, { mat: t.mat || 'plain', tint: t.tint || '#6d5a48', skip: 'b' });
    }
    /* Street-side detail for a house front: plinth, bands, cornice, windows, doors, balconies. */
    _dress(e, st) {
      const L = e.L, y0 = e.lo, y1 = e.hi, h = y1 - y0, r = this.rng, trim = st.trim || '#efe6d6', bs = st.base || { mat: 'ashlar', tint: '#c9b391' };
      const top = Math.abs(y1 - (e.B.solid ? e.B.H : e.B.roof[1])) < 0.02;
      if (L < 0.2 || st.bare) return;
      if (e.kind === 'wall' && h > 1.6 && bs) this.wbox(e, 0, L, y0, y0 + (st.baseH || 0.55), 0, 0.06, { ...bs, skip: 'b' });
      if (top && h > 1.2 && st.cornice !== false) {
        this.wbox(e, 0, L, y1 - 0.42, y1 - 0.2, 0, 0.12, { mat: 'plain', tint: trim });
        this.wbox(e, 0, L, y1 - 0.2, y1 + 0.02, 0, 0.24, { mat: 'plain', tint: trim });
        if (st.parapet !== false) this.wbox(e, 0, L, y1, y1 + 0.55, -0.22, 0.02, { mat: st.mat || 'plaster', tint: st.tint, skip: 'b' });
      }
      if (h > 5 && st.band !== false) this.wbox(e, 0, L, y0 + 3.3, y0 + 3.46, 0, 0.07, { mat: 'plain', tint: trim });
      if (e.kind !== 'wall' || st.win === 'none') return;
      const n = Math.floor((L - 0.5) / (st.gap || 2.7)); if (n < 1) return;
      const step = L / n, up = h > 5.4;
      for (let i = 0; i < n; i++) {
        const c = step * (i + 0.5), X = e.dir === 'n' || e.dir === 's' ? e.x0 + c : e.x0, Z = e.dir === 'n' || e.dir === 's' ? e.z0 : e.z0 + c;
        if ((this.def.plain || []).some(q => X >= q[0] && X <= q[2] && Z >= q[1] && Z <= q[3])) continue;
        const t = r.next();
        if (h > 2.7) {
          if (t < (st.doors ?? 0.2)) this._door(e, c, y0, st); else if (t < 0.78) this._window(e, c, y0 + 1.05, 1.0, 1.35, st);
        }
        if (up && r.next() < 0.82) { if (r.next() < (st.balcony ?? 0)) this._balcony(e, c, y0 + 3.7, st); else this._window(e, c, y0 + 4.15, 0.95, 1.4, st); }
      }
    }
    _window(e, c, y, w, h, st) {
      const t = st.trim || '#efe6d6', r = this.rng, a = c - w / 2, b = c + w / 2;
      this.wbox(e, a, b, y, y + h, 0, 0.012, { mat: st.pane || 'window', tint: st.glass || '#ffffff' });
      this.wbox(e, a - 0.1, a, y - 0.06, y + h + 0.1, 0, 0.09, { mat: 'plain', tint: t }); this.wbox(e, b, b + 0.1, y - 0.06, y + h + 0.1, 0, 0.09, { mat: 'plain', tint: t });
      this.wbox(e, a - 0.16, b + 0.16, y + h, y + h + 0.13, 0, 0.14, { mat: 'plain', tint: t }); this.wbox(e, a - 0.14, b + 0.14, y - 0.1, y, 0, 0.17, { mat: 'plain', tint: t });
      if (st.win === 'shutter' && r.chance(0.75)) {
        const s = st.shutter || '#2f6f73';
        this.wbox(e, a - 0.1 - w * 0.5, a - 0.1, y, y + h, 0.02, 0.07, { mat: 'shutter', tint: s }); this.wbox(e, b + 0.1, b + 0.1 + w * 0.5, y, y + h, 0.02, 0.07, { mat: 'shutter', tint: s });
      } else if (st.win === 'hood') this.wbox(e, a - 0.22, b + 0.22, y + h + 0.12, y + h + 0.2, 0, 0.42, { mat: 'plain', tint: t });
    }
    _door(e, c, y, st) {
      const t = st.trim || '#efe6d6', w = 1.1, a = c - w / 2, b = c + w / 2;
      this.wbox(e, a, b, y, y + 2.15, 0, 0.03, { mat: 'door', tint: st.door || '#7a5436', skip: 'b' });
      this.wbox(e, a - 0.14, a, y, y + 2.25, 0, 0.12, { mat: 'plain', tint: t, skip: 'b' }); this.wbox(e, b, b + 0.14, y, y + 2.25, 0, 0.12, { mat: 'plain', tint: t, skip: 'b' });
      this.wbox(e, a - 0.2, b + 0.2, y + 2.15, y + 2.36, 0, 0.18, { mat: 'plain', tint: t });
      this.wbox(e, a - 0.1, b + 0.1, y, y + 0.09, 0, 0.3, { mat: 'ashlar', skip: 'b' });
    }
    _balcony(e, c, y, st) {
      const t = st.trim || '#efe6d6', w = 1.9, a = c - w / 2, b = c + w / 2, d = 0.75;
      this.wbox(e, a, b, y, y + 0.16, 0, d, { mat: 'plain', tint: t });
      this.wbox(e, a + 0.12, a + 0.3, y - 0.4, y, 0, d * 0.7, { mat: 'plain', tint: t }); this.wbox(e, b - 0.3, b - 0.12, y - 0.4, y, 0, d * 0.7, { mat: 'plain', tint: t });
      this.wbox(e, a, b, y + 0.16, y + 0.8, d - 0.07, d, { mat: 'lattice', tint: t });
      this.wbox(e, a, a + 0.07, y + 0.16, y + 0.8, 0, d, { mat: 'lattice', tint: t }); this.wbox(e, b - 0.07, b, y + 0.16, y + 0.8, 0, d, { mat: 'lattice', tint: t });
      for (const s of [a, b - 0.1]) this.wbox(e, s, s + 0.1, y + 0.8, y + 2.1, d - 0.1, d, { mat: 'plain', tint: t });
      this.wbox(e, a - 0.15, b + 0.15, y + 2.1, y + 2.22, 0, d + 0.18, { mat: 'plain', tint: t });
      this.wbox(e, a + 0.05, b - 0.05, y + 2.22, y + 2.42, 0, d - 0.05, { mat: st.mat || 'plaster', tint: st.tint });
      this.wbox(e, c - 0.45, c + 0.45, y + 0.16, y + 2.0, 0, 0.02, { mat: 'door', tint: st.door || '#7a5436' });
    }

    /* ---------- props ---------- */
    crate(x, z, y, s, yaw = 0, o = {}) { this.rbox(x, y, z, s, o.h || s, o.d || s, yaw, { mat: 'crate', tint: o.tint, skip: 'b', noBottom: true, ...o }); }
    barrel(x, z, y = 0, o = {}) {
      const c = o.tint || '#7b3f2a', h = o.h || 0.95, r = o.r || 0.32;
      this.cyl(x, z, r, y, y + h, { mat: o.mat || 'rust', tint: c, segs: 14, surf: 'metal', top: { mat: 'plate', tint: c } });
      for (const k of [0.02, 0.34, 0.66, 0.97]) this.lathe(x, y + h * k, z, [[r, -0.025], [r + 0.022, -0.015], [r + 0.022, 0.015], [r, 0.025]], { tint: shade(col(c), 0.8), segs: 14 });
    }
    sack(x, z, y, yaw = 0, o = {}) {
      const c = Math.cos(yaw), s = Math.sin(yaw), w = 0.42, d = 0.26;
      const m = this.blob(0, 0, 0, w, 0.17, d, { mat: 'cloth', tint: o.tint || '#c9b48a', segs: 10, sq: 0.5 });
      for (let i = 0; i < m.p.length; i += 3) { const a = m.p[i], b = m.p[i + 2], nx = m.n[i], nz = m.n[i + 2]; m.p[i] = x + a * c + b * s; m.p[i + 1] += y + 0.16; m.p[i + 2] = z - a * s + b * c; m.n[i] = nx * c + nz * s; m.n[i + 2] = -nx * s + nz * c; }
    }
    sacks(x, z, y, n, yaw = 0, o = {}) { // wall of stacked sacks, n long, with one solid block behind the look
      const c = Math.cos(yaw), s = Math.sin(yaw), rows = o.rows || 3, L = n * 0.78;
      for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2 ? 1 : 0); i++) { const a = -L / 2 + 0.39 + i * 0.78 + (r % 2 ? 0.39 : 0); this.sack(x + a * c, z - a * s, y + r * 0.3, yaw + this.rng.range(-0.08, 0.08), { tint: shade(col(o.tint || '#c9b48a'), this.rng.range(0.85, 1.08)) }); }
      this.rbox(x, y, z, L - 0.1, rows * 0.3 + 0.02, 0.46, yaw, { hidden: true, surf: 'dirt', mat: 'cloth' });
    }
    pot(x, z, y = 0, s = 1, o = {}) {
      const t = o.tint || '#b4603c';
      this.lathe(x, y, z, [[0.0001, 0], [0.16 * s, 0], [0.3 * s, 0.22 * s], [0.34 * s, 0.42 * s], [0.25 * s, 0.62 * s], [0.13 * s, 0.7 * s], [0.13 * s, 0.76 * s], [0.18 * s, 0.82 * s], [0.13 * s, 0.82 * s], [0.1 * s, 0.7 * s, '#2a1a14']], { tint: t, segs: 14 });
      if (s > 0.8) this.cyl(x, z, 0.3 * s, y, y + 0.75 * s, { hidden: true, segs: 8, surf: 'tile', noTop: true });
    }
    awning(x0, z0, x1, z1, yHi, yLo, dir, tint, o = {}) {
      const t = 0.05, v = { mat: o.mat || 'stripe', tint, mask: SHOT | SIGHT | NADE, surf: 'cloth', nav: false };
      if (dir === 's') this.prism('x', [[z0, yHi], [z1, yLo], [z1, yLo + t], [z0, yHi + t]], x0, x1, v);
      if (dir === 'n') this.prism('x', [[z1, yHi], [z0, yLo], [z0, yLo + t], [z1, yHi + t]], x0, x1, v);
      if (dir === 'e') this.prism('z', [[x0, yHi], [x1, yLo], [x1, yLo + t], [x0, yHi + t]], z0, z1, v);
      if (dir === 'w') this.prism('z', [[x1, yHi], [x0, yLo], [x0, yLo + t], [x1, yHi + t]], z0, z1, v);
      if (o.poles !== false) { const P = dir === 's' ? [[x0 + 0.05, z1 - 0.05], [x1 - 0.05, z1 - 0.05]] : dir === 'n' ? [[x0 + 0.05, z0 + 0.05], [x1 - 0.05, z0 + 0.05]] : dir === 'e' ? [[x1 - 0.05, z0 + 0.05], [x1 - 0.05, z1 - 0.05]] : [[x0 + 0.05, z0 + 0.05], [x0 + 0.05, z1 - 0.05]]; for (const [a, b] of P) this.boxVis(a - 0.035, o.y || 0, b - 0.035, a + 0.035, yLo + 0.02, b + 0.035, { mat: 'planks', tint: '#8a6a4a' }); }
    }
    table(x0, z0, x1, z1, y, h, o = {}) {
      this.box(x0, y + h - 0.08, z0, x1, y + h, z1, { mat: 'planks', tint: o.tint || '#a37a4e', nav: false });
      for (const [a, b] of [[x0 + 0.06, z0 + 0.06], [x1 - 0.14, z0 + 0.06], [x0 + 0.06, z1 - 0.14], [x1 - 0.14, z1 - 0.14]]) this.boxVis(a, y, b, a + 0.08, y + h - 0.08, b + 0.08, { mat: 'planks', tint: o.tint || '#8a6440', skip: 'bt' });
      this.clip(x0, y, z0, x1, y + h - 0.08, z1);
    }
    pillar(x, z, y0, y1, r, o = {}) {
      const v = { mat: o.mat || 'ashlar', tint: o.tint }, t = { mat: 'plain', tint: o.trim || '#e9dcc4' };
      this.box(x - r * 1.25, y0, z - r * 1.25, x + r * 1.25, y0 + 0.22, z + r * 1.25, { ...t, skip: 'b' });
      if (o.square) this.box(x - r, y0 + 0.22, z - r, x + r, y1 - 0.2, z + r, { ...v, skip: 'bt' }); else this.cyl(x, z, r, y0 + 0.22, y1 - 0.2, { ...v, segs: 14, noTop: true });
      this.box(x - r * 1.3, y1 - 0.2, z - r * 1.3, x + r * 1.3, y1, z + r * 1.3, { ...t, nav: false });
    }
    /* Loose heap you can climb: salt, snow or clay. */
    mound(x, z, r, h, y = 0, o = {}) {
      const n = 14, rt = r * 0.16, P = (i, q) => { const a = i / n * Math.PI * 2 + (o.turn || 0); return [x + Math.cos(a) * q, z - Math.sin(a) * q]; }, base = [], top = [], sides = [];
      for (let i = 0; i < n; i++) { const a = P(i, r), b = P(i + 1, r), c = P(i + 1, rt), d = P(i, rt); base.push([a[0], y - 0.05, a[1]]); top.push([d[0], y + h, d[1]]); sides.push([[a[0], y - 0.05, a[1]], [b[0], y - 0.05, b[1]], [c[0], y + h, c[1]], [d[0], y + h, d[1]]]); }
      this.solid([base, top, ...sides], { mat: o.mat || 'salt', hidden: true }); const sl = (r - rt) / h, l = Math.hypot(1, sl), N = i => { const a = i / n * Math.PI * 2 + (o.turn || 0); return [Math.cos(a) / l, sl / l, -Math.sin(a) / l]; };
      sides.forEach((f, i) => this.poly(f, { mat: o.mat || 'salt', tint: o.tint, ns: [N(i), N(i + 1), N(i + 1), N(i)] })); this.poly(top, { mat: o.mat || 'salt', tint: o.tint });
    }
    container(x0, z0, x1, z1, y, h, tint, o = {}) {
      this.box(x0, y, z0, x1, y + h, z1, { mat: 'container', tint, skip: 'b', nav: o.nav ?? false, top: { mat: 'plate', tint } }); const t = shade(col(tint), 0.72);
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) this.boxVis(a - 0.05, y, b - 0.05, a + 0.05, y + h + 0.03, b + 0.05, { mat: 'plate', tint: t, skip: 'b' });
      for (const q of [y, y + h - 0.12]) { this.boxVis(x0 - 0.03, q, z0 - 0.03, x1 + 0.03, q + 0.15, z0 + 0.02, { mat: 'plate', tint: t }); this.boxVis(x0 - 0.03, q, z1 - 0.02, x1 + 0.03, q + 0.15, z1 + 0.03, { mat: 'plate', tint: t }); this.boxVis(x0 - 0.03, q, z0, x0 + 0.02, q + 0.15, z1, { mat: 'plate', tint: t }); this.boxVis(x1 - 0.02, q, z0, x1 + 0.03, q + 0.15, z1, { mat: 'plate', tint: t }); }
      const long = x1 - x0 > z1 - z0; for (const s of [0.28, 0.72]) if (long) this.boxVis(x1, y + 0.1, z0 + (z1 - z0) * s - 0.03, x1 + 0.05, y + h - 0.1, z0 + (z1 - z0) * s + 0.03, { mat: 'plate', tint: '#d8d8d2' }); else this.boxVis(x0 + (x1 - x0) * s - 0.03, y + 0.1, z1, x0 + (x1 - x0) * s + 0.03, y + h - 0.1, z1 + 0.05, { mat: 'plate', tint: '#d8d8d2' });
    }
    /* Street or yard lamp on a pole. */
    post(x, z, y, h, color, power, o = {}) {
      this.box(x - 0.07, y, z - 0.07, x + 0.07, y + h, z + 0.07, { mat: 'plate', tint: o.tint || '#3c4448', nav: false }); const dx = o.dx || 0, dz = o.dz || 0;
      this.tube([[x, y + h - 0.05, z], [x + dx * 0.5, y + h + 0.12, z + dz * 0.5], [x + dx, y + h + 0.05, z + dz]], 0.04, { mat: 'plate', tint: o.tint || '#3c4448' }); this.boxVis(x + dx - 0.2, y + h - 0.02, z + dz - 0.2, x + dx + 0.2, y + h + 0.1, z + dz + 0.2, { mat: 'plate', tint: '#59636a' }); this.boxVis(x + dx - 0.15, y + h - 0.05, z + dz - 0.15, x + dx + 0.15, y + h - 0.02, z + dz + 0.15, { mat: 'glow', tint: color, em: 5 }); this.lamp(x + dx, y + h - 0.25, z + dz, color, power, o.r || 15);
    }
    tubeLight(x0, z0, x1, z1, y, color, power, o = {}) { this.boxVis(x0 - 0.09, y - 0.05, z0 - 0.09, x1 + 0.09, y + 0.03, z1 + 0.09, { mat: 'plate', tint: '#d5dadb' }); this.boxVis(x0 - 0.04, y - 0.08, z0 - 0.04, x1 + 0.04, y - 0.05, z1 + 0.04, { mat: 'glow', tint: color, em: o.em || 4 }); this.lamp((x0 + x1) / 2, y - 0.28, (z0 + z1) / 2, color, power, o.r || 11); }
    /* Tall shelving with goods; gaps between the goods let bullets and eyes through. */
    rack(x0, z0, x1, z1, y, h, o = {}) {
      const long = x1 - x0 > z1 - z0, L = long ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 2.2)), t = o.tint || '#c8622e';
      for (let i = 0; i <= n; i++) { const a = (long ? x0 : z0) + L * i / n; for (const b of long ? [z0, z1] : [x0, x1]) { const X = long ? a : b, Z = long ? b : a; this.box(X - 0.05, y, Z - 0.05, X + 0.05, y + h, Z + 0.05, { mat: 'plate', tint: t, nav: false }); } }
      for (let q = 0.12; q < h; q += 1.25) { this.box(x0, y + q, z0, x1, y + q + 0.07, z1, { mat: 'plate', tint: '#8d9698', nav: false, mask: SHOT | NADE }); for (let i = 0; i < n; i++) { if (this.rng.chance(0.18)) continue; const a = (long ? x0 : z0) + L * (i + 0.08) / n, b = (long ? x0 : z0) + L * (i + 0.92 - this.rng.range(0, 0.25)) / n, hh = Math.min(this.rng.range(0.55, 1.05), h - q - 0.1), c = this.rng.pick(o.goods || ['#c9a06a', '#b98a58', '#8fb4c4', '#d9d4c6']); if (hh < 0.3) continue; if (long) this.box(a, y + q + 0.07, z0 + 0.08, b, y + q + 0.07 + hh, z1 - 0.08, { mat: 'card', tint: c, nav: false }); else this.box(x0 + 0.08, y + q + 0.07, a, x1 - 0.08, y + q + 0.07 + hh, b, { mat: 'card', tint: c, nav: false }); } }
      this.clip(x0, y, z0, x1, y + h, z1);
    }
    rail(x0, z0, x1, z1, y, h = 1, o = {}) { // open railing: stops feet, not bullets or sight
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.4)), t = o.tint || '#4c5558';
      for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; this.boxVis(x - 0.03, y, z - 0.03, x + 0.03, y + h, z + 0.03, { mat: 'plate', tint: t, skip: 'b' }); }
      for (const k of [1, 0.52]) this.tube([[x0, y + h * k, z0], [x1, y + h * k, z1]], 0.03, { tint: t, mat: 'plate' });
      this.clip(Math.min(x0, x1) - 0.05, y, Math.min(z0, z1) - 0.05, Math.max(x0, x1) + 0.05, y + h, Math.max(z0, z1) + 0.05);
    }
  }
  Object.assign(FL, { Kit, MATS, matCol: col, shade });
  FL.maps = {};
})();
