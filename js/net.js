/* Fuseline: the line to the game server. Signing in, and one WebSocket for the room and the match. Where there is no
   server, for example when the game is opened as plain files, playing online is simply not offered. */
'use strict';
(() => {
  const WAITS = [0.3, 1, 2, 3, 5]; // seconds between attempts to get back in
  const GIVE_UP = 120;             // seconds without the server before saying so

  class Net {
    constructor() {
      this.me = null;       // the person signed in: { id, name, photo, look, kept }, see server/app.js
      this.online = false;  // the server can sign people in with their Coditas account
      this.guests = false;  // a name is enough; only on a developer's own machine
      this.version = '';    // of the game as this page loaded it
      this.stale = false;   // the server has a newer one
      this.code = '';       // the room we are in, or want to be in
      this.ws = null;
      this.up = false;
      this.wanted = false;
      this.tries = 0;
      this.heard = this.asked = this.lostAt = this.missed = 0;
      this.lag = null;      // milliseconds there and back
      this.hear = () => {}; // gets everything the server says about rooms, as { t, ... }
      this.take = null;     // gets the updates of a match, as bytes
      setInterval(() => this.beat(), 2000);
    }
    get offered() { return this.online || this.guests; }
    /* No word for a while: what is on screen is getting old. */
    get silent() { return !this.up || performance.now() - this.heard > 1500; }

    /* ---------- signing in ---------- */

    /* Gives up on a silent server after 5 seconds, or 15 when sending something. Counted in quarter seconds, because loading can
       freeze the page for longer than that while the answer is already here: a freeze, however long, counts as one. */
    async ask(path, body) {
      const stop = new AbortController(), o = { cache: 'no-store', signal: stop.signal };
      if (body) Object.assign(o, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      let left = body ? 60 : 20;
      const clock = setInterval(() => { if (!--left) stop.abort(); }, 250);
      try {
        const r = await fetch(path, o);
        if (!/json/.test(r.headers.get('content-type') || '')) throw new Error('no game server here');
        return await r.json();
      } finally { clearInterval(clock); }
    }
    /* Who is signed in and what the server offers. False when there is no server to ask. */
    async check() {
      try {
        const a = await this.ask('api/me');
        this.me = a.me;
        this.online = a.online;
        this.guests = a.guests;
        this.version ||= a.version;
        this.stale = a.version !== this.version;
        return true;
      } catch { return false; }
    }
    /* Off to Potato, Coditas' login service. It leads back to this page, and into the room in this.code. then: what to open
       there instead, see boot() in lobby.js. */
    signIn(then = '') {
      try { sessionStorage.setItem('fuseline.then', then); } catch { /* storage is off */ }
      location.href = `auth/login${this.code ? `?room=${this.code}` : ''}`;
    }
    /* With only a name. Gives '' when it worked, or what went wrong. */
    async guest(name) {
      try {
        const a = await this.ask('api/signin', { guest: name });
        this.me = a.me || null;
        return this.me ? '' : a.why;
      } catch { return 'The game server could not be reached. Please try again.'; }
    }
    async signOut() {
      this.close();
      this.me = null;
      await this.ask('api/signout', {}).catch(() => {});
    }

    /* ---------- the line ---------- */

    /* Open the line and keep it open, through dropped connections, until close(). */
    async connect() {
      clearTimeout(this.timer);
      this.wanted = true;
      this.lostAt ||= performance.now();
      const answered = await this.check();
      if (!this.wanted || this.ws) return;
      if (!answered) return this.again();
      if (this.stale || !this.me) return this.hear({ t: this.stale ? 'updated' : 'signin' });
      const u = new URL('ws', location.href);
      u.protocol = u.protocol.replace('http', 'ws');
      u.search = u.hash = '';
      const ws = this.ws = new WebSocket(u);
      ws.binaryType = 'arraybuffer';
      this.heard = this.asked = performance.now();
      this.missed = 0;
      ws.onmessage = e => { if (this.ws === ws) this.got(e.data); };
      ws.onclose = () => { if (this.ws === ws) this.dropped(); };
    }
    got(data) {
      this.heard = performance.now();
      if (typeof data !== 'string') { if (this.take) this.take(new Uint8Array(data)); return; }
      const m = JSON.parse(data);
      if (m.t === 'pong') {
        const d = this.heard - m.at;
        this.lag = this.lag === null ? d : this.lag * 0.7 + d * 0.3;
        return;
      }
      if (m.t === 'hello') { this.up = true; this.tries = this.lostAt = 0; }
      this.hear(m);
    }
    dropped() {
      const { ws, up } = this;
      this.ws = null;
      this.up = false;
      if (ws) ws.close();
      if (!this.wanted) return;
      if (up) this.hear({ t: 'down' });
      this.again();
    }
    again() {
      this.lostAt ||= performance.now();
      if (performance.now() - this.lostAt > GIVE_UP * 1000) { this.close(); return this.hear({ t: 'lost' }); }
      this.timer = setTimeout(() => this.connect(), WAITS[Math.min(this.tries++, WAITS.length - 1)] * 1000);
    }
    close() {
      const { ws } = this;
      clearTimeout(this.timer);
      this.wanted = this.up = false;
      this.ws = this.take = this.lag = null;
      this.tries = this.lostAt = 0;
      if (ws) ws.close(); // what was sent before this still goes out
    }
    /* Every two seconds: measure the way there and back, and notice a line that died without a word. That takes four beats
       and not eight seconds, for the same reason as above. */
    beat() {
      if (!this.ws) return;
      if (this.heard < this.asked) { if (++this.missed > 3) this.dropped(); return; }
      this.missed = 0;
      this.asked = performance.now();
      this.send({ t: 'ping', at: this.asked, lag: this.lag });
    }
    /* False when the line is down. */
    send(m) { if (this.up) this.ws.send(JSON.stringify(m)); return this.up; }
    post(bytes) { if (this.up) this.ws.send(bytes); }
  }
  Object.assign(FL, { Net });
})();
