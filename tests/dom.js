'use strict';

/* Loads one of the site's scripts into a simulated page */

const { JSDOM } = require('jsdom');
const { read } = require('./helpers.js');

/* before(window) stubs what jsdom lacks, such as layout, before the script runs */
async function load(t, script, html, { url = 'http://localhost/', before } = {}) {
  const dom = new JSDOM(`<!doctype html>${html}`, { url, runScripts: 'outside-only' });
  const { window } = dom;
  if (window.document.readyState !== 'complete') await new Promise(resolve => window.addEventListener('load', resolve));
  if (before) before(window);
  window.eval(read(script));
  t.after(() => window.close());
  return { window, document: window.document };
}

module.exports = { load };
