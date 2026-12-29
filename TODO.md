New TODO:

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

1. Level and insight requirements per mark: needs new CSV columns first. Would allow an
   "available to me now" view using the Aisling's level and insight.
2. Move rules into the CSV: level-locked marks are listed by name in `legend-mark-rules.js`, so renaming one
   in the CSV silently breaks its rule.

Site ideas. Posts are in `_posts/`, listed by `_layouts/blog.html`.

UX improvements:

3. DONE (`assets/js/image-viewer.js`). Tap screenshots in posts to enlarge them: game text is tiny on phones. Album pages already use
   lightGallery (`_includes/memories-album.html`, which loads jQuery); posts have no viewer.
4. DONE (it already was: `assets/css/main.scss`, below 600px). Stack the two-column tables in `pages/links.md` and `pages/misc.md` on phones.
5. DONE (`assets/js/page-nav.js`). Long pages (`pages/records.md`, `links.md`, `legend-marks.md`): add a "back to top" button and a
   jump menu that stays on screen.
6. DONE. Theme toggle in `_includes/header.html` has no accessible name (screen readers say "checkbox").
7. Fix or retire `pages/records-all.md`: 7 image addresses contain `undefined`, and the main
   navigation pages don't link to it. The link check skips it.

Repo organization:

8. Move the records into a `_data` file with one template; `records.md` and `records-all.md` are
   about 2,400 lines of repeated HTML.
9. Retire the Legend Marks page once `all-mark-data.csv` is the only mark file: removes
   `pages/legend-marks.md`, `_data/legend-marks.csv` and `assets/csv/legend-marks.csv`. Keep old URLs
   working and update `_data/urls.yml`, the Misc page and the link check.
10. DONE. Remove theme leftovers: contact form, newsletter, comments and sidebar includes, the unused
    `products` collection, the placeholder `SECURITY.md` and issue templates.
11. Check for unused files: nothing in the repo links to the sheet music in `assets/pdf` (20 MB) or
    to `assets/txt`. Check for outside links before removing. (Idea 13 would use the PDFs.)
12. DONE (`_layouts/base.html`, `_sass/devlopr/`). Merge the shared parts of `_layouts/default.html` and `full-width.html`, and split
    `_sass/devlopr.scss` (about 1,250 lines) by area.

New features:

13. Music page: each song's video beside its sheet music PDF.
14. Playable Cursed Mail: click the word you think is blocked, and get a score.
15. Temuair timeline: posts and album pictures in one history, by year and Deoch.
16. Legend Mark Checklist: compare two Aislings (marks only one has, and marks both can still get).
17. "A random memory" on the home page: one captioned album picture, linking to its album.

Suggested first: 3, 8 and 13.

Old TODO:

- Low quality memories images
- Get new Dylanlan pic unstretched
- Unstretch cursed mail
- More item bank records (silk boots)
- Fill out memories pictures more, and descriptions?
- Fill out descriptions of old adventure posts
