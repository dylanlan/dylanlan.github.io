'use strict';

/* Opening an album at one picture (assets/js/memory-link.js) */

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./dom.js');

const ALBUM = `<div id="album">
  <a href="/one.webp"><img src="https://img.test/a/one.webp"></a>
  <a href="/two.webp"><img src="https://img.test/a/two words.webp"></a>
</div>`;

async function open(t, hash) {
  const page = await load(t, 'assets/js/memory-link.js', ALBUM, { url: `http://localhost/memories/a.html${hash}` });
  const { window, document } = page;
  const done = [];
  window.HTMLElement.prototype.scrollIntoView = function () { done.push(`scroll ${this.getAttribute('src')}`); };
  document.addEventListener('click', event => {
    event.preventDefault();
    done.push(`open ${event.target.getAttribute('href')}`);
  });
  window.openLinkedMemory(document.getElementById('album'));
  return { ...page, done };
}

test('scrolls to the picture named in the address and opens it', async t => {
  const page = await open(t, '#picture=two%20words.webp');
  assert.deepEqual(page.done, ['scroll https://img.test/a/two words.webp', 'open /two.webp']);
  assert.equal(page.window.location.hash, '');
});

test('does nothing without a picture, or with one the album does not have', async t => {
  for (const hash of ['', '#lg=1&slide=1', '#picture=gone.webp']) {
    const page = await open(t, hash);
    assert.deepEqual(page.done, [], hash);
    assert.equal(page.window.location.hash, hash);
  }
});
