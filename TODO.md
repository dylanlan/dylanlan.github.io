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

Site ideas. Posts are in `_posts/`, listed by `_layouts/blog.html`.

UX improvements:

18. Stop posts jumping as pictures load: post pictures don't declare their size.
    `scripts/upload_images.py` could record sizes in `_data` for the pages to use.
19. Add alt text: 104 of the 223 `<img>` tags in posts and pages have none, so screen readers and
    search get nothing from them.
20. Better link previews: use a large card with the header image (`_includes/head.html` uses a small
    one with the thumbnail).
21. Keyboard access: show a focus outline on the theme toggle (`_sass/devlopr/_theme-toggle.scss`
    removes it) and add a "Skip to content" link.
22. Press `/` to jump to the search box (`assets/js/search.js`).

Repo organization:

8. Move the records into a `_data` file with one template; `records.md` and `records-all.md` are
   about 2,400 lines of repeated HTML. Keep `records-all.md`: another project writes to it when
   analyzing potential new records, and its diff shows what to update on the records page, so that
   output has to stay usable. (It also has 7 image addresses containing `undefined`.)
9. Retire the Legend Marks page once `all-mark-data.csv` is the only mark file: removes
   `pages/legend-marks.md`, `_data/legend-marks.csv` and `assets/csv/legend-marks.csv`. Keep old URLs
   working and update `_data/urls.yml`, the Misc page and the link check.
11. Check whether anything outside the site uses `assets/txt`, and remove it if not. Keep the sheet
    music in `assets/pdf`: YouTube video descriptions link to it. Don't show it on the site.
23. Use one picture viewer: give `assets/js/image-viewer.js` captions and use it on albums, which
    removes lightGallery, jQuery and their CSS overrides.
24. Drop Nanobar (it only animates a bar after the page has loaded) and Icono (only the menu icon).
25. Fix the admin editor's upload folder: `admin/config.yml` saves pictures to `assets/img/posts`
    in the repo, not S3.
26. Add tests for the image viewer, page navigation, heading anchors and `upload_images.py`.
27. Remove generic theme files if no contributors are expected: `CONTRIBUTING.md`,
    `CODE_OF_CONDUCT.md` and `.github/workflows/greetings.yml`.

New features:

14. Playable Cursed Mail: click the word you think is blocked, and get a score.
15. Temuair timeline: posts and album pictures in one history, by year and Deoch.
16. Legend Mark Checklist: compare two Aislings (marks only one has, and marks both can still get).
17. "A random memory" on the home page: one captioned album picture, linking to its album.
28. Posts by year: a compact archive of every post on one page.
29. "On this day": show a post from the same date in an earlier year on the home page.
30. Aisling pages: each character's posts, legend marks and album pictures in one place.
31. Records search and filters, by item or holder (easier after 8).
32. Fill in What's New (`pages/whats-new.md`, still an empty outline) for returning players.

Suggested first: 19 and 23.

Old TODO:

- Low quality memories images
- Get new Dylanlan pic unstretched
- Unstretch cursed mail
- More item bank records (silk boots)
- Fill out memories pictures more, and descriptions?
- Fill out descriptions of old adventure posts
