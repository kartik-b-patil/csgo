/* Rooms over real connections: who may come in, who sits where, what the host can do, what happens when a line drops, and
   who gets to read what someone writes. */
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

/* People in a new room, in this order: seats 0, 5, 1, 6 and so on. */
async function gather(person, names, set) {
  const people = [];
  for (const name of names) {
    const p = await person(name);
    await p.ask(people.length ? { t: 'join', code: people[0].room.code } : { t: 'create' }, isRoom(() => true));
    if (!people.length) await p.ask({ t: 'set', set }, isRoom(() => true));
    people.push(p);
  }
  return people;
}
/* The match begins, and everyone has loaded the map. */
async function begin(people) {
  people[0].say({ t: 'start' });
  const begun = await Promise.all(people.map(p => p.hears('begin')));
  for (const p of people) p.say({ t: 'ready' });
  await Promise.all(people.map(p => p.wait(isRoom(m => m.match === 'on'))));
  return begun;
}

test('without bots it takes someone on each side, to begin and to go on', async t => {
  const { app, person } = await startApp(t);
  const [a] = await gather(person, ['Asha'], { skill: -1 });
  const { code } = a.room, room = app.lobby.rooms.get(code);
  assert.equal(a.room.set.skill, -1);
  a.say({ t: 'start' });
  await sleep(60);
  assert.equal(a.room.match, '', 'nobody to play against');

  const b = await person('Bo');
  await b.ask({ t: 'join', code }, isRoom(() => true));
  await b.ask({ t: 'sit', seat: 3 }, isRoom(m => seatOf(m, b) === 3));
  a.say({ t: 'start' });
  await sleep(60);
  assert.equal(a.room.match, '', 'two people on the same side');
  a.say({ t: 'set', set: { mode: 'ffa' } });
  await b.ask({ t: 'sit', seat: 5 }, isRoom(m => seatOf(m, b) === 5));
  a.say({ t: 'set', set: { mode: 'sabotage' } });

  const [{ o }] = await begin([a, b]);
  assert.equal(o.bots, false);
  assert.deepEqual(room.match.here.map(p => p.name), ['Asha', 'Bo']);
  assert.ok(room.match.players.every(p => !p.bot));

  const c = await person('Chen');
  await c.ask({ t: 'join', code }, m => m.t === 'begin');
  assert.equal(room.match.here.length, 3);
  a.heard.length = 0;
  c.say({ t: 'leave' });
  await a.wait(isRoom(m => m.seats.filter(Boolean).length === 2));
  assert.equal(a.room.match, 'on');
  assert.deepEqual(room.match.here.map(p => p.name), ['Asha', 'Bo']);
  b.say({ t: 'leave' });
  assert.match((await a.hears('end')).why, /nobody left to play against/);
  await a.wait(isRoom(m => m.match === ''));
});

test('only the own squad gets to read what someone writes', async t => {
  const { person } = await startApp(t);
  const people = await gather(person, ['Asha', 'Bo', 'Chen', 'Dana'], { mode: 'sabotage', skill: -1 });
  const [a, b, c, d] = people, lines = p => p.heard.filter(m => m.t === 'chat');
  assert.deepEqual(people.map(p => seatOf(d.room, p)), [0, 5, 1, 6]);
  a.say({ t: 'chat', text: 'before the match' });
  await begin(people);

  a.say({ t: 'chat', text: 'they go to B' });
  b.say({ t: 'chat', text: 'they saw us' });
  assert.deepEqual(await c.hears('chat'), { t: 'chat', seat: 0, text: 'they go to B' });
  assert.deepEqual(await d.hears('chat'), { t: 'chat', seat: 5, text: 'they saw us' });
  await sleep(60);
  assert.deepEqual(people.map(p => lines(p).map(m => m.seat)), [[0], [5], [0], [5]]);

  // What goes on is one clean line; what is no text goes nowhere.
  c.heard.length = 0;
  for (const text of [7, null, undefined, {}, ['x'], '', ' \n ', '\u202e\u0000', '\u200d']) c.say({ t: 'chat', text });
  c.say({ t: 'chat', text: '  two\nlines,\tand \u202eback\u0007wards  ' });
  c.say({ t: 'chat', text: 'नमस्ते 👨‍👩‍👧' });
  c.say({ t: 'chat', text: '🙂'.repeat(500) });
  await c.wait(m => m.t === 'chat' && m.text.startsWith('🙂'));
  assert.deepEqual(lines(c).map(m => m.text), ['two lines, and back wards', 'नमस्ते 👨‍👩‍👧', '🙂'.repeat(120)]);

  // Five at once, then one a second.
  d.heard.length = 0;
  for (let i = 1; i < 9; i++) d.say({ t: 'chat', text: `${i}` });
  await sleep(100);
  assert.deepEqual(lines(d).map(m => m.text), ['1', '2', '3', '4', '5']);
  await sleep(1000);
  d.say({ t: 'chat', text: 'later' });
  await d.wait(m => m.text === 'later');
});

test('where everyone is for themselves, everyone reads it', async t => {
  const { person } = await startApp(t);
  const people = await gather(person, ['Asha', 'Bo'], { mode: 'ffa' });
  await begin(people);
  people[0].say({ t: 'chat', text: 'hello' });
  assert.equal((await people[1].hears('chat')).text, 'hello');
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
