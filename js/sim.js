/* Fuseline: the game itself. Movement, shooting, grenades, economy and rounds run at a
   fixed 64 steps a second with no drawing, so the same code plays live or in tests. */
'use strict';
(() => {
  const { clamp, lerp, smooth, wrap, fwd, yawTo, Rng, DEG, W, GEAR, MOVE, SHOT, SIGHT, NADE, recoil } = FL;
  const DT = 1 / 64, HW = 0.36, STAND = 1.83, DUCK = 1.37, STEP = 0.46, GRAV = 20.3;
  const KILN = 0, WEIR = 1, NADES = ['flash', 'smoke', 'frag', 'burner', 'decoy'];
  const EAGER = 0.15; // seconds a pull of the trigger waits for the gun to be ready
  const AHEAD = 10; // steps someone walks on by themselves on a screen that has no news of them
  const NAMES = [
    ['Soot', 'Tinder', 'Ferro', 'Bramble', 'Clinker', 'Ember', 'Marl', 'Quill', 'Rasp', 'Scoria', 'Tallow', 'Umber'],
    ['Otter', 'Brine', 'Sedge', 'Pike', 'Lock', 'Heath', 'Juno', 'Mallow', 'Osier', 'Reed', 'Teal', 'Wren']];
  const T = {}, T2 = {}, WAY = {};

  /* Smoke is grown cell by cell from where it lands, so it fills rooms and stops at walls. */
  class Smoke {
    constructor(sim, x, y, z, team) {
      const N = this.N = [22, 12, 22], C = this.C = 0.46;
      this.x = x; this.y = y; this.z = z; this.team = team; this.t0 = sim.t; this.life = 18; this.holes = [];
      this.o = [x - N[0] * C / 2, y - C * 2, z - N[2] * C / 2];
      const cost = new Float32Array(N[0] * N[1] * N[2]).fill(-1), w = sim.world, heap = [], id = (i, j, k) => (j * N[2] + k) * N[0] + i;
      const push = (c, n) => { let i = heap.length; heap.push(null); while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= c) break; heap[i] = heap[p]; i = p; } heap[i] = [c, n]; };
      const pop = () => { const r = heap[0], e = heap.pop(), n = heap.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return r; };
      const P = (i, a) => this.o[a] + (i + 0.5) * C, s = [N[0] >> 1, 2, N[2] >> 1], seen = new Uint8Array(cost.length);
      push(0, s); let n = 0, last = 1;
      while (heap.length && n < 1750) {
        const [c, [i, j, k]] = pop(), q = id(i, j, k); if (cost[q] >= 0) continue;
        cost[q] = c; n++; last = c;
        const ax = P(i, 0), ay = P(j, 1), az = P(k, 2);
        for (const [a, b, d, m] of [[1, 0, 0, 1], [-1, 0, 0, 1], [0, 0, 1, 1], [0, 0, -1, 1], [0, 1, 0, 1.35], [0, -1, 0, 0.8]]) {
          const I = i + a, J = j + b, K = k + d; if (I < 0 || J < 0 || K < 0 || I >= N[0] || J >= N[1] || K >= N[2]) continue;
          const u = id(I, J, K); if (cost[u] >= 0 || seen[u] > 3) continue; seen[u]++;
          const bx = P(I, 0), by = P(J, 1), bz = P(K, 2);
          if (w.solid(bx, by, bz, 0, 0, 0, SIGHT) || w.solid((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 0, 0, 0, SIGHT)) continue;
          const ex = bx - x, ey = (by - y - 1.1) * 1.25, ez = bz - z; push(Math.max(c + 0.02, c * 0.35 + Math.sqrt(ex * ex + ey * ey + ez * ez) * 0.65 * m), [I, J, K]);
        }
      }
      this.cost = cost; this.last = last; this.dens = new Uint8Array(cost.length);
      for (let i = 0; i < cost.length; i++) this.dens[i] = cost[i] < 0 ? 0 : Math.round(255 * clamp((last - cost[i]) / last * 3.2 + 0.25, 0, 1));
    }
    amount(t) { const a = t - this.t0; return a < 0 ? 0 : Math.min(1, a / 0.9) * clamp((this.life - a) / 2.6, 0, 1); }
    at(x, y, z) {
      const N = this.N, i = Math.floor((x - this.o[0]) / this.C), j = Math.floor((y - this.o[1]) / this.C), k = Math.floor((z - this.o[2]) / this.C);
      return i < 0 || j < 0 || k < 0 || i >= N[0] || j >= N[1] || k >= N[2] ? 0 : this.dens[(j * N[2] + k) * N[0] + i] / 255;
    }
    /* Metres of smoke between two points. */
    depth(ax, ay, az, bx, by, bz, t) {
      const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, u = clamp(((this.x - ax) * dx + (this.y + 1 - ay) * dy + (this.z - az) * dz) / (L * L), 0, 1);
      if (Math.hypot(ax + dx * u - this.x, ay + dy * u - this.y - 1, az + dz * u - this.z) > 5.4) return 0;
      const n = Math.ceil(L / 0.4), am = this.amount(t); let s = 0;
      for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; const px = ax + dx * f, py = ay + dy * f, pz = az + dz * f; let d = this.at(px, py, pz); if (d) for (const h of this.holes) if (t - h.t < 2.2 && Math.hypot(px - h.x, py - h.y, pz - h.z) < h.r) d *= 0.1; s += d; }
      return s * L / n * am;
    }
  }

  /* ---------- the shape of a body ----------
     The drawn body (Pose in actors.js) and the one that bullets meet (hitTest below) stand on the same legs. */

  /* Elbow or knee: where the middle joint goes, bending towards the hint. */
  const ik = (a, t, l1, l2, h) => { let d = [t[0] - a[0], t[1] - a[1], t[2] - a[2]], L = Math.hypot(...d) || 1e-4; const m = Math.min(L, (l1 + l2) * 0.999); d = d.map(v => v / L); const x = clamp((l1 * l1 - l2 * l2 + m * m) / (2 * m), -l1, l1), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)), k = h[0] * d[0] + h[1] * d[1] + h[2] * d[2]; let p = [h[0] - d[0] * k, h[1] - d[1] * k, h[2] - d[2] * k]; const q = Math.hypot(...p) || 1; p = p.map(v => v / q); return [[0, 1, 2].map(i => a[i] + d[i] * x + p[i] * y), [0, 1, 2].map(i => a[i] + d[i] * m)]; };
  /* Metres that two steps cover. */
  const stride = (speed, duck) => Math.max(0.6, lerp(0.75, 1.75, clamp(speed / 5.5, 0, 1)) * lerp(1, 0.7, duck));
  /* How far the hips turn away from where someone looks, towards the way they walk. */
  const sidle = (vx, vz, yaw) => { const sy = Math.sin(yaw), cy = Math.cos(yaw), f = -vx * sy - vz * cy, s = vx * cy - vz * sy; return Math.hypot(vx, vz) > 0.5 ? clamp(Math.atan2(f < -0.4 ? s : -s, Math.abs(f) + 0.2), -1.1, 1.1) : 0; };
  /* Hips and legs. speed may lag behind vx and vz; turn: see sidle; gait: 0 to 1 through two steps; duck and air: 0 to 1.
     Gives the middle of the hips P, the ways they face (pf) and point right (pr), and for the left and the right leg: hip, knee,
     ankle, and how far it is through its swing. */
  const lower = ({ x, y, z, yaw, vx, vz, speed, turn, gait, duck, air }) => {
    const F = [-Math.sin(yaw), 0, -Math.cos(yaw)], v = Math.hypot(vx, vz), f = vx * F[0] + vz * F[2], run = clamp(speed / 5.5, 0, 1), py = yaw + turn * 0.75, pf = [-Math.sin(py), 0, -Math.cos(py)], pr = [Math.cos(py), 0, -Math.sin(py)];
    const lean = lerp(0.03, 0.2, duck) + run * 0.1 * Math.sign(f + 0.01) * (Math.abs(f) / (v + 0.1)), P = [x - F[0] * lean * 0.25, y + lerp(0.95, 0.53, duck) - 0.03 * run + Math.abs(Math.sin(gait * 6.283)) * 0.045 * run - 0.02 + air * 0.03, z - F[2] * lean * 0.25];
    const reach = Math.min(0.42, speed * 0.115), still = 1 - Math.min(1, speed * 1.2), mv = v > 0.2 ? [vx / v, 0, vz / v] : pf, wide = lerp(0.1, 0.15, duck);
    const legs = [-1, 1].map(g => {
      const hip = [P[0] + pr[0] * g * 0.095, P[1] - 0.02, P[2] + pr[2] * g * 0.095], ph = (gait + (g < 0 ? 0 : 0.5)) % 1, sw = ph < 0.5 ? 0 : (ph - 0.5) * 2, along = (ph < 0.5 ? lerp(1, -1, ph * 2) : lerp(-1, 1, smooth(0, 1, sw))) * reach, lift = sw ? Math.sin(sw * 3.1416) * lerp(0.07, 0.24, run) * Math.min(1, speed) : 0, apart = still * (g < 0 ? 0.13 : -0.14) * (1 + duck * 0.9);
      let foot = [x + pr[0] * g * wide + mv[0] * along + F[0] * apart, y + 0.09 + lift * (1 - still), z + pr[2] * g * wide + mv[2] * along + F[2] * apart]; if (duck > 0.5 && g > 0 && still > 0.5) foot[1] += 0.06 * duck;
      if (air > 0.02) foot = [0, 1, 2].map(i => lerp(foot[i], hip[i] + F[i] * (g < 0 ? 0.2 : -0.12) - (i === 1 ? (g < 0 ? 0.52 : 0.66) : 0), air));
      return [hip, ...ik(hip, foot, 0.43, 0.41, [pf[0] + pr[0] * g * 0.18, 0.1, pf[2] + pr[2] * g * 0.18]), sw];
    });
    return { F, P, pf, pr, run, lean, legs };
  };
  /* Shoulder, elbow and hand of the left and then the right arm, by what someone holds: in front of, to the right of and above the middle of the shoulders. */
  const LONG = [[[0.1, -0.17, 0], [0.32, -0.09, -0.17], [0.48, 0.09, -0.11]], [[-0.08, 0.17, 0], [0.04, 0.28, -0.23], [0.2, 0.14, -0.11]]], SHORT = [[[0.03, -0.19, 0], [0.25, -0.14, -0.19], [0.41, 0.03, -0.1]], [[-0.02, 0.19, 0], [0.21, 0.21, -0.18], [0.4, 0.07, -0.1]]], FREE = [[[0.03, -0.19, 0], [-0.03, -0.39, -0.19], [0.14, -0.26, -0.29]], [[-0.02, 0.19, 0], [-0.02, 0.37, -0.23], [0.17, 0.23, -0.25]]];
  const ARMS = { pistol: SHORT, melee: FREE, nade: FREE, charge: FREE };

  class Sim {
    constructor(map, opts = {}) {
      this.def = map.def; this.k = map.k; this.world = map.k.world; this.nav = map.nav;
      this.o = { mode: 'sabotage', size: 5, rounds: 12, skill: 1, human: false, side: KILN, seed: 1, ff: false, bots: true, freeze: 12, time: 100, fuse: 40, name: 'You', ...opts };
      this.rng = new Rng(this.o.seed); this.t = 0; this.n = 0; this.ev = []; this.players = []; this.drops = []; this.shells = []; this.smokes = []; this.fires = []; this.keepers = []; this.later = [];
      this.score = [0, 0]; this.sideOf = [KILN, WEIR]; this.round = 0; this.phase = 'wait'; this.phaseEnd = 0; this.loss = [1, 1]; this.history = []; this.charge = { state: 'none' }; this.over = false;
      this.rounds = this.o.rounds; this.zoneOf = new Map();
      if (this.o.human && this.o.side === WEIR) this.sideOf = [WEIR, KILN];
      const names = NAMES.map(n => this.rng.shuffle(n.slice())), solo = this.o.mode === 'range';
      for (let sq = 0; sq < 2; sq++) for (let i = 0; i < (solo ? (sq ? 6 : 1) : this.o.size); i++) {
        const side = this.sideOf[sq], me = this.o.human && sq === 0 && i === 0;
        this.players.push(this.make(this.players.length, me ? this.o.name : names[side][i], side, sq, me));
      }
      this.brains = null;
    }
    make(id, name, team, squad, human) {
      return {
        id, name, team, squad, human, own: human, bot: null, empty: false, alive: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, duck: 0, ground: true, hp: 0, armor: 0, helm: false, kit: false, money: 800,
        inv: { 1: null, 2: null, 2.5: null, 3: null, 4: [], 5: null }, slot: 3, item: null, last: 2, next: 0, ready: 0, reloadEnd: 0, click: -9, shots: 0, shotT: -9, bloom: 0, scope: 0, scopeT: 0, pin: null, act: null, slow: 1, slowT: 0, flashT: 0, flashA: 0, flash0: 0,
        cmd: { f: 0, s: 0, jump: 0, duck: 0, walk: 0, fire: 0, alt: 0, reload: 0, use: 0, slot: 0, yaw: 0, pitch: 0 }, was: { fire: 0, alt: 0, jump: 0, use: 0 }, step: 0, gait: 0, dmgBy: new Map(), k: 0, d: 0, a: 0, hs: 0, mvp: 0, pts: 0, dealt: 0, rk: 0, rdmg: 0, level: 0, deadAt: 0, spawnT: 0, bought: 0, spot: 0, landT: 0, auto: 0
      };
    }
    emit(t, o) { o = o || {}; o.t = t; this.ev.push(o); return o; }
    /* Everyone who takes part. Online, a match without bots can have empty seats. */
    get here() { return this.players.filter(p => !p.empty); }
    side(team) { return this.here.filter(p => p.team === team); }
    alive(team) { let n = 0; for (const p of this.players) if (p.alive && p.team === team) n++; return n; }
    height(p) { return lerp(STAND, DUCK, p.duck); }
    eyeY(p) { return p.y + lerp(1.63, 1.16, p.duck); }
    foe(a, b) { return this.o.mode === 'ffa' || this.o.mode === 'ladder' ? a !== b : a.team !== b.team; }
    zone(x, y, z) { for (const q of this.def.zones || []) if (x >= q[1] && x <= q[3] && z >= q[2] && z <= q[4] && (q[5] === undefined || (y >= q[5] && y <= q[6]))) return q[0]; return this.def.name; }
    inRect(p, r, m = 0) { return p.x >= r[0] - m && p.x <= r[2] + m && p.z >= r[1] - m && p.z <= r[3] + m; }
    siteAt(p) { for (const s of this.def.sites || []) if (this.inRect(p, s.r) && Math.abs(p.y - s.y) < 1.4) return s; return null; }
    clearView(ax, ay, az, bx, by, bz) { if (!this.world.clear(ax, ay, az, bx, by, bz, SIGHT)) return false; let d = 0; for (const s of this.smokes) d += s.depth(ax, ay, az, bx, by, bz, this.t); return d < 1.15; }
    /* Whether p has a clear view of q's head or chest. */
    sees(p, q) { const y = this.eyeY(p); return this.clearView(p.x, y, p.z, q.x, q.y + lerp(1.62, 1.15, q.duck), q.z) || this.clearView(p.x, y, p.z, q.x, q.y + 0.95, q.z); }
    /* Whether p's screen shows q by now. Online that takes a moment, see server/match.js. */
    shows() { return true; }

    /* ---------- loop ---------- */
    step() {
      this.t += DT; this.n++;
      for (const p of this.players) { p.px = p.x; p.py = p.y; p.pz = p.z; }
      if (this.brains) this.brains.think(DT);
      if (this.o.mode === 'range') for (const p of this.players) if (p.squad === 1 && p.alive) { const c = p.cmd, k = p.id % 3, me = this.players[0]; c.yaw = yawTo(me.x - p.x, me.z - p.z); c.s = k === 1 ? (Math.sin(this.t * 1.5 + p.id) > 0 ? 1 : -1) * (Math.abs(p.x - p.home[0]) > 2.4 && Math.sign(p.x - p.home[0]) === Math.sign((Math.sin(this.t * 1.5 + p.id) > 0 ? 1 : -1) * Math.cos(c.yaw)) ? 0 : 0.8) : 0; c.duck = k === 2 && Math.sin(this.t * 0.9 + p.id) > 0 ? 1 : 0; }
      for (const p of this.players) if (p.alive) this.tickPlayer(p);
      this.separate(); this.tickShells(); this.tickFires(); this.tickDrops(); this.tickKeepers(); this.tickCharge();
      this.smokes = this.smokes.filter(s => this.t - s.t0 < s.life);
      if (this.later.length) { const due = this.later.filter(l => l[0] <= this.t); if (due.length) { this.later = this.later.filter(l => l[0] > this.t); for (const l of due) l[1](); } }
      this.rules();
    }
    after(s, f) { this.later.push([this.t + s, f]); }
    get frozen() { return this.phase === 'freeze' || (this.phase === 'live' && this.t - DT < this.liveT); } // online, a body can still be a step or two before the start

    /* ---------- movement ---------- */
    tickPlayer(p) {
      const c = p.cmd, w = p.item.w, dt = DT;
      p.yaw = wrap(c.yaw); p.pitch = clamp(c.pitch, -1.54, 1.54);
      const fire = c.fire && !p.was.fire, alt = c.alt && !p.was.alt, use = c.use && !p.was.use;
      this.weapon(p, c, fire, alt, use);
      let max = w.spd * (p.scope && !(p.next > this.t && w.cls === 'sniper') ? 0.52 : 1);
      if (this.frozen || p.act) max = 0;
      if (this.t < p.slowT) max *= p.slow;
      /* crouch */
      const want = c.duck ? 1 : 0; let d = p.duck;
      if (want > d) d = Math.min(1, d + dt * 6.5);
      else if (want < d) { const n = Math.max(0, d - dt * 6), h = lerp(STAND, DUCK, n); if (!this.world.solid(p.x, p.y + h / 2 + 0.02, p.z, HW - 0.01, h / 2 - 0.02, HW - 0.01)) d = n; }
      if (d !== p.duck) { if (!p.ground && d > p.duck) { const up = (d - p.duck) * 0.24; if (!this.world.solid(p.x, p.y + up + 0.7, p.z, HW, 0.68, HW)) p.y += up; } p.duck = d; }
      if (p.duck > 0.5) max *= 0.36; else if (c.walk) max *= 0.5;
      const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); let wx = -sy * c.f + cy * c.s, wz = -cy * c.f - sy * c.s, wl = Math.hypot(wx, wz), ws = 0;
      if (wl > 0.001) { ws = Math.min(1, wl) * max; wx /= wl; wz /= wl; }
      const hh = this.height(p) / 2;
      /* ground */
      this.world.trace(p.x, p.y + hh + 0.01, p.z, p.x, p.y + hh - 0.06, p.z, HW, hh, HW, MOVE, T);
      const was = p.ground, fell = p.vy; p.ground = p.vy < 2.5 && T.f < 1 && T.ny > 0.7;
      if (p.ground) { p.surf = T.b.surf; if (T.f > 0.2 && p.vy <= 0) p.y = T.y - hh; if (!was && this.t - p.landT > 0.15) { p.landT = this.t; if (fell < -11.5) { this.hurt(p, null, (-fell - 11.5) * 11, { part: 'leg', fall: true, ap: 1 }); if (!p.alive) return; } if (fell < -3) this.emit('land', { p, v: -fell, surf: p.surf.snd }); p.landSlow = Math.min(0.35, -fell * 0.03); } if (p.vy < 0) p.vy = 0; }
      if (p.ground && c.jump && !p.was.jump && !this.frozen && !p.act) { p.vy = 7.15; p.ground = false; this.emit('jump', { p }); this.noise(p, 9, 'step'); }
      if (p.ground) {
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 0) { const ctl = Math.max(sp, 2), k = Math.max(0, sp - ctl * 5.2 * dt) / sp; p.vx *= k; p.vz *= k; }
        if (this.t - p.landT < 0.25 && p.landSlow) ws *= 1 - p.landSlow;
        const add = ws - (p.vx * wx + p.vz * wz); if (add > 0) { const a = Math.min(add, 5.8 * dt * Math.max(ws, 1.5)); p.vx += wx * a; p.vz += wz * a; }
        p.vy = 0;
      } else {
        const add = Math.min(ws, 0.76) - (p.vx * wx + p.vz * wz); if (add > 0) { const a = Math.min(add, 12 * dt * ws); p.vx += wx * a; p.vz += wz * a; }
        p.vy -= GRAV * dt;
      }
      this.stepSlide(p, dt, hh);
      if (p.y < this.k.base - 4) this.hurt(p, null, 999, { part: 'leg', ap: 1 });
      /* footsteps */
      const sp = Math.hypot(p.vx, p.vz); p.gait = (p.gait + sp * dt / stride(sp, p.duck)) % 1;
      if (p.ground && sp > 3.4) { p.step += sp * dt; if (p.step > 2.05) { p.step = 0; this.emit('step', { p, surf: p.surf ? p.surf.snd : 'stone' }); this.noise(p, 17, 'step'); } } else if (sp < 0.5) p.step = 1.2;
      p.was.fire = c.fire; p.was.alt = c.alt; p.was.jump = c.jump; p.was.use = c.use;
    }
    slide(p, dt, hh) {
      let x = p.x, y = p.y + hh, z = p.z, vx = p.vx, vy = p.vy, vz = p.vz, left = dt, n = 0; const ox = vx, oy = vy, oz = vz, P = this._pl || (this._pl = [[], [], [], [], []]);
      for (let i = 0; i < 4; i++) {
        if (Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 1e-6) break;
        this.world.trace(x, y, z, x + vx * left, y + vy * left, z + vz * left, HW, hh, HW, MOVE, T);
        if (T.all) { vx = vy = vz = 0; break; }
        if (T.f > 0) { x = T.x; y = T.y; z = T.z; n = 0; }
        if (T.f >= 1) break;
        left *= 1 - T.f; if (n >= 5) { vx = vy = vz = 0; break; }
        P[n][0] = T.nx; P[n][1] = T.ny; P[n][2] = T.nz; n++;
        let a = 0, cx, cy, cz;
        for (; a < n; a++) {
          const q = P[a], b = ox * q[0] + oy * q[1] + oz * q[2], k = b < 0 ? b * 1.001 : b * 0.999; cx = ox - q[0] * k; cy = oy - q[1] * k; cz = oz - q[2] * k;
          let ok = true; for (let e = 0; e < n; e++) if (e !== a && cx * P[e][0] + cy * P[e][1] + cz * P[e][2] < 0) { ok = false; break; } if (ok) break;
        }
        if (a < n) { vx = cx; vy = cy; vz = cz; } else {
          if (n !== 2) { vx = vy = vz = 0; break; }
          const A = P[0], B = P[1], dx = A[1] * B[2] - A[2] * B[1], dy = A[2] * B[0] - A[0] * B[2], dz = A[0] * B[1] - A[1] * B[0], d = dx * vx + dy * vy + dz * vz; vx = dx * d; vy = dy * d; vz = dz * d;
        }
        if (vx * ox + vy * oy + vz * oz <= 0) { vx = vy = vz = 0; break; }
      }
      p.x = x; p.y = y - hh; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    }
    stepSlide(p, dt, hh) {
      const x = p.x, y = p.y, z = p.z, vx = p.vx, vy = p.vy, vz = p.vz, g = p.ground;
      if (Math.abs(vx) + Math.abs(vy) + Math.abs(vz) < 1e-5) return;
      this.slide(p, dt, hh);
      const dx = p.x, dy = p.y, dz = p.z, dvx = p.vx, dvy = p.vy, dvz = p.vz, want = Math.hypot(vx, vz) * dt, got = Math.hypot(dx - x, dz - z);
      if (got < want * 0.98) { // blocked: try again from one step higher
        this.world.trace(x, y + hh, z, x, y + hh + STEP, z, HW, hh, HW, MOVE, T);
        if (!T.all && T.y - hh - y > 0.02) {
          const up = T.y - hh - y; p.x = x; p.y = y + up; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; this.slide(p, dt, hh);
          this.world.trace(p.x, p.y + hh, p.z, p.x, p.y + hh - up, p.z, HW, hh, HW, MOVE, T); if (!T.all) p.y = T.y - hh;
          if (got >= Math.hypot(p.x - x, p.z - z) - 1e-4 || (T.f < 1 && T.ny < 0.7) || (T.f >= 1 && !g)) { p.x = dx; p.y = dy; p.z = dz; p.vx = dvx; p.vy = dvy; p.vz = dvz; } else p.vy = Math.max(0, dvy);
        } else { p.x = dx; p.y = dy; p.z = dz; }
      }
      if (g && p.vy <= 0.01) { this.world.trace(p.x, p.y + hh, p.z, p.x, p.y + hh - STEP, p.z, HW, hh, HW, MOVE, T); if (T.f < 1 && T.ny > 0.7 && !T.all && !T.start) p.y = T.y - hh; }
    }
    separate() { // bodies push each other apart instead of locking together
      const L = this.players;
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i], b = L[j]; if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 1.5) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d >= 0.74) continue;
        const k = (0.74 - d) * 4, nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0, fa = a.act ? 0 : 1, fb = b.act ? 0 : 1; a.vx -= nx * k * fa; a.vz -= nz * k * fa; b.vx += nx * k * fb; b.vz += nz * k * fb;
      }
    }

    /* ---------- weapons ---------- */
    item(id) { const w = W[id]; return { w, ammo: w.mag || 0, res: w.res || 0 }; }
    give(p, id, take = true) {
      const it = typeof id === 'string' ? this.item(id) : id, s = it.w.slot;
      if (s === 4) { p.inv[4].push(it); p.inv[4].sort((a, b) => NADES.indexOf(a.w.id) - NADES.indexOf(b.w.id)); } else { if (p.inv[s] && s < 3) this.dropItem(p, s); p.inv[s] = it; }
      if (take && s < 3) this.draw(p, s);
      return it;
    }
    best(p) { return p.inv[1] ? 1 : p.inv[2] ? 2 : 3; }
    draw(p, slot, id) {
      let it = slot === 4 ? (id ? p.inv[4].find(n => n.w.id === id) : p.inv[4][0]) : p.inv[slot]; if (!it || it === p.item) return false;
      if (p.act) this.cancel(p);
      if (p.item && p.slot !== slot) p.last = p.slot;
      p.slot = slot; p.item = it; p.ready = this.t + it.w.drw; p.reloadEnd = 0; p.scope = 0; p.pin = null; p.shots = 0; p.auto = 0; p.drawT = this.t; this.emit('draw', { p, w: it.w }); return true;
    }
    cycle(p, dir) { const L = []; for (const s of [1, 2, 2.5, 3]) if (p.inv[s]) L.push([s]); const seen = new Set(); for (const n of p.inv[4]) if (!seen.has(n.w.id)) { seen.add(n.w.id); L.push([4, n.w.id]); } if (p.inv[5]) L.push([5]); const i = L.findIndex(e => e[0] === p.slot && (e[0] !== 4 || e[1] === p.item.w.id)), n = L[(i + dir + L.length) % L.length]; this.draw(p, n[0], n[1]); }
    pickSlot(p, s) { // number keys; 4 steps through carried throwables
      if (s === 4) { const ids = [...new Set(p.inv[4].map(n => n.w.id))]; if (!ids.length) return; const i = p.slot === 4 ? ids.indexOf(p.item.w.id) : -1; this.draw(p, 4, ids[(i + 1) % ids.length]); }
      else if (s === 3 && p.slot === 3 && p.inv[2.5]) this.draw(p, 2.5); else this.draw(p, s);
    }
    weapon(p, c, fire, alt, use) {
      const t = this.t, it = p.item, w = it.w; if (p.auto && t >= p.auto) { p.auto = 0; this.reload(p); }
      if (c.slot) { const n = c.slot; c.slot = 0; if (n === 'last') this.draw(p, p.last); else if (typeof n === 'string') this.draw(p, 4, n); else this.pickSlot(p, n); return; }
      if (fire && p.human) p.click = t; const eager = t - p.click < EAGER;
      const idle = t - p.shotT, pause = 60 / (w.rpm || 60) * 1.25; if (idle > (p.human ? Math.min(pause, 0.32) : pause) && p.shots > 0) p.shots = Math.max(0, p.shots - DT * (10 + p.shots * 1.2)); // spray settles
      p.bloom = Math.max(0, p.bloom - DT * w.rec * (0.25 + p.bloom * 0.5));
      if (p.act || (c.use && !p.pin)) { this.useKey(p, c, use); if (p.act) return; } else if (p.act) this.cancel(p);
      if (this.frozen && w.cls !== 'melee') { if (c.reload) this.reload(p); this.finishReload(p); return; }
      if (w.zoom && alt && t >= p.ready && !p.reloadEnd) { p.scope = (p.scope + 1) % (w.zoom.length + 1); p.scopeT = t; this.emit('scope', { p }); }
      if (c.reload) this.reload(p);
      this.finishReload(p);
      if (t < p.ready) return;
      if (w.cls === 'nade') {
        if (!p.pin && (fire || alt) && !this.frozen) { p.pin = { t, m: alt ? 1 : 0 }; this.emit('pin', { p }); }
        else if (p.pin && !p.pin.go && !c.fire && !c.alt && t - p.pin.t > 0.22) { p.pin.go = t; this.emit('toss', { p, m: p.pin.m }); }
        if (p.pin && c.fire && c.alt) p.pin.m = 0.5;
        if (p.pin && p.pin.go && t - p.pin.go > 0.1) { this.toss(p, it, p.pin.m); }
        return;
      }
      if (w.cls === 'charge') { if (c.fire) this.useKey(p, c, fire, true); return; }
      if (w.cls === 'melee') { if ((c.fire || c.alt || eager) && t >= p.next) { const heavy = !c.fire && !eager; p.click = -9; p.next = t + (heavy ? 1.05 : 0.48); this.slash(p, w, heavy); } return; }
      if ((eager || (w.auto ? c.fire : fire || (c.fire && c.hold))) && t >= p.next) {
        if (it.ammo <= 0) { p.click = -9; if (fire) this.emit('dry', { p }); if (it.res > 0) this.reload(p); else if (fire && w.id === 'prod') { p.inv[2.5] = null; this.draw(p, this.best(p)); } return; }
        if (p.reloadEnd) { if (w.shells) { p.reloadEnd = 0; p.next = t + 0.25; if (p.human) p.click = p.next; } return; }
        this.shoot(p, it);
      }
    }
    reload(p) { const it = p.item, w = it.w; if (!w.mag || p.reloadEnd || it.ammo >= w.mag || it.res <= 0 || this.t < p.ready || p.next > this.t + 0.3) return; p.scope = 0; p.reloadT = this.t; p.reloadEnd = this.t + w.rel + (w.shells ? 0.35 : 0); this.emit('reload', { p, w }); this.noise(p, 7, 'reload'); }
    finishReload(p) {
      if (!p.reloadEnd || this.t < p.reloadEnd) return; const it = p.item, w = it.w;
      if (w.shells) { it.ammo++; if (!this.o.free) it.res--; if (it.ammo < w.mag && it.res > 0) { p.reloadT = this.t; p.reloadEnd = this.t + w.rel; this.emit('shell', { p, w }); } else { p.reloadEnd = 0; this.emit('rack', { p, w }); } return; }
      const n = Math.min(w.mag - it.ammo, it.res); it.ammo += n; if (!this.o.free) it.res -= n; p.reloadEnd = 0; p.shots = 0;
    }
    /* Current cone of fire in degrees. */
    spread(p, w = p.item.w) {
      const sp = Math.hypot(p.vx, p.vz) / (w.spd || 6), mv = clamp((sp - 0.3) / 0.62, 0, 1);
      let s = p.scope && w.zspr !== undefined ? w.zspr : w.spr; if (p.duck > 0.6) s *= w.cr;
      return s + w.mov * mv * mv * (p.scope ? 0.8 : 1) + (p.ground ? 0 : w.jmp) + p.bloom + (this.t - p.landT < 0.2 ? 1.2 : 0);
    }
    shoot(p, it) {
      const w = it.w, t = this.t; p.click = -9; it.ammo--; p.next = Math.max(p.next + 60 / w.rpm, t + 60 / w.rpm - DT);
      const R = recoil(w, p.shots), cone = this.spread(p, w) * DEG, ox = p.x, oy = this.eyeY(p), oz = p.z, dice = p.cmd.seed ? DICE : this.rng; if (p.cmd.seed) DICE.s = p.cmd.seed; // an online shot brings its own dice, so both ends agree
      const ev = this.emit('shot', { p, w, hits: [], n: Math.floor(p.shots) });
      for (let i = 0; i < w.pellets; i++) {
        const a = dice.next() * 6.2832, r = Math.sqrt(dice.next()) * cone, d = fwd(p.yaw + R[1] + Math.cos(a) * r, p.pitch + R[0] + Math.sin(a) * r);
        ev.hits.push(this.bullet(p, w, ox, oy, oz, d));
      }
      p.shots = Math.min(p.shots + 1, w.mag); p.shotT = t; p.bloom = Math.min(p.bloom + w.inc, 6);
      this.noise(p, w.quiet ? 16 : 55, 'shot');
      if (it.ammo === 0 && it.res > 0) p.auto = t + 0.12; // reload by itself in a moment
    }
    bullet(p, w, x, y, z, d) {
      let left = w.range || 180, power = w.pen, mul = 1, gone = 0, wall = false; const path = { x, y, z, ex: 0, ey: 0, ez: 0, marks: [] };
      for (let n = 0; n < 6; n++) {
        this.world.ray(x, y, z, x + d.x * left, y + d.y * left, z + d.z * left, SHOT, T); const len = T.f * left, hit = T.b, hx = T.x, hy = T.y, hz = T.z, nx = T.nx, ny = T.ny, nz = T.nz;
        const got = []; for (const q of this.players) { if (!q.alive || q === p) continue; const h = this.meets(p, q, x, y, z, d, len); if (h) got.push([h.t, q, h.part]); }
        got.sort((a, b) => a[0] - b[0]);
        for (const [dist, q, part] of got) {
          if (q.team === p.team && !this.foe(p, q) && !this.o.ff) { continue; }
          const far = gone + dist, dm = w.dmg * mul * Math.pow(w.fall, far / 10);
          const px = x + d.x * dist, py = y + d.y * dist, pz = z + d.z * dist;
          this.hurt(q, p, dm, { w, part, ap: w.ap, x: px, y: py, z: pz, d, wall, dist: far }); path.marks.push({ x: px, y: py, z: pz, body: true });
          power -= 0.9; mul *= 0.65; if (power <= 0 || w.cls === 'shotgun') { path.ex = px; path.ey = py; path.ez = pz; return path; }
        }
        path.ex = hx; path.ey = hy; path.ez = hz; if (!hit) return path;
        path.marks.push({ x: hx, y: hy, z: hz, nx, ny, nz, surf: hit.surf });
        let b = hit, th = 0, cost = 0, ix = hx, iy = hy, iz = hz;
        for (let q = 0; q < 4 && b; q++) { const e = this.world.thickness(b, ix, iy, iz, d.x, d.y, d.z) + 0.012; th += e; cost += e * b.surf.resist; ix += d.x * e; iy += d.y * e; iz += d.z * e; b = this.inside(ix, iy, iz); }
        if (b || th > 1.4 || cost > power) return path;
        mul *= Math.max(0.15, 1 - 0.22 - 0.6 * cost / w.pen); power -= cost; wall = true; gone += len + th; left -= len + th; x = ix; y = iy; z = iz;
        path.marks.push({ x, y, z, nx: d.x, ny: d.y, nz: d.z, surf: hit.surf, out: true }); if (left <= 0) return path;
      }
      return path;
    }
    inside(x, y, z) { const w = this.world, c = w.cells[Math.floor((z - w.z0) / FL.CELL) * w.nx + Math.floor((x - w.x0) / FL.CELL)]; if (!c) return null; for (const b of c) { if (!(b.mask & SHOT) || x <= b.x0 || x >= b.x1 || y <= b.y0 || y >= b.y1 || z <= b.z0 || z >= b.z1) continue; if (b.box) return b; const P = b.planes; let ok = true; for (let i = 0; i < P.length; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z > P[i + 3]) { ok = false; break; } if (ok) return b; } return null; }
    /* Whether p's bullet hits q, and where. A person aims by a picture that is cmd.late steps old: whoever was on the line at some time
       since then is hit, a head before anything else. Bots know where everyone is right now, but their bullets pass by arms: they hit often enough. */
    meets(p, q, x, y, z, d, max) {
      let got = this.hitTest(q, x, y, z, d, max); if (!p.human) return got && got.part !== 'arm' ? got : null;
      if (Math.abs((q.x - x) * d.z - (q.z - z) * d.x) > 3) return got; // nowhere near the line
      for (let k = 1; k <= (p.cmd.late || 0) && !(got && got.part === 'head'); k++) { const h = this.hitTest(this.before(p, q, k), x - p.vx * DT * k, y - p.vy * DT * k, z - p.vz * DT * k, d, max); if (h && (!got || got.part === 'arm' || h.part === 'head')) got = h; }
      return got;
    }
    /* q as p's screen had them k steps ago. */
    before(p, q, k) { const b = Object.create(q); for (const f of ['x', 'y', 'z']) b[f] = q[f] - q['v' + f] * DT * k; return b; }
    /* Where a line meets someone's body first, and which part of it. The shape follows the drawn body. An arm only counts when nothing else is in the way. */
    /* Puts q where a screen shows them at this step. a is the last thing known about them by then and b the next, if anything is. After the last
       thing known they walk on for a few steps. An online page draws with this and the server judges shots with it, so what is hit there counts. */
    pose(q, a, b, step) {
      const k = b ? clamp((step - a.n) / (b.n - a.n), 0, 1) : 0, go = b ? b.gait - a.gait : 0; for (const f of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'duck', 'pitch']) q[f] = b ? lerp(a[f], b[f], k) : a[f];
      q.yaw = b ? wrap(a.yaw + wrap(b.yaw - a.yaw) * k) : a.yaw; q.gait = (a.gait + (go - Math.round(go)) * k + 1) % 1; q.ground = a.ground;
      if (!b && step > a.n) { const on = Math.min(step - a.n, AHEAD) * DT; this.world.trace(a.x, a.y + 1, a.z, a.x + a.vx * on, a.y + 1, a.z + a.vz * on, HW, 0.6, HW, MOVE, WAY); q.x = WAY.x; q.z = WAY.z; }
      return q;
    }
    hitTest(p, x, y, z, d, max) {
      const cx = p.x - x, cy = p.y + 0.9 - y, cz = p.z - z, tc = cx * d.x + cy * d.y + cz * d.z; if (tc < -1 || tc > max + 1) return null;
      if (cx * cx + cy * cy + cz * cz - tc * tc > 1.35) return null;
      const duck = p.act ? 1 : p.duck, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), nod = -0.3 * p.pitch; let best = null;
      const at = (f, r, u) => [p.x - sn * f + cs * r, p.y + u, p.z - cs * f - sn * r], put = (part, r, a, b) => { const t = b ? rayCapsule(x, y, z, d, ...a, ...b, r) : raySphere(x, y, z, d, ...a, r); if (t !== null && t >= 0 && t < max && (!best || t < best.t)) best = { t, part }; };
      put('head', 0.145, at(nod + lerp(0.01, 0.05, duck), 0, lerp(1.67, 1.24, duck)));
      put('chest', 0.215, at(0, 0, lerp(1.2, 0.78, duck)), at(nod * 0.6 + lerp(0.01, 0.04, duck), 0, lerp(1.38, 0.95, duck))); put('gut', 0.185, at(0, 0, lerp(0.94, 0.48, duck)), at(0, 0, lerp(1.16, 0.74, duck)));
      const L = lower({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: p.vx, vz: p.vz, speed: Math.hypot(p.vx, p.vz), turn: sidle(p.vx, p.vz, p.yaw), gait: p.gait, duck, air: p.ground ? 0 : 1 });
      for (const [hip, knee, ankle] of L.legs) { put('leg', 0.095, hip, knee); put('leg', 0.075, knee, ankle); put('leg', 0.06, ankle, [ankle[0] + L.pf[0] * 0.17, ankle[1] - 0.045, ankle[2] + L.pf[2] * 0.17]); }
      if (best) return best;
      const c = Math.cos(p.pitch), s = Math.sin(p.pitch), f0 = nod * 0.6 + duck * 0.045, u0 = lerp(1.385, 0.955, duck), aimed = ([f, r, u]) => at(f0 + f * c - u * s, r, u0 + f * s + u * c);
      for (const [shoulder, elbow, hand] of (p.item && ARMS[p.item.w.cls]) || LONG) { const e = aimed(elbow); put('arm', 0.07, at(f0 + shoulder[0], shoulder[1], u0), e); put('arm', 0.065, e, aimed(hand)); }
      return best;
    }
    slash(p, w, heavy) {
      const f = fwd(p.yaw, p.pitch), x = p.x, y = this.eyeY(p), z = p.z, r = heavy ? 1.55 : 1.8; let got = null;
      this.world.ray(x, y, z, x + f.x * r, y + f.y * r, z + f.z * r, SHOT, T);
      for (const q of this.players) { if (!q.alive || q === p || !this.foe(p, q)) continue; const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz); if (d > r + 0.25 || Math.abs(q.y - p.y) > 1.6) continue; if (Math.abs(wrap(yawTo(dx, dz) - p.yaw)) < 0.65 && (!got || d < got[0]) && this.world.clear(x, y, z, q.x, q.y + 1.1, q.z, SHOT)) got = [d, q]; }
      this.emit('slash', { p, heavy, hit: !!got, wall: !got && T.f < 1 ? { x: T.x, y: T.y, z: T.z, nx: T.nx, ny: T.ny, nz: T.nz, surf: T.b.surf } : null });
      if (got) { const q = got[1], back = Math.abs(wrap(yawTo(q.x - x, q.z - z) - q.yaw)) < 0.9; this.hurt(q, p, heavy ? (back ? 190 : 66) : (back ? 92 : 38), { w, part: 'chest', ap: 0.85, x: q.x, y: q.y + 1.2, z: q.z, d: f }); }
    }

    /* ---------- damage ---------- */
    hurt(p, by, dmg, o) {
      if (!p.alive || this.phase === 'freeze') return; if (this.o.mode !== 'sabotage' && this.o.mode !== 'extraction' && this.t < p.spawnT + 1.2) return;
      const mult = o.part === 'head' ? 4 : o.part === 'gut' ? 1.25 : o.part === 'leg' ? 0.75 : 1; let d = dmg * mult, arm = 0;
      if (p.armor > 0 && o.part !== 'leg' && (o.part !== 'head' || p.helm)) { const h = d * o.ap; arm = (d - h) * 0.5; if (arm > p.armor) { arm = p.armor; d -= arm * 2; } else d = h; p.armor = Math.max(0, p.armor - arm); }
      d = Math.floor(d); if (d < 1 && dmg > 0) d = 1; const real = Math.min(d, p.hp); p.hp -= d;
      if (!o.fall) { const k = o.w && (o.w.cls === 'rifle' || o.w.cls === 'sniper' || o.w.cls === 'mg') ? 0.5 : 0.65; p.slow = k; p.slowT = this.t + 0.35; }
      if (by && by !== p) { const q = p.dmgBy.get(by.id) || { d: 0, n: 0 }; q.d += real; q.n++; p.dmgBy.set(by.id, q); if (this.foe(by, p)) { by.dealt += real; by.rdmg += real; } }
      this.emit('hurt', { p, by, dmg: real, part: o.part, x: o.x ?? p.x, y: o.y ?? p.y + 1, z: o.z ?? p.z, d: o.d, w: o.w, armor: arm > 0, kill: p.hp <= 0 });
      if (p.bot) p.bot.hurt(by, o); if (p.hp <= 0) this.kill(p, by, o);
    }
    kill(p, by, o) {
      p.alive = false; p.hp = 0; p.deadAt = this.t; p.d++; p.scope = 0; const w = o.w, hs = o.part === 'head', fair = by && by !== p && this.foe(by, p); let helper = null;
      if (fair) { by.k++; by.rk++; by.pts += 2; if (hs) by.hs++; this.pay(by, w ? w.rew : 300); } else if (by && by !== p) this.pay(by, -300);
      for (const [id, q] of p.dmgBy) { const a = this.players[id]; if (a !== by && q.d >= 40 && this.foe(a, p) && (!helper || q.d > helper[1])) helper = [a, q.d]; }
      if (helper) { helper[0].a++; helper[0].pts++; }
      this.emit('kill', { p, by, w, hs, wall: o.wall, help: helper && helper[0], blind: by && by.flashT > this.t + 0.4, d: o.d, boom: o.boom, fire: o.fire, dist: o.dist, smoke: fair && !this.clearView(by.x, this.eyeY(by), by.z, p.x, p.y + 1.4, p.z) });
      this.cancel(p); const round = this.o.mode === 'sabotage' || this.o.mode === 'extraction';
      if (round) { const s = p.inv[1] ? 1 : p.inv[2] ? 2 : 0; if (s) this.dropItem(p, s, true); if (p.inv[5]) this.dropItem(p, 5, true); if (p.inv[4].length) { const n = p.inv[4].pop(); this.addDrop('item', n, p, true); } if (p.kit) { p.kit = false; this.addDrop('kit', null, p, true); } }
      if (this.brains) this.brains.onKill(p, by, o); this.onKill(p, by, o);
    }
    noise(p, r, kind) { if (this.brains) this.brains.onNoise(p, r, kind); }

    /* ---------- items on the ground ---------- */
    addDrop(kind, item, p, dead) { const a = p.yaw + (dead ? this.rng.range(-1.5, 1.5) : 0), s = dead ? 1.5 : 4.4; const d = { kind, item, x: p.x, y: this.eyeY(p) - 0.45, z: p.z, vx: p.vx * 0.6 - Math.sin(a) * s, vy: dead ? 1.5 : 2.4, vz: p.vz * 0.6 - Math.cos(a) * s, yaw: this.rng.range(0, 6), rest: false, t: this.t, by: p, id: ++this.dropId || (this.dropId = 1) }; this.drops.push(d); return d; }
    dropItem(p, s, dead) {
      const it = s === 4 ? p.item : p.inv[s]; if (!it || s === 3) return null;
      if (s === 4) p.inv[4].splice(p.inv[4].indexOf(it), 1); else p.inv[s] = null;
      const d = this.addDrop(s === 5 ? 'charge' : 'item', it, p, dead); if (s === 5) { this.charge = { state: 'dropped', drop: d, x: p.x, y: p.y, z: p.z, t: this.t }; this.emit('chargeDrop', { p }); }
      if (p.item === it && p.alive) { p.item = null; this.draw(p, this.best(p)); } return d;
    }
    tickDrops() {
      for (const d of this.drops) {
        if (!d.rest) {
          d.vy -= GRAV * DT * 0.8; this.world.trace(d.x, d.y, d.z, d.x + d.vx * DT, d.y + d.vy * DT, d.z + d.vz * DT, 0.1, 0.05, 0.1, NADE, T); d.x = T.x; d.y = T.y; d.z = T.z; d.yaw += Math.hypot(d.vx, d.vz) * DT * 1.5;
          if (T.f < 1) { const k = (d.vx * T.nx + d.vy * T.ny + d.vz * T.nz) * 1.3; d.vx = (d.vx - T.nx * k) * 0.6; d.vy -= T.ny * k; d.vz = (d.vz - T.nz * k) * 0.6; if (T.ny > 0.7 && Math.abs(d.vy) < 1.2) { d.rest = true; this.emit('clatter', { x: d.x, y: d.y, z: d.z }); } }
          if (d.y < this.k.base) d.rest = true; if (d.kind === 'charge') { this.charge.x = d.x; this.charge.y = d.y; this.charge.z = d.z; }
        }
      }
      if (this.n % 4) return;
      for (const p of this.players) {
        if (!p.alive || p.act) continue;
        for (const d of this.drops) {
          if (d.gone || (d.by === p && this.t - d.t < 1.2) || Math.abs(d.x - p.x) > 1 || Math.abs(d.z - p.z) > 1 || Math.abs(d.y - p.y - 0.3) > 1.3) continue;
          if (d.kind === 'charge') { if (p.team !== KILN) continue; p.inv[5] = d.item; d.gone = true; this.charge = { state: 'carried', by: p }; this.emit('chargePick', { p }); }
          else if (d.kind === 'kit') { if (p.team !== WEIR || p.kit) continue; p.kit = true; d.gone = true; this.emit('pickup', { p }); }
          else { const w = d.item.w; if (w.slot === 4) { if (p.inv[4].length >= 4 || p.inv[4].filter(n => n.w === w).length >= w.max) continue; } else if (p.inv[w.slot]) continue; d.gone = true; const it = d.item; if (w.slot === 4) this.give(p, it, false); else { p.inv[w.slot] = it; if (w.slot === 1 && p.slot !== 5 && !p.pin) this.draw(p, 1); } this.emit('pickup', { p, w }); }
        }
      }
      this.drops = this.drops.filter(d => !d.gone && this.t - d.t < 240);
    }
    /* Weapon under the crosshair or at the feet, for swapping with the use key. */
    lookDrop(p) { const f = fwd(p.yaw, p.pitch), ey = this.eyeY(p); let b = null, bs = 0.86; for (const d of this.drops) { if (d.kind !== 'item' || d.item.w.slot > 2) continue; const x = d.x - p.x, y = d.y - ey, z = d.z - p.z, l = Math.hypot(x, y, z); if (l > 2.6) continue; const s = (x * f.x + y * f.y + z * f.z) / l; if (s > bs) { bs = s; b = d; } } return b; }

    /* ---------- use key: plant, cut, free a keeper, swap weapons ---------- */
    useKey(p, c, press, fireHeld) {
      const t = this.t, C = this.charge; if (this.phase === 'over' && !p.act) return;
      if (p.act) {
        const a = p.act, held = a.fire ? c.fire || c.use : c.use, moved = a.kind !== 'plant' && Math.hypot(p.x - a.x, p.z - a.z) > 0.6;
        if (!held || moved || !p.ground || (a.kind === 'cut' && C.state !== 'planted')) return this.cancel(p);
        if (t >= a.end) { p.act = null; if (a.kind === 'plant') this.plant(p, a.site); else if (a.kind === 'cut') this.cut(p); else this.freeKeeper(p, a.keeper); } return;
      }
      if (this.phase !== 'live' && this.phase !== 'planted') { if (press) this.swap(p); return; }
      if (p.inv[5] && p.ground && C.state === 'carried') { const s = this.siteAt(p); if (s) { p.act = { kind: 'plant', t, end: t + 3.2, site: s, x: p.x, z: p.z, fire: fireHeld }; if (p.slot !== 5) { this.draw(p, 5); p.act = { kind: 'plant', t, end: t + 3.2, site: s, x: p.x, z: p.z, fire: fireHeld }; } this.emit('plantStart', { p, site: s }); this.noise(p, 12, 'plant'); return; } if (fireHeld) return; }
      if (p.team === WEIR && C.state === 'planted' && p.ground && Math.hypot(p.x - C.x, p.z - C.z) < 1.7 && Math.abs(p.y - C.y) < 1.4) { if (C.cutter && C.cutter.act) return; C.cutter = p; p.act = { kind: 'cut', t, end: t + (p.kit ? 5 : 10), x: p.x, z: p.z }; p.scope = 0; this.emit('cutStart', { p, kit: p.kit }); this.noise(p, 14, 'cut'); return; }
      if (p.team === WEIR) for (const k of this.keepers) if ((k.state === 'held' || k.state === 'wait') && Math.hypot(k.x - p.x, k.z - p.z) < 1.7 && Math.abs(k.y - p.y) < 1.4) { p.act = { kind: 'free', t, end: t + (k.state === 'wait' ? 0.6 : p.kit ? 1.2 : 3), keeper: k, x: p.x, z: p.z }; this.emit('freeStart', { p, k }); return; }
      if (press) this.swap(p);
    }
    swap(p) { const d = this.lookDrop(p); if (!d) return; d.gone = true; this.drops = this.drops.filter(q => q !== d); this.give(p, d.item); this.emit('pickup', { p, w: d.item.w }); }
    cancel(p) { if (!p.act) return; const a = p.act; p.act = null; if (a.kind === 'cut') { this.charge.cutter = null; this.emit('cutStop', { p }); } if (a.kind === 'plant') this.emit('plantStop', { p }); }
    plant(p, site) {
      p.inv[5] = null; const f = fwd(p.yaw, 0); this.world.trace(p.x, p.y + 0.4, p.z, p.x + f.x * 0.45, p.y + 0.4, p.z + f.z * 0.45, 0.16, 0.12, 0.16, MOVE, T); const x = T.x, z = T.z; this.world.trace(x, p.y + 0.4, z, x, p.y - 0.4, z, 0.14, 0.1, 0.14, MOVE, T);
      this.charge = { state: 'planted', x, y: T.y - 0.1, z, yaw: p.yaw, site, by: p, t0: this.t, end: this.t + this.o.fuse, beep: this.t, cutter: null }; p.item = null; this.draw(p, this.best(p)); p.pts += 2; this.pay(p, 300); this.phase = 'planted'; this.phaseEnd = this.charge.end; this.emit('planted', { p, site }); if (this.brains) this.brains.onPlant(site);
    }
    cut(p) { this.charge.state = 'cut'; this.charge.by2 = p; p.pts += 2; this.pay(p, 300); this.emit('cut', { p }); this.endRound(WEIR, 'cut', p); }
    tickCharge() {
      const C = this.charge; if (C.state !== 'planted') return; const left = C.end - this.t;
      if (this.t >= C.beep) { this.emit('beep', { x: C.x, y: C.y, z: C.z, left }); C.beep = this.t + clamp(left / this.o.fuse, 0, 1) * 0.95 + 0.11; }
      if (left <= 0) { C.state = 'boom'; this.emit('boom', { x: C.x, y: C.y, z: C.z }); if (this.phase === 'planted') this.endRound(KILN, 'boom', C.by); for (const p of this.players) { if (!p.alive) continue; const d = Math.hypot(p.x - C.x, p.y - C.y, p.z - C.z), dm = 520 * Math.exp(-(d * d) / 260); if (dm > 4) this.hurt(p, null, dm, { part: 'chest', ap: 0.6, boom: true, d: { x: (p.x - C.x) / (d || 1), y: 0.5, z: (p.z - C.z) / (d || 1) } }); } }
    }

    /* ---------- throwables ---------- */
    tossState(p, yaw, pitch0, m) {
      const v = this.tossSpeed(m), pitch = clamp(pitch0 + (m > 0.7 ? 0.1 : 0.12) * (1 - Math.abs(pitch0) / 1.6), -1.5, 1.5), f = fwd(yaw, pitch), ey = this.eyeY(p) - (m > 0.7 ? 0.3 : 0.02);
      this.world.trace(p.x, ey, p.z, p.x + f.x * 0.3, ey + f.y * 0.3, p.z + f.z * 0.3, 0.06, 0.06, 0.06, NADE, T);
      return { x: T.x, y: T.y, z: T.z, px: T.x, py: T.y, pz: T.z, vx: f.x * v + p.vx * 0.9, vy: f.y * v + Math.max(0, p.vy) * 0.5, vz: f.z * v + p.vz * 0.9, n: 0, spin: 0 };
    }
    /* Where a throw would come to rest, with the points along the way. */
    predict(p, id, yaw, pitch, m, pts) {
      const s = this.tossState(p, yaw, pitch, m), dt = 1 / 48, end = id === 'frag' || id === 'flash' ? 1.62 : 3.2; let a = 0;
      while (a < end) { this.fly(s, dt); a += dt; if (pts) pts.push([s.x, s.y, s.z]); if (id === 'burner' && s.floor && a > 0.1) break; if (s.floor && Math.hypot(s.vx, s.vy, s.vz) < 0.45) break; }
      return s;
    }
    toss(p, it, m) {
      const i = p.inv[4].indexOf(it); if (i >= 0 && !this.o.free) p.inv[4].splice(i, 1);
      this.shells.push(Object.assign(this.tossState(p, p.yaw, p.pitch, m), { w: it.w, by: p, t: this.t }));
      this.emit('throw', { p, w: it.w }); p.pin = null; p.item = null; const more = p.inv[4].find(n => n.w === it.w); if (more && this.o.free) { p.item = null; this.draw(p, 4, it.w.id); } else this.draw(p, this.best(p));
    }
    tossSpeed(m) { return m > 0.7 ? 6.5 : m > 0.3 ? 12 : 17.5; }
    /* One step of a thrown object; shared with the aim preview and the bots' planner. */
    fly(s, dt) {
      s.vy -= 11.5 * dt; this.world.trace(s.x, s.y, s.z, s.x + s.vx * dt, s.y + s.vy * dt, s.z + s.vz * dt, 0.055, 0.055, 0.055, NADE, T2); s.x = T2.x; s.y = T2.y; s.z = T2.z;
      if (T2.f < 1) { const k = s.vx * T2.nx + s.vy * T2.ny + s.vz * T2.nz, e = 1.45; s.vx = (s.vx - T2.nx * k * e); s.vy = (s.vy - T2.ny * k * e); s.vz = (s.vz - T2.nz * k * e); const fr = T2.ny > 0.7 ? 0.72 : 0.86; s.vx *= fr; s.vz *= fr; s.n++; if (T2.ny > 0.7) s.floor = true; return Math.abs(k); } return 0;
    }
    tickShells() {
      for (const s of this.shells) {
        s.px = s.x; s.py = s.y; s.pz = s.z; const a = this.t - s.t, id = s.w.id; if (!s.rest) { const k = this.fly(s, DT); s.spin += DT * 9; if (k > 1.2) this.emit('bounce', { x: s.x, y: s.y, z: s.z, v: k, w: s.w }); if (s.floor && Math.hypot(s.vx, s.vy, s.vz) < 0.45) s.rest = true; }
        if (id === 'frag' && a > 1.65) this.burst(s); else if (id === 'flash' && a > 1.6) this.flash(s); else if (id === 'smoke' && ((s.rest && a > 0.6) || a > 3.2)) this.smoke(s); else if (id === 'burner' && ((s.floor && a > 0.1) || a > 2)) this.burn(s);
        else if (id === 'decoy' && s.rest) { s.next ??= this.t + 0.5; if (this.t > s.next) { const w = W[s.by.team ? 'heron' : 'brand']; this.emit('fake', { x: s.x, y: s.y, z: s.z, w }); this.noise({ ...s.by, x: s.x, y: s.y, z: s.z, fake: true }, 45, 'shot'); s.next = this.t + (this.rng.chance(0.6) ? 60 / w.rpm : this.rng.range(0.6, 1.8)); } if (a > 14) { s.gone = true; this.emit('puff', { x: s.x, y: s.y, z: s.z }); } }
      }
      this.shells = this.shells.filter(s => !s.gone);
    }
    burst(s) {
      s.gone = true; this.emit('frag', { x: s.x, y: s.y, z: s.z }); this.noise({ ...s.by, x: s.x, y: s.y, z: s.z }, 60, 'boom');
      for (const m of this.smokes) if (Math.hypot(m.x - s.x, m.y + 1 - s.y, m.z - s.z) < 7) m.holes.push({ x: s.x, y: s.y + 0.6, z: s.z, r: 2.9, t: this.t });
      for (const p of this.players) {
        if (!p.alive || (p !== s.by && !this.foe(p, s.by) && !this.o.ff)) continue; const dx = p.x - s.x, dy = p.y + 0.9 - s.y, dz = p.z - s.z, d = Math.hypot(dx, dy, dz); if (d > 9) continue;
        if (!this.world.clear(s.x, s.y + 0.15, s.z, p.x, p.y + 1.1, p.z, SHOT) && !this.world.clear(s.x, s.y + 0.15, s.z, p.x, p.y + 0.3, p.z, SHOT)) continue;
        this.hurt(p, s.by, 105 * Math.exp(-(d * d) / 20), { w: s.w, part: 'chest', ap: 0.58, x: p.x, y: p.y + 1, z: p.z, d: { x: dx / d, y: 0.4, z: dz / d } });
      }
      for (const k of this.keepers) if (k.state !== 'dead' && Math.hypot(k.x - s.x, k.z - s.z) < 2.5) k.fright = this.t;
    }
    flash(s) {
      s.gone = true; this.emit('flash', { x: s.x, y: s.y, z: s.z });
      for (const p of this.players) {
        if (!p.alive) continue; const ey = this.eyeY(p), dx = s.x - p.x, dy = s.y - ey, dz = s.z - p.z, d = Math.hypot(dx, dy, dz); if (d > 38 || !this.clearView(p.x, ey, p.z, s.x, s.y + 0.05, s.z)) continue;
        const f = fwd(p.yaw, p.pitch), c = (dx * f.x + dy * f.y + dz * f.z) / (d || 1), face = c > 0.6 ? 1 : c > 0 ? 0.55 : c > -0.5 ? 0.2 : 0.08, a = face * clamp(1.25 - d / 34, 0, 1) * (p !== s.by && !this.foe(p, s.by) ? 0.35 : 1); if (a < 0.06) continue;
        const until = this.t + a * 4.6; if (until > p.flashT) { p.flash0 = this.t; p.flashT = until; p.flashA = Math.min(1, a * 1.6); this.emit('blind', { p, a, by: s.by }); if (p.bot) p.bot.blind(a, s); }
      }
    }
    smoke(s) { s.gone = true; const m = new Smoke(this, s.x, s.y, s.z, s.by.team); this.smokes.push(m); this.emit('smoke', { x: s.x, y: s.y, z: s.z, m }); for (const f of this.fires) for (const c of f.cells) if (!c.out && m.at(c.x, c.y + 0.3, c.z) > 0.2) c.out = this.t; }
    burn(s) {
      s.gone = true; this.world.trace(s.x, s.y + 0.1, s.z, s.x, s.y - 3, s.z, 0.05, 0.05, 0.05, MOVE, T); const y = T.y - 0.05, a = this.nav.nearest(s.x, y, s.z, 3); this.emit('burn', { x: s.x, y, z: s.z }); if (this.smokes.some(m => m.at(s.x, y + 0.5, s.z) > 0.3 && m.amount(this.t) > 0.5)) { this.emit('douse', { x: s.x, y, z: s.z }); return; }
      const cells = this.nav.flood(a, 3.6).filter(([n, d]) => d < 3.5 * (0.72 + 0.28 * Math.sin(n * 7.3))).map(([n, d]) => ({ n, x: this.nav.X[n], y: this.nav.Y[n], z: this.nav.Z[n], on: this.t + d * 0.22, out: 0 }));
      if (!cells.length) return; const f = { cells, by: s.by, t0: this.t, end: this.t + 7, x: s.x, y, z: s.z, w: s.w }; for (const c of cells) this.nav.heat[c.n] += 25; this.fires.push(f);
    }
    tickFires() {
      if (!this.fires.length) return;
      for (const f of this.fires) {
        if (this.t > f.end || f.cells.every(c => c.out)) { f.gone = true; for (const c of f.cells) this.nav.heat[c.n] = Math.max(0, this.nav.heat[c.n] - 25); this.emit('fireEnd', { x: f.x, y: f.y, z: f.z }); continue; }
        if (this.n % 13) continue;
        for (const p of this.players) { if (!p.alive || (p !== f.by && !this.foe(p, f.by) && !this.o.ff)) continue; for (const c of f.cells) if (!c.out && c.on < this.t && Math.abs(c.x - p.x) < 0.5 && Math.abs(c.z - p.z) < 0.5 && Math.abs(c.y - p.y) < 0.9) { this.hurt(p, f.by, 8, { w: f.w, part: 'leg', ap: 1, fire: true, x: p.x, y: p.y + 0.3, z: p.z }); break; } }
      }
      this.fires = this.fires.filter(f => !f.gone);
    }

    /* ---------- keepers: the people to bring home in Extraction ---------- */
    freeKeeper(p, k) { k.state = 'follow'; k.lead = p; k.fright = 0; this.pay(p, 600); p.pts++; this.emit('freed', { p, k }); }
    tickKeepers() {
      for (const k of this.keepers) {
        k.px = k.x; k.py = k.y; k.pz = k.z; if (k.state !== 'follow') { k.vx = k.vz = 0; continue; }
        if (!k.lead.alive) { k.state = 'wait'; this.emit('keeperWait', { k }); continue; }
        const L = k.lead, d = Math.hypot(L.x - k.x, L.z - k.z);
        if (this.n % 20 === k.id * 7 % 20) k.path = d > 2 ? this.nav.path(this.nav.nearest(k.x, k.y, k.z), this.nav.nearest(L.x, L.y, L.z), { max: 160 }) : null;
        let wx = 0, wz = 0, sp = 0; if (k.path && d > 1.9) { let i = 1; while (i < k.path.length - 1 && Math.hypot(this.nav.X[k.path[i]] - k.x, this.nav.Z[k.path[i]] - k.z) < 0.8) i++; const n = k.path[Math.min(i + 1, k.path.length - 1)]; if (n !== undefined) { wx = this.nav.X[n] - k.x; wz = this.nav.Z[n] - k.z; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; sp = Math.min(5.6, d * 1.6); } }
        k.vx = lerp(k.vx || 0, wx * sp, 0.15); k.vz = lerp(k.vz || 0, wz * sp, 0.15); k.vy = -6; if (sp) k.yaw += wrap(yawTo(wx, wz) - k.yaw) * 0.12; else k.yaw += wrap(yawTo(L.x - k.x, L.z - k.z) - k.yaw) * 0.05; k.ground = true; this.stepSlide(k, DT, 0.86);
        for (const r of this.def.rescue || []) if (this.inRect(k, r)) { k.state = 'safe'; this.pay(L, 1000); L.pts += 3; this.emit('rescued', { p: L, k }); if (this.phase === 'live') this.endRound(WEIR, 'rescue', L); }
      }
    }

    /* ---------- shop ---------- */
    pay(p, n) { if (this.o.mode === 'sabotage' || this.o.mode === 'extraction') p.money = clamp(p.money + n, 0, 16000); }
    canBuy(p) { if (!p.alive) return false; if (this.o.free) return true; if (this.o.mode === 'ladder') return false; if (this.o.mode === 'ffa' || this.o.mode === 'team') return this.t - p.spawnT < 12; return (this.phase === 'freeze' || (this.phase === 'live' && this.t < this.liveT + 20)) && this.inRect(p, this.def.buy[p.team], 0.5); }
    price(id) { return this.o.free || this.o.mode === 'ffa' || this.o.mode === 'team' ? 0 : (W[id] || GEAR[id]).price; }
    why(p, id) { // reason a purchase is refused, or ''
      const g = GEAR[id], w = W[id], q = g || w; if (q.team !== undefined && q.team !== null && q.team !== p.team && !this.o.free) return 'other side only';
      if (id === 'vest' && p.armor >= 100) return 'already full'; if (id === 'helm' && p.armor >= 100 && p.helm) return 'already full'; if (id === 'cutter' && (p.kit || this.o.mode === 'ffa')) return 'already carried';
      if (w && w.slot === 4) { if (p.inv[4].filter(n => n.w === w).length >= w.max) return 'already carried'; if (p.inv[4].length >= 4) return 'hands full'; } if (w && w.slot < 3 && p.inv[w.slot] && p.inv[w.slot].w === w && p.inv[w.slot].ammo === w.mag && p.inv[w.slot].res === w.res) return 'already carried';
      return this.cost(p, id) > p.money ? 'not enough' : '';
    }
    cost(p, id) { const c = this.price(id); return id === 'helm' && p.armor >= 100 && !p.helm && c ? 350 : c; }
    buy(p, id) {
      if (!this.canBuy(p) || this.why(p, id)) return false; p.money -= this.cost(p, id);
      if (id === 'vest') p.armor = 100; else if (id === 'helm') { p.armor = 100; p.helm = true; } else if (id === 'cutter') p.kit = true; else this.give(p, id, W[id].slot < 3); this.emit('buy', { p, id }); return true;
    }

    /* ---------- rounds ---------- */
    outfit(p, fresh) {
      if (fresh || !p.inv[3]) { p.inv = { 1: null, 2: null, 2.5: null, 3: this.item('blade'), 4: [], 5: null }; p.inv[2] = this.item(p.team ? 'minnow' : 'wick'); p.armor = 0; p.helm = false; p.kit = false; }
      p.inv[5] = null; for (const s of [1, 2]) if (p.inv[s]) { p.inv[s].ammo = p.inv[s].w.mag; p.inv[s].res = p.inv[s].w.res; }
    }
    place(p, x, z, yaw, y = 0) { const a = this.nav.nearest(x, y, z, 4); p.x = p.px = x; p.y = p.py = a >= 0 ? this.nav.Y[a] + 0.02 : y; p.z = p.pz = z; if (a >= 0 && this.world.solid(x, p.y + 0.95, z, HW, 0.9, HW)) { p.x = p.px = this.nav.X[a]; p.z = p.pz = this.nav.Z[a]; } p.vx = p.vy = p.vz = 0; p.yaw = p.yaw0 = p.cmd.yaw = yaw; p.pitch = p.cmd.pitch = 0; p.duck = 0; p.ground = true; p.alive = true; p.hp = 100; p.dmgBy.clear(); p.act = null; p.pin = null; p.flashT = 0; p.scope = 0; p.shots = 0; p.bloom = 0; p.reloadEnd = 0; p.next = 0; p.slowT = 0; p.item = null; p.spawnT = this.t; p.last = 3; p.cmd.slot = 0; this.draw(p, this.best(p)); }
    start() {
      const m = this.o.mode; if (this.brains) this.brains.reset();
      if (m === 'sabotage' || m === 'extraction') { for (const p of this.players) p.money = 800; this.newRound(true); } else { this.phase = 'live'; this.liveT = this.t; this.phaseEnd = this.t + (m === 'range' ? 1e9 : this.o.length || 480); for (const p of this.players) { p.inv[3] = null; this.respawn(p); } this.emit('match', {}); }
    }
    newRound(fresh) {
      this.round++; this.phase = 'freeze'; this.phaseEnd = this.t + this.o.freeze + (this.round === 1 ? 3 : 0); this.drops = []; this.shells = []; this.smokes = []; for (const f of this.fires) for (const c of f.cells) this.nav.heat[c.n] = 0; this.fires = []; this.later = []; this.keepers = []; this.first = null; this.result = null;
      const spots = this.def.spawns.map(s => this.rng.shuffle(s.slice())), n = [0, 0];
      for (const p of this.here) { if (p.own !== p.human || p.parked) this.release(p); this.outfit(p, fresh || !p.alive); p.rk = 0; p.rdmg = 0; const s = spots[p.team][n[p.team]++ % spots[p.team].length], f = this.o.free ? 0 : this.wayOut(s, p.team); this.place(p, s[0], s[1], f, s[2] || 0); }
      this.charge = { state: 'none' }; if (this.o.mode === 'sabotage') { const all = this.side(KILN), up = all.filter(p => p.bot || p.human), k = up.length ? up : all, h = k.filter(p => p.bot), p = this.rng.pick(k.length > 1 && h.length && this.rng.chance(0.75) ? h : k); p.inv[5] = this.item('charge'); this.charge = { state: 'carried', by: p }; }
      if (this.o.mode === 'extraction') this.keepers = this.rng.shuffle(this.def.keepers.slice()).slice(0, 2).map((s, i) => ({ id: i, x: s[0], y: s[2] || 0, z: s[1], px: s[0], py: s[2] || 0, pz: s[1], yaw: s[3] || 0, vx: 0, vy: 0, vz: 0, duck: 0, state: 'held', ground: true }));
      this.emit('round', { n: this.round }); if (this.brains) this.brains.newRound();
    }
    /* Face the first long view on the way to the other camp, not the nearest wall. */
    wayOut(s, team) {
      const C = this.def.outs || (this.def.outs = new Map()); if (C.has(s)) return C.get(s); const N = this.nav, e = this.def.spawns[1 - team][0], P = N.path(N.nearest(s[0], s[2] || 0, s[1], 4), N.nearest(e[0], e[2] || 0, e[1], 4), {}) || []; let yaw = this.def.face ? this.def.face[team] : team ? Math.PI : 0, far = 0;
      for (const n of P.slice(6, 60)) { const x = N.X[n], y = N.Y[n], z = N.Z[n]; if (!this.world.clear(s[0], (s[2] || 0) + 1.6, s[1], x, y + 1.5, z, SIGHT)) break; const d = Math.hypot(x - s[0], z - s[1]); if (d > far) { far = d; yaw = yawTo(x - s[0], z - s[1]); } } C.set(s, yaw); return yaw;
    }
    /* The direction with the most open ground, so nobody comes back staring at a wall. */
    openWay(s) {
      const C = this.def.outs || (this.def.outs = new Map()); if (C.has(s)) return C.get(s); const N = 20, T = {}, y = (s[2] || 0) + 1.5, L = Array.from({ length: N }, (_, i) => { const a = i / N * Math.PI * 2, f = fwd(a, 0); this.world.ray(s[0], y, s[1], s[0] + f.x * 34, y, s[1] + f.z * 34, SIGHT, T); return Math.min(1, T.f ?? 1) * 34; }); let b = 0, bs = -1;
      for (let i = 0; i < N; i++) { const v = L[i] + 0.7 * (L[(i + 1) % N] + L[(i + N - 1) % N]); if (v > bs) { bs = v; b = i; } } const yaw = b / N * Math.PI * 2; C.set(s, yaw); return yaw;
    }
    /* Which squad holds the round tally; sides swap at half time. */
    squadOf(side) { return this.sideOf[0] === side ? 0 : 1; }
    endRound(side, why, star) {
      if (this.phase === 'over' || this.phase === 'end') return; this.phase = 'over'; this.phaseEnd = this.t + 6; const sq = this.squadOf(side); this.score[sq]++; this.history.push({ side, sq, why });
      const lose = 1 - side, planted = this.charge.t0 !== undefined; for (const p of this.here) {
        if (p.team === side) this.pay(p, why === 'boom' || why === 'cut' ? 3500 : why === 'rescue' ? 3500 : 3250); else if (!(why === 'time' && p.alive && lose === KILN && this.o.mode === 'sabotage')) this.pay(p, 1400 + 500 * Math.min(4, this.loss[1 - sq] - 1) + (planted && lose === KILN ? 800 : 0));
      }
      this.loss[sq] = Math.max(1, this.loss[sq] - 1); this.loss[1 - sq] = Math.min(5, this.loss[1 - sq] + 1);
      const w = this.side(side); star = star && star.team === side && (why === 'boom' || why === 'cut' || why === 'rescue') ? star : w.reduce((a, b) => (b.rk * 100 + b.rdmg > a.rk * 100 + a.rdmg ? b : a)); star.mvp++; star.pts++; this.result = { side, sq, why, star }; this.emit('roundEnd', this.result);
    }
    onKill(p, by, o) {
      const m = this.o.mode;
      if (m === 'ladder' && by && by !== p) {
        if (o.w && o.w.id === 'blade' && p.level > 0) { p.level--; this.emit('level', { p, down: true }); }
        if (o.w && (o.w.id === FL.LADDER[by.level] || (o.w.slot === 4))) { by.level++; if (by.level >= FL.LADDER.length) { by.level = FL.LADDER.length - 1; this.finish(by.squad, by); return; } this.emit('level', { p: by }); if (by.alive) this.arm(by); }
      }
      if ((m === 'team') && by && this.foe(by, p)) this.score[by.squad]++;
      if (m !== 'sabotage' && m !== 'extraction') { this.after(m === 'range' ? 1.5 : 2.6, () => { if (!this.over) this.respawn(p); }); return; }
      if (this.phase === 'over' || this.phase === 'freeze') return; const k = this.alive(KILN), w = this.alive(WEIR);
      if (k + w && this.phase === 'planted') { if (!w) this.endRound(KILN, 'kill', by); } else if (!k && this.phase === 'live') this.endRound(WEIR, 'kill', by); else if (!w) this.endRound(KILN, 'kill', by);
      if (!k && !w && this.phase === 'live') this.endRound(WEIR, 'time', by); if (this.phase !== 'over' && (k === 1 || w === 1) && p.team === (k === 1 ? KILN : WEIR)) this.emit('last', { team: k === 1 ? KILN : WEIR, foes: k === 1 ? w : k });
    }
    arm(p) { const id = FL.LADDER[p.level], w = W[id]; p.inv = { 1: null, 2: null, 2.5: null, 3: this.item('blade'), 4: [], 5: null }; if (w.slot !== 3) p.inv[w.slot] = this.item(id); p.item = null; this.draw(p, w.slot === 3 ? 3 : w.slot); }
    respawn(p) {
      const m = this.o.mode; let best = null, bs = -1e9; const L = m === 'range' && p.squad === 1 ? this.def.dummies : this.def.free || this.def.spawns.flat();
      if (m === 'range') best = p.squad === 1 ? L[(p.id - 1) % L.length] : this.def.spawns[0][0];
      else for (const s of L) { let d = 60; for (const q of this.players) if (q.alive && this.foe(p, q)) { const e = Math.hypot(q.x - s[0], q.z - s[1]); d = Math.min(d, e < 26 && this.clearView(q.x, this.eyeY(q), q.z, s[0], (s[2] || 0) + 1.5, s[1]) ? e * 0.3 : e); } d += this.rng.range(0, 14); if (d > bs) { bs = d; best = s; } }
      this.outfit(p, !p.keep); this.place(p, best[0], best[1], best[3] ?? this.openWay(best), best[2] || 0); p.home = best;
      if (m === 'ladder') this.arm(p); else if (m !== 'range') { p.armor = 100; p.helm = true; if (p.bot || !p.keep) { p.inv[1] = this.item(p.want || this.rng.pick(p.team ? ['heron', 'heron', 'stoat', 'osprey', 'tern', 'longwick'] : ['brand', 'brand', 'jackdaw', 'osprey', 'gnat', 'longwick'])); p.item = null; this.draw(p, 1); } } else if (p.human) { p.armor = 100; p.helm = true; if (!p.inv[1]) this.give(p, 'brand'); if (!p.inv[4].length) for (const n of NADES) this.give(p, n, false); }
      this.emit('spawn', { p });
    }
    finish(sq, star) { if (this.over) return; this.over = true; this.phase = 'end'; this.winner = sq; this.star = star || this.here.sort((a, b) => b.k - a.k)[0]; this.emit('matchEnd', { sq, star: this.star }); }
    rules() {
      if (this.over) return; const t = this.t, m = this.o.mode;
      if (m === 'range') return; if (m !== 'sabotage' && m !== 'extraction') { if (t >= this.phaseEnd) { const s = this.here.sort((a, b) => m === 'ladder' ? b.level - a.level || b.k - a.k : b.k - a.k)[0]; this.finish(m === 'team' ? (this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1) : s.squad, s); } return; }
      if (t < this.phaseEnd) return;
      if (this.phase === 'freeze') { this.phase = 'live'; this.liveT = t; this.phaseEnd = t + this.o.time; this.emit('go', {}); if (this.brains) this.brains.go(); }
      else if (this.phase === 'live') this.endRound(this.o.mode === 'extraction' ? KILN : WEIR, 'time');
      else if (this.phase === 'over') {
        const need = Math.floor(this.rounds / 2) + 1, [a, b] = this.score; if (a >= need || b >= need) return this.finish(a > b ? 0 : 1);
        if (a + b >= this.rounds) { if (this.ot >= 2) return this.finish(-1); this.ot = (this.ot || 0) + 1; this.rounds += 4; this.half = this.round + 2; this.reset(6000); this.emit('overtime', {}); this.newRound(true); return; }
        const h = this.half || Math.floor(this.o.rounds / 2); if (this.round === h && !this.swapped?.[h]) { (this.swapped ||= {})[h] = 1; this.sideOf.reverse(); for (const p of this.players) p.team = this.sideOf[p.squad]; this.reset(this.ot ? 6000 : 800); this.emit('half', {}); this.newRound(true); return; }
        this.newRound(false);
      }
    }
    reset(m) { this.loss = [1, 1]; for (const p of this.players) p.money = m; }

    /* ---------- what a person asks for besides moving and shooting ---------- */
    ask(p, k, v) {
      const m = this.o.mode, rounds = m === 'sabotage' || m === 'extraction'; if (k === 'take') return rounds && (this.phase === 'live' || this.phase === 'planted') && this.takeover(p, this.players[v]); if (!p.alive) return false;
      if (k === 'buy') { if (!this.buy(p, v)) return false; if (m === 'team' || m === 'ffa') p.keep = true; return true; }
      if (k === 'order') { if (!this.brains || !rounds) return false; this.brains.squads[p.team].command(p, v); return true; }
      if (p.act) return false; if (k === 'cycle') { this.cycle(p, v); return true; } return k === 'drop' && [1, 2, 4, 5].includes(p.slot) && !!this.dropItem(p, p.slot);
    }

    /* ---------- taking over a teammate after dying ---------- */
    takeover(me, p) { if (me.alive || !p || !p.alive || !p.bot || p.team !== me.team) return false; me.human = false; p.human = true; p.parked = p.bot; p.bot = null; p.cmd = { ...p.cmd, fire: 0, alt: 0, f: 0, s: 0, use: 0, duck: 0, walk: 0, jump: 0 }; this.emit('takeover', { p, me }); return true; }
    release(p) { if (p.own) p.human = true; else { p.human = false; if (p.parked) { p.bot = p.parked; p.parked = null; } } }
    get me() { return this.players.find(p => p.human) || null; }
  }
  const DICE = new Rng(1);
  const raySphere = (x, y, z, d, cx, cy, cz, r) => { const a = x - cx, b = y - cy, c = z - cz, B = a * d.x + b * d.y + c * d.z, C = a * a + b * b + c * c - r * r, D = B * B - C; return D < 0 ? null : -B - Math.sqrt(D); };
  const rayCapsule = (x, y, z, d, ax, ay, az, bx, by, bz, r) => { // closest approach of ray and segment, then chord
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = x - ax, wy = y - ay, wz = z - az, b = d.x * ux + d.y * uy + d.z * uz, c = ux * ux + uy * uy + uz * uz, p = d.x * wx + d.y * wy + d.z * wz, e = ux * wx + uy * wy + uz * wz, D = c - b * b;
    let s = D < 1e-6 ? 0 : clamp((e - b * p) / D, 0, 1); let t = b * s - p; const qx = ax + ux * s, qy = ay + uy * s, qz = az + uz * s; return raySphere(x, y, z, d, qx, qy, qz, r);
  };
  Object.assign(FL, { Sim, Smoke, DT, KILN, WEIR, NADES, STAND, DUCK, HW, ik, lower, sidle, stride });
})();
