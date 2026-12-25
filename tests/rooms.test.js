/* Rooms over real connections: who may come in, who sits where, what the host can do, and what happens when a line drops. */
'use strict';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { WebSocket } = require('ws');
const { startApp, seatOf, isRoom, sleep } = require('./helpers.js');

test('only signed-in people on our own page get a connection', async t => {
  const { at, cookieOf } = await startApp(t);
  const refused = async (path, headers) => {
    const ws = new WebSocket(`ws://${at}${path}`, { headers });
    const [e] = await once(ws, 'error');
    return e.message;
  };
  const origin = `http://${at}`, cookie = cookieOf('Asha');
  assert.match(await refused('/ws', { origin }), /401/);
  assert.match(await refused('/ws', { origin, cookie: 'fuseline=made.up' }), /401/);
  assert.match(await refused('/ws', { origin: 'https://evil.example', cookie }), /401/);
  assert.match(await refused('/ws', { cookie }), /401/);
  assert.match(await refused('/other', { origin, cookie }), /401/);
});

test('a room, its link, and seats that fill evenly', async t => {
  const { person } = await startApp(t);
  const a = await person('Asha');
  const room = await a.ask({ t: 'create' }, isRoom(() => true));
  assert.match(room.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(room.host, a.me.id);
  assert.equal(room.match, '');
  const people = [a];
  for (const name of ['Bo', 'Chen', 'Dana', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Jun']) {
    const p = await person(name);
    await p.ask({ t: 'join', code: room.code.toLowerCase() }, isRoom(() => true));
    people.push(p);
    const left = p.room.seats.slice(0, 5).filter(Boolean).length, right = p.room.seats.slice(5).filter(Boolean).length;
    assert.ok(Math.abs(left - right) <= 1, `${left} against ${right}`);
  }
  await a.wait(isRoom(m => m.seats.every(Boolean)));
  const k = await person('Kai');
  assert.match((await k.ask({ t: 'join', code: room.code }, m => m.t === 'gone')).why, /full/);
  assert.match((await k.ask({ t: 'join', code: 'NOROOM' }, m => m.t === 'gone')).why, /does not exist/);

  await people[9].ask({ t: 'leave' }, () => true, 200).catch(() => {});
  await a.wait(isRoom(m => m.seats.filter(Boolean).length === 9));
  const free = a.room.seats.indexOf(null), was = seatOf(a.room, people[1]);
  const moved = await people[1].ask({ t: 'sit', seat: free }, isRoom(m => seatOf(m, people[1]) === free));
  assert.equal(moved.seats[was], null);
  people[1].say({ t: 'sit', seat: seatOf(moved, a) }); // taken
  people[1].say({ t: 'sit', seat: 99 });
  people[1].say({ t: 'sit', seat: '1' });
  await sleep(60);
  assert.equal(seatOf(people[1].room, people[1]), free);
});

test('the host decides', async t => {
  const { person } = await startApp(t);
  const a = await person('Asha'), b = await person('Bo');
  const { code } = await a.ask({ t: 'create' }, isRoom(() => true));
  await b.ask({ t: 'join', code }, isRoom(() => true));
  for (const m of [{ t: 'set', set: { skill: 3 } }, { t: 'start' }, { t: 'kick', id: a.me.id }]) b.say(m);
  await sleep(60);
  assert.equal(a.room.set.skill, 1);
  assert.equal(a.room.match, '');
  assert.ok(seatOf(a.room, a) >= 0);

  let r = await a.ask({ t: 'set', set: { mode: 'extraction', skill: 2, len: 2, ff: true } }, isRoom(() => true));
  assert.deepEqual(r.set, { mode: 'extraction', map: 'coldstore', skill: 2, len: 2, ff: true });
  r = await a.ask({ t: 'set', set: { mode: 'range', map: 'stepwell', skill: 9, len: 'x', ff: 1 } }, isRoom(() => true));
  assert.deepEqual(r.set, { mode: 'extraction', map: 'coldstore', skill: 2, len: 2, ff: true }, 'nonsense changes nothing');

  a.say({ t: 'kick', id: b.me.id });
  assert.match((await b.hears('gone')).why, /host removed you/);
  assert.match((await b.ask({ t: 'join', code }, m => m.t === 'gone')).why, /host removed you/);
});

test('when the host leaves, someone else becomes the host; the last one out closes the room', async t => {
  const { app, person } = await startApp(t);
  const a = await person('Asha'), b = await person('Bo');
  const { code } = await a.ask({ t: 'create' }, isRoom(() => true));
  await b.ask({ t: 'join', code }, isRoom(() => true));
  a.say({ t: 'leave' });
  await b.wait(isRoom(m => m.host === b.me.id && m.seats.filter(Boolean).length === 1));
  b.say({ t: 'leave' });
  await sleep(60);
  assert.equal(app.lobby.rooms.size, 0);
});

test('a dropped line keeps the seat for a while', async t => {
  const { app, person } = await startApp(t, { keep: 250 });
  const a = await person('Asha'), b = await person('Bo');
  const { code } = await a.ask({ t: 'create' }, isRoom(() => true));
  await b.ask({ t: 'join', code }, isRoom(() => true));
  const seat = seatOf(b.room, b);
  b.ws.terminate();
  await a.wait(isRoom(m => m.seats[seat] && !m.seats[seat].on));
  const again = await person('Bo');
  assert.equal((await again.hears('hello')).room, code);
  await again.ask({ t: 'join', code }, isRoom(m => m.seats[seat].on));
  assert.equal(seatOf(again.room, again), seat);
  await sleep(320);
  assert.ok(a.room.seats[seat], 'coming back in time stops the clock');
  a.heard.length = 0;
  again.ws.terminate();
  await a.wait(isRoom(m => !m.seats[seat]));
  assert.equal(app.lobby.rooms.size, 1);
});

test('one page for each person: the newest wins, and keeps the seat', async t => {
  const { person } = await startApp(t);
  const a = await person('Asha');
  const { code } = await a.ask({ t: 'create' }, isRoom(() => true));
  const b = await person('Asha');
  assert.equal((await a.hears('gone')).elsewhere, true);
  await a.closed;
  const room = await b.ask({ t: 'join', code }, isRoom(() => true));
  assert.equal(room.seats.filter(Boolean).length, 1);
  assert.equal(room.host, b.me.id);
});

test('noise on the line does not hurt the server', async t => {
  const { person } = await startApp(t);
  const junk = [Buffer.from([1, 200, 1, 2, 3]), Buffer.alloc(0), Buffer.from([9]), '{"t":', 'null', '{"t":"constructor"}', '{"t":"__proto__"}', '[]', '7'];
  const loader = await person('Asha');
  await loader.ask({ t: 'create' }, isRoom(() => true));
  for (const [i, message] of junk.entries()) {
    const p = await person(`Noise ${i}`);
    p.ws.send(message);
  }
  const big = await person('Big'), fast = await person('Fast');
  big.ws.on('error', () => {});
  big.ws.send(Buffer.alloc(20000));
  await big.closed;
  for (let i = 0; i < 400; i++) fast.ws.send('{"t":"ping","at":1}');
  await fast.closed;
  const at = Date.now();
  assert.equal((await loader.ask({ t: 'ping', at }, m => m.t === 'pong')).at, at);
});
