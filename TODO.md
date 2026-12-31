# New TODO:

Legend Mark Checklist ideas. The page is `pages/legend-mark-checklist.md`, with
`assets/css/legend-mark-checklist-v2.css`, data in `_data/all-mark-data.csv` and,
in `assets/js/`, loaded in this order:

- `legend-mark-matcher.js`: matches the API's legend text to CSV marks.
- `legend-mark-rules.js`: class detection, subclassing and which marks can still be got.
- `legend-mark-storage.js`: `localStorage` and the backup format.
- `legend-mark-view.js`: draws the summary, filters, list and mark cards.
- `legend-mark-checklist-v2.js`: page state, loading Aislings and what the controls do.

Choices are saved in `localStorage` under `legendChecklistV2`
(`{last, recent, aislings: {name: {manual, classOverride, subclass}}, plan, ignored}`).

1. Level and AB requirements per mark

Site ideas. Posts are in `_posts/`, listed by `_layouts/blog.html`.

UX improvements:

2. Records pages: `pages/records.md` has over 100 pictures and none load lazily. Add
   `loading="lazy"` and their sizes (as posts have), so the page loads fast and doesn't jump.
3. Respect "reduce motion": the typed greeting, smooth scrolling and hover lifts all ignore it.
4. Follow the system's light or dark setting on a first visit (`assets/js/mode-switcher.js`
   always starts dark).
5. Search results link to the top of a page. Link to the nearest heading instead, which matters
   on long pages such as records and links.
6. Show a picture count on each album card on the Memories page.
7. Posts page: add the category list at the top, so readers can filter without opening a post.
8. Below each post, replace the "Useful Links" box (it repeats the top menu) and make
   "Categories" full width.
9. Tidy the Posts page numbering: the "Last" link goes to an odd `/#/` address, and the
   buttons are small to tap on phones.
10. 404 page: offer a search box filled in from the missing address.
11. Print styles for the guides (install, quality of life, college): hide the menu and floating
    buttons, and print dark text on white.


Repo organization:

12. Delete the empty `github_star_button.html` and `github_fork_button.html` includes and their
    uses in `_includes/hero.html`.
13. Decide on the author page (`_layouts/author.html`, `_authors/`, `_data/authors.yml`): no
    layout or include links to it. Remove it (with a redirect to About) or link to it.
14. Remove unused settings from `_config.yml` (`show_author_*`, `github_username`, the commented
    out minify and archive blocks).
15. Clean up `_includes/head.html`: the Internet Explorer comments, the `keywords` meta tag and the
    commented out stylesheet.
16. Trim the `Gemfile`: check whether `devlopr`, `backports`, `jekyll-gist` and the pinned old
    `bundler` are still needed.
17. Serve DataTables and Papa Parse from one place, with version and integrity checks. Four pages
    repeat the CDN tags; an include would hold them.
18. `assets/js/aisling-legends.js`: fetch the years together, handle a failed fetch (the current
    `try` can't catch it) and add a test.
19. Keep the years of profile data in one `_data` list, so adding a year doesn't mean editing
    the script.
20. Format and lint the scripts in CI (Prettier and ESLint), with an `.editorconfig` to settle
    the mix of CRLF and LF line endings (plus `.gitattributes`).
21. Check the album data in the tests: every picture has a file name, no duplicates, and each
    overview entry has its page and data file.


New features:

22. "Copy link" in the album viewer, using the `#picture=` address that "A Random Memory" uses.
23. "Another one" button on "A Random Memory", to show a different picture without reloading.
24. A random post button on the Posts page.
25. Filter and search the Memories captions, for example by Deoch mass or a friend's name.
26. A Deoch and Temuair date converter: give a real date, get the in-game date, and the reverse.
27. Legend Mark Checklist: a "what to do next" list of the marks still open, with level-locked
    ones first.
28. Legend Mark Checklist: progress bars per category.
29. Legend Mark Checklist: a printable or copyable list of an Aisling's missing marks.
30. Legend Mark Checklist: a daily quest tracker, ticking off the "Daily Quest" marks done today
    and clearing the ticks the next day.
31. A glossary of Temuair terms, shown as hover notes in posts, for readers new to the game.


# Old TODO:

- Low quality memories images
- Get new Dylanlan pic unstretched
- Unstretch cursed mail
- More item bank records (silk boots)
- Fill out memories pictures more, and descriptions?
- Fill out descriptions of old adventure posts
