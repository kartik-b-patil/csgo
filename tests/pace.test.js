/* How the size of the pictures follows the work (js/pace.js), on a graphics chip that is only arithmetic. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const FL = require('../server/engine.js');

vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../js/pace.js'), 'utf8'), { filename: 'pace.js' });

/* Plays this many seconds. work(t) is what a full-size picture takes at full speed, in milliseconds; a fifth of it does not
   depend on the size. Like a real chip, this one keeps itself 60 to `busy` percent busy by slowing down when it has little to
   do, and tells its times three pictures later. The screen shows 60 pictures a second, or as many as `most` allows. */
function play(seconds, work, { pace = new FL.Pace(), tells = true, most = 60, from = 0, busy = 85 } = {}) {
  const each = 1000 / most;
  const told = [];
  const log = [];
  let t = from;
  let speed = 1;
  let behind = 0;
  let dice = 7;
  const chance = () => (dice = (dice * 16807) % 2147483647) / 2147483647; // the same in every run
  while (t < from + seconds) {
    const { part } = pace;
    const ms = work(t) * (0.2 + 0.8 * part * part) * (0.96 + 0.08 * chance()) / speed;
    const share = ms / each * 100;
    speed = Math.min(1, Math.max(0.25, speed * (share > busy ? 1.15 : share < 60 ? 0.97 : 1)));
    told.push({ ms, part });
    behind = Math.max(0, behind + ms - each);
    const late = behind > each;
    if (late) behind -= each;
    const dt = (late ? 2 : 1) * each / 1000;
    t += dt;
    const next = pace.next(dt, tells && told.length > 3 ? told.splice(0, told.length - 3) : [], t);
    log.push({ t, late, part: next, changed: next !== part });
  }
  const count = (key, a = from, b = from + seconds) => log.filter(p => p[key] && p.t >= a && p.t < b).length;
  return { pace, log, end: log.at(-1).part, least: Math.min(...log.map(p => p.part)), late: (a, b) => count('late', a, b), changes: (a, b) => count('changed', a, b) };
}

test('an easy scene is always drawn at full size', () => {
  for (const busy of [85, 95]) {
    const g = play(60, () => 8, { busy });
    assert.equal(g.least, 1);
    assert.equal(g.late(), 0);
  }
});

test('thick smoke for five seconds costs a few late pictures, and then all is as before', () => {
  for (const busy of [85, 95]) {
    const g = play(30, t => (t > 5 && t < 10 ? 24 : 8), { busy });
    assert.ok(g.late(5, 6) <= 6, `${g.late(5, 6)} late pictures as it began`);
    assert.ok(g.late(6, 30) <= 3, `${g.late(6, 30)} late pictures afterwards`);
    assert.ok(g.least > 0.55 && g.least < 0.85, `down to ${g.least}`);
    assert.equal(g.end, 1);
  }
});

test('a slow chip settles on one size and stays there', () => {
  const g = play(120, () => 26);
  assert.ok(g.late(2, 120) <= 12, `${g.late(2, 120)} late pictures in two minutes`);
  assert.ok(g.changes(10, 120) <= 30, `${g.changes(10, 120)} changes in two minutes`);
  assert.ok(g.end > 0.55 && g.end < 0.85, `ends at ${g.end}`);
});

test('a chip that is far too slow is not asked for less than half', () => {
  assert.equal(play(10, () => 90).least, 0.5);
});

test('works in browsers that do not tell how long the chip took', () => {
  const g = play(40, t => (t > 5 && t < 15 ? 24 : 8), { tells: false });
  const usual = play(40, t => (t > 5 && t < 15 ? 24 : 8), { tells: false, pace: { part: 1, next: () => 1 } });
  assert.ok(g.late(6, 15) < usual.late(6, 15) / 3, `${g.late(6, 15)} late pictures in the smoke, ${usual.late(6, 15)} without it`);
  assert.equal(g.end, 1);
});

test('leaves the size alone when the browser itself shows only 30 a second', () => {
  for (const tells of [true, false]) {
    const g = play(240, () => 8, { most: 30, tells });
    const small = g.log.filter(p => p.part < 1).length / g.log.length;
    assert.ok(small < 0.05, `${Math.round(small * 100)}% of the pictures were smaller`);
  }
});

test('starts afresh with another scene', () => {
  const { pace, end } = play(5, () => 30);
  assert.ok(end < 0.9);
  pace.fresh(5);
  assert.equal(play(15, () => 8, { pace, from: 5 }).end, 1);
});
