// A tiny static server for Coditas Lab. It serves the game's own files and a health check and nothing else, so the
// repo's other files (README, lab.yml, this one) are not published. No dependencies.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 3000; // the lab sets PORT
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

// Files are read once at start and found by their exact address, so no request can reach anything else on the disk.
const files = new Map();
function add(name) {
  const full = path.join(__dirname, name);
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

http
  .createServer((req, res) => {
    const pathname = req.url.split('?')[0];
    const file = files.get(pathname);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
    } else if (pathname === '/health') {
      send(req, res, 200, 'application/json', '{"ok":true}');
    } else if (!file) {
      send(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
    } else if ((req.headers['if-none-match'] || '').includes(file.etag)) {
      // The browser asks every time, so a new deploy never mixes old and new scripts; unchanged files are not sent again.
      res.writeHead(304, { ETag: file.etag, 'Cache-Control': 'no-cache' });
      res.end();
    } else {
      send(req, res, 200, file.type, file.body, { ETag: file.etag });
    }
  })
  .listen(PORT, '0.0.0.0', () => console.log(`Fuseline is up on port ${PORT} with ${files.size - 1} files`));
