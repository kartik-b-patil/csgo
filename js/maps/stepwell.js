/* Map: Stepwell. An indigo-painted hill town around a sunken, terraced well.
   Two sites. The well floor is the quiet way across; the rim is the fast one. */
'use strict';
FL.maps.stepwell = {
  id: 'stepwell', name: 'Stepwell', mode: 'sabotage', blurb: 'A hill town wrapped round a terraced well. Hold the rim, or slip across the water below it.',
  w: 88, d: 84, H: 7.5, seed: 21,
  sky: { sun: [-0.62, 0.62, 0.48], sunCol: '#ffd9a6', sunPow: 3.3, top: '#3f7fc4', mid: '#a9cde6', low: '#f1d9b8', amb: 1.0, fog: '#d9d3c6', fogD: 0.0042, cloud: 0.42, exposure: 1.0 },
  build(k) {
    const T = { trim: '#f3ece0', base: { mat: 'ashlar', tint: '#d8bd95' }, win: 'hood', balcony: 0.35 };
    const ind = { ...T, mat: 'plaster', tint: '#4b78b8', door: '#c98a3c' }, sky = { ...T, mat: 'plasterOld', tint: '#8fb9d8', door: '#3b5f94' }, deep = { ...T, mat: 'plaster', tint: '#34599a', door: '#d8a24a', balcony: 0.5 };
    const sand = { ...T, mat: 'ashlar', tint: '#e2c394', trim: '#f0dfc0', door: '#38608f', baseH: 0.4 }, rose = { ...T, mat: 'plasterOld', tint: '#d99a80', door: '#3b5f94' }, lime = { ...T, mat: 'plasterOld', tint: '#efe3cd', door: '#3f7ba6', win: 'shutter', shutter: '#3f7ba6' };
    const pave = { mat: 'paving', tint: '#dcc6a0' }, dirt = { mat: 'dirt', tint: '#d9b88a' }, step = { mat: 'ashlar', tint: '#dcc09a' }, inn = { mat: 'plaster', tint: '#e6d5b8' }, beam = { mat: 'planks', tint: '#8f6a48' };
    const house = (r, H, style) => ({ r, solid: true, H, style }), gate = (r, h, style, o = {}) => ({ r, roof: [h, o.H || 7.5], style, wall: { mat: 'ashlar', tint: '#e0c59c' }, floor: pave, ceil: { mat: 'ashlar', tint: '#cbb08a' }, trim: null, ...o });
    this.def = this;
    k.plan([
      // houses
      house([0, 0, 34, 6], 8.5, lime), house([54, 0, 88, 7], 9, sky), house([0, 0, 4, 34], 8, deep), house([84, 6, 88, 54], 8, ind), house([26, 11, 34, 23], 8.5, ind), house([54, 11, 62, 21], 7.5, rose),
      house([33, 14, 42, 26], 7, lime), house([46, 14, 55, 26], 7.5, sky), house([59, 25, 75, 34], 8, deep), house([62, 32, 74, 44], 7, sand), house([55, 54, 71, 70], 8, sky), house([79, 50, 88, 80], 8.5, rose),
      house([23, 28, 29, 41], 7.5, sand), house([23, 44, 29, 60], 8, deep), house([15, 52, 33, 60], 7.5, sky), house([15, 64, 41, 70], 8.5, ind), house([0, 30, 6, 60], 7.5, rose), house([0, 54, 8, 84], 8, lime), house([47, 64, 56, 70], 7, lime),
      house([0, 78, 34, 84], 9, sky), house([54, 77, 88, 84], 8, deep), house([32, 82, 56, 84], 8, sand), house([34, 0, 54, 2], 8.5, sand),
      // spawns
      { r: [32, 70, 56, 82], floor: dirt }, { r: [34, 2, 54, 14], floor: pave },
      // mid: market, rim, well
      { r: [33, 56, 55, 64], floor: pave }, gate([41, 64, 47, 70], 3.4, lime), { r: [29, 26, 59, 56], floor: pave },
      { r: [33, 33, 55, 52], y: -1.5, floor: step, riser: { mat: 'ashlar', tint: '#d3b48a' } }, { r: [34.5, 33, 53.5, 50.5], y: -3, floor: step }, { r: [36, 33, 52, 49], y: -4.5, floor: { mat: 'paving', tint: '#c3b18f' } },
      { r: [38, 35.5, 50, 46.5], y: -4.8, floor: { mat: 'tiles', tint: '#6d9a94' } },
      // gallery under the north rim, stairs up at both ends
      { r: [38, 28, 50, 33], y: -4.5, roof: [-0.45, 0], over: pave, floor: pave, wall: { mat: 'ashlar', tint: '#cfb189' }, ceil: { mat: 'ashlar', tint: '#b99c74' }, trim: null },
      { r: [32, 28, 38, 30.6], ramp: ['w', -4.5, 0], steps: true, floor: step }, { r: [50, 28, 56, 30.6], ramp: ['e', -4.5, 0], steps: true, floor: step },
      gate([42, 14, 46, 26], 3.6, lime),
      { r: [54, 20.5, 59, 26], floor: pave }, { r: [29, 22.5, 34, 26], floor: pave },
      // west: dye works
      { r: [4, 8, 26, 30], floor: dirt }, { r: [26, 6.5, 34, 11], floor: pave }, gate([26, 23.5, 29, 27.5], 3, sand),
      { r: [6, 32, 23, 52], roof: [4.4, 7.5], style: rose, floor: { mat: 'paving', tint: '#c9b797' }, wall: inn, ceil: beam }, gate([11, 30, 15, 32], 2.8, sand, { rise: 1 }), gate([9, 52, 13, 54], 2.8, rose),
      { r: [23, 41, 29, 44], roof: [2.9, 7.5], style: sand, floor: pave, wall: inn, ceil: beam },
      { r: [8, 54, 15, 71], floor: dirt }, { r: [8, 71, 32, 78], floor: dirt }, { r: [15, 60, 33, 64], floor: pave },
      // east: cloth street, granary terrace
      { r: [56, 70, 80, 77], floor: pave }, { r: [71, 50, 78, 70], floor: pave }, { r: [74, 32, 81, 53], floor: pave }, gate([75, 30, 80, 32], 3.6, deep),
      { r: [62, 8, 84, 30], y: 1.2, floor: pave, riser: { mat: 'ashlar' } }, { r: [75, 26.8, 80, 30], ramp: ['n', 0, 1.2], steps: true, floor: step },
      gate([59, 21, 62, 25], 3.2, rose), { r: [62, 21, 65.2, 25], ramp: ['e', 0, 1.2], steps: true, floor: step }, { r: [54, 7, 62, 11], ramp: ['e', 0, 1.2], floor: pave },
      { r: [62, 44, 70, 54], roof: [3.8, 7.5], style: sand, floor: { mat: 'planks', tint: '#b98d5e' }, wall: { mat: 'plaster', tint: '#dbe3e2' }, ceil: beam }, gate([59, 49.8, 62, 52.6], 2.7, sand), gate([70, 50.6, 71, 53.4], 2.7, sand), gate([70, 45.5, 74, 48], 2.7, sand)
    ]);
    const A = { mat: 'ashlar', tint: '#e0c59c' };
    k.arch('z', 41, 47, 64, 64.6, 2.3, 3.4, A); k.arch('z', 41, 47, 69.4, 70, 2.3, 3.4, A); k.arch('z', 42, 46, 25.5, 26, 2.4, 3.6, A); k.arch('z', 42, 46, 14, 14.5, 2.4, 3.6, A);
    k.arch('z', 75, 80, 31.5, 32, 2.4, 3.6, A); k.arch('z', 75, 80, 30, 30.5, 2.4, 3.6, A); k.arch('x', 23.5, 27.5, 28.5, 29, 2, 3, A); k.arch('x', 23.5, 27.5, 26, 26.5, 2, 3, A);
    k.arch('x', 21, 25, 59, 59.5, 2.1, 3.2, A); k.arch('x', 21, 25, 61.5, 62, 2.1, 3.2, A); k.arch('z', 11, 15, 30, 30.4, 1.9, 2.8, A); k.arch('z', 9, 13, 53.6, 54, 1.9, 2.8, A);
    // well: three tiers of paired flights along the west, south and east walls
    const flights = (side, a, b, wall, y0) => {
      const n = Math.floor((b - a) / 4.6), w = (b - a) / n;
      for (let i = 0; i < n; i++) for (const s of [0, 1]) {
        const p = a + i * w + (s ? w / 2 + 0.35 : 0.1), q = p + w / 2 - 0.45, up = s ? 'hi' : 'lo';
        const v = { mat: 'ashlar', tint: '#e3c79e', base: y0 - 0.02 };
        if (side === 's') k.stairs(p, wall - 0.92, q, wall, s ? 'e' : 'w', y0, y0 + 1.5, v);
        else if (side === 'w') k.stairs(wall, p, wall + 0.92, q, s ? 's' : 'n', y0, y0 + 1.5, v);
        else k.stairs(wall - 0.92, p, wall, q, s ? 's' : 'n', y0, y0 + 1.5, v);
      }
    };
    flights('s', 33.6, 54.4, 52, -1.5); flights('s', 35, 53, 50.5, -3); flights('s', 36.4, 51.6, 49, -4.5);
    flights('w', 34.4, 51, 33, -1.5); flights('w', 34.4, 49.5, 34.5, -3); flights('w', 34, 48.5, 36, -4.5);
    flights('e', 34.4, 51, 55, -1.5); flights('e', 34.4, 49.5, 53.5, -3); flights('e', 34, 48.5, 52, -4.5);
    k.pools.push({ x0: 38, z0: 35.5, x1: 50, z1: 46.5, y: -4.62, tint: '#1f7f86' });
    // gallery front: arches between columns
    for (const x of [38.3, 42, 46, 49.7]) k.pillar(x, 32.7, -4.5, -0.45, 0.28, { square: true, tint: '#dcc09a' });
    k.arch('z', 38.6, 41.7, 32.45, 32.95, -2, -0.45, A); k.arch('z', 42.3, 45.7, 32.45, 32.95, -2, -0.45, A); k.arch('z', 46.3, 49.4, 32.45, 32.95, -2, -0.45, A);
    // lift tower in the middle of the well, with a bridge to each rim
    const deck = { mat: 'paving', tint: '#dcc6a0' };
    k.box(40.4, -0.4, 37.4, 47.6, 0, 44.6, { ...deck }); k.box(42.6, -0.4, 33, 45.4, 0, 37.4, deck); k.box(42.6, -0.4, 44.6, 45.4, 0, 52, deck);
    for (const [x, z] of [[41, 38], [47, 38], [41, 44], [47, 44]]) { k.pillar(x, z, -4.8, -0.4, 0.42, { square: true, tint: '#cfb189' }); k.pillar(x, z, 0, 3.3, 0.26, { tint: '#efe0c4' }); }
    for (const [x, z] of [[44, 38], [44, 44], [41, 41], [47, 41]]) k.pillar(x, z, -4.8, -0.4, 0.34, { square: true, tint: '#cfb189' });
    k.box(40.2, 3.3, 37.2, 47.8, 3.62, 44.8, { mat: 'plain', tint: '#f3ece0', nav: false });
    k.lathe(44, 3.62, 41, [[3.3, 0], [3.35, 0.25], [3.1, 0.35], [3.0, 1.0], [2.6, 1.8], [1.9, 2.5], [1.0, 3.0], [0.3, 3.25], [0.18, 3.6], [0.24, 3.75], [0.0001, 4.2]], { mat: 'plaster', tint: '#3f6fb2', segs: 28, uw: 8 });
    k.cyl(44, 41, 1.15, 0, 2.3, { mat: 'planks', tint: '#a06a3a', segs: 16, top: { mat: 'planks', tint: '#8a5a30' } }); k.lathe(44, 0, 41, [[1.18, 0.3], [1.24, 0.32], [1.24, 0.42], [1.18, 0.44]], { tint: '#6b4a30', segs: 20 }); k.lathe(44, 0, 41, [[1.18, 1.8], [1.24, 1.82], [1.24, 1.92], [1.18, 1.94]], { tint: '#6b4a30', segs: 20 });
    for (const [a, b, c, d] of [[40.4, 37.4, 42.6, 37.6], [45.4, 37.4, 47.6, 37.6], [40.4, 44.4, 42.6, 44.6], [45.4, 44.4, 47.6, 44.6], [40.4, 37.6, 40.6, 44.4], [47.4, 37.6, 47.6, 44.4]]) k.box(a, 0, b, c, 0.85, d, { mat: 'lattice', tint: '#efe0c4', nav: false });
    for (const [a, b] of [[33, 37.4], [44.6, 52]]) for (const x of [42.6, 45.26]) k.box(x, 0, a, x + 0.14, 0.42, b, { mat: 'plain', tint: '#e9d6b2', nav: false });
    // rim corner kiosks
    for (const [x, z] of [[30.8, 31.8], [57.2, 31.8], [30.8, 54.2], [57.2, 54.2]]) {
      k.box(x - 1.1, 0, z - 1.1, x + 1.1, 0.95, z + 1.1, { mat: 'ashlar', tint: '#e0c59c', top: { mat: 'paving', tint: '#dcc6a0' }, nav: false });
      for (const [a, b] of [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) k.pillar(x + a, z + b, 0.95, 2.9, 0.11, { tint: '#efe0c4' });
      k.box(x - 1.25, 2.9, z - 1.25, x + 1.25, 3.05, z + 1.25, { mat: 'plain', tint: '#f3ece0', nav: false });
      k.lathe(x, 3.05, z, [[1.05, 0], [1.08, 0.15], [1.0, 0.5], [0.75, 0.9], [0.35, 1.15], [0.08, 1.25], [0.12, 1.4], [0.0001, 1.6]], { mat: 'plaster', tint: '#d9785a', segs: 18, uw: 4 });
    }
    // market stalls
    const stall = (x, z, c, goods) => { k.table(x, z, x + 2.6, z + 1.1, 0, 0.9); k.awning(x - 0.2, z - 0.5, x + 2.8, z + 1.7, 2.7, 2.2, 's', c); for (let i = 0; i < 5; i++) k.blob(x + 0.35 + i * 0.48, 1.0, z + 0.35 + (i % 2) * 0.35, 0.2, 0.16, 0.2, { tint: goods[i % goods.length], segs: 8 }); };
    stall(35, 59.4, '#e07a3f', ['#e9a13b', '#c8442e', '#e8c85a']); stall(50, 60.4, '#2f8f8a', ['#7fa650', '#e0b04a', '#b8432f']); stall(49.8, 56.3, '#d94f6e', ['#f0a020', '#f4d060', '#d8433a']);
    k.crate(39.6, 57.6, 0, 1.15, 0.2); k.crate(39.5, 57.7, 1.15, 0.8, 0.6); k.crate(38.3, 57.4, 0, 0.8, -0.1); k.sacks(46.2, 57.2, 0, 3, 0.1); k.pot(48.5, 63.2, 0, 1.1); k.pot(47.8, 63.5, 0, 0.8, { tint: '#8f4a30' }); k.pot(34, 57, 0, 1.2);
    // dye works
    const vat = (x, z, c, r = 1.35) => { k.cyl(x, z, r, 0, 0.85, { mat: 'ashlar', tint: '#cdb38c', segs: 18, noTop: true }); k.lathe(x, 0.85, z, [[r, 0], [r - 0.02, 0.05], [r - 0.2, 0.05], [r - 0.22, -0.12]], { tint: '#e0cba4', segs: 18 }); k.lathe(x, 0.72, z, [[0.0001, 0], [r - 0.2, 0.001]].reverse(), { tint: c, segs: 18, mat: 'water' }); };
    vat(9.6, 14.4, '#24459a'); vat(13, 14.2, '#c43a5e'); vat(9.4, 18, '#e0a11f'); vat(12.9, 18.1, '#1f8a86'); vat(20.6, 24.6, '#24459a'); vat(17.2, 25.2, '#7a3b8f');
    k.box(16.6, 0, 14.6, 19.4, 3.6, 17.4, { mat: 'brick', tint: '#d99a7c', nav: false }); k.box(16.4, 3.6, 14.4, 19.6, 3.9, 17.6, { mat: 'plain', tint: '#f3ece0', nav: false }); k.cyl(18, 16, 1.1, 3.9, 5.6, { mat: 'planks', tint: '#8c6a48', segs: 16, nav: false });
    const line = (x0, z0, x1, z1, c) => { for (const [x, z] of [[x0, z0], [x1, z1]]) k.box(x - 0.06, 0, z - 0.06, x + 0.06, 2.6, z + 0.06, { mat: 'planks', tint: '#7d5c3e', nav: false }); k.tube([[x0, 2.55, z0], [x1, 2.55, z1]], 0.02, { tint: '#d8c8a8', segs: 4 }); const L = Math.hypot(x1 - x0, z1 - z0), n = c.length; for (let i = 0; i < n; i++) { const a = (i + 0.08) / n, b = (i + 0.92) / n, P = t => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t], p = P(a), q = P(b); k.card([[p[0], 0.7, p[1]], [q[0], 0.7, q[1]], [q[0], 2.53, q[1]], [p[0], 2.53, p[1]]], 'cloth', { tint: c[i], wind: [0.16, 0.16, 0, 0] }); k.world.box(Math.min(p[0], q[0]) - 0.02, 0.7, Math.min(p[1], q[1]) - 0.02, Math.max(p[0], q[0]) + 0.02, 2.53, Math.max(p[1], q[1]) + 0.02, 'cloth', SIGHT_ONLY); } };
    const SIGHT_ONLY = FL.SIGHT;
    line(6.2, 21.8, 12.6, 21.8, ['#2f5bb0', '#e6b23c', '#d6406a']); line(21.4, 11.4, 21.4, 17, ['#1f8a86', '#f0efe6', '#d6406a']);
    k.crate(23.8, 20.6, 0, 1.25, 0.1); k.crate(24.9, 19.4, 0, 0.9, 0.4); k.crate(23.9, 20.6, 1.25, 0.85, 0.5); k.crate(6.2, 27, 0, 1.2, 0); k.crate(6.2, 25.8, 0, 0.9, 0.1); k.sacks(15.6, 11, 0, 3, 0); k.barrel(24.9, 10.6, 0, { tint: '#2d5c8c' }); k.barrel(24.2, 10.1, 0, { tint: '#a8442f' }); k.pot(5.2, 9.4, 0, 1.3); k.pot(6.3, 9.2, 0, 1); k.crate(20.2, 28.8, 0, 1.2, 0); k.crate(5, 13, 0, 1.1, 0.05);
    // dye hall
    for (const [x, z] of [[10.5, 38], [18.5, 38], [10.5, 46], [18.5, 46]]) k.pillar(x, z, 0, 4.4, 0.3, { tint: '#d9bd92' });
    vat(14.5, 42, '#24459a', 1.6); k.crate(20.8, 35, 0, 1.25, 0); k.crate(21.5, 36.4, 0, 0.95, 0.2); k.crate(8, 34, 0, 1.2, 0.05); k.sacks(16, 50, 0, 3, 0); k.barrel(7, 49.6, 0, { tint: '#2d5c8c' }); k.barrel(7.8, 50.6, 0, { tint: '#c9a032' }); k.table(6.6, 40, 8, 43.6, 0, 0.9); k.crate(21.6, 47.2, 0, 1.15, 0);
    for (let i = 0; i < 3; i++) { const x = 9 + i * 4.6; k.card([[x, 2.1, 36.2], [x + 2.6, 2.1, 36.2], [x + 2.6, 4.2, 36.2], [x, 4.2, 36.2]], 'cloth', { tint: ['#2f5bb0', '#e6b23c', '#d6406a'][i], wind: [0.05, 0.05, 0, 0] }); }
    // west lane
    k.crate(13.9, 61.5 - 4, 0, 1.2, 0.1); k.sacks(9.8, 66, 0, 3, 0.05); k.pot(14.3, 69.8, 0, 1.2); k.pot(8.7, 57, 0, 1); k.crate(20.5, 72.2, 0, 1.25, 0); k.crate(21.7, 72, 0, 0.9, 0.3); k.crate(25, 76.8, 0, 1.2, 0.1); k.crate(22.6, 63.2, 0, 1.1, 0.1); k.pot(30.5, 60.7, 0, 1.1); k.awning(9.2, 71.02, 14, 72.6, 3.1, 2.6, 's', '#e07a3f', { poles: false });
    // spawn dressing
    k.crate(34, 80, 0, 1.3, 0.1); k.crate(35.4, 80.8, 0, 1, 0.5); k.sacks(52.4, 80.4, 0, 4, 0); k.barrel(54.9, 71.4); k.pot(33, 71, 0, 1.2); k.table(43, 79.6, 46.4, 80.9, 0, 0.85); k.crate(35.6, 3.4, 0, 1.2, 0); k.crate(52.6, 12.6, 0, 1.2, 0.2); k.table(41, 2.8, 47, 4, 0, 0.85); k.barrel(53.2, 3, 0, { tint: '#2f7f7a' });
    // cloth street
    k.crate(77, 60.4, 0, 1.25, 0); k.crate(77.1, 59.1, 0, 0.95, 0.15); k.crate(76.95, 60.4, 1.25, 0.8, 0.3); k.sacks(72.4, 55.2, 0, 3, 0); k.table(71.3, 63, 72.5, 66.4, 0, 0.9); k.awning(71, 62.4, 73.2, 67, 2.9, 2.35, 'e', '#d94f6e'); k.pot(71.8, 69.2, 0, 1.2);
    k.crate(80.2, 43, 0, 1.2, 0); k.crate(80.1, 41.7, 0, 1, 0.2); k.crate(74.8, 37.4, 0, 1.2, 0.08); k.barrel(80.4, 49.8, 0, { tint: '#2d5c8c' }); k.barrel(80.5, 33.4, 0, { tint: '#c9a032' }); k.crate(62.5, 74.2, 0, 1.2, 0.2); k.crate(66.6, 71, 0, 1.2, 0);
    // loom house
    for (const [x, z] of [[63.4, 46], [66.4, 46]]) { k.box(x, 0, z, x + 2, 0.75, z + 1.1, { mat: 'planks', tint: '#8a6440', nav: false }); for (const a of [0.03, 1.87]) k.box(x + a, 0.75, z + 0.4, x + a + 0.1, 2, z + 0.5, { mat: 'planks', tint: '#7a5638', nav: false }); k.card([[x + 0.1, 0.8, z + 0.45], [x + 1.9, 0.8, z + 0.45], [x + 1.9, 1.9, z + 0.45], [x + 0.1, 1.9, z + 0.45]], 'cloth', { tint: x < 65 ? '#d6406a' : '#e6b23c' }); }
    k.crate(69.2, 53.2, 0, 1.1, 0); k.sacks(64.4, 53.2, 0, 2, 0);
    // granary terrace
    const silo = (x, z, r, h) => { k.cyl(x, z, r, 1.2, 1.2 + h, { mat: 'plasterOld', tint: '#ecd9b6', segs: 22, noTop: true, nav: false }); k.lathe(x, 1.2 + h, z, [[r + 0.28, -0.08], [r + 0.3, 0.04], [r * 0.6, 0.95], [0.1, 1.7], [0.0001, 1.75]], { mat: 'planks', tint: '#c08a4c', segs: 22, uw: 10 }); k.lathe(x, 1.2, z, [[r + 0.12, 0], [r + 0.12, 0.3], [r, 0.36]], { mat: 'ashlar', tint: '#d8bd95', segs: 22 }); };
    silo(70.4, 13.4, 1.9, 3.6); silo(77.2, 18.2, 1.7, 3.2);
    k.crate(68.4, 22.4, 1.2, 1.3, 0); k.crate(69.7, 22.3, 1.2, 1, 0.1); k.crate(68.4, 22.4, 2.5, 0.9, 0.3); k.crate(82.6, 24, 1.2, 1.25, 0); k.crate(82.7, 22.7, 1.2, 0.9, 0.2); k.sacks(74, 22.6, 1.2, 4, 0); k.sacks(66.2, 16, 1.2, 3, Math.PI / 2); k.crate(82.4, 10, 1.2, 1.3, 0); k.crate(81, 9.6, 1.2, 1.1, 0.1); k.barrel(63, 28.8, 1.2, { tint: '#2d5c8c' }); k.barrel(63.8, 29.2, 1.2, { tint: '#c9a032' }); k.crate(74.8, 9.2, 1.2, 1.2, 0.1); k.pot(83, 28.8, 1.2, 1.3); k.table(77.4, 12.2, 80.4, 13.4, 1.2, 0.9);
    // overhead bunting and cables
    for (const [a, b] of [[[33, 5.4, 58], [55, 5.6, 60]], [[33, 5.6, 62], [55, 5.2, 57]], [[8, 5.6, 60], [15, 5.4, 63]], [[71, 5.6, 58], [78, 5.8, 61]], [[74, 5.4, 40], [81, 5.6, 42]], [[8, 5.4, 67], [15, 5.6, 66]]]) { const p = k.cable(a, b, 0.7, { r: 0.012, tint: '#efe6d6' }); const C = ['#e6b23c', '#d6406a', '#f3ece0', '#1f8a86', '#e07a3f']; const f = (p.length - 1) * 3; for (let i = 0; i < f; i++) { const t = (i + 0.5) / f * (p.length - 1), q = Math.floor(t), u = t - q, P = [0, 1, 2].map(j => p[q][j] + (p[q + 1][j] - p[q][j]) * u), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), hx = dx / l * 0.16, hz = dz / l * 0.16; k.card([[P[0] - hx, P[1] - 0.32, P[2] - hz], [P[0] + hx, P[1] - 0.32, P[2] + hz], [P[0] + hx, P[1], P[2] + hz], [P[0] - hx, P[1], P[2] - hz]], 'pennant', { tint: C[i % 5], wind: [0.07, 0.07, 0, 0] }); } }
    // painted signs
    const s = (a, x, y, z, w, d, o) => k.sign(a, x, y, z, w, w, d, o);
    s('A', 73.4, 4.6, 7, 2.4, 's', { tint: '#c8442e' }); s('B', 4, 4.8, 19, 2.4, 'e', { tint: '#c8442e' }); s('A', 73.2, 1.21, 17.6, 3, 'up', { tint: '#c8442e', a: 0.7 }); s('B', 15, 0.01, 21.6, 3, 'up', { tint: '#c8442e', a: 0.7 });
    k.sign('arrowA', 71, 2.6, 68.4, 1.6, 0.8, 'e', { tint: '#c8442e' }); k.sign('arrowB', 24, 2.6, 71, 1.6, 0.8, 's', { tint: '#c8442e' }); k.sign('arrowB', 31, 2.7, 26, 1.6, 0.8, 's', { tint: '#c8442e' }); k.sign('arrowA', 56.5, 2.7, 26, 1.6, 0.8, 's', { tint: '#c8442e' });
    // lanterns
    for (const [x, y, z] of [[44, 3.0, 67], [14.5, 3.9, 38], [14.5, 3.9, 47], [66, 3.4, 49], [44, -1.1, 30.5], [40, -1.1, 30.5], [48, -1.1, 30.5], [26, 2.6, 42.5], [44, 3.0, 20]]) { k.lathe(x, y - 0.42, z, [[0.0001, 0], [0.1, 0.02], [0.13, 0.16], [0.09, 0.3], [0.03, 0.36]], { tint: '#ffcf87', em: 2.6, segs: 10 }); k.tube([[x, y - 0.06, z], [x, y + 0.34, z]], 0.012, { tint: '#3a2f28', segs: 4 }); k.lamp(x, y - 0.3, z, '#ffb765', 3.4, 9); }
  },
  spawns: [[[36, 73], [40, 75], [44, 74], [48, 75], [52, 73], [38, 78], [44, 78], [50, 78]], [[38, 6], [41, 8], [44, 6.5], [47, 8], [50, 6], [39, 11], [44, 11.5], [49, 11]]],
  buy: [[32, 70, 56, 82], [34, 2, 54, 14]],
  sites: [
    { id: 'A', name: 'Granary', r: [66, 10.4, 81, 21.6], y: 1.2, c: [73.6, 1.2, 16.4], entries: [[77.5, 0.3, 31], [61, 0, 23], [60, 0.8, 9]], smokes: [[60, 0.8, 9], [81, 1.2, 11], [69, 1.2, 24]] },
    { id: 'B', name: 'Dye works', r: [7, 11.6, 22.6, 24.2], y: 0, c: [15, 0, 20], entries: [[13, 0, 31], [27.4, 0, 25.4], [28, 0, 9]], smokes: [[27, 0, 9], [23, 0, 18], [6, 0, 24]] }
  ],
  zones: [['Kiln camp', 32, 70, 56, 82], ['Pump court', 34, 2, 54, 14], ['Market', 33, 56, 55, 64], ['Market gate', 41, 64, 47, 70], ['Granary', 62, 8, 84, 30], ['Dye works', 4, 8, 26, 30], ['Dye hall', 6, 30, 23, 54], ['Dye lane', 8, 54, 15, 71], ['Potters row', 8, 71, 32, 78], ['Pot alley', 15, 60, 33, 64], ['Passage', 23, 41, 29, 44], ['Cloth street', 56, 70, 80, 77], ['Long', 71, 30, 81, 70], ['Loom house', 59, 44, 74, 54], ['Short', 54, 20.5, 66, 26], ['B gate', 26, 22.5, 34, 28], ['Pump alley', 42, 14, 46, 26], ['Weir lane A', 54, 7, 62, 11], ['Weir lane B', 26, 6.5, 34, 11], ['Well', 33, 28, 55, 52, -9, -0.6], ['Bridge', 40, 33, 48, 52, -0.5, 9], ['Rim', 29, 26, 59, 56]],
  routes: {
    A: [[[60, 74], [74.5, 66], [76, 52], [77.5, 34]], [[44, 62], [57, 48], [57, 34], [57.5, 24]], [[44, 60], [40, 48, -3], [44, 34, -4.5], [54, 29.3, -2], [57.6, 24]], [[44, 62], [58, 51], [66, 51], [77, 45], [77.5, 34]]],
    B: [[[20, 75], [11.5, 64], [11, 50], [13, 34]], [[44, 62], [31, 48], [30.5, 34], [30.5, 25.4]], [[24, 62], [31, 46], [26, 42.5], [14, 36]], [[44, 60], [40, 48, -3], [43, 34, -4.5], [34, 29.3, -2], [30.5, 25.4]]]
  },
  mid: [[44, 28], [31, 40], [57, 40], [36, 58]]
};
