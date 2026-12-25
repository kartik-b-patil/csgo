/* Starts Fuseline: the game's files, sign-in and online matches, all on one port. See the README for the settings. */
'use strict';
const { createAuth } = require('./server/auth.js');
const { createApp } = require('./server/app.js');
const { createPeople } = require('./server/people.js');
const { MODES, buildMap } = require('./server/engine.js');

const { PORT = 3000, LAB_ENV, LAB_URL = '', POTATO_CLIENT_ID, POTATO_CLIENT_SECRET, DEV_SIGN_IN } = process.env; // the lab sets PORT and LAB_*
const dir = LAB_ENV ? '/srv/app/data' : null; // the one folder that survives a deploy
const auth = createAuth({
  potato: POTATO_CLIENT_ID && POTATO_CLIENT_SECRET ? { client: POTATO_CLIENT_ID.trim(), secret: POTATO_CLIENT_SECRET.trim() } : null,
  guests: DEV_SIGN_IN === '1' && !LAB_ENV, // signing in with just a name is for your own machine only
  dir,
});
const app = createApp({ auth, people: createPeople(dir), origin: LAB_URL });

app.server.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`Fuseline is up on port ${PORT} with ${app.files} files`);
  if (!auth.online) console.log(`Signing in with Potato is off: POTATO_CLIENT_ID or POTATO_CLIENT_SECRET is not set.${auth.guests ? ' A name is enough here.' : ''}`);
  for (const id of new Set(MODES.flatMap(m => m.maps))) if (id !== 'range') buildMap(id); // so the first match starts at once
});
process.on('SIGTERM', () => {
  app.lobby.close('The game is being updated. Reload the page in a minute.');
  setTimeout(() => process.exit(0), 400);
});
