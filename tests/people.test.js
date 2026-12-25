/* Characters: what is kept about someone, who gets to see it, and that it is really gone when they delete it. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { startApp, seatOf, isRoom } = require('./helpers.js');
const { createPeople } = require('../server/people.js');
const { FACE, Wire, someLook, tidyLook } = require('../server/engine.js');

const segment = (mark, ...bytes) => Buffer.from([0xff, mark, 0, bytes.length + 2, ...bytes]);
/* A JPEG as far as its outside goes, which is all the server looks at. */
const jpeg = ({ w = FACE.w, h = FACE.h, extra = [], picture = [1, 2, 3], after = [] } = {}) => Buffer.concat([
  Buffer.from([0xff, 0xd8]), segment(0xe0, 74, 70, 73, 70, 0), ...extra,
  segment(0xc0, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 34, 0, 2, 17, 1, 3, 17, 1),
  segment(0xda, 3, 1, 0, 2, 17, 3, 17, 0, 63, 0), Buffer.from([...picture, 0xff, 0xd9, ...after])]);
const LOOK = { body: 1, skin: '#8f5836', hair: 5, shade: 2, beard: 0, glasses: 1, cloth: 0 };
const sorted = look => Object.entries(look).sort().join();

/* Talks to the server as this person's browser does. */
function browser({ at, cookieOf }, name) {
  const cookie = name ? cookieOf(name) : '', url = to => `http://${at}${to}`;
  const get = to => fetch(url(to), { headers: { cookie } });
  const post = (body, headers = {}) => fetch(url('/api/character'), { method: 'POST', body: JSON.stringify(body),
    headers: { cookie, origin: `http://${at}`, 'content-type': 'application/json', ...headers } });
  return { get, post, me: async () => (await (await get('/api/me')).json()).me };
}

test('a character is kept with the person who made it', async t => {
  const app = await startApp(t), a = browser(app, 'Asha'), b = browser(app, 'Bo');
  const { id, look: before, kept } = await a.me();
  assert.deepEqual([before, kept], [someLook(id), false], 'before they make one they have a character too, and nothing is kept');
  const r = await a.post({ look: LOOK, photo: jpeg().toString('base64') });
  assert.equal(r.status, 200);
  const { look, kept: now } = await r.json();
  assert.equal(now, true);
  assert.match(look.photo, new RegExp(`^${id}/[0-9a-f]{16}$`));
  assert.equal(sorted({ ...look, photo: 0 }), sorted({ ...LOOK, photo: 0 }));
  assert.deepEqual([(await a.me()).look, (await a.me()).kept], [look, true]);
  assert.deepEqual([(await b.me()).look.photo, (await b.me()).kept], ['', false], 'nobody else has it');

  const photo = await b.get(`/api/photo/${look.photo}`);
  assert.deepEqual([photo.status, photo.headers.get('content-type')], [200, 'image/jpeg']);
  assert.match(photo.headers.get('cache-control'), /private/);
  assert.ok(Buffer.from(await photo.arrayBuffer()).equals(jpeg()));
  assert.equal((await browser(app).get(`/api/photo/${look.photo}`)).status, 404, 'only for people who are signed in');
  for (const wrong of [`${id}/0123456789abcdef`, `${(await b.me()).id}/${look.photo.split('/')[1]}`, `${id}/`, '../cookie.key']) {
    assert.equal((await b.get(`/api/photo/${wrong}`)).status === 200, false, wrong);
  }

  const other = await (await a.post({ look: { ...LOOK, hair: 1 } })).json();
  assert.deepEqual([other.look.hair, other.look.photo], [1, look.photo], 'the photo stays when only the hair changes');
  const none = await (await a.post({ look: LOOK, photo: null })).json();
  assert.equal(none.look.photo, '');
  assert.equal((await b.get(`/api/photo/${look.photo}`)).status, 404, 'a deleted photo is gone');

  await a.post({ look: LOOK, photo: jpeg().toString('base64') });
  assert.deepEqual(await (await a.post({ look: null })).json(), { look: someLook(id), kept: false }, 'back to the start');
  assert.equal((await b.get(`/api/photo/${look.photo}`)).status, 404);
});

test('what cannot be a character is not kept', async t => {
  const app = await startApp(t), a = browser(app, 'Asha'), { look } = await a.me();
  const nope = async (body, status = 400, headers) => {
    const r = await a.post(body, headers);
    assert.equal(r.status, status, JSON.stringify(body).slice(0, 80));
    assert.ok((await r.json()).why);
  };
  const nobody = await browser(app).post({ look: LOOK });
  assert.deepEqual([nobody.status, (await nobody.json()).me], [401, null]);
  await nope({ look: LOOK }, 400, { origin: 'https://evil.example' });
  for (const body of [null, 7, {}, { look: 'x' }, { look: LOOK, photo: 7 }, { look: LOOK, photo: ['x'] }]) await nope(body);
  for (const photo of [Buffer.from('<svg onload=alert(1)>'), jpeg({ w: 321 }), jpeg({ h: 4000 }), jpeg().subarray(0, 40),
    jpeg({ picture: Array(FACE.most).fill(7) }), Buffer.from([0xff, 0xd8, 0xff, 0xd9])]) {
    await nope({ look: LOOK, photo: photo.toString('base64') });
  }
  await nope({ look: LOOK, photo: 'A'.repeat(200000) });
  assert.deepEqual((await a.me()).look, look, 'nothing of it was kept');

  const odd = { body: 9, skin: 'red', hair: -1, shade: 1.5, beard: '1', glasses: null, name: 'x', photo: 'someone/else' };
  const kept = (await (await a.post({ look: odd })).json()).look;
  assert.equal(sorted(kept), sorted({ ...tidyLook({}), photo: '' }));
});

test('a photo is kept without what else the file says', async t => {
  const app = await startApp(t), a = browser(app, 'Asha');
  const place = segment(0xe1, ...Buffer.from('Exif taken at home')), note = segment(0xfe, ...Buffer.from('made by me'));
  const raw = jpeg({ extra: [place, note], after: [...Buffer.from('and more')] });
  const { look } = await (await a.post({ look: LOOK, photo: raw.toString('base64') })).json();
  const kept = Buffer.from(await (await a.get(`/api/photo/${look.photo}`)).arrayBuffer());
  assert.ok(kept.equals(jpeg()), kept.toString('latin1'));
});

test('characters survive a restart, and nothing is left after deleting one', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuseline-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const files = () => fs.readdirSync(path.join(dir, 'people')).sort();
  const id = 'abcdefghijklmnop', one = createPeople(dir);
  assert.ok(one.save(id, LOOK, jpeg()));
  const look = one.look(id), key = look.photo.split('/')[1], two = createPeople(dir);
  assert.deepEqual([two.look(id), two.has(id)], [look, true]);
  assert.ok(two.photo(id, key).equals(jpeg()));
  assert.deepEqual(files(), [`${id}.jpg`, `${id}.json`]);
  assert.ok(two.save(id, LOOK, null));
  assert.deepEqual(files(), [`${id}.json`], 'the photo is off the disk');
  assert.ok(two.save(id, LOOK, jpeg()));
  two.forget(id);
  assert.deepEqual([files(), two.has(id)], [[], false]);
  assert.deepEqual(createPeople(dir).look(id), someLook(id));
  fs.writeFileSync(path.join(dir, 'people', `${id}.json`), '{"body":');
  assert.deepEqual(createPeople(dir).look(id), someLook(id), 'a damaged file is as good as none');
});

test('everyone in the match sees it, also when it changes', async t => {
  const app = await startApp(t), a = await app.person('Asha'), b = await app.person('Bo');
  const mine = await (await browser(app, 'Asha').post({ look: LOOK })).json();
  await a.ask({ t: 'create' }, isRoom(() => true));
  await b.ask({ t: 'join', code: a.room.code }, isRoom(() => true));
  /* What the match says about who sits where, as Bo's browser gets it. */
  const told = [];
  b.onUpdate = data => {
    const r = new Wire.Reader(data);
    Wire.getWorld(r);
    Wire.getOwn(r);
    const more = r.rest();
    if (more && more.n) told.push(more.n);
  };
  const seat = seatOf(b.room, a), next = async f => {
    for (let i = 0; i < 100; i++) { if (told.some(f)) return told.find(f); await new Promise(done => setTimeout(done, 20)); }
    throw new Error(`not told: ${JSON.stringify(told.at(-1))}`);
  };
  for (const p of [a, b]) p.hears('begin').then(() => p.say({ t: 'ready' }));
  a.say({ t: 'start' });
  const first = await next(n => n[seat][0] === 'Asha');
  assert.deepEqual(first[seat][3], mine.look);
  assert.deepEqual(first[seatOf(b.room, b)][3], someLook(b.me.id));
  assert.ok(first.every(([, person, , look]) => !!person === !!look), 'bots have none');
  await browser(app, 'Asha').post({ look: { ...LOOK, glasses: 3 } });
  await next(n => n[seat][3].glasses === 3);

  b.heard.length = 0;
  a.ws.terminate();
  await b.wait(isRoom(m => !m.seats[seat].on));
  await browser(app, 'Asha').post({ look: { ...LOOK, hair: 2 } });
  const again = await app.person('Asha');
  await again.ask({ t: 'join', code: b.room.code }, isRoom(m => m.seats[seat].on));
  await next(n => n[seat][3].hair === 2); // changed while they were away
  again.say({ t: 'leave' });
  await next(n => n[seat][0] !== 'Asha' && n[seat][3] === null);
});
