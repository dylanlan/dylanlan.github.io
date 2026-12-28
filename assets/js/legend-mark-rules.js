/*
 * Legend mark checklist rules: what a mark is, which class an Aisling has, and which marks can still be got.
 * Nothing here touches the page or storage.
 *
 * Works in the browser (window.LegendRules) and Node (module.exports). Needs legend-mark-matcher.js first.
 */
(function(root) {
  'use strict';

  const LegendMatcher = root.LegendMatcher || require('./legend-mark-matcher.js');

  const ADVANCED_TO_BASE = { Druid: 'Monk', Bard: 'Priest', Archer: 'Rogue', Gladiator: 'Warrior', Summoner: 'Wizard' };
  const BASE_CLASSES = ['Monk', 'Priest', 'Rogue', 'Warrior', 'Wizard'];
  const ADVANCED_CLASSES = Object.keys(ADVANCED_TO_BASE);
  const ALL_CLASSES = [...BASE_CLASSES, ...ADVANCED_CLASSES];

  const SUBCLASS_GROUP = 'Subbing';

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

  /* Turns the parsed CSV rows into the marks, with the lookups analyze() needs */
  function indexMarks(rows) {
    const marks = rows.filter(r => r.text).map(prepareMark);
    return {
      marks,
      markById: new Map(marks.map(m => [m.id, m])),
      markByText: new Map(marks.map(m => [m.text, m])),
      index: LegendMatcher.buildIndex(marks),
    };
  }

  function warnAboutMissingRuleMarks(marks) {
    const known = new Set(marks.map(m => m.text));
    CUSTOM_RULES.forEach(rule => rule.marks.forEach(text => {
      if (!known.has(text)) console.warn(`Legend checklist: custom rule references unknown mark "${text}"`);
    }));
    if (!known.has('Master')) console.warn('Legend checklist: no "Master" mark in the data; mastery rules will only use the API flag');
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

  /* data is { marks, markById, markByText, index } from indexMarks, plus { current, draft, ignored }.
     Computes, for the current Aisling or planned character, every mark's status and the summary numbers. */
  function analyze(data) {
    const cur = data.current;
    const acquiredInfo = new Map(); // mark.id -> { source, legends }
    if (cur && cur.api) {
      const { matched } = LegendMatcher.matchLegends(cur.api.legends, data.index);
      matched.forEach((legends, text) => {
        const mark = data.markByText.get(text);
        if (mark) acquiredInfo.set(mark.id, { source: 'api', legends });
      });
    }
    const choices = cur || data.draft;
    choices.manual.forEach(text => {
      const mark = data.markByText.get(text);
      if (mark && !acquiredInfo.has(mark.id)) acquiredInfo.set(mark.id, { source: 'manual', legends: [] });
    });

    const acquiredMarks = [...acquiredInfo.keys()].map(id => data.markById.get(id));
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
    data.marks.forEach(m => {
      if (!m.uniqueGroup) return;
      if (!groupMembers.has(m.uniqueGroup)) groupMembers.set(m.uniqueGroup, []);
      groupMembers.get(m.uniqueGroup).push(m);
    });

    data.marks.forEach(mark => {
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
    data.marks.forEach(mark => {
      const info = infos.get(mark.id);
      info.ignored = info.status !== 'acquired' && data.ignored.has(mark.text);
      /* a wish is kept while acquired or ignored, just not shown */
      info.wished = info.status !== 'acquired' && !info.ignored && choices.wishlist.has(mark.text);
    });

    /* "Can still be acquired" counts one mark per untaken exclusive group, since getting one locks the rest.
       Public marks go first, so a group with one is represented in the public-only totals. */
    [...data.marks].sort((a, b) => b.isPublic - a.isPublic).forEach(mark => {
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
    data.marks.forEach(mark => {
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

  root.LegendRules = {
    BASE_CLASSES, ADVANCED_TO_BASE, ALL_CLASSES, SUBCLASS_GROUP, LEVEL_LOCKED_MARKS, SUBCLASS_MARKS,
    copies, baseOf, prepareMark, indexMarks, warnAboutMissingRuleMarks,
    resolveClass, planSubclass, phaseOf, risksFor, classFor, analyze,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.LegendRules;
})(typeof window !== 'undefined' ? window : globalThis);
