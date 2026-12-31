# AGENTS.md

Notes for AI agents working in this repository.

## What this is

A Jekyll fan site for the MMORPG Dark Ages (in-game world: Temuair), published at
<https://www.dylanlan.ninja>. It started from the `devlopr` Jekyll theme, so some
theme leftovers remain.

## Deployment

- **GitHub Pages builds the site itself from `main`.** Pushing to `main` publishes.
- GitHub Pages runs Jekyll in safe mode: **custom `_plugins/` are ignored.** Only
  [plugins GitHub Pages supports](https://pages.github.com/versions/) work.
- The live site uses GitHub Pages' Jekyll version, which is older than the Jekyll 4
  installed by the local `Gemfile`. Avoid Jekyll 4-only features.

## Running and checking

```powershell
bundle install
./start.ps1   # jekyll serve --livereload, restarts when _config.yml changes
./clean.ps1   # removes build output and caches
```

- To check a change the way GitHub Pages will build it, run
  `bundle exec jekyll build --safe`. Output goes to `build/` (gitignored).
- Build time is mostly copying files. `assets/bower_components` is hand-vendored and
  trimmed to what the site serves; don't add a library's sources, demos or tests.
- Don't add `--incremental` back to `start.ps1`; it misses changes to some files.
- `npm test` runs the tests in `tests/` for the site's scripts (Node 24, after `npm install`). The same workflow runs them. The page
  tests run the real page's HTML and script tags in jsdom. Packages are only for
  tests: the site loads its scripts as plain files, with no bundling.
- `python -m unittest discover tests` tests `scripts/upload_images.py`; it needs
  Pillow, and never reaches AWS. The same workflow runs it.
- After editing `_data/all-mark-data.csv`, run `npm test`: `tests/data.test.js`
  checks for duplicates and unknown values or classes. Its links are checked against
  the built site by `check_links.py`, below.
- The checklist's level rules come from the CSV's `levelRange`: a range ending below
  99 (`1-25`) is closed by mastering, `94 to Grand Master` by advancing to a Medenian
  class, and `41+` by neither. Subclass marks are those in the `Subbing` `uniqueGroup`.
- `.github/workflows/check-site.yml` builds each push to `main` with GitHub Pages'
  Jekyll and fails on broken internal links or missing images. To run the same
  check locally: `python .github/scripts/check_links.py build` after a build. GitHub Pages is case-sensitive; Windows is not.
- `.github/workflows/external-links.yml` checks links to other websites weekly
  (`check_links.py build --external`). It fails only for links that are certainly
  dead; sites that refuse scripts are just listed.

## Layout

| Path | Contents |
|---|---|
| `scripts/upload_images.py` | Owner's tool: makes WebP copies of images, records the sizes of pictures in posts and records and uploads the images to S3. It writes to the live bucket, so test with `--dry-run` or `--no-upload` |
| `_posts/` | Blog posts |
| `pages/` | Standalone pages (guides, records, tools). URLs come from `permalink:`, or `/<file name>/` without one |
| `categories/` | One page per post category |
| `_layouts/`, `_includes/` | Templates. `base.html` is the page shell; `default.html` and `full-width.html` only set its options |
| `_sass/` | Theme styles. `devlopr.scss` imports the files in `devlopr/`, split by area; their order matters |
| `zz-search.json`, `assets/js/search.js` | Search bar: the index of page text, and the fuzzy matching. Headings are marked in the text so results can link to them; a heading with a button or tooltip in it needs an explicit `id` |
| `_data/clergy-2025.json`, `guilds-2025.json` | Tables on the temple clergy and guild members pages. Edit these; the downloads of the same names in `assets/` are templates generated from them |
| `_data/all-mark-data.csv` | Data for the legend mark checklist and the legend marks page. The page shows each mark with an `example`, a screenshot under `legend-marks/` in S3; `aisling` and `deoch` say whose it is and when. `assets/csv/all-mark-data.csv`, which the page loads, is a template generated from it |
| `_data/urls.yml` | Named internal links, used as `{{ site.data.urls.<key> }}` |
| `_data/greetings.yml` | Greetings typed out on the home page, one picked at random |
| `_data/memories/`, `memories/` | Photo albums ("Memories"). Their images are under `gallery/` in S3 |
| `memory-pictures.json`, `assets/js/random-memory.js` | "A Random Memory" on the home page: a list of every captioned album picture, one of which is shown, linking to `#picture=<file>` on its album (`assets/js/memory-link.js` opens it). It takes albums from the pages with `layout: memories`, whose data is named after the page file |
| `assets/` | CSS, JS, images, data files and vendored `bower_components` |

## Bootstrap

The site runs Bootstrap 5.3 but keeps its Bootstrap 4 look through
`assets/css/bootstrap-compat.css`, which loads after Bootstrap. Bootstrap also
loads after `main.css`, so a theme rule with the same specificity as a Bootstrap
one loses; put such overrides in the compat file. Use `data-bs-*` attributes.

## Scripts

`_layouts/compress.html` squashes each page onto one line, so use `/* */`, never
`//`, for comments in inline scripts. Only album pages load jQuery 4, for
lightGallery (`_includes/memories-album.html`); write other scripts without it.
DataTables 3 (guild members, temple clergy, legend marks) doesn't need it either:
`new DataTable('#id', {...})`.

## Posts

```yaml
---
layout: post
title: Example Festival
date: 2027-01-15
categories: [events, adventures]
permalink: /events/2027/01/15/example-festival/
thumbnail: thumbnails/example-festival-thumbnail.webp
header: thumbnails/example-festival-header.webp
---
```

- `thumbnail` and `header` are paths relative to `img_url` in `_config.yml`.
- After adding pictures to a post, `python scripts/upload_images.py --no-upload`
  records their sizes in `_data/image-sizes.json`, so the page doesn't jump as they
  load. `_includes/size_images.html` adds them; don't edit the file by hand.
- The URL date comes from `date`, not from the file name.
- Link to other pages through `_data/urls.yml` where an entry exists.
- Images are hosted in S3, not in this repository. Don't add images to
  `assets/img/`; the owner uploads them to the bucket. Never hardcode the bucket URL: write
  `{{ site.img_url }}/path/to/image.png` in posts, pages and templates. S3 paths are case-sensitive.

## Hiding from search

Add `search: false` to the front matter of a post or page (jokes, work in
progress) to leave it out of the search bar. It is still published and can be
linked to. `sitemap: false` separately leaves it out of `sitemap.xml`.

## Categories

- **The first category is the primary one.** Use a specific category where one fits
  (`events`, `college`, `news`, `religion`), and `adventures` only for general
  adventures that fit nothing else. Others in use: `awakening`, `letters`, `guides`,
  `wedding`, `low level` (stories with Protein) and `troupe` (anything with the Suomi
  Troupe). A name with a space
  needs a list, `categories: [low level]`, and a `permalink:` using `low-level`.
- A new category needs a page, `categories/<name>.md`, or its links will 404:

  ```yaml
  ---
  layout: category
  title: <name>
  category: <name>
  permalink: /posts/categories/<name>/
  ---
  ```

- The default permalink puts *every* category in the URL. For a post with two
  categories, set `permalink:` using only the primary one, as above.

## Keeping old URLs working

- When a post's URL changes, list the old one under `redirect_from:`
  (`jekyll-redirect-from`), and update `_data/urls.yml`.
- `/blog/...` was renamed to `/posts/...`. Category and author pages use
  `redirect_from`; the listing pages have stubs in `redirects/`.
- `adventure` was renamed to `adventures`. Older posts redirect from both
  `/adventure/...` and, if moved to another category, `/adventures/...`. Keep those
  entries.

## Things to watch

- GitHub Pages can publish files in the root even without front matter. Add any new
  repository-only file (docs, scripts, config) to `exclude:` in `_config.yml`.
- Posts and pages are written in the owner's voice, with in-game terms and
  characters. Don't rewrite prose or fill in "Coming soon" notes unless asked.
