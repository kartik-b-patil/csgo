/* Fuseline: collision world. Everything solid is a convex brush, stored as planes
   and swept against a moving box, so walls, ramps, rotated crates and columns all
   share one trace. */
'use strict';
(() => {
  const EPS = 0.002, CELL = 4;
  /* What a brush stops. */
  const MOVE = 1, SHOT = 2, SIGHT = 4, NADE = 8, ALL = 15;
  /* Surface types: resist = penetration cost per metre, snd = footstep and impact family. */
  const SURF = {
    stone: { resist: 3.4, snd: 'stone', dust: [0.78, 0.72, 0.62] },
    brick: { resist: 3.0, snd: 'stone', dust: [0.72, 0.42, 0.32] },
    dirt: { resist: 4.0, snd: 'dirt', dust: [0.62, 0.5, 0.36] },
    salt: { resist: 3.2, snd: 'dirt', dust: [0.95, 0.96, 0.98] },
    snow: { resist: 2.4, snd: 'snow', dust: [0.92, 0.95, 1.0] },
    wood: { resist: 0.9, snd: 'wood', dust: [0.66, 0.48, 0.3] },
    metal: { resist: 2.2, snd: 'metal', dust: [1.0, 0.8, 0.45] },
    sheet: { resist: 1.2, snd: 'metal', dust: [1.0, 0.8, 0.45] },
    cloth: { resist: 0.4, snd: 'dirt', dust: [0.8, 0.7, 0.6] },
    tile: { resist: 2.4, snd: 'stone', dust: [0.88, 0.9, 0.9] },
    water: { resist: 2.0, snd: 'water', dust: [0.7, 0.85, 0.9] }
  };

  class World {
    constructor(x0, z0, x1, z1) {
      this.x0 = x0; this.z0 = z0; this.x1 = x1; this.z1 = z1;
      this.nx = Math.ceil((x1 - x0) / CELL) + 1; this.nz = Math.ceil((z1 - z0) / CELL) + 1;
      this.brushes = []; this.cells = null; this.stamp = 1;
    }
    box(x0, y0, z0, x1, y1, z1, surf = 'stone', mask = ALL) {
      const b = { box: true, x0, y0, z0, x1, y1, z1, planes: null, surf: SURF[surf] || SURF.stone, mask, stamp: 0, id: this.brushes.length };
      this.brushes.push(b);
      return b;
    }
    /* planes: [nx, ny, nz, d] with n.p <= d inside. The six box planes are added as bevels. */
    convex(planes, x0, y0, z0, x1, y1, z1, surf = 'stone', mask = ALL) {
      const p = planes.concat([[1, 0, 0, x1], [-1, 0, 0, -x0], [0, 1, 0, y1], [0, -1, 0, -y0], [0, 0, 1, z1], [0, 0, -1, -z0]]);
      const f = new Float64Array(p.length * 4);
      p.forEach((q, i) => f.set(q, i * 4));
      const b = { box: false, x0, y0, z0, x1, y1, z1, planes: f, surf: SURF[surf] || SURF.stone, mask, stamp: 0, id: this.brushes.length };
      this.brushes.push(b);
      return b;
    }
    build() {
      this.cells = Array.from({ length: this.nx * this.nz }, () => []);
      for (const b of this.brushes) {
        const ax = Math.max(0, Math.floor((b.x0 - this.x0) / CELL)), bx = Math.min(this.nx - 1, Math.floor((b.x1 - this.x0) / CELL));
        const az = Math.max(0, Math.floor((b.z0 - this.z0) / CELL)), bz = Math.min(this.nz - 1, Math.floor((b.z1 - this.z0) / CELL));
        for (let i = az; i <= bz; i++) for (let j = ax; j <= bx; j++) this.cells[i * this.nx + j].push(b);
      }
      return this;
    }
    /* Clip a swept box (or a ray when h = 0) against one brush; updates T when it is nearer. */
    _clip(b, ax, ay, az, dx, dy, dz, hx, hy, hz, T) {
      let enter = -1, leave = 1, nx = 0, ny = 0, nz = 0, startOut = false, getOut = false;
      if (b.box) {
        for (let k = 0; k < 6; k++) {
          let d1, d2;
          if (k === 0) { d1 = ax - (b.x1 + hx); d2 = d1 + dx; }
          else if (k === 1) { d1 = (b.x0 - hx) - ax; d2 = d1 - dx; }
          else if (k === 2) { d1 = ay - (b.y1 + hy); d2 = d1 + dy; }
          else if (k === 3) { d1 = (b.y0 - hy) - ay; d2 = d1 - dy; }
          else if (k === 4) { d1 = az - (b.z1 + hz); d2 = d1 + dz; }
          else { d1 = (b.z0 - hz) - az; d2 = d1 - dz; }
          if (d2 > 0) getOut = true;
          if (d1 > 0) startOut = true;
          if (d1 > 0 && (d2 >= EPS || d2 >= d1)) return;
          if (d1 <= 0 && d2 <= 0) continue;
          if (d1 > d2) {
            let f = (d1 - EPS) / (d1 - d2); if (f < 0) f = 0;
            if (f > enter) { enter = f; nx = k === 0 ? 1 : k === 1 ? -1 : 0; ny = k === 2 ? 1 : k === 3 ? -1 : 0; nz = k === 4 ? 1 : k === 5 ? -1 : 0; }
          } else { let f = (d1 + EPS) / (d1 - d2); if (f > 1) f = 1; if (f < leave) leave = f; }
        }
      } else {
        const P = b.planes;
        for (let i = 0; i < P.length; i += 4) {
          const px = P[i], py = P[i + 1], pz = P[i + 2];
          const dist = P[i + 3] + Math.abs(px) * hx + Math.abs(py) * hy + Math.abs(pz) * hz;
          const d1 = px * ax + py * ay + pz * az - dist, d2 = d1 + px * dx + py * dy + pz * dz;
          if (d2 > 0) getOut = true;
          if (d1 > 0) startOut = true;
          if (d1 > 0 && (d2 >= EPS || d2 >= d1)) return;
          if (d1 <= 0 && d2 <= 0) continue;
          if (d1 > d2) {
            let f = (d1 - EPS) / (d1 - d2); if (f < 0) f = 0;
            if (f > enter) { enter = f; nx = px; ny = py; nz = pz; }
          } else { let f = (d1 + EPS) / (d1 - d2); if (f > 1) f = 1; if (f < leave) leave = f; }
        }
      }
      if (!startOut) { T.start = true; if (!getOut) { T.all = true; T.f = 0; T.b = b; } return; }
      if (enter < leave && enter > -1 && enter < T.f) { T.f = enter < 0 ? 0 : enter; T.nx = nx; T.ny = ny; T.nz = nz; T.b = b; }
    }
    /* Move a box with half extents (hx,hy,hz) from a to b. */
    trace(ax, ay, az, bx, by, bz, hx, hy, hz, mask = MOVE, T = {}) {
      T.f = 1; T.b = null; T.start = false; T.all = false; T.nx = T.ny = T.nz = 0;
      const lx = Math.min(ax, bx) - hx - EPS, ux = Math.max(ax, bx) + hx + EPS, ly = Math.min(ay, by) - hy - EPS, uy = Math.max(ay, by) + hy + EPS,
        lz = Math.min(az, bz) - hz - EPS, uz = Math.max(az, bz) + hz + EPS;
      const i0 = Math.max(0, Math.floor((lz - this.z0) / CELL)), i1 = Math.min(this.nz - 1, Math.floor((uz - this.z0) / CELL));
      const j0 = Math.max(0, Math.floor((lx - this.x0) / CELL)), j1 = Math.min(this.nx - 1, Math.floor((ux - this.x0) / CELL));
      const st = ++this.stamp, dx = bx - ax, dy = by - ay, dz = bz - az;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const c = this.cells[i * this.nx + j];
        for (let k = 0; k < c.length; k++) {
          const b = c[k];
          if (b.stamp === st || !(b.mask & mask)) continue;
          b.stamp = st;
          if (b.x0 > ux || b.x1 < lx || b.y0 > uy || b.y1 < ly || b.z0 > uz || b.z1 < lz) continue;
          this._clip(b, ax, ay, az, dx, dy, dz, hx, hy, hz, T);
        }
      }
      T.x = ax + dx * T.f; T.y = ay + dy * T.f; T.z = az + dz * T.f;
      return T;
    }
    /* Thin ray, walked cell by cell. */
    ray(ax, ay, az, bx, by, bz, mask = SHOT, T = {}) {
      T.f = 1; T.b = null; T.start = false; T.all = false; T.nx = T.ny = T.nz = 0;
      const dx = bx - ax, dy = by - ay, dz = bz - az, st = ++this.stamp;
      let j = Math.floor((ax - this.x0) / CELL), i = Math.floor((az - this.z0) / CELL);
      const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
      let tx = dx ? ((j + (dx > 0 ? 1 : 0)) * CELL + this.x0 - ax) / dx : Infinity, tz = dz ? ((i + (dz > 0 ? 1 : 0)) * CELL + this.z0 - az) / dz : Infinity;
      const ddx = dx ? Math.abs(CELL / dx) : Infinity, ddz = dz ? Math.abs(CELL / dz) : Infinity;
      for (let n = 0; n < 200; n++) {
        if (i >= 0 && j >= 0 && i < this.nz && j < this.nx) {
          const c = this.cells[i * this.nx + j];
          for (let k = 0; k < c.length; k++) {
            const b = c[k];
            if (b.stamp === st || !(b.mask & mask)) continue;
            b.stamp = st;
            this._clip(b, ax, ay, az, dx, dy, dz, 0, 0, 0, T);
          }
        }
        const t = tx < tz ? tx : tz;
        if (T.f <= t || t >= 1) break;
        if (tx < tz) { tx += ddx; j += sx; } else { tz += ddz; i += sz; }
      }
      T.x = ax + dx * T.f; T.y = ay + dy * T.f; T.z = az + dz * T.f;
      return T;
    }
    clear(ax, ay, az, bx, by, bz, mask = SIGHT) { const T = this.ray(ax, ay, az, bx, by, bz, mask, TT); return T.f >= 1 && !T.start; }
    /* True when a box of half extents h at p touches something solid. */
    solid(x, y, z, hx = 0, hy = 0, hz = 0, mask = MOVE) {
      const i0 = Math.max(0, Math.floor((z - hz - this.z0) / CELL)), i1 = Math.min(this.nz - 1, Math.floor((z + hz - this.z0) / CELL));
      const j0 = Math.max(0, Math.floor((x - hx - this.x0) / CELL)), j1 = Math.min(this.nx - 1, Math.floor((x + hx - this.x0) / CELL));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const c = this.cells[i * this.nx + j];
        for (let k = 0; k < c.length; k++) {
          const b = c[k];
          if (!(b.mask & mask) || b.x0 >= x + hx || b.x1 <= x - hx || b.y0 >= y + hy || b.y1 <= y - hy || b.z0 >= z + hz || b.z1 <= z - hz) continue;
          if (b.box) return true;
          const P = b.planes; let inside = true;
          for (let q = 0; q < P.length; q += 4) {
            if (P[q] * x + P[q + 1] * y + P[q + 2] * z - P[q + 3] - Math.abs(P[q]) * hx - Math.abs(P[q + 1]) * hy - Math.abs(P[q + 2]) * hz >= 0) { inside = false; break; }
          }
          if (inside) return true;
        }
      }
      return false;
    }
    /* Distance a ray travels inside brush b, starting at its entry point. */
    thickness(b, x, y, z, dx, dy, dz) {
      let out = 99;
      if (b.box) {
        if (dx) out = Math.min(out, ((dx > 0 ? b.x1 : b.x0) - x) / dx);
        if (dy) out = Math.min(out, ((dy > 0 ? b.y1 : b.y0) - y) / dy);
        if (dz) out = Math.min(out, ((dz > 0 ? b.z1 : b.z0) - z) / dz);
      } else {
        const P = b.planes;
        for (let i = 0; i < P.length; i += 4) {
          const v = P[i] * dx + P[i + 1] * dy + P[i + 2] * dz;
          if (v > 1e-6) out = Math.min(out, (P[i + 3] - P[i] * x - P[i + 1] * y - P[i + 2] * z) / v);
        }
      }
      return Math.max(0, out);
    }
    /* Height of brush b's upper surface at (x, z), or -Infinity when outside its footprint. */
    topAt(b, x, z) {
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return -Infinity;
      if (b.box) return b.y1;
      const P = b.planes; let hi = Infinity;
      for (let i = 0; i < P.length; i += 4) {
        const v = P[i] * x + P[i + 2] * z - P[i + 3];
        if (P[i + 1] > 1e-6) hi = Math.min(hi, -v / P[i + 1]);
        else if (Math.abs(P[i + 1]) <= 1e-6 && v > 1e-6) return -Infinity;
      }
      return hi;
    }
  }
  const TT = {};
  Object.assign(FL, { World, SURF, MOVE, SHOT, SIGHT, NADE, ALL, CELL });
})();
