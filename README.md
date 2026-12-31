# Fuseline

A round-based tactical shooter that runs in the browser, written in plain HTML, CSS and JavaScript. There is no build step, and the game itself uses no libraries. You play against bots, or with friends: up to ten people in one match, with or without bots in the empty seats.

## Play

Against bots, open `index.html` in Chrome. Nothing else is needed.

To play with friends, or to work on the game, run its server and open http://localhost:3000:

```bash
npm install
npm run dev
```

It needs WebGL2. Touch screens get on-screen controls, though a mouse and keyboard are better.

## Play with friends

1. Choose **Play with friends**, sign in with your Coditas account and create a room.
2. Send the link to your friends. Whoever opens it and signs in is in the room, on the side with fewer people.
3. The host picks the mode, map, bots and length, and starts the match.

Bots take the empty seats. If the host sets **Bots** to **None**, those seats stay empty, and it takes at least one person on each side to play (two people in Free for all and Ladder).

During a match, press Y or Enter to write to your squad. Only your own squad gets to see it. In Free for all and Ladder there are no squads, so everyone does. Messages are passed on and not kept.

People can join while a match is running. A dropped connection or a reload leads back to the same seat within a minute. A bot plays for them meanwhile or, without bots, their body stands still. Rooms live in the server's memory, so a deploy or a restart ends them.

People in a room see each other's first name, the first letter of the last name, the Google picture and the character. The name and the picture travel in a signed cookie that lasts 30 days. The server does not keep them.

### Your character

Choose **Your character** on the home screen to make the character that others see: body, skin tone, hair, beard and glasses. If you like, a photo of yourself becomes the face. Without one, the face is painted. The clothes stay in the colours of the two sides, and bots keep their masks and helmets on, so you can always tell people from bots.

You have to be signed in, because the character stays with your account and comes along to every device. The server keeps it, and your photo if you add one, until you delete them on the same screen. Everyone in your matches sees both. The browser cuts the photo down to the face and makes it small before sending it, so the original never leaves your device. Place, date and other details that a camera adds are not kept. On your own machine the server forgets all characters when it stops.

### Set up sign-in

People sign in with [Potato](https://potato.coditas.org/docs/auth), Coditas' login service. It lets in anyone with a `@coditas.com` Google account, and nobody else. Without it the game runs against bots only.

1. Sign in at https://potato.coditas.org and register an application called `Fuseline`. A **Non-Production** one gets its client ID and secret at once and is meant for testing. For a live site Potato asks for a **Production** one, which one of its admins has to approve first.
2. Add the callback URL: `http://localhost:3000/auth/callback` for your own machine, `https://csgo.coditas.net/auth/callback` for the live game.
3. Save the client ID and the client secret when they appear. Potato shows the secret only once.

For the live game, set both values in the lab and deploy again. On your own machine, put them in a file called `.env` next to `server.js`; git ignores it:

```
POTATO_CLIENT_ID=
POTATO_CLIENT_SECRET=
```

| Setting | What it does |
| --- | --- |
| `POTATO_CLIENT_ID`, `POTATO_CLIENT_SECRET` | Turn on signing in, and with it playing online |
| `DEV_SIGN_IN=1` | Also lets people in with only a name, for trying things out. `npm run dev` sets it; on the lab it does nothing. |
| `PORT` | The port, 3000 unless set |

## Modes

| Mode | Goal |
| --- | --- |
| Sabotage | Kiln plants a fuse charge at A or B. Weir stops them, or cuts the line in time. |
| Extraction | Weir finds the keepers and walks one out. Kiln holds them until the clock runs down. |
| Team deathmatch | Two squads, instant returns. Most takedowns wins. |
| Free for all | Everyone for themselves. |
| Ladder | Each takedown hands you the next weapon. |
| Range | Every weapon, endless ammo and targets. |

The round modes have a shop, credits that carry over, armour, weapon drops, a side swap at half time and overtime. Bots have four skill levels.

## Controls

| Action | Key |
| --- | --- |
| Move, jump | WASD, Space |
| Crouch, walk quietly | C, Shift |
| Fire, aim or second action | Left click, right click |
| Reload, last weapon, drop | R, Q, G |
| Plant, cut the line, free a keeper | Hold E |
| Pick up a weapon | E |
| Shop, squad orders, score | B, Z, Tab |
| Write to your squad, online | Y or Enter |
| Weapons and throwables | 1 to 5 |
| Pause | Esc |

Keys, sensitivity, crosshair, picture quality and sound can be changed in Settings.

## Code

| Files | What they do |
| --- | --- |
| `js/sim.js`, `js/weapons.js`, `js/world.js`, `js/nav.js` | Rules, weapons, collision and pathfinding. No page needed. |
| `js/bots.js` | Bot aim, movement, buying and squad plans |
| `js/mapkit.js`, `js/maps/` | The map builder and the maps |
| `js/gl.js`, `js/textures.js`, `js/art.js`, `js/bake.js`, `js/render.js` | WebGL2 drawing, generated textures and baked light |
| `js/pace.js` | Keeps the game at 60 pictures a second: draws them a little smaller while the graphics chip has too much to do |
| `js/models.js`, `js/heads.js`, `js/actors.js`, `js/fx.js` | Weapon and character models, faces and hair, animation, smoke and fire |
| `js/audio.js` | Every sound, made in code |
| `js/ui.js`, `js/main.js` | Menus, heads-up display, input and the main loop |
| `js/rules.js` | The modes and match lengths, shared by the menus and the server |
| `js/net.js`, `js/lobby.js` | Signing in, the connection, and the room screens |
| `js/character.js` | The screen where people make their character |
| `js/looks.js` | What a character can look like, shared by the page and the server |
| `js/chat.js` | Writing to your squad during an online match |
| `js/wire.js`, `js/mirror.js` | The messages of an online match, and the browser's copy of it |
| `server.js`, `server/` | The server: files, sign-in, characters, rooms and the matches, which run on the game's own rules |
| `tests/` | Tests for the server, the shots and the picture rate: `npm test` |

In an online match the server decides everything: browsers only send which keys are pressed. Your own movement and shots are shown at once and corrected if the server disagrees, and a shot is judged by what the shooter saw, up to about half a second ago. The server works that out from the updates that had reached the shooter's screen, with the same code that draws it (`pose` in `js/sim.js`). Bots take notice of you only when your screen shows them too. So a slow line costs you little. A line that loses messages does not cost you shots either, but each lost message holds up those behind it, and the others may walk on or stand still for a moment.

## Deploy

`lab.yml` tells Coditas Lab how to run the game at https://csgo.coditas.net. Every push to `main` deploys it. Playing online there needs `POTATO_CLIENT_ID` and `POTATO_CLIENT_SECRET`, set in the lab. Without them it still deploys, and runs against bots only.

The server's only library is [ws](https://github.com/websockets/ws), for the connections. It has to run as one single process, because everyone in a room must reach the same one.

Fuseline is an original game. Its name, teams, weapons, maps, art and sound were made for it, and it is not connected to any other game.
