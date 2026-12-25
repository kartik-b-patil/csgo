/* Fuseline: the screen where people make their character. It stands in the map behind the menu and shows every choice at
   once. A photo can be its face. The server keeps all of it with the person's account. */
'use strict';
(() => {
  const { h, LOOKS, SHADES, CLOTHS, SKINS, FACE, SIDE, clamp, lerp } = FL;
  /* Where it stands on each map: x, y, z, and the way it faces. */
  const PLACES = {
    stepwell: [37.75, 0, 31.25, 1.38], saltworks: [43.75, 0, 37.25, 1.37],
    coldstore: [69.75, 0, 61.75, -1.72], bottleyard: [18.75, 0, 14.75, -2.95],
  };
  /* The same daylight everywhere, so that a skin tone or a photo looks the same at night and at sunset. The colour of the
     sun; and of the light from all around, with the way it comes from for red, green and blue. */
  const LIGHT = { sun: [2.75, 2.4, 2], sky: [0.56, 0.52, 0.5, 0.2, -0.2, -0.1, 0.2, -0.1, -0.1, 0.18, 0, -0.08] };
  /* What the camera shows, in metres: the height it looks at, how much fits in the picture, and how far away it stands. */
  const FACE_VIEW = [1.665, 0.56, 2], WHOLE_VIEW = [0.93, 2.2, 4.2], SMALL_VIEW = [1.67, 0.4, 2]; // the last is the face on a phone
  const NEW = 'new'; // the address of a photo that is not saved yet
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  const copy = look => JSON.parse(JSON.stringify(look));

  class Character {
    constructor(game) {
      this.g = game;
      this.ui = game.ui;
      this.net = game.net;
      this.on = false;   // the screen is open, and the scene behind it is ours
      this.look = null;  // as chosen so far; its photo is an address, '' for none, or NEW
      this.shot = null;  // a new photo and how it lies, null when the old one goes, undefined when nothing changes
      this.draft = null; // the same, for a photo that is being placed, and what the look had before
      this.plain = '';   // the skin tone before there was a photo
      this.side = 0;     // whose clothes it wears
      this.near = true;  // we look at the face, not at all of it
      this.icon = {};    // the small picture for the menu, and what it was taken of
    }

    /* ---------- in the main menu ---------- */

    /* Who is signed in, with the small picture of their character. It opens this screen. */
    badge() {
      const { me } = this.net, { ui } = this;
      const picture = h('img', { alt: '', draggable: false }), say = 'Your character';
      const open = h('button.who', { type: 'button', title: say, 'aria-label': say, onclick: () => { this.g.snd('tick'); this.open(); },
        onpointerenter: () => this.g.snd('hover') }, picture);
      this.portrait(picture);
      return h('div.signed', ui.face(me), h('p', h('span', 'Signed in as'), h('strong', me.name)), open);
    }
    async portrait(img) {
      const { look } = this.net.me, key = JSON.stringify([look, this.side]);
      img.hidden = this.icon.key !== key;
      if (img.hidden) {
        await (look.photo && FL.photoOf(look.photo).ready);
        while (this.g.busy) await new Promise(r => setTimeout(r, 100)); // the graphics card has a map to load
        if (!img.isConnected || !this.g.R) return;
        this.icon = { key, src: this.g.R.portrait(look, this.side, 128) };
        img.hidden = false;
      }
      img.src = this.icon.src;
    }

    /* ---------- the screen ---------- */

    /* note: something the person has to know first. */
    open(note = '') {
      const { ui, net, g } = this;
      ui.close('character');
      if (!net.me) return this.signIn(note);
      this.look = copy(net.me.look);
      this.was = JSON.stringify(this.look);
      this.shot = undefined;
      this.plain = '';
      this.turned = 0.4;
      this.zoom = this.near ? 1 : 0;
      this.pose = new FL.Pose();
      this.body = h('div');
      this.foot = h('div');
      this.title = h('h2', 'Your character');
      const back = () => this.back();
      const sheet = ui.panel('Your character', this.body, this.foot, 'dress', back);
      sheet.querySelector('h2').replaceWith(this.title);
      ui.open('character', h('div.dressing', sheet, this.stage()), { back, gone: () => this.gone() });
      this.on = true;
      document.body.classList.add('dressing-up');
      document.body.classList.remove('cut');
      g.R.fx.reset(); // the smoke and the marks of the match behind the menu
      this.choices();
      this.say(note);
    }
    signIn(note) {
      const { ui, g } = this;
      const parts = g.lobby.signIn('Make your own character, with your photo as its face if you like. It stays with your account, so you '
        + 'have it on every device.', 'character', why => this.open(why));
      ui.open('character', h('div.scrim', ui.panel('Your character', h('div.friends', note && h('p.warn', { role: 'status' }, note), parts),
        null, 'slim')), { focus: false });
    }
    gone() {
      this.on = false;
      this.draft = this.shot = null;
      document.body.classList.remove('dressing-up', 'placing');
      FL.photos.delete(NEW);
      if (this.g.R) this.g.R.newFace(NEW);
    }
    back() {
      if (this.draft) return this.cancel();
      if (JSON.stringify(this.look) === this.was && this.shot === undefined) return this.ui.close('character');
      const { ui } = this;
      ui.open('unsaved', h('div.scrim', ui.panel('Save the changes?', h('p', 'Your character has changes that are not saved yet.'),
        [ui.btn('Save', () => { ui.close('unsaved'); this.save(); }, 'main', { 'data-first': true }),
          ui.btn('Do not save', () => ui.close('character'))], 'slim', () => ui.close('unsaved'))));
    }
    say(note) { if (this.note) this.note.replaceChildren(note ? h('p.warn', { role: 'status' }, note) : ''); }

    /* The free part of the window, where the character stands. */
    stage() {
      const { ui } = this;
      this.stand = h('div.stand', { tabIndex: 0, role: 'img', 'aria-label': 'Your character. Drag, or use the arrow keys, to turn it.' });
      let from = null;
      this.stand.addEventListener('pointerdown', e => { from = e.clientX; this.stand.setPointerCapture(e.pointerId); });
      this.stand.addEventListener('pointermove', e => {
        if (from === null) return;
        this.turned += (e.clientX - from) * 0.011;
        from = e.clientX;
      });
      for (const end of ['pointerup', 'pointercancel']) this.stand.addEventListener(end, () => { from = null; });
      this.stand.addEventListener('keydown', e => {
        const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!way) return;
        e.preventDefault();
        this.turned += way * 0.25;
      });
      this.views = ui.choice('View', [['Face', true], ['Whole body', false]], () => this.near, v => { this.near = v; });
      return h('div.scene', this.stand, h('div.standset', this.views,
        ui.choice('Clothes', SIDE.map((s, i) => [s.name, i]), () => this.side, v => { this.side = v; })));
    }
    /* One picture of it, instead of the match behind the menu. */
    frame(dt) {
      const { g } = this, { R } = g, [x, y, z, yaw] = PLACES[g.sim.def.id] || PLACES.stepwell, t = g.now;
      this.zoom += ((this.near ? 1 : 0) - this.zoom) * (calm ? 1 : 1 - Math.exp(-dt * 7));
      const box = this.stand.getBoundingClientRect(), W = innerWidth, H = innerHeight, a = yaw + Math.PI;
      const [eye, high, far] = (box.height < 340 ? SMALL_VIEW : FACE_VIEW).map((v, i) => lerp(WHOLE_VIEW[i], v, this.zoom));
      const cam = { x: x + Math.sin(a) * far, y: y + eye, z: z + Math.cos(a) * far, yaw: a, pitch: 0, roll: 0, time: t % 3600,
        fov: 2 * Math.atan(high * H / Math.max(60, box.height) / 2 / far),
        shift: [(box.left + box.right) / W - 1, 1 - (box.top + box.bottom) / H] };
      const me = { ...FL.AT_EASE, yaw: yaw + this.turned, pitch: calm ? 0 : 0.025 * Math.sin(t * 0.9) };
      this.pose.update(me, x, y, z, dt, t);
      R.fx.blobs = [{ x, y: y + 0.02, z, r: 0.46, a: 0.5 }];
      R.frame(cam, { people: [{ pose: this.pose, kind: this.side, look: this.look, fine: true, w: null }], things: [], light: LIGHT });
      g.A.frame({ ...cam, deaf: 0 }, null);
    }

    /* ---------- what people can choose ---------- */

    /* again: the photo row is what the person was busy with. */
    choices(again) {
      const { look, net, ui } = this;
      this.draft = null;
      document.body.classList.remove('placing');
      this.title.textContent = 'Your character';
      const rows = []; // brings a row up to date, or hides it when there is nothing to choose
      const row = (label, key, names, colors, when = () => true) => {
        const name = h('span.lab', label), set = h(`div.choice${colors ? '.dots' : ''}`, { role: 'radiogroup', 'aria-label': label });
        const all = names.map((say, i) => {
          const value = key === 'skin' ? SKINS[i] : i;
          const b = h('button', { type: 'button', role: 'radio', className: colors ? 'tone' : 'opt', onclick: () => {
            this.g.snd('tick');
            look[key] = value;
            if (key === 'body' && value) look.beard = 0;
            draw();
          } }, colors ? null : say);
          if (colors) { b.style.background = colors[i]; b.title = say; b.setAttribute('aria-label', say); }
          return [b, value];
        });
        const node = h('div.field.wide', name, set);
        set.append(...all.map(([b]) => b));
        rows.push(() => {
          node.hidden = !when();
          for (const [b, value] of all) { b.classList.toggle('on', look[key] === value); b.setAttribute('aria-checked', look[key] === value); }
        });
        return node;
      };
      const style = () => LOOKS.hair[look.hair], cloth = () => /Turban|Headscarf/.test(style());
      const draw = () => { for (const f of rows) f(); };
      this.note = h('div');
      this.body.replaceChildren(this.note, h('div.looks',
        this.photoRow(),
        row('Body', 'body', LOOKS.body),
        row('Skin tone', 'skin', SKINS.map((_, i) => `Tone ${i + 1} of ${SKINS.length}`), SKINS, () => !look.photo),
        row('Hair', 'hair', LOOKS.hair),
        row('Hair colour', 'shade', LOOKS.shade, SHADES, () => !look.photo || !(cloth() || style() === 'Bald')),
        row('Cloth colour', 'cloth', LOOKS.cloth, CLOTHS, cloth),
        row('Beard', 'beard', LOOKS.beard, null, () => !look.photo && !look.body),
        row('Glasses', 'glasses', LOOKS.glasses)));
      draw();
      this.foot.replaceChildren(ui.btn('Save', () => this.save(), 'main'),
        net.me.kept ? ui.btn('Delete', () => this.sure()) : '');
      if (again) this.body.querySelector('.photo button').focus({ preventScroll: true });
    }
    photoRow() {
      const { ui, look } = this;
      const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => { if (file.files[0]) this.pick(file.files[0]); } });
      const ask = (label, cls) => ui.btn(label, () => { file.value = ''; file.click(); }, cls);
      const drop = () => {
        const off = c => FL.hex(c).reduce((d, v, i) => d + (v - FL.hex(look.skin)[i]) ** 2, 0);
        look.skin = this.plain || [...SKINS].sort((a, b) => off(a) - off(b))[0]; // or the closest there is to choose from
        look.photo = '';
        this.shot = JSON.parse(this.was).photo ? null : undefined;
        this.choices(true);
      };
      const show = look.photo && h('canvas.shot', { width: 64, height: 80, 'aria-hidden': 'true' });
      if (show) FL.photoOf(look.photo).ready.then(() => {
        const { picture } = FL.photos.get(look.photo) || {};
        if (picture) show.getContext('2d').drawImage(picture, 0, 0, 64, 80);
      });
      return h('div.field.wide.photo', h('span.lab', 'Your photo as the face'),
        look.photo ? h('div.pics', show, ask('Change', 'small'), this.shot ? ui.btn('Move', () => this.place(this.shot), 'small') : null, ui.btn('Remove', drop, 'small'))
          : ask('Add a photo'),
        h('small', look.photo ? 'Everyone in your matches sees it.' : 'Only if you want to. Use a picture of yourself: everyone in your matches sees it.'), file);
    }

    /* ---------- a photo ---------- */

    async pick(file) {
      const img = new Image(), url = URL.createObjectURL(file);
      let found = null;
      try {
        img.src = url;
        await img.decode();
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = canvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const cover = Math.max(FACE.w / c.width, FACE.h / c.height);
        // Most faces are in the middle, and about half as wide as the shorter side of the picture.
        const at = { x: 0, y: 0, size: Math.max(cover, 600 / Math.min(c.width, c.height)), tilt: 0 };
        found = { img: c, least: cover * 0.6, most: cover * 12, at };
      } catch {
        return this.say('This file cannot be opened as a picture. Please try a JPG or PNG.');
      } finally { URL.revokeObjectURL(url); }
      if (this.on) this.place(found);
    }
    /* Lets the person lay their face over the character's: move, size and tilt. The character shows it at once. */
    place({ img, least, most, at: before }) {
      const { ui, look } = this, view = canvas(FACE.w, FACE.h), at = { ...before };
      this.draft = { img, least, most, at, view, had: { photo: look.photo, skin: look.skin } };
      if (!look.photo) this.plain = look.skin;
      document.body.classList.add('placing');
      this.title.textContent = 'Place your photo';
      this.near = true;
      this.views.draw();
      this.turned = 0.12; // nearly from the front, as in the photo
      look.photo = NEW;
      const show = () => {
        this.paint();
        this.wear(view);
        for (const f of sync) f();
      };
      const settle = () => { look.skin = this.tone(view); }; // the neck follows when a move is over
      const sync = [];
      const slider = (label, get, put, min, max) => {
        const i = h('input', { type: 'range', min, max, step: 0.01, 'aria-label': label, oninput: () => { put(+i.value); show(); }, onchange: settle });
        sync.push(() => { i.value = get(); i.style.setProperty('--v', `${(i.value - min) / (max - min) * 100}%`); });
        return h('label.field.lay', h('span.lab', label), i);
      };
      const box = h('div.crop', { tabIndex: 0, role: 'group', 'aria-label': 'Your photo. Drag it, or use the arrow keys, to move it.' }, view, h('div.guide', { html: GUIDE }));
      this.gestures(box, show, settle);
      this.note = h('div');
      this.body.replaceChildren(this.note, h('div.placer', box,
        h('p', 'Move the photo until your eyes are in the two rings and your mouth is on the line.'),
        slider('Size', () => Math.log2(at.size), v => this.lay(0, 0, 2 ** v / at.size, 0), Math.log2(least), Math.log2(most)),
        slider('Tilt', () => at.tilt, v => this.lay(0, 0, 1, v - at.tilt), -0.8, 0.8)));
      this.foot.replaceChildren(
        ui.btn('Use this photo', () => { settle(); this.shot = this.draft; this.choices(true); }, 'main'),
        ui.btn('Cancel', () => this.cancel()));
      show();
      settle();
      box.focus({ preventScroll: true });
    }
    cancel() {
      Object.assign(this.look, this.draft.had);
      if (this.shot) this.wear(this.shot.view);
      this.choices(true);
    }
    /* The new photo is this canvas. */
    wear(picture) {
      FL.photos.set(NEW, { picture, ready: Promise.resolve() });
      if (this.g.R) this.g.R.newFace(NEW);
    }
    /* Moves the photo by dx, dy, makes it f times as large and turns it, around a point of the picture. All in its pixels,
       counted from the middle, where there is always a part of the photo. */
    lay(dx, dy, f, turn, px = 0, py = 0) {
      const { img, at, least, most } = this.draft;
      f = clamp(at.size * f, least, most) / at.size;
      turn = clamp(at.tilt + turn, -0.8, 0.8) - at.tilt;
      const c = Math.cos(turn) * f, s = Math.sin(turn) * f, u = at.x - px, v = at.y - py;
      at.size *= f;
      at.tilt += turn;
      const x = px + u * c - v * s + dx, y = py + u * s + v * c + dy, ct = Math.cos(at.tilt), st = Math.sin(at.tilt);
      const a = clamp((-x * ct - y * st) / at.size, -img.width / 2, img.width / 2), b = clamp((x * st - y * ct) / at.size, -img.height / 2, img.height / 2);
      at.x = -(a * ct - b * st) * at.size;
      at.y = -(a * st + b * ct) * at.size;
    }
    /* One finger or the mouse moves it, two fingers also size and tilt it, and so does the wheel. */
    gestures(box, show, settle) {
      const down = new Map(), k = () => FACE.w / box.clientWidth;
      const spot = e => { const r = box.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) * k(), (e.clientY - r.top - r.height / 2) * k()]; };
      box.addEventListener('pointerdown', e => { down.set(e.pointerId, spot(e)); box.setPointerCapture(e.pointerId); });
      box.addEventListener('pointermove', e => {
        const old = down.get(e.pointerId);
        if (!old) return;
        const now = spot(e), other = [...down].find(([id]) => id !== e.pointerId);
        if (other) {
          const [ox, oy] = other[1], [a, b] = [old, now].map(([x, y]) => [Math.hypot(x - ox, y - oy) || 1, Math.atan2(y - oy, x - ox)]);
          this.lay(0, 0, b[0] / a[0], Math.atan2(Math.sin(b[1] - a[1]), Math.cos(b[1] - a[1])), ox, oy);
        } else this.lay(now[0] - old[0], now[1] - old[1], 1, 0);
        down.set(e.pointerId, now);
        show();
      });
      for (const end of ['pointerup', 'pointercancel']) box.addEventListener(end, e => { if (down.delete(e.pointerId)) settle(); });
      box.addEventListener('wheel', e => {
        e.preventDefault();
        this.lay(0, 0, Math.exp(-clamp(e.deltaY, -200, 200) * 0.0015), 0, ...spot(e));
        show();
        clearTimeout(this.wheel);
        this.wheel = setTimeout(() => { if (this.draft) settle(); }, 200);
      }, { passive: false });
      box.addEventListener('keydown', e => {
        const step = e.shiftKey ? 12 : 3, way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!way) return;
        e.preventDefault();
        this.lay(way[0] * step, way[1] * step, 1, 0);
        show();
        settle();
      });
    }
    /* Draws the photo as it lies now. */
    paint() {
      const { img, at, view } = this.draft, g = view.getContext('2d', { willReadFrequently: true });
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = this.look.skin;
      g.fillRect(0, 0, FACE.w, FACE.h);
      g.translate(FACE.w / 2 + at.x, FACE.h / 2 + at.y);
      g.rotate(at.tilt);
      g.scale(at.size, at.size);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, -img.width / 2, -img.height / 2);
    }
    /* The skin tone of a photo: what is in the middle of the colours on both cheeks. */
    tone(view) {
      const g = view.getContext('2d', { willReadFrequently: true }), all = [];
      for (const x of [0.19, 0.71]) {
        const { data } = g.getImageData(Math.round(x * FACE.w), Math.round(0.49 * FACE.h), 32, 36);
        for (let i = 0; i < data.length; i += 4) all.push([data[i], data[i + 1], data[i + 2]]);
      }
      const bright = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
      all.sort((a, b) => bright(a) - bright(b));
      const mid = all.slice(Math.floor(all.length * 0.45), Math.ceil(all.length * 0.75));
      return `#${[0, 1, 2].map(i => Math.round(mid.reduce((t, c) => t + c[i], 0) / mid.length).toString(16).padStart(2, '0')).join('')}`;
    }
    /* As a JPEG in letters, small enough for the server, or null if there is no way. */
    async letters(view) {
      for (let q = 0.9; q > 0.2; q -= 0.1) {
        const file = await new Promise(r => { view.toBlob(r, 'image/jpeg', q); });
        if (!file || file.size > FACE.most) continue;
        return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(file); });
      }
      return null;
    }

    /* ---------- keeping it ---------- */

    async save() {
      const { shot, look, net } = this, body = { look };
      const [go] = this.foot.children;
      go.disabled = true;
      go.textContent = 'Saving';
      if (shot !== undefined) body.photo = shot && await this.letters(shot.view);
      const a = shot && !body.photo ? { why: 'This photo cannot be saved. Please try another one.' }
        : await net.ask('api/character', body).catch(() => ({ why: 'The game server could not be reached. Please try again.' }));
      if (a.look && shot) FL.photos.set(a.look.photo, { picture: shot.view, ready: Promise.resolve() });
      this.kept(a);
    }
    /* What the server made of it. */
    kept(a) {
      const { net, ui } = this;
      if (a.look) {
        Object.assign(net.me, { look: a.look, kept: a.kept });
        ui.close('character');
        return ui.greet();
      }
      if (a.me === null) { // the sign-in has run out, or they signed out in another tab
        net.me = null;
        ui.greet();
      }
      if (!this.on) return;
      if (!net.me) return this.open(a.why);
      this.choices();
      this.say(a.why);
    }
    sure() {
      const { ui, net } = this;
      const drop = async () => {
        const a = await net.ask('api/character', { look: null }).catch(() => ({ why: 'The game server could not be reached. Please try again.' }));
        ui.close('unsaved');
        this.kept(a);
      };
      ui.open('unsaved', h('div.scrim', ui.panel('Delete your character?', h('p', 'The server deletes your character and your photo. You can make a new one at any time.'),
        [ui.btn('Keep it', () => ui.close('unsaved'), 'main', { 'data-first': true }), ui.btn('Delete', drop)], 'slim', () => ui.close('unsaved'))));
    }
  }

  /* Drawn over a photo that is being placed: the edge of the face, both eyes and the mouth, where the head has them. */
  const down = y => (1 - (y - FL.PIC.y) / FL.PIC.h) * FACE.h, EX = 0.0311 / FL.PIC.w * FACE.w, EY = down(FL.EYE), MY = down(FL.MOUTH);
  const OUTLINE = 'M160 20C248 20 298 88 298 172C298 262 240 380 160 380C80 380 22 262 22 172C22 88 72 20 160 20Z';
  const marks = `<path d="${OUTLINE}"/><circle cx="${160 - EX}" cy="${EY}" r="17"/><circle cx="${160 + EX}" cy="${EY}" r="17"/><path d="M122 ${MY}H198"/>`;
  const GUIDE = `<svg viewBox="0 0 ${FACE.w} ${FACE.h}"><path d="M0 0H${FACE.w}V${FACE.h}H0Z${OUTLINE}" fill="rgba(38,28,23,.5)" fill-rule="evenodd"/>`
    + `<g fill="none" stroke="#2b211c" stroke-opacity=".55" stroke-width="6">${marks}</g><g fill="none" stroke="#fff3dd" stroke-width="2.6">${marks}</g></svg>`;

  Object.assign(FL, { Character });
})();
