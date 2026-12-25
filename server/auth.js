/* Who is playing.

   People sign in with Potato, Coditas' login service (https://potato.coditas.org/docs/auth), which asks Google who
   they are. Potato sends them back with a code, the server uses it to ask Potato for their name and picture, and hands
   the browser a signed cookie. The name and the picture travel inside that cookie, and the server does not keep them.
   What it does keep is the character someone makes: see people.js. */
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PERSON = { name: 'fuseline', path: '/', seconds: 30 * 86400 };          // the cookie that says who someone is
const TRIP = { name: 'fuseline_trip', path: '/auth', seconds: 10 * 60 };      // on the way to Potato and back
const PATIENCE = 10_000;                                                      // milliseconds to wait for Potato

/* The key that signs our cookies. With a folder that survives a deploy, people stay signed in across deploys. */
function cookieKey(dir) {
  if (!dir) return crypto.randomBytes(32);
  const file = path.join(dir, 'cookie.key');
  try {
    const kept = fs.readFileSync(file);
    if (kept.length === 32) return kept;
  } catch { /* the first start */ }
  const key = crypto.randomBytes(32);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, key, { mode: 0o600 });
  } catch (e) {
    console.warn(`People will have to sign in again after a restart: ${e.message}`);
  }
  return key;
}

/* A name fit to show to others: no control or direction characters, not too long. */
const tidy = (text, most = 18) => [...String(text || '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()]
  .slice(0, most).join('').trim();
/* First name and the first letter of the last name. */
function shortName(full) {
  const [first, ...more] = tidy(full, 80).split(' ');
  return tidy(`${tidy(first, 16)} ${tidy(more.at(-1), 1)}`) || 'Player';
}
const picture = url => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.googleusercontent.com') && u.href.length < 500 ? u.href : '';
  } catch { return ''; }
};

/* potato: { client, secret } from the app's page in Potato, or null. guests: let people in with only a name, for
   trying things on your own machine. dir: where the cookie key is kept. */
function createAuth({ potato = null, guests = false, dir = null } = {}) {
  const { url = 'https://potato.coditas.org', client, secret } = potato || {};
  const key = cookieKey(dir);
  const sign = text => crypto.createHmac('sha256', key).update(text).digest('base64url');
  const idFor = who => sign(`id ${who}`).slice(0, 16); // tells people apart without passing on who they are elsewhere

  /* ---------- cookies ---------- */

  /* A value the browser keeps for us, with an end date. The signature says what it is for, so one kind of cookie
     cannot be passed off as another. */
  function seal(kind, value) {
    const text = Buffer.from(JSON.stringify({ ...value, until: Date.now() + kind.seconds * 1000 })).toString('base64url');
    return `${text}.${sign(`${kind.name} ${text}`)}`;
  }
  function open(kind, req) {
    const found = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${kind.name}=`));
    const [text, mark] = found ? found.slice(kind.name.length + 1).split('.') : [];
    if (!text || !mark) return null;
    const a = Buffer.from(mark), b = Buffer.from(sign(`${kind.name} ${text}`));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const { until, ...value } = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    return until > Date.now() ? value : null;
  }
  /* The Set-Cookie line that stores a value, or, without one, removes it. */
  const cookie = (kind, value, secure) => `${kind.name}=${value ? seal(kind, value) : ''}; Path=${kind.path}; HttpOnly; SameSite=Lax`
    + `; Max-Age=${value ? kind.seconds : 0}${secure ? '; Secure' : ''}`;

  /* ---------- signing in with Potato ---------- */

  /* Where to send the browser, and what to keep in the trip cookie until it is back. */
  function start(callback, extra = {}) {
    const state = crypto.randomBytes(16).toString('base64url'), verifier = crypto.randomBytes(32).toString('base64url');
    const to = `${url}/auth?${new URLSearchParams({
      response_type: 'code', client_id: client, redirect_uri: callback, scope: 'openid profile email', state,
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    })}`;
    return { to, trip: { ...extra, state, verifier } };
  }
  /* The person is back. Gives who they are, or fails with the reason. The answers come straight from Potato over
     https, so they need no further proof. The tokens are used once and forgotten. */
  async function finish(callback, trip, answer) {
    if (!trip || answer.get('state') !== trip.state) throw new Error('it did not start in this browser, or took too long');
    const code = answer.get('code');
    if (!code) throw new Error(`Potato said ${tidy(answer.get('error_description') || answer.get('error'), 200)}`);
    const got = await ask('/auth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'authorization_code', code, redirect_uri: callback, client_id: client,
        client_secret: secret, code_verifier: trip.verifier }) });
    const who = await ask('/auth/userinfo', { headers: { Authorization: `Bearer ${got.access_token}` } });
    if (!who.sub) throw new Error('Potato did not say who it is');
    return { id: idFor(`potato ${who.sub}`), name: shortName(who.name), photo: picture(who.picture) };
  }
  async function ask(where, options) {
    const r = await fetch(url + where, { signal: AbortSignal.timeout(PATIENCE), ...options });
    const got = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Potato answered ${r.status} to ${where} ${tidy(got.error_description || got.message || got.error, 200)}`);
    return got;
  }

  const fromGuest = name => (guests && tidy(name) ? { id: idFor(`guest ${tidy(name)}`), name: tidy(name), photo: '' } : null);

  return { online: !!potato, guests, start, finish, fromGuest, cookie, read: req => open(PERSON, req), trip: req => open(TRIP, req) };
}

module.exports = { createAuth, PERSON, TRIP };
