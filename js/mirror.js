/* Fuseline: an online match as one browser sees it. The match runs on the server. This copy uses the same rules
   to move its own player at once, then puts right whatever the server disagrees with. Everyone else is drawn a
   few steps in the past, between two updates. main.js treats it like any other match. No DOM use. */
'use strict';
(() => {
  const { Sim, Wire, DT, W, lerp, wrap, clamp } = FL, RULE = Sim.prototype;
  /* Requests this browser carries out by itself, without waiting for the server to agree. */
  const GUESS = new Set(['buy', 'drop', 'cycle']);
  /* News that cannot wait for the slightly late picture of the others. */
  const NOW = new Set(['round', 'go', 'match', 'roundEnd', 'matchEnd', 'half', 'overtime', 'last', 'radio', 'planted', 'cut', 'boom', 'freed', 'rescued', 'keeperWait', 'chargeDrop', 'chargePick', 'level', 'takeover']);
  const BOT = {}, START = 5, WALK = 8, STALE = 128, { REACH } = Wire, TAKES = { plant: 3.2, cut: 10, free: 3 }, WITH_KIT = { plant: 3.2, cut: 5, free: 1.2 };

  class Mirror extends Sim {
    /* post(bytes) sends to the server. seat is the player this person owns; mineId is the one they control now. */
    constructor(map, o, seat, post) {
      super(map, { ...o, human: false }); this.online = true; this.post = post; this.mineId = seat; this.life = -1; this.seq = 0; this.sent = []; this.out = []; this.asks = []; this.real = { state: 'none' };
      this.rn = 0; this.last = 0; this.knew = 0; this.ofs = 0; this.hold = START; this.low = this.was = 99; this.seen = []; this.wait = []; this.track = this.players.map(() => []); this.slip = [0, 0, 0]; this.heard = false; this.marks = [];
      for (const p of this.players) p.bot = BOT; const me = this.players[seat]; me.own = me.human = true; me.bot = null;
    }
    get me() { return this.players[this.mineId]; }

    /* ---------- one step ---------- */
    step() {
      this.n++; for (const p of this.players) { p.px = p.x; p.py = p.y; p.pz = p.z; }
      if (!this.heard) return; this.mine(); this.clock(); this.others();
      while (this.wait.length && this.wait[0].at <= this.rn) this.tell(this.wait.shift());
      this.smokes = this.smokes.filter(s => this.t - s.t0 < s.life);
    }
    /* This person's controls for the step: send them, and act on them without waiting. */
    mine() {
      const p = this.me, c = Wire.settle({ ...p.cmd, seq: ++this.seq, view: this.rn, lead: this.knew - this.rn, life: this.life, asks: this.asks.length ? this.asks.splice(0, 12) : null });
      p.cmd.slot = 0; this.sent.push(c); this.out.push(c); if (this.sent.length > STALE * 2) this.sent.shift();
      if (this.sent.length < STALE) this.play(p, c); // two seconds without an answer: stop guessing
    }
    play(p, c) {
      this.t += DT; if (c.life !== this.life) return; // meant for a body this person no longer has
      if (this.quiet && c.asks) for (const [k, v] of c.asks) if (GUESS.has(k)) RULE.ask.call(this, p, k, v);
      if (p.alive && p.item) { p.cmd = { ...c }; this.tickPlayer(p); this.shove(p); }
      if (this.phase === 'freeze' && this.t >= this.phaseEnd) { this.phase = 'live'; this.liveT = this.t; }
    }
    /* The push the server gives two bodies in one place, for this player only. The others are drawn a little late, so it counts with where they should be by now. */
    shove(p) {
      if (p.act) return; const T = clamp(this.t - this.rn * DT, 0, 0.4); for (const q of this.players) {
        if (q === p || !q.alive || Math.abs(q.y - p.y) > 1.5) continue; const dx = p.x - q.x - q.vx * T, dz = p.z - q.z - q.vz * T, d = Math.hypot(dx, dz); if (d >= 0.74 || d < 0.01) continue; const k = (0.74 - d) * 4 / d; p.vx += dx * k; p.vz += dz * k;
      }
    }
    /* Called once a picture. Two steps or more go in one message: each message can get lost and hold up all that follow, so half as many is better. */
    flush() { while (this.out.length > 1) this.post(Wire.packInputs(this.out.splice(0, 100))); }

    /* ---------- everyone else ---------- */
    /* Which step of the others to show: a little behind the newest update, further when the line is uneven. But no further
       than the server looks back for a shot, or what is hit on this screen would not count: then catch up at once.
       The server acts on input seq in step seq + ofs. When nothing new comes, the others walk on for WALK steps. */
    clock() {
      const back = this.seq + 1 + this.ofs - this.rn; let lead = this.last - this.rn, go = 1; if (lead > 48) { this.rn = this.last - START; lead = START; this.low = this.was = 99; }
      this.low = Math.min(this.low, lead); if (this.n % 64 === 0) { this.was = this.low; this.low = lead; } const least = Math.min(this.low, this.was);
      if (this.hold > 0) { this.hold--; go = 0; } else if (lead <= -WALK) go = 0; else if (back > REACH && lead > START) go = 3;
      else if (this.n % 8 === 0 && (least > 2 || (least < 1 && back < REACH))) { const d = least > 2 ? 1 : -1; go += d; this.low -= d; this.was -= d; } this.rn += go;
    }
    others() {
      const rn = this.rn; this.knew = this.last; for (const q of this.players) {
        if (q === this.me) continue; const T = this.track[q.id]; while (T.length > 1 && T[1].n <= rn) T.shift(); const a = T[0], alive = a.alive && !(q.goneAt > a.at), b = alive && T[1] && T[1].alive ? T[1] : null;
        if (alive) { this.pose(q, a, b, rn); if (!q.alive) { q.px = q.x; q.py = q.y; q.pz = q.z; q.trail = []; } q.trail.unshift(this.pose({}, a, b, rn)); if (q.trail.length > 8) q.trail.pop(); }
        q.alive = alive; q.hp = alive ? a.hp : 0; q.scope = a.scope; q.shots = a.shots; q.spot = a.seen ? this.t : 0; q.bot = a.bot ? BOT : null; q.slot = a.w ? a.w.slot : 3;
        if (!a.w) q.item = null; else if (!q.item || q.item.w !== a.w) q.item = { w: a.w, ammo: a.ammo, res: 0 }; else q.item.ammo = a.ammo; q.inv[5] = a.charge ? { w: W.charge, ammo: 0, res: 0 } : null;
        q.pin = a.pin ? q.pin || { t: this.t, m: 0 } : null; if (!a.loading) q.reloadEnd = 0; else if (!q.reloadEnd && a.w) q.reloadEnd = this.t + a.w.rel;
        if (!a.act) q.act = null; else if (!q.act || q.act.kind !== a.act) q.act = { kind: a.act, t: this.t, end: this.t + (q.kit ? WITH_KIT : TAKES)[a.act] };
      }
      const S = this.seen; while (S.length > 1 && S[1].n <= rn) S.shift(); const A = S[0], B = S[1], k = B ? clamp((rn - A.n) / (B.n - A.n), 0, 1) : 0, mix = (a, b, f) => (b ? lerp(a[f], b[f], k) : a[f]);
      this.keepers = A.K.map((a, i) => { const b = B && B.K[i], q = this.keepers[i] || { id: i, duck: 0, ground: true, x: a.x, y: a.y, z: a.z }; q.px = q.x; q.py = q.y; q.pz = q.z; for (const f of ['x', 'y', 'z', 'vx', 'vz']) q[f] = mix(a, b, f); q.yaw = b ? wrap(a.yaw + wrap(b.yaw - a.yaw) * k) : a.yaw; q.state = a.state; q.lead = this.players[a.lead] || null; return q; });
      this.shells = A.S.map(a => { const b = B && B.S.find(e => e.id === a.id), q = this.shells.find(e => e.id === a.id) || { id: a.id, w: a.w, spin: 0, x: a.x, y: a.y, z: a.z }; q.px = q.x; q.py = q.y; q.pz = q.z; for (const f of ['x', 'y', 'z']) q[f] = mix(a, b, f); if (!a.rest) q.spin += DT * 9; return q; });
    }
    before(p, q, k) { return q.trail && q.trail[k] ? Object.assign(Object.create(q), q.trail[k]) : RULE.before.call(this, p, q, k); }
    /* Nobody glides across the map from where the last round ended. */
    cutTo() {
      for (const e of this.wait.splice(0)) this.tell(e); for (const T of this.track) T.splice(0, T.length - 1); this.seen.splice(0, this.seen.length - 1); this.rn = this.last; this.hold = START; this.keepers = []; this.shells = []; this.others();
      for (const p of this.players) { p.px = p.x; p.py = p.y; p.pz = p.z; p.dmgBy.clear(); }
    }

    /* ---------- an update from the server ---------- */
    take(bytes) {
      const r = new Wire.Reader(bytes), u = Wire.getWorld(r), own = Wire.getOwn(r), more = r.rest() || {}; if (u.n <= this.last) return; const swap = own.body !== this.mineId; if (swap) { this.me.human = false; this.mineId = own.body; this.me.human = true; }
      for (const k in more) if (k !== 'e') Wire.openPart(this, k, more[k]);
      this.last = u.n; this.seen.push(u); if (this.seen.length > 60) this.seen.shift();
      u.P.forEach((p, i) => { // one more point on each player's line; coming back or going down starts a new one
        const T = this.track[i], z = T[T.length - 1]; if (z && z.alive !== p.alive) p.n = u.n; if (z && p.n <= z.n) { p.n = z.n; T[T.length - 1] = p; } else T.push(p); if (T.length > 80) T.shift();
      });
      if (!this.heard) { this.heard = true; this.rn = u.n; this.cutTo(); }
      this.settle(u, own, swap); for (const e of more.e || []) { if (e.t === 'round') this.cutTo(); if (e.p === this.mineId || e.by === this.mineId || NOW.has(e.t) || e.at <= this.rn) this.tell(e); else this.wait.push(e); }
      if (this.wait.length > 900) this.wait.splice(0, 300); if (this.ev.length > 900) this.ev.splice(0, 300); // nobody is looking
    }
    /* Start from the server's word on this player, then redo the steps it has not seen yet. */
    settle(u, own, swap) {
      const p = this.me, fresh = swap || own.life !== this.life, was = p.item && p.item.w, busy = p.act, { x, y, z, gait } = p, hands = p.cmd, a = own.act; if (fresh) { this.life = own.life; this.asks = []; }
      Object.assign(p, own.set, { bot: null }); p.item ||= p.inv[3]; p.act = a && { kind: a.kind, t: a.t, end: a.end, x: a.x, z: a.z, fire: a.fire }; if (a && a.kind === 'plant') p.act.site = this.def.sites[a.what]; if (a && a.kind === 'free') p.act.keeper = this.keepers[a.what];
      this.t = u.t - own.behind; this.ofs = u.n - Math.round(own.behind / DT) - own.ack; this.phase = u.phase; this.phaseEnd = u.phaseEnd; this.liveT = u.liveT; this.charge = { ...this.real }; while (this.sent.length && this.sent[0].seq <= own.ack) this.sent.shift();
      this.quiet = true; for (const c of this.sent) this.play(p, c); for (const [k, v] of this.asks) if (GUESS.has(k)) RULE.ask.call(this, p, k, v); this.quiet = false; p.gait = gait;
      if (fresh) { p.yaw0 = p.yaw; p.px = p.x; p.py = p.y; p.pz = p.z; p.cmd = { f: 0, s: 0, jump: 0, duck: 0, walk: 0, fire: 0, alt: 0, reload: 0, use: 0, slot: 0, yaw: p.yaw, pitch: p.pitch }; this.slip = [0, 0, 0]; this.ev.push({ t: 'self', p }); return; }
      p.cmd = hands; const d = [p.x - x, p.y - y, p.z - z]; p.px += d[0]; p.py += d[1]; p.pz += d[2]; if (Math.hypot(...d) < 2) d.forEach((v, i) => { this.slip[i] -= v; }); // drawn as a short glide, not a jump
      if (busy && !p.act) this.ev.push({ t: { plant: 'plantStop', cut: 'cutStop' }[busy.kind] || 'quit', p }); if (p.alive && p.item && p.item.w !== was) this.ev.push({ t: 'draw', p, w: p.item.w });
    }
    /* Something happened: keep what the readouts need, then hand it on to be seen and heard. */
    tell(o) {
      const e = Wire.openEvent(o, this), p = e.p, other = p && p !== this.me;
      if (e.t === 'hurt' && e.by === this.me) { const i = this.marks.findIndex(m => m.p === p); if (i >= 0) { const [m] = this.marks.splice(i, 1); e.known = m.head || e.part !== 'head'; } }
      if (e.t === 'hurt') { if (e.by && e.by !== p) { const q = p.dmgBy.get(e.by.id) || { d: 0, n: 0 }; q.d += e.dmg; q.n++; p.dmgBy.set(e.by.id, q); } }
      else if (e.t === 'kill') { p.alive = false; p.hp = 0; p.deadAt = this.t; p.goneAt = o.at; } else if (e.t === 'spawn') { p.dmgBy.clear(); p.spawnT = this.t - (this.seq + this.ofs - o.at) * DT; } // the news is late: count back to when it happened
      else if (other && e.t === 'reload') p.reloadEnd = this.t + e.w.rel + (e.w.shells ? 0.35 : 0); else if (other && e.t === 'shell') p.reloadEnd = this.t + e.w.rel;
      else if (other && e.t === 'blind') { p.flash0 = this.t; p.flashT = this.t + e.a * 4.6; p.flashA = Math.min(1, e.a * 1.6); }
      this.ev.push(e);
    }

    /* ---------- what this copy must not decide by itself ---------- */
    emit(t, o) { o = o || {}; o.t = t; if (!this.quiet && t !== 'chargeDrop') this.ev.push(o); return o; }
    ask(p, k, v) { if (p !== this.me) return false; const ok = GUESS.has(k) ? RULE.ask.call(this, p, k, v) : true; if (ok && this.asks.length < 40) this.asks.push([k, v]); return ok && GUESS.has(k); }
    bullet(...a) { return this.quiet ? { marks: [] } : RULE.bullet.apply(this, a); }
    useKey(p, c, press, held) { if (p.act && this.t >= p.act.end) p.act.end = this.t + DT; RULE.useKey.call(this, p, c, press, held); } // the server says when it is done
    toss(p, it, m) { const L = this.shells; this.shells = []; RULE.toss.call(this, p, it, m); this.shells = L; }
    addDrop() { return {}; }
    /* Whoever my bullets hit on this screen shows it at once. The server decides, and says so a moment later: see tell(). */
    hurt(p, by, dmg, o) {
      if (this.quiet || by !== this.me || !p.alive || this.phase === 'freeze' || (this.o.mode !== 'sabotage' && this.o.mode !== 'extraction' && this.t < p.spawnT + 1.2)) return;
      this.marks = this.marks.filter(m => this.t - m.t < 1.5); this.marks.push({ p, t: this.t, head: o.part === 'head' }); this.emit('hurt', { p, by, dmg: 0, ...o, armor: o.part === 'head' ? p.helm : p.armor > 0 });
    }
    swap() { }
  }
  Object.assign(FL, { Mirror });
})();
