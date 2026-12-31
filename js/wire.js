/* Fuseline: what travels between a browser and the match server. A person's inputs and the state of
   the match are packed by hand, because there are dozens a second; the rest is JSON. No DOM use. */
'use strict';
(() => {
  const { W, GEAR, SURF, NADES, Smoke, DT, clamp, wrap } = FL;
  const GUNS = Object.keys(W), GUN = Object.fromEntries(GUNS.map((id, i) => [id, i])), GOODS = [...GUNS, ...Object.keys(GEAR)];
  const SURFS = Object.values(SURF), SLOTS = [0, 1, 2, 2.5, 3, 4, 5, 'last', ...NADES], WORN = [1, 2, 2.5, 3, 5];
  const PHASES = ['wait', 'freeze', 'live', 'planted', 'over', 'end'], KEEPER = ['held', 'follow', 'wait', 'safe', 'dead'], ACTS = ['', 'plant', 'cut', 'free'];
  const KEYS = ['jump', 'duck', 'walk', 'fire', 'alt', 'reload', 'use'], ASKS = ['buy', 'drop', 'cycle', 'take', 'order'], ORDERS = ['follow', 'plan', 'stay', 0, 1];
  const INPUT = 1, UPDATE = 2, NONE = 255;
  const REACH = 32; // how far behind the match a screen shows the others at most, in steps: half a second

  /* ---------- writing and reading bytes ---------- */
  class Pen {
    constructor(size = 16384) { this.a = new Uint8Array(size); this.v = new DataView(this.a.buffer); this.i = 0; }
    u8(x) { this.v.setUint8(this.i, x); this.i += 1; return this; }
    i8(x) { this.v.setInt8(this.i, x); this.i += 1; return this; }
    u16(x) { this.v.setUint16(this.i, x, true); this.i += 2; return this; }
    i16(x) { this.v.setInt16(this.i, x, true); this.i += 2; return this; }
    u32(x) { this.v.setUint32(this.i, x, true); this.i += 4; return this; }
    f32(x) { this.v.setFloat32(this.i, x, true); this.i += 4; return this; }
    f64(x) { this.v.setFloat64(this.i, x, true); this.i += 8; return this; }
    /* A point: 2 mm steps across the ground, 1 mm steps in height. */
    at(q) { return this.u16(clamp(Math.round(q.x * 512), 0, 65535)).u16(clamp(Math.round((q.y + 16) * 1024), 0, 65535)).u16(clamp(Math.round(q.z * 512), 0, 65535)); }
    turn(a) { return this.u16(Math.round((wrap(a) + Math.PI) / (Math.PI * 2) * 65536) & 65535); }
    speed(v) { return this.i16(clamp(Math.round((v || 0) * 1000), -32767, 32767)); }
    text(s) { const b = new TextEncoder().encode(s); this.a.set(b, this.i); this.i += b.length; return this; }
    bytes() { return this.a.slice(0, this.i); }
  }
  class Reader {
    constructor(b) { this.a = b instanceof ArrayBuffer ? new Uint8Array(b) : b; this.v = new DataView(this.a.buffer, this.a.byteOffset, this.a.byteLength); this.i = 0; }
    u8() { return this.v.getUint8(this.i++); }
    i8() { return this.v.getInt8(this.i++); }
    u16() { this.i += 2; return this.v.getUint16(this.i - 2, true); }
    i16() { this.i += 2; return this.v.getInt16(this.i - 2, true); }
    u32() { this.i += 4; return this.v.getUint32(this.i - 4, true); }
    f32() { this.i += 4; return this.v.getFloat32(this.i - 4, true); }
    f64() { this.i += 8; return this.v.getFloat64(this.i - 8, true); }
    at(o) { o.x = this.u16() / 512; o.y = this.u16() / 1024 - 16; o.z = this.u16() / 512; return o; }
    turn() { return this.u16() / 65536 * Math.PI * 2 - Math.PI; }
    speed() { return this.i16() / 1000; }
    rest() { return this.i < this.a.length ? JSON.parse(new TextDecoder().decode(this.a.subarray(this.i))) : null; }
  }

  /* ---------- a person's inputs, one for every step ---------- */
  const goal = (k, v) => (k === 'buy' ? GOODS.indexOf(v) : k === 'order' ? ORDERS.indexOf(v) : k === 'cycle' ? (v > 0 ? 1 : 0) : v || 0);
  const wish = (k, v) => (k === 'buy' ? GOODS[v] : k === 'order' ? ORDERS[v] : k === 'cycle' ? (v ? 1 : -1) : v);
  const putInput = (o, c) => {
    let b = c.asks ? 128 : 0; KEYS.forEach((k, i) => { if (c[k]) b |= 1 << i; });
    o.u32(c.seq).u32(c.view).i8(clamp(c.lead || 0, -127, 127)).u8(c.life).u8(b).i8(Math.round(c.f * 127)).i8(Math.round(c.s * 127)).f32(c.yaw).f32(c.pitch).u8(Math.max(0, SLOTS.indexOf(c.slot)) | clamp(c.late || 0, 0, 7) << 4);
    if (c.asks) { o.u8(c.asks.length); for (const [k, v] of c.asks) o.u8(ASKS.indexOf(k)).u8(goal(k, v)); }
  };
  const getInput = r => {
    const c = { seq: r.u32(), view: r.u32(), lead: r.i8(), life: r.u8() }, b = r.u8(); KEYS.forEach((k, i) => { c[k] = b >> i & 1; });
    c.f = clamp(r.i8() / 127, -1, 1); c.s = clamp(r.i8() / 127, -1, 1); c.yaw = r.f32(); c.pitch = r.f32(); const q = r.u8(); c.slot = SLOTS[q & 15] || 0; c.late = q >> 4 & 7;
    if (!Number.isFinite(c.yaw)) c.yaw = 0; if (!Number.isFinite(c.pitch)) c.pitch = 0;
    c.seed = Math.imul(c.seq, 2654435761) >>> 0 || 1; // the dice for shots fired in this step
    if (b & 128) { c.asks = []; for (let n = r.u8(); n > 0; n--) { const k = ASKS[r.u8()], v = wish(k, r.u8()); if (k && v !== undefined) c.asks.push([k, v]); } }
    return c;
  };
  const packInputs = L => { const o = new Pen(2 + L.reduce((n, c) => n + 22 + (c.asks ? 1 + c.asks.length * 2 : 0), 0)); o.u8(INPUT).u8(L.length); for (const c of L) putInput(o, c); return o.a; };
  const readInputs = b => { const r = new Reader(b), L = []; if (r.u8() !== INPUT) return L; for (let n = r.u8(); n > 0; n--) L.push(getInput(r)); return L; };
  /* An input exactly as the server will read it, so the browser's guess starts from the same numbers. */
  const scrap = new Pen(1024), settle = c => { scrap.i = 0; putInput(scrap, c); return getInput(new Reader(scrap.a)); };

  /* ---------- the match, many times a second ---------- */
  const seen = (s, p) => { if (p.spot && s.t - p.spot < 1.2) return true; const i = s.brains && s.brains.squads[1 - p.team].info.get(p.id); return !!(i && i.sure && s.t - i.t < 1.6); };
  const putWorld = (o, s) => {
    o.u8(UPDATE).u32(s.n).f64(s.t).u8(PHASES.indexOf(s.phase)).f64(s.phaseEnd).f64(s.liveT || 0).u8(s.players.length);
    for (const p of s.players) {
      const it = p.item, a = p.act ? ACTS.indexOf(p.act.kind) : 0;
      o.u16((p.alive ? 1 : 0) | (p.ground ? 2 : 0) | p.scope << 2 | (p.pin ? 16 : 0) | (p.reloadEnd ? 32 : 0) | a << 6 | (p.inv[5] ? 256 : 0) | (seen(s, p) ? 512 : 0) | (p.bot && !p.person ? 1024 : 0));
      o.u8(p.net ? p.net.owed : 0).at(p).turn(p.yaw).i16(Math.round(p.pitch * 20000)).speed(p.vx).speed(p.vy).speed(p.vz).u8(clamp(Math.ceil(p.hp), 0, 255));
      o.u8(it ? GUN[it.w.id] : NONE).u8(Math.round(p.duck * 255)).u8(Math.round(p.gait * 255)).u8(Math.min(255, p.shots)).u8(it ? Math.min(255, it.ammo) : 0);
    }
    o.u8(s.keepers.length); for (const k of s.keepers) o.u8(KEEPER.indexOf(k.state)).u8(k.lead ? k.lead.id : NONE).at(k).turn(k.yaw).speed(k.vx).speed(k.vz);
    o.u8(s.shells.length); for (const q of s.shells) o.u16(q.id & 65535).u8(GUN[q.w.id]).u8(q.rest ? 1 : 0).at(q);
  };
  const getWorld = r => {
    r.u8(); const u = { n: r.u32(), t: r.f64(), phase: PHASES[r.u8()], phaseEnd: r.f64(), liveT: r.f64(), P: [], K: [], S: [] };
    for (let i = r.u8(); i > 0; i--) {
      const b = r.u16(), n = u.n - r.u8(), p = r.at({ n, at: u.n, alive: !!(b & 1), ground: !!(b & 2), scope: b >> 2 & 3, pin: !!(b & 16), loading: !!(b & 32), act: ACTS[b >> 6 & 3], charge: !!(b & 256), seen: !!(b & 512), bot: !!(b & 1024) });
      p.yaw = r.turn(); p.pitch = r.i16() / 20000; p.vx = r.speed(); p.vy = r.speed(); p.vz = r.speed(); p.hp = r.u8(); p.w = W[GUNS[r.u8()]] || null; p.duck = r.u8() / 255; p.gait = r.u8() / 255; p.shots = r.u8(); p.ammo = r.u8(); u.P.push(p);
    }
    for (let n = r.u8(); n > 0; n--) { const k = { state: KEEPER[r.u8()], lead: r.u8() }; r.at(k); k.yaw = r.turn(); k.vx = r.speed(); k.vz = r.speed(); u.K.push(k); }
    for (let n = r.u8(); n > 0; n--) u.S.push(r.at({ id: r.u16(), w: W[GUNS[r.u8()]], rest: !!r.u8() }));
    return u;
  };

  /* ---------- a person's own body, in full, so their browser can carry on from it ---------- */
  const EXACT = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'duck', 'landT', 'landSlow', 'slow', 'slowT', 'scopeT', 'next', 'step', 'ready', 'reloadEnd', 'reloadT', 'click', 'shots', 'shotT', 'bloom', 'spawnT', 'auto', 'armor', 'flashT', 'flash0', 'flashA'];
  const HELD = ['fire', 'alt', 'jump', 'use'], SHARED = ['spawnT', 'flashT', 'flash0']; // these three count in the time of the match
  const putOwn = (o, s, h) => {
    const p = h.body, a = p.act, n = p.pin, was = p.was; o.u32(h.ack).u8(h.life).u8(h.owed).u8(p.id); for (const k of EXACT) o.f64((p[k] || 0) - (SHARED.includes(k) ? h.owed * DT : 0));
    let b = (p.alive ? 16 : 0) | (p.ground ? 32 : 0) | (p.helm ? 64 : 0) | (p.kit ? 128 : 0); HELD.forEach((k, i) => { if (was[k]) b |= 1 << i; });
    o.u8(b).u8(p.scope).u8(SLOTS.indexOf(p.slot)).u8(SLOTS.indexOf(p.last)).u8(clamp(p.hp, 0, 255)).u16(p.money).u8(p.level);
    for (const k of WORN) { const it = p.inv[k]; if (it) o.u8(GUN[it.w.id]).u8(it.ammo).u16(it.res); else o.u8(NONE); }
    o.u8(p.inv[4].length); for (const it of p.inv[4]) o.u8(GUN[it.w.id]); o.u8(p.slot === 4 ? Math.max(0, p.inv[4].indexOf(p.item)) : 0);
    o.u8(a ? ACTS.indexOf(a.kind) : 0); if (a) o.f64(a.t).f64(a.end).f64(a.x).f64(a.z).u8(a.fire ? 1 : 0).u8(a.site ? s.def.sites.indexOf(a.site) : a.keeper ? a.keeper.id : 0);
    o.u8(n ? 1 : 0); if (n) o.f64(n.t).u8(n.m * 2).f64(n.go || 0);
  };
  const getOwn = r => {
    const o = { ack: r.u32(), life: r.u8(), behind: r.u8() * DT, body: r.u8(), set: {} }, p = o.set; for (const k of EXACT) p[k] = r.f64();
    const b = r.u8(); p.was = {}; HELD.forEach((k, i) => { p.was[k] = b >> i & 1; }); p.alive = !!(b & 16); p.ground = !!(b & 32); p.helm = !!(b & 64); p.kit = !!(b & 128);
    p.scope = r.u8(); p.slot = SLOTS[r.u8()]; p.last = SLOTS[r.u8()]; p.hp = r.u8(); p.money = r.u16(); p.level = r.u8(); p.inv = {};
    for (const k of WORN) { const g = r.u8(); p.inv[k] = g === NONE ? null : { w: W[GUNS[g]], ammo: r.u8(), res: r.u16() }; }
    p.inv[4] = []; for (let n = r.u8(); n > 0; n--) p.inv[4].push({ w: W[GUNS[r.u8()]], ammo: 0, res: 0 }); const i = r.u8(); p.item = p.slot === 4 ? p.inv[4][i] : p.inv[p.slot];
    const a = ACTS[r.u8()]; o.act = a ? { kind: a, t: r.f64(), end: r.f64(), x: r.f64(), z: r.f64(), fire: !!r.u8(), what: r.u8() } : null;
    p.pin = null; if (r.u8()) { p.pin = { t: r.f64(), m: r.u8() / 2 }; const go = r.f64(); if (go) p.pin.go = go; }
    return o;
  };

  /* ---------- slower things, sent only when they change ---------- */
  const r3 = v => Math.round(v * 1000) / 1000, rounds = s => s.o.mode === 'sabotage' || s.o.mode === 'extraction', spare = w => ({ w, ammo: 0, res: 0 });
  const PARTS = {
    /* score and sides */
    g: { pack: s => [s.round, s.rounds, s.score, s.sideOf, s.over ? 1 : 0, s.winner ?? null, s.star ? s.star.id : null], open(m, v) { [m.round, m.rounds, m.score, m.sideOf] = v; m.over = !!v[4]; m.winner = v[5]; m.star = v[6] === null ? null : m.players[v[6]]; for (const p of m.players) p.team = m.sideOf[p.squad]; } },
    h: { pack: s => s.history.map(q => [q.side, q.sq, q.why]), open(m, v) { m.history = v.map(([side, sq, why]) => ({ side, sq, why })); } },
    /* who sits where: name, picture, character, and whether a person holds the seat. Without bots, the other seats are empty. */
    n: { pack: s => s.players.map(p => [p.name, p.person ? 1 : 0, p.pic || '', p.look]), open(m, v) { v.forEach(([name, person, pic, look], i) => Object.assign(m.players[i], { name, person: !!person, pic, look, empty: !person && !m.o.bots })); } },
    l: { pack: s => s.players.map(p => p.lag ?? null), open(m, v) { v.forEach((l, i) => { m.players[i].lag = l; }); } },
    c: { pack: s => { const C = s.charge; return C.state === 'none' ? null : [C.state, r3(C.x || 0), r3(C.y || 0), r3(C.z || 0), r3(C.yaw || 0), C.end || 0, C.t0 ?? null, C.site ? s.def.sites.indexOf(C.site) : null, C.by ? C.by.id : null, C.cutter ? C.cutter.id : null]; },
      open(m, v) { if (!v) { m.real = { state: 'none' }; return; } const [state, x, y, z, yaw, end, t0, site, by, cutter] = v, who = i => (i === null ? null : m.players[i]); m.real = { state, x, y, z, yaw, end, site: site === null ? null : m.def.sites[site], by: who(by), cutter: who(cutter) }; if (t0 !== null) m.real.t0 = t0; } },
    d: { pack: s => s.drops.map(d => [d.id, d.kind === 'item' ? d.item.w.id : d.kind, r3(d.x), r3(d.y), r3(d.z), r3(d.yaw), d.rest ? 1 : 0]), open(m, v) { m.drops = v.map(([id, w, x, y, z, yaw, rest]) => ({ id, kind: w === 'kit' || w === 'charge' ? w : 'item', item: w === 'kit' ? null : spare(W[w]), x, y, z, yaw, rest: !!rest })); } },
    f: { pack: s => s.fires.map(f => [f.id, r3(f.x), r3(f.y), r3(f.z), f.end, f.cells.map(c => [c.n, r3(c.on), c.out])]),
      open(m, v) { const N = m.nav, old = m.fires; m.fires = v.map(([id, x, y, z, end, L]) => { const f = old.find(q => q.id === id) || { id, x, y, z, end, cells: L.map(([n, on]) => ({ n, x: N.X[n], y: N.Y[n], z: N.Z[n], on, out: 0 })) }; L.forEach((c, i) => { f.cells[i].out = c[2]; }); return f; }); } },
    k: { pack: s => s.smokes.map(q => [q.id, q.x, q.y, q.z, q.team, q.t0, q.holes.map(h => [r3(h.x), r3(h.y), r3(h.z), h.r, h.t])]),
      open(m, v) { const old = m.smokes; m.smokes = v.map(([id, x, y, z, team, t0, H]) => { let q = old.find(e => e.id === id); if (!q) { q = new Smoke(m, x, y, z, team); q.id = id; q.t0 = t0; } q.holes = H.map(([a, b, c, r, t]) => ({ x: a, y: b, z: c, r, t })); return q; }); } }
  };
  /* one part for each player: tallies, and what they carry for the people watching through their eyes */
  const tally = p => [p.k, p.d, p.a, p.hs, p.mvp, p.pts, p.dealt, p.level, Math.ceil(p.armor), p.helm ? 1 : 0, p.kit ? 1 : 0, [1, 2, 2.5, 3].map(k => (p.inv[k] ? p.inv[k].w.id : 0)), p.inv[4].map(n => n.w.id)];
  const openTally = (m, i, v) => {
    const p = m.players[i]; [p.k, p.d, p.a, p.hs, p.mvp, p.pts, p.dealt] = v; if (p.id === m.mineId) return; [p.level, p.armor, p.helm, p.kit] = v.slice(7, 11);
    const [a, b, c, d] = v[11].map(id => (id ? spare(W[id]) : null)); p.inv = { 1: a, 2: b, 2.5: c, 3: d, 4: v[12].map(id => spare(W[id])), 5: p.inv[5] };
  };
  /* Every part as text, by name. The server sends a person only the parts that changed since the last time. */
  const packParts = s => {
    const o = {}; for (const k in PARTS) o[k] = JSON.stringify(PARTS[k].pack(s)); s.players.forEach((p, i) => { o['p' + i] = JSON.stringify(tally(p)); });
    if (rounds(s)) for (const q of [0, 1]) o['m' + q] = JSON.stringify(s.players.filter(p => p.squad === q).map(p => p.money)); // credits, for that squad only
    return o;
  };
  const openPart = (m, k, v) => {
    if (PARTS[k]) PARTS[k].open(m, v); else if (k[0] === 'p') openTally(m, +k.slice(1), v);
    else if (k[0] === 'm') m.players.filter(p => p.squad === +k[1]).forEach((p, i) => { if (p.id !== m.mineId) p.money = v[i]; });
  };

  /* ---------- things that happen ---------- */
  const WHO = ['p', 'by', 'me', 'star', 'help'], dir = d => [r3(d.x), r3(d.y), r3(d.z)], undir = ([x, y, z]) => ({ x, y, z });
  const face = m => [r3(m.x), r3(m.y), r3(m.z), r3(m.nx), r3(m.ny), r3(m.nz), SURFS.indexOf(m.surf) + (m.out ? 32 : 0)];
  const unface = ([x, y, z, nx, ny, nz, s]) => ({ x, y, z, nx, ny, nz, surf: SURFS[s & 31], out: s > 31 });
  const packEvent = (e, s) => {
    const o = { t: e.t };
    for (const k in e) {
      const v = e[k]; if (k === 't' || v === undefined || v === null || v === false) continue;
      if (WHO.includes(k) || k === 'w' || k === 'k') o[k] = v.id; else if (k === 'site') o.site = s.def.sites.indexOf(v); else if (k === 'd') o.d = dir(v);
      else if (k === 'm') o.m = typeof v === 'number' ? v : v.id; else if (k === 'wall' && v.surf) o.wall = face(v);
      else if (k === 'hits') { o.o = dir(v[0]); o.hits = v.map(h => [r3(h.ex), r3(h.ey), r3(h.ez), h.marks.filter(m => !m.body).map(face)]); } else o[k] = typeof v === 'number' ? r3(v) : v;
    }
    if (e.star) o.rk = e.star.rk; return o;
  };
  const openEvent = (o, m) => {
    const e = { ...o }; for (const k of WHO) if (e[k] !== undefined) e[k] = m.players[e[k]]; if (e.w) e.w = W[e.w]; if (e.k !== undefined) e.k = m.keepers[e.k]; if (e.site !== undefined) e.site = m.def.sites[e.site];
    if (e.d) e.d = undir(e.d); if (Array.isArray(e.wall)) e.wall = unface(e.wall); if (e.t === 'smoke') e.m = m.smokes.find(q => q.id === o.m);
    if (e.hits) { const [x, y, z] = e.o; e.hits = e.hits.map(([ex, ey, ez, L]) => ({ x, y, z, ex, ey, ez, marks: L.map(unface) })); } if (e.star && o.rk !== undefined) e.star.rk = o.rk; return e;
  };

  FL.Wire = { Pen, Reader, INPUT, UPDATE, REACH, GOODS, packInputs, readInputs, settle, putWorld, getWorld, putOwn, getOwn, packParts, openPart, packEvent, openEvent };
})();
