'use strict';

/* The link beside each heading, and jumping to headings (assets/js/header-anchors.js) */

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./dom.js');

const PAGE = `<div class="main-container">
  <h2 id="kept">Has an id</h2>
  <h2>Sir Dylan's Quest, part 2!</h2>
  <h2>Sir Dylan's Quest, part 2!</h2>
  <h2>With help<button>?</button><span role="tooltip">More</span></h2>
  <h2 class="visually-hidden">Hidden title</h2>
  <div class="blog-post"><h2>A card</h2></div>
  <a href="/x"><h3>Already a link</h3></a>
  <h2>   </h2>
  <a id="contents" href="#kept">Contents</a>
  <img id="above" src="/above.webp">
  <h2 id="later">Later</h2>
</div>`;

async function open(t, { url, waiting = false } = {}) {
  const jumps = [];
  const copied = [];
  const page = await load(t, 'assets/js/header-anchors.js', PAGE, {
    url,
    before(window) {
      window.HTMLElement.prototype.scrollIntoView = function () { jumps.push(this.id); };
      window.isSecureContext = true;
      Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async text => { copied.push(text); } } });
      const above = window.document.getElementById('above');
      Object.defineProperty(above, 'complete', { value: !waiting });
    },
  });
  const { window, document } = page;
  const click = (element, fields = {}) => element.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ...fields }));
  const tick = () => new Promise(resolve => window.setTimeout(resolve, 10));
  return { ...page, jumps, copied, click, tick };
}

test('headings which are sections get an id and a link to it', async t => {
  const page = await open(t);
  const links = [...page.document.querySelectorAll('.header-anchor')];
  assert.deepEqual(links.map(a => a.getAttribute('href')),
    ['#kept', '#sir-dylans-quest-part-2', '#sir-dylans-quest-part-2-1', '#with-help', '#later']);
  assert.equal(links[3].getAttribute('aria-label'), 'Copy link to With help');
});

test('a heading link puts it in the address, jumps there and copies it', async t => {
  const page = await open(t);
  page.click(page.document.querySelector('#kept .header-anchor'));
  await page.tick();
  assert.equal(page.window.location.hash, '#kept');
  assert.equal(page.jumps[0], 'kept');
  assert.deepEqual(page.copied, ['http://localhost/#kept']);
  assert.equal(page.document.querySelector('#kept .header-anchor-status').textContent, 'Copied!');
});

test('ctrl-clicking a heading link is left to the browser', async t => {
  const page = await open(t);
  page.click(page.document.querySelector('#kept .header-anchor'), { ctrlKey: true });
  await page.tick();
  assert.deepEqual(page.copied, []);
});

test('an address naming a heading jumps to it once it has its id', async t => {
  const page = await open(t, { url: 'http://localhost/#sir-dylans-quest-part-2' });
  assert.deepEqual(page.jumps, ['sir-dylans-quest-part-2']);
});

test('a jump is repeated as pictures above load, until the reader takes over', async t => {
  const page = await open(t, { waiting: true });
  const above = page.document.getElementById('above');
  const loaded = () => above.dispatchEvent(new page.window.Event('load'));

  page.click(page.document.getElementById('contents'));
  await page.tick();
  assert.deepEqual(page.jumps, ['kept'], 'nothing above the first heading is waiting');

  page.click(page.document.querySelector('#later .header-anchor'));
  assert.equal(above.loading, 'eager');
  loaded();
  assert.deepEqual(page.jumps, ['kept', 'later', 'later']);

  page.click(page.document.querySelector('#later .header-anchor'));
  page.window.dispatchEvent(new page.window.Event('wheel'));
  loaded();
  assert.equal(page.jumps.length, 4, 'no more jumps after scrolling');
});
