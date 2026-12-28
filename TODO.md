New TODO:

Legend Mark Checklist ideas. The page is `pages/legend-mark-checklist.md`, with
`assets/css/legend-mark-checklist-v2.css`, data in `assets/csv/all-mark-data.csv` and,
in `assets/js/`, loaded in this order:

- `legend-mark-matcher.js`: matches the API's legend text to CSV marks.
- `legend-mark-rules.js`: class detection, subclassing and which marks can still be got.
- `legend-mark-storage.js`: `localStorage` and the backup format.
- `legend-mark-view.js`: draws the summary, filters, list and mark cards.
- `legend-mark-checklist-v2.js`: page state, loading Aislings and what the controls do.

Choices are saved in `localStorage` under `legendChecklistV2`
(`{last, recent, aislings: {name: {manual, classOverride, subclass}}, plan, ignored}`).

1. Level and insight requirements per mark: needs new CSV columns first. Would allow an
   "available to me now" view using the Aisling's level and insight.
2. Move rules into the CSV: level-locked marks are listed by name in `legend-mark-rules.js`, so renaming one
   in the CSV silently breaks its rule.
Site ideas. Posts are in `_posts/`, listed by `_layouts/blog.html`.

3. Post previews (done): the blog list cards show each post's `summary`, or else the start of
   its first paragraph.
4. Linking between posts (done): `_includes/post_links.html` adds previous / next links and
   up to three more posts of the same first category under each post.
5. Page headings (done): every page has one `<h1>`. `_layouts/page.html` adds the page's
   `title` unless the content has exactly one `#` heading of its own; `_includes/demote_h1.html`
   turns the other `#` headings (and those in posts) into `<h2 class="h1">`.
6. Weekly external link check: a scheduled GitHub Action that reports dead links to other
   websites without failing the site build. `.github/scripts/check_links.py` skips them today.
   Some sites (Fandom, WineHQ) answer 403 to scripts, so don't count that as dead.
7. Drop jQuery: `_includes/head.html` loads it on every page, but only
   `assets/js/mode-switcher.js` and `_includes/gallery-layout.html` (lightGallery) use it.
   Rewrite the switcher without it, and load jQuery from the gallery layout only.
8. Visitor counts: add a privacy-friendly counter such as GoatCounter in
   `_includes/head.html`, for the live site only. The owner has to sign up first and give
   the site code.

Old TODO:

- Low quality gallery images
- Get new Dylanlan pic unstretched
- Unstretch cursed mail
- More item bank records (silk boots)
- Fill out gallery pictures more, and descriptions?
- Fill out descriptions of old adventure posts
- Link blog posts together more?
