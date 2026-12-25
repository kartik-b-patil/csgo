/* The web server: the game's own files, signing in and out, a health check, and the WebSocket for rooms.
   The repo's other files (README, lab.yml, this folder) are not published. */
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { PERSON, TRIP } = require('./auth.js');
const { createLobby } = require('./rooms.js');

const ROOT = path.join(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

// Files are read once at start and found by their exact address, so no request can reach anything else on the disk.
const files = new Map();
function add(name) {
  const full = path.join(ROOT, name);
  if (fs.statSync(full).isDirectory()) {
    for (const child of fs.readdirSync(full)) add(`${name}/${child}`);
    return;
  }
  const type = TYPES[path.extname(name)];
  if (!type) return;
  const body = fs.readFileSync(full);
  files.set(`/${name}`, { type, body, etag: `"${crypto.createHash('sha1').update(body).digest('hex')}"` });
}
['index.html', 'css', 'js'].forEach(add);
files.set('/', files.get('/index.html'));
/* Changes whenever a file does. An open page compares it to know that the game was updated under it. */
const version = crypto.createHash('sha1').update([...files.values()].map(f => f.etag).join()).digest('hex').slice(0, 10);
/* The page asks for its scripts and styles by version, so a new page never runs old ones. Checking with the server each time
   is not enough: Cloudflare, in front of the live game, tells browsers to keep those files for hours. */
const page = files.get('/index.html');
page.body = Buffer.from(page.body.toString().replace(/((?:src|href)="(?:js|css)\/[^"]+)"/g, `$1?v=${version}"`));
page.etag = `"${version}"`;

function send(req, res, status, type, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}
const json = (req, res, status, value, headers = {}) => send(req, res, status, 'application/json', JSON.stringify(value),
  { 'Cache-Control': 'no-store', ...headers });

async function readJson(req, most = 16384) {
  let text = '';
  for await (const part of req) {
    text += part;
    if (text.length > most) throw new Error('too long');
  }
  return JSON.parse(text);
}

/* auth: from auth.js. origin: the address people use, when it is known. The rest goes to rooms.js. */
function createApp({ auth, origin = '', ...rest }) {
  const home = origin && new URL(origin);
  /* A browser always says which page a request comes from. Only our own may sign people in or open a connection. */
  const sameSite = req => {
    try {
      const from = new URL(req.headers.origin).host;
      return from === req.headers.host || from === home.host;
    } catch { return false; }
  };
  const lobby = createLobby({ auth, version, sameSite, ...rest });

  const secure = req => home.protocol === 'https:' || req.headers['x-forwarded-proto'] === 'https';

  /* /auth/login sends the browser to Potato, and Potato sends it back to /auth/callback. The room someone was invited
     to travels along. Back on the page, js/lobby.js reads from the address what to do next. */
  async function login(req, res, pathname) {
    const callback = new URL('/auth/callback', home || `http://${req.headers.host}`).href; // has to be registered in Potato
    const asked = new URLSearchParams(req.url.split('?')[1]);
    const go = (to, ...cookies) => {
      res.writeHead(302, { Location: to, 'Set-Cookie': cookies, 'Cache-Control': 'no-store' });
      res.end();
    };
    if (!auth.online) return go('/');
    if (pathname === '/auth/login') {
      const [room = ''] = /^[A-Z0-9]{6}$/i.exec(asked.get('room')) || [], { to, trip } = auth.start(callback, { room });
      return go(to, auth.cookie(TRIP, trip, secure(req)));
    }
    if (pathname !== '/auth/callback') return go('/');
    const trip = auth.trip(req), done = auth.cookie(TRIP, null, secure(req));
    const me = await auth.finish(callback, trip, asked).catch(e => console.error('A sign-in failed:', e.message));
    const next = new URLSearchParams({ signin: me ? 'done' : 'failed', ...(trip && trip.room ? { room: trip.room } : {}) });
    return go(`/?${next}`, done, ...(me ? [auth.cookie(PERSON, me, secure(req))] : []));
  }

  async function api(req, res, pathname) {
    const unclear = () => json(req, res, 400, { why: 'This request was not understood.' });
    if (pathname === '/api/me' && req.method === 'GET') {
      return json(req, res, 200, { online: auth.online, guests: auth.guests, version, me: auth.read(req) });
    }
    if (req.method !== 'POST' || !sameSite(req) || !/^application\/json/.test(req.headers['content-type'] || '')) return unclear();
    if (pathname === '/api/signout') return json(req, res, 200, {}, { 'Set-Cookie': auth.cookie(PERSON, null, secure(req)) });
    if (pathname !== '/api/signin') return json(req, res, 404, {});
    const body = await readJson(req).catch(() => null);
    if (!body) return unclear();
    const me = auth.fromGuest(body.guest); // with only a name; everyone else signs in through /auth/login
    if (!me) return json(req, res, 401, { why: 'Please type a name first.' });
    return json(req, res, 200, { me }, { 'Set-Cookie': auth.cookie(PERSON, me, secure(req)) });
  }

  const server = http.createServer((req, res) => {
    const pathname = req.url.split('?')[0], file = files.get(pathname);
    const work = pathname.startsWith('/api/') ? api : pathname.startsWith('/auth/') && req.method === 'GET' ? login : null;
    if (work) {
      work(req, res, pathname).catch(e => {
        console.error('A request failed:', e.message);
        if (!res.headersSent) json(req, res, 500, { why: 'Something went wrong. Please try again.' });
      });
    } else if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
    } else if (pathname === '/health') {
      send(req, res, 200, 'application/json', '{"ok":true}');
    } else if (!file) {
      send(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
    } else if ((req.headers['if-none-match'] || '').includes(file.etag)) {
      // The browser has this very file already.
      res.writeHead(304, { ETag: file.etag, 'Cache-Control': 'no-cache' });
      res.end();
    } else {
      // The page's address holds the room code, so other sites do not get to see it.
      send(req, res, 200, file.type, file.body, { ETag: file.etag, 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    }
  });
  server.on('upgrade', lobby.upgrade);
  return { server, lobby, files: files.size - 1 };
}

module.exports = { createApp };
