/* Fuseline: arsenal. Angles are degrees, distances metres, prices in credits.
   climb / sway shape the spray: how far the muzzle rises and how wide it wanders. */
'use strict';
(() => {
  const { Rng, DEG } = FL;
  const W = {};
  const add = (id, name, cls, o) => { W[id] = { id, name, cls, team: null, rew: 300, drw: 0.75, jmp: 7, cr: 0.72, rec: 9, pellets: 1, pen: 1, fall: 0.985, auto: true, sway: 1, climb: 4, seed: id.length * 31 + id.charCodeAt(0), ...o }; };
  const pistol = { slot: 2, drw: 0.55, spd: 6.0, auto: false, pen: 0.7, fall: 0.955, mov: 1.4, spr: 0.42, inc: 0.55, climb: 3.2, sway: 0.7 };
  add('wick', 'Wick 9', 'pistol', { ...pistol, team: 0, price: 200, dmg: 29, ap: 0.48, rpm: 400, mag: 20, res: 120, rel: 2.2, desc: 'Kiln sidearm. Quick, light, twenty rounds.' });
  add('minnow', 'Minnow', 'pistol', { ...pistol, team: 1, price: 200, dmg: 34, ap: 0.5, rpm: 350, mag: 13, res: 52, rel: 2.1, spr: 0.3, quiet: true, desc: 'Weir sidearm. Suppressed and very accurate.' });
  add('twins', 'Twin Sparks', 'pistol', { ...pistol, price: 300, dmg: 37, ap: 0.56, rpm: 460, mag: 30, res: 120, rel: 3.6, spr: 0.6, dual: true, desc: 'One in each hand. Thirty rounds, slow to reload.' });
  add('ferrule', 'Ferrule', 'pistol', { ...pistol, price: 500, dmg: 38, ap: 0.8, rpm: 400, mag: 14, res: 56, rel: 2.2, desc: 'Hard-tipped rounds that shrug off armour.' });
  add('sprat', 'Sprat', 'pistol', { ...pistol, price: 500, dmg: 31, ap: 0.62, rpm: 800, mag: 18, res: 72, rel: 2.1, auto: true, inc: 0.6, climb: 7, sway: 1.8, spr: 0.75, desc: 'Fully automatic and hard to hold on target.' });
  add('hob', 'Hob', 'pistol', { ...pistol, price: 700, dmg: 57, ap: 0.93, rpm: 225, mag: 7, res: 35, rel: 2.2, inc: 2.6, climb: 5.5, spr: 0.34, mov: 3.2, spd: 5.85, pen: 1.4, fall: 0.965, desc: 'A hand cannon. One clean headshot ends it.' });
  add('prod', 'Prod', 'pistol', { slot: 2.5, price: 200, dmg: 220, ap: 1, rpm: 60, mag: 1, res: 0, rel: 9, spd: 5.6, auto: false, spr: 1, mov: 0, inc: 0, range: 4.4, rew: 100, desc: 'A shock tool. One charge, arm’s reach.' });

  const smg = { slot: 1, spd: 6.05, rew: 600, fall: 0.94, mov: 1.7, spr: 0.62, inc: 0.2, climb: 4.6, sway: 1.7, pen: 0.8 };
  add('gnat', 'Gnat', 'smg', { ...smg, price: 1100, dmg: 27, ap: 0.57, rpm: 860, mag: 32, res: 128, rel: 1.9, desc: 'Cheap, fast and happy on the move.' });
  add('tern', 'Tern', 'smg', { ...smg, price: 1450, dmg: 28, ap: 0.62, rpm: 780, mag: 30, res: 120, rel: 2.3, climb: 3.8, sway: 1.1, quiet: true, desc: 'Suppressed. The easiest spray in the shop.' });
  add('thresher', 'Thresher', 'smg', { ...smg, price: 2350, dmg: 27, ap: 0.7, rpm: 880, mag: 50, res: 100, rel: 3.2, spd: 5.75, desc: 'Fifty rounds for holding a doorway.' });

  add('doorman', 'Doorman', 'shotgun', { slot: 1, price: 1050, dmg: 25, ap: 0.5, rpm: 72, mag: 8, res: 32, rel: 0.5, shells: true, pellets: 9, spr: 2.7, mov: 0.6, inc: 0, climb: 5, spd: 5.6, rew: 900, fall: 0.72, auto: false, pen: 0.3, desc: 'Pump action. Settles arguments up close.' });
  add('bellows', 'Bellows', 'shotgun', { slot: 1, price: 2000, dmg: 20, ap: 0.8, rpm: 171, mag: 7, res: 32, rel: 0.45, shells: true, pellets: 6, spr: 2.9, mov: 0.5, inc: 0.5, climb: 4, spd: 5.45, rew: 900, fall: 0.74, pen: 0.3, desc: 'Self-loading. Breathes in, breathes out.' });

  const rifle = { slot: 1, spd: 5.5, spr: 0.3, mov: 5.2, inc: 0.17, pen: 2, fall: 0.985, drw: 1 };
  add('jackdaw', 'Jackdaw', 'rifle', { ...rifle, team: 0, price: 1800, dmg: 30, ap: 0.77, rpm: 660, mag: 35, res: 90, rel: 2.9, climb: 7.2, sway: 3, desc: 'Kiln’s budget rifle. Thirty-five rounds.' });
  add('stoat', 'Stoat', 'rifle', { ...rifle, team: 1, price: 2050, dmg: 31, ap: 0.7, rpm: 660, mag: 25, res: 90, rel: 2.8, climb: 5.4, sway: 1.8, spd: 5.65, desc: 'Weir’s budget rifle. Compact and tidy.' });
  add('brand', 'Brand', 'rifle', { ...rifle, team: 0, price: 2700, dmg: 37, ap: 0.77, rpm: 600, mag: 30, res: 90, rel: 2.45, climb: 8.4, sway: 3.4, desc: 'Kiln’s main rifle. Kicks hard, drops a helmet in one.' });
  add('heron', 'Heron', 'rifle', { ...rifle, team: 1, price: 2950, dmg: 33, ap: 0.71, rpm: 670, mag: 30, res: 90, rel: 2.9, climb: 6.3, sway: 2.3, spr: 0.25, desc: 'Weir’s main rifle. Accurate, with a calm spray.' });
  add('osprey', 'Osprey', 'rifle', { ...rifle, price: 3200, dmg: 31, ap: 0.9, rpm: 610, mag: 30, res: 90, rel: 3.1, climb: 6.6, sway: 2.5, zoom: [40], spd: 5.35, zspr: 0.12, desc: 'A rifle with a short scope for long streets.' });

  const sniper = { slot: 1, cls: 'sniper', auto: false, inc: 0, rew: 100, fall: 0.992, drw: 1.2, mov: 9, spr: 3.6, zspr: 0.03, pen: 2.6 };
  add('plover', 'Plover', 'sniper', { ...sniper, price: 1700, dmg: 86, ap: 0.86, rpm: 48, mag: 10, res: 60, rel: 3.4, zoom: [38, 15], spd: 5.85, climb: 3, spr: 1.8, rew: 300, desc: 'Light sniper. Quick on its feet, deadly to the head.' });
  add('longwick', 'Longwick', 'sniper', { ...sniper, price: 4750, dmg: 118, ap: 0.97, rpm: 41, mag: 5, res: 30, rel: 3.6, zoom: [38, 11], spd: 5.0, climb: 5, desc: 'One round above the waist is enough.' });
  add('metronome', 'Metronome', 'sniper', { ...sniper, price: 5000, dmg: 80, ap: 0.83, rpm: 240, mag: 20, res: 90, rel: 3.3, zoom: [38, 14], spd: 5.0, auto: true, inc: 0.5, climb: 5.5, rew: 300, zspr: 0.08, desc: 'A self-loading marksman rifle. Keeps time.' });
  add('dray', 'Dray', 'mg', { slot: 1, price: 4200, dmg: 33, ap: 0.8, rpm: 750, mag: 100, res: 200, rel: 5.6, spd: 4.85, spr: 0.55, mov: 5, inc: 0.12, climb: 7.5, sway: 4, pen: 2, drw: 1.2, desc: 'A hundred rounds on a belt. Heavy as a horse.' });

  add('blade', 'Blade', 'melee', { slot: 3, dmg: 40, ap: 0.85, rpm: 120, spd: 6.35, rew: 1500, range: 1.75, drw: 0.5, auto: true, spr: 0, mov: 0, inc: 0, desc: 'Fastest thing to run with.' });
  const nade = { slot: 4, cls: 'nade', spd: 6.2, drw: 0.5, auto: false, spr: 0, mov: 0, inc: 0 };
  add('frag', 'Frag', 'nade', { ...nade, price: 300, max: 1, desc: 'Bursts after a short fuse.' });
  add('flash', 'Flash', 'nade', { ...nade, price: 200, max: 2, desc: 'Blinds and deafens anyone facing it.' });
  add('smoke', 'Smoke', 'nade', { ...nade, price: 300, max: 1, desc: 'Fills a doorway with cover for eighteen seconds.' });
  add('burner', 'Burner', 'nade', { ...nade, price: 450, max: 1, desc: 'Floods the ground with fire. Smoke puts it out.' });
  add('decoy', 'Decoy', 'nade', { ...nade, price: 50, max: 1, desc: 'Fakes gunfire to pull attention away.' });
  add('charge', 'Fuse charge', 'charge', { slot: 5, spd: 6.2, drw: 0.6, auto: true, spr: 0, mov: 0, inc: 0, desc: 'Plant it at A or B.' });

  const GEAR = {
    vest: { id: 'vest', name: 'Plate vest', cls: 'gear', price: 650, desc: 'Softens hits to the body.' },
    helm: { id: 'helm', name: 'Vest and helmet', cls: 'gear', price: 1000, desc: 'Body and head protection.' },
    cutter: { id: 'cutter', name: 'Line cutter', cls: 'gear', price: 400, team: 1, desc: 'Cuts the fuse in half the time.' }
  };

  /* Spray pattern: cumulative [pitch, yaw] offset in radians for the nth shot. Fixed per gun, so it can be learned. */
  for (const w of Object.values(W)) {
    if (!w.mag) continue;
    const r = new Rng(w.seed * 7919), ph = r.range(0, 6.28), dir = r.chance(0.5) ? 1 : -1, sp = r.range(0.32, 0.46), start = 4 + r.int(3), P = [[0, 0]];
    for (let i = 1; i <= w.mag + 1; i++) {
      const up = w.climb * (1 - Math.exp(-i / 4.6)) * (1 + 0.02 * r.gauss()), q = Math.max(0, i - start);
      const side = w.sway * (Math.sin(q * sp + (q ? 0.25 : 0)) * dir * Math.min(1, q / 5) + 0.12 * Math.sin(i * 1.7 + ph) * Math.min(1, i / 3));
      P.push([up * DEG, side * DEG]);
    }
    w.pat = P;
  }
  FL.recoil = (w, s) => {
    if (!w.pat || s <= 0) return [0, 0];
    const i = Math.min(w.pat.length - 1, Math.floor(s)), j = Math.min(w.pat.length - 1, i + 1), t = Math.min(1, s - i);
    return [w.pat[i][0] + (w.pat[j][0] - w.pat[i][0]) * t, w.pat[i][1] + (w.pat[j][1] - w.pat[i][1]) * t];
  };
  FL.SHOP = [
    { key: 'pistol', name: 'Sidearms', items: ['wick', 'minnow', 'twins', 'ferrule', 'sprat', 'hob'] },
    { key: 'smg', name: 'Close range', items: ['gnat', 'tern', 'thresher', 'doorman', 'bellows'] },
    { key: 'rifle', name: 'Rifles', items: ['jackdaw', 'stoat', 'brand', 'heron', 'osprey'] },
    { key: 'sniper', name: 'Long range', items: ['plover', 'longwick', 'metronome', 'dray'] },
    { key: 'nade', name: 'Throwables', items: ['flash', 'smoke', 'frag', 'burner', 'decoy'] },
    { key: 'gear', name: 'Gear', items: ['vest', 'helm', 'cutter', 'prod'] }
  ];
  FL.LADDER = ['gnat', 'tern', 'thresher', 'doorman', 'bellows', 'jackdaw', 'stoat', 'brand', 'heron', 'osprey', 'dray', 'plover', 'longwick', 'twins', 'hob', 'sprat', 'blade'];
  Object.assign(FL, { W, GEAR });
})();
