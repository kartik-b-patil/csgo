/* Fuseline: everything drawn as page elements. Menus, the shop, the score table and the
   readouts around the edge of the screen. The game loop in main.js feeds it. */
'use strict';
(() => {
  const { W, GEAR, SHOP, LADDER, KILN, WEIR, MODES, LEN, buildMap, clamp, lerp, wrap, yawTo } = FL;
  const NS = 'http://www.w3.org/2000/svg', $ = s => document.querySelector(s);
  /* h('div.cls#id', {props}, children) */
  const h = (tag, props, ...kids) => {
    const m = tag.match(/^[a-z0-9]+/i)[0], e = document.createElement(m); for (const c of tag.matchAll(/\.([\w-]+)/g)) e.classList.add(c[1]); const id = tag.match(/#([\w-]+)/); if (id) e.id = id[1];
    if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
    for (const k in props || {}) { const v = props[k]; if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') for (const s in v) s.startsWith('--') ? e.style.setProperty(s, v[s]) : e.style[s] = v[s]; else if (k === 'html') e.innerHTML = v; else if (k in e && k !== 'list' && k !== 'role' && !k.startsWith('aria')) e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c); return e;
  };
  const P = { // small pictures, 24 x 24
    head: '<path d="M12 2c5 0 8 3.6 8 8.4 0 3-1 5-2.6 6.6L16 22H8l-1.4-5C5 15.400 4 13.400 4 10.400 4 5.600 7 2 12 2Z"/><circle cx="12" cy="9.500" r="2.300" fill="var(--hole,#2b211c)"/><path d="M12 9.500 21.500 4" stroke="var(--hole,#2b211c)" stroke-width="1.600"/>',
    wall: '<path d="M2 4h9v4.500H2zM13 4h9v4.500h-9zM2 10h4v4.500H2zM8 10h8v4.500H8zM18 10h4v4.500h-4zM2 16h9v4.500H2zM13 16h9v4.500h-9z"/>',
    smoke: '<path d="M6.500 19a4.500 4.500 0 0 1-.6-8.960A5.500 5.500 0 0 1 16 7.600a4 4 0 0 1 3.400 5.500A3.200 3.200 0 0 1 18.500 19Z"/>',
    blind: '<path d="M12 5C6.500 5 2.700 9.300 1.500 12c1.200 2.700 5 7 10.500 7s9.300-4.300 10.500-7C21.300 9.300 17.500 5 12 5Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z"/><path d="M4 21 20 3" stroke="currentColor" stroke-width="2.400" fill="none"/>',
    fall: '<path d="M12 2v11M6.500 8.500 12 14l5.500-5.500" fill="none" stroke="currentColor" stroke-width="3"/><path d="M3 18h18v3H3z"/>',
    boom: '<path d="m12 1.500 2.300 5.800 5.900-2.600-2.600 5.900 5.400 2.400-5.700 2.200 2.300 5.900-5.700-2.500L12 22.500l-2-5.900-5.700 2.500 2.300-5.900L1 13l5.400-2.400-2.600-5.900 5.900 2.600Z"/>',
    plus: '<path d="M9.200 3h5.600v6.200H21v5.600h-6.200V21H9.200v-6.200H3V9.200h6.200z"/>', shield: '<path d="M12 1.800 20.500 5v6.500c0 5-3.400 8.800-8.500 10.700C6.900 20.300 3.500 16.500 3.500 11.500V5Z"/>',
    shieldh: '<path d="M12 1.800 20.500 5v6.500c0 5-3.400 8.800-8.500 10.700C6.900 20.300 3.500 16.500 3.500 11.500V5Z"/><path d="M7.500 13v-1.700a4.500 4.500 0 0 1 9 0V13h-3.300v-1.600h-2.400V13Z" fill="var(--hole,#2b211c)"/>',
    coin: '<path fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm-3 7v6h6V9Z"/>', cutter: '<path d="m3 3 7.400 7.900M21 3l-7.400 7.900" stroke="currentColor" stroke-width="3" fill="none"/><path fill-rule="evenodd" d="M7.200 13.200a4.300 4.300 0 1 1 0 8.600 4.300 4.300 0 0 1 0-8.600Zm0 2.400a1.900 1.900 0 1 0 0 3.800 1.900 1.900 0 0 0 0-3.800ZM16.800 13.200a4.300 4.300 0 1 1 0 8.600 4.300 4.300 0 0 1 0-8.600Zm0 2.400a1.900 1.900 0 1 0 0 3.800 1.900 1.900 0 0 0 0-3.800Z"/>',
    charge: '<path d="M6 10h12v11H6z"/><path d="M12 10c0-3 .3-4.200 2.200-5.200" stroke="currentColor" stroke-width="2" fill="none"/><path d="m17 1 .9 2.300 2.300.9-2.300.9L17 7.400l-.9-2.300-2.300-.9 2.300-.9Z"/>', keeper: '<circle cx="12" cy="6.500" r="4.200"/><path d="M4 22c0-6 3.200-9.300 8-9.300s8 3.300 8 9.300Z"/>',
    star: '<path d="m12 1.800 3.100 6.600 7.200.9-5.300 5 1.400 7.200L12 18l-6.400 3.500L7 14.300l-5.300-5 7.200-.9Z"/>', clock: '<path fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm-1.300 4v7l5 3 1.300-2.100-3.700-2.200V6Z"/>', cut: '<path d="M2 12h7M15 12h7" stroke="currentColor" stroke-width="3"/><path d="m9 5 6 14M15 5 9 19" stroke="currentColor" stroke-width="2.200"/>',
    kiln: '<path d="M12 1.500c5.600 0 8.500 4 8.500 9.500 0 6.500-4 11.500-8.500 11.500S3.500 17.500 3.500 11C3.500 5.500 6.400 1.500 12 1.500Z"/><path d="M6.800 10.200h4v2.300h-4zM13.200 10.200h4v2.300h-4z" fill="var(--hole,#2b211c)"/><path d="M12 2v6M8.500 17.500h7" stroke="var(--hole,#2b211c)" stroke-width="1.700"/>',
    weir: '<path d="M12 2c5.700 0 9.300 4 9.300 9.300V18c0 1.700-1.200 3-3 3H5.700c-1.800 0-3-1.300-3-3v-6.700C2.700 6 6.300 2 12 2Z"/><path d="M5 11.500c4.500-1.700 9.500-1.700 14 0v3.300c-4.500 1.500-9.500 1.500-14 0Z" fill="var(--hole,#2b211c)"/>',
    down: '<path d="m5 5 14 14M19 5 5 19" stroke="currentColor" stroke-width="3.400" fill="none"/>', full: '<path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6" fill="none" stroke="currentColor" stroke-width="2.600"/>', back: '<path d="M14.500 4 6.500 12l8 8" fill="none" stroke="currentColor" stroke-width="3"/>', pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>'
  };
  const ico = (n, cls = '') => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico ' + cls); s.setAttribute('aria-hidden', 'true'); s.setAttribute('fill', 'currentColor'); s.innerHTML = P[n]; return s; };
  const SIDE = [{ name: 'Kiln', cls: 'kiln' }, { name: 'Weir', cls: 'weir' }], mmss = s => { s = Math.max(0, Math.ceil(s)); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); }, num = n => Math.round(n).toLocaleString('en-US');
  const KEYS = [['fwd', 'Move forward', 'KeyW'], ['back', 'Move back', 'KeyS'], ['left', 'Move left', 'KeyA'], ['right', 'Move right', 'KeyD'], ['jump', 'Jump', 'Space'], ['duck', 'Crouch', 'KeyC'], ['walk', 'Walk quietly', 'ShiftLeft'], ['fire', 'Fire', 'Mouse0'], ['alt', 'Scope or second attack', 'Mouse2'], ['reload', 'Reload', 'KeyR'], ['use', 'Use, plant, cut', 'KeyE'], ['last', 'Last weapon', 'KeyQ'], ['drop', 'Drop weapon', 'KeyG'], ['buy', 'Shop', 'KeyB'], ['inspect', 'Inspect weapon', 'KeyF'], ['score', 'Score table', 'Tab'], ['radio', 'Squad orders', 'KeyZ'], ['follow', 'Tell squad to follow', 'KeyX'], ['chat', 'Write to your squad (online)', 'KeyY'], ['s1', 'Main weapon', 'Digit1'], ['s2', 'Sidearm', 'Digit2'], ['s3', 'Blade', 'Digit3'], ['s4', 'Throwables', 'Digit4'], ['s5', 'Fuse charge', 'Digit5'], ['nflash', 'Flash', 'Digit6'], ['nsmoke', 'Smoke', 'Digit7'], ['nfrag', 'Frag', 'Digit8'], ['nburner', 'Burner', 'Digit9'], ['ndecoy', 'Decoy', 'Digit0']];
  const keyName = c => !c ? 'None' : c.startsWith('Key') ? c.slice(3) : c.startsWith('Digit') ? c.slice(5) : ({ Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', Space: 'Space', Tab: 'Tab', CapsLock: 'Caps Lock', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Backquote: '`' })[c] || c.replace('Numpad', 'Pad ');
  const COLORS = [['Lime', '#b9ff66'], ['Bone', '#fff3dd'], ['Sky', '#7df3ff'], ['Pink', '#ff86dc'], ['Yellow', '#ffe75c'], ['Red', '#ff5a4d']];
  const GLAZES = [['Bare', null], ['Celadon', [0.24, 0.46, 0.33]], ['Cobalt', [0.05, 0.13, 0.5]], ['Oxblood', [0.4, 0.03, 0.03]], ['Honey', [0.72, 0.36, 0.06]], ['Porcelain', [0.8, 0.78, 0.72]], ['Plum', [0.27, 0.06, 0.26]]];

  /* ---------- a map drawn as a plan, from the same grid the bots walk ---------- */
  const plan = (map, px, o = {}) => {
    const N = map.nav, d = map.def, S = 0.5, c = document.createElement('canvas'); c.width = Math.round(d.w * px); c.height = Math.round(d.d * px); const g = c.getContext('2d'), w = Math.ceil(d.w / S), H = Math.ceil(d.d / S), ys = N.list.map(a => N.Y[a]); let lo = 1e9, hi = -1e9; for (const y of ys) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const top = new Map(); for (const a of N.list) { const k = Math.floor(N.Z[a] / S) * w + Math.floor(N.X[a] / S), b = top.get(k); if (b === undefined || N.Y[a] > N.Y[b]) top.set(k, a); }
    g.fillStyle = o.edge || '#2b211c'; const e = px * 0.22; for (const a of top.values()) g.fillRect((N.X[a] - S / 2) * px - e, (N.Z[a] - S / 2) * px - e, S * px + e * 2, S * px + e * 2);
    const A = o.low || [150, 122, 98], B = o.high || [246, 232, 208]; for (const a of top.values()) { const u = clamp((N.Y[a] - lo) / Math.max(1.5, hi - lo), 0, 1); g.fillStyle = `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], u))).join()})`; g.fillRect((N.X[a] - S / 2) * px - 0.4, (N.Z[a] - S / 2) * px - 0.4, S * px + 0.8, S * px + 0.8); }
    if (!o.bare) { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${Math.round(7 * px)}px "Sofia Sans Extra Condensed", sans-serif`; for (const s of d.sites || []) { if (s.id.length > 1 || d.mode === 'extraction') continue; const [x0, z0, x1, z1] = s.r; g.fillStyle = 'rgba(194,74,34,.32)'; g.fillRect(x0 * px, z0 * px, (x1 - x0) * px, (z1 - z0) * px); g.fillStyle = o.ink || '#8f2f10'; g.fillText(s.id, (x0 + x1) / 2 * px, (z0 + z1) / 2 * px); } for (const r of d.rescue || []) { g.fillStyle = 'rgba(19,121,124,.4)'; g.fillRect(r[0] * px, r[1] * px, (r[2] - r[0]) * px, (r[3] - r[1]) * px); } }
    return c;
  };

  class UI {
    constructor(game) {
      this.g = game; this.root = $('#ui'); this.hud = $('#hud'); this.stack = []; this.icons = {}; this.val = {}; this.plans = {}; this.feedN = 0; this.buyCol = -1; this.buildHud();
      this.cur = h('div#cursor', { hidden: true, html: '<svg viewBox="0 0 20 24" width="20" height="24"><path d="M2 1v19l5-4.600 3.200 7.300 3.300-1.500-3.200-7.100H17Z" fill="#fff7ea" stroke="#2b211c" stroke-width="1.600" stroke-linejoin="round"/></svg>' }); document.body.append(this.cur);
    }
    /* ---------- pieces used in several places ---------- */
    get set() { return this.g.set; }
    btn(label, onclick, cls = '', o = {}) { return h('button.btn' + (cls ? '.' + cls : ''), { type: 'button', onclick: e => { this.g.snd('tick'); onclick(e); }, onpointerenter: () => this.g.snd('hover'), ...o }, label); }
    pic(id, cls = '') { if (id === 'vest' || id === 'helm') return h('span.pic.gear' + (cls ? '.' + cls : ''), ico(id === 'vest' ? 'shield' : 'shieldh')); const src = this.icons[id]; return h('span.pic' + (cls ? '.' + cls : ''), src ? h('img', { src, alt: '', draggable: false }) : ''); }
    /* A person's picture, or the first letter of their name. */
    face(who) {
      const letter = () => h('span.face', { 'aria-hidden': 'true' }, [...who.name][0] || '?'); if (!who.photo) return letter();
      const img = h('img.face', { alt: '', referrerPolicy: 'no-referrer', onerror: () => img.replaceWith(letter()), src: who.photo }); return img;
    }
    sil(id, cls = '') { return h('span.sil' + (cls ? '.' + cls : ''), { style: { '--m': `url(${this.icons[id] || ''})` } }); }
    choice(name, opts, get, put, cls = '') { const row = h('div.choice' + (cls ? '.' + cls : ''), { role: 'radiogroup', 'aria-label': name }), draw = () => row.replaceChildren(...opts.map(([label, v, extra]) => { const on = get() === v; return h('button.opt' + (on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(on), onclick: () => { this.g.snd('tick'); put(v); draw(); } }, extra || null, h('span', label)); })); draw(); row.draw = draw; return row; }
    slider(label, key, min, max, step, fmt = v => v, obj = this.set, after) { const out = h('output', fmt(obj[key])), id = 'r' + key + (this.uid = (this.uid || 0) + 1), i = h('input', { type: 'range', id, min, max, step, value: obj[key], oninput: () => { obj[key] = +i.value; out.textContent = fmt(+i.value); fill(); this.g.saved(); after && after(); } }), fill = () => i.style.setProperty('--v', (i.value - min) / (max - min) * 100 + '%'); i.value = obj[key]; fill(); return h('div.field', h('label', { htmlFor: id }, label), i, out); }
    toggle(label, key, obj = this.set, after, note) { const id = 't' + key + (this.uid = (this.uid || 0) + 1), i = h('input', { type: 'checkbox', id, checked: !!obj[key], onchange: () => { obj[key] = i.checked; this.g.snd('tick'); this.g.saved(); after && after(); } }); return h('div.field.tick', i, h('label', { htmlFor: id }, label, note ? h('small', note) : null)); }
    field(label, ctl, note) { return h('div.field.wide', h('span.lab', label), ctl, note ? h('small', note) : null); }
    stats(id) { // bars for the shop and the armoury
      const w = W[id]; if (!w) return h('div.bars'); if (!w.mag || w.id === 'prod') return h('div.bars'); const B = [['Damage', Math.min(1, w.dmg * w.pellets / 120), w.pellets > 1 ? w.dmg + ' x ' + w.pellets : w.dmg], ['Pierce', w.ap, Math.round(w.ap * 100) + '%'], ['Rate', w.rpm / 900, w.rpm], ['Steady', clamp(1 - w.climb * (w.auto ? 1 : 0.5) / 10, 0.06, 1), ''], ['Speed', (w.spd - 4.5) / 1.8, w.spd.toFixed(1)], ['Magazine', Math.min(1, w.mag / 50), w.mag]];
      return h('div.bars', B.map(([n, v, t]) => h('div.bar', h('span', n), h('i', h('b', { style: { width: Math.round(clamp(v, 0.03, 1) * 100) + '%' } })), h('em', String(t)))));
    }

    /* ---------- screens ---------- */
    open(name, node, o = {}) { this.g.chat.close(); const p = { name, node, ...o }; this.stack.push(p); if (this.stack.length > 1) this.stack[this.stack.length - 2].node.inert = true; this.root.append(node); document.body.dataset.ui = name; requestAnimationFrame(() => { const f = node.querySelector('[autofocus],[data-first]') || (o.focus !== false && node.querySelector('button')); if (f && !this.g.locked) f.focus({ preventScroll: true }); }); return p; }
    close(name) { const i = name ? this.stack.findIndex(p => p.name === name) : this.stack.length - 1; if (i < 0) return; for (const p of this.stack.splice(i)) { p.node.remove(); if (p.gone) p.gone(); } const t = this.stack[this.stack.length - 1]; if (t) t.node.inert = false; if (t) document.body.dataset.ui = t.name; else delete document.body.dataset.ui; }
    clear() { while (this.stack.length) this.close(); }
    /* Esc: a sheet can say what going back means (back: a function), or that there is no going back (back: null). */
    back() { const { back } = this.stack.at(-1); if (back) back(); else if (back !== null) this.close(); }
    get top() { const t = this.stack[this.stack.length - 1]; return t ? t.name : ''; }
    is(name) { return this.stack.some(p => p.name === name); }
    panel(title, body, foot, cls = '', back = () => this.close()) { return h('section.sheet' + (cls ? '.' + cls : ''), { 'aria-label': title }, h('header', back ? h('button.icon', { type: 'button', 'aria-label': 'Back', onclick: () => { this.g.snd('tick'); back(); } }, ico('back')) : null, h('h2', title)), h('div.body', body), foot ? h('footer', foot) : null); }

    mark(small) { return h('div.mark' + (small ? '.small' : ''), h('h1', 'Fuseline'), h('div.fuse', { 'aria-hidden': 'true' }, h('i'), h('b'))); }
    loading(on, f = 0, text = '') {
      if (!on) { const L = this.load; if (L) { this.load = null; L.node.classList.add('done'); setTimeout(() => L.node.remove(), 450); } return; }
      if (!this.load) { const t = h('p', { role: 'status' }), n = h('div.loading', h('div', this.mark(), t)); document.body.append(n); this.load = { node: n, t }; } this.load.node.style.setProperty('--f', f); if (text) this.load.t.textContent = text;
    }
    stop(title, text, act) { this.loading(false); this.clear(); this.root.append(h('div.scrim', h('section.sheet.note', h('header', h('h2', title)), h('div.body', h('p', text)), act ? h('footer', act) : null))); }

    home() {
      this.clear(); const s = this.set, r = s.record, go = (o, l) => this.g.play({ ...s.setup, ...o });
      const quick = MODES.find(m => m.id === s.setup.mode) || MODES[0], q = quick.id === 'range' ? MODES[0] : quick, map = q.maps.includes(s.setup.map) ? s.setup.map : q.maps[0];
      this.open('home', h('main.home', h('div.dip', { 'aria-hidden': 'true' }), this.mark(), this.hello = h('div.hello'),
        h('nav', { 'aria-label': 'Main menu' }, h('button.go', { type: 'button', 'data-first': true, onclick: () => go({ mode: q.id, map }) }, h('strong', 'Quick match'), h('span', q.name + ' on ' + FL.maps[map].name)),
          this.g.net.offered ? this.btn('Play with friends', () => this.g.lobby.friends(), 'row') : null, this.g.net.offered ? this.btn('Your character', () => this.g.character.open(), 'row') : null, this.btn('Set up a match', () => this.setup(), 'row'), this.btn('Shooting range', () => go({ mode: 'range', map: 'range' }), 'row'), this.btn('Armoury', () => this.armoury(), 'row'), this.btn('How to play', () => this.help(), 'row'), this.btn('Settings', () => this.settings(), 'row')),
        h('p.record', r.played ? `${num(r.played)} ${r.played === 1 ? 'match' : 'matches'} played, ${num(r.won)} won, ${num(r.kills)} takedowns` : 'Use a mouse and keyboard if you can. Touch works too.')), { focus: false });
      this.where = h('p.where'); this.stack[0].node.append(this.where); this.greet();
    }
    /* Under the name of the game: who is signed in, or else what this is. */
    greet() { const { net, character } = this.g; if (this.hello) this.hello.replaceChildren(net.me ? character.badge() : h('p.lead', net.offered ? 'Round-based shooting with friends or bots.' : 'Round-based shooting against bots.')); }
    caption(t, b) { if (this.where && this.where.isConnected) this.where.replaceChildren(h('strong', t), h('span', b)); }

    setup() {
      const S = this.set.setup, body = h('div.setup'), save = () => { this.g.saved(); draw(); };
      const draw = () => {
        const M = MODES.find(m => m.id === S.mode) || MODES[0]; if (!M.maps.includes(S.map)) S.map = M.maps[0]; const free = !M.rounds, L = free ? LEN.time : LEN.rounds; if (S.len > 2) S.len = 1;
        const keep = document.activeElement && body.contains(document.activeElement) ? document.activeElement.dataset.k : null;
        body.replaceChildren(
          h('div.modes', { role: 'radiogroup', 'aria-label': 'Mode' }, MODES.map(m => h('button.mode' + (m === M ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(m === M), 'data-k': 'm' + m.id, onclick: () => { this.g.snd('tick'); S.mode = m.id; save(); } }, h('strong', m.name), h('span', m.line)))),
          h('div.maps', { role: 'radiogroup', 'aria-label': 'Map' }, M.maps.map(id => { const d = FL.maps[id]; return h('button.map' + (id === S.map ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(id === S.map), 'data-k': 'p' + id, onclick: () => { this.g.snd('tick'); S.map = id; save(); } }, this.thumb(id), h('strong', d.name), h('span', d.blurb)); })),
          M.id === 'range' ? null : h('div.opts',
            M.teams ? this.field('Your side', this.choice('Your side', [['Kiln', 0], ['Weir', 1], ['Either', 2]], () => S.side, v => { S.side = v; save(); }), M.rounds ? 'Sides swap at half time.' : '') : null,
            this.field('Bots', this.choice('Bot skill', FL.SKILL.map((k, i) => [k.name, i]), () => S.skill, v => { S.skill = v; save(); })),
            this.field(M.teams ? 'Squad size' : 'Players', M.teams ? this.choice('Squad size', [['2 v 2', 2], ['3 v 3', 3], ['5 v 5', 5], ...(free ? [['8 v 8', 8]] : [])], () => S.size, v => { S.size = v; save(); }) : this.choice('Players', [['4', 2], ['6', 3], ['10', 5], ['16', 8]], () => S.size, v => { S.size = v; save(); })),
            this.field('Length', this.choice('Length', L.map(([n, v], i) => [n + (free ? ', ' + v / 60 + ' min' : ', ' + v + ' rounds'), i]), () => S.len, v => { S.len = v; save(); })),
            M.teams ? this.toggle('Friendly fire', 'ff', S) : null));
        if (keep) { const f = body.querySelector(`[data-k="${keep}"]`); if (f) f.focus({ preventScroll: true }); }
      };
      draw(); this.open('setup', h('div.scrim', this.panel('Set up a match', body, [this.btn('Start match', () => this.g.play({ ...S }), 'main')], 'big')));
    }
    /* Plans are drawn the first time they are needed, one per idle moment. */
    thumb(id) { const box = h('i.thumb'); if (this.plans[id]) { const c = this.plans[id].cloneNode(); c.getContext('2d').drawImage(this.plans[id], 0, 0); box.append(c); } else setTimeout(() => { this.plans[id] ||= plan(buildMap(id), 5); const c = this.plans[id].cloneNode(); c.getContext('2d').drawImage(this.plans[id], 0, 0); box.append(c); }, 30); return box; }

    armoury() {
      const info = h('div.gun'), show = id => { const w = W[id]; for (const b of grid.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === id); info.replaceChildren(this.pic(id, 'large'), h('h3', w.name), h('p', w.desc), h('p.meta', [w.team === 0 ? 'Kiln only' : w.team === 1 ? 'Weir only' : 'Both sides', w.price ? num(w.price) + ' credits' : null, w.rew !== 300 && w.mag ? num(w.rew) + ' for a takedown' : null].filter(Boolean).join(', ')), this.stats(id)); };
      const grid = h('div.racks', SHOP.filter(c => c.key !== 'gear').map(c => h('div.rack', h('h3', c.name), h('div', c.items.map(id => h('button', { type: 'button', 'data-id': id, onclick: () => { this.g.snd('tick'); show(id); }, onpointerenter: () => show(id), onfocus: () => show(id) }, this.pic(id), h('span', W[id].name)))))));
      const glz = this.choice('Glaze', GLAZES.map(([n, c]) => [n, n, h('i.dot', { style: { background: c ? `rgb(${c.map(v => Math.round(Math.sqrt(v) * 255)).join()})` : 'linear-gradient(135deg,#8c7a6a,#4a3d34)' } })]), () => this.set.glaze, v => { this.set.glaze = v; this.g.saved(); }, 'swatch');
      show('brand'); this.open('armoury', h('div.scrim', this.panel('Armoury', [h('div.armoury', grid, info), this.field('Glaze on your weapons', glz)], null, 'big')));
    }

    help() {
      const k = a => h('kbd', keyName(this.set.keys[a])), row = (...x) => h('li', x);
      this.open('help', h('div.scrim', this.panel('How to play', h('div.help',
        h('div', h('h3', 'The round'), h('p', 'You have one life each round. Spend credits in the shop while the round is frozen, then play the objective. Winning, takedowns and planting or cutting the fuse all pay.'), h('ul', MODES.slice(0, 5).map(m => row(h('strong', m.name), h('span', m.line)))),
          h('h3', 'Shooting straight'), h('ul.plain', row('Stand still to shoot. Moving, and above all jumping, throws your aim wide.'), row('Each gun kicks the same way every time. Pull the mouse down and across to hold a spray, or tap two or three rounds at range.'), row('Aim at head height. A helmet matters, and so does the armour under it.'), row('Thin wood and tin will not stop a rifle. Thick stone will.'), row('Running can be heard through walls. Hold ', k('walk'), ' to go quietly.'))),
        h('div', h('h3', 'Keys'), h('dl.keys', KEYS.slice(0, 19).map(([a, n]) => [h('dt', n), h('dd', k(a))])), h('p', 'Weapons are on ', k('s1'), ' to ', k('s5'), ' and the mouse wheel. ', h('kbd', 'Enter'), ' starts a round early, or opens the chat when you play online. ', h('kbd', 'Esc'), ' pauses. You can change every key in Settings.'), h('h3', 'When you go down'), h('p', 'You watch your squad. Press ', k('use'), ' to take over one of them for the rest of the round, or hold ', k('inspect'), ' to speed things up.'))), null, 'big')));
    }

    settings(tab = 'controls') {
      const s = this.set, body = h('div.settings'), tabs = [['controls', 'Controls'], ['keys', 'Keys'], ['view', 'Picture'], ['cross', 'Crosshair'], ['sound', 'Sound']], pc = v => Math.round(v * 100) + '%', T = {
        controls: () => [this.slider('Mouse sensitivity', 'sens', 0.2, 8, 0.05, v => v.toFixed(2)), this.slider('Scoped sensitivity', 'zoomSens', 0.3, 2, 0.05, v => v.toFixed(2)), this.toggle('Invert up and down', 'invert'), this.toggle('Crouch stays on until pressed again', 'duckT'), this.toggle('Walk stays on until pressed again', 'walkT'), this.toggle('Show where a throw will land', 'arc'), this.toggle('Mark my hits on the crosshair', 'marks'), this.toggle('Turn the view with the pointer free', 'free', s, null, 'For browsers that will not hold the mouse. The view keeps turning at the screen edges.'), this.slider('Touch look speed', 'touch', 0.3, 3, 0.05, v => v.toFixed(2))],
        keys: () => [h('p.note', 'Click a key, then press the new one. Esc cancels. Ctrl is a risky choice for crouching, because Ctrl+W closes the tab.'), h('div.binds', KEYS.map(([a, n]) => { const b = h('button', { type: 'button', onclick: () => { this.g.snd('tick'); b.textContent = 'Press a key'; b.classList.add('wait'); this.g.grab(c => { if (c) { for (const [o] of KEYS) if (o !== a && s.keys[o] === c) s.keys[o] = s.keys[a]; s.keys[a] = c; this.g.saved(); } draw('keys'); }); } }, keyName(s.keys[a])); return h('div', h('span', n), b); })), this.btn('Put the keys back', () => { s.keys = Object.fromEntries(KEYS.map(k => [k[0], k[2]])); this.g.saved(); draw('keys'); })],
        view: () => [this.field('Quality', this.choice('Quality', [['Low', 'low'], ['Medium', 'medium'], ['High', 'high']], () => s.quality, v => { s.quality = v; this.g.saved(); this.g.requality(); }), this.g.sim && !this.g.demo ? 'Takes effect when the next match loads.' : 'The scene behind reloads to show it.'), this.slider('Field of view', 'fov', 70, 110, 1, v => v + '°'), this.slider('Sharpness', 'res', 0.5, 1, 0.05, pc), this.toggle('Lower sharpness by itself to stay smooth', 'dyn'), this.toggle('Camera shake', 'shake'), this.toggle('Show frames per second', 'fps')],
        sound: () => [this.slider('Overall', 'master', 0, 1, 0.02, pc, s.vol, () => this.g.volume()), this.slider('Effects', 'sfx', 0, 1, 0.02, pc, s.vol, () => { this.g.volume(); this.g.snd('tick'); }), this.slider('Music', 'music', 0, 1, 0.02, pc, s.vol, () => this.g.volume()), this.toggle('Spoken announcer', 'voice', s.vol, () => this.g.volume(), 'Uses the voice built into your browser.')],
        cross: () => { const x = s.x, cv = h('canvas', { width: 480, height: 240 }), up = () => { const g = cv.getContext('2d'); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 240, 120); const a = g.createLinearGradient(0, 0, 240, 0); a.addColorStop(0, '#e9d3ae'); a.addColorStop(0.5, '#8a6b52'); a.addColorStop(1, '#241c1a'); g.fillStyle = a; g.fillRect(0, 0, 240, 120); for (const q of [40, 120, 200]) this.g.cross(g, q, 60, x, 0.35); this.g.saved(); }; up(); return [h('div.xprev', cv), this.field('Shape', this.choice('Shape', [['Cross', 'cross'], ['T', 't'], ['Circle', 'ring'], ['Dot', 'dot']], () => x.style, v => { x.style = v; up(); })), this.field('Colour', this.choice('Colour', COLORS.map(([n, c]) => [n, c, h('i.dot', { style: { background: c } })]), () => x.color, v => { x.color = v; up(); }, 'swatch')), this.slider('Length', 'size', 1, 16, 0.5, v => v, x, up), this.slider('Gap', 'gap', -2, 12, 0.5, v => v, x, up), this.slider('Thickness', 'thick', 1, 5, 0.5, v => v, x, up), this.toggle('Centre dot', 'dot', x, up), this.toggle('Dark outline', 'outline', x, up), this.toggle('Opens up as your aim gets worse', 'dyn', x, up), this.toggle('Follows the kick of the gun', 'kick', x, up)]; }
      }, bar = h('div.tabs', { role: 'tablist' }), draw = t => { tab = t; bar.replaceChildren(...tabs.map(([id, n]) => h('button' + (id === t ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(id === t), onclick: () => { this.g.snd('tick'); draw(id); } }, n))); body.replaceChildren(...T[t]()); body.scrollTop = 0; };
      draw(tab); this.open('settings', h('div.scrim', this.panel('Settings', [bar, body], null, 'mid')));
    }

    pause() {
      const g = this.g, s = g.sim, L = s.online ? g.lobby : null; this.open('pause', h('div.scrim', this.panel(L ? 'Menu' : 'Paused', h('nav.stackd', this.btn('Carry on', () => g.resume(), 'main', { 'data-first': true }), L && L.room ? L.copyButton('row') : null, this.btn('Settings', () => this.settings(), 'row'), this.btn('How to play', () => this.help(), 'row'), document.fullscreenEnabled ? this.btn('Full screen', () => g.full(), 'row') : null, L && L.host ? this.btn('End the match for everyone', () => g.net.send({ t: 'stop' }), 'row') : null, this.btn(s.o.mode === 'range' ? 'Leave the range' : 'Leave the match', () => (s.over || s.o.mode === 'range' ? g.leave() : this.sure()), 'row')), null, 'slim', () => g.resume())));
    }
    sure() { const L = this.g.sim.online ? this.g.lobby : null; this.open('sure', h('div.scrim', this.panel('Leave this match?', h('p', L ? `${this.g.sim.o.bots ? 'A bot takes your seat. ' : ''}The invite link brings you back.` : 'The score so far will be lost.'), [this.btn('Stay', () => this.close(), 'main', { 'data-first': true }), this.btn('Leave', () => (L ? L.quit() : this.g.leave()))], 'slim'))); }
    tap(text) { if (this.is('tap')) return; this.open('tap', h('button.tap', { type: 'button', onclick: () => { this.close('tap'); this.g.resume(); } }, h('strong', text), h('span', this.g.sim.online ? 'Esc opens the menu' : 'Esc pauses at any time'))); }

    /* ---------- shop ---------- */
    shop() {
      const g = this.g, me = g.me, s = g.sim; if (!me) return; this.buyCol = -1; const cols = h('div.cols'), foot = h('div.about'), purse = h('b'), left = h('span.left'); this.buyUi = { cols, foot, purse, left, me };
      this.open('shop', h('div.scrim.shopwrap', h('section.sheet.shop', { 'aria-label': 'Shop' }, h('header', h('h2', 'Shop'), h('span.purse', ico('coin'), purse), left, h('button.icon.x', { type: 'button', 'aria-label': 'Close the shop', onclick: () => g.shop(false) }, ico('down'))), cols, h('footer', foot, h('div.acts', this.btn('Buy again', () => { g.rebuy(); this.shopDraw(); }), this.btn('Pick for me', () => { g.autobuy(); this.shopDraw(); }))))), { focus: false }); this.shopDraw(); this.about(me.team ? 'heron' : 'brand');
    }
    shopDraw() {
      const u = this.buyUi, g = this.g, s = g.sim; if (!u || !this.is('shop')) return; const p = g.me; u.purse.textContent = s.o.free || s.price('frag') === 0 ? 'Free' : num(p.money); const old = u.cols.scrollLeft;
      u.cols.replaceChildren(...SHOP.map((c, ci) => h('div.col' + (this.buyCol === ci ? '.on' : ''), h('h3', this.buyCol < 0 || this.buyCol === ci ? h('kbd', String(ci + 1)) : null, c.name), c.items.map((id, i) => { const why = s.why(p, id), have = why === 'already carried' || why === 'already full', other = why === 'other side only'; return h('button.item' + (have ? '.have' : why ? '.no' : '') + (other ? '.other' : ''), { type: 'button', 'aria-label': (W[id] || GEAR[id]).name + (why ? ', ' + why : ''), onclick: () => this.buy(id), onpointerenter: () => this.about(id), onfocus: () => this.about(id) }, this.buyCol === ci ? h('kbd', String(i + 1)) : null, this.pic(id), h('span.n', (W[id] || GEAR[id]).name), h('span.c', have ? (why === 'already full' ? 'Full' : 'Have it') : other ? (W[id] || GEAR[id]).team ? 'Weir' : 'Kiln' : s.cost(p, id) ? num(s.cost(p, id)) : 'Free')); })))); u.cols.scrollLeft = old;
    }
    buy(id) { const g = this.g; if (!g.buy(id)) { g.snd('deny'); this.about(id, g.me && g.sim.why(g.me, id)); } this.shopDraw(); }
    about(id, why) { const u = this.buyUi, w = W[id] || GEAR[id]; if (!u || !w) return; u.foot.replaceChildren(this.pic(id, 'mid'), h('div', h('h3', w.name), h('p', why ? { 'not enough': 'You need ' + num(this.g.sim.cost(this.g.me, id) - this.g.me.money) + ' more credits.', 'hands full': 'You can carry four throwables.', 'other side only': 'Only ' + SIDE[w.team].name + ' can buy this. Take one from the ground instead.', 'already carried': 'You already have this.', 'already full': 'Your armour is already full.' }[why] || 'Not available now.' : w.desc)), this.stats(id)); }
    shopKey(n) { if (n < 1 || n > 6) return; if (this.buyCol < 0) { if (SHOP[n - 1]) { this.buyCol = n - 1; this.g.snd('tick'); this.shopDraw(); const c = this.buyUi.cols.children[n - 1]; if (c) c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } return; } const id = SHOP[this.buyCol].items[n - 1]; if (id) { this.about(id); this.buy(id); } this.buyCol = -1; this.shopDraw(); }
    shopTick() { const u = this.buyUi, s = this.g.sim; if (!u || !this.is('shop')) return; const t = s.o.free ? '' : s.phase === 'freeze' ? 'Round starts in ' + Math.ceil(s.phaseEnd - s.t) : s.phase === 'live' && s.o.mode !== 'ffa' && s.o.mode !== 'team' ? 'Closes in ' + Math.max(0, Math.ceil(s.liveT + 20 - s.t)) : 'Closes in ' + Math.max(0, Math.ceil(12 - (s.t - this.g.me.spawnT))); if (u.t !== t) { u.t = t; u.left.textContent = t; } if (u.me !== this.g.me || u.m !== this.g.me.money) { u.m = this.g.me.money; u.me = this.g.me; this.shopDraw(); } }

    /* ---------- squad orders ---------- */
    orders() { const g = this.g, s = g.sim, L = g.orders(); this.open('orders', h('div.orders', { role: 'menu', 'aria-label': 'Squad orders' }, h('h3', 'Squad orders'), L.map(([n, f], i) => h('button', { type: 'button', role: 'menuitem', onclick: () => { this.close('orders'); f(); } }, h('kbd', String(i + 1)), n))), { focus: false }); this.orderList = L; }

    /* ---------- score table ---------- */
    table(end) {
      const g = this.g, s = g.sim, round = s.o.mode === 'sabotage' || s.o.mode === 'extraction', solo = s.o.mode === 'ffa' || s.o.mode === 'ladder', my = g.own ? g.own.squad : 0;
      const row = (p, money) => h('tr' + (p === g.me || p.own ? '.me' : '') + (p.alive || end ? '' : '.out'), h('th', { scope: 'row' }, s.online && p.person ? this.face({ name: p.name, photo: p.pic }) : null, h('span', p.name), s.online && !p.person ? h('small', 'bot') : null, s.star === p && end ? ico('star') : null), money !== undefined ? h('td.m', money === null ? '' : num(p.money)) : null, s.o.mode === 'ladder' ? h('td', p.level + 1 + ' of ' + LADDER.length) : null, ...[p.k, p.d, p.a].map(v => h('td', String(v))), h('td', p.k ? Math.round(p.hs / p.k * 100) + '%' : ''), h('td', num(p.dealt)), round ? h('td', String(p.mvp)) : null, h('td', String(p.pts)), s.online ? h('td', p.person && p.lag !== null ? p.lag + ' ms' : '') : null);
      const head = m => h('thead', h('tr', h('th', { scope: 'col' }, 'Player'), m ? h('th', 'Credits') : null, s.o.mode === 'ladder' ? h('th', 'Weapon') : null, h('th', 'Takedowns'), h('th', 'Downs'), h('th', 'Assists'), h('th', 'Heads'), h('th', 'Damage'), round ? h('th', 'Stars') : null, h('th', 'Points'), s.online ? h('th', 'Ping') : null));
      const by = (a, b) => (s.o.mode === 'ladder' ? b.level - a.level : 0) || b.pts - a.pts || b.k - a.k; if (solo) return h('table', head(false), h('tbody', s.here.sort(by).map(p => row(p))));
      return h('div.squads', [my, 1 - my].map(sq => { const side = s.sideOf[sq], L = s.here.filter(p => p.squad === sq).sort(by); return h('div.' + SIDE[side].cls, h('h3', ico(SIDE[side].cls), SIDE[side].name, h('b', String(s.score[sq]))), h('table', head(round), h('tbody', L.map(p => row(p, round ? (sq === my || end ? 1 : null) : undefined))))); }), round && s.history.length ? h('ol.rounds', { 'aria-label': 'Rounds so far' }, s.history.map((r, i) => h('li.' + SIDE[r.side].cls, { title: `Round ${i + 1}: ${SIDE[r.side].name}` }, ico({ kill: 'down', time: 'clock', boom: 'boom', cut: 'cut', rescue: 'keeper' }[r.why])))) : null);
    }
    score(on) { if (on === !!this.sc) return; if (!on) { this.sc.remove(); this.sc = null; return; } const s = this.g.sim; this.sc = h('div.scoretab', h('section.sheet', h('header', h('h2', FL.maps[s.def.id].name), h('span', MODES.find(m => m.id === s.o.mode).name + (s.round ? ', round ' + s.round + ' of ' + s.rounds : ''))), h('div.body', this.table()))); this.root.append(this.sc); this.scT = s.t; }
    scoreTick() { const s = this.g.sim; if (this.sc && s.t - this.scT > 0.5) { this.scT = s.t; this.sc.querySelector('.body').replaceChildren(this.table()); } }
    result() {
      const g = this.g, s = g.sim, solo = s.o.mode === 'ffa' || s.o.mode === 'ladder', won = solo ? s.star.own : s.winner === g.own.squad, draw = s.winner < 0, place = solo ? s.here.sort((a, b) => (s.o.mode === 'ladder' ? b.level - a.level : 0) || b.k - a.k).indexOf(g.own) + 1 : 0;
      const title = draw ? 'A draw' : solo ? (won ? 'You win' : s.star.name + ' wins') : won ? 'Your squad wins' : 'Your squad loses', o = g.own, line = solo ? `You came ${place}${['th', 'st', 'nd', 'rd'][place > 3 || place < 1 ? 0 : place]} of ${s.here.length}, with ${o.k} takedowns.` : `${s.score[o.squad]} to ${s.score[1 - o.squad]}. You had ${o.k} takedowns and ${o.a} assists.`;
      this.score(false); this.open('result', h('div.scrim', this.panel(title, [h('p.lead', line), this.table(true)], s.online ? [this.btn('Back to the room', () => g.leave(), 'main', { 'data-first': true }), this.btn('Leave the room', () => g.lobby.quit())] : [this.btn('Play again', () => g.play(g.last), 'main', { 'data-first': true }), this.btn('Change the match', () => { g.leave(); this.setup(); }), this.btn('Main menu', () => g.leave())], 'big.' + (draw ? 'even' : won ? 'won' : 'lost'), null)));
    }

    /* ---------- readouts during play ---------- */
    buildHud() {
      const H = this.E = {}, k = (n, e) => (H[n] = e), root = this.hud; root.replaceChildren(
        k('top', h('div.top', k('l', h('div.pips.l')), h('div.clock', k('sl', h('b.sl', '0')), k('time', h('time', '0:00')), k('sr', h('b.sr', '0')), k('fuse', h('i.burn', { hidden: true }, h('b')))), k('r', h('div.pips.r')))),
        k('lead', h('div.lead', { hidden: true })),
        h('div.nw', k('radar', h('canvas.radar', { width: 200, height: 200 })), k('place', h('span.place'))), k('feed', h('ol.feed', { 'aria-hidden': 'true' })),
        h('div.sw', k('log', h('ol.log')), h('div.vit', k('purse', h('div.purse', ico('coin'), k('money', h('b')), k('shopK', h('span')))), h('div.life', k('hpw', h('span.hp', ico('plus'), k('hp', h('b', '100')), h('i', k('hpb', h('b'))))), k('arw', h('span.ar', k('ari', h('span')), k('ar', h('b', '0')), h('i', k('arb', h('b'))))), k('kit', h('span.kit', { hidden: true }, ico('cutter')))))),
        k('se', h('div.se', k('inv', h('div.inv')), h('div.ammo', k('gun', h('span.gn')), k('am', h('b')), k('rs', h('span.rs'))))),
        k('ban', h('div.banner', { role: 'status' })), k('tip', h('p.tip')), k('prog', h('div.prog', { hidden: true }, k('progt', h('span')), h('i', k('progb', h('b'))))), k('spec', h('div.spec', { hidden: true })), k('rep', h('div.report', { hidden: true })), k('fps', h('span.fps', { hidden: true })), k('line', h('p.lineout', { hidden: true, role: 'status' }, 'Connection trouble')), k('range', h('div.rangebox', { hidden: true })));
      this.rad = H.radar.getContext('2d');
    }
    put(k, v, f) { if (this.val[k] === v) return false; this.val[k] = v; if (f) f(v); else this.E[k].textContent = v; return true; }
    startHud(map) { this.val = {}; this.E.feed.replaceChildren(); this.E.log.replaceChildren(); this.E.ban.className = 'banner'; this.E.rep.hidden = true; this.bt = 0; this.map = map; this.rmap = plan(map, 4, { edge: 'rgba(28,20,16,.95)', low: [120, 98, 80], high: [214, 192, 162], ink: '#ffe2c9' }); }

    frame(p, view, dt) { // p = the person being looked through
      const g = this.g, s = g.sim, E = this.E, o = s.o, round = o.mode === 'sabotage' || o.mode === 'extraction', solo = o.mode === 'ffa' || o.mode === 'ladder', my = g.own, me = g.me, alive = p && p.alive, H = this;
      this.put('line', !!s.online && !!g.begun && g.net.silent, v => { E.line.hidden = !v; });
      /* top strip */
      const sq = my.squad, mine = s.sideOf[sq], t = s.phaseEnd - s.t, planted = s.phase === 'planted';
      this.put('mode', o.mode + mine, () => { E.top.className = 'top ' + (o.mode === 'range' ? 'off' : solo ? 'solo' : SIDE[mine].cls + '-l'); E.sl.className = 'sl ' + SIDE[mine].cls; E.sr.className = 'sr ' + SIDE[1 - mine].cls; E.radar.hidden = false; E.purse.hidden = !round && !o.free; });
      if (o.mode !== 'range') { if (!solo) { this.put('sl', s.score[sq]); this.put('sr', s.score[1 - sq]); this.pips('l', s.here.filter(q => q.squad === sq), true); this.pips('r', s.here.filter(q => q.squad !== sq), false); } this.put('time', s.over ? 'Final' : planted ? 'Fuse lit' : s.phase === 'over' ? 'Round ' + s.round : mmss(t)); this.put('late', !planted && t < 10.5 && s.phase === 'live' && !s.over, v => E.time.classList.toggle('late', v)); this.put('fz', s.phase === 'freeze', v => E.time.classList.toggle('fz', v)); }
      this.put('fuseon', planted, v => { E.fuse.hidden = !v; }); if (planted) E.fuse.style.setProperty('--f', clamp((s.charge.end - s.t) / o.fuse, 0, 1).toFixed(3));
      if (solo) { const L = s.here.sort((a, b) => (o.mode === 'ladder' ? b.level - a.level : 0) || b.k - a.k), i = L.indexOf(my), sh = L.slice(0, 3); if (i > 2) sh.push(my); this.put('lead', sh.map(q => q.id + ':' + (o.mode === 'ladder' ? q.level : q.k)).join(), () => { E.lead.hidden = false; E.lead.replaceChildren(...sh.map(q => h('span' + (q === my ? '.me' : ''), h('i', String(L.indexOf(q) + 1)), q.name, h('b', o.mode === 'ladder' ? String(q.level + 1) : String(q.k))))); }); } else this.put('lead', '', () => { E.lead.hidden = true; });
      /* health, armour, money */
      this.put('dead', !alive, v => this.hud.classList.toggle('dead', v)); if (!p && me && !me.alive && this.put('hp', 0)) { E.hpb.style.width = '0%'; E.hpw.classList.add('low'); } if (p) {
        const hp = Math.max(0, Math.ceil(p.hp)); if (this.put('hp', hp)) { E.hpb.style.width = hp + '%'; E.hpw.classList.toggle('low', hp < 26); } const ar = Math.ceil(p.armor); if (this.put('ar', ar)) { E.arb.style.width = ar + '%'; E.arw.classList.toggle('none', !ar); } this.put('helm', p.helm && ar > 0, v => E.ari.replaceChildren(ico(v ? 'shieldh' : 'shield'))); this.put('kitv', p.kit, v => { E.kit.hidden = !v; });
        this.put('money', o.free ? 'Free' : num(p.money)); const can = me === p && s.canBuy(p); this.put('can', can, v => { E.shopK.replaceChildren(...(v && !g.touch ? [h('kbd', keyName(this.set.keys.buy)), ' Shop'] : [])); });
        /* ammunition and what is carried */
        const it = p.item; if (it) { const w = it.w, lv = o.mode === 'ladder'; this.put('gun', w.name + (lv ? ` ${p.level + 1}/${LADDER.length}` : '')); this.put('am', w.mag ? it.ammo : ''); this.put('rs', w.mag && w.res && (me === p || !s.online) ? (o.free ? '∞' : it.res) : ''); this.put('lowam', !!w.mag && it.ammo <= w.mag * 0.25, v => E.se.classList.toggle('low', v)); }
        const inv = [1, 2, 2.5, 3].filter(q => p.inv[q]).map(q => [q, p.inv[q].w.id, 1]), nd = {}; for (const n of p.inv[4]) nd[n.w.id] = (nd[n.w.id] || 0) + 1; for (const n in nd) inv.push([4, n, nd[n]]); if (p.inv[5]) inv.push([5, 'charge', 1]); this.put('inv', inv.map(q => q.join(':')).join() + '|' + (it ? it.w.id : ''), () => E.inv.replaceChildren(...inv.map(([sl, id, n]) => h('span.s' + (it && it.w.id === id ? '.on' : '') + (sl === 4 || sl === 5 ? '.sm' : ''), h('i', String(Math.floor(sl))), this.sil(id), n > 1 ? h('em', 'x' + n) : null))));
      }
      this.put('place', p ? s.zone(p.x, p.y, p.z) : '');
      /* plant, cut and free */
      const a = p && p.act; this.put('act', a ? a.kind : '', v => { E.prog.hidden = !v; if (v) E.progt.textContent = { plant: 'Setting the charge', cut: 'Cutting the line', free: 'Freeing the keeper' }[v]; }); if (a) E.progb.style.width = clamp((s.t - a.t) / (a.end - a.t), 0, 1) * 100 + '%';
      this.put('tip', this.tipFor(me && me.alive ? me : null), v => { E.tip.replaceChildren(...(v ? v.split('|').map((q, i) => (i % 2 ? h('kbd', q) : q)) : [])); E.tip.classList.toggle('on', !!v); });
      if (this.bt && s.t > this.bt) { this.bt = 0; E.ban.classList.remove('on'); }
      for (const L of [E.feed, E.log]) while (L.firstChild && L.firstChild.until < g.now) L.firstChild.remove();
      if ((this.rn = (this.rn || 0) + 1) % 2 === 0 || !this.rDone) { this.rDone = true; this.drawRadar(p, view); } if (this.is('shop')) this.shopTick(); this.scoreTick();
    }
    pips(k, L, mine) { const key = L.map(p => p.id + (p.alive ? '1' : '0') + (mine ? Math.ceil(p.hp / 10) : '') + (p.human ? 'h' : '')).join(); this.put('p' + k, key, () => this.E[k].replaceChildren(...L.map(p => h('span.' + SIDE[p.team].cls + (p.alive ? '' : '.out') + (p.human ? '.me' : ''), ico(SIDE[p.team].cls), mine ? h('i', h('b', { style: { width: clamp(p.hp, 0, 100) + '%' } })) : null)))); }
    tipFor(p) {
      const g = this.g, s = g.sim, K = a => '|' + (g.touch ? { buy: 'Shop', use: 'Use' }[a] : keyName(this.set.keys[a])) + '|'; if (!p || p.act || this.is('shop')) return ''; const C = s.charge;
      if (s.phase === 'freeze') return s.canBuy(p) && !g.bought ? (g.touch ? 'Tap ' : 'Press ') + K('buy') + ' for the shop' : g.touch || s.online || s.phaseEnd - s.t < 2 ? '' : 'Press |Enter| to start now'; if (s.phase === 'live' && p.inv[5]) { if (s.siteAt(p)) return 'Hold ' + K('use') + ' to set the charge'; if (s.t - s.liveT < 9) return 'You have the charge. Take it to A or B'; }
      if (p.team === WEIR && C.state === 'planted' && Math.hypot(p.x - C.x, p.z - C.z) < 1.7 && Math.abs(p.y - C.y) < 1.4) return 'Hold ' + K('use') + ` to cut the line, ${p.kit ? 5 : 10} seconds`;
      if (p.team === WEIR && s.phase === 'live') for (const k of s.keepers) if ((k.state === 'held' || k.state === 'wait') && Math.hypot(k.x - p.x, k.z - p.z) < 1.7) return 'Hold ' + K('use') + ' to free the keeper';
      if ((this.tn = (this.tn || 0) + 1) % 6 === 0 || !this.td) { this.td = true; const d = s.lookDrop(p); this.tl = d ? d.item.w.name : ''; } if (this.tl) return K('use') + ' to pick up the ' + this.tl; if (p.item && p.item.w.mag && !p.item.ammo && !p.item.res && !s.o.free) return 'Out of ammo'; return '';
    }

    drawRadar(p, v) {
      const g = this.rad, s = this.g.sim, S = 200, R = 96, m = 2.05, k = m * 1, yaw = v.yaw; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(100, 100, R, 0, 7); g.clip(); g.fillStyle = 'rgba(40,30,25,.72)'; g.fillRect(0, 0, S, S);
      g.translate(100, 100); g.rotate(yaw); g.scale(k, k); g.translate(-v.x, -v.z); g.drawImage(this.rmap, 0, 0, this.map.def.w, this.map.def.d); g.restore();
      const at = (x, z) => { const dx = (x - v.x) * k, dz = (z - v.z) * k, c = Math.cos(yaw), q = Math.sin(yaw); let a = dx * c - dz * q, b = dx * q + dz * c; const l = Math.hypot(a, b), o = l > R - 7; if (o) { a *= (R - 7) / l; b *= (R - 7) / l; } return [100 + a, 100 + b, o]; }, me = this.g.me || this.g.own, side = p ? p.team : me.team, solo = s.o.mode === 'ffa' || s.o.mode === 'ladder';
      g.lineWidth = 2; g.strokeStyle = 'rgba(34,24,18,.9)'; for (const q of s.players) {
        if (!q.alive || q === p) continue; const mate = !solo && q.team === side; if (!mate) { const inf = !solo && s.brains ? s.brains.squads[side].info.get(q.id) : null; const seen = (q.spot && s.t - q.spot < 1.2) || (inf && inf.sure && s.t - inf.t < 1.6); if (!seen && s.o.mode !== 'range') continue; const [x, y] = at(q.x, q.z); g.fillStyle = '#ff4a35'; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.closePath(); g.fill(); g.stroke(); continue; }
        const [x, y, o] = at(q.x, q.z); g.save(); g.translate(x, y); g.rotate(yaw - q.yaw); g.fillStyle = side ? '#6fdcd6' : '#ffb27c'; g.globalAlpha = o ? 0.6 : 1; g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 5); g.lineTo(0, 2.5); g.lineTo(-5.5, 5); g.closePath(); g.stroke(); g.fill(); g.restore();
      }
      const C = s.charge, dot = (x, z, c, t) => { const [a, b] = at(x, z); g.fillStyle = c; g.beginPath(); g.arc(a, b, 6.500, 0, 7); g.fill(); g.stroke(); if (t) { g.fillStyle = '#2b211c'; g.font = '800 11px "Sofia Sans Extra Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, a, b + 0.500); } }; if (C.state === 'planted' || (C.state === 'dropped' && side === KILN)) dot(C.x, C.z, Math.sin(s.t * 9) > 0 ? '#ffd76a' : '#f0762f'); for (const q of s.keepers) if (side === WEIR ? q.state === 'follow' || q.state === 'wait' : q.state === 'held') dot(q.x, q.z, '#ffd76a'); if (s.o.mode === 'extraction' && side === WEIR) for (const r of this.map.def.rescue) dot((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, '#6fdcd6', 'R');
      g.save(); g.translate(100, 100); g.fillStyle = '#fff6e6'; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.stroke(); g.fill(); g.restore(); g.strokeStyle = 'rgba(255,243,221,.55)'; g.lineWidth = 2; g.beginPath(); g.arc(100, 100, R, 0, 7); g.stroke();
    }

    /* ---------- short messages ---------- */
    banner(title, sub, side, secs = 4, icon) { const b = this.E.ban; b.replaceChildren(icon ? ico(icon) : '', h('strong', title), sub ? h('span', sub) : ''); b.className = 'banner on ' + (side === undefined || side === null ? '' : SIDE[side].cls); this.bt = this.g.sim.t + secs; }
    kill(e) {
      const g = this.g, own = q => q && (q === g.me || q.own), n = q => h('b.' + SIDE[q.team].cls, q.name), li = h('li' + (own(e.p) || own(e.by) ? '.me' : '')); if (e.by && e.by !== e.p) li.append(n(e.by), ...(e.help ? [h('span.with', 'with'), n(e.help)] : [])); if (e.blind) li.append(ico('blind')); li.append(e.boom ? ico('boom') : e.w ? this.sil(e.w.id) : ico('fall')); if (e.smoke) li.append(ico('smoke')); if (e.wall) li.append(ico('wall')); if (e.hs) li.append(ico('head')); li.append(n(e.p)); li.until = g.now + (own(e.p) || own(e.by) ? 9 : 6); this.E.feed.append(li); while (this.E.feed.children.length > 6) this.E.feed.firstChild.remove();
    }
    say(name, text, side) { const last = this.said || (this.said = new Map()); if (!name && this.g.now - (last.get(text) || -99) < 7) return; last.set(text, this.g.now); const li = h('li', name ? h('b.' + SIDE[side].cls, name) : null, h('span', text)); li.until = this.g.now + 6; this.E.log.append(li); while (this.E.log.children.length > 5) this.E.log.firstChild.remove(); }
    spec(q, mode, can) { const k = q ? q.id + mode + can + Math.ceil(q.hp) + this.g.sim.phase : ''; this.put('spec', k, () => { this.E.spec.hidden = !q; if (q) this.E.spec.replaceChildren(h('span.who.' + SIDE[q.team].cls, ico(SIDE[q.team].cls), h('b', q.name), h('em', Math.ceil(q.hp) + ' health')), h('span', h('kbd', keyName(this.set.keys.fire)), ' next'), h('span', h('kbd', keyName(this.set.keys.jump)), mode ? ' their eyes' : ' behind them'), can ? h('span', h('kbd', keyName(this.set.keys.use)), ' take over') : '', this.g.sim.o.freeze && !this.g.sim.online && this.g.own.team !== undefined && /live|planted/.test(this.g.sim.phase) ? h('span', h('kbd', keyName(this.set.keys.inspect)), ' speed up') : ''); }); }
    report(e, dealt) { const r = this.E.rep; if (!e) { r.hidden = true; return; } r.hidden = false; const by = e.by, d = by && by !== e.p ? e.p.dmgBy.get(by.id) : null; r.replaceChildren(h('strong', by && by !== e.p ? [h('span', 'Taken down by '), h('b.' + SIDE[by.team].cls, by.name)] : e.boom ? 'Caught in the blast' : 'You went down'), e.w && by !== e.p ? h('span.how', this.sil(e.w.id), e.w.name + (e.hs ? ', head shot' : '') + (e.wall ? ', through a wall' : '')) : '', d ? h('span', `They did ${Math.round(d.d)} in ${d.n} ${d.n === 1 ? 'hit' : 'hits'}`) : '', dealt ? h('span', `You did ${Math.round(dealt.d)} in ${dealt.n} ${dealt.n === 1 ? 'hit' : 'hits'}`) : by && by !== e.p ? h('span', 'You did not hit them') : ''); }
    cursor(on, x, y) { this.cur.hidden = !on; if (on) this.cur.style.transform = `translate(${x}px,${y}px)`; }
  }
  Object.assign(FL, { UI, h, ico, KEYS, keyName, COLORS, GLAZES, SIDE, mmss });
})();
