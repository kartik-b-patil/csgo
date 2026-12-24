/* Map: Bottle Yard. A pottery works at dusk, built round one great bottle-shaped oven.
   Small and quick, for Skirmish and Gun Ladder. */
'use strict';
FL.maps.bottleyard = {
  id: 'bottleyard', name: 'Bottle Yard', mode: 'ladder', blurb: 'A pottery at dusk, circling one great oven. Short sightlines, constant fights.',
  w: 52, d: 52, H: 6.5, seed: 14,
  sky: { sun: [0.78, 0.3, 0.46], sunCol: '#ff9d6b', sunPow: 2.7, top: '#3a3f7a', mid: '#c9788a', low: '#ffb98a', amb: 0.95, fog: '#c98f86', fogD: 0.006, cloud: 0.55, exposure: 1.15 },
  build(k) {
    const T = { trim: '#e9dcc8', base: { mat: 'brick', tint: '#8f5a48' }, baseH: 0.6, gap: 3, doors: 0.22, glass: '#ffe2a8', door: '#2f6a62', win: 'shutter', shutter: '#2f6a62' };
    const red = { ...T, mat: 'brick', tint: '#c97a5c' }, dark = { ...T, mat: 'brick', tint: '#a9614a' }, lime = { ...T, mat: 'plasterOld', tint: '#ecdcc2' }, moss = { ...T, mat: 'plasterOld', tint: '#8fb0a0', shutter: '#b5533a', door: '#b5533a' };
    const setts = { mat: 'paving', tint: '#b9a49a' }, clay = { mat: 'dirt', tint: '#c98f72' }, wood = { mat: 'planks', tint: '#a27a56' }, inn = { mat: 'brick', tint: '#c08a72' }, beam = { mat: 'planks', tint: '#7d5c42' };
    const house = (r, H, style) => ({ r, solid: true, H, style }), gate = (r, h, style, o = {}) => ({ r, roof: [h, 6.5], style, wall: inn, floor: setts, ceil: beam, trim: null, ...o });
    this.def = this;
    k.plan([
      house([0, 0, 26, 4], 7, red), house([26, 0, 52, 4], 6.5, lime), house([0, 0, 4, 26], 6.5, moss), house([0, 26, 4, 52], 7.2, dark), house([48, 0, 52, 26], 7, dark), house([48, 26, 52, 52], 6.5, red), house([0, 48, 28, 52], 6.5, lime), house([28, 48, 52, 52], 7.4, moss),
      { r: [4, 4, 48, 48], floor: setts },
      house([4, 15, 14, 17], 6.5, red), house([12.4, 4, 14, 17], 6.5, red), { r: [4, 4, 12.4, 15], roof: [3.4, 6.5], style: red, floor: wood, wall: inn, ceil: beam }, gate([12.4, 7.4, 14, 10.2], 2.6, red), gate([6.4, 15, 9.2, 17], 2.6, red),
      house([36, 35, 48, 37], 6.5, dark), house([36, 35, 38, 48], 6.5, dark), { r: [38, 37, 48, 48], roof: [3.4, 6.5], style: dark, floor: wood, wall: inn, ceil: beam }, gate([36, 41, 38, 43.8], 2.6, dark), gate([42, 35, 44.8, 37], 2.6, dark),
      { r: [36, 6, 48, 15], y: 1.1, floor: setts, riser: { mat: 'brick', tint: '#a9614a' } }, { r: [33, 9, 36, 12.4], ramp: ['e', 0, 1.1], steps: true, floor: setts }, { r: [40, 15, 43.6, 18], ramp: ['n', 0, 1.1], steps: true, floor: setts },
      { r: [5.4, 36, 15, 46.4], y: -0.7, floor: clay, riser: { mat: 'planks', tint: '#8a6a4e' } }, { r: [15, 39, 17, 42.4], ramp: ['e', -0.7, 0], floor: clay }, { r: [8.6, 34, 12, 36], ramp: ['n', -0.7, 0], floor: clay }
    ]);
    // the oven: a hollow bottle of brick with four doors
    const cx = 26, cz = 26, n = 16, prof = [[6.2, 0], [6.3, 2.5], [5.7, 5], [4.2, 7.6], [2.7, 9.8], [2.1, 12.4], [2.3, 13.6]], th = 0.8;
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) {
      if (j === 0 && i % 4 === 0) continue; const a0 = (i - 0.5) / n * 6.28319, a1 = (i + 0.5) / n * 6.28319, P = (a, r, y) => [cx + Math.cos(a) * r, y, cz - Math.sin(a) * r], [r0, y0] = prof[j], [r1, y1] = prof[j + 1], o = { mat: 'brick', tint: j > 4 ? '#8f5a48' : '#c4755a', nav: false };
      const A = P(a0, r0, y0), B = P(a1, r0, y0), C = P(a1, r1, y1), D = P(a0, r1, y1), E = P(a0, r0 - th, y0), F = P(a1, r0 - th, y0), G = P(a1, r1 - th, y1), H = P(a0, r1 - th, y1); k.solid([[A, B, C, D], [E, F, G, H], [A, B, F, E], [D, C, G, H], [A, D, H, E], [B, C, G, F]], o);
    }
    for (const h of [2.55, 5, 7.6]) { const r = h === 2.55 ? 6.3 : h === 5 ? 5.7 : 4.2; k.lathe(cx, h, cz, [[r - 0.02, -0.12], [r + 0.09, -0.1], [r + 0.09, 0.1], [r - 0.04, 0.12]], { mat: 'plate', tint: '#4a4340', segs: 32 }); }
    k.cyl(cx, cz, 1.5, 0, 1.15, { mat: 'brick', tint: '#8f5a48', segs: 16, top: { mat: 'brick', tint: '#8f5a48' } }); k.lathe(cx, 1.15, cz, [[1.1, 0], [0.9, 0.12], [0.0001, 0.2]], { tint: '#ff7a3c', em: 3.4, segs: 14 }); k.lamp(cx, 2.1, cz, '#ff7a3c', 9, 11);
    // ware boards, crates, pots
    const ware = (x0, z0, x1, z1, y, h) => { const long = x1 - x0 > z1 - z0; for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) k.boxVis(a - 0.05, y, b - 0.05, a + 0.05, y + h, b + 0.05, { mat: 'planks', tint: '#7d5c42' }); for (let q = 0.4; q < h; q += 0.62) { k.box(x0, y + q, z0, x1, y + q + 0.05, z1, { mat: 'planks', tint: '#a27a56', nav: false, mask: FL.SHOT | FL.NADE }); const L = long ? x1 - x0 : z1 - z0; for (let i = 0; i < L / 0.4 - 0.5; i++) { if (k.rng.chance(0.25)) continue; const s = k.rng.range(0.32, 0.5), a = 0.25 + i * 0.4; k.pot(long ? x0 + a : (x0 + x1) / 2, long ? (z0 + z1) / 2 : z0 + a, y + q + 0.05, s, { tint: k.rng.pick(['#e9dcc8', '#2f8f8a', '#b5533a', '#3a5f8f', '#d8a03a']) }); } } k.clip(x0, y, z0, x1, y + h, z1); };
    ware(17, 6, 22, 6.7, 0, 2.1); ware(30.6, 44.6, 34.6, 45.3, 0, 2.1); ware(4.3, 5, 5, 10, 0, 2.2); ware(47, 40, 47.7, 45, 0, 2.2); ware(18, 43, 18.7, 47, 0, 2.1);
    k.crate(18, 18, 0, 1.25, 0.7); k.crate(34.6, 33.6, 0, 1.25, 0.8); k.crate(33.8, 18.4, 0, 1.2, 0.2); k.crate(35, 18.6, 0, 0.9, 0.5); k.crate(17.6, 33.6, 0, 1.2, 0.3); k.crate(17.6, 33.6, 1.2, 0.85, 0.7); k.crate(6, 20, 0, 1.25, 0); k.crate(6.1, 21.4, 0, 1, 0.2); k.crate(46.4, 30, 0, 1.25, 0); k.crate(46.3, 28.6, 0, 1, 0.1); k.crate(27, 5.2, 0, 1.2, 0.1); k.crate(25, 46.6, 0, 1.2, 0); k.crate(41, 10, 1.1, 1.25, 0.1); k.crate(46.6, 7.4, 1.1, 1.2, 0); k.sacks(10, 26.4, 0, 4, 1.5, { tint: '#c9a88a' }); k.sacks(42.4, 24, 0, 4, 1.5, { tint: '#c9a88a' }); k.sacks(26, 38, 0, 4, 0, { tint: '#c9a88a' }); k.sacks(26, 13.4, 0, 4, 0, { tint: '#c9a88a' });
    k.mound(10, 41.6, 1.8, 1.1, -0.7, { mat: 'dirt', tint: '#c98f72' }); k.pot(13.6, 45, -0.7, 1.3); k.barrel(35.2, 47, 0, { tint: '#2f6a62' }); k.barrel(16, 5.4, 0, { tint: '#b5533a' }); k.table(6, 11.6, 9, 13, 0, 0.9); k.table(42, 44, 45.6, 45.4, 0, 0.9); for (const [x, z, s] of [[15.2, 12.6, 1.2], [32, 5.2, 1.1], [5.2, 31, 1.3], [46.8, 34, 1.2], [21, 46.8, 1], [37, 20, 1]]) k.pot(x, z, 0, s);
    for (const [x, z, dx, dz] of [[14.6, 20, 0.7, 0], [38, 32, -0.7, 0], [32, 14.6, 0, 0.7], [20, 37, 0, -0.7]]) k.post(x, z, 0, 3.6, '#ffb45e', 5, { dx, dz, r: 11, tint: '#3b3432' }); for (const [x, z] of [[8, 9.5], [43, 42.6]]) k.tubeLight(x - 0.6, z, x + 0.6, z, 3.3, '#ffd9a0', 10, { r: 14 });
    for (const [a, b] of [[[14, 5.4, 8], [36, 5.6, 14]], [[4, 5.6, 28], [20, 6.4, 25]], [[48, 5.6, 24], [31.6, 6.4, 27]]]) k.cable(a, b, 0.9); k.sign('kiln', 26, 3.6, 19.62, 0.1, 0.1, 'n', { a: 0 }); k.sign('potmark', 4.02, 3, 23, 2, 2, 'e', { tint: '#b5533a' }); k.sign('potmark', 47.98, 3, 21, 2, 2, 'w', { tint: '#e9dcc8' });
  },
  spawns: [[[7, 19.4], [10, 20], [8, 23], [6, 27], [9, 30], [16, 9], [18, 10.4], [24, 9]], [[45, 32.4], [42, 32], [44, 26.6], [45.6, 21], [42, 20.4], [34, 40], [32, 42], [28, 43.4]]],
  buy: [[4, 4, 48, 48], [4, 4, 48, 48]], zones: [['Oven', 20.6, 20.6, 31.4, 31.4], ['Glaze room', 4, 4, 14, 17], ['Packing room', 36, 35, 48, 48], ['Terrace', 36, 6, 48, 15], ['Clay pit', 5, 34, 17, 47], ['North yard', 14, 4, 36, 20], ['South yard', 17, 32, 36, 48], ['West yard', 4, 17, 20, 34], ['East yard', 32, 15, 48, 35]]
};
/* Map: Range. Somewhere to learn the guns. */
FL.maps.range = {
  id: 'range', name: 'Range', mode: 'range', blurb: 'Every weapon, endless ammo, moving targets.', w: 40, d: 66, H: 5.5, seed: 3,
  sky: { sun: [-0.5, 0.7, 0.5], sunCol: '#fff0d6', sunPow: 3.1, top: '#4a8fce', mid: '#bfe0ee', low: '#f0ead8', amb: 1.05, fog: '#dbe4e4', fogD: 0.004, cloud: 0.4, exposure: 0.95 },
  build(k) {
    const T = { trim: '#eef0ea', base: { mat: 'concrete', tint: '#b9beb8' }, gap: 4, doors: 0, win: 'none' }, teal = { ...T, mat: 'concrete', tint: '#7fb0a8' }, clay = { ...T, mat: 'concrete', tint: '#d99a7c' }; const gate = (r, h) => ({ r, roof: [h, 5.5], style: teal, wall: { mat: 'concrete', tint: '#d8d8cf' }, floor: { mat: 'concFloor' }, ceil: { mat: 'planks', tint: '#a58a6c' }, trim: null }); this.def = this;
    k.plan([{ r: [0, 0, 20, 66], solid: true, H: 5.5, style: teal }, { r: [20, 0, 40, 66], solid: true, H: 5.5, style: clay }, { r: [3, 3, 37, 52], floor: { mat: 'dirt', tint: '#d8c4a4' } }, { r: [3, 52, 37, 62], roof: [3.6, 5.5], style: teal, floor: { mat: 'concFloor', tint: '#c9ccc4' }, wall: { mat: 'concrete', tint: '#dfe2da' }, ceil: { mat: 'planks', tint: '#a58a6c' } }]);
    for (let x = 6; x <= 34; x += 4) k.pillar(x, 52.4, 0, 3.6, 0.14, { square: true, mat: 'planks', tint: '#8a6a4e', trim: '#8a6a4e' }); for (let x = 4; x < 36; x += 8) k.box(x + 0.6, 0, 51.6, x + 6, 0.95, 52.1, { mat: 'planks', tint: '#a27a56' });
    [[10, 42], [20, 32], [30, 22], [40, 12]].forEach(([d, z]) => { for (const x of [3.6, 36.4]) { k.box(x - 0.06, 0, z - 0.06, x + 0.06, 1.7, z + 0.06, { mat: 'planks', nav: false }); k.sign('d' + d, x, 1.9, z + 0.02, 1, 0.6, 's', { tint: '#20353a' }); } k.sign('line', 20, 0.01, z, 33, 0.16, 'up', { tint: '#ffffff', a: 0.55 }); });
    k.crate(12, 34, 0, 1.2, 0.2); k.crate(27, 27, 0, 1.2, 0.1); k.crate(18, 18, 0, 1.3, 0.3); k.crate(8, 24, 0, 1.2, 0); k.crate(31, 38, 0, 1.2, 0.2); k.sacks(22, 40, 0, 4, 0); k.sacks(14, 26, 0, 4, 0.1); k.sacks(26, 14, 0, 4, 0); k.barrel(33, 30); k.barrel(6, 36, 0, { tint: '#2f7f7a' }); k.mound(20, 6.4, 5, 2.4, 0, { mat: 'dirt', tint: '#cbb08a' }); k.mound(9, 6, 4.4, 2, 0, { mat: 'dirt', tint: '#cbb08a' }); k.mound(31, 6, 4.4, 2.1, 0, { mat: 'dirt', tint: '#cbb08a' }); for (const x of [10, 20, 30]) k.tubeLight(x - 1, 57, x + 1, 57, 3.4, '#fff4dc', 3.4, { r: 10 }); k.table(5, 59.4, 12, 60.8, 0, 0.9); k.table(28, 59.4, 35, 60.8, 0, 0.9);
  },
  spawns: [[[20, 55], [18, 55]], [[20, 30], [16, 30]]], dummies: [[12, 40], [27, 36], [20, 30], [8, 21], [31, 19], [21, 11]], buy: [[3, 3, 37, 62], [3, 3, 37, 62]], zones: [['Firing line', 3, 52, 37, 62], ['Range', 3, 3, 37, 52]]
};
