/* The game's own rules, bots and maps, loaded into Node. They are the same files the browser runs. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FILES = ['core', 'looks', 'world', 'mapkit', 'nav', 'weapons', 'sim', 'bots',
  'maps/stepwell', 'maps/saltworks', 'maps/coldstore', 'maps/bottleyard', 'rules', 'wire'];

for (const name of FILES) {
  const file = path.join(__dirname, '..', 'js', name + '.js');
  vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file });
}

module.exports = globalThis.FL;
