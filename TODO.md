New TODO:

Legend Mark Checklist ideas. The page is `pages/legend-mark-checklist.md`, with
`assets/js/legend-mark-checklist-v2.js`, `assets/js/legend-mark-matcher.js`,
`assets/css/legend-mark-checklist-v2.css` and data in `assets/csv/all-mark-data.csv`.
Choices are saved in `localStorage` under `legendChecklistV2`
(`{last, recent, aislings: {name: {manual, classOverride, subclass}}, plan, ignored}`).
The legacy checklist stays as it is.

1. "Before it's too late" view (done): marks still available that would be lost by mastering,
   subclassing or advancing to Medenian, with a count and the reason on each mark.
2. Wishlist (done): a star button on unacquired marks (beside the ignore button), saved per
   Aisling and per plan (unlike `ignored`, which is global). Add a "Wishlist" status tab,
   and show whether the wishlisted public marks fit in the free legend slots (255 limit,
   public marks only; one per exclusive group, and warn if two starred marks share a group).
3. Backup and sharing: "Export" downloads the whole `legendChecklistV2` store as JSON,
   "Import" validates it and asks before replacing or merging. A "Share plan" button copies
   a URL holding the class, subclass and ticked marks of a planned character (compact,
   in the `#` fragment; key marks by text, not row number, since CSV rows move). Opening a
   shared link must not overwrite the visitor's own plan without asking.
4. One-click ignore for groups: ignore every unacquired mark of a color (orange, brown) or
   of the selected category, with a confirm showing the count, and Undo.
5. Link "acquired from" to site guides: where it matches a page here, link it in the hover
   card. Needs a mapping (a new CSV column, or `_data/urls.yml` keys). On touch screens
   the card has to stay open long enough to tap the link.
6. What changed since last time: keep the last legend lines seen for each Aisling, and
   after a load or Refresh list the newly earned marks. Nothing to show on a first load.
7. Remember filters: keep status, visibility, category and collapsed categories across
   reloads (not the search text).

Later, needs data first: level / insight requirements per mark, as new CSV columns.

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


