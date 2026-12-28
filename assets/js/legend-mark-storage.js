/*
 * What the legend mark checklist keeps in the browser (localStorage), and its backup format.
 *
 * Works in the browser (window.LegendStorage) and Node (module.exports). Needs legend-mark-matcher.js
 * and legend-mark-rules.js first.
 */
(function(root) {
  'use strict';

  const LegendMatcher = root.LegendMatcher || require('./legend-mark-matcher.js');
  const { ALL_CLASSES } = root.LegendRules || require('./legend-mark-rules.js');

  const STORAGE_KEY = 'legendChecklistV2';
  const MAX_RECENT = 10;
  /* The legend last seen for each Aisling, to say what's new. It's only a cache of the API, so it isn't backed up. */
  const SEEN_KEY = 'legendChecklistSeen';
  const MAX_SEEN = 20;
  const VIEW_KEY = 'legendChecklistView'; // filters and collapsed categories, not backed up
  const INTRO_KEY = 'legendChecklistVisited'; // after a first visit, the introduction stays folded

  /* ---------- storage ---------- */

  function readStore() {
    try {
      const store = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (store && store.aislings) return store;
    } catch (e) { /* unavailable or corrupt: start fresh */ }
    return { last: '', recent: [], aislings: {} };
  }

  function writeStore(store) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
  }

  function readSeen() {
    try {
      const seen = JSON.parse(localStorage.getItem(SEEN_KEY));
      if (seen && typeof seen === 'object') return seen;
    } catch (e) { /* unavailable or corrupt: start fresh */ }
    return {};
  }

  function saveSeen(key, legends) {
    const seen = readSeen();
    seen[key] = { at: new Date().toISOString(), legends };
    Object.keys(seen).sort((a, b) => String(seen[b].at).localeCompare(String(seen[a].at))).slice(MAX_SEEN).forEach(old => delete seen[old]);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) { /* ignore */ }
  }

  /* ---------- what's new ---------- */

  /* Compares two legends. A line with the same mark as one that's gone (a higher count, say) is an update
     to it; any other line that wasn't there before is new. */
  function legendChanges(before, after) {
    const unchanged = [...before];
    const fresh = after.filter(line => {
      const i = unchanged.indexOf(line);
      if (i === -1) return true;
      unchanged.splice(i, 1);
      return false;
    });
    return fresh.map(line => {
      const i = unchanged.findIndex(old => LegendMatcher.legendKey(old) === LegendMatcher.legendKey(line));
      return { line, was: i === -1 ? '' : unchanged.splice(i, 1)[0] };
    }).sort((a, b) => !!a.was - !!b.was);
  }

  /* Changes are listed until dismissed, so reloading the page doesn't lose them */
  function findChanges(key, legends) {
    if (!legends.length) return null; // nothing to compare, and the old legend is worth keeping
    const seen = readSeen()[key];
    const changes = seen && Array.isArray(seen.legends) ? legendChanges(seen.legends, legends) : [];
    if (changes.length) return { since: seen.at, items: changes };
    saveSeen(key, legends);
    return null;
  }

  /* The filters and collapsed categories last used, or null */
  function readView() {
    try { return JSON.parse(localStorage.getItem(VIEW_KEY)); } catch (e) { return null; /* unavailable or corrupt */ }
  }

  function writeView(view) {
    try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (e) { /* ignore */ }
  }

  /* True only the first time it's called in this browser. Also true without storage. */
  function firstVisit() {
    try {
      const first = !localStorage.getItem(INTRO_KEY);
      localStorage.setItem(INTRO_KEY, '1');
      return first;
    } catch (e) { return true; }
  }

  /* ---------- backup format ---------- */

  const strings = value => Array.isArray(value) ? value.filter(v => typeof v === 'string') : [];
  const union = (a, b) => [...new Set([...strings(a), ...strings(b)])];
  const isName = name => typeof name === 'string' && /^[A-Za-z]{1,12}$/.test(name);
  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

  /* One saved Aisling or plan, keeping only what the checklist understands */
  function cleanEntry(entry) {
    const e = isObject(entry) ? entry : {};
    const cls = value => ALL_CLASSES.includes(value) ? value : '';
    return { manual: strings(e.manual), wishlist: strings(e.wishlist), classOverride: cls(e.classOverride), subclass: cls(e.subclass) };
  }

  function cleanStore(data) {
    if (!isObject(data) || !isObject(data.aislings)) return null;
    const aislings = {};
    Object.keys(data.aislings).filter(isName).forEach(name => { aislings[name.toLowerCase()] = cleanEntry(data.aislings[name]); });
    return {
      last: isName(data.last) ? data.last : '',
      recent: strings(data.recent).filter(isName).slice(0, MAX_RECENT),
      aislings,
      plan: cleanEntry(data.plan),
      ignored: strings(data.ignored),
    };
  }

  /* Keeps everything from both; where only one class can be kept, this browser's wins */
  function mergeStores(mine, theirs) {
    const mergeEntry = (a, b) => {
      const x = cleanEntry(a);
      const y = cleanEntry(b);
      return {
        manual: union(x.manual, y.manual), wishlist: union(x.wishlist, y.wishlist),
        classOverride: x.classOverride || y.classOverride, subclass: x.subclass || y.subclass,
      };
    };
    const aislings = { ...mine.aislings };
    Object.keys(theirs.aislings).forEach(key => {
      aislings[key] = mergeEntry(Object.prototype.hasOwnProperty.call(aislings, key) ? aislings[key] : {}, theirs.aislings[key]);
    });
    return {
      last: mine.last || theirs.last,
      recent: union(mine.recent, theirs.recent).slice(0, MAX_RECENT),
      aislings,
      plan: mergeEntry(mine.plan, theirs.plan),
      ignored: union(mine.ignored, theirs.ignored),
    };
  }

  root.LegendStorage = {
    MAX_RECENT, readStore, writeStore, saveSeen, findChanges, legendChanges, readView, writeView, firstVisit,
    strings, cleanEntry, cleanStore, mergeStores,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.LegendStorage;
})(typeof window !== 'undefined' ? window : globalThis);
