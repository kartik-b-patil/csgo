/* Fuseline: writing to your squad during a match online. The server passes a line on to the writer's own squad only, so
   the other side's browsers never get it. Where everyone is for themselves there are no squads, and all can read it. */
'use strict';
(() => {
  const { h, MODES, SIDE, LINE } = FL;
  const STAY = 12000; // ms a line stays on the screen
  const KEPT = 50;    // lines that can be read back while writing

  class Chat {
    constructor(game) {
      this.g = game;
      this.open = false; // whether the person is writing
      this.opener = '';  // the key that opened it, while it may still be held down
      this.quiet = 0;    // when this person's messages are paid off, as on the server: see send()
      this.list = h('ol', { role: 'log', 'aria-label': 'Chat' });
      this.to = h('label', { htmlFor: 'say' });
      this.box = h('input', { type: 'text', id: 'say', maxLength: LINE, autocomplete: 'off', spellcheck: false,
        enterKeyHint: 'send', onblur: () => this.close() });
      this.form = h('form', { hidden: true, onsubmit: e => { e.preventDefault(); this.send(); } }, this.to, this.box);
      this.node = h('div.chat', { hidden: true }, this.list, this.form);
      game.ui.E.log.after(this.node);
    }

    /* A match is entered. back: only the line to the server was gone for a moment. */
    enter(sim, back) {
      if (back) return;
      this.close();
      this.list.replaceChildren();
      this.node.hidden = !sim.online;
      if (!sim.online) return;
      this.sides = !!MODES.find(m => m.id === sim.o.mode).teams;
      this.to.textContent = this.sides ? 'Squad' : 'Everyone';
      const { g } = this, key = FL.keyName(g.set.keys.chat || 'Enter');
      if (this.readers && !g.touch) g.ui.say(null, `Press ${key} to write to ${this.sides ? 'your squad' : 'everyone'}.`);
    }
    /* Whether anyone else would get to read it. */
    get readers() {
      const { own, lobby: { room } } = this.g;
      return !!room && room.seats.some((s, i) => s && i !== own.id && (!this.sides || i > 4 === own.id > 4));
    }

    /* ---------- writing ---------- */

    /* e: the key press that asks for it, if it was one. */
    start(e) {
      const { g } = this;
      if (!g.sim.online || this.open) return;
      if (e) e.preventDefault(); // or its letter would be the first one in the box
      if (!this.readers) return g.ui.say(null, `There is nobody else ${this.sides ? 'in your squad' : 'here'} to write to.`);
      if (g.menuUp) { g.shop(false); g.ui.close('orders'); }
      this.open = true;
      this.opener = e ? e.code : '';
      this.form.hidden = false;
      document.body.classList.add('typing');
      this.list.scrollTop = this.list.scrollHeight;
      this.box.focus({ preventScroll: true });
    }
    /* A key while writing. Letters go into the box by themselves, and Enter sends the form. */
    key(e) {
      if (e.isComposing) return; // the person is still choosing a character
      if (!e.repeat) this.opener = '';
      if (e.code === 'Escape') this.close();
      if (e.code === 'Tab' || (e.repeat && e.code === this.opener)) e.preventDefault();
    }
    close() {
      if (!this.open) return;
      this.open = false;
      this.box.value = '';
      this.box.blur();
      this.form.hidden = true;
      document.body.classList.remove('typing');
    }
    send() {
      const { g } = this, text = this.box.value.trim(), now = performance.now();
      if (text) {
        // Five at once, then one a second: the server drops the rest. If it cannot go now, the text stays in the box.
        if (this.quiet > now + 4000 || !g.net.send({ t: 'chat', text })) return g.snd('deny');
        this.quiet = Math.max(this.quiet, now) + 1100;
      }
      this.close();
    }

    /* ---------- reading ---------- */

    hear({ seat, text }) {
      const { g, list } = this;
      if (!g.playing || !g.sim.online) return;
      const p = g.sim.players[seat], end = list.scrollHeight - list.scrollTop - list.clientHeight < 8;
      const li = h('li', h(`b.${SIDE[p.team].cls}`, p.name), h('span', { dir: 'auto' }, text));
      list.append(li);
      setTimeout(() => li.classList.add('old'), STAY);
      while (list.children.length > KEPT) list.firstChild.remove();
      if (end) list.scrollTop = list.scrollHeight; // not while someone reads further up
      if (p !== g.own) g.snd('tick');
    }
  }
  Object.assign(FL, { Chat });
})();
