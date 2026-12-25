/* Our own cookies: who made them, what they are for, and how long they last. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createAuth, PERSON, TRIP } = require('../server/auth.js');

const ME = { id: 'x', name: 'Asha R', photo: '' };
const valueOf = line => line.split(';')[0].split('=')[1];
const asking = value => ({ headers: { cookie: `other=1; fuseline=${value}` } });

test('only a cookie we made is believed', () => {
  const a = createAuth(), value = valueOf(a.cookie(PERSON, ME));
  assert.deepEqual(a.read(asking(value)), ME);
  const [text, mark] = value.split('.');
  const forged = Buffer.from(JSON.stringify({ ...ME, name: 'Someone else', until: Date.now() + 1e9 })).toString('base64url');
  const bad = { 'other content': `${forged}.${mark}`, 'other signature': `${text}.${mark.slice(0, -2)}AA`, 'no signature': text, 'empty signature': `${text}.`,
    'nothing': '', 'a dot': '.', 'from another server': valueOf(createAuth().cookie(PERSON, ME)), 'for the trip to Potato': valueOf(a.cookie(TRIP, ME)) };
  for (const [name, v] of Object.entries(bad)) assert.equal(a.read(asking(v)), null, name);
  assert.equal(a.read({ headers: {} }), null);
});

test('cookies end, and scripts and other sites cannot read them', t => {
  const a = createAuth(), line = a.cookie(PERSON, ME, true);
  assert.match(line, /; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/);
  assert.match(a.cookie(TRIP, {}, false), /; Path=\/auth; HttpOnly; SameSite=Lax; Max-Age=600$/);
  assert.match(a.cookie(PERSON, null, false), /^fuseline=;.*Max-Age=0$/);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.mock.timers.tick(29 * 86400_000);
  assert.equal(a.read(asking(valueOf(line))).name, 'Asha R');
  t.mock.timers.tick(2 * 86400_000); // a browser that kept it for too long
  assert.equal(a.read(asking(valueOf(line))), null);
});

test('the cookie key survives a restart when there is a folder for it', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuseline-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const value = valueOf(createAuth({ dir }).cookie(PERSON, ME));
  assert.equal(createAuth({ dir }).read(asking(value)).name, 'Asha R');
  assert.equal(fs.statSync(path.join(dir, 'cookie.key')).mode & 0o777, 0o600);
});

test('guests are let in only when the server says so', () => {
  assert.equal(createAuth().fromGuest('Asha'), null);
  assert.equal(createAuth({ guests: true }).fromGuest(' Asha ').name, 'Asha');
  assert.equal(createAuth({ guests: true }).fromGuest('  '), null);
});
