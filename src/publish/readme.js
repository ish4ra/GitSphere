// Root README: the GitSphere landing page. Generated on every pipeline run;
// edit this template rather than README.md.

import { PROJECT_DESCRIPTION, PROJECT_TAGLINE, REPOSITORY_URL } from '../core/identity.js';
import { COUNTRIES } from '../countries.js';
import { regionGrid } from './explore.js';
import { compactNumber, formatDate, formatNumber, MODE_META, relative, STATUS_LABELS } from './format.js';
import { anchor, countryLink, countryScore, GLOBAL, leaderboard, LIST_CAP, medal, MODES, SCORE_DEPTH, scoreHeader, siteNav, top } from './layout.js';
import { rankCountries } from './pages.js';
import { REGION_INDEX } from './regions.js';

const CARDS = ['repositories', 'developers', 'contributors'];

/**
 * Freshness is derived only from real API runs. Offline publication and the
 * one-time migration never count as a refresh.
 */
export function freshness(summary) {
  const success = summary?.lastSuccessfulRefresh;
  const last = summary?.lastRun;
  if (!success) return '<b>Awaiting first live refresh</b> — current rankings were carried over from the previous dataset and are pending revalidation';
  const text = `Last successful refresh <b>${formatDate(success)}</b>`;
  if (!last) return text;
  // Older summaries folded scan health into the progress reason.
  const legacyHealth = typeof last.progress === 'string' && last.progress.startsWith('health:');
  const madeProgress = last.ok || legacyHealth;
  const healthIssue = last.healthy === false ? last.healthIssues?.[0] : legacyHealth ? last.progress.slice('health:'.length) : null;
  if (!madeProgress && Date.parse(last.startedAt) > Date.parse(success)) return `${text} · ⚠️ latest run made no progress (${last.progress})`;
  if (healthIssue) return `${text} · ⚠️ scan health check failing (${healthIssue})`;
  return text;
}

export function renderRootReadme(summary, { rankings = null } = {}) {
  const modes = summary?.modes || {};
  const scans = summary?.scans || {};

  const card = (mode) => {
    const meta = MODE_META[mode];
    const stats = modes[mode] || { countriesWithResults: 0, entries: 0, counts: {} };
    return [
      '<td width="33%" align="center" valign="top">',
      `<a href="./${meta.directory}">`,
      '<picture>',
      `<source media="(prefers-color-scheme: dark)" srcset="./assets/brand/card-${mode}-dark.svg">`,
      `<img src="./assets/brand/card-${mode}-light.svg" width="100%" alt="${meta.title}: ${meta.tagline}">`,
      '</picture>',
      '</a>',
      '<br>',
      `<a href="./${meta.directory}"><b>Browse ${COUNTRIES.length} countries →</b></a>`,
      '<br>',
      `<sub>${formatNumber(stats.entries)} ${meta.noun} ranked (top ${formatNumber(LIST_CAP[mode])} per country max) · ${formatNumber(stats.countriesWithResults)} countries with results</sub>`,
      '</td>',
    ].join('\n');
  };

  const statusRow = (mode) => {
    const counts = modes[mode]?.counts || {};
    const cells = ['published', 'provisional', 'building', 'stale', 'empty', 'blocked'].map((status) => formatNumber(counts[status] || 0));
    return `| ${MODE_META[mode].title} | ${cells.join(' | ')} | ${formatNumber(counts.total || COUNTRIES.length)} |`;
  };

  const lines = [
    '<div align="center">',
    '',
    '<picture>',
    '<source media="(prefers-color-scheme: dark)" srcset="./assets/brand/banner-dark.svg">',
    `<img src="./assets/brand/banner-light.svg" width="100%" alt="GitSphere — ${PROJECT_TAGLINE}">`,
    '</picture>',
    '',
    `### ${PROJECT_TAGLINE}`,
    '',
    PROJECT_DESCRIPTION,
    '',
    `<a href="${REPOSITORY_URL}/actions/workflows/pipeline.yml"><img src="${REPOSITORY_URL}/actions/workflows/pipeline.yml/badge.svg" alt="Pipeline status"></a>`,
    '',
    `<sub>${siteNav('README.md', 'home')}</sub>`,
    '',
    '</div>',
    '',
    '<br>',
    '',
    '<table>',
    '<tr>',
    ...CARDS.map(card),
    '</tr>',
    '</table>',
    '',
    '<div align="center">',
    '',
    `<sub>${freshness(summary)} · ${formatNumber(COUNTRIES.length)} countries and territories · Star scan verified to <b>${scans.repositories?.verifiedFloor != null ? `${formatNumber(scans.repositories.verifiedFloor)}★` : '—'}</b> · Follower scan verified to <b>${scans.followers?.verifiedFloor != null ? formatNumber(scans.followers.verifiedFloor) : '—'}</b></sub>`,
    '',
    '</div>',
    '',
    ...(rankings ? discovery(rankings) : []),
    '## 📊 Coverage',
    '',
    `| Ranking | ${['published', 'provisional', 'building', 'stale', 'empty', 'blocked'].map((status) => `${STATUS_LABELS[status].dot} ${STATUS_LABELS[status].label}`).join(' | ')} | Total |`,
    '| :-- | --: | --: | --: | --: | --: | --: | --: |',
    ...CARDS.map(statusRow),
    '',
    'Every country has exactly one status per ranking. **Published** means coverage was established by the scans; **Provisional** rankings are verified results while deeper discovery continues. Nothing is presented as complete unless the scan establishes it.',
    '',
    '## 🧭 How it works',
    '',
    '- **Country attribution** comes from the public GitHub profile location — of the repository owner or of the developer — resolved by one shared, population-aware gazetteer of 250 countries and territories, 5,800+ subdivisions and 700,000+ places with native and alternate names. Ambiguous locations such as `Portland` or `Georgia` are never forced into a country.',
    '- **Repositories** are discovered by a continuous global scan of public non-fork repositories in descending star order, recursively partitioned by stars and creation time to work within GitHub’s 1,000-result search window, plus per-country location discovery for smaller ecosystems.',
    '- **Developers** are ranked by public follower count. Organizations are excluded.',
    `- **List caps:** each country lists at most its top ${formatNumber(LIST_CAP.repositories)} repositories, ${formatNumber(LIST_CAP.developers)} developers and ${formatNumber(LIST_CAP.contributors)} contributors. A count at the cap means the list is full, not that the country has only that many. Country comparisons add up each country’s top ${SCORE_DEPTH} entries only.`,
    '- **Contributors** are ranked by public contributions over a rolling 12-month window (contribution-calendar total minus restricted private contributions), measured independently of follower rankings.',
    '- Every candidate is re-verified by stable GitHub node ID before publication, so renamed, transferred, deleted and relocated repositories and accounts are handled.',
    '',
    '## 📦 Data',
    '',
    '| Resource | Description |',
    '| :-- | :-- |',
    '| [`docs/METHODOLOGY.md`](./docs/METHODOLOGY.md) | Attribution, discovery, certification and status rules |',
    '| [`data/summary.json`](./data/summary.json) | Global coverage and status summary |',
    '| [`data/`](./data/) | Repository rankings (`data/<CC>.json`), `data/developers/`, `data/contributors/` |',
    '| [`geography/`](./geography/) | Generated gazetteer (Countries States Cities Database, GeoNames) |',
    '| [`docs/ROADMAP.md`](./docs/ROADMAP.md) | What comes next |',
    '',
    '<details>',
    '<summary><b>Run locally</b></summary>',
    '',
    '```bash',
    'npm run check                 # syntax check + tests',
    'GITHUB_TOKEN=… npm run pipeline   # one bounded pipeline run',
    'npm run publish               # regenerate pages from saved state',
    '```',
    '',
    'Requires Node.js 22+. No dependencies, databases or paid services.',
    '',
    '</details>',
    '',
    '## 📄 License',
    '',
    'GitSphere code is released under the [MIT License](./LICENSE). Geography data: Countries States Cities Database (ODbL-1.0) and GeoNames (CC BY 4.0). Ranking data is derived from public GitHub profiles and repositories. GitSphere is an independent open-source project and is not affiliated with or endorsed by GitHub.',
  ];
  return lines.join('\n');
}


const FILE = 'README.md';

/** Landing-page discovery: find a country, then the global leaderboards. */
function discovery(rankings) {
  const link = (target, label) => `<a href="${relative(FILE, target)}">${label}</a>`;
  const popular = rankCountries('repositories', rankings.repositories).filter((item) => item.score > 0).slice(0, 12);
  const azLinks = MODES.map((mode) => link(`${MODE_META[mode].directory}#${anchor('🔤 A–Z index')}`, MODE_META[mode].short)).join(' · ');
  const lines = [
    '## 🌐 Find a country',
    '',
    ...regionGrid(FILE, { extra: `${link(REGION_INDEX, '📚<br><b>All regions</b>')}<br><sub>one-page index</sub>` }),
  ];
  if (popular.length) {
    lines.push(`**Most active:** ${popular.map((item) => countryLink(FILE, 'repositories', item.country)).join(' · ')}`, '');
  }
  lines.push(
    `<sub>Prefer alphabetical? A–Z index for ${azLinks}. Tip: open the outline menu (☰) at the top of any page, or press <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>F</kbd>.</sub>`,
    '',
    '## 🏆 Global leaderboards',
    '',
    `<sub>Pooled from every country. ${link(GLOBAL.hub, 'All leaderboards and sort options →')}</sub>`,
    '',
    '### ⭐ Top repositories',
    '',
    ...leaderboard(FILE, 'repositories', top(rankings, 'repositories', 10), { description: false }),
    `<sub>${link(GLOBAL.repositories, 'Top 100 →')} &nbsp;·&nbsp; ${link(GLOBAL.repositoriesByForks, 'by forks')} &nbsp;·&nbsp; ${link(GLOBAL.languages, 'by language')}</sub>`,
    '',
    '### 👥 Top developers',
    '',
    ...leaderboard(FILE, 'developers', top(rankings, 'developers', 10)),
    `<sub>${link(GLOBAL.developers, 'Top 100 →')}</sub>`,
    '',
    '### 🔥 Top contributors',
    '',
    ...leaderboard(FILE, 'contributors', top(rankings, 'contributors', 10)),
    `<sub>${link(GLOBAL.contributors, 'Top 100 →')} &nbsp;·&nbsp; ${link(GLOBAL.contributorsByPullRequests, 'by pull requests')} &nbsp;·&nbsp; ${link(GLOBAL.contributorsByReviews, 'by code reviews')}</sub>`,
    '',
    '### 🌐 Leading countries',
    '',
    `<sub>Each figure is a top-${SCORE_DEPTH} sum: the stars, followers or contributions of only a country’s ${SCORE_DEPTH} highest-ranked repositories, developers or contributors — not a national total. Sort the full scoreboard by ${link(GLOBAL.countries.repositories, '★ stars')}, ${link(GLOBAL.countries.developers, '👥 followers')} or ${link(GLOBAL.countries.contributors, '🔥 contributions')}.</sub>`,
    '',
    `| # | Country | ${MODES.map((mode) => scoreHeader(mode, { emoji: true })).join(' | ')} |`,
    '| --: | :-- | --: | --: | --: |',
    ...popular.slice(0, 10).map((item, index) => `| ${medal(index + 1)} | ${countryLink(FILE, 'repositories', item.country)} | **${compactNumber(item.score)}** | ${MODES.slice(1).map((mode) => {
      const score = countryScore(mode, rankings[mode].get(item.country.code));
      return score ? compactNumber(score) : '—';
    }).join(' | ')} |`),
    '',
  );
  return lines;
}
