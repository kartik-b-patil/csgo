/* Whole matches, with the same browser-side code that people run (js/mirror.js). */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const FL = require('../server/engine.js');
const { Match } = require('../server/match.js');
const { startApp, isRoom, sleep } = require('./helpers.js');

vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../js/mirror.js'), 'utf8'), { filename: 'mirror.js' });
const { DT, SIGHT } = FL;

function mirrorFor(o, seat, post) {
  const { def, k, nav } = FL.buildMap(o.map);
  return new FL.Mirror({ def, k, nav: nav.twin() }, o, seat, post);
}
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/* Waits for something to become so. Not a fixed time, because a busy computer takes longer. */
async function until(so, what) {
  for (let i = 0; !so(); i++) {
    assert.ok(i < 400, `waited 8 seconds until ${what()}`);
    await sleep(20);
  }
}

test('two people play a match over real connections; bots fill the rest', async t => {
  const { app, person } = await startApp(t);
  const a = await person('Asha'), b = await person('Bo');
  const { code } = await a.ask({ t: 'create' }, isRoom(() => true));
  await b.ask({ t: 'join', code }, isRoom(() => true));
  a.say({ t: 'set', set: { mode: 'sabotage', map: 'stepwell', skill: 0 } });
  a.say({ t: 'start' });

  /* What a browser does: load the map, say so, then 64 steps a second. */
  function play(p, begin) {
    p.mirror = mirrorFor(begin.o, begin.seat, bytes => p.say(bytes));
    p.onUpdate = bytes => p.mirror.take(bytes);
    p.say({ t: 'ready' });
    p.clock = setInterval(() => { p.mirror.step(); p.mirror.flush(); }, DT * 1000);
    t.after(() => clearInterval(p.clock));
    return p.wait(isRoom(m => m.match === 'on'));
  }
  const begins = await Promise.all([a.hears('begin'), b.hears('begin')]);
  assert.deepEqual(begins.map(m => m.seat).sort(), [0, 5]);
  const started = play(a, begins[0]);
  await sleep(100);
  assert.equal(a.room.match, 'loading', 'the match waits until everybody has loaded the map');
  await play(b, begins[1]);
  await started;
  const { match } = app.lobby.rooms.get(code);
  match.phaseEnd = match.t + 0.3; // do not sit through the buying time
  await sleep(700);

  const mine = a.mirror.me, there = match.players[mine.id], start = { x: mine.x, y: mine.y, z: mine.z };
  assert.equal(there.name, 'Asha');
  mine.cmd.f = 1;
  await until(() => apart(mine, start) > 1.5, () => `they have walked, ${apart(mine, start)} m so far`);
  mine.cmd.f = 0;
  await sleep(500);
  // A bot that bumps into them right now moves them a little, so give the three of them time to agree.
  const off = () => [mine, b.mirror.players[mine.id]].map(p => apart(p, there));
  await until(() => Math.max(...off()) < 0.02, () => `both browsers and the server agree about the place, ${off()} m apart`);
  assert.deepEqual(b.mirror.players.map(p => p.person), match.players.map(p => p.id === 0 || p.id === 5));

  b.say({ t: 'leave' });
  clearInterval(b.clock);
  await until(() => !match.players[5].person, () => 'the seat is free again');
  assert.ok(match.players[5].bot, 'a bot plays on in the empty seat');
  const c = await person('Chen');
  c.say({ t: 'join', code });
  await play(c, await c.hears('begin'));
  await until(() => match.players[c.mirror.mineId].name === 'Chen', () => 'Chen has a seat');

  match.over = true; // the end of the match
  match.ends = 0;
  await a.hears('end');
  await a.wait(isRoom(m => m.match === '' && m.seats.filter(Boolean).length === 2));
});

/* A match without bots. sit() is a person whose browser is ready; what it gets sent does not matter here. */
function alone(mode, map) {
  const match = new Match({ map, mode, length: 600, rounds: 8, skill: -1, bots: false, ff: false }, 11);
  const ready = h => { match.connect(h, () => {}, () => 0); match.wake(h); return h; };
  const sit = (seat, id = `p${seat}`) => ready(match.sit(seat, { id, name: id, photo: '' }));
  const run = seconds => { for (let i = 0; i < seconds / DT; i++) match.step(); };
  const alive = () => match.players.filter(p => p.alive).map(p => p.id);
  return { match, ready, sit, run, alive, go() { match.phaseEnd = match.t; match.step(); } };
}

test('without bots, a round is only for people', () => {
  const { match, sit, run, alive, go } = alone('sabotage', 'stepwell'), { players } = match;
  const people = [0, 3, 5].map(i => sit(i));
  match.start();
  assert.deepEqual(alive(), [0, 3, 5]);
  assert.ok(players.every(p => !p.bot) && match.charge.by.net, 'someone who is there has the charge');

  sit(7);
  assert.deepEqual(alive(), [0, 3, 5, 7], 'before the round begins, a newcomer is in at once');
  const off = [5, 7].map(i => players[i]);
  assert.ok(Math.hypot(off[0].x - off[1].x, off[0].z - off[1].z) > 0.8, 'and not inside someone else');
  go();
  const late = sit(8);
  assert.deepEqual(alive(), [0, 3, 5, 7], 'later they wait for the next round');

  // Whoever has the charge loses the line, and later leaves: the charge stays in the game both times.
  const { by } = match.charge, h = people.find(q => q.seat === by), other = players[by.id ? 0 : 3];
  match.disconnect(h);
  assert.ok(by.alive && !by.bot && !by.inv[5] && match.charge.state === 'dropped');
  by.k = 4;
  match.leave(h);
  assert.ok(by.empty && !by.alive && !match.over);
  assert.equal(match.phase, 'live');
  match.leave(people.find(q => q.seat === other));
  assert.equal(match.phase, 'over', 'nobody is left standing on that side');
  assert.deepEqual(match.score, [0, 1]);

  // Back in the same seat: the same person has their record, someone else a clean one.
  other.k = 4;
  other.money = by.money = 5000;
  sit(by.id);
  sit(other.id, 'someone else');
  assert.deepEqual([by.k, by.money, other.k, other.money], [4, 5000, 0, 800]);
  run(6);
  assert.deepEqual(alive(), [0, 3, 5, 7, 8], 'the next round has everyone');
  assert.equal(late.seat.name, 'p8');
});

test('without bots, the charge goes to someone at their controls', () => {
  const { match, sit } = alone('sabotage', 'stepwell'), [here] = [0, 5].map(i => sit(i));
  for (const i of [1, 2, 3, 4]) match.sit(i, { id: `p${i}`, name: `p${i}`, photo: '' }); // still loading
  match.start();
  for (let i = 0; i < 4; i++) {
    assert.equal(match.charge.by, here.seat);
    match.newRound(false);
  }
});

test('without bots, only people at their controls come back after going down', () => {
  const { match, ready, sit, run, alive } = alone('team', 'bottleyard'), { players } = match;
  const people = [0, 5].map(i => sit(i));
  match.start();
  assert.deepEqual(alive(), [0, 5]);
  match.kill(players[0], players[5], {});
  run(3);
  assert.deepEqual(alive(), [0, 5]);
  match.disconnect(people[0]);
  match.kill(players[0], players[5], {});
  run(5);
  assert.deepEqual(alive(), [5], 'away');
  ready(people[0]);
  assert.deepEqual(alive(), [0, 5], 'and back');
  assert.equal(match.score[1], 2);
  sit(1);
  assert.deepEqual(alive(), [0, 1, 5], 'a newcomer is in at once');
});

/* People in these seats whose messages take way() steps to arrive, in the order they were sent. Runs as fast as the computer can. */
function slowly(match, seats, way) {
  let now = 0;
  const line = () => { const L = []; let last = 0; return { L, put(x) { last = Math.max(last, now + way()); L.push([last, x]); } }; };
  const people = seats.map(seat => {
    const h = match.sit(seat, { id: `p${seat}`, name: `P${seat}`, photo: '' }), up = line(), down = line();
    const mirror = mirrorFor(match.o, seat, bytes => up.put(bytes));
    match.connect(h, bytes => down.put(bytes), () => 0);
    return { h, up: up.L, down: down.L, mirror };
  });
  const step = () => {
    for (const p of people) while (p.up.length && p.up[0][0] <= now) match.receive(p.h, p.up.shift()[1]);
    match.step();
    for (const p of people) {
      while (p.down.length && p.down[0][0] <= now) p.mirror.take(p.down.shift()[1]);
      p.mirror.step();
      p.mirror.flush();
    }
    return ++now;
  };
  return { people, step };
}
/* Puts these two in the open, 12 m apart, and everybody else in a corner, out of the way. */
function facing(match, ...two) {
  const { nav, world } = match;
  const pair = () => {
    for (let i = 0; i < nav.X.length; i += 7) {
      for (let j = 0; j < nav.X.length; j += 11) {
        const d = Math.hypot(nav.X[i] - nav.X[j], nav.Z[i] - nav.Z[j]);
        const open = [-2, 0, 2].every(s => world.clear(nav.X[i], nav.Y[i] + 1.5, nav.Z[i], nav.X[j], nav.Y[j] + 1, nav.Z[j] + s, SIGHT));
        if (Math.abs(d - 12) < 1 && Math.abs(nav.X[i] - nav.X[j]) > 10 && Math.abs(nav.Y[i] - nav.Y[j]) < 0.1 && open) return [i, j];
      }
    }
  };
  const at = pair(), put = n => match.place(two[n], nav.X[at[n]], nav.Z[at[n]], 0, nav.Y[at[n]]);
  match.players.forEach((p, i) => { if (!two.includes(p)) match.place(p, 2 + i, 2, 0); });
  return put;
}
/* One person shoots at another who runs to and fro, by a picture that is this many steps old. How many shots were fired,
   how many hit on the shooter's screen, how many counted, and how many marks did the shooter get to see? */
function shootOut(way, late = 0) {
  const match = new Match({ map: 'bottleyard', mode: 'ffa', length: 600, skill: 0, ff: false, rounds: 8 }, 7);
  const { people, step } = slowly(match, [0, 5], way);
  match.brains.think = () => {};
  match.start();
  const [shooter, runner] = people.map(p => p.h.seat);
  [0, 1].forEach(facing(match, shooter, runner));

  let shots = 0, counted = 0, screen = 0, marks = 0;
  const off = [], past = [], hurt = match.hurt;
  match.hurt = function (p, by, ...rest) { // nobody loses any health
    if (this.late) return hurt.call(this, p, by, ...rest);
    if (by !== shooter || p !== runner) return;
    counted++;
    this.emit('hurt', { p, by, dmg: 1, ...rest[1] });
  };
  const me = people[0].mirror, other = people[1].mirror;
  const settle = other.settle;
  other.settle = function (...a) {
    const p = this.me, x = p.x, z = p.z, life = this.life;
    settle.apply(this, a);
    if (life === this.life) off.push(Math.hypot(p.x - x, p.z - z));
  };
  for (let now = step(); now < 64 * 40; now = step()) {
    if (now < 128) continue;
    other.me.cmd.yaw = 0;
    other.me.cmd.f = Math.floor(now / 40) % 2 ? 1 : -1; // back and forth across the line of fire
    const p = me.me;
    past.push({ ...me.players[runner.id] });
    const q = past[Math.max(0, past.length - 1 - late)];
    p.cmd.late = late;
    p.cmd.yaw = Math.atan2(-(q.x - p.x), -(q.z - p.z));
    p.cmd.pitch = Math.atan2(q.y + 1 - (p.y + 1.6), Math.hypot(q.x - p.x, q.z - p.z));
    p.cmd.fire = now % 32 < 2 ? 1 : 0; // single shots, well apart
    p.cmd.reload = p.item && p.item.ammo === 0 ? 1 : 0;
    for (const e of me.ev.splice(0)) {
      if (e.t === 'shot' && e.p === p) { shots++; screen += e.hits.some(h => h.marks.some(m => m.body)) ? 1 : 0; }
      if (e.t === 'hurt' && !e.known) marks++;
    }
  }
  assert.ok(screen > 30, `enough hits to judge by: ${screen}`);
  off.sort((x, y) => x - y);
  return { shots, screen, counted, marks, pulled: share => off[Math.floor(off.length * share)] };
}

test('what someone hits on their own screen counts, also on a slow line', () => {
  const rng = new FL.Rng(3);
  const { screen, counted, pulled } = shootOut(() => (70 + rng.next() * 30) / 1000 / DT); // 70 to 100 ms each way
  assert.ok(counted >= screen * 0.95 && counted <= screen * 1.05, `${screen} hits on screen, ${counted} counted`);
  assert.ok(pulled(0.98) < 0.01, `walking is not pulled back, ${pulled(0.98)} m`);
});

test('also when the picture on their screen is a little old, and the mark for it comes at once and only once', () => {
  const rng = new FL.Rng(3), way = () => (70 + rng.next() * 30) / 1000 / DT;
  for (const late of [0, 2, 5]) {
    const { screen, counted, marks } = shootOut(way, late), said = `${late} steps old: ${screen} hits on screen, ${counted} counted, ${marks} marks`;
    assert.ok(screen > 60 && counted >= screen * 0.95 && counted <= screen * 1.05, said);
    assert.equal(marks, screen, said);
  }
});

/* A lost message, and all that follow it, arrive one trip there and back later. */
test('and on a slow line that loses messages again and again', () => {
  for (const [lost, late] of [[0.03, 0], [0.03, 3], [0.08, 3]]) {
    const rng = new FL.Rng(3), way = 130 / 1000 / DT;
    const { shots, screen, counted, pulled } = shootOut(() => way + rng.next() + (rng.chance(lost) ? way * 2 + 2 : 0), late);
    const said = `${lost * 100}% lost, ${late} steps old: ${shots} shots, ${screen} hits on screen, ${counted} counted`;
    assert.ok(screen >= shots * 0.97 && counted >= screen * 0.97 && counted <= screen * 1.03, said);
    if (lost < 0.05) assert.ok(pulled(0.98) < 0.02, `walking is hardly ever pulled back, ${pulled(0.98)} m`);
  }
});

test('when too many inputs come at once, those with a shot in them are not the ones left out', () => {
  const match = new Match({ map: 'bottleyard', mode: 'ffa', length: 600, skill: 0, ff: false, rounds: 8 }, 7);
  const { people: [{ h, mirror }], step } = slowly(match, [0], () => 1);
  match.brains.think = () => {};
  match.start();
  while (step() < 128);
  let shots = 0;
  const shoot = match.shoot;
  match.shoot = function (p, ...rest) { if (p === h.seat) shots++; return shoot.call(this, p, ...rest); };
  const seq = mirror.seq, input = i => ({ seq: seq + i, view: match.n, life: h.life & 255, f: 0, s: 0, yaw: 0, pitch: 0, fire: i === 2 ? 1 : 0 });
  match.receive(h, FL.Wire.packInputs(Array.from({ length: 40 }, (_, i) => input(i + 1))));
  for (let i = 0; i < 8; i++) match.step();
  assert.ok(h.ack > seq + 30, `most of them were left out: ${h.ack - seq} of 40 are done with`);
  assert.equal(shots, 1);
});

test('a bot takes notice of someone only when their screen shows the bot too', () => {
  const match = new Match({ map: 'bottleyard', mode: 'team', length: 600, skill: 3, ff: false, rounds: 8 }, 7), way = 12;
  const { people: [{ h, mirror }], step } = slowly(match, [0], () => way);
  match.brains.think = () => {};
  match.start();
  const bot = match.players[5], put = facing(match, h.seat, bot);
  put(0);
  match.place(bot, 7, 2, 0);
  let now = 0;
  while (now < 128) now = step();
  assert.ok(!match.sees(bot, h.seat));

  put(1); // it steps into view
  bot.yaw = FL.yawTo(h.seat.x - bot.x, h.seat.z - bot.z);
  assert.ok(match.sees(bot, h.seat));
  const steps = { shown: 0, noticed: 0 }, shown = mirror.players[bot.id];
  for (const began = now; !steps.noticed && now < began + 128;) {
    now = step();
    bot.bot.look(DT);
    if (Math.hypot(shown.x - bot.x, shown.z - bot.z) < 0.1) steps.shown ||= now - began;
    if (bot.bot.mem.has(h.seat.id)) steps.noticed = now - began;
  }
  assert.ok(steps.shown >= way && steps.noticed >= steps.shown, JSON.stringify(steps));
  assert.ok(steps.noticed <= steps.shown + way + 4, `and not much later: ${JSON.stringify(steps)}`);
});
