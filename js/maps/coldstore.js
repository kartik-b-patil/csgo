/* Map: Coldstore. A fish-freezing plant on a winter night. Two keepers are held inside;
   the Weir go in through the docks, the yard or the processing floor to bring them out. */
'use strict';
FL.maps.coldstore = {
  id: 'coldstore', name: 'Coldstore', mode: 'extraction', blurb: 'A freezing plant in the snow. Find a keeper, cut them loose and walk them out to a rescue point.',
  w: 86, d: 74, H: 7, seed: 9, night: true, snow: true,
  sky: { sun: [0.5, 0.66, -0.42], sunCol: '#9db8e8', sunPow: 0.5, top: '#070d1c', mid: '#15233d', low: '#2a3a55', amb: 0.62, fog: '#1a2740', fogD: 0.013, cloud: 0.25, exposure: 1.45, stars: true, aurora: true },
  face: [Math.PI / 2, -Math.PI / 2],
  build(k) {
    const T = { trim: '#dfe7ea', base: { mat: 'concrete', tint: '#98a3a8' }, baseH: 0.8, parapet: false, gap: 4, doors: 0.1, glass: '#ffe7b0', band: false, roof: { mat: 'snow', tint: '#eef4fb' } };
    const blue = { ...T, mat: 'corrug', tint: '#46708c', door: '#c9572f' }, grey = { ...T, mat: 'panel', tint: '#c3ced2', door: '#2f5f7a' }, rust = { ...T, mat: 'corrug', tint: '#a4543c', door: '#d8dcd6' }, brick = { ...T, mat: 'brick', tint: '#a87360', gap: 2.8, doors: 0.2, door: '#2f5f7a' };
    const snow = { mat: 'snow', tint: '#ffffff' }, slab = { mat: 'concFloor', tint: '#a8b2b6' }, ice = { mat: 'ice', tint: '#d4e8f2' }, wall = { mat: 'panel', tint: '#dfe8ea' }, tile = { mat: 'tiles', tint: '#d6e6e4' }, ceil = { mat: 'panel', tint: '#aebabf' };
    const house = (r, H, style) => ({ r, solid: true, H, style }), door = (r, h = 2.7, o = {}) => ({ r, roof: [h, 7], style: grey, wall: { mat: 'plate', tint: '#d8a03a' }, floor: slab, ceil, trim: null, over: snow, ...o }), room = (r, h, o = {}) => ({ r, roof: [h, 7], style: grey, wall, floor: slab, ceil, over: snow, trim: { tint: '#5f7078' }, ...o });
    this.def = this;
    k.plan([
      house([0, 0, 86, 4], 7, rust), house([0, 0, 5, 74], 7.5, blue), house([81, 0, 86, 74], 7, brick), house([0, 70, 86, 74], 7.5, rust), house([18, 8, 68, 48], 7, grey),
      { r: [5, 51, 81, 70], floor: snow }, { r: [5, 4, 18, 51], floor: snow }, { r: [68, 4, 81, 51], floor: snow }, { r: [18, 4, 68, 8], floor: snow }, { r: [18, 48, 68, 51], floor: snow },
      room([20, 34, 46, 46], 5.2), door([23, 46, 27.4, 48], 3.4), door([35, 46, 39.4, 48], 3.4),
      room([20, 10, 38, 30], 4.6, { floor: ice, wall: { mat: 'panel', tint: '#cfe2ea' } }), door([27, 30, 30.4, 34]), door([18, 17.6, 20, 21]), door([38, 15.6, 41, 19]),
      room([41, 10, 45, 34], 3.1, { floor: { mat: 'tiles', tint: '#9fb4b6' } }), door([41.4, 8, 44.6, 10]),
      room([48, 10, 66, 32], 4.8, { wall: tile, floor: { mat: 'tiles', tint: '#aebfc0' } }), door([45, 22, 48, 25.4]), door([66, 13.6, 68, 17.4]), door([54, 32, 57.4, 35]),
      room([48, 35, 66, 46], 3.3, { wall: { mat: 'plaster', tint: '#d9c9a8' }, floor: { mat: 'planks', tint: '#a9866a' }, ceil: { mat: 'plaster', tint: '#cfc8ba' } }), door([46, 38, 48, 41.2]), door([58, 46, 61.4, 48])
    ]);
    const warm = '#ffb45e', cold = '#d8f0ff', red = '#ff5a3c';
    // yard: lamps, trucks, containers, drifts
    for (const [x, z, dx, dz] of [[8, 53, 1, 0.6], [30, 52, 0, 1], [48, 69, 0, -1.2], [70, 53, 0.8, 0.8], [79, 30, -1.2, 0], [70, 9, 1, 0], [7, 24, 1.2, 0], [16, 6, 0, 0.8], [52, 6.4, 0, -0.6]]) k.post(x, z, 0, 5, warm, 11, { dx, dz, r: 17 });
    k.container(33, 58, 39, 60.4, 0, 2.5, '#c9572f'); k.container(33.2, 57.9, 39.2, 60.3, 2.5, 2.5, '#46708c'); k.container(52, 62, 54.4, 68, 0, 2.5, '#d8a03a'); k.container(8, 34, 10.4, 40, 0, 2.5, '#46708c'); k.container(74, 36, 76.4, 42, 0, 2.5, '#a4543c'); k.container(26, 65.6, 32, 68, 0, 2.5, '#5f8a78'); k.container(70, 21, 72.4, 27, 0, 2.5, '#46708c');
    for (const [x, z, r, h] of [[22, 62, 1.9, 1.1], [44, 54.6, 1.7, 1], [62, 57, 2.1, 1.25], [12.6, 28, 1.8, 1.1], [78.4, 46, 1.9, 1], [7, 46, 1.6, 0.9], [36, 6, 1.4, 0.8], [66, 66, 1.8, 1]]) k.mound(x, z, r, h, 0, { mat: 'snow' });
    const cat = (x, z, c) => { k.box(x, 0.35, z, x + 5, 1.5, z + 2.5, { mat: 'plate', tint: c, nav: false }); k.box(x + 0.4, 1.5, z + 0.2, x + 2.6, 2.7, z + 2.3, { mat: 'plate', tint: c, nav: false }); k.boxVis(x + 0.38, 1.7, z + 0.3, x + 0.4, 2.5, z + 2.2, { mat: 'window' }); k.boxVis(x + 0.6, 1.75, z + 2.3, x + 2.4, 2.5, z + 2.32, { mat: 'window' }); for (const q of [z - 0.25, z + 1.95]) { k.boxVis(x + 0.1, 0, q, x + 4.9, 0.8, q + 0.8, { mat: 'tread', tint: '#3b4043' }); } k.clip(x, 0, z - 0.2, x + 5, 0.4, z + 2.7); };
    cat(7, 65.6, '#d8a03a'); cat(74, 8.6, '#d8a03a');
    k.crate(24.6, 53.6, 0, 1.25, 0.1); k.crate(25.9, 53.8, 0, 0.9, 0.3); k.crate(42.6, 50, 0, 1.2, 0); k.crate(56, 53, 0, 1.25, 0.2); k.crate(66.6, 50, 0, 1.2, 0); k.barrel(20, 50, 0, { tint: '#46708c' }); k.barrel(20.8, 50.4, 0, { tint: '#c9572f' }); k.crate(16.6, 22.6, 0, 1.2, 0); k.crate(69.4, 19, 0, 1.2, 0); k.crate(69.6, 32, 0, 1.25, 0.1); k.crate(48, 7, 0, 1.1, 0); k.crate(26, 5, 0, 1.2, 0.1); k.barrel(60, 7.2, 0, { tint: '#d8a03a' }); k.sacks(14, 56, 0, 4, 1.2, { tint: '#b9c4c8' });
    // dock hall
    k.rack(21, 35, 22.3, 43, 0, 3.6); k.crate(31, 38.4, 0, 1.3, 0); k.crate(32.3, 38.5, 0, 1.1, 0.1); k.crate(31.1, 38.4, 1.3, 0.95, 0.3); k.crate(37.6, 42.8, 0, 1.2, 0.1); k.crate(42.6, 36, 0, 1.25, 0); k.barrel(45.2, 44.8, 0, { tint: '#46708c' }); k.barrel(44.4, 45.1, 0, { tint: '#d8a03a' }); k.crate(29, 44.6, 0, 1.1, 0.1);
    for (const [x, z] of [[25.4, 40], [33.4, 40], [41.6, 40]]) k.tubeLight(x - 1, z, x + 1, z, 4.9, cold, 6, { r: 13 });
    // freezer: racks make aisles, red emergency light
    for (const z of [13, 17.6, 22.2]) k.rack(24, z, 34.6, z + 1.3, 0, 3.6, { tint: '#5f8aa0', goods: ['#dcebf2', '#b8d3de', '#e8f2f6', '#9dbccb'] }); k.crate(36.6, 28.4, 0, 1.2, 0, { tint: '#cfe2ea' }); k.crate(21.2, 28.6, 0, 1.2, 0, { tint: '#cfe2ea' }); k.crate(36.8, 11.4, 0, 1.1, 0.1, { tint: '#cfe2ea' }); k.box(26, 0, 26.6, 31, 1, 27.6, { mat: 'panel', tint: '#dcebf2' });
    for (const [x, z] of [[29, 12], [29, 20.6], [29, 25.4]]) k.tubeLight(x - 1.2, z, x + 1.2, z, 4.3, '#bfe6ff', 4.4, { r: 11 }); k.tubeLight(21, 14, 21, 15, 3.6, red, 3, { r: 8 });
    // corridor
    for (const z of [13, 20, 27.4]) k.tubeLight(43, z - 0.8, 43, z + 0.8, 3.05, cold, 2.6, { r: 7.5 }); k.crate(44.3, 31.4, 0, 1, 0); k.table(41.1, 11, 41.9, 13.6, 0, 0.85);
    // processing floor: conveyor lines
    for (const z of [14, 20.4, 26.8]) { k.box(51, 0.55, z, 62, 0.95, z + 1.4, { mat: 'plate', tint: '#b8c4c6', nav: false }); k.boxVis(51, 0.95, z + 0.1, 62, 0.98, z + 1.3, { mat: 'tread', tint: '#4a5256' }); for (const x of [51.3, 56.4, 61.5]) k.boxVis(x, 0, z + 0.1, x + 0.2, 0.55, z + 1.3, { mat: 'plate', tint: '#8d9a9e' }); k.clip(51, 0, z, 62, 0.6, z + 1.4); for (let i = 0; i < 5; i++) k.box(52 + i * 2 + k.rng.range(0, 0.6), 0.98, z + 0.35, 52.9 + i * 2, 1.4, z + 1.05, { mat: 'card', tint: '#9fc0cc', nav: false }); }
    k.box(63.6, 0, 20, 65.4, 2.4, 24, { mat: 'plate', tint: '#5f8a78', nav: false }); k.crate(49.4, 30.6, 0, 1.2, 0); k.crate(64.6, 11.4, 0, 1.2, 0); k.barrel(49, 11, 0, { tint: '#46708c' }); for (const [x, z] of [[53, 17.8], [60, 17.8], [53, 24.4], [60, 24.4]]) k.tubeLight(x - 1.1, z, x + 1.1, z, 4.5, '#eafff4', 5.4, { r: 12 });
    // canteen
    for (const [x, z] of [[51, 37.4], [51, 41.6], [56.4, 41.6]]) k.table(x, z, x + 2.6, z + 1.1, 0, 0.8, { tint: '#c08a54' }); k.box(61, 0, 35, 62, 1.1, 41, { mat: 'planks', tint: '#8f5e3c', top: { mat: 'plate', tint: '#d8dcd6' } }); k.box(64.6, 0, 42, 65.8, 2, 45.4, { mat: 'plate', tint: '#c9572f', nav: false }); k.crate(49, 45, 0, 1, 0); for (const [x, z] of [[53, 40], [61.6, 43.4], [64.4, 37.6]]) { k.lathe(x, 2.35, z, [[0.42, 0], [0.38, 0.12], [0.1, 0.3], [0.03, 0.32]], { mat: 'plate', tint: '#c9572f', segs: 16 }); k.lathe(x, 2.36, z, [[0.0001, 0], [0.12, 0.02], [0.12, 0.14], [0.0001, 0.16]], { tint: '#ffd9a0', em: 4, segs: 10 }); k.tube([[x, 2.66, z], [x, 3.3, z]], 0.012, { tint: '#2b2a2c', segs: 4 }); k.lamp(x, 2.3, z, '#ffc27a', 5.6, 11); }
    // rescue pads and signs
    for (const [x, z] of [[10, 60], [75, 14.6]]) { k.sign('ring', x, 0.012, z, 4.6, 4.6, 'up', { tint: '#ffd23c', a: 0.95 }); k.lamp(x, 2.2, z, '#ffd23c', 2.4, 7); }
    k.sign('exit', 25.2, 4.2, 48, 1.8, 0.7, 's', { tint: '#2f5f7a' }); k.sign('freezer', 20.02, 2.9, 24.6, 2.4, 0.7, 'e', { tint: '#2f5f7a' }); k.sign('canteen', 47, 2.95, 35.02, 0.1, 0.1, 's', { a: 0 }); k.sign('canteen', 57, 2.9, 45.98, 2.2, 0.62, 'n', { tint: '#8f5e3c' }); k.sign('dock', 37.2, 4.2, 48, 1.8, 0.7, 's', { tint: '#2f5f7a' });
  },
  spawns: [[[52, 12.4], [57, 12.2], [62, 12.6], [52, 18.4], [57, 18.4], [62.6, 18.4], [55, 24.6], [60, 25]], [[9, 56], [12, 57.6], [9, 59.4], [12, 61], [15, 59], [8, 62.6], [15, 63], [17, 56]]],
  buy: [[48, 10, 66, 32], [5, 51, 20, 70]], rescue: [[7.4, 57.4, 12.6, 62.6], [72.4, 12, 77.6, 17.2]],
  keepers: [[22, 11.8, 0, -2.4], [36, 21.4, 0, 1.4], [64, 37, 0, 2.6], [49.4, 43.4, 0, -1]],
  sites: [
    { id: 'F', name: 'Freezer', r: [20.6, 10.6, 37.4, 29.4], y: 0, c: [29, 0, 19.8], entries: [[28.7, 0, 32], [18.6, 0, 19.3], [40, 0, 17.3]], smokes: [[39.4, 0, 17.3], [43, 0, 22]] },
    { id: 'C', name: 'Canteen', r: [48.6, 35.6, 65.4, 45.4], y: 0, c: [57, 0, 40], entries: [[46.6, 0, 39.6], [59.7, 0, 47.4], [55.7, 0, 33.4]], smokes: [[55.7, 0, 36.4], [55.7, 0, 30]] }
  ],
  zones: [['Freezer', 18, 8, 41, 32], ['Dock hall', 20, 32, 48, 48], ['Corridor', 41, 8, 45, 34], ['Processing', 45, 10, 68, 33], ['Canteen', 48, 33, 66, 48], ['South yard', 18, 48, 81, 70], ['Van park', 5, 51, 18, 70], ['West yard', 5, 4, 18, 51], ['East yard', 68, 4, 81, 51], ['Back alley', 18, 4, 68, 8]],
  routes: {
    F: [[[17, 50], [25, 49.6], [27, 42], [28.7, 35]], [[12, 46], [14, 30], [16.6, 19.4]], [[17, 50], [37, 49.6], [42, 40], [43, 30], [42.6, 19]]],
    C: [[[17, 50], [37, 49.6], [40, 41], [44.6, 39.6]], [[20, 55], [44, 52], [59.7, 50]], [[20, 55], [66, 52], [71, 34], [70.4, 15.4], [60, 18.4]]]
  },
  mid: [[42, 42], [43, 14], [24, 45], [57, 30.6]]
};
