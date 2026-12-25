/* The browser's side of the line (js/net.js), on a page that freezes while it loads. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const FL = require('../server/engine.js');

vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../js/net.js'), 'utf8'), { filename: 'net.js' });

/* A page's own clock does not keep Node running. */
function net(t) {
  const every = setInterval;
  t.mock.method(globalThis, 'setInterval', (...a) => every(...a).unref());
  return new FL.Net();
}

/* A server that answers with this, after 50 ms, or never. */
const server = answer => (to, { signal }) => new Promise((done, fail) => {
  signal.onabort = () => fail(signal.reason);
  // As in a browser: after a freeze the page gets to its overdue timers first, and to the answer only then.
  if (answer) setTimeout(() => setImmediate(done, Response.json(answer)), 50);
});

test('an answer that came during a freeze still counts', async t => {
  t.mock.method(globalThis, 'fetch', server({ online: true, version: '1' }));
  const n = net(t), asked = n.check(), end = performance.now() + 5500;
  while (performance.now() < end) { /* frozen for longer than the page waits for a silent server */ }
  assert.equal(await asked, true);
  assert.equal(n.offered, true);
});

test('a silent server is given up after five seconds', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.mock.method(globalThis, 'fetch', server(null));
  const asked = new FL.Net().check();
  t.mock.timers.tick(4900);
  assert.equal(await Promise.race([asked, 'still waiting']), 'still waiting');
  t.mock.timers.tick(200);
  assert.equal(await asked, false);
});

test('a freeze does not end a good line, silence does', t => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const n = net(t), asked = [];
  Object.assign(n, { up: true, heard: now - 100, ws: { send: m => asked.push(m), close() {} } });
  n.beat();
  now += 12_000;
  n.beat();
  assert.ok(n.ws, 'the answer may be waiting behind the freeze');
  n.got(JSON.stringify({ t: 'pong', at: 1000 }));
  now += 100;
  n.beat();
  assert.equal(asked.length, 2, 'and then it goes on as before');
  for (let i = 0; i < 4; i++) { now += 2000; n.beat(); }
  assert.equal(n.ws, null, 'four beats without a word');
});
