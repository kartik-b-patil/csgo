/* How well the bots aim. */
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Sim, Brains, SKILL, DT, buildMap } = require('../server/engine.js');

/* The share of a bot's shots that hit someone who walks to and fro in the open and does not shoot back. */
function hits(skill, away) {
  const { def, k, nav } = buildMap('range'), [[x, z]] = def.spawns[0];
  let shots = 0, hit = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const s = new Sim({ def, k, nav: nav.twin() }, { mode: 'team', size: 1, skill, seed, length: 1e6 });
    new Brains(s);
    s.start();
    const [bot, you] = s.players;
    you.bot = null;
    s.place(bot, x, z, 0);
    s.place(you, x, z - away, Math.PI);
    s.give(bot, 'heron');
    bot.bot.round();
    bot.bot.go = () => 99; // it stays about there
    s.hurt = (p, by) => { if (p === you && by === bot) hit++; }; // nobody loses any health
    for (let n = 0; n < 8 / DT; n++) {
      you.cmd.s = Math.floor((n + seed * 7) / 40) % 3 - 1;
      bot.item.res = 90;
      s.step();
      for (const e of s.ev.splice(0)) if (e.t === 'shot' && e.p === bot) shots++;
    }
  }
  return hit / shots;
}

test('bots miss a good part of their shots, and better ones miss less', () => {
  const share = SKILL.map((_, skill) => (hits(skill, 12) + hits(skill, 20)) / 2), most = [0.25, 0.4, 0.5, 0.65];
  const said = SKILL.map((k, i) => `${k.name} ${(share[i] * 100).toFixed(0)}%`).join(', ');
  share.forEach((v, i) => {
    assert.ok(v < most[i], `${said}: ${SKILL[i].name} should stay below ${most[i] * 100}%`);
    assert.ok(!i || v > share[i - 1], said);
  });
});
