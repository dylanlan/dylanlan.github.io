'use strict';

/* Runs the search bar (assets/js/search.js) in a simulated browser, through the box in the top menu */

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { read } = require('./helpers.js');

const SCRIPT = read('assets/js/search.js');
/* the search box from the real header, without its Liquid tags */
const HEADER = read('_includes/header.html');
const BOX = HEADER.slice(HEADER.indexOf('<div class="site-search" id="site-search"'), HEADER.indexOf('</ul>', HEADER.indexOf('id="site-search-results"')) + 5)
  .replace(/\{\{[^}]*\}\}/g, '') + '</div>';

const PAGES = [
  { title: 'Tavaly Quest', url: '/tav/', text: 'Speak to Quinn, then defeat the Beast of Tavaly &amp; return.' },
  { title: 'Festivals', url: '/festivals/', text: 'The harvest festival. Some mention the Beast here. Protein&#39;s stall is at the Caf\u00e9.' },
  { title: 'Gardening', url: '/garden/', text: `${'Filler words about soil. '.repeat(20)}A rare sunflower grows here. ${'More filler. '.repeat(20)}` },
  { title: 'Beast', url: '/beast/', text: 'All about it.' },
  null,
];

async function openSearch(t, { pages = PAGES, status = 200 } = {}) {
  const dom = new JSDOM(`<!doctype html>${BOX}<p id="elsewhere" tabindex="0"></p>`, { url: 'http://localhost/', runScripts: 'outside-only' });
  const { window } = dom;
  const { document } = window;
  const page = { window, document, requests: 0, status };
  window.fetch = async () => {
    page.requests++;
    return { ok: page.status === 200, status: page.status, json: async () => pages };
  };
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.eval(SCRIPT);
  /* the script sets the box up on DOMContentLoaded, which has not fired yet even once
     readyState is 'interactive', so wait for the load event that follows it */
  if (document.readyState !== 'complete') await new Promise(resolve => window.addEventListener('load', resolve));
  t.after(() => window.close());

  page.input = document.querySelector('#site-search input');
  page.list = document.querySelector('#site-search-results');
  /* typing is acted on after a short pause */
  page.type = async text => {
    page.input.value = text;
    page.input.dispatchEvent(new window.Event('input', { bubbles: true }));
    await new Promise(resolve => window.setTimeout(resolve, 150));
  };
  page.key = key => page.input.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  page.titles = () => [...page.list.querySelectorAll('.site-search__title')].map(n => n.textContent);
  page.marked = () => [...page.list.querySelectorAll('mark')].map(n => n.textContent);
  return page;
}

test('nothing is fetched until the box is used, then only once', async t => {
  const page = await openSearch(t);
  assert.equal(page.requests, 0);
  await page.type('beast');
  await page.type('beasts');
  assert.equal(page.requests, 1);
});

test('one letter is not searched for', async t => {
  const page = await openSearch(t);
  await page.type('b');
  assert.equal(page.list.hidden, true);
  assert.equal(page.input.getAttribute('aria-expanded'), 'false');
});

test('title matches come first', async t => {
  const page = await openSearch(t);
  await page.type('beast');
  assert.equal(page.titles()[0], 'Beast');
  assert.deepEqual(page.titles().sort(), ['Beast', 'Festivals', 'Tavaly Quest']);
  assert.equal(page.list.hidden, false);
});

test('every word has to be found', async t => {
  const page = await openSearch(t);
  await page.type('beast harvest');
  assert.deepEqual(page.titles(), ['Festivals']);
});

test('allows partial words and small typos', async t => {
  const page = await openSearch(t);
  for (const [query, title] of [['tava', 'Tavaly Quest'], ['flower', 'Gardening'], ['harvset', 'Festivals'], ['sunflowr', 'Gardening'], ['harbe', 'Festivals']]) {
    await page.type(query);
    assert.ok(page.titles().includes(title), `"${query}" should find ${title}`);
  }
});

test('short words are not guessed at', async t => {
  const page = await openSearch(t);
  await page.type('sol');
  assert.ok(!page.titles().includes('Festivals'));
  await page.type('zzzzzz');
  assert.equal(page.list.textContent, 'Nothing found');
});

test('ignores apostrophes and accents, and reads HTML entities', async t => {
  const page = await openSearch(t);
  await page.type('proteins cafe');
  assert.deepEqual(page.titles(), ['Festivals']);
  assert.deepEqual(page.marked(), ['Protein\'s', 'Caf\u00e9']);
  await page.type('tavaly');
  assert.match(page.list.textContent, /Tavaly & return/);
});

test('the extract is taken from around the match', async t => {
  const page = await openSearch(t);
  await page.type('sunflower');
  const snippet = page.list.querySelector('.site-search__snippet').textContent;
  assert.match(snippet, /^\u2026.*sunflower.*\u2026$/);
  assert.ok(snippet.length <= 142);
  assert.deepEqual(page.marked(), ['sunflower']);
});

test('no more than ten results are shown', async t => {
  const pages = Array.from({ length: 15 }, (_, i) => ({ title: `Page ${i}`, url: `/${i}/`, text: 'aisling' }));
  const page = await openSearch(t, { pages });
  await page.type('aisling');
  assert.equal(page.titles().length, 10);
});

test('arrow keys move through the results, and Enter follows one', async t => {
  const page = await openSearch(t);
  await page.type('beast');
  const items = () => [...page.list.querySelectorAll('.site-search__item')];
  const active = () => items().findIndex(i => i.classList.contains('is-active'));
  let followed = '';
  page.list.addEventListener('click', e => {
    followed = e.target.closest('a').getAttribute('href');
    e.preventDefault();
  });
  page.key('ArrowUp');
  assert.equal(active(), 2, 'up from the box goes to the last');
  page.key('ArrowDown');
  assert.equal(active(), 0);
  page.key('ArrowDown');
  assert.equal(page.input.getAttribute('aria-activedescendant'), 'site-search-result-1');
  page.key('Enter');
  assert.equal(followed, items()[1].querySelector('a').getAttribute('href'));
  assert.equal(page.list.hidden, true);
});

test('Enter with nothing picked follows the first result', async t => {
  const page = await openSearch(t);
  await page.type('beast');
  let followed = '';
  page.list.addEventListener('click', e => {
    followed = e.target.closest('a').getAttribute('href');
    e.preventDefault();
  });
  page.key('Enter');
  assert.equal(followed, '/beast/');
});

test('Escape and leaving the box close the results', async t => {
  const page = await openSearch(t);
  page.input.focus();
  await page.type('beast');
  page.key('Escape');
  assert.equal(page.list.hidden, true);
  await page.type('beast');
  page.document.getElementById('elsewhere').focus();
  assert.equal(page.list.hidden, true);
});

test('says when search is unavailable, and tries again', async t => {
  const page = await openSearch(t, { status: 500 });
  await page.type('beast');
  assert.equal(page.list.textContent, 'Search is unavailable right now');
  page.status = 200;
  await page.type('beast');
  await page.type('beast');
  assert.equal(page.titles()[0], 'Beast');
});

const RECORDS = [{
  title: 'Records',
  url: '/records/',
  /* headings marked as zz-search.json marks them */
  text: 'Anklets and more are listed here. \u241e\u241d Anklets\u241f Challenge holds it. \u241edouble\u241d Double Bonus\u241f Technology holds it. ' +
    '\u241e\u241d Sir Dylan&#39;s Hat!\u241f One. \u241e\u241d Sir Dylan&#39;s Hat!\u241f Two sunflower.',
}];

test('a result links to the heading nearest the words found', async t => {
  const page = await openSearch(t, { pages: RECORDS });
  const address = async query => {
    await page.type(query);
    return page.list.querySelector('a').getAttribute('href');
  };
  assert.equal(await address('technology'), '/records/#double', 'the id it has');
  assert.equal(await address('anklets'), '/records/#anklets', 'a heading rather than an earlier mention');
  assert.equal(await address('sunflower'), '/records/#sir-dylans-hat-1', 'the id header-anchors.js would give');
  assert.equal(await address('listed'), '/records/', 'nothing above it');
  assert.equal(await address('records'), '/records/', 'only the title matched');
  await page.type('challenge');
  assert.doesNotMatch(page.list.textContent, /[\u241d-\u241f]/);
});

/* presses a key on an element, and says whether the page took it over */
const press = (page, target, key, fields = {}) =>
  !target.dispatchEvent(new page.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }));

test('pressing / jumps to the search box', async t => {
  const page = await openSearch(t);
  assert.equal(press(page, page.document.body, '/'), true, 'the / is not typed');
  assert.equal(page.document.activeElement, page.input);
});

test('/ is left alone while typing, with other keys, or over a picture', async t => {
  const page = await openSearch(t);
  const { document } = page;
  document.body.insertAdjacentHTML('beforeend', '<input id="other"><textarea></textarea><select></select>');
  for (const target of [page.input, ...document.querySelectorAll('#other, textarea, select')]) {
    assert.equal(press(page, target, '/'), false, target.tagName);
  }
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) assert.equal(press(page, document.body, '/', { [modifier]: true }), false, modifier);
  document.body.classList.add('lg-on');
  assert.equal(press(page, document.body, '/'), false, 'album viewer');
  document.body.classList.remove('lg-on');
  document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>');
  assert.equal(press(page, document.body, '/'), false, 'picture viewer');
  assert.notEqual(document.activeElement, page.input);
});
