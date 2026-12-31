/* Fuseline: navigation grid built from the collision world, plus path search. */
'use strict';
(() => {
  const { MOVE, SIGHT, clamp } = FL;
  const S = 0.5, HW = 0.38, STAND = 1.83, DUCK = 1.37, STEP = 0.46;
  const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1];

  class Nav {
    constructor(world, w, d, seeds) {
      this.world = world; this.nx = Math.round(w / S); this.nz = Math.round(d / S);
      const cols = Array.from({ length: this.nx * this.nz }, () => null);
      const X = [], Y = [], Z = [], DU = [];
      const T = {};
      for (let i = 0; i < this.nz; i++) for (let j = 0; j < this.nx; j++) {
        const x = (j + 0.5) * S, z = (i + 0.5) * S, cell = world.cells[Math.floor((z - world.z0) / FL.CELL) * world.nx + Math.floor((x - world.x0) / FL.CELL)];
        const tops = [];
        for (const b of cell) {
          if (!(b.mask & MOVE) || b.noNav) continue;
          const t = world.topAt(b, x, z);
          if (t > -50 && !tops.some(v => Math.abs(v - t) < 0.12)) tops.push(t);
        }
        for (const y of tops) {
          const lift = y + STEP, hh = (STAND - STEP) / 2;
          let duck = 0;
          if (world.solid(x, y + 0.06, z, 0.02, 0.02, 0.02)) continue; // buried in another brush
          if (world.solid(x, lift + hh, z, HW, hh, HW)) {
            const dh = (DUCK - STEP) / 2;
            if (world.solid(x, lift + dh, z, HW, dh, HW)) continue;
            duck = 1;
          }
          (cols[i * this.nx + j] ||= []).push(X.length); X.push(x); Y.push(y); Z.push(z); DU.push(duck);
        }
      }
      const n = X.length, link = new Int32Array(n * 8).fill(-1), drop = new Map();
      const at = (j, i) => j < 0 || i < 0 || j >= this.nx || i >= this.nz ? null : cols[i * this.nx + j];
      for (let a = 0; a < n; a++) {
        const j = Math.floor(X[a] / S), i = Math.floor(Z[a] / S);
        for (let k = 0; k < 8; k++) {
          const c = at(j + DX[k], i + DZ[k]); let ok = false;
          if (c) for (const b of c) {
            const dy = Y[b] - Y[a]; if (Math.abs(dy) > (k & 1 ? 0.68 : 0.5)) continue;
            const hi = Math.max(Y[a], Y[b]) + STEP, h = ((DU[a] || DU[b] ? DUCK : STAND) - STEP) / 2 - 0.02;
            world.trace(X[a], hi + h, Z[a], X[b], hi + h, Z[b], HW - 0.02, h, HW - 0.02, MOVE, T);
            if (T.f >= 1 && !T.start) { link[a * 8 + k] = b; ok = true; break; }
          }
          if (ok) continue;
          for (let q = 1; q <= 3 && !ok; q++) { // step off a ledge, one way
            const c2 = at(j + DX[k] * q, i + DZ[k] * q); if (!c2) continue;
            for (const b of c2) {
              const dy = Y[a] - Y[b]; if (dy < 0.55 || dy > 3.4) continue;
              const hy = Y[a] + 0.95 + 0.05;
              world.trace(X[a], hy, Z[a], X[b], hy, Z[b], HW - 0.03, 0.88, HW - 0.03, MOVE, T); if (T.f < 1 || T.start) continue;
              world.trace(X[b], hy, Z[b], X[b], Y[b] + 0.95, Z[b], HW - 0.03, 0.85, HW - 0.03, MOVE, T); if (T.f < 0.96) continue;
              const l = drop.get(a) || []; if (l.length < 3) { l.push(b); drop.set(a, l); } ok = true; break;
            }
          }
        }
      }
      /* Keep only nodes connected to the spawn points. */
      this.X = X; this.Y = Y; this.Z = Z; this.duck = DU; this.link = link; this.drop = drop; this.cols = cols; this.n = n;
      const keep = new Uint8Array(n), q = [];
      for (const s of seeds) { const a = this.nearest(s[0], s[2] ?? 0, s[1], 6); if (a >= 0 && !keep[a]) { keep[a] = 1; q.push(a); } }
      while (q.length) { const a = q.pop(); for (let k = 0; k < 8; k++) { const b = link[a * 8 + k]; if (b >= 0 && !keep[b]) { keep[b] = 1; q.push(b); } } for (const b of drop.get(a) || []) if (!keep[b]) { keep[b] = 1; q.push(b); } }
      /* A node reached only by dropping must also have a way out. */
      const rev = Array.from({ length: n }, () => []);
      for (let a = 0; a < n; a++) { for (let k = 0; k < 8; k++) if (link[a * 8 + k] >= 0) rev[link[a * 8 + k]].push(a); for (const b of drop.get(a) || []) rev[b].push(a); }
      const back = new Uint8Array(n);
      for (const s of seeds) { const a = this.nearest(s[0], s[2] ?? 0, s[1], 6); if (a >= 0 && !back[a]) { back[a] = 1; q.push(a); } }
      while (q.length) { const a = q.pop(); for (const b of rev[a]) if (!back[b]) { back[b] = 1; q.push(b); } }
      this.ok = keep.map((v, i) => v & back[i]);
      for (let a = 0; a < n; a++) for (let k = 0; k < 8; k++) { const b = link[a * 8 + k]; if (b >= 0 && !this.ok[b]) link[a * 8 + k] = -1; }
      for (const [a, l] of drop) drop.set(a, l.filter(b => this.ok[b]));
      this.cols = cols.map(c => { if (!c) return null; const f = c.filter(a => this.ok[a]); return f.length ? f : null; });
      /* Distance from walls, so paths keep off corners. */
      const wd = this.wd = new Float32Array(n).fill(99); let cur = [];
      for (let a = 0; a < n; a++) { if (!this.ok[a]) continue; for (let k = 0; k < 8; k++) if (link[a * 8 + k] < 0) { wd[a] = 0; cur.push(a); break; } }
      for (let d = 1; d <= 6 && cur.length; d++) { const nxt = []; for (const a of cur) for (let k = 0; k < 8; k++) { const b = link[a * 8 + k]; if (b >= 0 && wd[b] > d) { wd[b] = d; nxt.push(b); } } cur = nxt; }
      this.heat = new Float32Array(n); // extra cost: fire, recent deaths
      const W = this.sw = Math.ceil(this.nx * S / 6) + 1; this.sq = new Uint16Array(n); for (let a = 0; a < n; a++) this.sq[a] = Math.floor(this.Z[a] / 6) * W + Math.floor(this.X[a] / 6); // the square of six metres it is in
      this.g = new Float32Array(n); this.from = new Int32Array(n); this.mark = new Uint32Array(n); this.done = new Uint32Array(n); this.count = { n: 0 };
      this.heap = new Int32Array(n * 2 + 16); this.hf = new Float32Array(n * 2 + 16);
      this.list = []; for (let a = 0; a < n; a++) if (this.ok[a]) this.list.push(a);
    }
    /* The same grid for another match on this map. Only the fire costs are its own. */
    twin() { const o = Object.create(this); o.heat = new Float32Array(this.n); return o; }
    nearest(x, y, z, reach = 4) {
      const j0 = Math.floor(x / S), i0 = Math.floor(z / S); let best = -1, bd = 1e9;
      for (let r = 0; r <= reach; r++) {
        for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || i < 0 || j < 0 || i >= this.nz || j >= this.nx) continue;
          const c = this.cols[i * this.nx + j]; if (!c) continue;
          for (const a of c) { if (this.ok && !this.ok[a]) continue; const dy = this.Y[a] - y, d = (this.X[a] - x) ** 2 + (this.Z[a] - z) ** 2 + dy * dy * (dy > 0.6 ? 9 : 2.5); if (d < bd) { bd = d; best = a; } }
        }
        if (best >= 0 && bd < (r * S) ** 2) break;
      }
      return best;
    }
    /* A* from node a to node b. opt.noise varies routes between bots; opt.avoid(n) adds cost. */
    path(a, b, opt = {}) {
      if (a < 0 || b < 0) return null;
      const { X, Y, Z, link, drop, wd, duck, g, from, mark, done, heap, hf, heat } = this, t = ++this.count.n;
      const noise = opt.noise || 0, seed = opt.seed || 0, avoid = opt.avoid, max = opt.max || 1e9, { sq, sw } = this, taste = noise ? new Float64Array(sw * (Math.ceil(this.nz * S / 6) + 1)) : null; if (noise) for (let i = 0; i < taste.length; i++) { const h = Math.sin((i % sw) * 12.99 + Math.floor(i / sw) * 78.23 + seed * 3.17) * 43758.5; taste[i] = noise * (h - Math.floor(h)); }
      const H = n => { const dx = Math.abs(X[n] - X[b]), dz = Math.abs(Z[n] - Z[b]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.abs(Y[n] - Y[b]) * 0.3; };
      let size = 0;
      const push = (n, f) => { let i = size++; while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = n; hf[i] = f; };
      const pop = () => {
        const n = heap[0], f = hf[--size], m = heap[size]; let i = 0;
        for (;;) { let c = i * 2 + 1; if (c >= size) break; if (c + 1 < size && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; }
        heap[i] = m; hf[i] = f; return n;
      };
      let c = a;
      const relax = (n, len) => {
        if (done[n] === t) return;
        let m = 1 + Math.max(0, 3 - wd[n]) * 0.28 + heat[n] + (duck[n] ? 0.6 : 0);
        if (noise) m += taste[sq[n]];
        if (avoid) m += avoid(n);
        const v = g[c] + len * m;
        if (v < max && (mark[n] !== t || v < g[n])) { mark[n] = t; g[n] = v; from[n] = c; push(n, v + H(n)); }
      };
      g[a] = 0; from[a] = -1; mark[a] = t; push(a, H(a));
      while (size) {
        c = pop(); if (done[c] === t) continue; done[c] = t;
        if (c === b) { const p = []; for (let n = b; n >= 0; n = from[n]) p.push(n); this.cost = g[b]; return p.reverse(); }
        for (let k = 0; k < 8; k++) { const n = link[c * 8 + k]; if (n >= 0) relax(n, (k & 1 ? 0.7071 : 0.5) + Math.abs(Y[n] - Y[c]) * 0.3); }
        const dr = drop.get(c); if (dr) for (const n of dr) relax(n, 1.6 + (Y[c] - Y[n]) * 0.9);
      }
      return null;
    }
    /* Can a body walk the straight line between two points? */
    walkable(x0, y0, z0, x1, z1) {
      let a = this.nearest(x0, y0, z0, 1); if (a < 0) return false;
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 0.25);
      for (let i = 1; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n, j = Math.floor(x / S), k = Math.floor(z / S);
        if (j === Math.floor(this.X[a] / S) && k === Math.floor(this.Z[a] / S)) continue;
        let nx = -1; for (let q = 0; q < 8; q++) { const b = this.link[a * 8 + q]; if (b >= 0 && Math.floor(this.X[b] / S) === j && Math.floor(this.Z[b] / S) === k) { nx = b; break; } }
        if (nx < 0 || this.wd[nx] < 0.5 && this.wd[a] < 0.5 && L > 3) return false;
        a = nx;
      }
      return true;
    }
    /* All nodes within walking distance r of a, as [node, distance]. */
    flood(a, r) {
      if (a < 0) return [];
      const seen = new Map([[a, 0]]), out = []; let q = [a];
      while (q.length) {
        const nx = [];
        for (const c of q) { const d = seen.get(c); out.push([c, d]); for (let k = 0; k < 8; k++) { const n = this.link[c * 8 + k]; if (n < 0) continue; const v = d + (k & 1 ? 0.7071 : 0.5); if (v <= r && (!seen.has(n))) { seen.set(n, v); nx.push(n); } } }
        q = nx;
      }
      return out;
    }
    random(rng, f) { for (let i = 0; i < 60; i++) { const a = this.list[rng.int(this.list.length)]; if (!f || f(a)) return a; } return this.list[0]; }
  }
  Object.assign(FL, { Nav, NAV_S: S });
})();
