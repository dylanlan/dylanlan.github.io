'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('../assets/js/legend-mark-rules.js');
const { row, classMark, sampleRows, realRows } = require('./helpers.js');

const data = Rules.indexMarks(sampleRows());
const byText = text => {
  const mark = data.markByText.get(text);
  assert.ok(mark, `no sample mark "${text}"`);
  return mark;
};

const choices = (fields = {}) => ({
  manual: new Set(fields.manual || []),
  wishlist: new Set(fields.wishlist || []),
  classOverride: fields.classOverride || '',
  subclass: fields.subclass || '',
});

/* analyze() for a planned character */
function plan(fields = {}, ignored = []) {
  return Rules.analyze({ ...data, current: null, draft: choices(fields), ignored: new Set(ignored) });
}

/* analyze() for a loaded Aisling with the given legends */
function aisling(legends, fields = {}, player = null, ignored = []) {
  const current = { ...choices(fields), api: { player, legends: legends.map(legend_text => ({ legend_text })) } };
  return Rules.analyze({ ...data, current, draft: choices(), ignored: new Set(ignored) });
}

const info = (result, text) => result.infos.get(byText(text).id);
const status = (result, text) => info(result, text).status;
const riskLabels = (result, text) => info(result, text).risks.map(r => r.label);

/* ---------- mark data ---------- */

test('prepareMark reads a CSV row', () => {
  const mark = Rules.prepareMark(classMark('Vines', 'Summoner, Pure', {
    public: 'No', color: 'Orange', obtainable: 'Maybe', acquiredFrom: ' Somewhere ', details: ' How ',
  }), 7);
  assert.equal(mark.id, 7);
  assert.deepEqual(mark.classes, ['Summoner']);
  assert.equal(mark.pureOnly, true);
  assert.equal(mark.medenianOnly, false);
  assert.equal(mark.isPublic, false);
  assert.equal(mark.obtainable, 'maybe');
  assert.equal(mark.color, 'orange');
  assert.equal(mark.acquiredFrom, 'Somewhere');
  assert.equal(mark.details, 'How');
});

test('prepareMark fills in a blank row', () => {
  const mark = Rules.prepareMark({ text: 'Bare' }, 0);
  assert.equal(mark.category, 'Other');
  assert.equal(mark.color, 'white');
  assert.equal(mark.uniqueGroup, '');
  assert.deepEqual(mark.classes, []);
});

test('subcategories only name classes on class exclusive marks', () => {
  assert.deepEqual(Rules.prepareMark(row('Guild Thing', { subcategories: 'Rogue' }), 0).classes, []);
});

test('indexMarks skips rows with no text and builds the lookups', () => {
  const { marks, markById, markByText, index } = Rules.indexMarks([row('One'), row(''), row('Two')]);
  assert.deepEqual(marks.map(m => m.text), ['One', 'Two']);
  assert.equal(markById.get(marks[1].id).text, 'Two');
  assert.equal(markByText.get('One'), marks[0]);
  assert.equal(index.size, 2);
});

test('warns when the data has no Master mark', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  Rules.warnAboutMissingRuleMarks(Rules.indexMarks([row('Other Mark')]).marks);
  assert.match(warn.mock.calls[0].arguments[0], /no "Master" mark/);
});

test('levelRange says what a mark is gone after', () => {
  const limits = levelRange => {
    const mark = Rules.prepareMark(row('Quest', { levelRange }), 0);
    return [mark.goneAtMastery, mark.goneAtAdvancing];
  };
  for (const range of ['1-25', '4-9', ' 11-40 ']) assert.deepEqual(limits(range), [true, false], range);
  for (const range of ['', '41+', '71-99']) assert.deepEqual(limits(range), [false, false], range);
  assert.deepEqual(limits('94 to Grand Master'), [false, true]);
});

test('the rules go by the data, not by what a mark is called', () => {
  const renamed = Rules.indexMarks([
    row('Master'), row('Renamed Quest', { levelRange: '1-25' }), row('Renamed War', { levelRange: '94 to Grand Master' }),
    classMark('Renamed Oath', 'Monk', { uniqueGroup: Rules.SUBCLASS_GROUP }),
  ]);
  const { infos } = Rules.analyze({ ...renamed, current: null, draft: choices({ manual: ['Master'] }), ignored: new Set() });
  const of = text => infos.get(renamed.markByText.get(text).id);
  assert.match(of('Renamed Quest').reason, /Level-locked/);
  assert.match(of('Renamed Oath').reason, /cannot subclass/);
  assert.equal(of('Renamed War').status, 'available', 'mastering alone leaves it');
});

test('copies counts each legend of an acquired mark', () => {
  assert.equal(Rules.copies({ status: 'available', legends: [] }), 1);
  assert.equal(Rules.copies({ status: 'acquired', legends: [] }), 1);
  assert.equal(Rules.copies({ status: 'acquired', legends: ['a', 'b'] }), 2);
});

test('baseOf turns a Medenian class into its base class', () => {
  assert.deepEqual(['Druid', 'Bard', 'Archer', 'Gladiator', 'Summoner', 'Monk'].map(Rules.baseOf),
    ['Monk', 'Priest', 'Rogue', 'Warrior', 'Wizard', 'Monk']);
});

/* ---------- class detection ---------- */

const resolve = (texts, apiClass = '', override = '') => Rules.resolveClass(texts.map(byText), apiClass, override);
const sorted = set => [...set].sort();

test('no evidence means an unknown class', () => {
  const player = resolve([]);
  assert.equal(player.label, '');
  assert.equal(player.source, 'none');
  assert.equal(player.classes.size, 0);
});

test('a manual class wins over everything', () => {
  const player = resolve(['Sword Bearer'], 'Monk', 'Archer');
  assert.equal(player.label, 'Archer');
  assert.equal(player.source, 'manual');
  assert.deepEqual(sorted(player.classes), ['Archer', 'Rogue']);
});

test('class exclusive marks give the class', () => {
  const player = resolve(['Sword Bearer']);
  assert.equal(player.label, 'Warrior');
  assert.equal(player.source, 'marks');
});

test('the API class is used when there are no class marks', () => {
  const player = resolve([], 'Master Priest');
  assert.equal(player.label, 'Priest');
  assert.equal(player.source, 'api');
});

test('API class names that are not classes are ignored', () => {
  assert.equal(resolve([], 'Master').label, '');
  assert.equal(resolve([], 'Peasant').label, '');
});

test('a shared class mark does not outweigh a single class one', () => {
  assert.equal(resolve(['Blade Smith', 'Sword Bearer']).label, 'Warrior');
});

test('only shared marks can leave the class unclear', () => {
  const player = resolve(['Blade Smith']);
  assert.equal(player.ambiguous, true);
  assert.deepEqual(player.label.split(' / ').sort(), ['Rogue', 'Warrior']);
});

test('the API class settles a shared mark', () => {
  const player = resolve(['Blade Smith'], 'Rogue');
  assert.equal(player.label, 'Rogue');
  assert.equal(player.source, 'marks+api');
});

test('a Medenian mark decides the label and keeps the base class', () => {
  const player = resolve(['Learned Archer AB40']);
  assert.equal(player.label, 'Archer');
  assert.ok(player.advanced);
  assert.ok(player.classes.has('Rogue') && player.classes.has('Archer'));
});

test('a base class alone does not rule out its Medenian class', () => {
  assert.ok(resolve(['Sword Bearer']).classes.has('Gladiator'));
  assert.ok(!resolve(['Sword Bearer'], 'Warrior').classes.has('Gladiator'));
});

test('an API class that contradicts the marks is reported', () => {
  const player = resolve(['Sword Bearer'], 'Monk');
  assert.equal(player.apiConflict, 'Monk');
  assert.equal(player.label, 'Warrior');
});

test('a Dedication mark means that class was left', () => {
  const player = resolve(['Wizard Dedication', 'Spell Weaver', 'Sword Bearer']);
  assert.deepEqual([...player.former], ['Wizard']);
  assert.equal(player.label, 'Warrior');
  assert.ok(!player.classes.has('Wizard'));
});

test('only an attempted Dedication does not leave the class', () => {
  const player = resolve(['Attempting Wizard Dedication']);
  assert.equal(player.former.size, 0);
  assert.equal(player.label, 'Wizard');
});

/* ---------- subclass planning ---------- */

const player = (label, former = []) => ({ label, former: new Set(former) });

test('planSubclass allows a base class that has not mastered', () => {
  assert.deepEqual(Rules.planSubclass(player('Warrior'), false, 'Monk', true), { blocked: '', plan: { from: 'Warrior', into: 'Monk', done: false } });
});

test('planSubclass makes no plan without a different class picked', () => {
  assert.equal(Rules.planSubclass(player('Warrior'), false, '', true).plan, null);
  assert.equal(Rules.planSubclass(player('Warrior'), false, 'Warrior', true).plan, null);
});

test('planSubclass says why subclassing is closed', () => {
  assert.match(Rules.planSubclass(player('Warrior'), true, 'Monk', true).blocked, /Masters can't/);
  assert.match(Rules.planSubclass(player('Archer'), false, 'Monk', true).blocked, /An? Archer can't/);
  assert.match(Rules.planSubclass(player(''), false, 'Monk', true).blocked, /Pick a class/);
  assert.match(Rules.planSubclass(player('Monk', ['Wizard']), false, 'Priest', false).blocked, /Already subclassed from Wizard/);
});

test('ticking the Dedication mark in a plan keeps the plan', () => {
  const { blocked, plan: made } = Rules.planSubclass(player('Wizard', ['Wizard']), false, 'Monk', true);
  assert.equal(blocked, '');
  assert.equal(made.done, true);
});

test('phaseOf says whether a class mark is for before or after subclassing', () => {
  const made = { from: 'Warrior', into: 'Monk' };
  assert.equal(Rules.phaseOf(byText('Sword Bearer'), made), 'before');
  assert.equal(Rules.phaseOf(byText('Fist Fighter'), made), 'after');
  assert.equal(Rules.phaseOf(byText('Warrior Dedication'), made), 'before');
  assert.equal(Rules.phaseOf(byText('- Learned Stone Skin'), made), 'after');
  assert.equal(Rules.phaseOf(byText('Completed Ciad Quest'), made), '');
  assert.equal(Rules.phaseOf(byText('Sword Bearer'), null), '');
  assert.equal(Rules.phaseOf(byText('Blade Smith'), { from: 'Warrior', into: 'Rogue' }), '', 'either class can get it');
});

/* ---------- what can still be got ---------- */

test('with no class picked, every class mark is available', () => {
  const result = plan();
  for (const text of ['Sword Bearer', 'Spell Weaver', 'Learned Archer AB40']) assert.equal(status(result, text), 'available');
});

test('a planned class rules out other classes, but keeps its Medenian path', () => {
  const result = plan({ classOverride: 'Warrior' });
  assert.equal(status(result, 'Sword Bearer'), 'available');
  assert.equal(status(result, 'Blade Smith'), 'available');
  assert.equal(status(result, 'Learned Gladiator AB40'), 'available');
  assert.equal(status(result, '- Learned Stone Skin'), 'available');
  assert.equal(status(result, 'Spell Weaver'), 'otherClass');
  assert.match(info(result, 'Spell Weaver').reason, /Only for Wizard; this Aisling is Warrior/);
});

test('a planned subclass opens the new class and closes the old Medenian path', () => {
  const result = plan({ classOverride: 'Warrior', subclass: 'Monk' });
  assert.deepEqual(result.plan, { from: 'Warrior', into: 'Monk', done: false });
  assert.equal(status(result, 'Sword Bearer'), 'available');
  assert.equal(status(result, 'Fist Fighter'), 'available');
  assert.equal(status(result, 'Learned Gladiator AB40'), 'otherClass');
  assert.equal(status(result, 'Warrior Dedication'), 'available');
  assert.notEqual(status(result, 'Monk Dedication'), 'available');
});

test('pure marks are lost by subclassing', () => {
  assert.equal(status(plan({ classOverride: 'Wizard' }), 'Pure Vineyard'), 'available');
  assert.equal(status(plan({ classOverride: 'Wizard', subclass: 'Monk' }), 'Pure Vineyard'), 'otherClass', "the old class's Medenian path closes");
  const planned = plan({ classOverride: 'Monk', subclass: 'Wizard' });
  assert.equal(status(planned, 'Pure Vineyard'), 'locked');
  assert.match(info(planned, 'Pure Vineyard').reason, /the plan subclasses/);
  assert.equal(status(aisling(['Warrior Dedication']), 'Pure Vineyard'), 'locked');
});

test('one mark from an exclusive group locks the others', () => {
  const result = plan({ manual: ['Red Sash'] });
  assert.equal(status(result, 'Red Sash'), 'acquired');
  assert.equal(status(result, 'Blue Sash'), 'locked');
  assert.match(info(result, 'Blue Sash').reason, /"Red Sash" was already obtained/);
});

test('an attempted Dedication does not lock the Dedication itself', () => {
  const result = aisling(['Attempting Wizard Dedication'], {}, { class_name: 'Wizard' });
  assert.equal(status(result, 'Wizard Dedication'), 'available');
});

test('marks no longer offered are unobtainable, unless already had', () => {
  assert.equal(status(plan(), 'Old Festival'), 'unobtainable');
  assert.equal(status(plan({ manual: ['Old Festival'] }), 'Old Festival'), 'acquired');
  assert.equal(status(plan(), 'Rumoured Mark'), 'available');
});

test('mastering closes level locked quests and subclassing', () => {
  for (const result of [plan({ manual: ['Master'] }), aisling([], {}, { is_master: true })]) {
    assert.equal(result.isMaster, true);
    assert.equal(status(result, 'Completed Ciad Quest'), 'locked');
    assert.equal(status(result, 'Wizard Dedication'), 'locked');
  }
});

test('Medenian classes cannot get the Goblin War mark', () => {
  assert.equal(status(aisling(['Learned Archer AB40']), 'Great Soldier of the Goblin War'), 'locked');
  assert.equal(status(aisling(['Lock Picker']), 'Great Soldier of the Goblin War'), 'available');
});

/* ---------- before it's too late ---------- */

test('lists what mastering would take away', () => {
  const result = plan({ classOverride: 'Warrior' });
  assert.deepEqual(riskLabels(result, 'Completed Ciad Quest'), ['Before outleveling']);
  assert.match(info(result, 'Completed Ciad Quest').risks[0].text, /levels 1-25/);
  assert.deepEqual(riskLabels(result, 'Warrior Dedication'), ['Before mastering']);
  assert.deepEqual(riskLabels(result, 'Attempting Warrior Dedication'), []);
  assert.deepEqual(riskLabels(result, 'Great Soldier of the Goblin War'), ['Before Medenian']);
});

test('lists what subclassing would take away', () => {
  const open = plan({ classOverride: 'Warrior' });
  assert.deepEqual(riskLabels(open, 'Sword Bearer'), ['Before subclassing']);
  assert.match(info(open, 'Blade Smith').risks[0].text, /unless into Rogue/);
  const intoRogue = plan({ classOverride: 'Warrior', subclass: 'Rogue' });
  assert.deepEqual(riskLabels(intoRogue, 'Blade Smith'), []);
  assert.deepEqual(riskLabels(intoRogue, 'Sword Bearer'), ['Before subclassing']);
  assert.match(info(plan({ classOverride: 'Wizard' }), 'Pure Vineyard').risks[0].text, /Only for a Pure Aisling/);
});

test('a master has nothing left to miss by mastering or subclassing', () => {
  const result = plan({ classOverride: 'Warrior', manual: ['Master'] });
  assert.deepEqual(riskLabels(result, 'Sword Bearer'), []);
  assert.equal(result.sub, null);
});

/* ---------- loaded Aislings ---------- */

test('legends and hand ticked marks are both acquired, and know which they are', () => {
  const result = aisling(['Sword Bearer - Deoch 1, Fall', 'Loves Bob'], { manual: ['- Secret Handshake', 'Sword Bearer'] });
  assert.equal(info(result, 'Sword Bearer').source, 'api');
  assert.equal(info(result, '- Secret Handshake').source, 'manual');
  assert.equal(status(result, 'Loves <Aisling>'), 'acquired');
});

test('a subclassed Aisling is detected from the legend', () => {
  const result = aisling(['Wizard Dedication', 'Sword Bearer']);
  assert.equal(result.subbed, true);
  assert.equal(result.known, true);
  assert.equal(result.into, 'Warrior');
  assert.equal(status(result, 'Spell Weaver'), 'otherClass');
  assert.match(info(result, 'Spell Weaver').reason, /subclassed out of Wizard/);
});

test('a subclass can be picked when the legend does not show the new class', () => {
  const unknown = aisling(['Wizard Dedication']);
  assert.equal(unknown.known, false);
  assert.equal(unknown.into, '');
  const picked = aisling(['Wizard Dedication'], { subclass: 'Monk' });
  assert.equal(picked.into, 'Monk');
  assert.equal(picked.player.label, 'Monk');
  assert.equal(status(picked, 'Fist Fighter'), 'available');
});

test('a manual class that contradicts the legend is reported', () => {
  assert.match(aisling(['Sword Bearer'], { classOverride: 'Wizard' }).conflict, /Wizard conflicts .*"Sword Bearer"/);
  assert.match(aisling(['Wizard Dedication'], { classOverride: 'Monk' }).conflict, /Monk conflicts .*subclassed from Wizard/);
  assert.equal(aisling(['Wizard Dedication'], { classOverride: 'Wizard' }).conflict, '', 'the class they started as');
  assert.equal(aisling(['Sword Bearer'], { classOverride: 'Warrior' }).conflict, '');
});

/* ---------- ignoring, wishing and totals ---------- */

test('ignored and wished only apply to marks not yet had', () => {
  const result = plan({ manual: ['Sour Grapes'], wishlist: ['Sour Grapes', 'Red Sash', 'Blue Sash'] }, ['Sour Grapes', 'Blue Sash']);
  assert.equal(info(result, 'Sour Grapes').ignored, false);
  assert.equal(info(result, 'Sour Grapes').wished, false);
  assert.equal(info(result, 'Red Sash').wished, true);
  assert.equal(info(result, 'Blue Sash').ignored, true);
  assert.equal(info(result, 'Blue Sash').wished, false);
});

test('the totals count public marks, one per exclusive group', () => {
  const small = Rules.indexMarks([
    row('Had'), row('Open'), row('Red', { uniqueGroup: 'Sash' }), row('Blue', { uniqueGroup: 'Sash' }),
    row('Gone', { obtainable: 'No' }), row('Unwanted'), row('- Private', { public: 'No' }),
  ]);
  const { totals, infos } = Rules.analyze({ ...small, current: null, draft: choices({ manual: ['Had'] }), ignored: new Set(['Unwanted']) });
  assert.deepEqual(totals, { acquired: 1, remaining: 2, unavailable: 1, ignored: 1 });
  assert.equal(infos.get(small.markByText.get('Blue').id).groupAlternative, true);
});

test('every copy of a mark on the legend counts towards the total', () => {
  assert.equal(aisling(['Sword Bearer (1) - Deoch 1, Fall', 'Sword Bearer (2) - Deoch 2, Fall']).totals.acquired, 2);
});

test('the real data can be analyzed for each class and subclass', () => {
  const real = Rules.indexMarks(realRows());
  for (const from of Rules.BASE_CLASSES) {
    for (const into of ['', ...Rules.BASE_CLASSES.filter(c => c !== from)]) {
      const result = Rules.analyze({ ...real, current: null, draft: choices({ classOverride: from, subclass: into }), ignored: new Set() });
      assert.equal(result.infos.size, real.marks.length);
      assert.ok(result.totals.remaining > 0);
    }
  }
});
