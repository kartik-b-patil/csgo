/* Fuseline: bot players. Each bot sees, hears and aims with human limits and drives the
   same controls a person does. A squad brain picks the plan; bots carry it out. */
'use strict';
(() => {
  const { clamp, lerp, wrap, yawTo, Rng, DEG, W, KILN, WEIR, SIGHT, recoil } = FL;
  /* miss: how far their bursts land beside the target without them noticing, measured in what they aim at. */
  const SKILL = [
    { name: 'Easy', react: 0.62, err: 4.4, miss: 1.5, turn: 5, ctl: 0.3, head: 0.05, fov: 48, hear: 0.6, nade: 0.3, rest: 1.5 },
    { name: 'Normal', react: 0.4, err: 2.7, miss: 1.2, turn: 7.5, ctl: 0.5, head: 0.14, fov: 54, hear: 0.8, nade: 0.55, rest: 1.15 },
    { name: 'Hard', react: 0.27, err: 1.6, miss: 1, turn: 11, ctl: 0.72, head: 0.32, fov: 58, hear: 1, nade: 0.8, rest: 0.95 },
    { name: 'Expert', react: 0.18, err: 0.9, miss: 0.8, turn: 16, ctl: 0.9, head: 0.55, fov: 62, hear: 1.15, nade: 1, rest: 0.8 }];
  const COVER = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];

  class Squad {
    constructor(brains, side) { this.b = brains; this.sim = brains.sim; this.side = side; this.luck = {}; this.info = new Map(); this.task = null; }
    get bots() { return this.sim.players.filter(p => p.team === this.side && p.bot && p.alive).map(p => p.bot); }
    get attack() { return this.side === (this.sim.o.mode === 'extraction' ? WEIR : KILN); }
    newRound() {
      const s = this.sim, r = s.rng; this.info.clear(); this.cut = null; this.exec = false; this.order = null; this.swapped = false; this.retake = 0; this.cutter = null; this.next = 0; this.lead = null;
      const bots = this.bots; this.mood = this.economy(bots); for (const b of bots) { b.round(); b.shopAt = s.t + r.range(0.6, Math.min(5, s.o.freeze * 0.6)); }
      if (this.attack) this.planAttack(bots); else this.planDefence(bots);
    }
    economy(bots) {
      const s = this.sim, first = s.round === 1 || s.round === (s.half || Math.floor(s.o.rounds / 2)) + 1; if (first) return 'pistol';
      const m = bots.map(b => b.p.money + (b.p.inv[1] ? 2600 : 0)); if (!m.length) return 'full'; const rich = m.filter(v => v >= 3800).length / m.length, avg = m.reduce((a, b) => a + b, 0) / m.length;
      const last = s.round === (s.half || Math.floor(s.o.rounds / 2)) || Math.max(...s.score) >= Math.floor(s.rounds / 2); return rich >= 0.55 ? 'full' : avg < 2300 && !last ? 'eco' : 'half';
    }
    planAttack(bots, forced) {
      const s = this.sim, r = s.rng, sites = s.def.sites; if (!sites || !sites.length) return;
      let site = forced; if (!site) { const w = sites.map(q => 1 + (this.luck[q.id] || 0) * 0.35); let x = r.next() * w.reduce((a, b) => a + b, 0); site = sites[0]; for (let i = 0; i < sites.length; i++) { if ((x -= w[i]) <= 0) { site = sites[i]; break; } } }
      const routes = s.def.routes[site.id], u = r.next(), style = forced ? 'split' : u < (this.mood === 'full' ? 0.2 : 0.4) ? 'rush' : u < 0.65 ? 'split' : 'default';
      this.site = site; this.style = style; const order = r.shuffle(routes.map((_, i) => i)); this.execAt = style === 'rush' ? 0 : style === 'split' ? r.range(13, 22) : r.range(26, 42);
      const carry = s.charge.by; bots.forEach((b, i) => {
        let ri = style === 'rush' ? order[0] : style === 'split' ? order[i % Math.min(2, routes.length)] : order[i % routes.length]; if (carry === b.p) ri = order[0];
        b.job = { k: 'route', route: routes[ri], i: forced ? this.nearLeg(b.p, routes[ri]) : 0, wait: style === 'rush' ? 0 : r.range(0, 1.5) };
      });
      this.lead = carry && carry.bot && carry.team === this.side ? carry.bot : null;
      if (!forced && bots.length) this.say(bots[0], { rush: 'Fast to ' + this.nm(site) + '. All together.', split: 'Split ' + this.nm(site) + '. Wait for my call.', default: 'Spread out, then we hit ' + this.nm(site) + '.' }[style]);
    }
    nearLeg(p, route) { let bi = 0, bd = 1e9; route.forEach((w, i) => { const d = Math.hypot(w[0] - p.x, w[1] - p.z); if (d < bd) { bd = d; bi = i; } }); return bi; }
    planDefence(bots) {
      const s = this.sim, r = s.rng, sites = s.def.sites; if (!sites || !sites.length) return; const n = bots.length, spots = []; const mid = s.def.mid && s.def.mid.length && r.chance(0.7) && n >= 4 ? 1 : 0; let left = n - mid;
      const first = r.chance(0.5) ? 0 : 1, D = (k, q) => Math.hypot(k.x - q.c[0], k.z - q.c[2]), kept = sites.map(q => s.keepers.filter(k => sites.every(o => D(k, q) <= D(k, o))).length), most = kept.indexOf(Math.max(...kept)), even = Math.max(...kept) === Math.min(...kept);
      for (let i = 0; i < left; i++) spots.push(even ? sites[(first + i) % sites.length] : i === 1 ? sites[(most + 1) % sites.length] : sites[most]); r.shuffle(bots); // more guards where more keepers are held
      const used = new Set(); bots.forEach((b, i) => { if (i < spots.length) b.job = this.holdJob(b, spots[i], used); else b.job = { k: 'hold', spot: this.midSpot(b), mid: true, until: s.t + r.range(25, 60) }; });
    }
    holdJob(b, site, used = new Set()) { const r = this.sim.rng, H = this.b.holds(site), free = H.filter(h => !used.has(h)); const h = r.pick((free.length ? free : H).slice(0, 9)); used.add(h); return { k: 'hold', site, spot: h, until: this.sim.t + r.range(18, 45) }; }
    midSpot(b) { const s = this.sim, m = s.rng.pick(s.def.mid), n = s.nav.nearest(m[0], m[2] || 0, m[1]); return this.b.spotFacing(n, this.side); }
    say(b, text) { this.sim.emit('radio', { p: b.p, text }); }
    /* Back to a plan, after an order ends or someone joins or leaves the squad. */
    regroup() { this.exec = false; this.replan(this.bots); }
    replan(b) { if (this.attack) this.planAttack(b, this.site); else this.planDefence(b); }
    /* A person in the squad gives an order: 'follow', 'stay', 'plan', or the number of a site. */
    command(me, what) {
      const s = this.sim, b = this.bots, say = t => s.emit('radio', { p: me, text: t }), reply = t => { if (b[0]) s.after(0.5, () => { if (b[0].p.alive) this.say(b[0], t); }); }, site = s.def.sites[what], again = what === 'follow' && this.order && this.order.k === 'follow' && this.order.p === me;
      if (what === 'plan' || again) { this.order = null; this.replan(b); say('Carry on with the plan.'); if (!again) reply('Understood.'); }
      else if (what === 'follow') { this.order = { k: 'follow', p: me }; say('Follow me.'); reply('With you.'); }
      else if (what === 'stay') { this.order = { k: 'stay', p: me }; const N = s.nav, near = N.flood(N.nearest(me.x, me.y, me.z), 7).map(e => e[0]); for (const x of b) x.job = { k: 'hold', spot: this.b.spotFacing(s.rng.pick(near), me.team), mid: true, until: s.t + 999 }; say('Hold here.'); reply('Holding.'); }
      else if (site) { this.order = null; if (!b.length && s.o.bots) return; /* without bots, the people in the squad still hear it */ if (this.attack) { this.exec = false; this.planAttack(b, site); } else { const u = new Set(); for (const x of b) x.job = this.holdJob(x, site, u); } say((this.attack ? 'Take ' : 'Cover ') + this.nm(site) + '.'); reply('Going to ' + this.nm(site) + '.'); }
    }
    /* A sighting or a good sound cue, shared with the squad. */
    report(q, x, y, z, sure, by) {
      const s = this.sim, o = this.info.get(q.id), fresh = !o || s.t - o.t > 9; this.info.set(q.id, { q, x, y, z, t: s.t, sure });
      if (sure && fresh && by && s.t > (this.sayAt || 0)) { this.sayAt = s.t + 3.5; this.say(by, 'Contact, ' + s.zone(x, y, z) + (q.inv[5] ? '. They have the charge.' : '.')); }
      if (!this.attack && sure && s.def.sites) for (const site of s.def.sites) if (Math.hypot(x - site.c[0], z - site.c[2]) < 24) (this.press ||= {})[site.id] = (this.press[site.id] || 0) + (q.inv[5] ? 2.5 : 1);
    }
    think() {
      const s = this.sim, t = s.t; if (t < this.next) return; this.next = t + 0.25; const bots = this.bots; if (!bots.length || !s.def.sites) return; const C = s.charge;
      if (this.order && this.order.k === 'follow') { const h = this.order.p; if (h && h.alive) { for (const b of bots) if (b.job.k !== 'plant' && b.job.k !== 'cut') b.job = { k: 'follow', who: h }; return; } this.order = null; if (this.attack) this.planAttack(bots, this.site); else this.planDefence(bots); }
      if (this.order && this.order.k === 'stay') { if (this.order.p.alive && s.phase === 'live') return; this.order = null; if (s.phase === 'live') { if (this.attack) this.planAttack(bots, this.site); else this.planDefence(bots); } }
      if (this.attack) this.attackThink(bots, C, t); else this.defendThink(bots, C, t);
    }
    attackThink(bots, C, t) {
      const s = this.sim, r = s.rng, live = t - (s.liveT || t), left = s.phaseEnd - t;
      if (s.phase === 'planted') { if (!this.post) { this.post = true; const used = new Set(); for (const b of bots) b.job = this.guardJob(b, used); } this.clearOut(bots, C, C.end - t); return; } this.post = false;
      if (s.phase !== 'live') return;
      if (s.o.mode === 'extraction') { this.rescueThink(bots, t, live, left); return; }
      if (C.state === 'dropped') { // someone fetches it
        if (!bots.some(b => b.job.k === 'fetch')) { let best = null, bd = 1e9; for (const b of bots) { const d = Math.hypot(b.p.x - C.x, b.p.z - C.z); if (d < bd) { bd = d; best = b; } } best.job = { k: 'fetch', back: best.job }; this.say(best, 'Getting the charge.'); }
      } else for (const b of bots) if (b.job.k === 'fetch') b.job = this.exec ? this.enterJob(b) : b.job.back || this.enterJob(b);
      const carrier = C.state === 'carried' ? C.by : null; if (!this.exec) {
        const ready = bots.filter(b => b.job.k === 'stage').length; const all = bots.length;
        if (!this.swapped && !this.order && live > 18 && live < 60 && all <= s.o.size - 2 && s.alive(1 - this.side) >= all + 1 && r.chance(0.02)) { this.swapped = true; const o = s.def.sites.find(q => q !== this.site); if (o) { this.planAttack(bots, o); this.say(bots[0], 'Too many. Switch to ' + o.id + '.'); return; } }
        if ((live >= this.execAt && (ready >= Math.ceil(all * 0.7) || live > this.execAt + 14)) || left < 42) { this.exec = true; this.execT = t; this.say(bots[0], 'Go, go. ' + this.nm(this.site) + '.'); this.support(bots); for (const b of bots) b.job = b.p === carrier ? { k: 'plant', site: this.site, spot: this.plantSpot() } : b.job.k === 'fetch' ? b.job : this.enterJob(b); }
      } else for (const b of bots) if (b.p === carrier && b.job.k !== 'plant') b.job = { k: 'plant', site: this.site, spot: this.plantSpot() };
    }
    rescueThink(bots, t, live, left) {
      const s = this.sim, K = s.keepers, led = K.find(k => k.state === 'follow'); if (led) { const L = led.lead; for (const b of bots) if (b.p === L) { if (b.job.k !== 'lead') b.job = { k: 'lead', zone: this.nearRescue(b.p) }; } else if (b.job.k !== 'follow') b.job = { k: 'follow', who: L, gap: 3 }; if (!L.bot) for (const b of bots) if (b.job.k !== 'follow') b.job = { k: 'follow', who: L, gap: 3 }; return; }
      if (!this.exec) { const ready = bots.filter(b => b.job.k === 'stage').length; if ((live >= this.execAt && ready >= Math.ceil(bots.length * 0.6)) || live > this.execAt + 14 || left < 50) { this.exec = true; this.say(bots[0], 'Moving in.'); this.support(bots); for (const b of bots) b.job = this.enterJob(b); } return; }
      const k = K.filter(q => q.state !== 'safe' && q.state !== 'dead').sort((a, b) => near(a, bots) - near(b, bots))[0]; if (k && !bots.some(b => b.job.k === 'free')) { const b = bots.slice().sort((a, c) => Math.hypot(a.p.x - k.x, a.p.z - k.z) - Math.hypot(c.p.x - k.x, c.p.z - k.z))[0]; b.job = { k: 'free', keeper: k }; }
    }
    nearRescue(p) { const Z = this.sim.def.rescue, c = q => [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]; return Z.map(c).sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) - Math.hypot(b[0] - p.x, b[1] - p.z))[0]; }
    enterJob(b) { const n = this.sim.rng.pick(this.b.holds(this.site).slice(0, 12)); return { k: 'enter', spot: n, site: this.site }; }
    plantSpot() { const L = this.b.plants(this.site); return this.sim.rng.pick(L.slice(0, 8)); }
    /* Leave in time to be clear of the blast, unless someone is about to cut the line. */
    clearOut(bots, C, fuse) { const a = C.cutter && C.cutter.act; if (fuse > 9 || (a && a.kind === 'cut' && a.end < C.end)) return; for (const b of bots) { const d = Math.hypot(b.p.x - C.x, b.p.z - C.z); if (b.job.k !== 'flee' && d < 28 && fuse < (28 - d) / 4.2 + 2.6) b.job = { k: 'flee', from: C }; } }
    /* What the squad calls a place: a letter for a charge site, a name anywhere else. */
    nm(site) { return this.sim.o.mode === 'extraction' ? 'the ' + site.name.toLowerCase() : site.id; }
    guardJob(b, used) { const s = this.sim, C = s.charge, L = this.b.guards(C).filter(n => !used.has(n)); const g = L.length ? s.rng.pick(L.slice(0, 10)) : this.b.holds(C.site)[0]; used.add(g); return { k: 'hold', spot: g, site: C.site, guard: true, until: s.t + 99 }; }
    support(bots) { // hand out smokes, flashes and fire for the push
      const s = this.sim, r = s.rng, T = r.shuffle((this.site.smokes || []).slice()); let fl = 0;
      for (const b of bots) { if (!r.chance(b.k.nade)) continue; const has = id => b.p.inv[4].some(n => n.w.id === id); if (has('smoke') && T.length) b.queue.push({ id: 'smoke', at: T.pop() }); else if (has('flash') && fl < 2) { fl++; b.queue.push({ id: 'flash', at: [this.site.c[0], this.site.c[1] + 1.4, this.site.c[2]] }); } else if (has('burner')) { const h = r.pick(this.b.holds(this.site)); b.queue.push({ id: 'burner', at: [h.x, h.y, h.z] }); } else if (has('frag')) { const h = r.pick(this.b.holds(this.site)); b.queue.push({ id: 'frag', at: [h.x, h.y, h.z] }); } }
    }
    defendThink(bots, C, t) {
      const s = this.sim, r = s.rng; const P = this.press || (this.press = {}); for (const k in P) P[k] *= 0.93;
      if (s.phase === 'planted' && C.state === 'planted') return this.retakeThink(bots, C, t); this.rt = null; if (s.phase !== 'live') return; const led = s.keepers.find(k => k.state === 'follow'); if (led) return this.chaseThink(bots, led);
      for (const site of s.def.sites) if ((P[site.id] || 0) > 2.6) { // send help, keep one behind
        const others = bots.filter(b => b.job.site !== site && b.job.k === 'hold'), keep = bots.filter(b => b.job.site && b.job.site !== site).length; let sent = 0; for (const b of others) { if (keep - sent <= 1 && b.job.site) break; if (r.chance(0.2)) { b.job = this.holdJob(b, site); b.job.rot = true; sent++; if (r.chance(0.5)) this.say(b, 'Rotating to ' + this.nm(site) + '.'); } }
      }
      if (s.alive(1 - this.side) <= 1 && t - s.liveT > 25 && r.chance(0.02)) for (const b of bots) if (b.job.k === 'hold' && r.chance(0.5)) b.job = { k: 'hunt' };
    }
    /* A keeper is on the move and everyone hears it: half the squad covers the way out, the rest go to where they were freed. */
    chaseThink(bots, k) {
      const s = this.sim, z = this.nearRescue(k.lead), key = k.id + ':' + z; if (this.cut === key) return; this.cut = key; const D = b => Math.hypot(b.p.x - z[0], b.p.z - z[1]), L = bots.slice().sort((a, b) => D(a) - D(b)), G = this.b.guards({ x: z[0], y: 0, z: z[1], site: { entries: [] } }).slice();
      L.forEach((b, i) => { const g = i < Math.ceil(L.length / 2) && G.length ? G.splice(s.rng.int(Math.min(7, G.length)), 1)[0] : null; b.job = g ? { k: 'hold', spot: g, guard: true, until: s.t + 99 } : { k: 'hunt', to: [k.x, k.y, k.z], end: s.t + 12 }; }); if (L.length) this.say(L[0], 'They have a keeper. Cut them off.');
    }
    retakeThink(bots, C, t) {
      const s = this.sim, left = C.end - t, spd = 5.4;
      if (!this.rt) { this.rt = { t, go: false }; for (const b of bots) { const e = C.site.entries.slice().sort((a, c) => Math.hypot(a[0] - b.p.x, a[2] - b.p.z) - Math.hypot(c[0] - b.p.x, c[2] - b.p.z))[0]; b.job = { k: 'gather', at: e, site: C.site }; } if (bots.length) this.say(bots[0], 'Charge is down at ' + this.nm(C.site) + '. Regroup and take it back.'); }
      const far = b => Math.hypot(b.p.x - C.x, b.p.z - C.z); const need = b => far(b) * 1.35 / spd + (b.p.kit ? 5 : 10) + 0.6; const closest = bots.slice().sort((a, b) => need(a) - need(b))[0];
      if (need(closest) > left && !(this.cutter && this.cutter.p.act)) { for (const b of bots) if (b.job.k !== 'flee') b.job = { k: 'flee', from: C }; return; }
      if (!this.rt.go) { const near = bots.filter(b => b.job.k === 'gather' && b.job.there).length; if (near >= Math.min(bots.length, 3) || t - this.rt.t > 9 || left < need(closest) + 6 || s.alive(1 - this.side) === 0) { this.rt.go = true; this.rt.goT = t; this.support2(bots, C); for (const b of bots) b.job = { k: 'enter', spot: s.rng.pick(this.b.guards(C).slice(0, 10)) || this.b.holds(C.site)[0], site: C.site }; } }
      if (this.rt.go) { if (!this.cutter || !this.cutter.p.alive || this.cutter.job.k !== 'cut') { const foes = s.alive(1 - this.side), quiet = t - (this.lastSeen || 0) > 2.5 && t - this.rt.goT > 4.5; if (foes === 0 || quiet || left < need(closest) + 4) { this.cutter = closest; closest.job = { k: 'cut' }; this.say(closest, 'Cutting the line. Cover me.'); } } }
    }
    support2(bots, C) { for (const b of bots) { if (!this.sim.rng.chance(b.k.nade)) continue; const id = ['flash', 'smoke'].find(q => b.p.inv[4].some(n => n.w.id === q)); if (id) { b.queue.push({ id, at: [C.x, C.y + (id === 'flash' ? 1.4 : 0), C.z] }); if (id === 'smoke') break; } } }
  }
  const near = (k, bots) => Math.min(...bots.map(b => Math.hypot(b.p.x - k.x, b.p.z - k.z)));

  class Bot {
    constructor(brains, p, k) {
      this.b = brains; this.sim = brains.sim; this.p = p; const r = this.r = new Rng(p.id * 977 + 13 + (brains.sim.o.seed || 0)); this.k = { ...SKILL[k] }; for (const a of ['react', 'err', 'turn']) this.k[a] *= r.range(0.88, 1.14);
      this.grit = r.next(); this.sniper = r.chance(0.26); this.mem = new Map(); this.job = { k: 'idle' }; this.queue = []; this.wy = 0; this.wp = 0; this.ey = this.ep = 0; this.round();
    }
    round() { this.mem.clear(); this.path = null; this.goal = null; this.queue.length = 0; this.nade = null; this.tg = null; this.burst = 0; this.pause = 0; this.stuck = 0; this.blindT = 0; this.alarm = null; this.cover = null; this.wy = this.p.yaw; this.wp = 0; this.side = 1; this.sideT = 0; this.lookT = 0; this.shopAt = 0; this.lastPos = null; this.post = null; }
    get squad() { return this.b.squads[this.p.team]; }

    /* ---------- senses ---------- */
    look(dt) {
      const s = this.sim, p = this.p, t = s.t, blind = t < p.flashT - 0.5, zoom = p.scope ? 0.55 : 1, own = Math.hypot(p.vx, p.vz), set = own < 1 ? 1.4 : own > 4 ? 0.72 : 1;
      for (const q of s.players) {
        if (q === p || !s.foe(p, q)) continue; let m = this.mem.get(q.id); if (!q.alive) { if (m) this.mem.delete(q.id); continue; }
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), a = Math.abs(wrap(yawTo(dx, dz) - p.yaw)); let vis = false;
        if (!blind && d < 85 && (a < this.k.fov * DEG * zoom || (d < 4.5 && a < 1.9))) vis = s.sees(p, q) && s.shows(q, p);
        if (!m) { if (!vis) continue; m = { vis: 0, t: -99, h: -99 }; this.mem.set(q.id, m); }
        if (vis) { const mv = Math.hypot(q.vx, q.vz) > 2 ? 1.25 : 0.95, far = clamp(1.45 - d / 55, 0.5, 1.4), ctr = 1.25 - a / 1.6, hot = t - m.t < 2.5 || t - m.h < 2.5 ? 1.8 : 1; m.vis += dt * mv * far * ctr * hot * set; if (m.vis >= this.k.react) { if (!m.seen) { m.seen = true; m.since = t; } m.t = t; m.x = q.x; m.y = q.y; m.z = q.z; m.d = d; q.spot = t; this.squad.lastSeen = t; if (t - (m.told || -9) > 0.7 && s.o.mode !== 'ffa' && s.o.mode !== 'ladder') { m.told = t; this.squad.report(q, q.x, q.y, q.z, true, this); } } }
        else { m.vis = Math.max(0, m.vis - dt * 1.6); m.seen = false; }
      }
    }
    hear(src, r, kind) {
      const p = this.p, d = Math.hypot(src.x - p.x, (src.y - p.y) * 1.5, src.z - p.z), R = r * this.k.hear; if (d > R) return; const t = this.sim.t, e = d * 0.1; let m = this.mem.get(src.id); if (m && m.seen) return; if (!m) { m = { vis: 0, t: -99, h: -99 }; this.mem.set(src.id, m); }
      m.h = t; m.hx = src.x + this.r.range(-e, e); m.hy = src.y; m.hz = src.z + this.r.range(-e, e); if (d < 24 && this.r.chance(kind === 'step' ? 0.35 : 0.8)) this.alarm = { x: m.hx, y: m.hy + 1.45, z: m.hz, t: t + this.k.react * 0.6, end: t + 2.6 };
      if (kind !== 'step' && !src.fake && this.r.chance(0.3) && this.sim.o.mode === 'sabotage') this.squad.report(src, m.hx, m.hy, m.hz, false, null);
    }
    hurt(by, o) { if (!by || by === this.p) return; const m = this.mem.get(by.id) || { vis: 0, t: -99, h: -99 }; this.mem.set(by.id, m); if (!m.seen) { m.h = this.sim.t; m.hx = by.x; m.hy = by.y; m.hz = by.z; m.vis = Math.max(m.vis, this.k.react * 0.4); this.alarm = { x: by.x, y: by.y + 1.4, z: by.z, t: this.sim.t + this.k.react * 0.7, end: this.sim.t + 3, hit: true }; } if (this.p.act && this.p.act.kind === 'cut' && this.p.hp < 60) this.dodge = this.sim.t + 1.5; }
    blind(a) { this.blindT = this.sim.t + a * 4; }

    /* ---------- one step ---------- */
    think(dt) {
      const p = this.p, s = this.sim, c = p.cmd, t = s.t; c.f = c.s = 0; c.jump = c.fire = c.alt = c.reload = c.use = c.duck = c.walk = 0; c.hold = 0; this.mx = this.mz = 0;
      if ((s.n + p.id * 5) % 6 === 0) this.look(6 * dt);
      if (s.phase === 'freeze') { if (this.shopAt && t > this.shopAt) { this.shopAt = 0; this.shop(); } this.aim(this.wy + Math.sin(t * 0.7 + p.id) * 0.004, 0, dt, 3); return; }
      if (this.shopAt && t > this.shopAt) { this.shopAt = 0; this.shop(); }
      if (this.nade && this.throwStep(dt)) return; const tg = this.target();
      if (tg) this.fight(tg, dt); else { this.tg = null; this.quiet(dt); }
      if (this.mx || this.mz) this.steer();
      p.cmd.yaw = p.yaw; p.cmd.pitch = p.pitch; c.yaw = this.ny ?? p.yaw; c.pitch = this.np ?? p.pitch;
    }
    /* Turn towards an angle with limited speed, a little like a wrist. */
    aim(yaw, pitch, dt, k) { const p = this.p, dy = wrap(yaw - p.yaw), dp = pitch - p.pitch, e = 1 - Math.exp(-k * dt), max = (k * 0.75 + 3) * dt; this.ny = p.yaw + clamp(dy * e, -max, max); this.np = clamp(p.pitch + clamp(dp * e, -max, max), -1.4, 1.4); p.cmd.yaw = this.ny; p.cmd.pitch = this.np; return Math.abs(dy) + Math.abs(dp); }
    lookPoint(x, y, z, dt, k) { const p = this.p, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < 0.4) return this.aim(p.yaw, 0, dt, k); return this.aim(yawTo(dx, dz), Math.atan2(y - this.sim.eyeY(p), d), dt, k); }
    target() { let b = null, bs = 1e9; for (const [id, m] of this.mem) { if (!m.seen) continue; const q = this.sim.players[id], s = m.d + Math.abs(wrap(yawTo(q.x - this.p.x, q.z - this.p.z) - this.p.yaw)) * 9 - (this.tg === q ? 6 : 0) - (q.act ? 8 : 0); if (s < bs) { bs = s; b = q; } } return b; }

    /* ---------- combat ---------- */
    fight(q, dt) {
      const s = this.sim, p = this.p, t = s.t, c = p.cmd, k = this.k, m = this.mem.get(q.id); let w = p.item.w;
      if (this.tg !== q) { this.tg = q; this.tgT = t; const e = k.err * DEG * (1 + (t < this.blindT ? 3 : 0)); this.ey = this.r.gauss() * e; this.ep = this.r.gauss() * e * 0.6; this.head = this.r.chance(w.cls === 'sniper' ? 0.15 : k.head); this.burst = 0; this.stray(); }
      if (p.act) { if (p.act.kind === 'plant' && t > p.act.end - 0.7) { c.use = 1; return; } if (p.act.kind === 'cut' && s.charge.end - t < p.act.end - t + 1.2) { c.use = 1; return; } }
      if (w.cls !== 'pistol' && w.cls !== 'smg' && w.cls !== 'rifle' && w.cls !== 'sniper' && w.cls !== 'mg' && w.cls !== 'shotgun') { const b = s.best(p); if (b !== 3) { c.slot = b; } }
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), ey = s.eyeY(p); if (p.inv[1] && p.slot === 1 && p.item.ammo === 0 && d < 16 && p.inv[2] && p.inv[2].ammo > 0) c.slot = 2; else if (p.slot === 2 && p.item.ammo === 0 && p.inv[1] && p.inv[1].ammo > 0) c.slot = 1;
      /* where to point: head or chest, led a little, minus the recoil this bot can control */
      const hy = this.head ? q.y + lerp(1.66, 1.19, q.duck) : q.y + lerp(1.22, 0.85, q.duck), lead = 0.03 + k.react * 0.12, tx = q.x + q.vx * lead - (this.head ? Math.sin(q.yaw) * 0.05 : 0), tz = q.z + q.vz * lead, R = recoil(w, p.shots);
      const ease = Math.exp(-dt * (1.4 + k.turn * 0.13)), jit = k.err * DEG * (0.16 + Math.min(1, Math.hypot(q.vx, q.vz) / 6) * 0.22) * (0.7 + 8 / (d + 6)); this.ey = this.ey * ease + this.r.gauss() * jit * Math.sqrt(dt) * 1.7; this.ep = this.ep * ease + this.r.gauss() * jit * Math.sqrt(dt) * 1.1;
      const wide = Math.atan2(this.head ? 0.2 : 0.3, d), yaw = yawTo(tx - p.x, tz - p.z) + this.oy * wide, pit = Math.atan2(hy - ey, d) + this.op * wide; this.aim(yaw + this.ey - R[1] * k.ctl, pit + this.ep - R[0] * Math.min(1, k.ctl + 0.38), dt, k.turn * (t - this.tgT < 0.25 ? 1.25 : 0.95));
      const off = Math.hypot(wrap(p.yaw + R[1] - yaw) * Math.cos(pit), p.pitch + R[0] - pit), fat = wide + 0.006 + (w.cls === 'shotgun' ? 0.03 : 0);
      /* movement: strafe between bursts, stand still to shoot accurately */
      const sharp = w.cls === 'rifle' || w.cls === 'sniper' || w.cls === 'mg', px = -dz / (d || 1), pz = dx / (d || 1); if (t > this.sideT) { this.sideT = t + this.r.range(0.35, 0.95); if (this.r.chance(0.6)) this.side = -this.side; if (!s.nav.walkable(p.x, p.y, p.z, p.x + px * this.side * 1.4, p.z + pz * this.side * 1.4)) { this.side = -this.side; if (!s.nav.walkable(p.x, p.y, p.z, p.x + px * this.side * 1.2, p.z + pz * this.side * 1.2)) this.side = 0; } }
      const shooting = this.burst > 0 && t > this.pause; let mv = 1; if (sharp && d > 6 && (shooting || off < fat * 2.5)) mv = 0; else if (w.cls === 'pistol' && d > 14 && shooting) mv = 0.25;
      if (this.job.k === 'hold' && !this.job.mid && p.hp > 45 && d > 7) mv *= 0.45;
      if (mv && this.side !== undefined) { this.mx = px * this.side * mv; this.mz = pz * this.side * mv; }
      if ((w.cls === 'shotgun' && d > 5) || (w.cls === 'smg' && d > 15) || (w.cls === 'melee')) { this.go(q.x, q.y, q.z); this.walkPath(); }
      if (p.reloadEnd || (p.hp < 34 && this.grit < 0.6 && d > 6) || (this.dodge && t < this.dodge)) this.hide(q);
      if (shooting && d > 13 && sharp && this.grit > 0.35 && t - this.tgT > 0.3) c.duck = 1;
      /* trigger */
      if (w.cls === 'melee') { if (d < 1.7) c.fire = 1; return; }
      if (w.zoom && !p.scope && d > (w.cls === 'sniper' ? 7 : 24) && t > p.ready && !p.reloadEnd && !p.was.alt) { c.alt = 1; this.scopeT = t + 0.16 + k.react * 0.5; return; }
      if (p.reloadEnd && !(w.shells && p.item.ammo > 1 && d < 9)) return; if (p.item.ammo === 0) { c.reload = 1; return; }
      if (off < fat || (this.burst > 0 && off < fat * 2.2)) {
        if (t < this.pause || t < (this.scopeT || 0)) return; if (sharp && d > 9 && Math.hypot(p.vx, p.vz) > 1.9 && d > 9) return; if (this.friendly(q, d)) { this.side = this.side || 1; this.mx = px * this.side; this.mz = pz * this.side; return; }
        if (this.burst <= 0) this.burst = w.cls === 'sniper' ? 1 : w.auto ? (d > 28 ? 2 + this.r.int(2) : d > 14 ? 4 + this.r.int(4) : 9 + this.r.int(12)) : d > 20 ? 1 : 3 + this.r.int(3);
        if (w.auto) c.fire = 1; else c.fire = p.was.fire ? 0 : 1; if (t >= p.next && c.fire) { this.burst--; if (this.burst <= 0) { this.stray(); this.pause = t + (w.cls === 'sniper' ? 0.2 : (d > 28 ? 0.46 : d > 14 ? 0.34 : 0.16) * k.rest * this.r.range(0.7, 1.3)); } if (!w.auto && w.cls !== 'sniper') this.pause = Math.max(this.pause, t + (d > 20 ? 0.34 : 0.13) * k.rest); }
      } else if (this.burst > 0 && w.auto && off > fat * 4) this.burst = 0;
      if (m) m.h = t;
    }
    /* How far beside the target the next burst goes. */
    stray() { this.oy = this.r.gauss() * this.k.miss; this.op = this.r.gauss() * this.k.miss * 0.7; }
    friendly(q, d) { const s = this.sim, p = this.p, dx = (q.x - p.x) / d, dz = (q.z - p.z) / d; for (const a of s.players) { if (a === p || !a.alive || s.foe(p, a)) continue; const x = a.x - p.x, z = a.z - p.z, f = x * dx + z * dz; if (f > 0.3 && f < d && Math.abs(x * dz - z * dx) < 0.42 && Math.abs(a.y - p.y) < 1.2) return true; } return false; }
    hide(q) {
      const s = this.sim, p = this.p, t = s.t; if (!this.cover || t > this.cover.t) { const L = s.nav.flood(s.nav.nearest(p.x, p.y, p.z), 6.5), ey = q.y + 1.5; let b = null, bs = 1e9; for (let i = 0; i < 26 && L.length; i++) { const [n, d] = L[this.r.int(L.length)]; if (d < 0.8) continue; const sc = d + this.r.range(0, 1.5); if (sc < bs && !s.world.clear(q.x, ey, q.z, s.nav.X[n], s.nav.Y[n] + 1.3, s.nav.Z[n], SIGHT)) { bs = sc; b = n; } } this.cover = { n: b, t: t + 1.4 }; }
      if (this.cover.n !== null) { this.go(s.nav.X[this.cover.n], s.nav.Y[this.cover.n], s.nav.Z[this.cover.n]); this.walkPath(); }
    }

    /* ---------- when nobody is in sight ---------- */
    quiet(dt) {
      const s = this.sim, p = this.p, t = s.t, c = p.cmd, w = p.item.w, J = this.job; this.burst = 0; let fresh = null, ft = -99; for (const [id, m] of this.mem) { const v = Math.max(m.t, m.h); if (v > ft) { ft = v; fresh = m; } }
      const recent = t - ft, hot = recent < 3.2; const travelling = J.k === 'route' && J.i < J.route.length - 1 || J.rot || J.k === 'roam';
      if (!p.pin) { // keep the right thing in hand, topped up
        const b = s.best(p); if (p.slot !== b && !p.act && !(p.slot === 5 && J.k === 'plant') && !(p.slot === 3 && !hot && this.run)) c.slot = b;
        if (w.mag && !p.reloadEnd && p.item.res > 0 && (p.item.ammo === 0 || (recent > 1.6 && p.item.ammo < w.mag * (recent > 5 ? 0.7 : 0.35)))) c.reload = 1;
        this.run = s.phase === 'live' && t - s.liveT < 5 && !hot && (J.k === 'route' || J.k === 'hold') && s.o.mode !== 'ladder'; if (this.run && p.slot !== 3 && p.slot !== 5) c.slot = 3; if (p.scope && (J.k !== 'hold' || !J.there) && !p.was.alt) c.alt = 1;
      }
      if (this.queue.length && !p.act && p.ground) { const q = this.queue[0]; if (q.tries === undefined) q.tries = 0; if (t > (q.next || 0)) { q.next = t + 0.35; q.tries++; const n = this.planThrow(q.id, q.at); if (n) { this.queue.shift(); this.nade = n; return; } if (q.tries > 12) this.queue.shift(); } }
      if (hot && fresh && !p.act && t - ft > 0.5 && this.r.chance(0.006 * this.k.nade) && t > (this.nadeT || 0)) { const x = fresh.t > fresh.h ? fresh.x : fresh.hx, y = fresh.t > fresh.h ? fresh.y : fresh.hy, z = fresh.t > fresh.h ? fresh.z : fresh.hz, d = Math.hypot(x - p.x, z - p.z), id = ['frag', 'burner', 'flash'].find(i => p.inv[4].some(n => n.w.id === i)); if (id && d > 8 && d < 24 && !s.players.some(a => a.alive && !s.foe(a, p) && a !== p && Math.hypot(a.x - x, a.z - z) < 6)) { this.nadeT = t + 5; const n = this.planThrow(id, [x, y + (id === 'flash' ? 1.2 : 0), z]); if (n) { this.nade = n; return; } } }
      if (t < this.blindT && hot && this.r.chance(0.5)) { this.mx = Math.sin(p.yaw); this.mz = Math.cos(p.yaw); }
      this[('j_' + J.k)] ? this['j_' + J.k](J, dt, t) : 0;
      /* eyes */
      const A = this.alarm; if (A && t > A.end) this.alarm = null; const seen = hot && fresh.t > -9 && t - fresh.t < 2.4;
      if (p.act) { if (!this.eyes) this.aim(p.yaw, p.act.kind === 'cut' ? -0.7 : -0.35, dt, 5); }
      else if (seen && !(travelling && t - fresh.t > 1.4)) { this.lookPoint(fresh.x, fresh.y + 1.45, fresh.z, dt, this.k.turn * 0.7); if (p.slot === 1 && p.item.w.zoom && w.cls === 'sniper' && !p.scope && fresh.d > 14 && !p.was.alt && !(this.mx || this.mz)) c.alt = 1; }
      else if (A && t > A.t && (A.hit || !this.path || J.k === 'hold')) this.lookPoint(A.x, A.y, A.z, dt, this.k.turn * 0.75);
      else if (this.eyes) { const sw = Math.sin(t * 0.55 + p.id * 2) * 0.09; this.aim(yawTo(this.eyes[0] - p.x, this.eyes[2] - p.z) + sw, Math.atan2(this.eyes[1] - s.eyeY(p), Math.hypot(this.eyes[0] - p.x, this.eyes[2] - p.z)), dt, 4.5); }
      else if (this.path) { const N = s.nav, n = this.path[Math.min(this.path.length - 1, this.pi + 15)], dx = N.X[n] - p.x, dz = N.Z[n] - p.z, d = Math.hypot(dx, dz); if (d > 1.2) this.aim(yawTo(dx, dz) + Math.sin(t * 0.8 + p.id) * 0.16, clamp(Math.atan2(N.Y[n] + 1.5 - s.eyeY(p), d), -0.5, 0.5), dt, 5); else this.aim(p.yaw, 0, dt, 3); }
      this.eyes = null;
    }
    j_idle() { }
    j_route(J, dt, t) {
      if (J.wait && t < this.sim.liveT + J.wait) return; const w = J.route[J.i]; const d = this.go(w[0], w[2] || 0, w[1]); this.walkPath(); if (d < 1.8 || this.arrived) { if (J.i < J.route.length - 1) J.i++; else { if (this.squad.style === 'rush') this.job = this.squad.lead === this ? { k: 'plant', site: this.squad.site, spot: this.squad.plantSpot() } : this.squad.enterJob(this); else this.job = { k: 'stage', x: w[0] + this.r.range(-1.6, 1.6), y: w[2] || 0, z: w[1] + this.r.range(-1.6, 1.6) }; } }
      if (this.squad.style !== 'rush' && J.i === J.route.length - 1 && d < 11 && t - this.sim.liveT > 6) this.p.cmd.walk = 1;
    }
    j_stage(J) { const d = this.go(J.x, J.y, J.z); if (d > 0.8 && !this.arrived) { this.walkPath(); this.p.cmd.walk = 1; } else { const c = this.squad.site.c, e = this.squad.site.entries.slice().sort((a, b) => Math.hypot(a[0] - J.x, a[2] - J.z) - Math.hypot(b[0] - J.x, b[2] - J.z))[0]; this.eyes = Math.hypot(e[0] - J.x, e[2] - J.z) > 2.5 ? [e[0], e[1] + 1.5, e[2]] : [c[0], c[1] + 1.4, c[2]]; if (this.grit > 0.6) this.p.cmd.duck = 1; } }
    j_enter(J, dt, t) { const h = J.spot, d = this.go(h.x, h.y, h.z); if (d > 0.9 && !this.arrived) this.walkPath(); else this.job = { k: 'hold', spot: h, site: J.site, until: t + this.r.range(5, 10) }; }
    j_hold(J, dt, t) {
      const h = J.spot; if (!h) return; const d = this.go(h.x, h.y, h.z); if (d > 0.55 && !this.arrived) { this.walkPath(); if (d < 7 && this.squad.info.size && t - (this.squad.lastSeen || -99) < 12) this.p.cmd.walk = d < 3 ? 1 : 0; } else {
        J.there = true; const L = h.look; if (t > this.lookT) { this.lookT = t + this.r.range(2.5, 6); this.li = this.r.int(L.length); } this.eyes = L[this.li % L.length]; if (h.low && this.grit > 0.3) this.p.cmd.duck = 1; const w = this.p.item.w; if (w.cls === 'sniper' && !this.p.scope && !this.p.was.alt && Math.hypot(this.eyes[0] - h.x, this.eyes[2] - h.z) > 13) this.p.cmd.alt = 1;
        if (this.alarm && t > (this.nadeT || 0) && J.site && !this.nade) { this.nadeT = t + 4; const id = ['burner', 'frag', 'smoke'].find(i => this.p.inv[4].some(n => n.w.id === i)), e = J.site.entries.slice().sort((a, b) => Math.hypot(a[0] - this.alarm.x, a[2] - this.alarm.z) - Math.hypot(b[0] - this.alarm.x, b[2] - this.alarm.z))[0]; if (id && !this.squad.attack && Math.hypot(e[0] - this.alarm.x, e[2] - this.alarm.z) < 12 && this.r.chance(this.k.nade * 0.7)) this.queue.push({ id, at: e }); }
        if (t > J.until) { if (J.mid) { J.spot = this.squad.midSpot(this); J.until = t + this.r.range(15, 40); J.there = false; } else if (J.site && !J.guard) this.job = this.squad.attack && this.squad.exec && !this.sim.charge.t0 ? this.squad.enterJob(this) : this.squad.holdJob(this, J.site); else J.until = t + 20; }
      }
    }
    j_plant(J, dt, t) {
      const s = this.sim, p = this.p, h = J.spot, mates = this.squad.bots.length, late = s.phaseEnd - t < 25; if (!p.inv[5]) return; if (p.act) { p.cmd.use = 1; return; }
      const held = mates > 1 && t - (this.squad.execT || 0) < 3.2 && !late && this.squad.style !== 'rush'; if (held) return; const d = this.go(h.x, h.y, h.z); if (d > 0.6 && !this.arrived) this.walkPath(); else { if (s.siteAt(p)) { p.cmd.use = 1; } else J.spot = this.squad.plantSpot(); }
    }
    j_fetch() { const C = this.sim.charge; if (C.state !== 'dropped') return; this.go(C.x, C.y, C.z); this.walkPath(); if (this.arrived) { this.mx = C.x - this.p.x; this.mz = C.z - this.p.z; } }
    j_gather(J) { const e = J.at, d = this.go(e[0], e[1], e[2]); if (d < 3.5 || this.arrived) { J.there = true; const c = J.site.c; this.eyes = [c[0], c[1] + 1.4, c[2]]; } else this.walkPath(); }
    j_cut(J, dt, t) { const s = this.sim, C = s.charge, p = this.p; if (C.state !== 'planted') return; const d = Math.hypot(p.x - C.x, p.z - C.z); if (this.dodge && t < this.dodge) { return; } if (d < 1.35 && Math.abs(p.y - C.y) < 1.3) { p.cmd.use = 1; if (this.grit > 0.5) p.cmd.duck = 1; } else { this.go(C.x, C.y, C.z); if (this.arrived) { this.mx = C.x - p.x; this.mz = C.z - p.z; } else this.walkPath(); } }
    j_flee(J) { if (!J.n) { const s = this.sim, N = s.nav; let b = -1, bs = -1; for (let i = 0; i < 40; i++) { const n = N.random(this.r), d = Math.hypot(N.X[n] - J.from.x, N.Z[n] - J.from.z) - Math.hypot(N.X[n] - this.p.x, N.Z[n] - this.p.z) * 0.6; if (d > bs) { bs = d; b = n; } } J.n = b; } const N = this.sim.nav; this.go(N.X[J.n], N.Y[J.n], N.Z[J.n]); this.walkPath(); }
    j_follow(J) { const q = J.who, d = this.go(q.x, q.y, q.z); if (!q.alive) { this.job = { k: 'hunt' }; return; } if (d > (J.gap || 2.6) + (this.p.id % 3) * 0.9) this.walkPath(); else this.eyes = [q.x - Math.sin(q.yaw + (this.p.id % 3 - 1) * 0.9) * 12, q.y + 1.5, q.z - Math.cos(q.yaw + (this.p.id % 3 - 1) * 0.9) * 12]; if (Math.hypot(q.vx, q.vz) < 3.2 && d < 8) this.p.cmd.walk = 1; }
    j_hunt(J, dt, t) { const s = this.sim; if (!J.to || t > J.end || this.arrived) { let b = null; for (const i of this.squad.info.values()) if (i.q.alive && (!b || i.t > b.t)) b = i; const N = s.nav; if (b && t - b.t < 12 && this.r.chance(0.8)) J.to = [b.x, b.y, b.z]; else { const n = N.random(this.r); J.to = [N.X[n], N.Y[n], N.Z[n]]; } J.end = t + 14; } this.go(...J.to); this.walkPath(); }
    j_roam(J, dt, t) { const s = this.sim, N = s.nav; if (!J.to || t > J.end || this.arrived) { let q = null, bd = 1e9; for (const [id, m] of this.mem) { const v = Math.max(m.t, m.h); if (t - v < 6 && s.players[id].alive) { q = m; } } if (q && this.r.chance(0.75)) J.to = q.t > q.h ? [q.x, q.y, q.z] : [q.hx, q.hy, q.hz]; else if (this.r.chance(0.45)) { const f = s.players.filter(a => a.alive && s.foe(this.p, a)); if (f.length) { const a = this.r.pick(f), n = N.nearest(a.x + this.r.range(-9, 9), a.y, a.z + this.r.range(-9, 9), 12); J.to = [N.X[n], N.Y[n], N.Z[n]]; } } if (!J.to || this.arrived && !q) { const n = N.random(this.r); J.to = [N.X[n], N.Y[n], N.Z[n]]; } J.end = t + 13; this.arrived = false; } this.go(...J.to); this.walkPath(); }
    j_free(J) { const k = J.keeper, p = this.p; if (k.state === 'follow' || k.state === 'safe') { this.job = { k: 'lead', zone: this.squad.nearRescue(p) }; return; } if (p.act) { p.cmd.use = 1; return; } if (Math.hypot(k.x - p.x, k.z - p.z) < 1.4 && Math.abs(k.y - p.y) < 1.3) p.cmd.use = 1; else { this.go(k.x, k.y, k.z); if (this.arrived) { this.mx = k.x - p.x; this.mz = k.z - p.z; } else this.walkPath(); } }
    j_lead(J, dt, t) { const s = this.sim, k = s.keepers.find(q => q.state === 'follow' && q.lead === this.p); if (!k) { this.job = { k: 'hunt' }; return; } const gap = Math.hypot(k.x - this.p.x, k.z - this.p.z); if (gap > 6) return; this.go(J.zone[0], 0, J.zone[1]); if (!this.arrived) this.walkPath(); }

    /* ---------- walking ---------- */
    go(x, y, z) {
      const s = this.sim, p = this.p, N = s.nav, G = this.goal, d = Math.hypot(x - p.x, z - p.z) + Math.abs(y - p.y) * 0.8;
      if (!G || Math.hypot(G.x - x, G.z - z) > 0.9 || Math.abs(G.y - y) > 1 || !this.path || s.t > G.t) { if (s.t < (this.pathT || 0)) return d; if (s.pathN === s.n) return d; s.pathN = s.n; this.pathT = s.t + 0.2; this.goal = { x, y, z, t: s.t + 5 + this.r.next() * 3 }; this.arrived = false; const a = N.nearest(p.x, p.y, p.z), b = N.nearest(x, y, z, 6); this.path = a === b ? null : N.path(a, b, { noise: 0.5, seed: p.id + s.round * 7 }); this.pi = 0; this.aimAt = 0; if (!this.path) this.arrived = true; } return d;
    }
    walkPath() {
      const P = this.path; if (!P) return; const s = this.sim, p = this.p, N = s.nav;
      if (this.aimAt > this.pi) for (let k = Math.min(this.aimAt, P.length - 1); k > this.pi; k--) if (Math.hypot(N.X[P[k]] - p.x, N.Z[P[k]] - p.z) < 0.7 && Math.abs(N.Y[P[k]] - p.y) < 1.2) { this.pi = k; break; }
      while (this.pi < P.length - 1 && Math.hypot(N.X[P[this.pi]] - p.x, N.Z[P[this.pi]] - p.z) < 0.62 && Math.abs(N.Y[P[this.pi]] - p.y) < 1.2) this.pi++;
      if (this.pi >= P.length - 1 && Math.hypot(N.X[P[P.length - 1]] - p.x, N.Z[P[P.length - 1]] - p.z) < 0.6) { this.path = null; this.arrived = true; return; }
      if ((s.n + p.id) % 7 === 0 || !this.aimAt || this.aimAt <= this.pi) { let j = Math.min(P.length - 1, this.pi + 1); for (let k = Math.min(P.length - 1, this.pi + 14); k > this.pi; k -= 3) if (N.walkable(p.x, p.y, p.z, N.X[P[k]], N.Z[P[k]])) { j = k; break; } this.aimAt = Math.max(j, this.pi); }
      const n = P[this.aimAt]; this.mx = N.X[n] - p.x; this.mz = N.Z[n] - p.z; if (N.duck[P[Math.min(P.length - 1, this.pi + 1)]]) p.cmd.duck = 1;
      if ((s.n + p.id * 3) % 26 === 0) { const L = this.lastPos; if (L && Math.hypot(L[0] - p.x, L[1] - p.z) < 0.22 && !p.act) { this.stuck++; this.b.stuckN = (this.b.stuckN || 0) + 1; if (this.stuck > 1) { this.path = null; this.goal = null; this.pathT = 0; } if (this.stuck > 3) { p.cmd.jump = 1; this.nudge = s.t + 0.4; this.ndx = this.r.range(-1, 1); this.ndz = this.r.range(-1, 1); } } else this.stuck = 0; this.lastPos = [p.x, p.z]; }
    }
    steer() {
      const p = this.p, c = p.cmd, s = this.sim; if (this.nudge && s.t < this.nudge) { this.mx = this.ndx; this.mz = this.ndz; c.jump = s.n % 20 < 3 ? 1 : 0; } let l = Math.hypot(this.mx, this.mz) || 1, x = this.mx, z = this.mz; const m = Math.min(1, l * 3); x /= l; z /= l;
      for (const a of s.players) { if (a === p || !a.alive) continue; const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz); if (d < 1.15 && d > 0.01 && Math.abs(a.y - p.y) < 1.3 && (dx * x + dz * z) / d > 0.35) { const sd = p.id < a.id ? 1 : -1, k = (1.15 - d) * 1.3; x += -dz / d * sd * k; z += dx / d * sd * k; } }
      l = Math.hypot(x, z) || 1; x = x / l * m; z = z / l * m; const yaw = c.yaw, sy = Math.sin(yaw), cy = Math.cos(yaw); c.f = -sy * x - cy * z; c.s = cy * x - sy * z;
    }

    /* ---------- throwables ---------- */
    planThrow(id, at) {
      const s = this.sim, p = this.p; if (!p.inv[4].some(n => n.w.id === id)) return null; if (s.throwN && s.t - s.throwN < 0.12) return null; s.throwN = s.t; const dx = at[0] - p.x, dz = at[2] - p.z, d = Math.hypot(dx, dz); if (d > 34 || d < 5) return null; const yaw = yawTo(dx, dz); let best = null; const still = { ...p, vx: 0, vy: 0, vz: 0, duck: 0 };
      for (const m of d < 13 ? [0.5, 0] : [0]) for (let a = -0.12; a < 0.95; a += 0.09) { const e = s.predict(still, id, yaw, a, m), er = Math.hypot(e.x - at[0], e.z - at[2]) + Math.abs(e.y - at[1]) * (id === 'flash' ? 0.4 : 1); if (!best || er < best.er) best = { er, yaw, pitch: a, m }; if (er < 0.8) break; } if (!best || best.er > (id === 'flash' ? 4.5 : 2.4)) return null; return { id, ...best, t: s.t, st: 0 };
    }
    throwStep(dt) {
      const n = this.nade, p = this.p, c = p.cmd, s = this.sim; if (s.t - n.t > 3.2 || !p.alive || (n.st < 2 && this.target())) { this.nade = null; if (p.pin && !p.pin.go) { p.pin = null; c.slot = s.best(p); } return false; }
      if (n.st === 0) { if (p.slot === 4 && p.item.w.id === n.id) n.st = 1; else { c.slot = n.id; this.aim(n.yaw, n.pitch, dt, 9); return true; } }
      const off = this.aim(n.yaw, n.pitch, dt, 14); if (n.st === 1 && s.t > p.ready && off < 0.012 && Math.hypot(p.vx, p.vz) < 0.4) { n.st = 2; n.hold = s.t; }
      if (n.st === 2) { if (s.t - n.hold < 0.3) { c.fire = 1; if (n.m === 0.5) c.alt = 1; } else if (p.slot !== 4 || !p.pin) { this.nade = null; } } return true;
    }

    /* ---------- shopping ---------- */
    shop() {
      const s = this.sim, p = this.p, r = this.r, mood = this.squad.mood, buy = id => s.buy(p, id), m = () => p.money; if (s.o.mode !== 'sabotage' && s.o.mode !== 'extraction') return;
      if (mood === 'pistol') { const u = r.next(); if (u < 0.45) buy('vest'); else if (u < 0.65) { buy(r.pick(['ferrule', 'sprat', 'twins'])); } else { buy('smoke'); buy('flash'); } if (p.team === WEIR && r.chance(0.5)) buy('cutter'); return; }
      const main = p.team ? 'heron' : 'brand', cheap = p.team ? 'stoat' : 'jackdaw';
      if (!p.inv[1]) {
        const cap = m(); const snipers = s.side(p.team).filter(q => q.inv[1] && q.inv[1].w.id === 'longwick').length;
        if (mood === 'full') { if (this.sniper && !snipers && cap >= 5750) buy('longwick'); else if (cap >= 3200 + 1000 && r.chance(0.13)) buy('osprey'); else if (cap >= W[main].price + 650) buy(main); else if (cap >= W[cheap].price + 650) buy(cheap); else if (cap >= 1800) buy(r.pick(['gnat', 'tern', 'doorman'])); }
        else if (mood === 'half') { if (cap >= W[cheap].price + 650) buy(cheap); else if (cap >= 1750) buy(r.pick(['gnat', 'tern', 'doorman', 'plover'])); else if (cap >= 1000 && r.chance(0.5)) buy('ferrule'); }
        else { if (r.chance(0.35)) buy(r.pick(['ferrule', 'sprat', 'hob'])); if (r.chance(0.3)) buy('flash'); return; }
      }
      if (m() >= 1000 && !(p.armor >= 90 && p.helm)) buy('helm'); else if (m() >= 650 && p.armor < 60) buy('vest'); if (p.team === WEIR && s.o.mode === 'sabotage' && r.chance(0.75)) buy('cutter');
      for (const id of r.shuffle(['smoke', 'flash', 'burner', 'frag', 'flash'])) if (m() > (mood === 'full' ? 200 : 900) && r.chance(0.85)) buy(id); if (m() > 3200 && r.chance(0.4)) buy(r.pick(['ferrule', 'hob', 'sprat']));
    }
  }

  class Brains {
    constructor(sim) {
      this.sim = sim; sim.brains = this; this.squads = [new Squad(this, 0), new Squad(this, 1)]; this.cache = new Map(); const k = clamp(sim.o.skill, 0, 3);
      if (sim.o.bots) for (const p of sim.players) if (!p.human && !(sim.o.mode === 'range')) p.bot = new Bot(this, p, Array.isArray(sim.o.skills) ? sim.o.skills[p.squad] : k);
    }
    reset() { }
    /* A bot takes over a seat in the middle of a match, and joins in with what the squad is doing. */
    adopt(p) {
      const s = this.sim, o = s.o, q = this.squads[p.team], b = p.bot = new Bot(this, p, Array.isArray(o.skills) ? o.skills[p.squad] : clamp(o.skill, 0, 3)); b.shopAt = s.t + 1; if (q.order && q.order.p === p) q.order = null;
      if (!s.round || !p.alive || q.order) return; if (s.phase === 'planted') b.job = q.attack ? q.guardJob(b, new Set()) : { k: 'hunt' }; else if (q.attack && q.exec) b.job = q.enterJob(b); else q.regroup();
    }
    newRound() { for (const q of this.squads) q.newRound(); }
    go() { for (const p of this.sim.players) if (p.bot) p.bot.pathT = 0; }
    onPlant() { this.squads[KILN].next = 0; this.squads[WEIR].next = 0; }
    onKill(v, by) { for (const q of this.squads) q.info.delete(v.id); if (v.bot) v.bot.path = null; if (v.alive === false && this.sim.def.sites && this.squads[KILN].site) { const s = this.squads[KILN].site; if (v.team === KILN) this.squads[KILN].luck[s.id] = (this.squads[KILN].luck[s.id] || 0) - 0.05; } }
    onNoise(src, r, kind) { for (const p of this.sim.players) if (p.bot && p.alive && p.id !== src.id && (this.sim.o.mode === 'ffa' || this.sim.o.mode === 'ladder' || p.team !== src.team)) p.bot.hear(src, r, kind); }
    think(dt) {
      const s = this.sim, solo = s.o.mode === 'sabotage' || s.o.mode === 'extraction'; if (solo) for (const q of this.squads) q.think();
      for (const p of s.players) if (p.bot && p.alive) { if (!solo && (p.bot.job.k !== 'roam' || p.bot.born !== p.spawnT)) { p.bot.round(); p.bot.born = p.spawnT; p.bot.job = { k: 'roam' }; } p.bot.think(dt); }
      if (s.n % 8 === 0) for (const h of s.players) if (h.human && h.alive && s.t > h.flashT - 0.5) for (const q of s.players) if (q.alive && s.foe(h, q)) { const dx = q.x - h.x, dz = q.z - h.z; if (Math.abs(wrap(yawTo(dx, dz) - h.yaw)) < 0.85 && s.clearView(h.x, s.eyeY(h), h.z, q.x, q.y + 1.5, q.z)) { q.spot = s.t; const S = this.squads[h.team]; if (s.o.mode !== 'ffa' && s.t - (q.tellT || -9) > 1) { q.tellT = s.t; S.report(q, q.x, q.y, q.z, true, null); } } }
    }
    /* Defensive positions: near cover, seeing one or two ways in. */
    holds(site) {
      const key = 'h' + site.id; if (this.cache.has(key)) return this.cache.get(key); const s = this.sim, N = s.nav, w = s.world, L = [];
      for (const n of N.list) {
        const x = N.X[n], y = N.Y[n], z = N.Z[n]; if (x < site.r[0] - 6 || x > site.r[2] + 6 || z < site.r[1] - 6 || z > site.r[3] + 6 || Math.abs(y - site.c[1]) > 2 || N.duck[n] || N.wd[n] > 2 || (n * 7) % 3) continue;
        let see = [], cover = 0, low = 0; for (const e of site.entries) { const d = Math.hypot(e[0] - x, e[2] - z); if (d > 5 && d < 34 && w.clear(x, y + 1.55, z, e[0], e[1] + 1.4, e[2], SIGHT)) see.push([e[0], e[1] + 1.45, e[2], d]); } if (!see.length) continue;
        for (const [a, b] of COVER) { if (!w.clear(x, y + 0.6, z, x + a * 1.3, y + 0.6, z + b * 1.3, SIGHT)) { cover++; if (w.clear(x, y + 1.5, z, x + a * 1.3, y + 1.5, z + b * 1.3, SIGHT)) low++; } } const d = see.reduce((a, b) => a + b[3], 0) / see.length;
        L.push({ n, x, y, z, look: see, low: low >= 2, sc: (see.length === 1 ? 2.2 : see.length === 2 ? 2 : 1) + Math.min(5, cover) * 0.5 + low * 0.25 - Math.abs(d - 15) * 0.05 + ((n * 137) % 100) / 100 });
      }
      this.cache.set(key, this.space(L, 3.2, 16)); return this.cache.get(key);
    }
    space(L, gap, max) { L.sort((a, b) => b.sc - a.sc); const out = []; for (const h of L) { if (out.every(o => Math.hypot(o.x - h.x, o.z - h.z) > gap)) out.push(h); if (out.length >= max) break; } return out; }
    plants(site) { const key = 'p' + site.id; if (this.cache.has(key)) return this.cache.get(key); const s = this.sim, N = s.nav, L = []; for (const n of N.list) { const x = N.X[n], y = N.Y[n], z = N.Z[n]; if (!s.inRect({ x, z }, site.r, -0.6) || Math.abs(y - site.y) > 0.5 || N.wd[n] > 3) continue; let see = 0; for (const e of site.entries) if (s.world.clear(x, y + 1.2, z, e[0], e[1] + 1.5, e[2], SIGHT)) see++; L.push({ n, x, y, z, sc: 3 - see + ((n * 91) % 100) / 120 }); } this.cache.set(key, this.space(L, 2, 12)); return this.cache.get(key); }
    /* After the plant: places that watch the charge from a distance. */
    guards(C) { const key = 'g' + Math.round(C.x) + ',' + Math.round(C.z); if (this.cache.has(key)) return this.cache.get(key); const s = this.sim, N = s.nav, L = []; for (const n of N.list) { const x = N.X[n], y = N.Y[n], z = N.Z[n], d = Math.hypot(x - C.x, z - C.z); if (d < 5 || d > 19 || N.duck[n] || N.wd[n] > 2 || (n * 7) % 4 || Math.abs(y - C.y) > 3) continue; if (!s.world.clear(x, y + 1.5, z, C.x, C.y + 0.5, C.z, SIGHT)) continue; const look = [[C.x, C.y + 1.1, C.z]]; for (const e of C.site.entries) if (Math.hypot(e[0] - x, e[2] - z) > 4 && s.world.clear(x, y + 1.5, z, e[0], e[1] + 1.4, e[2], SIGHT)) look.push([e[0], e[1] + 1.4, e[2]]); L.push({ n, x, y, z, look, sc: look.length + ((n * 53) % 100) / 60 - Math.abs(d - 11) * 0.08 }); } this.cache.set(key, this.space(L, 3, 14)); return this.cache.get(key); }
    spotFacing(n, side) { const s = this.sim, N = s.nav, x = N.X[n], y = N.Y[n], z = N.Z[n], e = s.def.spawns[1 - side][0], ty = yawTo(e[0] - x, e[1] - z); let b = 0, bs = -1; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, T = s.world.ray(x, y + 1.5, z, x - Math.sin(a) * 40, y + 1.5, z - Math.cos(a) * 40, SIGHT, {}), v = T.f * 40 * (0.6 + 0.4 * Math.cos(wrap(a - ty))); if (v > bs) { bs = v; b = a; } } return { n, x, y, z, look: [[x - Math.sin(b) * 14, y + 1.45, z - Math.cos(b) * 14], [x - Math.sin(b + 0.5) * 12, y + 1.45, z - Math.cos(b + 0.5) * 12]] }; }
  }
  Object.assign(FL, { Brains, Bot, SKILL });
})();
