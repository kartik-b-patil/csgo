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

/* Two people on a slow, uneven line, in a match where nobody else moves. Runs as fast as the computer can. */
test('what someone hits on their own screen counts, also on a slow line', () => {
  const match = new Match({ map: 'bottleyard', mode: 'ffa', length: 600, skill: 0, ff: false, rounds: 8 }, 7);
  const rng = new FL.Rng(3), wait = () => (70 + rng.next() * 30) / 1000 / DT; // 70 to 100 ms each way, in steps
  let now = 0;
  const people = [0, 5].map(seat => {
    const h = match.sit(seat, { id: `p${seat}`, name: `P${seat}`, photo: '' });
    const line = () => { const L = []; let last = 0; return { L, put(x) { last = Math.max(last, now + wait()); L.push([last, x]); } }; };
    const up = line(), down = line();
    const mirror = mirrorFor(match.o, seat, bytes => up.put(bytes));
    match.connect(h, bytes => down.put(bytes), () => 0);
    return { h, up: up.L, down: down.L, mirror };
  });
  match.brains.think = () => {};
  match.start();

  /* Put them in the open, 12 m apart, with a full rifle each, and keep them alive. */
  const { nav, world } = match;
  const pairs = [];
  for (let i = 0; i < nav.X.length && pairs.length < 1; i += 7) {
    for (let j = 0; j < nav.X.length; j += 11) {
      const d = Math.hypot(nav.X[i] - nav.X[j], nav.Z[i] - nav.Z[j]);
      const open = [-2, 0, 2].every(s => world.clear(nav.X[i], nav.Y[i] + 1.5, nav.Z[i], nav.X[j], nav.Y[j] + 1, nav.Z[j] + s, SIGHT));
      if (Math.abs(d - 12) < 1 && Math.abs(nav.X[i] - nav.X[j]) > 10 && Math.abs(nav.Y[i] - nav.Y[j]) < 0.1 && open) { pairs.push([i, j]); break; }
    }
  }
  const [shooter, runner] = people.map(p => p.h.seat);
  [shooter, runner].forEach((p, n) => match.place(p, nav.X[pairs[0][n]], nav.Z[pairs[0][n]], 0, nav.Y[pairs[0][n]]));
  match.players.forEach((p, i) => { if (p !== shooter && p !== runner) match.place(p, 2 + i, 2, 0); });

  let counted = 0, screen = 0, off = [];
  const hurt = match.hurt;
  match.hurt = function (p, by, ...rest) {
    if (this.late) return hurt.call(this, p, by, ...rest);
    if (by === shooter && p === runner) counted++;
  };
  const me = people[0].mirror, other = people[1].mirror;
  const settle = other.settle;
  other.settle = function (...a) {
    const p = this.me, x = p.x, z = p.z, life = this.life;
    settle.apply(this, a);
    if (life === this.life) off.push(Math.hypot(p.x - x, p.z - z));
  };
  for (; now < 64 * 40; now++) {
    for (const p of people) while (p.up.length && p.up[0][0] <= now) match.receive(p.h, p.up.shift()[1]);
    match.step();
    for (const p of people) {
      while (p.down.length && p.down[0][0] <= now) p.mirror.take(p.down.shift()[1]);
      p.mirror.step();
      p.mirror.flush();
    }
    if (now < 128) continue;
    other.me.cmd.yaw = 0;
    other.me.cmd.f = Math.floor(now / 40) % 2 ? 1 : -1; // back and forth across the line of fire
    const p = me.me, q = me.players[runner.id];
    p.cmd.yaw = Math.atan2(-(q.x - p.x), -(q.z - p.z));
    p.cmd.pitch = Math.atan2(q.y + 1 - (p.y + 1.6), Math.hypot(q.x - p.x, q.z - p.z));
    p.cmd.fire = now % 32 < 2 ? 1 : 0; // single shots, well apart
    p.cmd.reload = p.item && p.item.ammo === 0 ? 1 : 0;
    for (const e of me.ev.splice(0)) {
      if (e.t === 'shot' && e.p === p) screen += e.hits.some(h => h.marks.some(m => m.body)) ? 1 : 0;
    }
  }
  assert.ok(screen > 30, `enough hits to judge by: ${screen}`);
  assert.ok(counted >= screen * 0.95 && counted <= screen * 1.05, `${screen} hits on screen, ${counted} counted`);
  off.sort((x, y) => x - y);
  assert.ok(off[Math.floor(off.length * 0.98)] < 0.01, `walking is not pulled back, worst ${off.at(-1)} m`);
});
