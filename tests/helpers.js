'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Papa = require('papaparse');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

/* One row of all-mark-data.csv, with the defaults of an ordinary public mark */
function row(text, fields = {}) {
  return {
    text, category: 'Quest', subcategories: '', uniqueGroup: '', classExclusive: 'No', public: 'Yes',
    obtainable: 'Yes', color: 'White', icon: '', acquiredFrom: '', levelRange: '', details: '', ...fields,
  };
}

/* A mark only the given classes can get, e.g. classMark('Blade Smith', 'Rogue,Warrior') */
function classMark(text, classes, fields = {}) {
  return row(text, { category: 'Class', classExclusive: 'Yes', subcategories: classes, ...fields });
}

const BASE = ['Monk', 'Priest', 'Rogue', 'Warrior', 'Wizard'];

/* A small set of marks covering each kind of rule. Tests use these, so editing the CSV doesn't break them. */
function sampleRows() {
  return [
    row('Master', { category: 'Other' }),
    ...BASE.map(c => classMark(`Attempting ${c} Dedication`, c, { uniqueGroup: 'Subbing' })),
    ...BASE.map(c => classMark(`${c} Dedication`, c, { uniqueGroup: 'Subbing' })),
    classMark('Fist Fighter', 'Monk'),
    classMark('Prayer Keeper', 'Priest'),
    classMark('Lock Picker', 'Rogue'),
    classMark('Sword Bearer', 'Warrior'),
    classMark('Spell Weaver', 'Wizard'),
    classMark('Blade Smith', 'Rogue,Warrior'),
    classMark('Herbalist', 'Monk,Priest,Wizard'),
    classMark('Learned Archer AB40', 'Archer'),
    classMark('Learned Gladiator AB40', 'Gladiator'),
    classMark('- Learned Stone Skin', 'Medenian', { public: 'No' }),
    classMark('Pure Vineyard', 'Summoner,Pure'),
    classMark('Three Move', 'Druid,Pure', { public: 'No' }),
    row('Completed Ciad Quest', { levelRange: '1-25' }),
    row('Great Soldier of the Goblin War', { levelRange: '94 to Grand Master' }),
    row('Old Festival', { category: 'Event', obtainable: 'No' }),
    row('Rumoured Mark', { category: 'Event', obtainable: 'Maybe' }),
    row('Red Sash', { category: 'Arena', uniqueGroup: 'Sash' }),
    row('Blue Sash', { category: 'Arena', uniqueGroup: 'Sash' }),
    row('- Secret Handshake', { public: 'No', color: 'Brown' }),
    row('Sour Grapes', { color: 'Orange' }),
    row('Loves <Aisling>', { category: 'Other' }),
    row('Helped Nigel', { acquiredFrom: 'Nigel in Mileth', details: 'See the [guide](/guide)' }),
  ];
}

/* The rows of the real data file */
function realRows() {
  return Papa.parse(read('_data/all-mark-data.csv'), { header: true, skipEmptyLines: true }).data;
}

module.exports = { ROOT, read, row, classMark, sampleRows, realRows, Papa };
