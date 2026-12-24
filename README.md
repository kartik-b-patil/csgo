# Fuseline

A round-based tactical shooter that runs in the browser, written in plain HTML, CSS and JavaScript. No libraries and no build step. You play against bots.

## Play

Open `index.html` in Chrome, or serve the folder and open http://localhost:8000:

```bash
python3 -m http.server 8000
```

It needs WebGL2. Touch screens get on-screen controls, though a mouse and keyboard are better.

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
| `js/models.js`, `js/actors.js`, `js/fx.js` | Weapon and character models, animation, smoke and fire |
| `js/audio.js` | Every sound, made in code |
| `js/ui.js`, `js/main.js` | Menus, heads-up display, input and the main loop |

## Deploy

`lab.yml` tells Coditas Lab how to run the game at https://csgo.coditas.net. `server.js` is a small server with no dependencies: it serves the game's own files and `/health`. To run the same thing locally, use `npm start` and open http://localhost:3000.

Fuseline is an original game. Its name, teams, weapons, maps, art and sound were made for it, and it is not connected to any other game.
