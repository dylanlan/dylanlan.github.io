'use strict';

/* Checks _data/all-mark-data.csv for mistakes. Its links are checked against the built site by
   .github/scripts/check_links.py. */

const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('../assets/js/legend-mark-rules.js');
const LegendMatcher = require('../assets/js/legend-mark-matcher.js');
const { read, realRows, Papa } = require('./helpers.js');

const rows = realRows();

/* What subcategories of a class exclusive mark can say besides the class. Add new ones here. */
const CLASS_TAGS = [
  'Pure', 'Medenian', 'Cail', 'Ceannlaidir', 'Deoch', 'Fiosachd', 'Glioca', 'Gramail', 'Luathas', 'Sgrios',
  'Nightmare', 'Dark Artifact', 'Excommunication',
];
const ALLOWED = {
  category: ['Class', 'Quest', 'Daily Quest', 'Religious', 'Political', 'Guild', 'College', 'Arena', 'Pet', 'Event', 'Other'],
  classExclusive: ['', 'No', 'Yes'],
  public: ['Yes', 'No'],
  obtainable: ['Yes', 'No', '?', 'Yes?'],
  color: ['', 'White', 'Blue', 'Brown', 'Orange', 'Yellow', 'Green'],
};

/* Lines naming each problem, so a failure says which marks to fix */
const problems = find => rows.flatMap(row => find(row).map(problem => `${row.text}: ${problem}`));

test('the CSV can be read, and every row names a mark', () => {
  const { errors } = Papa.parse(read('_data/all-mark-data.csv'), { header: true, skipEmptyLines: true });
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.flatMap((row, i) => row.text && row.text.trim() === row.text ? [] : [`row ${i + 2}`]), []);
});

test('no mark is listed twice', () => {
  const seen = new Map(); // what the matcher would compare -> mark
  const twice = [];
  rows.forEach(({ text }) => {
    /* two marks with the same key would both be ticked by one legend */
    const key = LegendMatcher.markKey(text).toLowerCase();
    if (seen.has(key)) twice.push(`"${seen.get(key)}" and "${text}"`);
    seen.set(key, text);
  });
  assert.deepEqual(twice, []);
});

test('columns only hold values the checklist understands', () => {
  assert.deepEqual(problems(row => Object.entries(ALLOWED)
    .filter(([column, values]) => !values.includes(row[column]))
    .map(([column]) => `unknown ${column} "${row[column]}"`)), []);
});

test('class exclusive marks name known classes', () => {
  assert.deepEqual(problems(row => {
    if (row.classExclusive !== 'Yes') return [];
    const listed = row.subcategories.split(',').map(s => s.trim()).filter(Boolean);
    const unknown = listed.filter(s => !Rules.ALL_CLASSES.includes(s) && !CLASS_TAGS.includes(s)).map(s => `unknown class "${s}"`);
    const named = listed.some(s => Rules.ALL_CLASSES.includes(s) || s === 'Medenian');
    return named ? unknown : [...unknown, 'no class listed'];
  }), []);
});

test('level ranges are written so the rules can read them', () => {
  /* also catches a spreadsheet turning "4-9" into a date */
  assert.deepEqual(problems(row => Rules.LEVEL_RANGE.test(row.levelRange) ? [] : [`unknown levelRange "${row.levelRange}"`]), []);
});

test('example screenshots are WebP file names', () => {
  /* that they are in the bucket is checked by check_links.py */
  assert.deepEqual(problems(row => /^([^/\\]+\.webp)?$/.test(row.example) ? [] : [`unexpected example "${row.example}"`]), []);
});

test('the mark the rules name is in the CSV', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  Rules.warnAboutMissingRuleMarks(Rules.indexMarks(rows).marks);
  assert.deepEqual(warn.mock.calls.map(c => c.arguments[0]), []);
});

test('links are written so the page will show them', () => {
  /* [name](/path) or [name](https://...): anything else is shown as typed */
  const link = /\[[^\]]+\]\((https?:\/\/|\/(?!\/))[^\s]*\)/g;
  assert.deepEqual(problems(row => ['acquiredFrom', 'details']
    .filter(column => (row[column].match(/\]\(/g) || []).length !== (row[column].match(link) || []).length)
    .map(column => `a link in ${column} should start with / or https://`)), []);
});

/* _data/image-sizes.json is written by scripts/upload_images.py */
test('recorded picture sizes are a width and a height', () => {
  const sizes = Object.entries(JSON.parse(read('_data/image-sizes.json')));
  assert.ok(sizes.length);
  assert.deepEqual(sizes.filter(([, size]) => !(size.length === 2 && size.every(n => Number.isInteger(n) && n > 0))), []);
});
