/* A server on a free port, and people who talk to it like a browser does. */
'use strict';
const { once } = require('node:events');
const { WebSocket } = require('ws');
const { createApp } = require('../server/app.js');
const { createAuth, PERSON } = require('../server/auth.js');

async function startApp(t, { potato, ...options } = {}) {
  const auth = createAuth({ guests: true, potato });
  const app = createApp({ auth, ...options });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const at = `127.0.0.1:${app.server.address().port}`;
  t.after(() => { app.lobby.close(); app.server.close(); app.server.closeAllConnections(); });

  const cookieOf = name => auth.cookie(PERSON, auth.fromGuest(name)).split(';')[0];
  /* Opens a connection. The person collects what they hear; wait(f) gives the first message, old or new, that fits. */
  async function person(name) {
    const ws = new WebSocket(`ws://${at}/ws`, { origin: `http://${at}`, headers: { cookie: cookieOf(name) } });
    const p = { name, ws, heard: [], updates: [], waiting: [], room: null, onUpdate: null };
    ws.on('message', (data, binary) => {
      if (binary) { p.updates.push(data); if (p.onUpdate) p.onUpdate(data); return; }
      const m = JSON.parse(data);
      p.heard.push(m);
      if (m.t === 'room') p.room = m;
      for (const w of [...p.waiting]) if (w.f(m)) { p.waiting.splice(p.waiting.indexOf(w), 1); w.done(m); }
    });
    p.say = m => ws.send(Buffer.isBuffer(m) || m instanceof Uint8Array ? m : JSON.stringify(m));
    p.wait = (f, ms = 8000) => new Promise((done, fail) => {
      const old = p.heard.find(f);
      if (old) return done(old);
      const w = { f, done: m => { clearTimeout(timer); done(m); } };
      const timer = setTimeout(() => fail(new Error(`${name} waited for ${f} and heard ${JSON.stringify(p.heard).slice(-600)}`)), ms);
      p.waiting.push(w);
    });
    p.hears = (type, ms) => p.wait(m => m.t === type, ms);
    /* Forget what was heard, ask for something, and wait for the answer. */
    p.ask = (m, f, ms) => { p.heard.length = 0; p.say(m); return p.wait(f, ms); };
    p.closed = new Promise(done => ws.on('close', done));
    await once(ws, 'open');
    p.me = (await p.hears('hello')).me;
    return p;
  }
  return { app, at, auth, cookieOf, person };
}
const seatOf = (room, p) => room.seats.findIndex(s => s && s.id === p.me.id);
const isRoom = f => m => m.t === 'room' && f(m);
const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports = { startApp, seatOf, isRoom, sleep };
