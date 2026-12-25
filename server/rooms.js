/* Rooms: up to ten people, their seats, and the match they play. A room is found by its code, which is part of the
   link people share. Rooms live in memory only, so a restart of the server ends them.

   Browsers talk to the server over a WebSocket. Requests and answers are short JSON messages with a type `t`;
   everything during a match (inputs one way, updates the other) is binary, see js/wire.js. */
'use strict';
const crypto = require('node:crypto');
const { WebSocketServer } = require('ws');
const FL = require('./engine.js');
const { Match, run, stop } = require('./match.js');

const SEATS = 10;                                   // 0 to 4 start as Kiln, 5 to 9 as Weir
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  // no 0 and O, no 1, I and L
const MOST_ROOMS = 40;
const MODES = FL.MODES.filter(m => m.id !== 'range');
const squad = m => (m.seat > 4 ? 1 : 0);

class Room {
  constructor(lobby, code) {
    this.lobby = lobby;
    this.code = code;
    this.host = null;
    this.members = []; // in the order they came
    this.away = new Set(); // people the host has sent away
    this.set = { mode: 'sabotage', map: 'stepwell', skill: 1, len: 0, ff: false }; // skill -1: no bots
    this.match = null;
    this.playing = false;
  }

  /* ---------- people ---------- */

  at(seat) { return this.members.find(m => m.seat === seat); }
  /* A free seat in the smaller squad. */
  freeSeat() {
    const count = [0, 1].map(sq => this.members.filter(m => squad(m) === sq).length);
    const order = count[1] < count[0] ? [5, 6, 7, 8, 9, 0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    return order.find(i => !this.at(i));
  }
  add(client) {
    const m = { user: client.user, client, seat: this.freeSeat(), hand: null, ready: false, timer: null };
    this.members.push(m);
    if (!this.host) this.host = m;
    client.member = m;
    m.room = this;
    if (this.match) m.hand = this.match.sit(m.seat, m.user);
    return m;
  }
  /* Someone is back after their connection dropped, or after reloading the page. */
  attach(m, client) {
    clearTimeout(m.timer);
    m.user = client.user;
    if (m.hand) m.hand.seat.look = m.user.look; // they may have changed their character meanwhile
    m.client = client;
    client.member = m;
    m.ready = false;
  }
  /* Their seat is kept for a while. A bot plays for them or, without bots, their body stands still. */
  detach(m) {
    m.client = null;
    m.ready = false;
    if (this.match) this.match.disconnect(m.hand);
    m.timer = setTimeout(() => this.remove(m), this.lobby.keep);
    this.tell();
    this.tryStart();
  }
  remove(m) {
    if (!this.members.includes(m)) return;
    clearTimeout(m.timer);
    this.members = this.members.filter(o => o !== m);
    if (this.match) this.match.leave(m.hand);
    if (m.client) m.client.member = null;
    if (this.host === m) this.host = this.members.find(o => o.client) || this.members[0] || null;
    if (!this.members.length) return this.close();
    if (this.match && !this.match.over && !this.enough()) {
      this.endMatch('There is nobody left to play against, so the match is over.');
    }
    this.tell();
    this.tryStart();
  }
  close() {
    this.endMatch();
    this.lobby.rooms.delete(this.code);
  }

  /* ---------- the match ---------- */

  enough() { return FL.enough(this.set, this.members.map(m => m.seat)); }
  start() {
    const { mode, map, skill, len, ff } = this.set;
    this.match = new Match({ mode, map, skill, bots: skill >= 0, ff, rounds: FL.LEN.rounds[len][1], length: FL.LEN.time[len][1] });
    for (const m of this.members) {
      m.hand = this.match.sit(m.seat, m.user);
      m.ready = false;
      this.begin(m);
    }
    this.waiting = setTimeout(() => this.go(), this.lobby.loading); // whoever is not ready by then comes in later
    this.tell();
  }
  /* Tell one browser which map to load and which seat is theirs. */
  begin(m) {
    const { map, mode, size, rounds, length, skill, bots, ff, freeze, time, fuse, seed } = this.match.o;
    say(m.client, { t: 'begin', seat: m.seat, o: { map, mode, size, rounds, length, skill, bots, ff, freeze, time, fuse, seed } });
  }
  ready(m) {
    if (!this.match || m.ready) return;
    m.ready = true;
    const { ws } = m.client;
    this.match.connect(m.hand, bytes => ws.send(bytes), () => ws.bufferedAmount);
    this.tryStart();
  }
  tryStart() { if (this.match && !this.playing && this.members.every(m => m.ready || !m.client)) this.go(); }
  go() {
    clearTimeout(this.waiting);
    if (this.playing || !this.match) return;
    this.playing = true;
    run(this.match, fault => {
      if (fault) console.error('A match stopped because of a fault:', fault);
      this.endMatch(fault ? 'Something went wrong and the match had to stop.' : '');
      this.tell();
    });
    this.tell();
  }
  endMatch(why = '') {
    if (!this.match) return;
    clearTimeout(this.waiting);
    stop(this.match);
    this.match = null;
    this.playing = false;
    for (const m of this.members) {
      m.hand = null;
      m.ready = false;
      say(m.client, { t: 'end', why });
    }
  }

  /* Everyone in the room sees the same picture of it. */
  tell() {
    const seats = Array.from({ length: SEATS }, (_, i) => {
      const m = this.at(i);
      return m ? { id: m.user.id, name: m.user.name, photo: m.user.photo, on: !!m.client } : null;
    });
    const state = { t: 'room', code: this.code, host: this.host && this.host.user.id, set: this.set, seats,
      match: this.match ? (this.playing ? 'on' : 'loading') : '' };
    for (const m of this.members) say(m.client, state);
  }
}

const say = (client, message) => { if (client && client.ws.readyState === 1) client.ws.send(JSON.stringify(message)); };
const refuse = (client, why) => say(client, { t: 'no', why });
/* What someone wrote, as one line. No control characters, and none that turn the direction of the text around them. */
const oneLine = text => {
  const line = text.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(line) ? [...line].slice(0, FL.LINE).join('') : ''; // there is something to see in it
};

/* What a browser can ask for. */
const REQUESTS = {
  create(c, _, lobby) {
    if (lobby.rooms.size >= MOST_ROOMS) return refuse(c, 'All rooms are taken right now. Try again in a while.');
    REQUESTS.leave(c);
    let code;
    do code = Array.from({ length: 6 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (lobby.rooms.has(code));
    const room = new Room(lobby, code);
    lobby.rooms.set(code, room);
    room.add(c);
    room.tell();
  },
  join(c, { code }, lobby) {
    const room = lobby.rooms.get(String(code).toUpperCase());
    if (!room) {
      c.misses++;
      return say(c, { t: 'gone', why: 'This room does not exist any more. Ask for a new link, or create a room yourself.' });
    }
    if (c.member && c.member.room !== room) REQUESTS.leave(c);
    const was = room.members.find(m => m.user.id === c.user.id);
    if (!was) {
      if (room.away.has(c.user.id)) return say(c, { t: 'gone', why: 'The host removed you from this room.' });
      if (room.members.length >= SEATS) return say(c, { t: 'gone', why: 'This room is full: ten people are in it already.' });
    }
    if (was) room.attach(was, c); else room.add(c);
    room.tell();
    if (room.match) room.begin(c.member);
  },
  leave(c) { if (c.member) c.member.room.remove(c.member); },
  ready(c) { if (c.member) c.member.room.ready(c.member); },
  sit(c, { seat }) {
    const room = c.member && c.member.room;
    if (!room || room.match || !Number.isInteger(seat) || seat < 0 || seat >= SEATS || room.at(seat)) return;
    c.member.seat = seat;
    room.tell();
  },
  /* A message during the match. Only the writer's own squad gets it; where everyone is for themselves there are no
     squads, and all get it. It is passed on and forgotten. */
  chat(c, { text }) {
    const m = c.member, room = m && m.room, now = Date.now();
    if (!room || !room.playing || !m.ready || typeof text !== 'string') return;
    const line = oneLine(text), { teams } = MODES.find(q => q.id === room.set.mode);
    if (!line || c.quiet > now + 4000) return; // five at once, then one a second
    c.quiet = Math.max(c.quiet, now) + 1000;
    for (const o of room.members) if (!teams || squad(o) === squad(m)) say(o.client, { t: 'chat', seat: m.seat, text: line });
  },
  ping(c, { at, lag }) {
    const h = c.member && c.member.hand;
    if (h && Number.isFinite(lag)) h.seat.lag = Math.round(Math.min(999, Math.max(0, lag)));
    say(c, { t: 'pong', at });
  },
};
/* What only the host can ask for. */
const HOST = {
  set(room, { set }) {
    if (room.match || !set || typeof set !== 'object') return;
    const next = { ...room.set };
    const mode = MODES.find(m => m.id === set.mode);
    if (mode) next.mode = mode.id;
    const { maps } = MODES.find(m => m.id === next.mode);
    if (maps.includes(set.map)) next.map = set.map;
    if (!maps.includes(next.map)) [next.map] = maps;
    if ([-1, 0, 1, 2, 3].includes(set.skill)) next.skill = set.skill;
    if ([0, 1, 2].includes(set.len)) next.len = set.len;
    if (typeof set.ff === 'boolean') next.ff = set.ff;
    room.set = next;
    room.tell();
  },
  start(room) { if (!room.match && room.enough()) room.start(); },
  stop(room) { if (room.match) { room.endMatch('The host ended the match.'); room.tell(); } },
  kick(room, { id }) {
    const m = room.members.find(o => o.user.id === id);
    if (!m || m === room.host) return;
    room.away.add(id);
    say(m.client, { t: 'gone', why: 'The host removed you from the room.' });
    room.remove(m);
  },
};

/* whoIs(req) says who a request comes from, and sameSite(req) whether it comes from our own page. keep and loading are
   in milliseconds; tests make them shorter. */
function createLobby({ whoIs, version = '', sameSite, keep = 60_000, loading = 30_000 }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false });
  const lobby = { rooms: new Map(), keep, loading, clients: new Map(), upgrade, dress, close };

  function upgrade(req, socket, head) {
    const user = req.url.split('?')[0] === '/ws' && sameSite(req) ? whoIs(req) : null;
    if (!user) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => welcome(ws, user));
  }
  function welcome(ws, user) {
    const before = lobby.clients.get(user.id); // one page per person: the newest wins
    if (before) {
      say(before, { t: 'gone', why: 'You opened the game somewhere else.', elsewhere: true });
      before.ws.close();
      dropped(before);
    }
    const c = { ws, user, member: null, heard: Date.now(), tokens: 300, filled: Date.now(), misses: 0, quiet: 0 };
    lobby.clients.set(user.id, c);
    const room = [...lobby.rooms.values()].find(r => r.members.some(m => m.user.id === user.id));
    say(c, { t: 'hello', version, me: user, room: room ? room.code : null });
    ws.on('pong', () => { c.heard = Date.now(); });
    ws.on('error', () => {}); // a close follows
    ws.on('close', () => dropped(c));
    ws.on('message', (data, binary) => {
      try { heard(c, data, binary); } catch (e) {
        console.error('A message could not be handled:', e.message);
        ws.close(1003);
      }
    });
  }
  function heard(c, data, binary) {
    const now = c.heard = Date.now();
    c.tokens = Math.min(300, c.tokens + (now - c.filled) * 0.15) - 1; // 150 messages a second at most
    c.filled = now;
    if (c.tokens < 0 || c.misses > 30) return c.ws.close(1008);
    const m = c.member;
    if (binary) { if (m && m.hand && m.ready) m.room.match.receive(m.hand, data); return; }
    const message = JSON.parse(data.toString('utf8'));
    if (!message || typeof message !== 'object') return;
    if (Object.hasOwn(REQUESTS, message.t)) REQUESTS[message.t](c, message, lobby);
    else if (Object.hasOwn(HOST, message.t) && m && m.room.host === m) HOST[message.t](m.room, message);
  }
  function dropped(c) {
    if (lobby.clients.get(c.user.id) === c) lobby.clients.delete(c.user.id);
    const m = c.member;
    c.member = null;
    if (m && m.client === c) m.room.detach(m);
  }
  /* Someone changed their character: people who play with them see it from now on. */
  function dress(id, look) {
    const c = lobby.clients.get(id);
    if (!c) return;
    c.user.look = look;
    if (c.member && c.member.hand) c.member.hand.seat.look = look;
  }
  /* Keeps connections open through proxies, and notices the ones that are dead. */
  const beat = setInterval(() => {
    for (const c of lobby.clients.values()) {
      if (Date.now() - c.heard > 30_000) c.ws.terminate(); else c.ws.ping();
    }
  }, 10_000);
  beat.unref();

  function close(why) {
    clearInterval(beat);
    for (const c of lobby.clients.values()) {
      if (why) say(c, { t: 'gone', why });
      c.member = null; // nobody's seat has to be kept any more
      c.ws.close(1001);
    }
    for (const room of [...lobby.rooms.values()]) {
      for (const m of room.members) clearTimeout(m.timer);
      room.close();
    }
  }
  return lobby;
}

module.exports = { createLobby };
