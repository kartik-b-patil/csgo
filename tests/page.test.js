/* The page and its files. */
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startApp } = require('./helpers.js');

test('the page asks for each script and style by version, so a new page never runs old ones', async t => {
  const { at } = await startApp(t), get = path => fetch(`http://${at}${path}`);
  const { version } = await (await get('/api/me')).json(), page = await get('/'), html = await page.text();
  const own = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(own.length > 20 && own.some(to => to.startsWith('css/')));
  for (const to of own) {
    assert.ok(to.endsWith(`?v=${version}`), to);
    const file = await get(`/${to}`);
    assert.equal(file.status, 200, to);
    assert.notEqual(file.headers.get('content-type'), page.headers.get('content-type'), to);
  }
  // The page itself is always asked for again, and only sent when something changed.
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  const again = await fetch(`http://${at}/`, { headers: { 'if-none-match': page.headers.get('etag') } });
  assert.equal(again.status, 304);
});
