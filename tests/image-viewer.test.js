'use strict';

/* The picture viewer on posts (assets/js/image-viewer.js) */

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./dom.js');

const POST = `<div itemprop="articleBody">
  <img src="/one.webp" alt="The first">
  <img src="/two.webp" alt="The second">
  <a href="/elsewhere"><img src="/linked.webp" alt="A link"></a>
  <img src="/three.webp">
</div><img src="/outside.webp">`;

async function open(t, html = POST) {
  const scrolls = [];
  const page = await load(t, 'assets/js/image-viewer.js', html, {
    before(window) {
      /* jsdom has the dialog element, but can't open it */
      window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      window.HTMLDialogElement.prototype.close = function () {
        this.open = false;
        this.dispatchEvent(new window.Event('close'));
      };
      window.scrollTo = options => scrolls.push(options);
    },
  });
  const { window, document } = page;
  const all = selector => [...document.querySelectorAll(selector)];
  return {
    ...page,
    scrolls,
    pictures: all('[itemprop="articleBody"] > img'),
    viewer: document.querySelector('dialog'),
    shown: () => document.querySelector('.image-viewer__stage img').getAttribute('src'),
    click: element => element.dispatchEvent(new window.MouseEvent('click', { bubbles: true })),
    key: (element, key) => element.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
    button: name => document.querySelector(`.image-viewer__${name}`),
  };
}

const src = url => new URL(url).pathname;

test('only the pictures in a post which are not links can be enlarged', async t => {
  const page = await open(t);
  assert.equal(page.document.querySelectorAll('.image-viewer-source').length, 3);
  assert.equal(page.pictures[0].getAttribute('role'), 'button');
  assert.equal(page.pictures[0].tabIndex, 0);
  assert.equal(page.pictures[0].getAttribute('aria-label'), 'Enlarge picture: The first');
  assert.equal(page.pictures[2].getAttribute('aria-label'), 'Enlarge picture');
});

test('a page with no such pictures gets no viewer', async t => {
  const page = await open(t, '<div itemprop="articleBody"><a href="/x"><img src="/a.webp"></a></div>');
  assert.equal(page.viewer, null);
});

test('clicking, Enter or Space opens the picture', async t => {
  const page = await open(t);
  page.click(page.pictures[1]);
  assert.equal(page.viewer.open, true);
  assert.equal(src(page.shown()), '/two.webp');
  for (const key of ['Enter', ' ']) {
    page.viewer.close();
    page.key(page.pictures[0], key);
    assert.equal(page.viewer.open, true, `"${key}"`);
    assert.equal(src(page.shown()), '/one.webp');
  }
});

test('the buttons and arrow keys go through the pictures, and round again', async t => {
  const page = await open(t);
  page.click(page.pictures[0]);
  page.click(page.button('previous'));
  assert.equal(src(page.shown()), '/three.webp');
  page.click(page.button('next'));
  assert.equal(src(page.shown()), '/one.webp');
  page.key(page.viewer, 'ArrowRight');
  assert.equal(src(page.shown()), '/two.webp');
  page.key(page.viewer, 'ArrowLeft');
  assert.equal(src(page.shown()), '/one.webp');
});

test('a single picture has no previous or next', async t => {
  const page = await open(t, '<div itemprop="articleBody"><img src="/a.webp"></div>');
  assert.ok(page.viewer.classList.contains('is-single'));
});

test('clicking the picture zooms in and out, and the arrows then look around it', async t => {
  const page = await open(t);
  page.click(page.pictures[0]);
  const large = page.document.querySelector('.image-viewer__stage img');
  Object.defineProperty(large, 'naturalWidth', { value: 640 });
  Object.defineProperty(large, 'naturalHeight', { value: 480 });
  page.click(large);
  assert.ok(page.viewer.classList.contains('is-zoomed'));
  page.key(page.viewer, 'ArrowRight');
  assert.equal(src(page.shown()), '/one.webp');
  page.click(large);
  assert.ok(!page.viewer.classList.contains('is-zoomed'));
});

test('a sideways swipe changes picture', async t => {
  const page = await open(t);
  page.click(page.pictures[0]);
  const stage = page.document.querySelector('.image-viewer__stage');
  const pointer = (type, clientX) => stage.dispatchEvent(new page.window.MouseEvent(type, { bubbles: true, clientX, clientY: 0 }));
  pointer('pointerdown', 200);
  pointer('pointerup', 100);
  assert.equal(src(page.shown()), '/two.webp');
  page.click(stage);
  assert.equal(page.viewer.open, true, 'the click which ends a swipe does not close it');
});

test('closing goes back to where the page was, on the picture last shown', async t => {
  const page = await open(t);
  page.click(page.pictures[0]);
  page.click(page.button('next'));
  page.click(page.button('close'));
  assert.equal(page.viewer.open, false);
  assert.equal(page.scrolls.length, 1);
  assert.equal(page.document.activeElement, page.pictures[1]);
});

test('clicking beside the picture closes the viewer', async t => {
  const page = await open(t);
  page.click(page.pictures[0]);
  page.click(page.document.querySelector('.image-viewer__stage'));
  assert.equal(page.viewer.open, false);
});
