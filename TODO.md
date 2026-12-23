New TODO:

1. Automatic checks on GitHub (implemented; still to confirm on GitHub)
    - `.github/workflows/check-site.yml` builds the site and runs `.github/scripts/check_links.py`.
    - After the first push, check the Actions tab shows "Check site" passing.
2. Fix the phone layout
    - At 360px wide, pages are 16px wider than the screen, which cuts off the right edge of the dark/light toggle.
    - Likely cause: Bootstrap `.row` negative margins (-15px) inside `.main-container`, which is 100% wide below 800px (`assets/css/main.scss`).
    - Check several page types at 360px, plus desktop widths, for no sideways scrolling.
3. Faster page loads
    - Add `loading="lazy"` to gallery thumbnails (`_includes/gallery-layout.html`).
    - Load lightGallery (and jquery-mousewheel, jquery.easing) only on gallery pages, not every page (`_includes/head.html`). jQuery must still load before the inline gallery script.
    - Check the lightbox still opens on each gallery, and look for other scripts that not every page needs.
4. More tidying (confirm the list with me before deleting)
    - Unused hosting files: `Dockerfile`, `docker-compose-*.yml`, `netlify.toml`, `firebase.json`, `.firebaserc`, `nginx/`, `Procfile`, `app.json`, `config.ru`, and `.github/workflows/deploy.yml` with `DEPLOY_STRATEGY` (it deploys nothing).
    - Remove their entries under `exclude:` in `_config.yml`.
    - Styles left from the old search overlay ("Search Overlay" / `.search-form-container` in `_sass/devlopr.scss`).
5. Stop the admin editor saving images into the repo
    - `admin/config.yml` has `media_folder: assets/img/posts`, but images now live in S3 (`img_url` in `_config.yml`).
    - `admin/` isn't published, and the `jekyll-admin` gem also provides a local editor. Ask me whether I use either; if not, remove them.
6. Match local builds to the live site
    - Local builds use Jekyll 4.4.1, but GitHub Pages builds with 3.10.
    - Option A: use the `github-pages` gem in the `Gemfile` so local matches live (simplest; check it works on Windows with Ruby 3.3).
    - Option B: deploy with GitHub Actions so the live site can use Jekyll 4.
    - Compare the built output before and after.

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


