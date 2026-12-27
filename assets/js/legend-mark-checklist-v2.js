(function() {
  'use strict';

  const API_BASE = 'https://test-cloudflare-worker.dylanlan.workers.dev/aisling/';
  const CSV_URL = '/assets/csv/all-mark-data.csv';
  const STORAGE_KEY = 'legendChecklistV2';
  const MAX_RECENT = 10;
  /* The legend last seen for each Aisling, to say what's new. It's only a cache of the API, so it isn't backed up. */
  const SEEN_KEY = 'legendChecklistSeen';
  const MAX_SEEN = 20;
  const VIEW_KEY = 'legendChecklistView'; // filters and collapsed categories, not backed up
  const INTRO_KEY = 'legendChecklistVisited'; // after a first visit, the introduction stays folded
  const LEGEND_LIMIT = 255; // past this, the game hides other marks at random

  const ADVANCED_TO_BASE = { Druid: 'Monk', Bard: 'Priest', Archer: 'Rogue', Gladiator: 'Warrior', Summoner: 'Wizard' };
  const BASE_CLASSES = ['Monk', 'Priest', 'Rogue', 'Warrior', 'Wizard'];
  const ADVANCED_CLASSES = Object.keys(ADVANCED_TO_BASE);
  const ALL_CLASSES = [...BASE_CLASSES, ...ADVANCED_CLASSES];

  const CATEGORY_ORDER = ['Class', 'Quest', 'Daily Quest', 'Religious', 'Political', 'Guild', 'College', 'Arena', 'Pet', 'Event', 'Other'];
  const SUBCLASS_GROUP = 'Subbing';
  /* What players call a subclassed Aisling: SUB_NAMES[subbed from][subbed into] */
  const SUB_NAMES = {
    Warrior: { Monk: 'Wonk', Priest: 'War/Priest', Wizard: 'War/Wiz', Rogue: 'War/Rogue' },
    Monk: { Warrior: 'Morrior', Priest: 'Miest', Wizard: 'Miz', Rogue: 'Mogue' },
    Wizard: { Warrior: 'Wiz/War', Monk: 'Wink', Priest: 'Wiest', Rogue: 'Wigue' },
    Rogue: { Warrior: 'Rogue/War', Monk: 'Ronk', Priest: 'Riest', Wizard: 'Riz' },
    Priest: { Warrior: 'Paladin', Wizard: 'Priz', Rogue: 'Progue', Monk: 'Pronk' },
  };
  const PHASES = { before: 'Before subclassing', after: 'After subclassing' };

  const STATUS = {
    acquired: { label: 'Acquired' },
    available: { label: 'Available' },
    locked: { label: 'Locked' },
    otherClass: { label: 'Other class' },
    unobtainable: { label: 'Unobtainable' },
  };

  const TABS = [
    { id: 'relevant', label: 'Acquired + available', hint: 'Marks you have, plus those you can still get', test: s => s === 'acquired' || s === 'available' },
    { id: 'acquired', label: 'Acquired', hint: 'Only marks you have', test: s => s === 'acquired' },
    { id: 'available', label: 'Available', hint: 'Only marks you can still get', test: s => s === 'available' },
    { id: 'wishlist', label: 'Wishlist', hint: 'Marks you have starred as ones you\'re aiming for', test: (s, info) => info.wished },
    { id: 'missable', label: 'Before it\'s too late', hint: 'Marks you can still get, but would lose by mastering, subclassing or advancing', test: (s, info) => info.risks.length > 0 },
    { id: 'unavailable', more: true, label: 'Unavailable', hint: 'Marks ruled out by class, another mark, or no longer offered', test: s => s === 'locked' || s === 'otherClass' || s === 'unobtainable' },
    { id: 'all', more: true, label: 'Everything', hint: 'Every mark you aren\'t ignoring, whatever its status', test: () => true },
    { id: 'ignored', label: 'Ignored', hint: 'Marks you are ignoring, so you can bring them back', test: () => false },
  ];
  const VISIBILITY = [
    { id: 'public', label: 'Public', test: mark => mark.isPublic },
    { id: 'private', label: 'Private', test: mark => !mark.isPublic },
    { id: 'all', label: 'Public + private', test: () => true },
  ];
  const GUIDES = [
    { id: '', label: 'All', test: () => true },
    { id: 'with', label: 'Has a guide', test: mark => hasGuide(mark) },
    { id: 'without', label: 'No guide', test: mark => !hasGuide(mark) },
  ];
  /* An ignored mark is left out of every tab but Ignored */
  const inTab = (tab, info) => info.ignored ? tab.id === 'ignored' : tab.test(info.status, info);
  /* A mark can be on a legend more than once (e.g. with different dates), and each copy counts */
  const copies = info => info.status === 'acquired' ? Math.max(1, info.legends.length) : 1;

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
    { marks: ['Great Soldier of the Goblin War'], check: ctx => !ctx.planning && ctx.player.advanced && 'Not available to Medenian classes' },
  ];

  const el = id => document.getElementById(id);
  const dom = {
    form: el('lmc-form'), name: el('lmc-name'), recent: el('lmc-recent'), refresh: el('lmc-refresh'), status: el('lmc-status'),
    player: el('lmc-player'), playerName: el('lmc-player-name'), playerMeta: el('lmc-player-meta'),
    classText: el('lmc-class'), classOverride: el('lmc-class-override'), classNote: el('lmc-class-note'),
    subclass: el('lmc-subclass'), planNote: el('lmc-plan-note'), newPlan: el('lmc-new'),
    phaseRow: el('lmc-phase-row'), phases: el('lmc-phases'),
    guides: el('lmc-guides'), how: el('lmc-how'),
    subclassField: el('lmc-subclass-field'), subclassLabel: el('lmc-subclass-label'), warning: el('lmc-warning'),
    bar: el('lmc-bar'), nAcquired: el('lmc-n-acquired'), nRemaining: el('lmc-n-remaining'),
    nUnavailable: el('lmc-n-unavailable'), nPercent: el('lmc-n-percent'),
    search: el('lmc-search'), tabs: el('lmc-tabs'), chips: el('lmc-chips'), visibility: el('lmc-visibility'), list: el('lmc-list'), shown: el('lmc-shown'),
    collapse: el('lmc-collapse'), copy: el('lmc-copy'), clear: el('lmc-clear'), tip: el('lmc-tip'),
    nSlots: el('lmc-n-slots'), slotsLabel: el('lmc-slots-label'),
    statIgnored: el('lmc-stat-ignored'), nIgnored: el('lmc-n-ignored'),
    ignoredBar: el('lmc-ignored-bar'), unignoreAll: el('lmc-unignore-all'),
    filterSummary: el('lmc-filter-summary'), bulk: el('lmc-bulk'),
    wish: el('lmc-wish'), mode: el('lmc-mode'), modeName: el('lmc-mode-name'), modeText: el('lmc-mode-text'), backToPlan: el('lmc-back'),
    exportBtn: el('lmc-export'), importBtn: el('lmc-import'), importFile: el('lmc-import-file'),
    dialog: el('lmc-dialog'), dialogText: el('lmc-dialog-text'), dialogButtons: el('lmc-dialog-buttons'),
    news: el('lmc-news'), newsTitle: el('lmc-news-title'), newsList: el('lmc-news-list'), newsDone: el('lmc-news-done'),
    toast: el('lmc-toast'), toastText: el('lmc-toast-text'), undo: el('lmc-undo'),
    unmatched: el('lmc-unmatched'), unmatchedTitle: el('lmc-unmatched-title'), unmatchedList: el('lmc-unmatched-list'),
  };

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

  function renderRecent(recent) {
    dom.recent.innerHTML = recent.map(n => `<option value="${esc(n)}"></option>`).join('');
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

  function saveView() {
    const { tab, visibility, category, guide } = state.filters;
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ tab, visibility, category, guide, collapsed: [...state.collapsed] })); } catch (e) { /* ignore */ }
  }

  /* Needs the marks loaded, to drop a saved category that no longer exists */
  function restoreView() {
    let view = null;
    try { view = JSON.parse(localStorage.getItem(VIEW_KEY)); } catch (e) { /* unavailable or corrupt: use the defaults */ }
    if (!view) return;
    const categories = new Set(state.marks.map(m => m.category));
    if (TABS.some(t => t.id === view.tab)) state.filters.tab = view.tab;
    if (VISIBILITY.some(v => v.id === view.visibility)) state.filters.visibility = view.visibility;
    if (categories.has(view.category)) state.filters.category = view.category;
    if (GUIDES.some(g => g.id === view.guide)) state.filters.guide = view.guide;
    if (Array.isArray(view.collapsed)) state.collapsed = new Set(view.collapsed.filter(c => categories.has(c)));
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
      obtainable,
      color: (row.color || 'White').toLowerCase(),
      icon: row.icon || '',
      acquiredFrom: (row.acquiredFrom || '').trim(),
      details: (row.details || '').trim(),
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
  /* a base class and the Medenian class it can later advance to */
  const withAdvanced = base => [base, ...ADVANCED_CLASSES.filter(c => ADVANCED_TO_BASE[c] === base)];

  /* The API's class_name can be "Master Priest", plain "Master" or "Peasant"; only real classes are useful */
  function parseApiClass(className) {
    const name = (className || '').replace(/^Master /, '').trim();
    return ALL_CLASSES.includes(name) ? name : '';
  }

  /* "Attempting <Class> Dedication" is replaced by "<Class> Dedication" a day later, once they commit.
     Only the full mark means they've left the class. */
  const isDedication = mark => mark.uniqueGroup === SUBCLASS_GROUP && !mark.text.startsWith('Attempting ');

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
      .filter(isDedication)
      .flatMap(mark => mark.classes.map(baseOf)));
    acquiredMarks.forEach(mark => {
      if (!mark.classes.length || isDedication(mark)) return;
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
    if (!mark.classExclusive) return true;
    /* current class unknown: rule out only what belongs to a class they've left */
    if (!player.classes.size) return !mark.classes.length || mark.classes.some(c => !player.former.has(baseOf(c)));
    if (!mark.classes.length) return mark.medenianOnly ? [...player.classes].some(c => ADVANCED_TO_BASE[c]) : true;
    return mark.classes.some(c => player.classes.has(c));
  }

  /* ---------- class planning ---------- */

  /* Subclassing is open to an Aisling with a known base class who hasn't mastered or already done it.
     Returns the plan, if any, plus why the choice isn't available. */
  function planSubclass(player, isMaster, wanted, isDraft) {
    const first = baseOf(player.label);
    /* ticking the Dedication mark in a plan is progress along it, not a reason to drop it */
    const done = isDraft && player.former.has(first);
    let blocked = '';
    if (done) blocked = '';
    else if (player.former.size) blocked = `Already subclassed from ${[...player.former].join(', ')}.`;
    else if (isMaster) blocked = 'Masters can\'t subclass.';
    else if (!BASE_CLASSES.includes(player.label)) {
      blocked = ADVANCED_TO_BASE[player.label] ? `A ${player.label} can't subclass.` : 'Pick a class to plan a subclass.';
    }
    const into = baseOf(wanted || '');
    const valid = !blocked && into && into !== first;
    return { blocked, plan: valid ? { from: first, into, done } : null };
  }

  /* Whether a class mark has to be got before the planned subclass, or only after it */
  function phaseOf(mark, plan) {
    if (!plan || !mark.classExclusive) return '';
    if (mark.uniqueGroup === SUBCLASS_GROUP) return 'before';
    const before = mark.classes.includes(plan.from);
    const after = mark.classes.length ? mark.classes.some(c => withAdvanced(plan.into).includes(c)) : mark.medenianOnly;
    return before === after ? '' : before ? 'before' : 'after';
  }

  /* What would put a still-available mark out of reach: a list of { label, text }.
     sub is { from, into } where into is '' until a subclass is planned, or null if subclassing is off the table. */
  function risksFor(mark, player, isMaster, sub) {
    const risks = [];
    const add = (label, text) => risks.push({ label, text });
    /* attempting is only a step towards the Dedication mark, and goes away once subclassed */
    if (mark.uniqueGroup === SUBCLASS_GROUP && !isDedication(mark)) return risks;
    if (!isMaster && LEVEL_LOCKED_MARKS.includes(mark.text)) add('Before mastering', 'Level-locked quest: gone once you master');
    else if (!isMaster && sub && SUBCLASS_MARKS.includes(mark.text)) add('Before mastering', 'Masters can\'t subclass');
    /* a Medenian can't get it, and only a master can advance */
    if (mark.text === 'Great Soldier of the Goblin War' && !player.advanced) add('Before advancing', 'Not available to Medenian classes');
    if (!sub || !mark.classExclusive || mark.uniqueGroup === SUBCLASS_GROUP) return risks;

    if (mark.pureOnly) {
      if (mark.classes.some(c => withAdvanced(sub.from).includes(c))) add('Before subclassing', 'Only for a Pure Aisling: subclassing rules it out');
      return risks;
    }
    /* marks of the class being left that the new one can't get */
    if (!mark.classes.includes(sub.from)) return risks;
    const others = sub.into ? [sub.into] : BASE_CLASSES.filter(c => c !== sub.from);
    const keeps = others.filter(into => mark.classes.some(c => withAdvanced(into).includes(c)));
    if (keeps.length === others.length) return risks;
    add('Before subclassing', keeps.length
      ? `Lost if you subclass, unless into ${keeps.join(' or ')}`
      : `Lost once you subclass from ${sub.from}`);
    return risks;
  }

  /* Works out the class of a loaded Aisling or planned character from the legend and the two dropdowns.
     The first dropdown is the class they started as, the second the class they subclass(ed) into. */
  function classFor(cur, choices, acquiredMarks, apiClassName) {
    const override = choices.classOverride;
    /* a plan's class is whatever was picked; ticking marks off shouldn't change it */
    if (!cur) return { player: resolveClass([], '', override), subbed: false, known: false, into: '', conflict: '' };

    const detected = resolveClass(acquiredMarks, apiClassName, '');
    const subbed = detected.former.size > 0;
    const former = [...detected.former].join(', ');
    let conflict = '';

    if (!subbed) {
      const clash = override ? acquiredMarks.filter(m => m.classes.length && !m.classes.some(c => classSet(override).has(c))) : [];
      if (clash.length) {
        const others = clash.length > 1 ? ` and ${clash.length - 1} other mark${clash.length > 2 ? 's' : ''}` : '';
        conflict = `${override} conflicts with this Aisling's legend: "${clash[0].text}"${others} can't be had by a ${override}.`;
      }
      return { player: override ? resolveClass(acquiredMarks, apiClassName, override) : detected, subbed, known: false, into: '', conflict };
    }

    if (override && !detected.former.has(baseOf(override))) {
      conflict = `${override} conflicts with this Aisling's legend, which shows they subclassed from ${former}.`;
    }
    const known = !!detected.label && !detected.ambiguous;
    const first = baseOf(override) || [...detected.former][0];
    const picked = baseOf(choices.subclass);
    /* the pick is only needed if the new class can't be detected, or detection is being overridden */
    const into = picked && picked !== first && !detected.former.has(picked) && (override || !known) ? picked : '';
    let player = detected;
    if (into) {
      player = { ...detected, label: into, classes: new Set(withAdvanced(into)), also: [], ambiguous: false, source: 'manual', apiConflict: '' };
    }
    return { player, subbed, known, into: into || (known ? baseOf(detected.label) : ''), conflict };
  }

  /* Computes, for the current Aisling or planned character, every mark's status and the summary numbers. */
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
    const choices = cur || state.draft;
    choices.manual.forEach(text => {
      const mark = state.markByText.get(text);
      if (mark && !acquiredInfo.has(mark.id)) acquiredInfo.set(mark.id, { source: 'manual', legends: [] });
    });

    const acquiredMarks = [...acquiredInfo.keys()].map(id => state.markById.get(id));
    const apiPlayer = cur && cur.api && cur.api.player;
    const { player, subbed, known, into, conflict } = classFor(cur, choices, acquiredMarks, apiPlayer && apiPlayer.class_name);

    const acquiredTexts = new Set(acquiredMarks.map(m => m.text));
    const groupOccupants = new Map(); // group -> acquired marks
    acquiredMarks.forEach(m => {
      if (!m.uniqueGroup) return;
      if (!groupOccupants.has(m.uniqueGroup)) groupOccupants.set(m.uniqueGroup, []);
      groupOccupants.get(m.uniqueGroup).push(m);
    });

    const isMaster = acquiredTexts.has('Master') || !!(apiPlayer && apiPlayer.is_master);
    /* a manually chosen class doesn't undo a subclass the legend shows */
    acquiredMarks.filter(isDedication).forEach(m => m.classes.forEach(c => player.former.add(baseOf(c))));
    const { plan, blocked } = planSubclass(player, isMaster, choices.subclass, !cur);
    /* A planned character can go on to master and advance, so its Medenian marks count too. After
       subclassing, that's the new class's Medenian path only, never the old one's. */
    if (!cur) player.former.forEach(b => withAdvanced(b).forEach(c => player.classes.delete(c)));
    if (plan) {
      withAdvanced(plan.from).filter(c => c !== plan.from).forEach(c => player.classes.delete(c));
      withAdvanced(plan.into).forEach(c => player.classes.add(c));
    } else if (!cur && BASE_CLASSES.includes(player.label) && !player.former.has(player.label)) {
      withAdvanced(player.label).forEach(c => player.classes.add(c));
    }

    const ctx = { player, isMaster, planning: !cur || !!plan };
    const rulesByMark = new Map();
    CUSTOM_RULES.forEach(rule => rule.marks.forEach(text => rulesByMark.set(text, rule)));

    /* subclassing is still ahead for a base class that hasn't mastered or already done it */
    const first = plan ? plan.from : player.label;
    const sub = !isMaster && !player.former.size && BASE_CLASSES.includes(first) ? { from: first, into: plan ? plan.into : '' } : null;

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
      const info = { status: 'available', reason: '', source: have ? have.source : '', legends: have ? have.legends : [], counted: false, phase: phaseOf(mark, plan), risks: [] };
      if (have) {
        info.status = 'acquired';
        info.counted = true;
      } else if (mark.obtainable === 'no') {
        info.status = 'unobtainable';
        info.reason = 'This mark can no longer be obtained';
      } else if (mark.pureOnly && (player.former.size || (plan && !mark.classes.some(c => withAdvanced(plan.from).includes(c))))) {
        info.status = 'locked';
        info.reason = plan && !player.former.size ? 'Only for a Pure Aisling, and the plan subclasses' : 'Only for a Pure Aisling, and this one has subclassed';
      } else if (!allowedForClass(mark, player)) {
        info.status = 'otherClass';
        const subbed = mark.classes.map(baseOf).find(c => player.former.has(c));
        const why = subbed ? `; this Aisling subclassed out of ${subbed}` : player.label ? `; this Aisling is ${player.label}` : '';
        info.reason = `Only for ${mark.classes.join(' / ') || 'Medenian classes'}${plan ? `; the plan is ${plan.from}, then ${plan.into}` : why}`;
      } else if (plan && mark.uniqueGroup === SUBCLASS_GROUP && mark.classExclusive && !mark.classes.includes(plan.from)) {
        info.status = 'locked';
        info.reason = `The plan subclasses from ${plan.from}`;
      } else {
        /* an attempt doesn't block the full mark that replaces it */
        const occupants = (groupOccupants.get(mark.uniqueGroup) || []).filter(m => m.id !== mark.id && m.text !== `Attempting ${mark.text}`);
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
      if (info.status === 'available') info.risks = risksFor(mark, player, isMaster, sub);
      infos.set(mark.id, info);
    });

    /* a mark you have is always shown, even if you once ignored it */
    state.marks.forEach(mark => {
      const info = infos.get(mark.id);
      info.ignored = info.status !== 'acquired' && state.ignored.has(mark.text);
      /* a wish is kept while acquired or ignored, just not shown */
      info.wished = info.status !== 'acquired' && !info.ignored && choices.wishlist.has(mark.text);
    });

    /* "Can still be acquired" counts one mark per untaken exclusive group, since getting one locks the rest.
       Public marks go first, so a group with one is represented in the public-only totals. */
    [...state.marks].sort((a, b) => b.isPublic - a.isPublic).forEach(mark => {
      const info = infos.get(mark.id);
      if (info.status !== 'available' || info.ignored) return;
      if (!mark.uniqueGroup) { info.counted = true; return; }
      if (!countedGroups.has(mark.uniqueGroup)) {
        countedGroups.add(mark.uniqueGroup);
        info.counted = true;
      } else {
        info.groupAlternative = true;
      }
    });

    const totals = { acquired: 0, remaining: 0, unavailable: 0, ignored: 0 };
    const byCategory = new Set();
    state.marks.forEach(mark => {
      const info = infos.get(mark.id);
      byCategory.add(mark.category);
      /* the progress numbers only cover public marks */
      if (!mark.isPublic) return;
      if (info.ignored) totals.ignored++;
      else if (info.status === 'acquired') { totals.acquired += copies(info); }
      else if (info.status === 'available') { if (info.counted) totals.remaining++; }
      else totals.unavailable++;
    });

    return { infos, player, isMaster, sub, plan, blocked, subbed, known, into, conflict, totals, byCategory, groupMembers, groupOccupants };
  }

  /* ---------- rendering ---------- */

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function markNameHtml(mark) {
    return esc(mark.text).replace(/&lt;([^&]+?)&gt;/g, '<span class="ph">&lt;$1&gt;</span>');
  }

  /* Markdown style [name](address) links, and bare web addresses */
  const LINK_PATTERN = /\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/))(?:[^\s()]|\([^\s()]*\))+)\)|https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]]/g;

  function linkHtml(url, label) {
    const external = !url.startsWith('/') && !/^https?:\/\/(www\.)?dylanlan\.ninja(\/|$)/.test(url);
    return `<a href="${esc(url)}"${external ? ' target="_blank" rel="noopener"' : ''}>${esc(label)}</a>`;
  }

  /* Escapes the text, turning any links in it into real ones */
  function richText(text) {
    let html = '';
    let end = 0;
    for (const match of text.matchAll(LINK_PATTERN)) {
      const [whole, label, url] = match;
      html += esc(text.slice(end, match.index)) + linkHtml(url || whole, label || whole);
      end = match.index + whole.length;
    }
    return html + esc(text.slice(end));
  }

  const hasLink = text => text.search(LINK_PATTERN) !== -1;
  const hasGuide = mark => hasLink(mark.details) || hasLink(mark.acquiredFrom);
  const inGuide = (mark, id = state.filters.guide) => GUIDES.find(g => g.id === id).test(mark);

  function categoryRank(category) {
    const i = CATEGORY_ORDER.indexOf(category);
    return i === -1 ? CATEGORY_ORDER.length : i;
  }

  /* Alphabetical, ignoring the "- " that starts a private mark, with numbers in counting order */
  function byName(a, b) {
    const name = m => m.text.replace(/^- /, '');
    return name(a).localeCompare(name(b), undefined, { numeric: true });
  }

  function matchesSearch(mark, term) {
    if (!term) return true;
    return [mark.text, mark.category, mark.subcategories.join(' '), mark.uniqueGroup, mark.acquiredFrom, mark.details, mark.classes.join(' ')]
      .some(v => v && v.toLowerCase().includes(term));
  }

  const inVisibility = (mark, id = state.filters.visibility) => VISIBILITY.find(v => v.id === id).test(mark);

  function visibleMarks() {
    const { infos } = state.computed;
    const tab = TABS.find(t => t.id === state.filters.tab);
    const term = state.filters.search.trim().toLowerCase();
    return state.marks.filter(mark =>
      inTab(tab, infos.get(mark.id)) &&
      inVisibility(mark) &&
      inGuide(mark) &&
      (!state.computed.plan || !state.filters.phase || infos.get(mark.id).phase === state.filters.phase) &&
      (!state.filters.category || mark.category === state.filters.category) &&
      matchesSearch(mark, term));
  }

  /* Whether the wishlisted marks fit in the free legend slots */
  function renderWishlist(free) {
    const { infos, groupOccupants } = state.computed;
    const wished = state.marks.filter(m => infos.get(m.id).wished);
    dom.wish.hidden = !wished.length;
    if (!wished.length) return;

    const open = wished.filter(m => infos.get(m.id).status === 'available');
    const gone = wished.length - open.length;
    const groups = new Map(); // exclusive group -> wished marks in it
    open.forEach(m => {
      if (!m.uniqueGroup) return;
      if (!groups.has(m.uniqueGroup)) groups.set(m.uniqueGroup, []);
      groups.get(m.uniqueGroup).push(m);
    });

    let slots = 0;
    const counted = new Set();
    open.filter(m => m.isPublic).forEach(m => {
      /* the Dedication mark takes over the slot of the attempt */
      if ((groupOccupants.get(m.uniqueGroup) || []).some(o => o.text === `Attempting ${m.text}`)) return;
      if (m.uniqueGroup && counted.has(m.uniqueGroup)) return;
      counted.add(m.uniqueGroup);
      slots++;
    });

    const notes = [];
    const over = slots - free;
    notes.push(`Wishlist: ${wished.length} mark${wished.length === 1 ? '' : 's'}, needing ${slots} legend slot${slots === 1 ? '' : 's'} (${free} free).`);
    if (over > 0) notes.push(`That's ${over} too many to fit.`);
    groups.forEach((marks, group) => {
      /* an attempt and its Dedication are steps of one mark, not a choice */
      const names = marks.map(m => m.text).filter(t => !marks.some(m => t === `Attempting ${m.text}`));
      if (names.length > 1) notes.push(`Only one can be held from "${group}": ${names.map(n => n.replace(/^- /, '')).join(', ')}.`);
    });
    if (gone) notes.push(`${gone} can't be acquired ${state.current ? 'by this Aisling' : 'with this plan'}.`);
    dom.wish.classList.toggle('warn', over > 0 || gone > 0 || notes.length > 1);
    dom.wish.innerHTML = notes.map(n => `<div>${esc(n)}</div>`).join('');
  }

  /* Says whether this is a plan or a loaded Aisling */
  function renderMode() {
    const cur = state.current;
    dom.mode.className = cur ? 'aisling' : 'planning';
    dom.mode.querySelector('i').className = `fa-solid ${cur ? 'fa-user' : 'fa-pen-ruler'}`;
    dom.modeName.textContent = cur ? `Aisling mode: ${cur.name}` : 'Planning mode';
    dom.modeText.textContent = cur
      ? 'Ticks and wishlist are saved for this Aisling.'
      : 'A new character that isn\'t linked to any Aisling.';
    dom.backToPlan.hidden = !cur || !hasPlan();
  }

  function renderSummary() {
    const { infos, totals, player, isMaster } = state.computed;
    /* every public line on a legend takes a slot, recognized or not */
    const onLegend = state.current && state.current.api ? state.current.api.legends.length : 0;
    const ticked = state.marks.filter(m => m.isPublic && infos.get(m.id).status === 'acquired' && infos.get(m.id).source === 'manual').length;
    const used = onLegend ? Math.max(onLegend + ticked, totals.acquired) : totals.acquired;
    const free = Math.max(0, LEGEND_LIMIT - used);
    /* the most that can be acquired: what you have, plus whatever still fits */
    const total = totals.acquired + Math.min(totals.remaining, free);
    const over = used - LEGEND_LIMIT;
    dom.nSlots.textContent = over > 0 ? over : free;
    dom.slotsLabel.textContent = over > 0 ? `over the ${LEGEND_LIMIT} legend limit` : `of ${LEGEND_LIMIT} legend slots left`;
    dom.nAcquired.textContent = totals.acquired;
    dom.nRemaining.textContent = totals.remaining;
    dom.nUnavailable.textContent = totals.unavailable;
    const percent = total ? Math.round((totals.acquired / total) * 100) : 0;
    dom.nPercent.textContent = `${percent}%`;
    dom.nIgnored.textContent = totals.ignored;
    dom.statIgnored.hidden = !totals.ignored;
    dom.bar.style.width = `${percent}%`;
    renderWishlist(free);

    renderMode();
    const cur = state.current;
    dom.player.hidden = !cur;
    dom.refresh.disabled = !cur;
    dom.clear.disabled = !(cur || state.draft).manual.size;
    renderPlan();
    if (!cur) return;

    const api = cur.api && cur.api.player;
    dom.playerName.textContent = cur.name;
    dom.playerMeta.textContent = api
      ? [api.title, api.is_master ? 'Master' : '', api.guild_name ? `${api.guild_name}${api.guild_rank ? ` (${api.guild_rank})` : ''}` : ''].filter(Boolean).join(' · ')
      : '';

    let classHtml;
    let spokenName = player.label;
    const tip = [];
    if (player.label) {
      const base = ADVANCED_TO_BASE[player.label];
      const from = [...player.former][0];
      const shortName = from && (SUB_NAMES[from] || {})[baseOf(player.label)];
      if (shortName) {
        classHtml = esc(shortName);
        spokenName = shortName;
        tip.push(`${player.label}${base ? ` (${base} path)` : ''} subbed from ${from}`);
      } else if (player.ambiguous) {
        classHtml = `${esc(player.label)} <small>(unclear)</small>`;
      } else {
        /* never subclassed; only a master can have a Medenian class */
        if (!from && (isMaster || base)) spokenName = `Pure ${player.label}`;
        classHtml = esc(spokenName);
      }
      if (player.also.length) classHtml += ` <small>· also has ${esc(player.also.join(', '))} marks</small>`;
    } else {
      classHtml = 'Unknown <small>(no class-exclusive marks found)</small>';
      if (player.former.size) classHtml += ` <small>· subclassed from ${esc([...player.former].join(', '))}</small>`;
    }
    const explanation = {
      marks: 'Detected from class exclusive legend marks',
      'marks+api': 'Detected from class exclusive legend marks',
      api: 'No class exclusive legend marks yet, so this is the class the Aisling API reports',
    }[player.source];
    if (explanation) tip.push(explanation);
    if (tip.length) {
      /* hovering or tapping the class name works as well as the icon */
      const text = esc(tip.join('\n'));
      classHtml = `<span class="lmc-info" tabindex="0" aria-label="${esc(spokenName)}: ${text}" data-tip="${text}">${classHtml} <i class="fa-solid fa-circle-info" aria-hidden="true"></i></span>`;
    }
    dom.classText.innerHTML = `Class: ${classHtml}`;

    let note = player.source === 'none' && !player.former.size
      ? 'Class-exclusive marks are shown for every class until one can be detected. You can also set it manually.' : '';
    if (player.apiConflict) note += ` The API reports ${player.apiConflict}, which doesn't match these marks.`;
    if (cur.api && cur.api.player && cur.api.player.last_seen) {
      note += ` Legend data last updated ${formatDate(cur.api.player.last_seen)}.`;
    }
    dom.classNote.textContent = note.trim();
  }

  function renderPlan() {
    const { player, plan, blocked, subbed, known, into, conflict } = state.computed;
    const choices = state.current || state.draft;
    const option = (value, label) => `<option value="${value}">${label}</option>`;

    /* Medenian classes are only needed to correct a loaded Aisling */
    const classes = state.current ? ALL_CLASSES : BASE_CLASSES;
    dom.classOverride.innerHTML = option('', state.current ? 'Auto-detect' : 'Any class') + classes.map(c => option(c, c)).join('');
    dom.classOverride.value = choices.classOverride || '';

    /* For a loaded Aisling, only ask about a second class if it was asked for or can't be worked out */
    const override = choices.classOverride;
    dom.subclassField.hidden = !!state.current && !override && (subbed ? known : !!blocked);
    dom.subclassLabel.textContent = subbed ? 'Subclassed into:' : 'Then subclass into:';
    const first = subbed ? baseOf(override) || [...player.former][0] : player.label;
    let options = option('', subbed ? 'Not sure' : 'No subclass');
    if (subbed || !blocked) {
      options += BASE_CLASSES.filter(c => c !== first && !player.former.has(c)).map(c => option(c, c)).join('');
    }
    dom.subclass.innerHTML = options;
    dom.subclass.value = subbed ? into : plan ? plan.into : '';
    dom.subclass.disabled = !subbed && !!blocked;
    dom.subclass.title = dom.subclass.disabled ? blocked : '';

    let note = '';
    if (plan) note = `Plan: ${plan.from}, then ${plan.into}. Get the ${plan.from} marks before subclassing.`;
    else if (!subbed && (!state.current || override)) note = blocked;
    dom.planNote.textContent = note;

    const warnings = conflict ? [conflict] : [];
    if (subbed && !known && !into) {
      warnings.push(`This Aisling subclassed from ${[...player.former].join(', ')}, but the new class can't be determined from their legend marks. Pick it under "Subclassed into".`);
    }
    dom.warning.hidden = !warnings.length;
    dom.warning.textContent = warnings.join(' ');
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (isNaN(date)) return 'at an unknown time';
    const days = Math.floor((Date.now() - date) / 86400000);
    const ago = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    return `${date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })} (${ago})`;
  }

  const BULK_COLORS = ['orange', 'brown']; // the colors bad marks come in

  /* The marks a bulk ignore would cover: not had, not already ignored, and not wished for */
  function bulkTargets(kind) {
    const { infos } = state.computed;
    const inGroup = BULK_COLORS.includes(kind) ? m => m.color === kind : m => m.category === state.filters.category;
    return state.marks.filter(m => {
      const info = infos.get(m.id);
      return inGroup(m) && info.status !== 'acquired' && !info.ignored && !info.wished;
    });
  }

  const describeGroup = kind => BULK_COLORS.includes(kind) ? `${kind} marks` : `${state.filters.category} marks`;

  function renderBulk() {
    const kinds = state.filters.category ? [...BULK_COLORS, 'category'] : BULK_COLORS;
    dom.bulk.innerHTML = kinds.map(kind => {
      const count = bulkTargets(kind).length;
      return `<button type="button" class="lmc-chip" data-bulk="${kind}" ${count ? '' : 'disabled'}><i class="fa-solid fa-eye-slash" aria-hidden="true"></i> Ignore ${esc(describeGroup(kind))}<span class="n">${count}</span></button>`;
    }).join('');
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

  function renderFilters() {
    const { infos, byCategory } = state.computed;
    const shownMarks = state.marks.filter(m => inVisibility(m));
    const counts = {};
    TABS.forEach(t => { counts[t.id] = 0; });
    shownMarks.forEach(m => {
      const info = infos.get(m.id);
      TABS.forEach(t => { if (inTab(t, info)) counts[t.id] += copies(info); });
    });
    /* a less used filter still shows while it's the one picked */
    dom.tabs.innerHTML = TABS.filter(t => !t.more || state.moreTabs || state.filters.tab === t.id).map(t =>
      `<button type="button" class="lmc-tab ${state.filters.tab === t.id ? 'active' : ''}" data-tab="${t.id}" title="${esc(t.hint)}" aria-pressed="${state.filters.tab === t.id}">${esc(t.label)}<span class="n">${counts[t.id]}</span></button>`
    ).join('') + `<button type="button" class="lmc-tab lmc-more" data-more aria-expanded="${state.moreTabs}">${state.moreTabs ? 'Less' : 'More'}</button>`;

    const categories = [...byCategory].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));
    const catCounts = new Map(categories.map(c => [c, { acquired: 0, total: 0 }]));
    const countedGroups = new Set();
    shownMarks.forEach(m => {
      const info = infos.get(m.id);
      const cat = catCounts.get(m.category);
      if (info.ignored) return;
      if (info.status === 'acquired') { cat.acquired += copies(info); cat.total += copies(info); }
      else if (info.status === 'available' && !(m.uniqueGroup && countedGroups.has(m.uniqueGroup))) {
        if (m.uniqueGroup) countedGroups.add(m.uniqueGroup);
        cat.total++;
      }
    });
    const chip = (value, label, count) =>
      `<button type="button" class="lmc-chip ${state.filters.category === value ? 'active' : ''}" data-category="${esc(value)}" aria-pressed="${state.filters.category === value}">${esc(label)}<span class="n">${count}</span></button>`;
    dom.chips.innerHTML = chip('', 'All', '') +
      categories.map(c => {
        const cat = catCounts.get(c);
        return chip(c, c, `${cat.acquired}/${cat.total}`);
      }).join('');

    dom.visibility.innerHTML = VISIBILITY.map(v => {
      const tab = TABS.find(t => t.id === state.filters.tab);
      const count = state.marks.reduce((n, m) => n + (v.test(m) && inTab(tab, infos.get(m.id)) ? copies(infos.get(m.id)) : 0), 0);
      return `<button type="button" class="lmc-chip ${state.filters.visibility === v.id ? 'active' : ''}" data-visibility="${v.id}" aria-pressed="${state.filters.visibility === v.id}">${v.label}<span class="n">${count}</span></button>`;
    }).join('');

    const tab = TABS.find(t => t.id === state.filters.tab);
    const inOthers = shownMarks.filter(m => inTab(tab, infos.get(m.id)));
    dom.guides.innerHTML = GUIDES.map(g => {
      const count = inOthers.reduce((n, m) => n + (inGuide(m, g.id) ? copies(infos.get(m.id)) : 0), 0);
      return `<button type="button" class="lmc-chip ${state.filters.guide === g.id ? 'active' : ''}" data-guide="${g.id}" aria-pressed="${state.filters.guide === g.id}">${g.label}<span class="n">${count}</span></button>`;
    }).join('');

    renderBulk();

    const { plan } = state.computed;
    /* says what's filtering the list while the filters are closed */
    dom.filterSummary.textContent = [
      TABS.find(t => t.id === state.filters.tab).label,
      VISIBILITY.find(v => v.id === state.filters.visibility).label,
      plan ? PHASES[state.filters.phase] : '',
      state.filters.category,
      state.filters.guide ? GUIDES.find(g => g.id === state.filters.guide).label : '',
    ].filter(Boolean).join(' · ');
    dom.phaseRow.hidden = !plan;
    if (!plan) return;
    const phaseCount = phase => shownMarks.filter(m => {
      const info = infos.get(m.id);
      return !info.ignored && info.phase === phase && (info.status === 'available' || info.status === 'acquired');
    }).length;
    const phaseChip = (value, label, count) =>
      `<button type="button" class="lmc-chip ${state.filters.phase === value ? 'active' : ''}" data-phase="${value}" aria-pressed="${state.filters.phase === value}">${label}<span class="n">${count}</span></button>`;
    dom.phases.innerHTML = phaseChip('', 'All', '') +
      Object.keys(PHASES).map(p => phaseChip(p, PHASES[p], phaseCount(p))).join('');
  }

  function badgesFor(mark, info) {
    const badges = [];
    if (mark.subcategories.length && !mark.classes.length) badges.push(`<span class="lmc-badge sub">${esc(mark.subcategories.join(', '))}</span>`);
    if (mark.uniqueGroup) badges.push(`<span class="lmc-badge group" title="Only one mark from this group can be held">${esc(mark.uniqueGroup)}</span>`);
    if (mark.classExclusive) badges.push(`<span class="lmc-badge class" title="Class exclusive">${esc(mark.classes.join(' / ') || 'Medenian')}${mark.pureOnly ? ' (pure)' : ''}</span>`);
    if (info.phase && info.status === 'available') badges.push(`<span class="lmc-badge phase-${info.phase}">${PHASES[info.phase]}</span>`);
    if (!mark.isPublic) badges.push('<span class="lmc-badge private" title="Not shown on the public legend, so it can\'t be detected automatically">Private</span>');
    if (copies(info) > 1) badges.push(`<span class="lmc-badge" title="On the legend ${copies(info)} times">×${copies(info)}</span>`);
    if (state.filters.tab === 'missable') {
      info.risks.forEach(r => badges.push(`<span class="lmc-badge risk" title="${esc(r.text)}">${r.label}</span>`));
    }
    badges.push(`<span class="lmc-badge status-${info.status}">${STATUS[info.status].label}</span>`);
    return badges.join('');
  }

  function ignoreButton(mark, info) {
    /* an empty space keeps the badges lined up */
    if (info.status === 'acquired') return '<span class="lmc-ignore"></span>';
    const label = info.ignored ? 'Stop ignoring this mark' : 'Ignore this mark';
    return `<button type="button" class="lmc-ignore" data-ignore="${info.ignored ? 'no' : 'yes'}" title="${label}" aria-label="${label}: ${esc(mark.text)}"><i class="fa-solid ${info.ignored ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i></button>`;
  }

  function emptyMessage() {
    const { infos, isMaster, sub, player } = state.computed;
    if (state.filters.tab === 'wishlist' && ![...infos.values()].some(i => i.wished)) return 'Nothing on your wishlist. Use the star button on a mark you\'re aiming for.';
    if (state.filters.tab === 'ignored' && !state.ignored.size) return 'No ignored marks. Use the eye button on a mark you don\'t want.';
    /* only say there's nothing to lose if the other filters aren't what's hiding it */
    if (state.filters.tab === 'missable' && ![...infos.values()].some(i => !i.ignored && i.risks.length)) {
      if (!isMaster) return 'Nothing left that mastering, subclassing or advancing would take away.';
      return player.advanced ? 'Already mastered and advanced, so there\'s nothing left to miss.' : 'Already mastered, so there\'s nothing left to miss.';
    }
    if (state.filters.tab === 'missable' && !sub && !player.label && !isMaster) return 'No marks match. Pick a class to see what subclassing would lose.';
    return 'No legend marks match these filters';
  }

  function wishButton(mark, info) {
    const wished = info.wished;
    /* only offered on marks that can still be got, but always removable */
    if (info.ignored || info.status === 'acquired' || (!wished && info.status !== 'available')) return '<span class="lmc-wish-btn"></span>';
    const label = wished ? 'Remove from wishlist' : 'Add to wishlist';
    return `<button type="button" class="lmc-wish-btn ${wished ? 'on' : ''}" data-wish="${wished ? 'no' : 'yes'}" title="${label}" aria-label="${label}: ${esc(mark.text)}" aria-pressed="${wished}"><i class="${wished ? 'fa-solid' : 'fa-regular'} fa-star" aria-hidden="true"></i></button>`;
  }

  function renderList() {
    const marks = visibleMarks();
    const { infos } = state.computed;
    dom.collapse.textContent = marks.length && marks.every(m => state.collapsed.has(m.category)) ? 'Expand all' : 'Collapse all';
    const sum = rows => rows.reduce((n, m) => n + copies(infos.get(m.id)), 0);
    dom.shown.textContent = sum(marks);
    const ignoredTab = state.filters.tab === 'ignored';
    dom.ignoredBar.hidden = !ignoredTab || !state.ignored.size;
    if (!marks.length) {
      dom.list.innerHTML = `<div class="lmc-empty">${emptyMessage()}</div>`;
      refreshPin();
      return;
    }
    const byCategory = new Map();
    marks.forEach(m => {
      if (!byCategory.has(m.category)) byCategory.set(m.category, []);
      byCategory.get(m.category).push(m);
    });
    const categories = [...byCategory.keys()].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));

    dom.list.innerHTML = categories.map(category => {
      const rows = byCategory.get(category).sort(byName);
      const acquired = sum(rows.filter(m => infos.get(m.id).status === 'acquired'));
      const open = state.collapsed.has(category) ? '' : 'open';
      return `<details class="lmc-cat" data-category="${esc(category)}" ${open}>
        <summary>${esc(category)}<span class="lmc-cat-count">${acquired} / ${sum(rows)} shown</span></summary>
        ${rows.map(mark => {
          const info = infos.get(mark.id);
          const fromApi = info.source === 'api';
          const checked = info.status === 'acquired';
          const title = fromApi ? 'Found on the Aisling\'s legend' : 'Tick if you have this mark';
          return `<div class="lmc-mark ${info.status}" data-id="${mark.id}" tabindex="0">
            <input type="checkbox" ${checked ? 'checked' : ''} ${fromApi ? 'disabled' : ''} title="${esc(title)}" aria-label="Have: ${esc(mark.text)}">
            <span class="lmc-mark-name lmc-color-${esc(mark.color)}">${markNameHtml(mark)}${hasGuide(mark) ? ' <i class="fa-solid fa-link lmc-has-link" title="Has a link: click for details" aria-label="Has a link"></i>' : ''}</span>
            <span class="lmc-badges">${badgesFor(mark, info)}</span>
            ${wishButton(mark, info)}
            ${ignoreButton(mark, info)}
          </div>`;
        }).join('')}
      </details>`;
    }).join('');
    refreshPin();
  }

  function renderNews() {
    const news = state.current && state.current.news;
    dom.news.hidden = !news;
    if (!news) return;
    const added = news.items.filter(c => !c.was).length;
    const updated = news.items.length - added;
    const counts = [added ? `${added} new` : '', updated ? `${updated} updated` : ''].filter(Boolean).join(', ');
    dom.newsTitle.textContent = `${counts} since ${formatDate(news.since)}`;
    dom.newsList.innerHTML = news.items.map(({ line, was }) => {
      const marks = state.index.get(LegendMatcher.legendKey(line));
      return `<li><span class="lmc-badge">${was ? 'Updated' : 'New'}</span> <span class="lmc-color-${esc(marks ? marks[0].color : 'white')}">${esc(line)}</span>` +
        `${was ? ` <span class="lmc-muted">was: ${esc(was)}</span>` : ''}</li>`;
    }).join('');
  }

  /* Legends the mark database doesn't know, so they're not counted */
  function renderUnmatched() {
    const cur = state.current;
    const legends = cur && cur.api ? cur.api.legends : [];
    const { unmatched } = legends.length ? LegendMatcher.matchLegends(legends, state.index) : { unmatched: [] };
    const count = unmatched.length;
    dom.unmatched.hidden = !count;
    dom.unmatchedTitle.textContent = `${count} ${count === 1 ? 'legend isn\'t' : 'legends aren\'t'} in the mark database, so not counted`;
    dom.unmatchedList.innerHTML = unmatched.map(t => `<li>${esc(t)}</li>`).join('');
  }

  function renderAll() {
    state.computed = analyze();
    renderSummary();
    renderNews();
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
    add('Acquired from', richText(mark.acquiredFrom));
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
    add('Before it\'s too late', info.risks.map(r => esc(r.text)).join('<br>'));
    add('Visibility', mark.isPublic ? '' : 'Private. Not on the public legend, so tick it manually.');
    if (mark.obtainable === 'maybe') add('Obtainable', 'Unconfirmed');
    if (info.legends.length) add('Your legend', info.legends.slice(0, 3).map(esc).join('<br>'));

    let statusLine = STATUS[info.status].label;
    if (info.status === 'acquired') statusLine += info.source === 'manual' ? ' (ticked manually)' : ' (found on legend)';
    if (info.status === 'available' && info.groupAlternative) statusLine += ' (alternative in an exclusive group)';
    if (info.status === 'available' && info.phase) statusLine += ` (${PHASES[info.phase].toLowerCase()})`;
    if (info.reason) statusLine += `: ${esc(info.reason)}`;

    return `<h4 class="lmc-color-${esc(mark.color)}">${markNameHtml(mark)}</h4>
      <div class="status ${info.status}">${statusLine}</div>
      <dl>${rows.join('')}</dl>
      ${mark.details ? `<div class="details">${richText(mark.details)}</div>` : ''}`;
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

  function drawTip(row, pinned) {
    const mark = state.markById.get(Number(row.dataset.id));
    if (!mark || !state.computed) return false;
    dom.tip.innerHTML = (pinned ? '<button type="button" class="lmc-tip-close" aria-label="Close" title="Close (Esc)"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>' : '') +
      tooltipHtml(mark) + (pinned ? '' : '<div class="hint">Click to keep open</div>');
    dom.tip.classList.toggle('pinned', pinned);
    dom.tip.classList.add('show');
    positionTip(row);
    return true;
  }

  /* The hover preview. A pinned card stays until it's closed. */
  function showTip(row) {
    if (!state.pinned) drawTip(row, false);
  }

  function hideTip() {
    if (!state.pinned) dom.tip.classList.remove('show');
  }

  const rowFor = id => dom.list.querySelector(`.lmc-mark[data-id="${id}"]`);

  function pinTip(row) {
    if (!drawTip(row, true)) return;
    dom.list.querySelectorAll('.lmc-mark.pinned').forEach(r => r.classList.remove('pinned'));
    row.classList.add('pinned');
    /* remembered so the card can move with its row */
    state.pinned = { id: row.dataset.id, offset: parseFloat(dom.tip.style.top) - row.getBoundingClientRect().top };
  }

  function unpinTip() {
    if (!state.pinned) return;
    state.pinned = null;
    dom.list.querySelectorAll('.lmc-mark.pinned').forEach(r => r.classList.remove('pinned'));
    hideTip();
  }

  function followPin() {
    if (!state.pinned) return;
    const row = rowFor(state.pinned.id);
    if (row) dom.tip.style.top = `${row.getBoundingClientRect().top + state.pinned.offset}px`;
  }

  /* After the list changes: keep the card open if its row is still there */
  function refreshPin() {
    if (!state.pinned) return hideTip();
    const row = rowFor(state.pinned.id);
    if (row && row.closest('details').open) pinTip(row);
    else unpinTip();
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

  function hasPlan() {
    const { manual, wishlist, classOverride, subclass } = state.draft;
    return !!(manual.size || wishlist.size || classOverride || subclass);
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
        const when = state.filters.tab === 'missable' ? ` (${info.risks.map(r => r.label.toLowerCase()).join(', ')})`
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
    try {
      if (localStorage.getItem(INTRO_KEY)) dom.how.open = false;
      localStorage.setItem(INTRO_KEY, '1');
    } catch (e) { /* no storage: leave it open */ }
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
