'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const LegendMatcher = require('../assets/js/legend-mark-matcher.js');
const { realRows } = require('./helpers.js');

const { getBaseText, markKey, legendKey, buildIndex, matchLegends } = LegendMatcher;

/* [what's being checked, legend text from the API, mark text in the CSV] */
const CASES = [
  ['a date', 'Wyrm Slayer - Deoch 52, Summer', 'Wyrm Slayer'],
  ['a date after "since"', 'Wyrm Slayer since Deoch 52, Summer', 'Wyrm Slayer'],
  ['a count and a date', 'Slew Terror of the Crypt (1) - Deoch 52, Summer', 'Slew Terror of the Crypt'],
  ['a trailing number', 'Fought in the Arena 12', 'Fought in the Arena'],
  ['a number after a colon', 'Arena record: 7', 'Arena record'],
  ['a trailing colour', 'Wyrm Slayer (Brown)', 'Wyrm Slayer'],
  ['an oath', 'Wizard by oath of Bob', 'Wizard by oath of <Aisling>'],
  ['a pet name', 'Owner of pet male pig Porky', 'Owner of pet male pig <Name>'],
  ['a friend name', 'Friend of Leprechaun Lucky', 'Friend of Leprechaun <Name>'],
  ['a buddy name', 'Buddy of Mummy Ned', 'Buddy of Mummy <Name>'],
  ['a marriage', 'Married Bob - Deoch 40, Fall', 'Married <Aisling>'],
  ['a mentor', 'Mentored by Bob', 'Mentored by <Aisling>'],
  ['a guide', 'Guided Monk Bob', 'Guided Monk <Aisling>'],
  ['a religious rank', 'Glioca Priest by Bob', 'Glioca Priest by <Aisling>'],
  ['a private initiation', '- Initiated Wizard Bob', '- Initiated Wizard <Aisling>'],
  ['a mundane birth', 'Mileth mundane birth of Little Jim', 'Mileth mundane birth <Name>'],
  ['a kill count', 'Killed 31 Dark Aislings', 'Killed 5 Dark Aislings'],
  ['a jail count', 'Jailed 3 times - last by Bob', 'Jailed X times - last by <Aisling>'],
  ['a set move', 'Set Ambush as second move', 'Set <Skill> as second move'],
  ['an arrest', 'Arrested by Bob ((Auto Hunting))', 'Arrested by <Aisling>'],
  ['a repeated space', 'Wyrm  Slayer', 'Wyrm Slayer'],
  ['an event written without spaces', 'Event-Zen Gardener', 'Event - Zen Gardener'],
];

test('a legend and its mark reduce to the same key', async t => {
  for (const [name, legend, mark] of CASES) {
    await t.test(name, () => assert.equal(legendKey(legend), markKey(mark)));
  }
});

test('different marks keep different keys', () => {
  assert.notEqual(legendKey('Slew Terror of the Crypt (1)'), markKey('Slew Terror of the Garden'));
  assert.notEqual(legendKey('- Initiated Wizard Bob'), markKey('- Initiated Monk <Aisling>'));
  assert.notEqual(legendKey('Set Ambush as second move'), markKey('Set <Skill> as third move'));
});

test('empty text has an empty key', () => {
  assert.equal(getBaseText(''), '');
  assert.equal(getBaseText(undefined), '');
});

test('one-off Redemption, Eulogy and Adoration legends are kept apart from the counted ones', () => {
  assert.equal(legendKey("Danaan's Redemption at Mileth - Deoch 90, Winter"), markKey("Danaan's Redemption at Mileth (non-incrementing)"));
  assert.equal(legendKey('Eulogy to Bob at Abel - Deoch 90, Winter'), markKey('Eulogy to Bob at Abel (non-incrementing)'));
  assert.equal(legendKey('Adoration of Danaan - Deoch 90, Winter'), markKey('Adoration of Danaan (non-incrementing)'));
  assert.notEqual(legendKey('Adoration of Danaan (3) - Deoch 90, Winter'), markKey('Adoration of Danaan (non-incrementing)'));
});

test('a legend that is only "Event" keeps its date, to stay distinct', () => {
  assert.equal(getBaseText('Event - Deoch 90, Winter'), 'Event - Deoch 90, Winter');
  assert.notEqual(legendKey('Event - Deoch 90, Winter'), legendKey('Event - Deoch 91, Winter'));
  assert.equal(getBaseText('Event (Deoch 90, Winter)'), 'Event (Deoch 90, Winter)');
});

test('buildIndex groups marks that share a key, and skips ones with none', () => {
  const marks = [{ text: 'Wyrm Slayer' }, { text: 'Wyrm Slayer (Brown)' }, { text: '<Aisling>' }];
  const index = buildIndex(marks);
  assert.deepEqual([...index.keys()], ['Wyrm Slayer']);
  assert.equal(index.get('Wyrm Slayer').length, 2);
});

test('matchLegends lists every copy of a mark, and what it could not match', () => {
  const index = buildIndex([{ text: 'Wyrm Slayer' }, { text: 'Married <Aisling>' }]);
  const legends = ['Wyrm Slayer (1) - Deoch 10, Fall', 'Wyrm Slayer (2) - Deoch 11, Fall', 'Something New'].map(legend_text => ({ legend_text }));
  const { matched, unmatched } = matchLegends(legends, index);
  assert.deepEqual(matched.get('Wyrm Slayer'), [legends[0].legend_text, legends[1].legend_text]);
  assert.equal(matched.has('Married <Aisling>'), false);
  assert.deepEqual(unmatched, ['Something New']);
});

test('a legend matching several marks credits all of them', () => {
  const index = buildIndex([{ text: 'Wyrm Slayer' }, { text: 'Wyrm Slayer (Brown)' }]);
  const { matched } = matchLegends([{ legend_text: 'Wyrm Slayer' }], index);
  assert.deepEqual([...matched.keys()], ['Wyrm Slayer', 'Wyrm Slayer (Brown)']);
});

test('matchLegends copes with no legends', () => {
  const { matched, unmatched } = matchLegends(undefined, new Map());
  assert.equal(matched.size, 0);
  assert.deepEqual(unmatched, []);
});

test('every mark in the CSV is matched by a legend like it', () => {
  const marks = realRows().filter(r => r.text);
  const index = buildIndex(marks);
  /* The legend the game would show: names filled in, a count on the marks that are counted,
     and a date unless the CSV text already has one */
  const legendFor = text => {
    if (/Deoch \d/.test(text)) return text;
    const counted = /^(Eulogy to \w+ at|\w+'s Redemption at|Adoration of Danaan)[^(]*$/.test(text) ? ' (1)' : '';
    return `${text.replace(' (non-incrementing)', '').replace(/<[^>]+>/g, 'Bob')}${counted} - Deoch 100, Summer`;
  };
  const missed = marks.map(m => m.text).filter(text => {
    const legend = legendFor(text);
    return !matchLegends([{ legend_text: legend }], index).matched.has(text);
  });
  assert.deepEqual(missed, []);
});
