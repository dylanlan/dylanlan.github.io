### dylanlan.ninja - a nerdy and nostalgic passion project


## Running locally

1. Install Ruby: https://jekyllrb.com/docs/installation/
2. Run `bundle install`
3. Run `./start.ps1`, then open http://localhost:4000. It reloads the browser as you
   edit, and restarts the server when `_config.yml` changes. Elsewhere than Windows,
   run `bundle exec jekyll serve --livereload`.

`./clean.ps1` removes the build output and caches.

Pushing to `main` publishes the site through GitHub Pages. See [AGENTS.md](AGENTS.md)
for how the project is laid out.

## Licence

This site started from the [devlopr](https://github.com/sujaykundu777/devlopr-jekyll)
Jekyll theme, which is available under the
[MIT License](https://github.com/sujaykundu777/devlopr-jekyll/blob/master/LICENSE).
This repository's own [LICENSE](LICENSE) file has the full terms.
