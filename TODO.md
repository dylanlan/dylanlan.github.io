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
The legacy checklist stays as it is unless item 10 is picked.

1. "Has a guide" filter (done): show only marks with a link in `acquiredFrom` or `details` (`hasLink` in
   the script), and ideally the ones without, to see which still need a guide.
2. Level and insight requirements per mark: needs new CSV columns first. Would allow an
   "available to me now" view using the Aisling's level and insight.
3. Fold the buttons away (done): move "Export backup", "Import backup" and "Clear my ticked marks" into
   one collapsed "Saved data" section.
4. Trim the Status filter (done): it has eight buttons. Put "Everything" and "Unavailable" behind "More".
5. Shorten the intro (done): after a first visit, collapse the two paragraphs into "How this works".
6. Split the script (done): separate files for rules, rendering and saved data. It must still work as
   plain script tags, since GitHub Pages does no bundling.
7. Add tests: Node tests for class detection, subclass rules and legend matching, run in
   `.github/workflows/check-site.yml`. The matcher, rules and storage files already export for
   Node; `indexMarks(rows)` and `analyze(data)` in the rules file need no page.
8. Check the CSV automatically in that workflow: duplicate marks, unknown classes, broken links,
   and script rules that name marks missing from the CSV.
9. Move rules into the CSV: level-locked marks are listed by name in `legend-mark-rules.js`, so renaming one
   in the CSV silently breaks its rule.
10. Retire the legacy checklist (`assets/js/legend-mark-checklist.js` and its page), if it's no
    longer needed.

Old TODO:

- Legend Mark Checklist page!
    - Double check matching logic & export/import
    - Drop downs for first and second class? Auto fill from legend marks?
    - Cross out marks that can't be obtained from other classes or exclusive groups?
- Clean up remote repo size
    - DELETE IMAGES FROM REMOTE GIT HISTORY - NEED GITHUB SUPPORT TO DELETE THE PULL REQUEST REFS?
- Low quality gallery images
- Get new Dylanlan pic unstretched
- Unstretch cursed mail
- More item bank records (silk boots)
- Fill out gallery pictures more, and descriptions?
- Fill out descriptions of old adventure posts
- Link blog posts together more?
- Add Github actions??
- Add a dead-link-detector??
- investigate commented out things? Subscribe emails, search bar, comment section, etc???


