'use strict';

/* "A Random Memory" on the home page (assets/js/random-memory.js) */

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./dom.js');
const { read } = require('./helpers.js');

/* the real section, without its Liquid tags */
const SECTION = read('_includes/random_memory.html').replace(/<script[\s\S]*?<\/script>|<noscript>[\s\S]*?<\/noscript>|\{\{[^}]*\}\}/g, '');

const PICTURES = [
  { album: 'Best of 2024', url: '/memories/2024/', image: 'https://img.test/a.webp', title: 'The first' },
  { album: 'Skulling', url: '/memories/nalyd-skulling/', image: 'https://img.test/b.webp', title: 'The <second>' },
  null,
];

async function open(t, { pictures = PICTURES, status = 200, random = 0 } = {}) {
  const page = await load(t, 'assets/js/random-memory.js', SECTION, {
    before(window) {
      window.Math.random = () => random;
      window.fetch = async () => ({ ok: status === 200, status, json: async () => pictures });
    },
  });
  await new Promise(resolve => page.window.setTimeout(resolve, 10));
  const find = selector => page.document.querySelector(selector);
  return { ...page, find, box: find('#random-memory') };
}

test('shows a picture with its caption, linking to it in its album', async t => {
  const page = await open(t);
  assert.equal(page.find('img').getAttribute('src'), 'https://img.test/a.webp');
  assert.equal(page.find('img').alt, 'The first');
  assert.equal(page.find('a').getAttribute('href'), '/memories/2024/#picture=a.webp');
  assert.equal(page.find('.random-memory__caption').textContent, 'The first');
  assert.equal(page.find('.random-memory__album').textContent, 'From Best of 2024');
});

test('can pick any picture, never the null which ends the list', async t => {
  const page = await open(t, { random: 0.999 });
  assert.equal(page.find('.random-memory__caption').textContent, 'The <second>');
});

test('leaves the section out if there is nothing to show', async t => {
  assert.equal((await open(t, { status: 404 })).box.hidden, true);
  assert.equal((await open(t, { pictures: [null] })).box.hidden, true);
});
