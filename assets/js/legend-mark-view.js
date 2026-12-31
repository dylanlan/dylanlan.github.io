/*
 * Draws the legend mark checklist: the summary, filters, list and mark cards.
 * LegendView(state) reads the page's state and never saves anything. Needs legend-mark-matcher.js and
 * legend-mark-rules.js first.
 */
(function(root) {
  'use strict';

  const { BASE_CLASSES, ADVANCED_TO_BASE, ALL_CLASSES, SUBCLASS_GROUP, copies, baseOf, isDedication, analyze } = root.LegendRules;

  root.LegendView = function(state) {
    const LEGEND_LIMIT = 255; // past this, the game hides other marks at random

    const CATEGORY_ORDER = ['Class', 'Quest', 'Daily Quest', 'Religious', 'Political', 'Guild', 'College', 'Arena', 'Pet', 'Event', 'Other'];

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
      { id: 'missable', label: 'Before it\'s too late', hint: 'Marks you can still get, but would lose by outleveling, mastering, subclassing or becoming a Medenian', test: (s, info) => info.risks.length > 0 },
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

    function renderRecent(recent) {
      dom.recent.innerHTML = recent.map(n => `<option value="${esc(n)}"></option>`).join('');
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

    /* Whether anything has been chosen for the planned character */
    function hasPlan() {
      const { manual, wishlist, classOverride, subclass } = state.draft;
      return !!(manual.size || wishlist.size || classOverride || subclass);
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

    /* "Monk Form" or "Female Priest/Wiz Nightmare" already says which classes it's for */
    function groupNamesClasses(mark) {
      const words = mark.uniqueGroup.split(/[\s/]+/).filter(Boolean);
      return mark.classes.length > 0 && mark.classes.every(c => words.some(w => c.startsWith(w)));
    }

    function badgesFor(mark, info) {
      const badges = [];
      if (mark.subcategories.length && !mark.classes.length) badges.push(`<span class="lmc-badge sub">${esc(mark.subcategories.join(', '))}</span>`);
      if (mark.uniqueGroup) badges.push(`<span class="lmc-badge group" title="Only one mark from this group can be held">${esc(mark.uniqueGroup)}</span>`);
      if (mark.classExclusive && (mark.pureOnly || !groupNamesClasses(mark))) badges.push(`<span class="lmc-badge class" title="Class exclusive">${esc(mark.classes.join(' / ') || 'Medenian')}${mark.pureOnly ? ' (pure)' : ''}</span>`);
      const risks = state.filters.tab === 'missable' ? info.risks : [];
      /* a risk that says the same as the phase replaces it, as it also says why */
      /* getting a Dedication mark is subclassing, so it isn't labelled as coming before it */
      const phase = info.status === 'available' && !isDedication(mark) ? PHASES[info.phase] : '';
      if (phase && !risks.some(r => r.label === phase)) badges.push(`<span class="lmc-badge phase-${info.phase}">${phase}</span>`);
      if (!mark.isPublic) badges.push('<span class="lmc-badge private" title="Not shown on the public legend, so it can\'t be detected automatically">Private</span>');
      if (copies(info) > 1) badges.push(`<span class="lmc-badge" title="On the legend ${copies(info)} times">×${copies(info)}</span>`);
      risks.forEach(r => badges.push(`<span class="lmc-badge risk" title="${esc(r.text)}">${r.label}</span>`));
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
      state.computed = analyze(state);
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

    /* Used by the actions for the filters, backups and "Copy list" */

    return {
      dom, esc, PHASES, TABS, VISIBILITY, GUIDES, categoryRank, byName, visibleMarks, bulkTargets, describeGroup,
      hasPlan, renderRecent, renderNews, renderFilters, renderList, renderAll,
      showTip, hideTip, rowFor, pinTip, unpinTip, followPin,
    };
  };
})(window);
