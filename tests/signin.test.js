/* Signing in and out over HTTP, as a browser does it. */
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const http = require('node:http');
const { test } = require('node:test');
const { startApp } = require('./helpers.js');

const APP = { client: 'the-client', secret: 'the-secret' };
const PICTURE = 'https://lh3.googleusercontent.com/a/photo=s96-c';

/* Stands in for Potato, by the rules in https://potato.coditas.org/docs/auth. person is who signs in there. */
async function startPotato(t) {
  const codes = new Map(), potato = { asked: 0, broken: false, person: { sub: 'uuid-1', name: 'Asha Rao', email: 'asha.rao@example.com', picture: PICTURE, email_verified: true } };
  const server = http.createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://x'), q = Object.fromEntries(searchParams);
    const say = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (pathname === '/auth') {
      assert.deepEqual([q.response_type, q.client_id, q.code_challenge_method, q.scope], ['code', APP.client, 'S256', 'openid profile email']);
      const code = crypto.randomUUID();
      codes.set(code, q);
      res.writeHead(302, { Location: `${q.redirect_uri}?${new URLSearchParams({ code, state: q.state })}` });
      return res.end();
    }
    potato.asked++;
    if (potato.broken) return say(500, { message: 'We are out of potatoes' });
    if (pathname === '/auth/token') {
      let text = '';
      for await (const part of req) text += part;
      const b = JSON.parse(text), started = codes.get(b.code);
      codes.delete(b.code); // a code works once
      const right = started && b.grant_type === 'authorization_code' && b.client_id === APP.client && b.client_secret === APP.secret
        && b.redirect_uri === started.redirect_uri && crypto.createHash('sha256').update(b.code_verifier).digest('base64url') === started.code_challenge;
      return right ? say(200, { access_token: 'the-token', token_type: 'Bearer', expires_in: 604800 }) : say(400, { error: 'invalid_grant' });
    }
    return req.headers.authorization === 'Bearer the-token' ? say(200, potato.person) : say(401, {});
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  return Object.assign(potato, { url: `http://127.0.0.1:${server.address().port}` });
}

/* A browser: keeps cookies and goes where it is sent, one step at a time. */
function browser(at) {
  const jar = new Map();
  const go = async (to, headers = {}) => {
    const r = await fetch(new URL(to, `http://${at}`), { redirect: 'manual', headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers } });
    const lines = r.headers.getSetCookie();
    for (const line of lines) {
      const [name, value] = line.split(';')[0].split('=');
      if (value) jar.set(name, value); else jar.delete(name);
    }
    return { status: r.status, to: r.headers.get('location'), lines, body: r.status === 200 ? await r.json() : null };
  };
  /* Signs in up to the point where Potato sends us back; gives that address. */
  const leave = async (room = '') => (await go((await go(`/auth/login${room && `?room=${room}`}`)).to)).to;
  return { jar, go, leave, me: async () => (await go('/api/me')).body.me };
}
const quiet = t => t.mock.method(console, 'error', () => {});

test('signing in with Potato', async t => {
  const potato = await startPotato(t), { at } = await startApp(t, { potato: { ...APP, url: potato.url } });

  await t.test('leads back into the room, and says no more about a person than needed', async () => {
    const b = browser(at);
    assert.equal(await b.me(), null);
    const back = await b.leave('ABC234');
    assert.ok(back.startsWith(`http://${at}/auth/callback?code=`), back);
    assert.equal(b.jar.has('fuseline'), false, 'nobody is signed in half way');
    const r = await b.go(back);
    assert.deepEqual([r.status, r.to], [302, '/?signin=done&room=ABC234']);
    assert.deepEqual([...b.jar.keys()], ['fuseline'], 'the trip is over');
    const me = await b.me();
    assert.deepEqual([me.name, me.photo, Object.keys(me).sort()], ['Asha R', PICTURE, ['id', 'kept', 'look', 'name', 'photo']]);
    const kept = Buffer.from(b.jar.get('fuseline').split('.')[0], 'base64url').toString();
    assert.ok(!/@|uuid-1|Rao|token/.test(kept), kept);
  });
  await t.test('without a room, and with something else in its place', async () => {
    for (const room of ['', 'ABC', '%2F%2Fevil.example', 'ABC234%0D%0AX:1']) {
      const b = browser(at);
      assert.equal((await b.go(await b.leave(room))).to, '/?signin=done', room);
    }
  });
  await t.test('the same person is the same player, another person is not', async () => {
    const [one, two, three] = [browser(at), browser(at), browser(at)];
    for (const b of [one, two]) await b.go(await b.leave());
    potato.person = { ...potato.person, sub: 'uuid-2' };
    await three.go(await three.leave());
    assert.equal((await one.me()).id, (await two.me()).id);
    assert.notEqual((await one.me()).id, (await three.me()).id);
  });
  await t.test('names and pictures are safe to show', async () => {
    const as = async change => {
      const b = browser(at);
      potato.person = { sub: 'uuid-3', name: 'Bo Li', picture: PICTURE, ...change };
      await b.go(await b.leave());
      return b.me();
    };
    assert.equal((await as({ name: '\u202Eevil\u0000\n name' })).name, 'evil n');
    assert.equal((await as({ name: `${'A'.repeat(90)} B` })).name, 'A'.repeat(16));
    assert.equal((await as({ name: 'Cher' })).name, 'Cher');
    for (const name of ['  ', undefined]) assert.equal((await as({ name })).name, 'Player');
    for (const picture of ['http://lh3.googleusercontent.com/a', 'https://evil.example/x.png', 'javascript:alert(1)', undefined,
      'https://googleusercontent.com.evil.example/x']) assert.equal((await as({ picture })).photo, '');
  });
  await t.test('returns that must not be believed', async t => {
    quiet(t);
    const fails = async (b, to, where = '/?signin=failed') => {
      const r = await b.go(to);
      assert.deepEqual([r.status, r.to, b.jar.has('fuseline')], [302, where, false]);
    };
    const b = browser(at), other = browser(at), asked = potato.asked;
    const back = await b.leave('ABC234'), theirs = await other.leave();
    await fails(browser(at), back);                                          // in a browser that never left
    await fails(b, theirs, '/?signin=failed&room=ABC234');                   // someone else's
    assert.equal(b.jar.size, 0);
    await fails(b, back);                                                    // the trip is over by now
    const c = browser(at);
    await c.leave();
    await fails(c, `/auth/callback?error=access_denied&state=${JSON.parse(Buffer.from(c.jar.get('fuseline_trip').split('.')[0], 'base64url')).state}`);
    for (const to of ['/auth/callback', '/auth/callback?code=x&state=undefined', '/auth/callback?code=x&state=']) await fails(browser(at), to);
    assert.equal(potato.asked, asked, 'Potato is not bothered with any of these');
    const d = browser(at), twice = await d.leave(), trip = d.jar.get('fuseline_trip');
    await d.go(twice);
    d.jar.clear();
    d.jar.set('fuseline_trip', trip);
    await fails(d, twice);                                                   // a code works once
  });
  await t.test('Potato is not well', async t => {
    const log = quiet(t), b = browser(at);
    potato.broken = true;
    assert.equal((await b.go(await b.leave())).to, '/?signin=failed');
    potato.broken = false;
    assert.match(log.mock.calls[0].arguments.join(' '), /500 to \/auth\/token We are out of potatoes/);
    assert.ok(!log.mock.calls.flatMap(c => c.arguments).join().includes(APP.secret));
  });
});

test('behind the lab\'s address', async t => {
  const potato = await startPotato(t), { at } = await startApp(t, { potato: { ...APP, url: potato.url }, origin: 'https://csgo.coditas.net' });
  const r = await browser(at).go('/auth/login', { host: 'elsewhere.example' });
  assert.equal(new URL(r.to).searchParams.get('redirect_uri'), 'https://csgo.coditas.net/auth/callback');
  assert.match(r.lines[0], /; Secure$/);
});

test('without Potato, on a developer\'s machine, a name is enough', async t => {
  const { at } = await startApp(t);
  const ask = async (path, body, headers = {}) => {
    const r = await fetch(`http://${at}/api/${path}`, body === undefined ? { headers } : {
      method: 'POST', body, headers: { Origin: `http://${at}`, 'Content-Type': 'application/json', ...headers },
    });
    return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0], ...await r.json() };
  };

  const before = await ask('me');
  assert.deepEqual([before.online, before.guests, before.me], [false, true, null]);
  const good = await ask('signin', '{"guest":" Asha R "}');
  assert.equal(good.status, 200);
  assert.equal(good.me.name, 'Asha R');
  assert.deepEqual((await ask('me', undefined, { cookie: good.cookie })).me, good.me);
  assert.equal((await ask('signout', '{}')).cookie, 'fuseline=');
  for (const to of ['/auth/login', '/auth/callback?code=x&state=y', '/auth/']) assert.equal((await browser(at).go(to)).to, '/', to);

  await t.test('no name', async () => {
    for (const body of ['{"guest":""}', '{"guest":"   "}', '{}']) {
      const r = await ask('signin', body);
      assert.deepEqual([r.status, r.why, r.cookie], [401, 'Please type a name first.', '']);
    }
  });
  await t.test('nonsense, and requests from other pages', async () => {
    for (const [body, headers] of [['{', {}], ['', {}], ['null', {}], ['{"guest":"Bo"}', { Origin: 'https://evil.example' }],
      ['{"guest":"Bo"}', { 'Content-Type': 'text/plain' }], [`{"guest":"${'x'.repeat(20000)}"}`, {}]]) {
      const r = await ask('signin', body, headers);
      assert.deepEqual([r.status, r.cookie], [400, ''], body.slice(0, 20));
    }
  });
});
