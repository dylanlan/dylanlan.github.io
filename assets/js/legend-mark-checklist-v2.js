(function() {
  'use strict';

  const API_BASE = 'https://test-cloudflare-worker.dylanlan.workers.dev/aisling/';
  const CSV_URL = '/assets/csv/all-mark-data.csv';
  const STORAGE_KEY = 'legendChecklistV2';
  const MAX_RECENT = 10;

  const ADVANCED_TO_BASE = { Druid: 'Monk', Bard: 'Priest', Archer: 'Rogue', Gladiator: 'Warrior', Summoner: 'Wizard' };
  const BASE_CLASSES = ['Monk', 'Priest', 'Rogue', 'Warrior', 'Wizard'];
  const ADVANCED_CLASSES = Object.keys(ADVANCED_TO_BASE);
  const ALL_CLASSES = [...BASE_CLASSES, ...ADVANCED_CLASSES];

  const CATEGORY_ORDER = ['Class', 'Quest', 'Daily Quest', 'Religious', 'Political', 'Guild', 'College', 'Arena', 'Pet', 'Event', 'Other'];
  const SUBCLASS_GROUP = 'Subbing';

  const STATUS = {
    acquired: { label: 'Acquired' },
    available: { label: 'Available' },
    locked: { label: 'Locked' },
    otherClass: { label: 'Other class' },
    unobtainable: { label: 'Unobtainable' },
  };

  const TABS = [
    { id: 'relevant', label: 'Acquired + available', test: s => s === 'acquired' || s === 'available' },
    { id: 'acquired', label: 'Acquired', test: s => s === 'acquired' },
    { id: 'available', label: 'Can acquire', test: s => s === 'available' },
    { id: 'unavailable', label: 'Unavailable', test: s => s === 'locked' || s === 'otherClass' || s === 'unobtainable' },
    { id: 'all', label: 'Everything', test: () => true },
  ];

  /* Rules the CSV can't express. Each returns a lock reason, or null if the mark is still available. */
  const LEVEL_LOCKED_MARKS = [
    'Loved by Mileth Mundanes',
    'Completed Ciad Quest',
    'Completed Tiota Quest',
    'Completed Treas Quest',
    'Slew Terror of the Crypt',
    'Slew Terror of the Garden',
    'Slew Terror of the Alley',
  ];
  const SUBCLASS_MARKS = BASE_CLASSES.flatMap(c => [`Attempting ${c} Dedication`, `${c} Dedication`]);
  const CUSTOM_RULES = [
    { marks: LEVEL_LOCKED_MARKS, check: ctx => ctx.isMaster && 'Level-locked quest, and this Aisling has already mastered' },
    { marks: SUBCLASS_MARKS, check: ctx => ctx.isMaster && 'Already mastered, so cannot subclass' },
    { marks: ['Great Soldier of the Goblin War'], check: ctx => ctx.player.advanced && 'Not available to Medenian classes' },
  ];

  const el = id => document.getElementById(id);
  const dom = {
    form: el('lmc-form'), name: el('lmc-name'), recent: el('lmc-recent'), refresh: el('lmc-refresh'), status: el('lmc-status'),
    player: el('lmc-player'), playerName: el('lmc-player-name'), playerMeta: el('lmc-player-meta'),
    classText: el('lmc-class'), classOverride: el('lmc-class-override'), classNote: el('lmc-class-note'),
    bar: el('lmc-bar'), nAcquired: el('lmc-n-acquired'), nRemaining: el('lmc-n-remaining'),
    nUnavailable: el('lmc-n-unavailable'), nPercent: el('lmc-n-percent'),
    search: el('lmc-search'), tabs: el('lmc-tabs'), chips: el('lmc-chips'), list: el('lmc-list'), shown: el('lmc-shown'),
    collapse: el('lmc-collapse'), copy: el('lmc-copy'), clear: el('lmc-clear'), tip: el('lmc-tip'),
    unmatched: el('lmc-unmatched'), unmatchedN: el('lmc-unmatched-n'), unmatchedList: el('lmc-unmatched-list'),
  };

  const state = {
    marks: [],
    markById: new Map(),
    markByText: new Map(),
    index: null,
    current: null,       // { name, key, api, manual:Set, classOverride }
    computed: null,      // result of analyze()
    filters: { tab: 'relevant', category: '', search: '' },
    collapsed: new Set(),
    loadToken: 0,
  };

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

  function saveCurrent() {
    const cur = state.current;
    if (!cur) return;
    const store = readStore();
    store.last = cur.name;
    store.recent = [cur.name, ...store.recent.filter(n => n.toLowerCase() !== cur.key)].slice(0, MAX_RECENT);
    if (cur.manual.size || cur.classOverride) store.aislings[cur.key] = { manual: [...cur.manual], classOverride: cur.classOverride };
    else delete store.aislings[cur.key];
    writeStore(store);
    renderRecent(store.recent);
  }

  function renderRecent(recent) {
    dom.recent.innerHTML = recent.map(n => `<option value="${esc(n)}"></option>`).join('');
  }

  /* ---------- mark data ---------- */

  function splitList(value) {
    return (value || '').split(',').map(s => s.trim()).filter(Boolean);
  }

  function prepareMark(row, id) {
    const subcategories = splitList(row.subcategories);
    const classExclusive = row.classExclusive === 'Yes';
    const obtainable = row.obtainable === 'Yes' ? 'yes' : row.obtainable === 'No' ? 'no' : 'maybe';
    return {
      id,
      text: row.text,
      category: row.category || 'Other',
      subcategories,
      uniqueGroup: row.uniqueGroup || '',
      classExclusive,
      classes: classExclusive ? subcategories.filter(c => ALL_CLASSES.includes(c)) : [],
      medenianOnly: classExclusive && subcategories.includes('Medenian'),
      pureOnly: classExclusive && subcategories.includes('Pure'),
      isPublic: row.public === 'Yes',
      countsUp: row.countsUp || 'No',
      obtainable,
      color: (row.color || 'White').toLowerCase(),
      icon: row.icon || '',
      description: row.description || '',
      example: row.aisling || '',
    };
  }

  async function loadMarks() {
    const response = await fetch(CSV_URL);
    if (!response.ok) throw new Error(`CSV returned ${response.status}`);
    const rows = Papa.parse(await response.text(), { header: true, skipEmptyLines: true }).data;
    state.marks = rows.filter(r => r.text).map(prepareMark);
    state.markById = new Map(state.marks.map(m => [m.id, m]));
    state.markByText = new Map(state.marks.map(m => [m.text, m]));
    state.index = LegendMatcher.buildIndex(state.marks);
    warnAboutMissingRuleMarks();
  }

  function warnAboutMissingRuleMarks() {
    const known = new Set(state.marks.map(m => m.text));
    CUSTOM_RULES.forEach(rule => rule.marks.forEach(text => {
      if (!known.has(text)) console.warn(`Legend checklist: custom rule references unknown mark "${text}"`);
    }));
    if (!known.has('Master')) console.warn('Legend checklist: no "Master" mark in the data; mastery rules will only use the API flag');
  }

  /* ---------- API ---------- */

  async function fetchAisling(name) {
    const response = await fetch(API_BASE + encodeURIComponent(name));
    if (!response.ok) {
      const error = new Error(`API returned ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  /* ---------- analysis ---------- */

  function topKeys(scores) {
    const entries = Object.entries(scores);
    if (!entries.length) return [];
    const max = Math.max(...entries.map(e => e[1]));
    return entries.filter(e => e[1] === max).map(e => e[0]);
  }

  const baseOf = cls => ADVANCED_TO_BASE[cls] || cls;
  const classSet = cls => new Set([cls, baseOf(cls)]);

  /* The API's class_name can be "Master Priest", plain "Master" or "Peasant"; only real classes are useful */
  function parseApiClass(className) {
    const name = (className || '').replace(/^Master /, '').trim();
    return ALL_CLASSES.includes(name) ? name : '';
  }

  /* Works out which class(es) the Aisling has from the class-exclusive marks they hold.
     A "<Class> Dedication" mark means they subclassed out of that class ("former"), and can't get any
     more of its marks, even though they may hold some. Otherwise this collects every class with
     evidence ("held") rather than picking one, and only labels a primary class for display: an
     advanced-class mark ("Learned Archer AB40...") is decisive, otherwise the API's class breaks ties.
     Marks for any held class are treated as available, so nothing is wrongly ruled out. */
  function resolveClass(acquiredMarks, apiClassName, override) {
    if (override) {
      return {
        label: override, also: [], classes: classSet(override), advanced: ADVANCED_TO_BASE[override] ? override : null,
        source: 'manual', evidence: [], former: new Set(),
      };
    }

    const advScores = {};
    const strong = {};   // base class -> marks that only one base class can have
    const weak = {};     // base class -> share of marks several base classes can have
    const evidence = [];
    const former = new Set(acquiredMarks
      .filter(mark => mark.uniqueGroup === SUBCLASS_GROUP)
      .flatMap(mark => mark.classes.map(baseOf)));
    acquiredMarks.forEach(mark => {
      if (!mark.classes.length || mark.uniqueGroup === SUBCLASS_GROUP) return;
      const bases = [...new Set(mark.classes.map(baseOf))];
      /* a mark the former class could have earned says nothing about the current one */
      if (bases.some(b => former.has(b))) return;
      evidence.push(mark.text);
      mark.classes.filter(c => ADVANCED_TO_BASE[c]).forEach(c => { advScores[c] = (advScores[c] || 0) + 1; });
      if (bases.length === 1) strong[bases[0]] = (strong[bases[0]] || 0) + 1;
      else bases.forEach(b => { weak[b] = (weak[b] || 0) + 1 / bases.length; });
    });

    const held = new Set(Object.keys(strong).length ? Object.keys(strong) : topKeys(weak));
    const apiClass = parseApiClass(apiClassName);

    const advTop = topKeys(advScores);
    let primary = '';
    let source = 'none';
    if (advTop.length === 1) {
      primary = advTop[0];
      source = 'marks';
    } else if (apiClass && (!held.size || held.has(baseOf(apiClass)))) {
      primary = apiClass;
      source = held.size ? 'marks+api' : 'api';
    } else if (held.size) {
      const ranked = Object.keys(strong).length ? topKeys(strong) : [...held];
      primary = ranked.join(' / ');
      source = 'marks';
    }

    const classes = new Set(held);
    if (apiClass) classSet(apiClass).forEach(c => classes.add(c));
    if (ADVANCED_TO_BASE[primary]) classSet(primary).forEach(c => classes.add(c));
    const advancedKnown = !!ADVANCED_TO_BASE[primary] || !!apiClass;
    if (!advancedKnown) {
      /* Only base classes are known and nothing says whether they are Medenian, so don't rule out advanced marks */
      ADVANCED_CLASSES.filter(c => held.has(ADVANCED_TO_BASE[c])).forEach(c => classes.add(c));
    }

    former.forEach(b => [...classes].filter(c => baseOf(c) === b).forEach(c => classes.delete(c)));

    const primaryBase = baseOf(primary);
    return {
      label: primary,
      also: [...held].filter(c => c !== primaryBase).sort(),
      classes,
      advanced: ADVANCED_TO_BASE[primary] || null,
      source,
      evidence,
      former,
      ambiguous: primary.includes(' / '),
      apiConflict: apiClass && held.size && !held.has(baseOf(apiClass)) && !former.has(baseOf(apiClass)) ? apiClass : '',
    };
  }

  function allowedForClass(mark, player) {
    if (!mark.classExclusive || !player.classes.size) return true;
    if (!mark.classes.length) return mark.medenianOnly ? [...player.classes].some(c => ADVANCED_TO_BASE[c]) : true;
    return mark.classes.some(c => player.classes.has(c));
  }

  /* Computes, for the current Aisling, every mark's status and the summary numbers. */
  function analyze() {
    const cur = state.current;
    const acquiredInfo = new Map(); // mark.id -> { source, legends }
    if (cur && cur.api) {
      const { matched } = LegendMatcher.matchLegends(cur.api.legends, state.index);
      matched.forEach((legends, text) => {
        const mark = state.markByText.get(text);
        if (mark) acquiredInfo.set(mark.id, { source: 'api', legends });
      });
    }
    if (cur) {
      cur.manual.forEach(text => {
        const mark = state.markByText.get(text);
        if (mark && !acquiredInfo.has(mark.id)) acquiredInfo.set(mark.id, { source: 'manual', legends: [] });
      });
    }

    const acquiredMarks = [...acquiredInfo.keys()].map(id => state.markById.get(id));
    const apiPlayer = cur && cur.api && cur.api.player;
    const player = resolveClass(acquiredMarks, apiPlayer && apiPlayer.class_name, cur && cur.classOverride);

    const acquiredTexts = new Set(acquiredMarks.map(m => m.text));
    const groupOccupants = new Map(); // group -> acquired marks
    acquiredMarks.forEach(m => {
      if (!m.uniqueGroup) return;
      if (!groupOccupants.has(m.uniqueGroup)) groupOccupants.set(m.uniqueGroup, []);
      groupOccupants.get(m.uniqueGroup).push(m);
    });

    const ctx = {
      player,
      isMaster: acquiredTexts.has('Master') || !!(apiPlayer && apiPlayer.is_master),
    };
    const rulesByMark = new Map();
    CUSTOM_RULES.forEach(rule => rule.marks.forEach(text => rulesByMark.set(text, rule)));

    const infos = new Map();
    const countedGroups = new Set();
    const groupMembers = new Map();
    state.marks.forEach(m => {
      if (!m.uniqueGroup) return;
      if (!groupMembers.has(m.uniqueGroup)) groupMembers.set(m.uniqueGroup, []);
      groupMembers.get(m.uniqueGroup).push(m);
    });

    state.marks.forEach(mark => {
      const have = acquiredInfo.get(mark.id);
      const info = { status: 'available', reason: '', source: have ? have.source : '', legends: have ? have.legends : [], counted: false };
      if (have) {
        info.status = 'acquired';
        info.counted = true;
      } else if (mark.obtainable === 'no') {
        info.status = 'unobtainable';
        info.reason = 'This mark can no longer be obtained';
      } else if (!allowedForClass(mark, player)) {
        info.status = 'otherClass';
        const subbed = mark.classes.map(baseOf).find(c => player.former.has(c));
        const why = subbed ? `; this Aisling subclassed out of ${subbed}` : player.label ? `; this Aisling is ${player.label}` : '';
        info.reason = `Only for ${mark.classes.join(' / ') || 'Medenian classes'}${why}`;
      } else {
        const occupants = (groupOccupants.get(mark.uniqueGroup) || []).filter(m => m.id !== mark.id);
        const rule = rulesByMark.get(mark.text);
        const ruleReason = rule && rule.check(ctx);
        if (occupants.length) {
          info.status = 'locked';
          info.reason = `"${occupants[0].text}" was already obtained (only one mark from the "${mark.uniqueGroup}" group can be held)`;
        } else if (ruleReason) {
          info.status = 'locked';
          info.reason = ruleReason;
        }
      }
      infos.set(mark.id, info);
    });

    /* "Can still be acquired" counts one mark per untaken exclusive group, since getting one locks the rest */
    state.marks.forEach(mark => {
      const info = infos.get(mark.id);
      if (info.status !== 'available') return;
      if (!mark.uniqueGroup) { info.counted = true; return; }
      if (!countedGroups.has(mark.uniqueGroup)) {
        countedGroups.add(mark.uniqueGroup);
        info.counted = true;
      } else {
        info.groupAlternative = true;
      }
    });

    const totals = { acquired: 0, remaining: 0, unavailable: 0 };
    const byCategory = new Map();
    state.marks.forEach(mark => {
      const info = infos.get(mark.id);
      if (!byCategory.has(mark.category)) byCategory.set(mark.category, { acquired: 0, remaining: 0, total: 0 });
      const cat = byCategory.get(mark.category);
      if (info.status === 'acquired') { totals.acquired++; cat.acquired++; }
      else if (info.status === 'available') { if (info.counted) { totals.remaining++; cat.remaining++; } }
      else totals.unavailable++;
    });
    byCategory.forEach(cat => { cat.total = cat.acquired + cat.remaining; });

    return { infos, player, totals, byCategory, groupMembers, groupOccupants };
  }

  /* ---------- rendering ---------- */

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function markNameHtml(mark) {
    return esc(mark.text).replace(/&lt;([^&]+?)&gt;/g, '<span class="ph">&lt;$1&gt;</span>');
  }

  function categoryRank(category) {
    const i = CATEGORY_ORDER.indexOf(category);
    return i === -1 ? CATEGORY_ORDER.length : i;
  }

  function matchesSearch(mark, term) {
    if (!term) return true;
    return [mark.text, mark.category, mark.subcategories.join(' '), mark.uniqueGroup, mark.description, mark.classes.join(' ')]
      .some(v => v && v.toLowerCase().includes(term));
  }

  function visibleMarks() {
    const { infos } = state.computed;
    const tab = TABS.find(t => t.id === state.filters.tab);
    const term = state.filters.search.trim().toLowerCase();
    return state.marks.filter(mark =>
      tab.test(infos.get(mark.id).status) &&
      (!state.filters.category || mark.category === state.filters.category) &&
      matchesSearch(mark, term));
  }

  function renderSummary() {
    const { totals, player } = state.computed;
    const total = totals.acquired + totals.remaining;
    dom.nAcquired.textContent = totals.acquired;
    dom.nRemaining.textContent = totals.remaining;
    dom.nUnavailable.textContent = totals.unavailable;
    const percent = total ? Math.round((totals.acquired / total) * 100) : 0;
    dom.nPercent.textContent = `${percent}%`;
    dom.bar.style.width = `${percent}%`;

    const cur = state.current;
    dom.player.hidden = !cur;
    dom.refresh.disabled = !cur;
    dom.clear.disabled = !cur || !cur.manual.size;
    if (!cur) return;

    const api = cur.api && cur.api.player;
    dom.playerName.textContent = cur.name;
    dom.playerMeta.textContent = api
      ? [api.title, api.is_master ? 'Master' : '', api.guild_name ? `${api.guild_name}${api.guild_rank ? ` (${api.guild_rank})` : ''}` : ''].filter(Boolean).join(' · ')
      : '';

    let classHtml;
    if (player.label) {
      const base = ADVANCED_TO_BASE[player.label];
      classHtml = `${esc(player.label)}${base ? ` <small>(${esc(base)} path)</small>` : ''}${player.ambiguous ? ' <small>(unclear)</small>' : ''}`;
      if (player.former.size) classHtml += ` <small>· subclassed from ${esc([...player.former].join(', '))}</small>`;
      if (player.also.length) classHtml += ` <small>· also has ${esc(player.also.join(', '))} marks</small>`;
    } else {
      classHtml = 'Unknown <small>(no class-exclusive marks found)</small>';
    }
    dom.classText.innerHTML = `Class: ${classHtml}`;
    dom.classText.title = player.evidence.length ? `Based on: ${player.evidence.join(', ')}` : '';

    const notes = {
      manual: 'Class set manually.',
      marks: `Detected from ${player.evidence.length} class-exclusive mark${player.evidence.length === 1 ? '' : 's'}.`,
      'marks+api': `Detected from ${player.evidence.length} class-exclusive mark${player.evidence.length === 1 ? '' : 's'}, refined using the API.`,
      api: 'No class-exclusive marks yet, so using the class reported by the API.',
      none: 'Class-exclusive marks are shown for every class until one can be detected. You can also set it manually.',
    };
    let note = notes[player.source] || '';
    if (player.apiConflict) note += ` The API reports ${player.apiConflict}, which doesn't match these marks.`;
    if (cur.api && cur.api.player && cur.api.player.last_sense_update) {
      note += ` Legend data last updated ${formatDate(cur.api.player.last_sense_update)}.`;
    }
    dom.classNote.textContent = note.trim();
    dom.classOverride.value = cur.classOverride || '';
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (isNaN(date)) return 'at an unknown time';
    const days = Math.floor((Date.now() - date) / 86400000);
    const ago = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    return `${date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })} (${ago})`;
  }

  function renderFilters() {
    const { infos, byCategory } = state.computed;
    const counts = {};
    TABS.forEach(t => { counts[t.id] = 0; });
    state.marks.forEach(m => {
      const status = infos.get(m.id).status;
      TABS.forEach(t => { if (t.test(status)) counts[t.id]++; });
    });
    dom.tabs.innerHTML = TABS.map(t =>
      `<button type="button" class="lmc-tab ${state.filters.tab === t.id ? 'active' : ''}" data-tab="${t.id}" role="tab">${esc(t.label)}<span class="n">${counts[t.id]}</span></button>`
    ).join('');

    const categories = [...byCategory.keys()].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));
    const chip = (value, label, count) =>
      `<button type="button" class="lmc-chip ${state.filters.category === value ? 'active' : ''}" data-category="${esc(value)}">${esc(label)}<span class="n">${count}</span></button>`;
    dom.chips.innerHTML = chip('', 'All categories', '') +
      categories.map(c => {
        const cat = byCategory.get(c);
        return chip(c, c, `${cat.acquired}/${cat.total}`);
      }).join('');
  }

  function badgesFor(mark, info) {
    const badges = [];
    if (mark.subcategories.length && !mark.classes.length) badges.push(`<span class="lmc-badge sub">${esc(mark.subcategories.join(', '))}</span>`);
    if (mark.uniqueGroup) badges.push(`<span class="lmc-badge group" title="Only one mark from this group can be held">${esc(mark.uniqueGroup)}</span>`);
    if (mark.classExclusive) badges.push(`<span class="lmc-badge class" title="Class exclusive">${esc(mark.classes.join(' / ') || 'Medenian')}${mark.pureOnly ? ' (pure)' : ''}</span>`);
    if (!mark.isPublic) badges.push('<span class="lmc-badge private" title="Not shown on the public legend, so it can\'t be detected automatically">Private</span>');
    badges.push(`<span class="lmc-badge status-${info.status}">${STATUS[info.status].label}</span>`);
    return badges.join('');
  }

  function renderList() {
    const marks = visibleMarks();
    dom.shown.textContent = marks.length;
    if (!marks.length) {
      dom.list.innerHTML = '<div class="lmc-empty">No legend marks match these filters</div>';
      return;
    }
    const { infos } = state.computed;
    const canTick = !!state.current;
    const byCategory = new Map();
    marks.forEach(m => {
      if (!byCategory.has(m.category)) byCategory.set(m.category, []);
      byCategory.get(m.category).push(m);
    });
    const categories = [...byCategory.keys()].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));

    dom.list.innerHTML = categories.map(category => {
      const rows = byCategory.get(category).sort((a, b) =>
        a.subcategories.join().localeCompare(b.subcategories.join()) || a.text.localeCompare(b.text));
      const acquired = rows.filter(m => infos.get(m.id).status === 'acquired').length;
      const open = state.collapsed.has(category) ? '' : 'open';
      return `<details class="lmc-cat" data-category="${esc(category)}" ${open}>
        <summary>${esc(category)}<span class="lmc-cat-count">${acquired} / ${rows.length} shown</span></summary>
        ${rows.map(mark => {
          const info = infos.get(mark.id);
          const fromApi = info.source === 'api';
          const checked = info.status === 'acquired';
          const disabled = !canTick || fromApi;
          const title = !canTick ? 'Load an Aisling to tick marks' : fromApi ? 'Found on the Aisling\'s legend' : 'Tick if you have this mark';
          return `<div class="lmc-mark ${info.status}" data-id="${mark.id}" tabindex="0">
            <input type="checkbox" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} title="${esc(title)}" aria-label="Have: ${esc(mark.text)}">
            <span class="lmc-mark-name lmc-color-${esc(mark.color)}">${markNameHtml(mark)}</span>
            <span class="lmc-badges">${badgesFor(mark, info)}</span>
          </div>`;
        }).join('')}
      </details>`;
    }).join('');
  }

  function renderUnmatched() {
    const cur = state.current;
    const legends = cur && cur.api ? cur.api.legends : [];
    const { unmatched } = legends.length ? LegendMatcher.matchLegends(legends, state.index) : { unmatched: [] };
    dom.unmatched.hidden = !unmatched.length;
    dom.unmatchedN.textContent = unmatched.length;
    dom.unmatchedList.innerHTML = unmatched.map(t => `<li>${esc(t)}</li>`).join('');
  }

  function renderAll() {
    state.computed = analyze();
    renderSummary();
    renderFilters();
    renderList();
    renderUnmatched();
  }

  /* ---------- tooltip ---------- */

  function tooltipHtml(mark) {
    const { infos, groupMembers, groupOccupants, player } = state.computed;
    const info = infos.get(mark.id);
    const rows = [];
    const add = (k, v) => { if (v) rows.push(`<dt>${k}</dt><dd>${v}</dd>`); };

    add('Category', esc([mark.category, ...(mark.classes.length ? [] : mark.subcategories)].join(' › ')));
    if (mark.classExclusive) {
      add('Class', esc(mark.classes.join(' / ') || 'Medenian classes') + (mark.pureOnly ? ' (pure only)' : ''));
    }
    if (mark.uniqueGroup) {
      const members = (groupMembers.get(mark.uniqueGroup) || []).filter(m => m.id !== mark.id && m.obtainable !== 'no');
      const held = new Set((groupOccupants.get(mark.uniqueGroup) || []).map(m => m.id));
      const shown = members.slice(0, 8).map(m => `<span class="${held.has(m.id) ? 'have' : 'miss'}">${esc(m.text)}</span>`);
      add('Exclusive group', `${esc(mark.uniqueGroup)}. Only one can be held.` +
        (shown.length ? `<br>Others: ${shown.join(', ')}${members.length > shown.length ? `, +${members.length - shown.length} more` : ''}` : ''));
    }
    add('Counts up', mark.countsUp !== 'No' ? esc(mark.countsUp) : '');
    add('Visibility', mark.isPublic ? '' : 'Private. Not on the public legend, so tick it manually.');
    if (mark.obtainable === 'maybe') add('Obtainable', 'Unconfirmed');
    if (info.legends.length) add('Your legend', info.legends.slice(0, 3).map(esc).join('<br>'));
    add('Example', esc(mark.example));

    let statusLine = STATUS[info.status].label;
    if (info.status === 'acquired') statusLine += info.source === 'manual' ? ' (ticked manually)' : ' (found on legend)';
    if (info.status === 'available' && info.groupAlternative) statusLine += ' (alternative in an exclusive group)';
    if (info.reason) statusLine += `: ${esc(info.reason)}`;

    return `<h4 class="lmc-color-${esc(mark.color)}">${markNameHtml(mark)}</h4>
      <div class="status ${info.status}">${statusLine}</div>
      ${mark.description ? `<div class="desc">${esc(mark.description)}</div>` : ''}
      <dl>${rows.join('')}</dl>`;
  }

  function positionTip(row) {
    const rect = row.getBoundingClientRect();
    const tip = dom.tip;
    const margin = 10;
    const tipRect = tip.getBoundingClientRect();
    let left = Math.min(rect.left + 40, window.innerWidth - tipRect.width - margin);
    left = Math.max(margin, left);
    let top = rect.bottom + 6;
    if (top + tipRect.height > window.innerHeight - margin) top = rect.top - tipRect.height - 6;
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(margin, top)}px`;
  }

  function showTip(row) {
    const mark = state.markById.get(Number(row.dataset.id));
    if (!mark || !state.computed) return;
    dom.tip.innerHTML = tooltipHtml(mark);
    dom.tip.classList.add('show');
    positionTip(row);
  }

  function hideTip() {
    dom.tip.classList.remove('show');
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
    state.current = { name, key, api: null, manual: new Set(saved.manual || []), classOverride: saved.classOverride || '' };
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
      dom.name.value = canonical;
      renderAll();
      const { matched, unmatched } = LegendMatcher.matchLegends(state.current.api.legends, state.index);
      setStatus(`Loaded ${state.current.api.legends.length} legends for ${canonical}: ${matched.size} matched to known marks${unmatched.length ? `, ${unmatched.length} not recognized` : ''}.`);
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

  function toggleManual(markId, checked) {
    const mark = state.markById.get(markId);
    if (!mark || !state.current) return;
    if (checked) state.current.manual.add(mark.text);
    else state.current.manual.delete(mark.text);
    saveCurrent();
    renderAll();
  }

  function copyVisible() {
    const { infos } = state.computed;
    const marks = visibleMarks();
    const lines = [`${state.current ? state.current.name : 'Legend marks'} - ${TABS.find(t => t.id === state.filters.tab).label}`];
    let lastCategory = '';
    marks.sort((a, b) => categoryRank(a.category) - categoryRank(b.category) || a.category.localeCompare(b.category) || a.text.localeCompare(b.text))
      .forEach(m => {
        if (m.category !== lastCategory) { lines.push('', `[${m.category}]`); lastCategory = m.category; }
        lines.push(`${infos.get(m.id).status === 'acquired' ? '[x]' : '[ ]'} ${m.text}`);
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

    dom.classOverride.addEventListener('change', () => {
      if (!state.current) return;
      state.current.classOverride = dom.classOverride.value;
      saveCurrent();
      renderAll();
    });

    dom.search.addEventListener('input', () => {
      state.filters.search = dom.search.value;
      renderList();
    });
    dom.tabs.addEventListener('click', e => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      state.filters.tab = btn.dataset.tab;
      renderFilters();
      renderList();
    });
    dom.chips.addEventListener('click', e => {
      const btn = e.target.closest('[data-category]');
      if (!btn) return;
      state.filters.category = btn.dataset.category;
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
    });
    dom.copy.addEventListener('click', copyVisible);
    dom.clear.addEventListener('click', () => {
      if (!state.current || !confirm(`Clear all marks you've ticked by hand for ${state.current.name}? Marks found on their legend stay.`)) return;
      state.current.manual.clear();
      saveCurrent();
      renderAll();
    });

    /* <details> toggle doesn't bubble, so listen in the capture phase to remember collapsed categories */
    dom.list.addEventListener('toggle', e => {
      const cat = e.target.dataset && e.target.dataset.category;
      if (!cat) return;
      if (e.target.open) state.collapsed.delete(cat); else state.collapsed.add(cat);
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
      if (row) showTip(row);
    });
    window.addEventListener('scroll', hideTip, { passive: true });
  }

  /* ---------- startup ---------- */

  function populateClassOverride() {
    dom.classOverride.innerHTML = '<option value="">Auto-detect</option>' +
      ALL_CLASSES.map(c => `<option value="${c}">${c}</option>`).join('');
  }

  async function init() {
    populateClassOverride();
    bindEvents();
    const store = readStore();
    renderRecent(store.recent);
    try {
      await loadMarks();
    } catch (error) {
      console.error('Error loading legend marks:', error);
      dom.list.innerHTML = '<div class="lmc-empty">Error loading legend marks. Please try refreshing the page.</div>';
      return;
    }
    state.current = null;
    renderAll();

    let initial = '';
    try { initial = new URLSearchParams(window.location.search).get('aisling') || ''; } catch (e) { /* ignore */ }
    initial = initial || store.last;
    if (initial) loadAisling(initial);
    else setStatus('Enter an Aisling name to get started.');
  }

  init();
})();
