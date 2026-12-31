/* When a click becomes a shot, and what a shot hits. */
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Sim, DT, W, buildMap } = require('../server/engine.js');

const AWAY = 10;

/* Someone with a gun, and a target that stands in the open and faces them. Nobody gets hurt: see hits. */
function range(gun, o = {}) {
  const { def, k, nav } = buildMap('range'), [[x, z]] = def.spawns[0];
  const s = new Sim({ def, k, nav: nav.twin() }, { mode: 'team', size: 1, seed: 5, length: 1e6 });
  s.start();
  const [me, target] = s.players;
  me.human = true;
  s.place(me, x, z, 0);
  s.place(target, x, z - AWAY, Math.PI);
  s.give(me, gun);
  s.draw(me, W[gun].slot);
  const run = seconds => { for (let i = 0; i < Math.round(seconds / DT); i++) s.step(); };
  run(2); // the gun is out
  Object.assign(target, o);
  s.ev.length = 0;
  const hits = [];
  s.hurt = (p, by, dmg, { part }) => hits.push(part);
  /* Fires at a place given from the target's feet: metres in front of them, to their right, and up. */
  const at = (front, right, up) => {
    hits.length = 0;
    const X = target.x + right, Y = target.y + up, Z = target.z + front, dx = X - me.x, dy = Y - s.eyeY(me), dz = Z - me.z, d = Math.hypot(dx, dy, dz);
    s.bullet(me, W[gun], me.x, s.eyeY(me), me.z, { x: dx / d, y: dy / d, z: dz / d });
    return hits[0];
  };
  return { s, me, target, run, at };
}

/* How many of these clicks, given in seconds, become shots. */
function shots(gun, times) {
  const { s, me, run } = range(gun);
  let was = 0;
  for (const t of times) {
    run(t - was - 0.03);
    me.cmd.fire = 1;
    run(0.03);
    me.cmd.fire = 0;
    was = t;
  }
  run(1);
  return s.ev.filter(e => e.t === 'shot' && e.p === me).length;
}

test('a click that comes a moment before the gun is ready still becomes a shot', () => {
  assert.equal(60 / W.wick.rpm, 0.15);
  assert.equal(shots('wick', [0.1, 0.2]), 2);
  assert.equal(shots('wick', [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]), 5, 'but nobody fires faster than the gun can');
  assert.equal(shots('hob', [0.1, 0.17]), 1, 'and a click that was much too early is forgotten');
});

test('a shot hits whoever was on the screen at the click', () => {
  const { me, at } = range('heron', { vx: 5 }); // walking to the right, 8 cm in a step
  const old = -5 * 5 * DT; // where a picture shows them that is five steps old
  me.cmd.late = 0;
  assert.equal(at(0, old, 1.2), undefined);
  me.cmd.late = 5;
  assert.equal(at(0, old, 1.2), 'chest');
  assert.equal(at(0, 0, 1.2), 'chest', 'and where they are by now');
  assert.equal(at(0, old * 2, 1.2), undefined, 'but not where they were long before');
  assert.equal(at(0, 0.3, 1.2), undefined, 'and not where they never were');
  assert.equal(at(0, old, 1.67), 'head');
  me.vx = 5; // walking along: on the screen, the target stood still
  assert.equal(at(0, old, 1.2), undefined);
  me.vx = 0;
  me.human = false;
  assert.equal(at(0, old, 1.2), undefined, 'bots do not look at a screen');
});

test('arms and legs count, wherever they are', () => {
  const { me, target, at } = range('heron');
  assert.equal(at(0.35, 0, 1.67), 'head');
  assert.equal(at(0, 0, 1.2), 'chest');
  assert.equal(at(0, 0, 1), 'gut');
  assert.equal(at(0, -0.1, 0.4), 'leg');
  assert.equal(at(0, -0.29, 1.2), 'arm', 'an elbow');
  me.human = false;
  assert.equal(at(0, -0.29, 1.2), undefined, 'which bots have to miss: they hit often enough');
  me.human = true;

  // Running to the side: the feet are far apart at one time and together at another.
  Object.assign(target, { vx: 5.5 });
  const feet = [0, 0.25, 0.5, 0.75].map(gait => {
    target.gait = gait;
    return [-0.36, -0.18, 0, 0.18, 0.36].filter(x => at(0, x, 0.12) === 'leg');
  });
  assert.ok(feet.some(L => L.includes(-0.36) || L.includes(0.36)) && feet.every(L => L.length && L.length < 5), JSON.stringify(feet));

  Object.assign(target, { vx: 0, duck: 1 });
  assert.equal(at(0, 0, 1.24), 'head');
  assert.equal(at(0, 0, 1.67), undefined, 'nobody is hit above a head that is down');
});
