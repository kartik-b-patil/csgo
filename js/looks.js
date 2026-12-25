/* Fuseline: what people can choose for their character. The page draws it, the server checks and keeps it. No DOM use. */
'use strict';
(() => {
  /* A choice is kept as its place in the list, so new ones go at the end. */
  const LOOKS = {
    body: ['Man', 'Woman'],
    hair: ['Short', 'Side part', 'Curly', 'Long', 'Bob', 'Bun', 'Ponytail', 'Shaved', 'Bald', 'Turban', 'Headscarf'],
    shade: ['Black', 'Dark brown', 'Brown', 'Light brown', 'Blond', 'Red', 'Grey', 'White'],
    beard: ['None', 'Stubble', 'Moustache', 'Short beard', 'Full beard'],
    glasses: ['None', 'Round', 'Square', 'Sunglasses'],
    cloth: ['Black', 'Navy', 'Maroon', 'Saffron', 'Green', 'Sky blue', 'Grey', 'White'], // of a turban or a headscarf
  };
  const SHADES = ['#1b1512', '#33211a', '#553523', '#8a5a34', '#c79a58', '#8c3c1c', '#8d8984', '#dcd7cf'];
  const CLOTHS = ['#1a1a1f', '#22335a', '#6d1f2a', '#d9822b', '#2f5d3a', '#7fa9c9', '#8d8984', '#efe9dc'];
  const SKINS = ['#f1cdb0', '#e1ac86', '#cc9366', '#b1784c', '#8f5836', '#6c3f27', '#482a1b'];
  const FACE = { w: 320, h: 400, most: 60000 }; // the photo: pixels, and bytes at most

  /* A character with only known choices in it, or null when it is none. Its photo is looked after separately. */
  const tidyLook = raw => {
    if (!raw || typeof raw !== 'object') return null;
    const look = { skin: /^#[0-9a-f]{6}$/.test(raw.skin) ? raw.skin : SKINS[2] };
    for (const k in LOOKS) look[k] = Number.isInteger(raw[k]) && raw[k] in LOOKS[k] ? raw[k] : 0;
    return look;
  };
  /* What people look like who have not made a character. It follows from their id, so everyone sees the same. */
  const someLook = id => {
    let seed = 7;
    for (const c of String(id)) seed = Math.imul(seed, 31) + c.charCodeAt(0) | 0;
    const r = new FL.Rng(seed), body = r.int(2);
    return { skin: r.pick(SKINS), body, hair: r.pick(body ? [3, 4, 5, 6] : [0, 1, 2, 7]), shade: r.int(4), beard: body ? 0 : r.int(4),
      glasses: r.chance(0.25) ? 1 + r.int(2) : 0, cloth: 0, photo: '' };
  };
  Object.assign(FL, { LOOKS, SHADES, CLOTHS, SKINS, FACE, tidyLook, someLook });
})();
