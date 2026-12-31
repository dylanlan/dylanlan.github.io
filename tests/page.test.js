'use strict';

/* Runs the checklist page in a simulated browser: its own HTML and script tags, with made up marks and Aislings */

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const { read, row, sampleRows, realRows, Papa } = require('./helpers.js');

const PAGE = read('pages/legend-mark-checklist.md');
const SCRIPTS = [...PAGE.matchAll(/<script src="\/(assets\/js\/[^"]+)"><\/script>/g)].map(m => m[1]);
const HTML = `<!doctype html><details id="lmc-how" open></details>${PAGE.slice(PAGE.indexOf('<div id="lmc">'), PAGE.indexOf('<script src="/assets/js/'))}`;

const aisling = (name, legends, player = {}) => ({ player: { name, ...player }, legends: legends.map(legend_text => ({ legend_text })) });

/* lets the page's promises finish: its fetches answer straight away */
async function settle() {
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
}

/* Opens the page. aislings maps a lower case name to the API's answer, or to a function returning one. */
async function openPage(t, { rows = sampleRows(), aislings = {}, storage = {}, url = 'http://localhost/legend-mark-checklist/', csvFails = false } = {}) {
  const errors = [];
  const logs = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  for (const level of ['log', 'warn', 'error']) virtualConsole.on(level, (...args) => logs.push([level, args.join(' ')]));

  const dom = new JSDOM(HTML, { url, runScripts: 'outside-only', virtualConsole });
  const { window } = dom;
  const { document } = window;
  for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);

  const page = { window, document, errors, logs, requests: [], downloads: [], copied: '' };
  window.Papa = Papa;
  window.fetch = async address => {
    page.requests.push(address);
    if (address.endsWith('.csv')) return { ok: !csvFails, status: csvFails ? 500 : 200, text: async () => Papa.unparse(rows) };
    let answer = aislings[decodeURIComponent(address.split('/').pop()).toLowerCase()];
    if (typeof answer === 'function') answer = await answer();
    return { ok: !!answer, status: answer ? 200 : 404, json: async () => answer };
  };
  window.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  window.confirm = () => true;
  window.Blob = class { constructor(parts) { this.parts = parts; } };
  window.URL.createObjectURL = blob => { page.blob = blob; return 'blob:test'; };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function() { if (this.download) page.downloads.push(this.download); };
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async text => { page.copied = text; } } });

  page.$ = selector => document.querySelector(selector);
  page.id = id => document.getElementById(id);
  page.text = id => page.id(id).textContent.trim();
  page.click = selector => {
    const node = page.$(selector);
    assert.ok(node, `nothing to click: ${selector}`);
    node.click();
  };
  page.fire = (node, type, init = {}) => {
    const Event = type.startsWith('key') ? window.KeyboardEvent : window.Event;
    node.dispatchEvent(new Event(type, { bubbles: true, ...init }));
  };
  page.choose = (id, value) => { page.id(id).value = value; page.fire(page.id(id), 'change'); };
  page.type = (id, value) => { page.id(id).value = value; page.fire(page.id(id), 'input'); };
  page.row = name => {
    const found = [...document.querySelectorAll('.lmc-mark')].find(r => r.querySelector('.lmc-mark-name').textContent.trim() === name);
    assert.ok(found, `no row for "${name}"`);
    return found;
  };
  page.names = () => [...document.querySelectorAll('.lmc-mark-name')].map(n => n.textContent.trim());
  page.tick = name => page.row(name).querySelector('input').click();
  page.inRow = (name, selector) => page.row(name).querySelector(selector).click();
  page.store = () => JSON.parse(window.localStorage.getItem('legendChecklistV2'));
  /* everything saved, to open the page again with */
  page.saved = () => Object.fromEntries(Object.keys(window.localStorage).map(k => [k, window.localStorage.getItem(k)]));
  page.load = async name => {
    page.id('lmc-name').value = name;
    page.click('#lmc-load');
    await settle();
  };
  page.answer = async value => {
    const dialog = page.id('lmc-dialog');
    assert.ok(dialog.open, 'no question is showing');
    assert.ok(dialog.querySelector(`button[value="${value}"]`), `no "${value}" button`);
    dialog.returnValue = value;
    dialog.open = false;
    page.fire(dialog, 'close');
    await settle();
  };
  page.importFile = async contents => {
    Object.defineProperty(page.id('lmc-import-file'), 'files', { value: [{ text: async () => contents }], configurable: true });
    page.fire(page.id('lmc-import-file'), 'change');
    await settle();
  };

  for (const script of SCRIPTS) window.eval(read(script));
  await settle();
  t.after(() => {
    window.close();
    assert.deepEqual(errors, [], 'the page hit an error');
  });
  return page;
}

const stored = store => ({ legendChecklistV2: JSON.stringify({ last: '', recent: [], aislings: {}, ...store }) });

/* ---------- startup ---------- */

test('the page loads the four scripts after the matcher', () => {
  assert.deepEqual(SCRIPTS, ['matcher', 'rules', 'storage', 'view', 'checklist-v2'].map(n => `assets/js/legend-mark-${n}.js`));
});

test('starts in planning mode with public marks listed', async t => {
  const page = await openPage(t);
  assert.equal(page.text('lmc-mode-name'), 'Planning mode');
  assert.match(page.text('lmc-status'), /Enter an Aisling name/);
  assert.ok(page.names().includes('Sword Bearer'));
  assert.ok(!page.names().includes('- Secret Handshake'), 'private marks are filtered out');
  assert.ok(!page.names().includes('Old Festival'), 'unobtainable marks are filtered out');
  assert.equal(page.text('lmc-shown'), String(page.names().length));
  assert.equal(page.text('lmc-filter-summary'), 'Acquired + available · Public');
});

test('says so if the marks cannot be loaded', async t => {
  const page = await openPage(t, { csvFails: true });
  assert.match(page.text('lmc-list'), /Error loading legend marks/);
});

test('the introduction folds after the first visit', async t => {
  const first = await openPage(t);
  assert.equal(first.id('lmc-how').open, true);
  const second = await openPage(t, { storage: first.saved() });
  assert.equal(second.id('lmc-how').open, false);
});

test('the real data loads and draws', async t => {
  const page = await openPage(t, { rows: realRows() });
  assert.ok(page.names().length > 100);
  assert.deepEqual(page.logs, [], 'no rule names a missing mark');
});

/* ---------- planning ---------- */

test('picking a class and subclass makes a plan, and saves it', async t => {
  const page = await openPage(t);
  page.choose('lmc-class-override', 'Warrior');
  assert.ok(!page.names().includes('Spell Weaver'));
  assert.equal(page.id('lmc-phase-row').hidden, true);
  page.choose('lmc-subclass', 'Monk');
  assert.match(page.text('lmc-plan-note'), /Plan: Warrior, then Monk/);
  assert.equal(page.id('lmc-phase-row').hidden, false);
  assert.ok(page.names().includes('Fist Fighter'));
  assert.equal(page.store().plan.classOverride, 'Warrior');
  assert.equal(page.store().plan.subclass, 'Monk');

  page.click('[data-phase="before"]');
  assert.ok(page.names().includes('Sword Bearer') && !page.names().includes('Fist Fighter'));
  page.click('[data-phase="after"]');
  assert.ok(!page.names().includes('Sword Bearer') && page.names().includes('Fist Fighter'));

  const again = await openPage(t, { storage: page.saved() });
  assert.equal(again.id('lmc-class-override').value, 'Warrior');
  assert.equal(again.id('lmc-subclass').value, 'Monk');
});

test('a master cannot plan a subclass', async t => {
  const page = await openPage(t);
  page.choose('lmc-class-override', 'Warrior');
  page.tick('Master');
  assert.equal(page.id('lmc-subclass').disabled, true);
  assert.match(page.text('lmc-plan-note'), /Masters can't subclass/);
});

test('ticking a mark counts it and saves it; clearing unticks', async t => {
  const page = await openPage(t);
  assert.equal(page.id('lmc-clear').disabled, true);
  page.tick('Red Sash');
  assert.equal(page.text('lmc-n-acquired'), '1');
  assert.equal(page.text('lmc-n-slots'), '254');
  assert.deepEqual(page.store().plan.manual, ['Red Sash']);
  assert.ok(!page.names().includes('Blue Sash'), 'the rest of the group is locked');
  page.click('#lmc-clear');
  assert.equal(page.text('lmc-n-acquired'), '0');
  assert.deepEqual(page.store().plan.manual, []);
});

test('clearing can be called off', async t => {
  const page = await openPage(t);
  page.tick('Red Sash');
  page.window.confirm = () => false;
  page.click('#lmc-clear');
  assert.equal(page.text('lmc-n-acquired'), '1');
});

/* ---------- wishlist and ignoring ---------- */

test('the star button adds to and removes from the wishlist', async t => {
  const page = await openPage(t);
  page.inRow('Red Sash', '[data-wish]');
  page.inRow('Blue Sash', '[data-wish]');
  assert.equal(page.id('lmc-wish').hidden, false);
  assert.match(page.text('lmc-wish'), /2 marks, needing 1 legend slot /);
  assert.match(page.text('lmc-wish'), /Only one can be held from "Sash"/);
  page.click('[data-tab="wishlist"]');
  assert.deepEqual(page.names(), ['Blue Sash', 'Red Sash']);
  page.inRow('Red Sash', '[data-wish]');
  page.inRow('Blue Sash', '[data-wish]');
  assert.equal(page.id('lmc-wish').hidden, true);
  assert.match(page.text('lmc-list'), /Nothing on your wishlist/);
});

test('the wishlist says when it will not fit', async t => {
  const full = aisling('Full', Array.from({ length: 255 }, (_, i) => `Unknown legend ${String.fromCharCode(97 + (i % 26))}${i}x`));
  const page = await openPage(t, { aislings: { full } });
  await page.load('Full');
  assert.equal(page.text('lmc-n-slots'), '0');
  page.inRow('Red Sash', '[data-wish]');
  assert.match(page.text('lmc-wish'), /1 too many to fit/);
  assert.ok(page.id('lmc-wish').classList.contains('warn'));
});

test('ignoring a mark hides it everywhere but Ignored, and can be undone', async t => {
  const page = await openPage(t);
  page.inRow('Sour Grapes', '[data-ignore]');
  assert.ok(!page.names().includes('Sour Grapes'));
  assert.deepEqual(page.store().ignored, ['Sour Grapes']);
  assert.equal(page.id('lmc-toast').hidden, false);
  assert.match(page.text('lmc-toast-text'), /Ignored "Sour Grapes"/);
  page.click('#lmc-undo');
  assert.ok(page.names().includes('Sour Grapes'));
  assert.equal(page.id('lmc-toast').hidden, true);

  page.inRow('Sour Grapes', '[data-ignore]');
  page.click('[data-tab="ignored"]');
  assert.deepEqual(page.names(), ['Sour Grapes']);
  page.click('#lmc-unignore-all');
  assert.deepEqual(page.store().ignored, []);
  assert.match(page.text('lmc-list'), /No ignored marks/);
});

test('bulk ignore asks first, and leaves out wished and acquired marks', async t => {
  const rows = [row('A', { color: 'Orange' }), row('B', { color: 'Orange' }), row('C', { color: 'Orange' }), row('D')];
  const page = await openPage(t, { rows });
  page.tick('A');
  page.inRow('B', '[data-wish]');
  page.click('[data-bulk="orange"]');
  await page.answer('');
  assert.equal(page.store().ignored, undefined, 'cancelled');
  page.click('[data-bulk="orange"]');
  await page.answer('ignore');
  assert.deepEqual(page.store().ignored, ['C']);
  assert.equal(page.$('[data-bulk="orange"]').disabled, true);
});

/* ---------- filters ---------- */

test('the less used status filters are behind More', async t => {
  const page = await openPage(t);
  assert.equal(page.$('[data-tab="all"]'), null);
  page.click('[data-more]');
  page.click('[data-tab="unavailable"]');
  assert.ok(page.names().includes('Old Festival'));
  page.click('[data-more]');
  assert.ok(page.$('[data-tab="unavailable"]'), 'the one picked stays');
  assert.equal(page.$('[data-tab="all"]'), null);
});

test('visibility, category, guide and search narrow the list', async t => {
  const page = await openPage(t);
  page.click('[data-visibility="private"]');
  assert.deepEqual(page.names().sort(), ['- Learned Stone Skin', '- Secret Handshake', 'Three Move']);
  page.click('[data-visibility="public"]');
  page.click('[data-category="Arena"]');
  assert.deepEqual(page.names(), ['Blue Sash', 'Red Sash']);
  page.click('[data-category=""]');
  page.click('[data-guide="with"]');
  assert.deepEqual(page.names(), ['Helped Nigel']);
  assert.ok(page.row('Helped Nigel').querySelector('.lmc-has-link'));
  page.click('[data-guide="without"]');
  assert.ok(!page.names().includes('Helped Nigel'));
  page.click('[data-guide=""]');
  page.type('lmc-search', 'nigel in');
  assert.deepEqual(page.names(), ['Helped Nigel'], 'searches where it is acquired');
  page.type('lmc-search', 'nothing at all');
  assert.match(page.text('lmc-list'), /No legend marks match/);
  page.click('[data-clear="lmc-search"]');
  assert.ok(page.names().length > 1);
});

test('filters and closed categories are remembered, but not the search', async t => {
  const page = await openPage(t);
  page.click('[data-more]');
  page.click('[data-tab="all"]');
  page.click('[data-visibility="all"]');
  page.click('[data-guide="without"]');
  page.click('#lmc-collapse');
  assert.equal(page.text('lmc-collapse'), 'Expand all');
  page.type('lmc-search', 'sash');

  const again = await openPage(t, { storage: page.saved() });
  assert.equal(again.text('lmc-filter-summary'), 'Everything · Public + private · No guide');
  assert.equal(again.id('lmc-search').value, '');
  assert.ok([...again.document.querySelectorAll('.lmc-cat')].every(d => !d.open));
  again.click('#lmc-collapse');
  assert.ok([...again.document.querySelectorAll('.lmc-cat')].every(d => d.open));
});

test('saved filters that no longer exist are ignored', async t => {
  const storage = { legendChecklistView: JSON.stringify({ tab: 'x', visibility: 'x', category: 'x', guide: 'x', collapsed: 'x' }) };
  const page = await openPage(t, { storage });
  assert.equal(page.text('lmc-filter-summary'), 'Acquired + available · Public');
});

test('Before it\'s too late says why each mark is at risk', async t => {
  const page = await openPage(t);
  page.choose('lmc-class-override', 'Warrior');
  page.click('[data-tab="missable"]');
  assert.match(page.row('Sword Bearer').textContent, /Before subclassing/);
  page.click('[data-tab="relevant"]');
  page.tick('Master');
  page.click('[data-tab="missable"]');
  assert.deepEqual(page.names(), ['Great Soldier of the Goblin War'], 'only advancing is left to lose it to');
});

test('labels on a mark do not repeat each other', async t => {
  const page = await openPage(t, { rows: realRows() });
  const badges = name => [...page.row(name).querySelectorAll('.lmc-badge')].map(b => b.textContent);
  page.choose('lmc-class-override', 'Priest');
  page.choose('lmc-subclass', 'Monk');
  page.click('[data-tab="missable"]');
  const dream = badges('Dreamed of Ana');
  assert.equal(dream.filter(b => b === 'Before subclassing').length, 1);
  assert.ok(dream.includes('Female Priest/Wiz Nightmare'));
  assert.ok(!dream.includes('Priest / Wizard'), 'the group already names the classes');
  const dedication = badges('Priest Dedication');
  assert.ok(dedication.includes('Before mastering') && !dedication.includes('Before subclassing'));
  page.click('[data-tab="relevant"]');
  assert.ok(!badges('Priest Dedication').includes('Before subclassing'));
  assert.ok(badges('Attempting Priest Dedication').includes('Before subclassing'));
});

/* ---------- mark cards ---------- */

test('hovering previews a mark and clicking keeps its card open', async t => {
  const page = await openPage(t);
  const tip = page.id('lmc-tip');
  page.fire(page.row('Helped Nigel'), 'mouseover');
  assert.ok(tip.classList.contains('show') && !tip.classList.contains('pinned'));
  assert.equal(tip.querySelector('a').getAttribute('href'), '/guide');

  page.row('Helped Nigel').click();
  assert.ok(tip.classList.contains('pinned'));
  page.fire(page.row('Red Sash'), 'mouseover');
  assert.match(tip.textContent, /Helped Nigel/, 'hovering elsewhere does not replace it');

  page.click('.lmc-tip-close');
  assert.ok(!tip.classList.contains('show'));
});

test('a pinned card closes with Escape, another click or a click outside', async t => {
  const page = await openPage(t);
  const open = () => page.id('lmc-tip').classList.contains('show');
  page.row('Red Sash').click();
  page.fire(page.document, 'keydown', { key: 'Escape' });
  assert.ok(!open());
  page.row('Red Sash').click();
  page.row('Red Sash').click();
  assert.ok(!open());
  page.row('Red Sash').click();
  page.document.body.click();
  assert.ok(!open());
});

test('a pinned card closes when its mark leaves the list', async t => {
  const page = await openPage(t);
  page.row('Red Sash').click();
  page.type('lmc-search', 'nigel');
  assert.ok(!page.id('lmc-tip').classList.contains('show'));
});

test('Enter on a mark opens its card at the first link', async t => {
  const page = await openPage(t);
  page.fire(page.row('Helped Nigel'), 'keydown', { key: 'Enter' });
  assert.equal(page.document.activeElement.getAttribute('href'), '/guide');
});

test('mark details are escaped, and only safe links are made', async t => {
  const rows = [row('Tricky <b>', {
    details: '<img src=x onerror=alert(1)> [bad](javascript:alert(1)) [site](https://example.com/a_(b)) https://www.dylanlan.ninja/tav2.',
  })];
  const page = await openPage(t, { rows });
  page.document.querySelector('.lmc-mark').click();
  const tip = page.id('lmc-tip');
  assert.equal(tip.querySelector('img'), null);
  assert.equal(tip.querySelector('b'), null);
  const links = [...tip.querySelectorAll('a')];
  assert.deepEqual(links.map(a => a.getAttribute('href')), ['https://example.com/a_(b)', 'https://www.dylanlan.ninja/tav2']);
  assert.deepEqual(links.map(a => a.target), ['_blank', ''], 'only other sites open a new tab');
  assert.equal(links[0].rel, 'noopener');
});

/* ---------- loading Aislings ---------- */

test('loading an Aisling shows their marks and details', async t => {
  const bob = aisling('Bob', ['Sword Bearer (1) - Deoch 1, Fall', 'Sword Bearer (2) - Deoch 2, Fall', 'Mystery Mark'], { guild_name: 'Guild', guild_rank: 'Leader' });
  const page = await openPage(t, { aislings: { bob } });
  await page.load('bob');
  assert.equal(page.text('lmc-mode-name'), 'Aisling mode: Bob');
  assert.match(page.text('lmc-status'), /Loaded 3 legends for Bob: 2 matched to known marks, 1 not recognized/);
  assert.match(page.text('lmc-player-meta'), /Guild \(Leader\)/);
  assert.match(page.text('lmc-class'), /Warrior/);
  assert.equal(page.text('lmc-n-acquired'), '2');
  const box = page.row('Sword Bearer').querySelector('input');
  assert.ok(box.checked && box.disabled);
  assert.equal(page.id('lmc-unmatched').hidden, false);
  assert.match(page.text('lmc-unmatched-list'), /Mystery Mark/);
  assert.ok(page.logs.some(([level, text]) => level === 'log' && text.includes('2 times')));
  assert.equal(page.window.location.search, '?aisling=Bob');
  assert.equal(page.store().last, 'Bob');
  assert.equal(page.id('lmc-recent').querySelector('option').value, 'Bob');
});

test('a subclassed Aisling gets the players\' name for it', async t => {
  const sub = aisling('Sub', ['Warrior Dedication', 'Fist Fighter']);
  const page = await openPage(t, { aislings: { sub } });
  await page.load('Sub');
  assert.match(page.text('lmc-class'), /Wonk/);
  assert.equal(page.id('lmc-subclass-field').hidden, true);
});

test('asks for the new class if the legend does not show it', async t => {
  const sub = aisling('Sub', ['Warrior Dedication']);
  const page = await openPage(t, { aislings: { sub } });
  await page.load('Sub');
  assert.match(page.text('lmc-warning'), /subclassed from Warrior/);
  page.choose('lmc-subclass', 'Monk');
  assert.equal(page.id('lmc-warning').hidden, true);
  assert.equal(page.store().aislings.sub.subclass, 'Monk');
});

test('ticks and class picks are kept for each Aisling, apart from the plan', async t => {
  const aislings = { bob: aisling('Bob', []) };
  const page = await openPage(t, { aislings });
  await page.load('Bob');
  page.tick('Red Sash');
  page.choose('lmc-class-override', 'Archer');
  assert.deepEqual(page.store().aislings.bob.manual, ['Red Sash']);
  assert.equal(page.store().aislings.bob.classOverride, 'Archer');
  assert.equal(page.store().plan, undefined);

  const again = await openPage(t, { aislings, storage: page.saved() });
  assert.equal(again.text('lmc-mode-name'), 'Aisling mode: Bob', 'the last one is loaded again');
  assert.equal(again.row('Red Sash').querySelector('input').checked, true);
});

test('an Aisling named in the address is loaded', async t => {
  const page = await openPage(t, { aislings: { bob: aisling('Bob', []) }, url: 'http://localhost/legend-mark-checklist/?aisling=Bob' });
  assert.equal(page.text('lmc-mode-name'), 'Aisling mode: Bob');
});

test('a bad name is not sent to the API', async t => {
  const page = await openPage(t);
  const before = page.requests.length;
  await page.load('not a name');
  assert.match(page.text('lmc-status'), /1-12 letters/);
  assert.equal(page.requests.length, before);
  page.type('lmc-name', 'B0b !');
  assert.equal(page.id('lmc-name').value, 'Bb');
});

test('an unknown Aisling can still be ticked by hand', async t => {
  const page = await openPage(t);
  await page.load('Nobody');
  assert.match(page.text('lmc-status'), /"Nobody" wasn't found/);
  page.tick('Red Sash');
  assert.deepEqual(page.store().aislings.nobody.manual, ['Red Sash']);
});

test('a slow answer for an earlier Aisling is ignored', async t => {
  let finish;
  const slow = () => new Promise(resolve => { finish = resolve; });
  const page = await openPage(t, { aislings: { slow, fast: aisling('Fast', []) } });
  await page.load('Slow');
  await page.load('Fast');
  finish(aisling('Slow', ['Sword Bearer']));
  await settle();
  assert.equal(page.text('lmc-mode-name'), 'Aisling mode: Fast');
  assert.equal(page.text('lmc-n-acquired'), '0');
});

test('new legends are listed until Got it', async t => {
  const legends = ['Sword Bearer'];
  const aislings = { bob: () => aisling('Bob', legends) };
  const page = await openPage(t, { aislings });
  await page.load('Bob');
  assert.equal(page.id('lmc-news').hidden, true, 'nothing to compare the first time');
  legends.push('Red Sash');
  page.click('#lmc-refresh');
  await settle();
  assert.match(page.text('lmc-news-title'), /^1 new since/);
  assert.match(page.text('lmc-news-list'), /Red Sash/);
  page.click('#lmc-news-done');
  assert.equal(page.id('lmc-news').hidden, true);
  page.click('#lmc-refresh');
  await settle();
  assert.equal(page.id('lmc-news').hidden, true);
});

test('Back to my plan returns to the planned character', async t => {
  const page = await openPage(t, { aislings: { bob: aisling('Bob', []) } });
  page.choose('lmc-class-override', 'Monk');
  await page.load('Bob');
  assert.equal(page.id('lmc-back').hidden, false);
  page.click('#lmc-back');
  assert.equal(page.text('lmc-mode-name'), 'Planning mode');
  assert.equal(page.id('lmc-class-override').value, 'Monk');
  assert.equal(page.window.location.search, '');
  assert.equal(page.store().last, '');
});

/* ---------- new plan ---------- */

test('Plan a new character asks before erasing, and offers a backup', async t => {
  const page = await openPage(t);
  page.choose('lmc-class-override', 'Monk');
  page.inRow('Sour Grapes', '[data-ignore]');
  page.click('#lmc-new');
  await page.answer('');
  assert.equal(page.store().plan.classOverride, 'Monk', 'cancelled');
  page.click('#lmc-new');
  await page.answer('export');
  assert.equal(page.downloads.length, 1);
  await page.answer('erase');
  assert.equal(page.store().plan.classOverride, '');
  assert.deepEqual(page.store().ignored, []);
});

test('Plan a new character does not ask when there is nothing to lose', async t => {
  const page = await openPage(t, { aislings: { bob: aisling('Bob', []) } });
  await page.load('Bob');
  page.click('#lmc-new');
  await settle();
  assert.equal(page.id('lmc-dialog').open, false);
  assert.equal(page.text('lmc-mode-name'), 'Planning mode');
});

/* ---------- backup and copy ---------- */

test('exporting downloads everything saved', async t => {
  const page = await openPage(t);
  page.tick('Red Sash');
  page.click('#lmc-export');
  assert.match(page.downloads[0], /^legend-checklist-backup-\d{4}-\d{2}-\d{2}\.json$/);
  assert.deepEqual(JSON.parse(page.blob.parts[0]), page.store());
});

test('importing can merge with or replace what is saved', async t => {
  const page = await openPage(t, { storage: stored({ plan: { manual: ['Red Sash'] } }) });
  const backup = JSON.stringify({ aislings: { zed: { manual: ['Master'] } }, plan: { manual: ['Sour Grapes'] } });
  await page.importFile(backup);
  await page.answer('merge');
  assert.equal(page.text('lmc-status'), 'Backup imported.');
  assert.deepEqual(page.store().plan.manual, ['Red Sash', 'Sour Grapes']);
  assert.equal(page.text('lmc-n-acquired'), '2');
  await page.importFile(backup);
  await page.answer('replace');
  assert.deepEqual(page.store().plan.manual, ['Sour Grapes']);
  assert.equal(page.text('lmc-n-acquired'), '1');
});

test('a file that is not a backup changes nothing', async t => {
  const page = await openPage(t, { storage: stored({ ignored: ['Sour Grapes'] }) });
  for (const contents of ['not json', '{"something":1}']) {
    await page.importFile(contents);
    assert.match(page.text('lmc-status'), /isn't a legend checklist backup/);
  }
  assert.deepEqual(page.store().ignored, ['Sour Grapes']);
});

test('Copy list copies what is shown', async t => {
  const page = await openPage(t);
  page.tick('Red Sash');
  page.click('[data-category="Arena"]');
  page.click('#lmc-copy');
  await settle();
  assert.equal(page.copied, 'Planned character - Acquired + available\n\n[Arena]\n[x] Red Sash');
});

test('says there is nothing left to miss once mastered and advanced', async t => {
  const page = await openPage(t, { aislings: { bob: aisling('Bob', ['Master', 'Learned Archer AB40']) } });
  await page.load('Bob');
  page.click('[data-tab="missable"]');
  assert.match(page.text('lmc-list'), /Already mastered and advanced/);
});
