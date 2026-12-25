/* Fuseline: playing with friends. One sheet to sign in and to create or join a room, and one for the room itself:
   the invite link, who sits where, and what the host wants to play. */
'use strict';
(() => {
  const { h, ico, MODES, LEN, SIDE, SKILL } = FL;
  const PLAYABLE = MODES.filter(m => m.id !== 'range');
  /* Redraw a part of a sheet only when something in it has changed, so a click or the focus in it is not lost. */
  const redraw = (box, key, make) => {
    const k = JSON.stringify(key);
    if (box.key === k) return;
    box.key = k;
    box.replaceChildren(...[make()].flat().filter(Boolean));
  };

  class Lobby {
    constructor(game) {
      this.g = game;
      this.ui = game.ui;
      this.net = game.net;
      this.room = null;     // as the server last described it
      this.note = '';       // something to tell the person on the next sheet
      this.opening = false; // waiting for the server to let us in
      this.net.hear = m => this.hear(m);
    }
    get host() { return !!this.room && this.room.host === this.net.me.id; }
    get link() { return `${location.origin}${location.pathname}?room=${this.room.code}`; }

    /* ---------- what the server says ---------- */

    hear(m) {
      const { g, net, ui } = this;
      switch (m.t) {
        case 'hello':
          net.me = m.me;
          net.send(net.code ? { t: 'join', code: net.code } : { t: 'create' });
          break;
        case 'room': {
          const first = !this.room;
          if (!first) this.news(this.room.seats, m.seats);
          this.room = m;
          this.opening = false;
          net.code = m.code;
          this.address(m.code);
          if (!m.match && g.begun) g.ended(); // it ended while the line was down
          if (first) this.show(); else this.draw();
          break;
        }
        case 'begin': this.note = ''; g.online(m); break;
        case 'chat': g.chat.hear(m); break;
        case 'end': this.note = m.why; g.ended(); this.draw(); break;
        case 'down': this.draw(); break;
        case 'updated':
          this.out('');
          ui.stop('There is a new version of the game', 'Reload the page to get it.', ui.btn('Reload', () => location.reload(), 'main'));
          break;
        case 'lost': this.out('The game server cannot be reached. Check your connection, then try again.'); break;
        case 'signin': ui.greet(); this.out('Please sign in again.'); break;
        default: this.out(m.why); // not let in, or sent away
      }
    }
    /* During a match: who comes and goes. */
    news(was, now) {
      const { g, ui, net } = this, find = (L, s) => L.find(o => o && o.id === s.id);
      if (!g.playing || !g.sim.online) return;
      const say = (s, what) => { if (s.id !== net.me.id) ui.say(null, `${s.name} ${what}.`); };
      for (const s of was.filter(Boolean)) if (!find(now, s)) say(s, 'has left');
      for (const s of now.filter(Boolean)) {
        const old = find(was, s);
        if (!old) say(s, 'has joined'); else if (old.on !== s.on) say(s, s.on ? 'is back' : 'lost the connection');
      }
    }
    /* We are no longer in a room, and this is why. */
    out(why) {
      this.forget(why);
      this.ui.close('room');
      if (this.g.begun) this.g.ended(); else this.show();
    }
    /* The person leaves the room, and the match with it. */
    quit() {
      this.net.send({ t: 'leave' });
      this.forget('');
      if (this.g.playing) this.g.leave(); else this.ui.close('room');
    }
    forget(note) {
      this.net.close();
      this.net.code = '';
      this.room = null;
      this.opening = false;
      this.note = note;
      this.address('');
    }
    /* The page's address is the invite link, so a reload leads back into the room. */
    address(code) {
      try { history.replaceState(null, '', code ? `?room=${code}` : location.pathname); } catch { /* not allowed inside a frame */ }
    }

    /* ---------- getting into a room ---------- */

    /* Once, when the main menu is up: the person may have come through an invite link, or be back from signing in. */
    boot() {
      const { net } = this, asked = new URLSearchParams(location.search), back = asked.get('signin'), failed = back === 'failed' && 'Signing in did not work. Please try again.';
      const [code] = /^[A-Z0-9]{6}$/i.exec(asked.get('room') || '') || [''];
      let then = '';
      try {
        then = sessionStorage.getItem('fuseline.then');
        sessionStorage.removeItem('fuseline.then');
      } catch { /* storage is off */ }
      if (!code && !back) return;
      net.code = code.toUpperCase();
      this.address(net.code);
      if (!net.offered) this.forget('Playing online is not available right now. Please try the link again later.');
      else if (back && !code && then === 'character') return this.g.character.open(failed || '');
      else if (failed) this.note = failed;
      this.friends();
      if (net.offered && net.me && net.code) this.enter();
    }
    /* What belongs on top of the main menu: the room, or something that has to be said. */
    show() {
      if (this.g.begun || !this.ui.is('home')) return;
      if (this.room) this.openRoom(); else if (this.note) this.friends(); else this.ui.close('friends');
    }
    friends() {
      const { ui } = this;
      if (!ui.is('friends')) {
        this.sheet = h('div.friends');
        const back = () => this.back();
        ui.open('friends', h('div.scrim', ui.panel('Play with friends', this.sheet, null, 'slim', back)), { focus: false, back });
      }
      this.draw();
    }
    back() {
      this.forget('');
      this.ui.close('friends');
    }
    /* Ask for the room in net.code, or for a new one. */
    enter() {
      this.opening = true;
      this.note = '';
      this.draw();
      this.net.connect();
    }
    draw() {
      if (this.ui.is('room')) return this.drawRoom();
      if (!this.ui.is('friends')) return;
      const { me, code, offered } = this.net, note = this.note && h('p.warn', { role: 'status' }, this.note);
      const parts = !offered ? [] : this.opening ? [h('p.lead', { role: 'status' }, code ? `Joining room ${code}.` : 'Opening a room.')]
        : me ? this.choose(me) : this.signIn(code ? `You are invited to room ${code}. Sign in to join.`
          : 'Up to ten people in one match, five a side. Bots can take the empty seats.', '', why => {
          this.note = why;
          if (!why && this.net.code) this.enter(); else this.draw();
        });
      this.sheet.replaceChildren(...[note, ...parts].filter(Boolean));
    }
    /* What a sheet needs to sign someone in. then: where to go on after coming back from Potato. done gets '', or why it did
       not work, when no such trip was needed. */
    signIn(lead, then, done) {
      const { net, ui } = this;
      const name = h('input', { type: 'text', maxLength: 18, required: true, placeholder: 'Any name', 'aria-label': 'Your name' });
      const guest = async e => {
        e.preventDefault();
        const why = await net.guest(name.value);
        ui.greet();
        done(why);
      };
      return [
        h('p.lead', lead),
        net.online ? ui.btn('Sign in with Coditas', () => net.signIn(then), 'main') : null,
        net.guests ? h('form.ask', { onsubmit: guest }, name, h('button.btn', 'Sign in as a guest')) : null,
        h('p.small', net.online ? 'You need a Coditas account. People in your room see your first name, the first letter of your last '
          + 'name, your Google picture and your character. The server keeps only the character you make, and your photo if you add '
          + 'one, until you delete it.'
          : 'Signing in with Coditas is not set up on this copy of the game, so any name will do.'),
      ];
    }
    choose(me) {
      const { net, ui } = this, hint = 'Code or invite link';
      const code = h('input', { type: 'text', placeholder: hint, 'aria-label': hint, spellcheck: false, autocomplete: 'off' });
      const join = e => {
        e.preventDefault();
        const m = /room=([a-z0-9]{6})/i.exec(code.value) || /^\s*([a-z0-9]{6})\s*$/i.exec(code.value);
        if (!m) { this.note = 'That is not a room code. It has six letters and numbers.'; return this.draw(); }
        net.code = m[1].toUpperCase();
        this.enter();
      };
      const out = async () => { await net.signOut(); ui.greet(); this.forget(''); this.draw(); };
      return [
        h('div.whoami', ui.face(me), h('strong', me.name), ui.btn('Sign out', out, 'small')),
        ui.btn('Create a room', () => { net.code = ''; this.enter(); }, 'main'),
        h('form.ask', { onsubmit: join }, code, h('button.btn', 'Join')),
      ];
    }

    /* ---------- the room ---------- */

    openRoom() {
      const { ui } = this;
      if (!ui.is('room')) {
        ui.close('friends');
        const link = h('input', { type: 'text', readOnly: true, value: this.link, 'aria-label': 'Invite link' });
        link.addEventListener('focus', () => link.select());
        const share = () => navigator.share({ title: 'Fuseline', url: this.link }).catch(() => {}); // closing it is fine
        const p = this.parts = { note: h('div'), seats: h('div.seats'), set: h('div.roomset'), foot: h('div.roomfoot') };
        ui.open('room', h('div.scrim', ui.panel(`Room ${this.room.code}`, [
          h('div.invite', h('span', 'Send this link to your friends'), link, this.copyButton('main'),
            navigator.share ? ui.btn('Share', share) : null),
          p.note, p.seats, p.set], p.foot, 'big', null)), { focus: false, back: null });
      }
      this.drawRoom();
    }
    copyButton(cls) {
      const say = 'Copy invite link', b = this.ui.btn(say, async () => {
        try {
          await navigator.clipboard.writeText(this.link);
          b.textContent = 'Copied';
        } catch { b.textContent = 'Please copy the address of this page'; }
        setTimeout(() => { b.textContent = say; }, 2500);
      }, cls);
      return b;
    }
    drawRoom() {
      const { room, parts: p, host } = this, { set, seats, match } = room, { up } = this.net;
      const M = PLAYABLE.find(m => m.id === set.mode);
      const say = up ? this.note : 'The connection was lost. Trying to get back in.';
      redraw(p.note, say, () => say && h('p.warn', { role: 'status' }, say));
      redraw(p.seats, [seats, room.host, M.teams, !!match, set.skill < 0], () => {
        const list = sq => h('ol', seats.slice(sq * 5, sq * 5 + 5).map((s, i) => this.seat(s, sq * 5 + i)));
        const side = sq => h(`div.${SIDE[sq].cls}`, h('h3', ico(SIDE[sq].cls), SIDE[sq].name), list(sq));
        return M.teams ? [side(0), side(1)] : [list(0), list(1)];
      });
      redraw(p.set, [set, host, !!match], () => (host && !match ? this.settings(set, M) : this.summary(set, M)));
      redraw(p.foot, [room.host, seats, match, up, set], () => this.foot(M, match, up));
    }
    seat(s, i) {
      const { net, ui, room } = this;
      if (!s) {
        const sit = ui.btn('Sit here', () => net.send({ t: 'sit', seat: i }), 'small', { disabled: !!room.match });
        return h('li.free', h('span.face', '·'), h('span', room.set.skill < 0 ? 'Empty' : 'Bot'), sit);
      }
      const mine = s.id === net.me.id, remove = () => net.send({ t: 'kick', id: s.id });
      return h(`li${mine ? '.me' : ''}${s.on ? '' : '.off'}`, ui.face(s), h('strong', s.name),
        h('small', [mine && 'You', s.id === room.host && 'Host', !s.on && 'Reconnecting'].filter(Boolean).join(', ')),
        this.host && !mine ? ui.btn('Remove', remove, 'small', { 'aria-label': `Remove ${s.name}` }) : null);
    }
    lengths(M) { return (M.rounds ? LEN.rounds : LEN.time).map(([, v]) => (M.rounds ? `${v} rounds` : `${v / 60} minutes`)); }
    /* The host picks. The server has the last word and tells everyone, which redraws this. */
    settings(set, M) {
      const { ui, net } = this;
      const pick = (label, key, options, note) => ui.field(label, ui.choice(label, options, () => set[key], v => {
        set[key] = v;
        net.send({ t: 'set', set: { [key]: v } });
      }), note);
      return [
        pick('Mode', 'mode', PLAYABLE.map(m => [m.name, m.id]), M.line),
        pick('Map', 'map', M.maps.map(id => [FL.maps[id].name, id]), FL.maps[set.map].blurb),
        pick('Bots', 'skill', [['None', -1], ...SKILL.map((k, i) => [k.name, i])],
          set.skill < 0 ? 'Empty seats stay empty.' : 'They take the empty seats.'),
        pick('Length', 'len', this.lengths(M).map((n, i) => [n, i]), M.rounds ? 'Sides swap at half time.' : ''),
        M.teams ? ui.toggle('Friendly fire', 'ff', set, () => net.send({ t: 'set', set: { ff: set.ff } })) : null,
      ];
    }
    summary(set, M) {
      const extra = [set.skill < 0 ? 'no bots' : `${SKILL[set.skill].name} bots`, this.lengths(M)[set.len],
        M.teams && `friendly fire ${set.ff ? 'on' : 'off'}`];
      const title = h('strong', `${M.name} on ${FL.maps[set.map].name}`);
      return [h('p.lead', title, `, ${extra.filter(Boolean).join(', ')}.`), h('p.small', M.line)];
    }
    foot(M, match, up) {
      const { net, ui, room } = this, boss = room.seats.find(s => s && s.id === room.host);
      const enough = FL.enough(room.set, room.seats.flatMap((s, i) => (s ? [i] : [])));
      const start = match ? h('p', 'The last match is just closing.') : !this.host ? h('p', `${boss.name} starts the match.`)
        : ui.btn('Start match', e => { e.currentTarget.disabled = true; net.send({ t: 'start' }); }, 'main',
          { disabled: !up || !enough });
      const need = M.teams ? 'each side needs someone' : 'it takes two people';
      return [start, !match && !enough && h('p', `Without bots, ${need} to start.`),
        ui.btn('Leave the room', () => this.quit()), ui.btn('Settings', () => ui.settings()),
        ui.btn('How to play', () => ui.help())];
    }
  }
  Object.assign(FL, { Lobby });
})();
