/* One online match, run on the server with the game's own rules.

   Everybody sends their controls, one set for every step of the match (64 a second). The match acts on them in the
   order they were made and sends everybody the state of the match 32 times a second. Nothing a browser says about
   positions, hits or money is believed; it can only press keys.

   Controls arrive unevenly, so each person's body keeps its own time: it moves on by exactly one step for each set,
   and may run a few steps behind the match until the rest arrive. That way the person's own screen, which does not
   wait for the server, works out the very same movement and the very same shots. */
'use strict';
const FL = require('./engine.js');
const { Sim, Brains, Wire, DT, clamp } = FL, { REACH } = Wire;

const PAST = 128;          // steps of positions kept to judge shots by: more than REACH, SPARE, SAVED and SAVED again together
const SPARE = 8;           // steps further back than REACH a shot may still be judged, for lines that are held up again and again
const LINE = 4;            // inputs allowed to wait in line without steps to spend them on; more would feel slow
const SAVED = 24;          // steps a body can be behind the match, frozen until the inputs come, before it stops and falls by itself
const RUSH = 3;            // inputs acted on in one step while catching up
const ASKS = 12;           // requests taken with one input: more than anyone can click
const AWAY = 64 * 20;      // steps without inputs before a bot takes the controls, if there are bots
const CLOGGED = 96 * 1024; // bytes still unsent to a slow connection: skip updates until it catches up

/* A person's own browser has shown these already, so they are not sent back to them. */
const SHOWN = new Set(['step', 'jump', 'land', 'draw', 'scope', 'pin', 'toss', 'throw', 'dry', 'reload', 'shell', 'rack',
  'shot', 'slash', 'plantStart', 'plantStop', 'cutStart', 'cutStop', 'freeStart', 'buy']);
const TALLY = ['k', 'd', 'a', 'hs', 'mvp', 'pts', 'dealt'];
const ROUNDS = new Set(FL.MODES.filter(m => m.rounds).map(m => m.id)); // one life in each round
const STILL = { f: 0, s: 0, jump: 0, duck: 0, walk: 0, fire: 0, alt: 0, reload: 0, use: 0, slot: 0 };

const POSE = ['x', 'y', 'z', 'duck', 'yaw', 'pitch', 'gait', 'vx', 'vy', 'vz', 'ground']; // of a body, as far as bullets are concerned
const ROW = POSE.length + 1; // and whether it was there
const at = i => i & (PAST - 1);

const world = new Wire.Pen(8192);
const page = new Wire.Pen(1 << 18);

class Match extends Sim {
  /* settings: { map, mode, rounds, length, skill, ff, bots }. Without bots, only seats that people sit in take part. */
  constructor(settings, seed = Math.floor(Math.random() * 1e9)) {
    const { def, k, nav } = FL.buildMap(settings.map);
    super({ def, k, nav: nav.twin() }, { ...settings, size: 5, human: false, freeze: 12, seed });
    new Brains(this);
    this.people = new Set();
    this.behind = 0;  // seconds the body being moved is behind the match
    this.late = null; // damage held back while a shot is being judged in the past
    this.ids = 0;
    for (const p of this.players) {
      Object.assign(p, { net: null, person: false, empty: !this.o.bots, pic: '', look: null, lag: null, bots: p.name,
        sitter: '', past: new Float64Array(PAST * ROW), noted: 0, told: new Float64Array(PAST) }); // sitter: who sat here last
    }
  }

  /* ---------- who plays which seat ---------- */

  /* A person takes seat i. Until their browser is ready a bot plays it or, without bots, their body just stands there. */
  sit(i, user) {
    const p = this.players[i];
    const h = { user, seat: p, body: p, post: null, load: null, awake: false, queue: [], due: [], owed: 0, least: 99,
      line: 99, ack: 0, life: 0, view: 0, lead: 0, views: [], hush: 0, orders: 0, seen: {}, news: [] };
    if (p.net) this.release(p); // someone who had carried on as this bot goes back to their own seat
    p.person = true;
    p.name = user.name;
    p.pic = user.photo || '';
    p.look = user.look || null;
    this.people.add(h);
    if (p.empty) this.arrive(p, user); else for (const f of TALLY) p[f] = 0;
    return h;
  }
  /* Someone sits down in an empty seat, with a clean record unless it was theirs before. If the round has not begun they
     are part of it, or else of the next one. */
  arrive(p, user) {
    p.empty = false;
    if (p.sitter !== user.id) {
      for (const f of TALLY) p[f] = 0;
      Object.assign(p, { sitter: user.id, level: 0, keep: false, money: 800 });
    }
    if (this.phase !== 'freeze') return;
    const mates = this.side(p.team).filter(q => q.alive);
    const room = s => Math.min(...mates.map(q => Math.hypot(q.x - s[0], q.z - s[1])));
    const s = this.def.spawns[p.team].reduce((a, b) => (room(b) > room(a) ? b : a)); // the place with the most room
    this.outfit(p, true);
    this.place(p, s[0], s[1], this.wayOut(s, p.team), s[2] || 0);
  }
  /* post(bytes) sends to the person; load() says how many bytes are still waiting to go. */
  connect(h, post, load) {
    Object.assign(h, { post, load, seen: {}, news: [], queue: [], due: [], views: [], ack: 0 });
    this.wake(h);
  }
  disconnect(h) {
    h.post = null;
    this.rest(h);
  }
  /* The person leaves for good: the seat is a bot's again, name and all. Without bots it is empty, and their body falls. */
  leave(h) {
    this.disconnect(h);
    const p = h.seat;
    p.person = false;
    p.pic = '';
    p.look = p.lag = null;
    this.people.delete(h);
    if (this.o.bots) { p.name = p.bots; return; }
    if (p.alive && !this.over) this.kill(p, null, {});
    p.empty = true;
  }
  wake(h) {
    if (h.awake) return;
    const p = h.seat;
    p.own = p.human = true;
    p.bot = p.parked = null;
    p.cmd = { ...STILL, yaw: p.yaw, pitch: p.pitch };
    p.net = h;
    Object.assign(h, { awake: true, body: p, owed: 0, least: 99, line: 99, hush: 0, life: h.life + 1 });
    if (!this.o.bots && this.phase === 'live' && !ROUNDS.has(this.o.mode)) this.respawn(p);
  }
  rest(h) {
    if (!h.awake) return;
    if (h.body !== h.seat) this.release(h.body);
    const p = h.seat;
    h.awake = false;
    h.queue = [];
    h.due = [];
    h.life++;
    p.net = null;
    p.own = p.human = false;
    if (p.act) this.cancel(p);
    p.pin = null;
    p.cmd = { ...STILL, yaw: p.yaw, pitch: p.pitch };
    if (this.o.bots) this.brains.adopt(p);
    else if (p.inv[5]) this.dropItem(p, 5, true); // their squad can go on with the charge
  }
  /* After dying, a person can carry on as a bot of their squad, but not as another person. */
  takeover(me, p) {
    const h = me.net;
    if (!h || !p || p.person || !super.takeover(me, p)) return false;
    me.net = null;
    p.net = h;
    h.body = p;
    h.life++;
    return true;
  }
  release(p) {
    const h = p.net;
    if (h && h.seat !== p) {
      p.net = null;
      h.seat.net = h;
      h.seat.human = true;
      h.body = h.seat;
      h.life++;
    }
    super.release(p);
    const q = this.brains.squads[p.team];
    if (q.order && q.order.p === p) { q.order = null; q.regroup(); } // the squad was following this body
  }
  /* Without bots nobody comes back while there is no one at their controls: they would only be shot again. */
  respawn(p) { if (!p.alive && (p.net || this.o.bots)) super.respawn(p); }
  place(p, ...where) {
    super.place(p, ...where);
    if (p.net) p.net.life++; // inputs made before this belong to the old life
  }

  /* ---------- inputs ---------- */

  receive(h, bytes) {
    for (const c of Wire.readInputs(bytes)) if (c.seq > h.ack && (!h.queue.length || c.seq > h.queue.at(-1).seq)) h.queue.push(c);
    if (h.queue.length > 400) h.queue.splice(0, h.queue.length - 400);
  }
  /* The inputs to act on in this step. owed is how many steps the body is behind the match. */
  feed(h) {
    const Q = h.queue;
    if (!h.awake) {
      if (h.post && Q.length) { h.ack = Q.at(-1).seq; h.queue = []; this.wake(h); }
      return;
    }
    const use = c => { h.owed--; h.due.push([c, h.owed]); };
    if (h.owed < SAVED) h.owed++;
    while (Q.length > h.owed + LINE) this.skip(h);
    h.hush++;
    for (let n = Math.min(RUSH, h.owed, Q.length); n > 0; n--) { h.ack = Q[0].seq; h.hush = 0; use(Q.shift()); }
    if (h.hush > SAVED) use({ ...STILL, yaw: h.body.yaw, pitch: h.body.pitch, view: this.n, lead: 0, life: h.life & 255 });
    if (h.hush > AWAY) return this.rest(h);
    /* Steps that stay owed, or inputs that stay in line, are not coming back: let them go, once a second. */
    h.least = Math.min(h.least, h.owed);
    h.line = Math.min(h.line, Q.length);
    if (this.n % 64 === 0) {
      h.owed -= h.least;
      for (; h.line > 1; h.line--) this.skip(h);
      h.least = h.line = 99;
    }
    if (!h.body.alive) for (const [c] of h.due.splice(0)) this.grant(h, c);
  }
  /* Let one input go without acting on it: one without a shot or a request in it, if there is one. */
  skip(h) {
    const Q = h.queue, i = Math.max(0, Q.findIndex(c => !c.fire && !c.alt && !c.asks)), [c] = Q.splice(i, 1);
    if (i === 0) h.ack = c.seq;
    h.views[c.seq & 31] = c;
  }
  /* What a person asked for besides moving and shooting. */
  grant(h, c) { if (c.life === (h.life & 255)) for (const [k, v] of (c.asks || []).slice(0, ASKS)) this.ask(h.body, k, v); }
  ask(p, k, v) {
    if (k === 'order') { // orders make the bots plan again, which is a lot of work: not too many in a row
      if (this.t < p.net.orders) return false;
      p.net.orders = this.t + 0.4;
    }
    return super.ask(p, k, v);
  }
  tickPlayer(p) {
    const h = p.net, now = this.t;
    if (!h) return super.tickPlayer(p);
    for (const [c, owed] of h.due.splice(0)) {
      this.behind = owed * DT;
      this.t = now - this.behind;
      if (p.alive && p.net === h && c.life === (h.life & 255)) {
        this.grant(h, c);
        h.view = c.view;
        h.lead = c.lead;
        h.views[c.seq & 31] = c;
        p.cmd = c;
        if (p.alive && p.item) super.tickPlayer(p);
      }
      this.note(p, this.n - owed);
    }
    this.behind = 0;
    this.t = now;
  }

  /* What a person does to the match happens at the time of the match, not at theirs. */
  worldly(f) {
    const { t, behind } = this;
    this.t += behind;
    this.behind = 0;
    try { f(); } finally { this.t = t; this.behind = behind; }
  }
  emit(t, o) { return Object.assign(super.emit(t, o), { at: this.n - Math.round(this.behind / DT) }); }
  after(s, f) { super.after(s + this.behind, f); }
  endRound(...a) { this.worldly(() => super.endRound(...a)); }
  addDrop(...a) { const d = super.addDrop(...a); d.t += this.behind; return d; }
  toss(...a) { super.toss(...a); this.shells.at(-1).t += this.behind; }
  plant(...a) {
    super.plant(...a);
    for (const k of ['t0', 'end', 'beep']) this.charge[k] += this.behind;
    this.phaseEnd = this.charge.end;
  }
  hurt(p, ...hit) {
    if (this.late) return this.late.push([p, ...hit]);
    const slow = p.slowT;
    this.worldly(() => super.hurt(p, ...hit));
    if (p.net && p.slowT !== slow) p.slowT -= p.net.owed * DT; // how long it slows them is counted in their time
  }

  /* ---------- shots, judged by what the shooter saw ---------- */

  bullet(p, ...shot) { return p.net ? this.back(p.net, () => super.bullet(p, ...shot)) : super.bullet(p, ...shot); }
  slash(p, ...cut) { return p.net ? this.back(p.net, () => super.slash(p, ...cut)) : super.slash(p, ...cut); }
  /* Where this body was at step k of its own time. */
  note(p, k) {
    const row = [...POSE.map(f => p[f]), p.alive ? 1 : 0];
    for (let i = Math.min(k, Math.max(p.noted + 1, k - PAST + 1)); i <= k; i++) p.past.set(row, at(i) * ROW);
    p.noted = k;
  }
  /* The same, read back as a point on their way: see pose() in js/sim.js. */
  placed(p, k) {
    const i = at(k) * ROW, row = { n: k, alive: p.past[i + POSE.length] };
    POSE.forEach((f, j) => { row[f] = p.past[i + j]; });
    return row;
  }
  /* Where this person saw q when they made the input acted on last. It is worked out from the updates that had reached
     them, the way their screen does it: when the next one is held up, their screen lets q walk on. How far back all that
     can be is counted from their own time, so that inputs held up on the way do not count against them. */
  saw(h, q, { view, lead } = h) {
    const own = this.n - Math.max(h.owed, Math.round(this.behind / DT)), then = {};
    view = clamp(view, own - REACH - SPARE, this.n);
    let u = clamp(view + lead, view - 10, this.n), next = 0; // the newest update they had
    for (u -= u & 1; q.told[at(u)] > view; u -= 2) next = q.told[at(u)];
    const a = this.placed(q, q.told[at(u)]), b = next ? this.placed(q, next) : null;
    this.pose(then, a, b && b.alive ? b : null, view);
    if (!a.alive) then.y = -500; // they had not come back yet
    return then;
  }
  /* And where they saw q k steps earlier, from the input they made then. */
  before(p, q, k) {
    const h = p.net, c = h && h.views[(p.cmd.seq - k) & 31];
    return c && c.seq === p.cmd.seq - k ? Object.assign(Object.create(q), this.saw(h, q, c)) : super.before(p, q, k);
  }
  /* A bot takes notice of someone only when their screen shows it too. By then it has been in view for a moment here. */
  shows(p, q) { return !p.net || this.sees(p, this.saw(p.net, q)); }
  /* Put everyone where this person saw them, run f, and put them back. */
  back(h, f) {
    const now = [];
    for (const q of this.players) {
      if (q === h.body) continue;
      now.push([q, Object.fromEntries(POSE.map(f => [f, q[f]]))]);
      Object.assign(q, this.saw(h, q));
    }
    this.late = [];
    let out;
    try { out = f(); } finally { for (const [q, is] of now) Object.assign(q, is); }
    const late = this.late;
    this.late = null;
    for (const hit of late) this.hurt(...hit);
    return out;
  }

  /* ---------- one step ---------- */

  step() {
    for (const h of this.people) this.feed(h);
    super.step();
    for (const p of this.players) {
      this.note(p, this.n - (p.net ? p.net.owed : 0));
      p.told[at(this.n)] = p.noted; // the newest step of theirs that an update sent now tells of
    }
    for (const L of [this.shells, this.smokes, this.fires]) for (const q of L) q.id ??= ++this.ids;
    this.report();
    if (this.n % 2 === 0) this.send();
  }
  /* What happened in this step, for everyone it concerns. */
  report() {
    for (const e of this.ev.splice(0)) {
      if (e.t === 'matchEnd') this.ends = this.t + 8;
      const text = JSON.stringify(Wire.packEvent(e, this));
      for (const h of this.people) {
        if (!h.post) continue;
        if (h.awake && e.p === h.body && SHOWN.has(e.t)) continue;
        if (e.t === 'radio' && e.p.team !== h.seat.team) continue;
        h.news.push(text);
      }
    }
  }
  send() {
    if (!this.people.size) return;
    world.i = 0;
    Wire.putWorld(world, this);
    const common = world.a.subarray(0, world.i), parts = Wire.packParts(this);
    for (const h of this.people) {
      if (!h.post) continue;
      if (h.load() > CLOGGED) { if (h.news.length > 2000) h.news.splice(0, 1000); continue; }
      page.a.set(common, 0);
      page.i = common.length;
      Wire.putOwn(page, this, h);
      const changed = [];
      for (const k in parts) {
        if (h.seen[k] === parts[k] || (k[0] === 'm' && +k[1] !== h.seat.squad)) continue;
        h.seen[k] = parts[k];
        changed.push(`"${k}":${parts[k]}`);
      }
      if (h.news.length) changed.push(`"e":[${h.news.splice(0).join()}]`);
      if (changed.length) page.text(`{${changed.join()}}`);
      h.post(page.bytes());
    }
  }
  get finished() { return this.over && this.t > this.ends; }
}

/* ---------- one clock for every match ---------- */

const running = new Map(); // match -> what to do when it is over, or has failed
let zero = 0, done = 0, timer = null;

function tick() {
  let due = Math.floor((performance.now() - zero) / (DT * 1000)) - done;
  if (due > 16) { done += due - 1; due = 1; } // the machine was busy: carry on from here, do not rush
  for (; due > 0; due--) {
    done++;
    for (const [match, then] of running) {
      let fault = null;
      try { match.step(); } catch (e) { fault = e; }
      if (fault || match.finished) { running.delete(match); then(fault); }
    }
  }
  timer = running.size ? setTimeout(tick, Math.max(0, zero + (done + 1) * DT * 1000 - performance.now())) : null;
}
/* Start a match. then(fault) is called once, when it is over. */
function run(match, then) {
  try { match.start(); } catch (e) { return then(e); }
  running.set(match, then);
  if (!timer) { zero = performance.now(); done = 0; timer = setTimeout(tick, 0); }
}
function stop(match) { running.delete(match); }

module.exports = { Match, run, stop, running };
