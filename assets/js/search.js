// Site search for the box in the top menu. Searches /search.json (built by
// zz-search.json) in the browser, allowing partial words and small typos.
(function () {
  var MAX_RESULTS = 10;
  var SNIPPET_LENGTH = 140;

  // "Protein's" -> "proteins", "Café" -> "cafe"
  function normalize(word) {
    return word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '');
  }

  function tokenize(text) {
    var pattern = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
    var tokens = [];
    var match;
    while ((match = pattern.exec(text))) {
      tokens.push({ word: normalize(match[0]), start: match.index, end: pattern.lastIndex });
    }
    return tokens;
  }

  // True if a can be turned into b with at most `max` edits. An edit is adding,
  // removing or changing a letter, or swapping two neighbouring letters.
  function withinDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    var twoBack = [];
    var previous = [];
    for (var j = 0; j <= b.length; j++) previous.push(j);
    for (var i = 1; i <= a.length; i++) {
      var current = [i];
      var best = i;
      for (j = 1; j <= b.length; j++) {
        var cost = a[i - 1] === b[j - 1] ? 0 : 1;
        var value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          value = Math.min(value, twoBack[j - 2] + 1);
        }
        current.push(value);
        best = Math.min(best, value);
      }
      if (best > max) return false;
      twoBack = previous;
      previous = current;
    }
    return previous[b.length] <= max;
  }

  // How well a word from the site matches a word that was typed, from 0 to 1
  function scoreWord(term, word) {
    if (word === term) return 1;
    if (word.indexOf(term) === 0) return 0.8;
    if (term.length >= 3 && word.indexOf(term) > 0) return 0.5;
    var allowed = term.length >= 8 ? 2 : term.length >= 4 ? 1 : 0;
    if (!allowed) return 0;
    if (withinDistance(term, word, allowed)) return 0.4;
    // a typo in a word that is only partly typed
    if (word.length > term.length && withinDistance(term, word.slice(0, term.length), 1)) return 0.3;
    return 0;
  }

  // the id header-anchors.js gives a heading without one
  function slug(text) {
    return text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-') || 'section';
  }

  // Takes the heading marks (see zz-search.json) out of a page's text, noting where each
  // heading is and the address which jumps to it
  function readHeadings(marked) {
    var headings = [];
    var used = new Set();
    var text = '';
    var position = 0;
    var pattern = /\u241e([^\u241d]*)\u241d\s*([^\u241f]*?)\s*\u241f/g;
    var match;
    while ((match = pattern.exec(marked))) {
      text += marked.slice(position, match.index);
      var id = match[1];
      if (!id) {
        var base = slug(match[2]);
        id = base;
        for (var n = 1; used.has(id); n++) id = base + '-' + n;
      }
      used.add(id);
      headings.push({ id: id, start: text.length, end: text.length + match[2].length });
      text += match[2];
      position = pattern.lastIndex;
    }
    text += marked.slice(position);
    return { text: text, headings: headings };
  }

  function prepare(entries) {
    var parser = new DOMParser();
    var vocabulary = new Set();
    var pages = entries.filter(Boolean).map(function (entry) {
      // the index still contains HTML entities such as &amp;
      var read = readHeadings(parser.parseFromString(entry.text, 'text/html').body.textContent);
      var text = read.text;
      var tokens = tokenize(text);
      var words = new Set(tokens.map(function (t) { return t.word; }));
      var titleWords = new Set(tokenize(entry.title).map(function (t) { return t.word; }));
      words.forEach(function (w) { vocabulary.add(w); });
      titleWords.forEach(function (w) { vocabulary.add(w); });
      return { title: entry.title, url: entry.url, text: text, tokens: tokens, words: words, titleWords: titleWords, headings: read.headings };
    });
    return { pages: pages, vocabulary: Array.from(vocabulary) };
  }

  // Pages containing a match for every typed word, best first
  function search(index, query) {
    var terms = tokenize(query).map(function (t) { return t.word; });
    if (!terms.length) return [];

    var matches = terms.map(function (term) {
      var found = new Map();
      index.vocabulary.forEach(function (word) {
        var score = scoreWord(term, word);
        if (score) found.set(word, score);
      });
      return found;
    });
    var phrase = query.trim().toLowerCase();

    var results = [];
    index.pages.forEach(function (page) {
      var total = 0;
      var matched = new Map(); // word on this page -> which typed word it matches
      var everyTermFound = matches.every(function (found, term) {
        var inText = 0;
        var inTitle = 0;
        found.forEach(function (score, word) {
          if (page.titleWords.has(word)) inTitle = Math.max(inTitle, score);
          if (page.words.has(word)) {
            inText = Math.max(inText, score);
            matched.set(word, term);
          }
        });
        total += inText + inTitle * 5;
        return inText || inTitle;
      });
      if (!everyTermFound) return;
      if (terms.length > 1) {
        if (page.title.toLowerCase().indexOf(phrase) !== -1) total += 5;
        if (page.text.toLowerCase().indexOf(phrase) !== -1) total += 2;
      }
      results.push({ page: page, score: total, matched: matched, matches: matches });
    });

    results.sort(function (a, b) { return b.score - a.score; });
    return results.slice(0, MAX_RESULTS);
  }

  // The last heading at or before a place in the page's text
  function headingAt(page, position) {
    var found = null;
    page.headings.forEach(function (heading) {
      if (heading.start <= position) found = heading;
    });
    return found;
  }

  // Where the words matched: every place, and the start of the best cluster of them,
  // preferring one in a heading
  function findHits(result) {
    var page = result.page;
    var hits = page.tokens.filter(function (t) { return result.matched.has(t.word); });
    var best = null;
    var bestScore = 0;
    hits.forEach(function (hit, i) {
      var perTerm = [];
      for (var j = i; j < hits.length && hits[j].end - hit.start <= SNIPPET_LENGTH; j++) {
        var term = result.matched.get(hits[j].word);
        perTerm[term] = Math.max(perTerm[term] || 0, result.matches[term].get(hits[j].word));
      }
      var score = perTerm.reduce(function (sum, value) { return sum + (value || 0); }, 0);
      var heading = headingAt(page, hit.start);
      if (heading && hit.start < heading.end) score += 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = hit;
      }
    });
    return { hits: hits, best: best };
  }

  // The page's address, at the heading nearest the best match if there is one
  function address(result, best) {
    var heading = best && headingAt(result.page, best.start);
    return heading ? result.page.url + '#' + encodeURIComponent(heading.id) : result.page.url;
  }

  // A short extract around the best matches, with the matching words marked
  function snippet(result, found) {
    var page = result.page;
    var hits = found.hits;
    var best = found.best;

    var from = best ? Math.max(0, best.start - 40) : 0;
    if (from > 0) from = page.text.indexOf(' ', from) + 1;
    var to = Math.min(page.text.length, from + SNIPPET_LENGTH);

    var fragment = document.createDocumentFragment();
    var position = from;
    if (from > 0) fragment.append('…');
    hits.forEach(function (hit) {
      if (hit.start < position || hit.end > to) return;
      var mark = document.createElement('mark');
      mark.textContent = page.text.slice(hit.start, hit.end);
      fragment.append(page.text.slice(position, hit.start), mark);
      position = hit.end;
    });
    fragment.append(page.text.slice(position, to));
    if (to < page.text.length) fragment.append('…');
    return fragment;
  }

  function element(tag, className, content) {
    var node = document.createElement(tag);
    node.className = className;
    if (content) node.append(content);
    return node;
  }

  function setUp() {
    var box = document.getElementById('site-search');
    if (!box) return;
    var input = box.querySelector('input');
    var list = box.querySelector('.site-search__results');
    var loading = null;
    var index = null;
    var active = -1;

    function load() {
      if (loading) return;
      loading = fetch(box.getAttribute('data-index'))
        .then(function (response) {
          if (!response.ok) throw new Error(response.status);
          return response.json();
        })
        .then(function (entries) {
          index = prepare(entries);
          show();
        })
        .catch(function () {
          loading = null; // try again next time
          message('Search is unavailable right now');
        });
    }

    function open(isOpen) {
      list.hidden = !isOpen;
      input.setAttribute('aria-expanded', String(isOpen));
    }

    function message(text) {
      list.replaceChildren(element('li', 'site-search__message', text));
      open(true);
    }

    function show() {
      active = -1;
      input.removeAttribute('aria-activedescendant');
      var query = input.value.trim();
      if (query.length < 2) return open(false);
      // not loading any more means loading failed
      if (!index) return message(loading ? 'Searching…' : 'Search is unavailable right now');

      var results = search(index, query);
      if (!results.length) return message('Nothing found');

      list.replaceChildren.apply(list, results.map(function (result, i) {
        var link = element('a', 'site-search__link');
        var found = findHits(result);
        link.href = address(result, found.best);
        link.append(
          element('span', 'site-search__title', result.page.title),
          element('span', 'site-search__snippet', snippet(result, found))
        );
        var item = element('li', 'site-search__item', link);
        item.id = 'site-search-result-' + i;
        item.setAttribute('role', 'option');
        return item;
      }));
      list.scrollTop = 0;
      open(true);
    }

    function highlight(next) {
      var items = list.querySelectorAll('.site-search__item');
      if (!items.length) return;
      if (items[active]) items[active].classList.remove('is-active');
      active = (next + items.length) % items.length;
      items[active].classList.add('is-active');
      items[active].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', items[active].id);
    }

    // "/" jumps to the box, unless it is being typed somewhere or a picture is open
    document.addEventListener('keydown', function (event) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      // the post picture viewer, and the album one
      if (document.querySelector('dialog[open], body.lg-on')) return;
      event.preventDefault();
      input.focus();
      input.select();
    });

    var timer;
    input.addEventListener('input', function () {
      load();
      clearTimeout(timer);
      timer = setTimeout(show, 120);
    });
    input.addEventListener('focus', function () {
      load();
      show();
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        highlight(event.key === 'ArrowDown' ? active + 1 : active < 0 ? -1 : active - 1);
      } else if (event.key === 'Enter') {
        var links = list.querySelectorAll('.site-search__link');
        var link = links[Math.max(active, 0)];
        if (!list.hidden && link) link.click();
      } else if (event.key === 'Escape') {
        open(false);
      }
    });
    // close when clicking or tabbing away
    box.addEventListener('focusout', function (event) {
      if (!box.contains(event.relatedTarget)) open(false);
    });
    // keep focus on the input while clicking in the results
    list.addEventListener('mousedown', function (event) { event.preventDefault(); });
    // a link to a heading on the current page doesn't reload, so close the list
    list.addEventListener('click', function () { open(false); });
  }

  document.addEventListener('DOMContentLoaded', setUp);
})();
