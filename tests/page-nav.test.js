'use strict';

/* The floating "back to top" and "jump to a section" buttons (assets/js/page-nav.js) */

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./dom.js');

const PAGE = `<div class="main-container">
  <h2 id="first">First <a class="header-anchor" href="#first">link</a></h2>
  <h3 id="inside">Inside it</h3>
  <h2 id="hidden-one" hidden>Hidden</h2>
  <div class="blog-post"><h2 id="card">A card</h2></div>
  <h2>No id</h2>
  <h2 id="second">Second</h2>
</div><p id="elsewhere"></p>`;

async function open(t, html = PAGE) {
  const scrolls = [];
  const page = await load(t, 'assets/js/page-nav.js', html, {
    before(window) {
      /* jsdom has no layout, so say what is shown */
      Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
        get() { return this.closest('[hidden]') ? null : this.parentElement; },
      });
      window.scrollTo = options => scrolls.push(options);
    },
  });
  const { window, document } = page;
  const click = element => element.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  return {
    ...page,
    scrolls,
    click,
    nav: document.querySelector('.page-nav'),
    menu: document.querySelector('.page-nav__menu'),
    jump: document.querySelector('[aria-label="Jump to a section"]'),
    top: document.querySelector('[aria-label="Back to top"]'),
    scroll(y) {
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
      window.dispatchEvent(new window.Event('scroll'));
    },
  };
}

test('the buttons only appear once scrolled down', async t => {
  const page = await open(t);
  assert.equal(page.nav.hidden, true);
  page.scroll(301);
  assert.equal(page.nav.hidden, false);
  page.scroll(100);
  assert.equal(page.nav.hidden, true);
});

test('the menu lists the sections which are shown, with smaller ones set in', async t => {
  const page = await open(t);
  page.scroll(500);
  page.click(page.jump);
  const links = [...page.menu.querySelectorAll('a')];
  assert.deepEqual(links.map(a => [a.textContent, a.getAttribute('href'), a.className]), [
    ['First', '#first', ''],
    ['Inside it', '#inside', 'page-nav__sub'],
    ['Second', '#second', ''],
  ]);
  assert.equal(page.jump.getAttribute('aria-expanded'), 'true');
});

test('there is no section menu for a page with fewer than two', async t => {
  const page = await open(t, '<div class="main-container"><h2 id="only">Only</h2></div>');
  page.scroll(500);
  assert.equal(page.jump.hidden, true);
  assert.equal(page.nav.hidden, false);
});

test('the menu closes on a choice, a click elsewhere, Escape or scrolling up', async t => {
  const page = await open(t);
  page.scroll(500);
  const closes = action => {
    page.click(page.jump);
    assert.equal(page.menu.hidden, false);
    action();
    assert.equal(page.menu.hidden, true);
  };
  closes(() => page.click(page.menu.querySelector('a')));
  closes(() => page.click(page.document.getElementById('elsewhere')));
  closes(() => page.click(page.jump));
  closes(() => page.scroll(0));
  page.scroll(500);
  closes(() => page.document.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(page.document.activeElement, page.jump);
});

test('back to top scrolls up', async t => {
  const page = await open(t);
  page.scroll(500);
  page.click(page.top);
  assert.deepEqual({ ...page.scrolls[0] }, { top: 0 });
});
