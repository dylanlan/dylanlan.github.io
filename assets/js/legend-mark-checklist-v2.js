/*
 * The legend mark checklist page: what's on screen, loading Aislings, and what the controls do.
 * The rules are in legend-mark-rules.js, saved data in legend-mark-storage.js and drawing in
 * legend-mark-view.js; all three, and legend-mark-matcher.js, have to be loaded first.
 */
(function() {
  'use strict';

  const { BASE_CLASSES, copies, baseOf, indexMarks, warnAboutMissingRuleMarks } = LegendRules;
  const {
    MAX_RECENT, readStore, writeStore, saveSeen, findChanges, readView, writeView, firstVisit,
    strings, cleanEntry, cleanStore, mergeStores,
  } = LegendStorage;

  const API_BASE = 'https://test-cloudflare-worker.dylanlan.workers.dev/aisling/';
  const CSV_URL = '/assets/csv/all-mark-data.csv';

  const state = {
    marks: [],
    markById: new Map(),
    markByText: new Map(),
    index: null,
    current: null,       // { name, key, api, manual:Set, wishlist:Set, classOverride, subclass }
    draft: { manual: new Set(), wishlist: new Set(), classOverride: '', subclass: '' }, // a planned character, with no name yet
    computed: null,      // result of analyze()
    filters: { tab: 'relevant', category: '', visibility: 'public', guide: '', phase: '', search: '' },
    moreTabs: false,      // whether the less used status filters are showing
    collapsed: new Set(),
    loadToken: 0,
    ignored: new Set(),   // text of marks not wanted, shared by every Aisling
    lastIgnored: [],      // what Undo brings back
    pinned: null,         // { id, offset } of the mark whose card is kept open
  };

  const {
    dom, esc, PHASES, TABS, VISIBILITY, GUIDES, categoryRank, byName, visibleMarks, bulkTargets, describeGroup,
    hasPlan, renderRecent, renderNews, renderFilters, renderList, renderAll,
    showTip, hideTip, rowFor, pinTip, unpinTip, followPin,
  } = LegendView(state);
  const el = id => document.getElementById(id);

  /* ---------- saving ---------- */

  function saveCurrent() {
    const cur = state.current;
    if (!cur) return;
    const store = readStore();
    store.last = cur.name;
    store.recent = [cur.name, ...store.recent.filter(n => n.toLowerCase() !== cur.key)].slice(0, MAX_RECENT);
    if (cur.manual.size || cur.wishlist.size || cur.classOverride || cur.subclass) store.aislings[cur.key] = { manual: [...cur.manual], wishlist: [...cur.wishlist], classOverride: cur.classOverride, subclass: cur.subclass };
    else delete store.aislings[cur.key];
    writeStore(store);
    renderRecent(store.recent);
  }

  function saveDraft() {
    const store = readStore();
    store.plan = { ...state.draft, manual: [...state.draft.manual], wishlist: [...state.draft.wishlist] };
    writeStore(store);
  }

  function saveView() {
    const { tab, visibility, category, guide } = state.filters;
    writeView({ tab, visibility, category, guide, collapsed: [...state.collapsed] });
  }

  /* Needs the marks loaded, to drop a saved category that no longer exists */
  function restoreView() {
    const view = readView();
    if (!view) return;
    const categories = new Set(state.marks.map(m => m.category));
    if (TABS.some(t => t.id === view.tab)) state.filters.tab = view.tab;
    if (VISIBILITY.some(v => v.id === view.visibility)) state.filters.visibility = view.visibility;
    if (categories.has(view.category)) state.filters.category = view.category;
    if (GUIDES.some(g => g.id === view.guide)) state.filters.guide = view.guide;
    if (Array.isArray(view.collapsed)) state.collapsed = new Set(view.collapsed.filter(c => categories.has(c)));
  }

  /* ---------- loading ---------- */

  async function loadMarks() {
    const response = await fetch(CSV_URL);
    if (!response.ok) throw new Error(`CSV returned ${response.status}`);
    const rows = Papa.parse(await response.text(), { header: true, skipEmptyLines: true }).data;
    Object.assign(state, indexMarks(rows));
    warnAboutMissingRuleMarks(state.marks);
  }

  async function fetchAisling(name) {
    const response = await fetch(API_BASE + encodeURIComponent(name));
    if (!response.ok) {
      const error = new Error(`API returned ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  async function bulkIgnore(kind) {
    const marks = bulkTargets(kind);
    if (!marks.length) return;
    const what = describeGroup(kind);
    const choice = await ask(
      `Ignore ${marks.length} unacquired ${marks.length === 1 ? what.replace(/s$/, '') : what}, public and private? They'll be hidden for every Aisling. Marks you have or have wishlisted aren't included.`,
      [{ value: 'ignore', label: 'Ignore them', style: 'primary' }]);
    if (choice === 'ignore') setIgnored(marks, true);
  }

  /* ---------- actions ---------- */

  function setStatus(text, isError) {
    dom.status.textContent = text;
    dom.status.classList.toggle('error', !!isError);
  }

  async function loadAisling(rawName) {
    const name = rawName.trim();
    if (!/^[A-Za-z]{1,12}$/.test(name)) {
      setStatus('Aisling names are 1-12 letters (no spaces, numbers or symbols).', true);
      return;
    }
    const token = ++state.loadToken;
    const key = name.toLowerCase();
    const saved = readStore().aislings[key] || {};
    state.current = { name, key, api: null, manual: new Set(saved.manual || []), wishlist: new Set(saved.wishlist || []), classOverride: saved.classOverride || '', subclass: saved.subclass || '' };
    dom.name.value = name;
    dom.refresh.disabled = true;
    setStatus(`Loading ${name}...`);
    renderAll();

    try {
      const data = await fetchAisling(name);
      if (token !== state.loadToken) return;
      const canonical = (data.player && data.player.name) || name;
      state.current.name = canonical;
      state.current.api = { player: data.player || null, legends: data.legends || [] };
      state.current.news = findChanges(key, state.current.api.legends.map(l => l.legend_text));
      dom.name.value = canonical;
      renderAll();
      const { matched, unmatched } = LegendMatcher.matchLegends(state.current.api.legends, state.index);
      matched.forEach((legends, text) => {
        if (legends.length > 1) console.log(`Legend checklist: ${canonical} has "${text}" ${legends.length} times:`, legends);
      });
      setStatus(`Loaded ${state.current.api.legends.length} legends for ${canonical}: ${state.current.api.legends.length - unmatched.length} matched to known marks${unmatched.length ? `, ${unmatched.length} not recognized` : ''}.`);
    } catch (error) {
      if (token !== state.loadToken) return;
      console.error('Error loading Aisling:', error);
      setStatus(error.status === 404
        ? `"${name}" wasn't found. You can still tick marks by hand.`
        : 'Could not reach the Aisling API. You can still tick marks by hand; try Refresh later.', true);
      renderAll();
    }
    saveCurrentAndUrl();
  }

  function saveCurrentAndUrl() {
    saveCurrent();
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('aisling', state.current.name);
      history.replaceState(null, '', url);
    } catch (e) { /* ignore */ }
  }

  /* Leave the loaded Aisling, if any, and show the plan */
  function closeAisling() {
    state.loadToken++;
    state.current = null;
    const store = readStore();
    store.last = '';
    writeStore(store);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('aisling');
      history.replaceState(null, '', url);
    } catch (e) { /* ignore */ }
    dom.name.value = '';
    setStatus('Pick a class for your planned character, or enter an Aisling name.');
    renderAll();
  }

  /* Wipes the plan and the ignored marks. What's saved for each Aisling is kept. */
  async function newPlan() {
    if (hasPlan() || state.ignored.size) {
      let exported = false;
      let choice;
      do {
        choice = await ask(
          'Start a new character plan? This erases your planned class, subclass, ticked marks and wishlist, plus your ignored marks (for every Aisling). ' +
          (exported ? 'Check that your backup downloaded before erasing.' : 'We recommend exporting a backup first.'),
          [{ value: 'export', label: 'Export backup', style: exported ? '' : 'primary' }, { value: 'erase', label: 'Erase and start new', style: 'danger' }]);
        if (choice === 'export') {
          exportBackup();
          exported = true;
        }
      } while (choice === 'export');
      if (choice !== 'erase') return;
    }
    state.draft = { manual: new Set(), wishlist: new Set(), classOverride: '', subclass: '' };
    state.ignored.clear();
    state.filters.phase = '';
    saveDraft();
    saveIgnored();
    closeToast();
    closeAisling();
  }

  function toggleManual(markId, checked) {
    const mark = state.markById.get(markId);
    if (!mark) return;
    const { manual } = state.current || state.draft;
    if (checked) manual.add(mark.text);
    else manual.delete(mark.text);
    if (state.current) saveCurrent(); else saveDraft();
    renderAll();
  }

  function setWished(mark, wish) {
    const { wishlist } = state.current || state.draft;
    if (wish) wishlist.add(mark.text);
    else wishlist.delete(mark.text);
    if (state.current) saveCurrent(); else saveDraft();
    hideTip();
    renderAll();
  }

  function saveIgnored() {
    const store = readStore();
    store.ignored = [...state.ignored];
    writeStore(store);
  }

  let toastTimer = 0;
  function closeToast() {
    clearTimeout(toastTimer);
    dom.toast.hidden = true;
  }

  function setIgnored(marks, ignore) {
    marks.forEach(mark => {
      if (ignore) state.ignored.add(mark.text);
      else state.ignored.delete(mark.text);
    });
    saveIgnored();
    hideTip();
    renderAll();
    closeToast();
    if (!ignore) return;
    state.lastIgnored = marks;
    dom.toastText.textContent = marks.length === 1 ? `Ignored "${marks[0].text.replace(/^- /, '')}"` : `Ignored ${marks.length} marks`;
    dom.toast.hidden = false;
    toastTimer = setTimeout(closeToast, marks.length === 1 ? 8000 : 15000);
  }

  /* ---------- backup ---------- */

  /* Asks a question with its own button labels. Resolves to the chosen value, or '' if cancelled. */
  function ask(text, choices) {
    return new Promise(resolve => {
      dom.dialogText.textContent = text;
      dom.dialogButtons.innerHTML = [...choices, { value: '', label: 'Cancel' }]
        .map(c => `<button type="submit" class="lmc-btn ${c.style || ''}" value="${c.value}">${esc(c.label)}</button>`).join('');
      dom.dialog.returnValue = '';
      dom.dialog.addEventListener('close', () => resolve(dom.dialog.returnValue), { once: true });
      dom.dialog.showModal();
    });
  }

  /* Puts what's saved into the page, without fetching the loaded Aisling again */
  function applyStore() {
    const store = readStore();
    const plan = cleanEntry(store.plan);
    state.draft = { ...plan, classOverride: baseOf(plan.classOverride), manual: new Set(plan.manual), wishlist: new Set(plan.wishlist) };
    state.ignored = new Set(strings(store.ignored));
    if (state.current) {
      const saved = cleanEntry(store.aislings[state.current.key]);
      Object.assign(state.current, saved, { manual: new Set(saved.manual), wishlist: new Set(saved.wishlist) });
    }
    renderRecent(store.recent || []);
    closeToast();
    renderAll();
  }

  function exportBackup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(readStore(), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `legend-checklist-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importBackup(file) {
    let backup = null;
    try { backup = cleanStore(JSON.parse(await file.text())); } catch (e) { /* not JSON */ }
    if (!backup) {
      setStatus('That file isn\'t a legend checklist backup.', true);
      return;
    }
    const count = Object.keys(backup.aislings).length;
    const choice = await ask(
      `This backup has saved marks for ${count} Aisling${count === 1 ? '' : 's'}. Merge keeps what's in this browser and adds the backup to it. Replace throws away what's in this browser.`,
      [{ value: 'merge', label: 'Merge', style: 'primary' }, { value: 'replace', label: 'Replace', style: 'danger' }]);
    if (!choice) return;
    writeStore(choice === 'merge' ? mergeStores(readStore(), backup) : backup);
    applyStore();
    setStatus('Backup imported.');
  }

  function copyVisible() {
    const { infos } = state.computed;
    const marks = visibleMarks();
    const lines = [`${state.current ? state.current.name : 'Planned character'} - ${TABS.find(t => t.id === state.filters.tab).label}`];
    let lastCategory = '';
    marks.sort((a, b) => categoryRank(a.category) - categoryRank(b.category) || a.category.localeCompare(b.category) || byName(a, b))
      .forEach(m => {
        if (m.category !== lastCategory) { lines.push('', `[${m.category}]`); lastCategory = m.category; }
        const info = infos.get(m.id);
        const when = state.filters.tab === 'missable' ? ` (${info.risks.map(r => r.label.replace('Before', 'before')).join(', ')})`
          : info.phase && info.status === 'available' ? ` (${PHASES[info.phase].toLowerCase()})` : '';
        lines.push(`${info.status === 'acquired' ? '[x]' : '[ ]'} ${m.text}${copies(info) > 1 ? ` x${copies(info)}` : ''}${when}`);
      });
    const text = lines.join('\n');
    const done = () => { dom.copy.textContent = 'Copied!'; setTimeout(() => { dom.copy.textContent = 'Copy list'; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => setStatus('Could not copy to the clipboard.', true));
    } else {
      setStatus('Clipboard is not available in this browser.', true);
    }
  }

  /* ---------- events ---------- */

  function bindEvents() {
    dom.form.addEventListener('submit', e => {
      e.preventDefault();
      loadAisling(dom.name.value);
    });
    dom.name.addEventListener('input', () => { dom.name.value = dom.name.value.replace(/[^a-zA-Z]/g, ''); });
    dom.refresh.addEventListener('click', () => state.current && loadAisling(state.current.name));

    const choose = (key, value) => {
      (state.current || state.draft)[key] = value;
      if (state.current) saveCurrent(); else saveDraft();
      renderAll();
    };
    dom.classOverride.addEventListener('change', () => choose('classOverride', dom.classOverride.value));
    dom.subclass.addEventListener('change', () => choose('subclass', dom.subclass.value));
    dom.newPlan.addEventListener('click', newPlan);
    dom.backToPlan.addEventListener('click', closeAisling);
    dom.phases.addEventListener('click', e => {
      const btn = e.target.closest('[data-phase]');
      if (!btn) return;
      state.filters.phase = btn.dataset.phase;
      renderFilters();
      renderList();
    });

    el('lmc').addEventListener('click', e => {
      const button = e.target.closest('[data-clear]');
      if (!button) return;
      const input = el(button.dataset.clear);
      input.value = '';
      input.dispatchEvent(new Event('input'));
      input.focus();
    });
    dom.search.addEventListener('input', () => {
      state.filters.search = dom.search.value;
      renderList();
    });
    dom.tabs.addEventListener('click', e => {
      if (e.target.closest('[data-more]')) {
        state.moreTabs = !state.moreTabs;
        renderFilters();
        dom.tabs.querySelector('[data-more]').focus();
        return;
      }
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      state.filters.tab = btn.dataset.tab;
      saveView();
      renderFilters();
      renderList();
    });
    dom.guides.addEventListener('click', e => {
      const btn = e.target.closest('[data-guide]');
      if (!btn) return;
      state.filters.guide = btn.dataset.guide;
      saveView();
      renderFilters();
      renderList();
    });
    dom.visibility.addEventListener('click', e => {
      const btn = e.target.closest('[data-visibility]');
      if (!btn) return;
      state.filters.visibility = btn.dataset.visibility;
      saveView();
      renderFilters();
      renderList();
    });
    dom.bulk.addEventListener('click', e => {
      const btn = e.target.closest('[data-bulk]');
      if (btn) bulkIgnore(btn.dataset.bulk);
    });
    dom.chips.addEventListener('click', e => {
      const btn = e.target.closest('[data-category]');
      if (!btn) return;
      state.filters.category = btn.dataset.category;
      saveView();
      renderFilters();
      renderList();
    });

    dom.collapse.addEventListener('click', () => {
      const allCollapsed = [...dom.list.querySelectorAll('.lmc-cat')].every(d => !d.open);
      dom.list.querySelectorAll('.lmc-cat').forEach(d => {
        d.open = allCollapsed;
        if (allCollapsed) state.collapsed.delete(d.dataset.category); else state.collapsed.add(d.dataset.category);
      });
      dom.collapse.textContent = allCollapsed ? 'Collapse all' : 'Expand all';
      saveView();
    });
    dom.copy.addEventListener('click', copyVisible);
    dom.exportBtn.addEventListener('click', exportBackup);
    dom.importBtn.addEventListener('click', () => dom.importFile.click());
    dom.importFile.addEventListener('change', () => {
      const file = dom.importFile.files[0];
      dom.importFile.value = ''; // so the same file can be picked again
      if (file) importBackup(file);
    });
    dom.newsDone.addEventListener('click', () => {
      const cur = state.current;
      saveSeen(cur.key, cur.api.legends.map(l => l.legend_text));
      cur.news = null;
      renderNews();
    });
    dom.undo.addEventListener('click', () => {
      setIgnored(state.lastIgnored, false);
    });
    dom.unignoreAll.addEventListener('click', () => {
      if (!confirm(`Stop ignoring all ${state.ignored.size} marks?`)) return;
      state.ignored.clear();
      saveIgnored();
      closeToast();
      renderAll();
    });
    dom.clear.addEventListener('click', () => {
      const question = state.current
        ? `Clear all marks you've ticked by hand for ${state.current.name}? Marks found on their legend stay.`
        : 'Clear all marks ticked on your planned character?';
      if (!confirm(question)) return;
      (state.current || state.draft).manual.clear();
      if (state.current) saveCurrent(); else saveDraft();
      renderAll();
    });

    /* <details> toggle doesn't bubble, so listen in the capture phase to remember collapsed categories */
    dom.list.addEventListener('toggle', e => {
      const cat = e.target.dataset && e.target.dataset.category;
      if (!cat) return;
      /* drawing the list fires this too, so only save a real change */
      if (e.target.open !== state.collapsed.has(cat)) return;
      if (e.target.open) state.collapsed.delete(cat); else state.collapsed.add(cat);
      const all = [...dom.list.querySelectorAll('.lmc-cat')];
      dom.collapse.textContent = all.every(d => !d.open) ? 'Expand all' : 'Collapse all';
      saveView();
    }, true);
    /* a card pinned to a row in a category that's now closed has nothing to sit beside */
    dom.list.addEventListener('toggle', () => {
      const row = state.pinned && rowFor(state.pinned.id);
      if (row && !row.closest('details').open) unpinTip();
    }, true);

    dom.list.addEventListener('change', e => {
      if (e.target.type !== 'checkbox') return;
      const row = e.target.closest('.lmc-mark');
      if (row) toggleManual(Number(row.dataset.id), e.target.checked);
    });
    dom.list.addEventListener('mouseover', e => {
      const row = e.target.closest('.lmc-mark');
      if (row) showTip(row);
    });
    dom.list.addEventListener('mouseleave', hideTip);
    dom.list.addEventListener('focusin', e => {
      const row = e.target.closest('.lmc-mark');
      if (row) showTip(row);
    });
    dom.list.addEventListener('focusout', hideTip);
    dom.list.addEventListener('scroll', hideTip, true);
    /* Touch: tapping a row (not its checkbox) shows its details */
    dom.list.addEventListener('click', e => {
      if (e.target.type === 'checkbox') return;
      const row = e.target.closest('.lmc-mark');
      if (!row) return;
      const star = e.target.closest('[data-wish]');
      if (star) {
        setWished(state.markById.get(Number(row.dataset.id)), star.dataset.wish === 'yes');
        return;
      }
      const button = e.target.closest('[data-ignore]');
      if (button) setIgnored([state.markById.get(Number(row.dataset.id))], button.dataset.ignore === 'yes');
      else if (state.pinned && state.pinned.id === row.dataset.id) unpinTip();
      else pinTip(row);
    });
    dom.list.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !e.target.classList.contains('lmc-mark')) return;
      pinTip(e.target);
      const link = dom.tip.querySelector('a');
      if (link) link.focus();
    });
    dom.tip.addEventListener('click', e => {
      if (e.target.closest('.lmc-tip-close')) unpinTip();
    });
    /* clicking anywhere else closes a pinned card */
    document.addEventListener('click', e => {
      if (!e.target.closest('#lmc-tip, .lmc-mark')) unpinTip();
    });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !state.pinned) return;
      const row = rowFor(state.pinned.id);
      const inCard = dom.tip.contains(document.activeElement);
      unpinTip();
      if (inCard && row) row.focus();
      hideTip();
    });
    window.addEventListener('scroll', () => { hideTip(); followPin(); }, { passive: true });
    window.addEventListener('resize', followPin);
    if (window.ResizeObserver) new ResizeObserver(followPin).observe(el('lmc'));
  }

  /* ---------- startup ---------- */

  async function init() {
    bindEvents();
    if (!firstVisit()) dom.how.open = false;
    const store = readStore();
    const plan = store.plan || {};
    Object.assign(state.draft, plan, { manual: new Set(plan.manual || []), wishlist: new Set(plan.wishlist || []) });
    state.draft.classOverride = baseOf(state.draft.classOverride);
    state.ignored = new Set(store.ignored || []);
    renderRecent(store.recent);
    try {
      await loadMarks();
    } catch (error) {
      console.error('Error loading legend marks:', error);
      dom.list.innerHTML = '<div class="lmc-empty">Error loading legend marks. Please try refreshing the page.</div>';
      return;
    }
    state.current = null;
    restoreView();
    renderAll();

    let initial = '';
    try { initial = new URLSearchParams(window.location.search).get('aisling') || ''; } catch (e) { /* ignore */ }
    initial = initial || store.last;
    if (initial) loadAisling(initial);
    else setStatus('Enter an Aisling name, or pick a class to plan a new character.');
  }

  init();
})();
