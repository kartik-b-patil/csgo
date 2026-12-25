/* Fuseline: the modes, match lengths and map loading that the menus and the match server share.
   No DOM use, so the server can run it too. */
'use strict';
(() => {
  const MODES = [
    { id: 'sabotage', name: 'Sabotage', maps: ['stepwell', 'saltworks'], teams: true, rounds: true, line: 'Kiln plants a fuse charge at A or B. Weir stops them, or cuts the line in time.' },
    { id: 'extraction', name: 'Extraction', maps: ['coldstore'], teams: true, rounds: true, line: 'Weir finds the keepers and walks them out. Kiln holds them until the clock runs down.' },
    { id: 'team', name: 'Team deathmatch', maps: ['bottleyard', 'stepwell', 'saltworks', 'coldstore'], teams: true, line: 'Two squads, instant returns, free weapons. Most takedowns wins.' },
    { id: 'ffa', name: 'Free for all', maps: ['bottleyard', 'stepwell', 'saltworks', 'coldstore'], line: 'Everyone for themselves. Free weapons and instant returns.' },
    { id: 'ladder', name: 'Ladder', maps: ['bottleyard', 'stepwell', 'saltworks', 'coldstore'], line: 'Each takedown hands you the next weapon. First to finish with the blade wins.' },
    { id: 'range', name: 'Range', maps: ['range'], line: 'Every weapon, endless ammo and targets that never complain.' }];
  /* Whether people in these seats (0 to 4 are one side, 5 to 9 the other) make a match. With bots they always do. Without
     (skill -1) it takes someone on each side, or two people where there are no sides. */
  const enough = ({ mode, skill }, seats) => skill >= 0 || (MODES.find(m => m.id === mode).teams
    ? seats.some(i => i < 5) && seats.some(i => i > 4) : seats.length > 1);
  const LINE = 120; // the most characters in one chat message
  const LEN = { rounds: [['Short', 8], ['Standard', 12], ['Long', 24]], time: [['Short', 180], ['Standard', 360], ['Long', 600]] };

  /* The world and walking grid of a map. Built once and kept, because it takes a moment. */
  const CACHE = {};
  const buildMap = id => {
    if (CACHE[id]) return CACHE[id];
    const def = FL.maps[id], k = new FL.Kit(def); def.build(k); k.world.build();
    return CACHE[id] = { def, k, nav: new FL.Nav(k.world, def.w, def.d, def.spawns.flat()) };
  };

  Object.assign(FL, { MODES, LEN, LINE, enough, buildMap });
})();
