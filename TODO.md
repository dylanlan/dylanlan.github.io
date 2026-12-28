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

Old TODO:

- Low quality memories images
- Get new Dylanlan pic unstretched
- Unstretch cursed mail
- More item bank records (silk boots)
- Fill out memories pictures more, and descriptions?
- Fill out descriptions of old adventure posts
- Link blog posts together more?
