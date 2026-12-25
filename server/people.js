/* The characters people made, kept with their account until they delete them. Each person has one small file for the
   choices and, if they added a photo, one for that. */
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { FACE, tidyLook, someLook } = require('./engine.js');

/* The picture alone, without anything else a camera or a program put in the file, such as the place it was taken at.
   Null unless it is a JPEG of exactly the size that the page makes. */
function cleanPhoto(raw) {
  if (raw.length > FACE.most || raw.length < 4 || raw.readUInt16BE(0) !== 0xffd8) return null;
  const keep = [raw.subarray(0, 2)];
  let sized = false;
  for (let i = 2; i + 4 <= raw.length;) {
    const mark = raw.readUInt16BE(i), end = i + 2 + raw.readUInt16BE(i + 2);
    if (mark < 0xffc0 || end > raw.length) return null;
    if (mark === 0xffda) { // the picture itself starts here, and goes on to the end mark
      const stop = raw.indexOf('ffd9', end, 'hex');
      return sized && stop > 0 ? Buffer.concat([...keep, raw.subarray(i, stop + 2)]) : null;
    }
    if (mark >= 0xffc0 && mark <= 0xffc2) {
      if (end - i < 10 || raw.readUInt16BE(i + 5) !== FACE.h || raw.readUInt16BE(i + 7) !== FACE.w) return null;
      sized = true;
    }
    if (!(mark > 0xffe0 && mark <= 0xffef) && mark !== 0xfffe) keep.push(raw.subarray(i, end));
    i = end;
  }
  return null;
}

/* dir: a folder that survives a deploy. Without one, everything is forgotten when the server stops. */
function createPeople(dir = null) {
  const known = new Map(); // id -> { look, key, photo }, or null for people without a character
  const file = (id, type) => path.join(dir, 'people', `${id}.${type}`);
  const write = (name, data) => { // a server that stops half way leaves the old file, never half a one
    fs.mkdirSync(path.dirname(name), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${name}.new`, data, { mode: 0o600 });
    fs.renameSync(`${name}.new`, name);
  };
  function find(id) {
    if (!known.has(id)) {
      let found = null;
      try {
        const { key, ...look } = JSON.parse(fs.readFileSync(file(id, 'json'), 'utf8'));
        found = { look: tidyLook(look), key };
      } catch { /* they have none */ }
      known.set(id, found);
    }
    return known.get(id);
  }

  return {
    /* How this person looks. photo says where their photo is, as in /api/photo/<photo>, or is empty. */
    look(id) {
      const p = find(id);
      return p ? { ...p.look, photo: p.key ? `${id}/${p.key}` : '' } : someLook(id);
    },
    /* Did they make a character themselves? */
    has: id => !!find(id),
    /* Keeps a character. photo: the bytes of a new one, null for none, or undefined to leave it as it is. Says whether
       it could be used. */
    save(id, raw, photo) {
      const look = tidyLook(raw), clean = photo && cleanPhoto(photo), was = find(id);
      if (!look || (photo && !clean)) return false;
      const key = clean ? crypto.createHash('sha256').update(clean).digest('hex').slice(0, 16) : photo === null || !was ? '' : was.key;
      if (dir && clean) write(file(id, 'jpg'), clean);
      if (dir) write(file(id, 'json'), JSON.stringify({ ...look, key }));
      if (dir && !key) fs.rmSync(file(id, 'jpg'), { force: true });
      known.set(id, { look, key, photo: dir ? null : clean || (key && was.photo) });
      return true;
    },
    forget(id) {
      if (dir) for (const type of ['jpg', 'json']) fs.rmSync(file(id, type), { force: true });
      known.set(id, null);
    },
    /* Whoever asks was told where it is, so look() has already found this person. Made-up ids leave nothing behind. */
    photo(id, key) {
      const p = known.get(id);
      if (!p || !p.key || p.key !== key) return null;
      try { return dir ? fs.readFileSync(file(id, 'jpg')) : p.photo; } catch { return null; }
    },
  };
}

module.exports = { createPeople };
