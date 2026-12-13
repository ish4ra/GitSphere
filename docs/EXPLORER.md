# GitSphere Explorer

The Explorer is a static web app for browsing every GitSphere ranking. It is served free by GitHub Pages and has no backend, database or paid service. Live site (once Pages is enabled): <https://ish4ra.github.io/GitSphere/>.

## What it does

- **Search everything** from any page (<kbd>/</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>K</kbd>): countries (names, aliases, ISO codes), all ranked repositories, developers and contributors. A result opens the person or repository highlighted in their country's leaderboard.
- **Countries** as cards or a sortable table, filtered by text, region and an optional **A–Z letter bar**. They sort by name, total stars, repositories, top repository, followers, developers, contributions, contributors or region, ascending or descending.
- **Country leaderboards** for repositories (stars, forks, name, language, recently pushed, newest), developers (followers, public repos, username, name) and contributors (contributions, commits, PRs, reviews, issues, followers). Each has a text filter and, for repositories, a language filter.
- **World leaderboards**: the top 1,000 of each ranking across all countries, filterable by region, country and language.
- Every filter and sort is kept in the URL, so views can be bookmarked and shared.
- Dark-first theme that follows the OS setting by default, with a System → Dark → Light toggle. Responsive layout with a bottom navigation bar on phones. Accessible: keyboard navigation, skip link, `aria-sort`, reduced-motion and forced-colors support.

## How it is built

| Path | Role |
| :-- | :-- |
| `site/` | The app: `index.html`, `css/app.css`, `js/main.js` (views), `js/lib.js` (pure sort/filter/search/routing logic, unit-tested), `js/data.js` (fetching). Plain ES modules, no framework, no build tooling. |
| `src/site/build.js`, `scripts/build-site.js` | Read `data/**` (read-only) and write `_site/`: slim per-country lists, compact global search indexes, global top-1,000 lists and `meta.json` with per-country aggregates. Brand artwork is copied byte for byte. |
| `src/site/regions.js` | UN M49 continental regions for every country. |
| `.github/workflows/pages.yml` | Builds and deploys `_site/` to GitHub Pages. |
| `tests/site.test.js` | Unit and integration tests (part of `npm test`). |
| `scripts/site/smoke.js` | Headless-browser smoke test, desktop and phone (run in CI). |

Every data file URL carries a build id, a content hash of the data and the site code. A deploy is therefore never mixed with cached files from an earlier one. Open tabs check `meta.json` every 5 minutes and when they regain focus. If a newer build is live, they offer a one-click refresh.

## Staying fresh automatically

The pipeline commits data with the built-in `GITHUB_TOKEN`. GitHub never starts `push`-triggered workflows for those commits, so `pages.yml` doesn't depend on `push` for data. It uses:

1. `workflow_run` on **GitSphere pipeline** and **Sync geography** completing on `main`. This event comes from the run finishing, not from the token's push, so it is not suppressed. The job always checks out the latest `main`.
2. `push` to `main` for human commits that touch the site, data or brand.
3. A schedule every 6 hours as a safety net, plus manual `workflow_dispatch`.

`pages.yml` has read-only repository access. Only its deploy job gets `pages: write` and `id-token: write`, and it never takes the data-writer lock.

## Local preview

```bash
npm run site:build      # writes _site/ (git-ignored)
npm run site:preview    # http://127.0.0.1:4173/
```

Browser smoke test (optional locally, always in CI):

```bash
npm install --no-save --no-package-lock playwright@1.63.0
npx playwright install chromium
npm run site:smoke
```

## One-time setup

**Settings → Pages → Build and deployment → Source: GitHub Actions.** Without this, the deploy job fails while everything else keeps working.

## Rollback

- Stop deploying: **Settings → Pages → Unpublish site**, or disable the *Explorer site* workflow in the Actions tab. The Markdown rankings and the data pipeline are unaffected.
- Revert the code: `git revert -m 1 <merge-commit>` on `main`.
