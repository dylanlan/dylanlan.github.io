'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Storage = require('../assets/js/legend-mark-storage.js');

/* The part of localStorage the script uses. `broken` makes it throw, as a blocked or full store does. */
function fakeStorage() {
  const items = new Map();
  const store = {
    items,
    broken: false,
    check() { if (store.broken) throw new Error('storage is blocked'); },
    getItem(key) { store.check(); return items.has(key) ? items.get(key) : null; },
    setItem(key, value) { store.check(); items.set(key, String(value)); },
  };
  return store;
}

let storage;
test.beforeEach(() => {
  storage = fakeStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

const EMPTY = { last: '', recent: [], aislings: {} };

test('the store starts empty, and survives a write', () => {
  assert.deepEqual(Storage.readStore(), EMPTY);
  Storage.writeStore({ ...EMPTY, last: 'Bob' });
  assert.equal(Storage.readStore().last, 'Bob');
  assert.ok(storage.items.has('legendChecklistV2'), 'the key saved data is already under');
});

test('a corrupt or unusable store is treated as empty', () => {
  for (const value of ['not json', 'null', '{"last":"Bob"}']) {
    storage.items.set('legendChecklistV2', value);
    assert.deepEqual(Storage.readStore(), EMPTY);
  }
});

test('blocked storage never throws', () => {
  storage.broken = true;
  assert.deepEqual(Storage.readStore(), EMPTY);
  assert.doesNotThrow(() => Storage.writeStore(EMPTY));
  assert.doesNotThrow(() => Storage.saveSeen('bob', ['A']));
  assert.doesNotThrow(() => Storage.writeView({}));
  assert.equal(Storage.readView(), null);
  assert.equal(Storage.firstVisit(), true);
});

test('the view is saved and read back', () => {
  assert.equal(Storage.readView(), null);
  Storage.writeView({ tab: 'all', collapsed: ['Quest'] });
  assert.deepEqual(Storage.readView(), { tab: 'all', collapsed: ['Quest'] });
});

test('firstVisit is only true once', () => {
  assert.equal(Storage.firstVisit(), true);
  assert.equal(Storage.firstVisit(), false);
});

test('legendChanges tells new legends from updated ones', () => {
  const changes = Storage.legendChanges(
    ['Wyrm Slayer (1) - Deoch 1, Fall', 'Married Bob'],
    ['Brand New', 'Wyrm Slayer (2) - Deoch 2, Fall', 'Married Bob']);
  assert.deepEqual(changes, [
    { line: 'Brand New', was: '' },
    { line: 'Wyrm Slayer (2) - Deoch 2, Fall', was: 'Wyrm Slayer (1) - Deoch 1, Fall' },
  ]);
});

test('legendChanges counts repeated lines', () => {
  assert.deepEqual(Storage.legendChanges(['A'], ['A', 'A']), [{ line: 'A', was: '' }]);
  assert.deepEqual(Storage.legendChanges(['A', 'B'], ['B']), []);
});

test('the first look at a legend reports nothing', () => {
  assert.equal(Storage.findChanges('bob', ['A']), null);
  assert.equal(Storage.findChanges('bob', ['A']), null);
});

test('changes stay listed until the new legend is saved', () => {
  Storage.findChanges('bob', ['A']);
  for (let i = 0; i < 2; i++) {
    const news = Storage.findChanges('bob', ['A', 'B']);
    assert.deepEqual(news.items, [{ line: 'B', was: '' }]);
    assert.ok(news.since);
  }
  Storage.saveSeen('bob', ['A', 'B']);
  assert.equal(Storage.findChanges('bob', ['A', 'B']), null);
});

test('an empty legend does not replace the one seen', () => {
  Storage.findChanges('bob', ['A']);
  assert.equal(Storage.findChanges('bob', []), null);
  assert.deepEqual(Storage.findChanges('bob', ['A', 'B']).items, [{ line: 'B', was: '' }]);
});

test('only the 20 most recently seen Aislings are kept', t => {
  t.mock.timers.enable({ apis: ['Date'] });
  for (let i = 0; i < 25; i++) {
    Storage.saveSeen(`aisling${i}`, ['A']);
    t.mock.timers.tick(1000);
  }
  const kept = Object.keys(JSON.parse(storage.items.get('legendChecklistSeen')));
  assert.equal(kept.length, 20);
  assert.ok(!kept.includes('aisling4') && kept.includes('aisling5') && kept.includes('aisling24'));
});

test('strings keeps only strings', () => {
  assert.deepEqual(Storage.strings(['a', 1, null, 'b']), ['a', 'b']);
  assert.deepEqual(Storage.strings('a'), []);
});

test('cleanEntry keeps only what the checklist understands', () => {
  assert.deepEqual(Storage.cleanEntry({ manual: ['A', 2], wishlist: 'no', classOverride: 'Archer', subclass: 'Pirate', extra: 1 }),
    { manual: ['A'], wishlist: [], classOverride: 'Archer', subclass: '' });
  assert.deepEqual(Storage.cleanEntry(null), { manual: [], wishlist: [], classOverride: '', subclass: '' });
});

test('cleanStore rejects anything that is not a backup', () => {
  for (const bad of [null, 5, 'x', [], {}, { aislings: [] }]) assert.equal(Storage.cleanStore(bad), null);
});

test('cleanStore tidies a backup', () => {
  const recent = Array.from({ length: 15 }, (_, i) => `Name${String.fromCharCode(65 + i)}`);
  const clean = Storage.cleanStore({
    last: '<script>', recent: ['bad name', ...recent], ignored: ['A', 3],
    aislings: { Bob: { manual: ['A'] }, 'not a name': {}, __proto__x: {} },
  });
  assert.equal(clean.last, '');
  assert.equal(clean.recent.length, Storage.MAX_RECENT);
  assert.equal(clean.recent[0], 'NameA');
  assert.deepEqual(Object.keys(clean.aislings), ['bob']);
  assert.deepEqual(clean.ignored, ['A']);
});

test('mergeStores keeps both sides, preferring this browser', () => {
  const mine = Storage.cleanStore({ last: 'Bob', recent: ['Bob'], ignored: ['A'], plan: { manual: ['A'] }, aislings: { bob: { manual: ['A'], classOverride: 'Monk' } } });
  const theirs = Storage.cleanStore({ last: 'Sue', recent: ['Sue', 'Bob'], ignored: ['A', 'B'], plan: { wishlist: ['B'], subclass: 'Rogue' }, aislings: { bob: { manual: ['B'], classOverride: 'Rogue', subclass: 'Priest' }, sue: { manual: ['C'] } } });
  const merged = Storage.mergeStores(mine, theirs);
  assert.equal(merged.last, 'Bob');
  assert.deepEqual(merged.recent, ['Bob', 'Sue']);
  assert.deepEqual(merged.ignored, ['A', 'B']);
  assert.deepEqual(merged.aislings.bob, { manual: ['A', 'B'], wishlist: [], classOverride: 'Monk', subclass: 'Priest' });
  assert.deepEqual(merged.aislings.sue.manual, ['C']);
  assert.deepEqual(merged.plan, { manual: ['A'], wishlist: ['B'], classOverride: '', subclass: 'Rogue' });
});
