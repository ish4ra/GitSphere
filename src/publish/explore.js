// Browsing and comparison views across countries: the region index, one
// overview per region, worldwide leaderboards and country scoreboards.
// GitHub Markdown has no interactive sorting, so each useful ordering is a
// pre-rendered page and the pages link to one another like sort tabs.

import { COUNTRIES } from '../countries.js';
import {
  compactNumber,
  escapeHtml,
  formatNumber,
  MODE_META,
  relative,
  repositoryUrl,
  truncate,
} from './format.js';
import {
  anchor,
  bar,
  countryLink,
  countryScore,
  dot,
  GLOBAL,
  leaderboard,
  LIST_CAP,
  medal,
  METRICS,
  MODES,
  pageFooter,
  pageHeader,
  pooled,
  SCORE_DEPTH,
  scoreExplanation,
  scoreHeader,
  siteNav,
  tabs,
  top,
} from './layout.js';
import { rankCountries } from './pages.js';
import { REGION_INDEX, REGIONS } from './regions.js';

const LEADERBOARD_SIZE = 100;

function provisionalNote(file) {
  return `<sub>Pooled from every country’s ranking. Countries marked 🟡 provisional are still being discovered, so these lists can still grow. See the <a href="${relative(file, 'docs/METHODOLOGY.md')}">methodology</a>.</sub>`;
}

// ---------------------------------------------------------------------------
// Region index: the fastest way to find a country.

function regionGrid(file, { extra = null } = {}) {
  const cells = REGIONS.map((region) => `<td align="center" width="25%"><a href="${relative(file, region.page)}">${region.emoji}<br><b>${region.name}</b></a><br><sub>${formatNumber(region.countries.length)} countries</sub></td>`);
  if (extra) cells.push(`<td align="center" width="25%">${extra}</td>`);
  const rows = [];
  for (let index = 0; index < cells.length; index += 4) rows.push(['<tr>', ...cells.slice(index, index + 4), '</tr>'].join('\n'));
  return ['<table>', ...rows, '</table>', ''];
}

export { regionGrid };

export function renderRegionIndex(rankings) {
  const file = REGION_INDEX;
  const lines = [
    ...pageHeader(file, {
      title: '🌐 Browse by region',
      subtitle: `${formatNumber(COUNTRIES.length)} countries and territories in ${REGIONS.length} regions. Open a region for side-by-side comparisons and regional leaders, or pick a country below.`,
      nav: `<sub>${siteNav(file, 'regions')}</sub>`,
    }),
    ...regionGrid(file, { extra: `<a href="${relative(file, MODE_META.repositories.directory)}#${anchor('🔤 A–Z index')}">🔤<br><b>A–Z index</b></a><br><sub>all ${formatNumber(COUNTRIES.length)}</sub>` }),
    `<p align="center"><sub>Country links open <b>${MODE_META.repositories.title}</b>; every country page has tabs for ${MODE_META.developers.title} and ${MODE_META.contributors.title}. The dot is the repository ranking status.</sub></p>`,
    '',
  ];
  for (const region of REGIONS) {
    lines.push(
      `## ${region.emoji} ${region.name}`,
      '',
      `<sub>${formatNumber(region.countries.length)} countries and territories · <a href="${relative(file, region.page)}">Region overview and leaders →</a></sub>`,
      '',
      '| Subregion | Countries |',
      '| :-- | :-- |',
      ...region.subregions.map((subregion) => `| **${escapeHtml(subregion.name)}** | ${subregion.countries.map((country) => `${countryLink(file, 'repositories', country)}${(rankings.repositories.get(country.code)?.entries.length ? '' : ' <sub>(no results yet)</sub>')}`).join(' · ')} |`),
      '',
    );
  }
  lines.push(...pageFooter(file, [`<a href="${relative(file, GLOBAL.hub)}">🏆 Leaderboards</a>`]));
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Region overview pages.

function compareCell(file, mode, ranking, country) {
  const count = ranking?.entries.length || 0;
  return `${dot(ranking?.status)} <a href="${relative(file, MODE_META[mode].page(country.slug))}">${count ? formatNumber(count) : '—'}</a>`;
}

export function renderRegionPage(region, rankings) {
  const file = region.page;
  const switcher = REGIONS.map((other) => (other.id === region.id
    ? `<b>${other.emoji} ${other.name}</b>`
    : `<a href="${relative(file, other.page)}">${other.emoji} ${other.name}</a>`)).join(' · ');
  const totals = MODES.map((mode) => {
    const entries = region.countries.reduce((sum, country) => sum + (rankings[mode].get(country.code)?.entries.length || 0), 0);
    const withResults = region.countries.filter((country) => rankings[mode].get(country.code)?.entries.length).length;
    return { mode, entries, withResults };
  });

  const lines = [
    ...pageHeader(file, {
      title: `${region.emoji} ${region.name}`,
      breadcrumb: `<a href="${relative(file, 'README.md')}">GitSphere</a> › <a href="${relative(file, REGION_INDEX)}">Regions</a> › ${region.name}`,
      subtitle: `${formatNumber(region.countries.length)} countries and territories · ${region.subregions.map((subregion) => escapeHtml(subregion.name)).join(' · ')}`,
      nav: `<sub>${switcher}</sub>`,
      below: tabs(file, totals.map((item) => ({
        emoji: MODE_META[item.mode].emoji,
        label: MODE_META[item.mode].short,
        target: `${region.page}#${anchor(`${MODE_META[item.mode].emoji} Top ${MODE_META[item.mode].noun} in ${region.name}`)}`,
        current: false,
        note: `${formatNumber(item.entries)} ranked · ${formatNumber(item.withResults)} countries`,
      }))),
    }),
    `## 🏆 Regional leaders`,
    '',
    provisionalNote(file),
    '',
  ];
  for (const mode of MODES) {
    lines.push(
      `### ${MODE_META[mode].emoji} Top ${MODE_META[mode].noun} in ${region.name}`,
      '',
      ...leaderboard(file, mode, top(rankings, mode, 10, { countries: region.countries }), { description: false }),
    );
  }

  lines.push(
    '## 📋 Compare countries',
    '',
    `Every country of ${region.name} side by side. Select a count to open that ranking; the dot is its status. Countries are sorted by the ${scoreExplanation('repositories')}.`,
    '',
    `<sub>ℹ️ Counts are list sizes, not national totals: each country lists at most its top ${formatNumber(LIST_CAP.repositories)} repositories, ${formatNumber(LIST_CAP.developers)} developers and ${formatNumber(LIST_CAP.contributors)} contributors, so a full list shows the cap.</sub>`,
    '',
  );
  for (const subregion of region.subregions) {
    if (region.subregions.length > 1) lines.push(`### ${escapeHtml(subregion.name)}`, '');
    lines.push(
      `| Country | ⭐ Repositories<br><sub>max ${formatNumber(LIST_CAP.repositories)}</sub> | ${scoreHeader('repositories', { emoji: true })} | 👥 Developers<br><sub>max ${formatNumber(LIST_CAP.developers)}</sub> | 🔥 Contributors<br><sub>max ${formatNumber(LIST_CAP.contributors)}</sub> |`,
      '| :-- | --: | --: | --: | --: |',
      ...rankCountries('repositories', rankings.repositories, subregion.countries).map(({ country, score }) => `| ${countryLink(file, 'repositories', country)} | ${compareCell(file, 'repositories', rankings.repositories.get(country.code), country)} | ${score ? compactNumber(score) : '—'} | ${compareCell(file, 'developers', rankings.developers.get(country.code), country)} | ${compareCell(file, 'contributors', rankings.contributors.get(country.code), country)} |`),
      '',
    );
  }
  lines.push(...pageFooter(file, [`<a href="${relative(file, REGION_INDEX)}">🌐 All regions</a>`, `<a href="${relative(file, GLOBAL.hub)}">🏆 Leaderboards</a>`]));
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Worldwide leaderboards.

const SORTS = {
  repositories: [
    { label: 'Stars', emoji: '★', target: GLOBAL.repositories },
    { label: 'Forks', emoji: '🍴', target: GLOBAL.repositoriesByForks },
    { label: 'Languages', emoji: '🧩', target: GLOBAL.languages },
  ],
  contributors: [
    { label: 'Contributions', emoji: '🔥', target: GLOBAL.contributors },
    { label: 'Pull requests', emoji: '🔀', target: GLOBAL.contributorsByPullRequests },
    { label: 'Code reviews', emoji: '👀', target: GLOBAL.contributorsByReviews },
  ],
  countries: MODES.map((mode) => ({ label: METRICS[mode].label, emoji: METRICS[mode].emoji, target: GLOBAL.countries[mode] })),
};

function sortTabs(file, sorts) {
  return ['<sub><b>Sort by</b></sub>', '', ...tabs(file, sorts.map((sort) => ({ ...sort, current: sort.target === file })))];
}

function leaderboardPage(file, { title, subtitle, sorts = null, body }) {
  return [
    ...pageHeader(file, {
      title,
      subtitle,
      nav: `<sub>${siteNav(file, 'leaderboards')}</sub>`,
      below: sorts ? sortTabs(file, sorts) : [],
    }),
    ...body,
    ...pageFooter(file, [`<a href="${relative(file, GLOBAL.hub)}">🏆 All leaderboards</a>`, `<a href="${relative(file, REGION_INDEX)}">🌐 Regions</a>`]),
  ].join('\n');
}

export function renderGlobalPages(rankings) {
  const pages = new Map();
  const repos = pooled(rankings, 'repositories');
  const contributors = pooled(rankings, 'contributors');
  const c = (entry) => entry.contributions || {};

  pages.set(GLOBAL.repositories, leaderboardPage(GLOBAL.repositories, {
    title: '⭐ Top 100 repositories worldwide',
    subtitle: 'The most-starred repositories across every country GitSphere ranks.',
    sorts: SORTS.repositories,
    body: [provisionalNote(GLOBAL.repositories), '', ...leaderboard(GLOBAL.repositories, 'repositories', repos.slice(0, LEADERBOARD_SIZE))],
  }));

  const byForks = [...repos].sort((a, b) => (b.entry.forks || 0) - (a.entry.forks || 0) || (b.entry.stars || 0) - (a.entry.stars || 0));
  pages.set(GLOBAL.repositoriesByForks, leaderboardPage(GLOBAL.repositoriesByForks, {
    title: '🍴 Top 100 repositories by forks',
    subtitle: 'The most-forked repositories among every repository GitSphere ranks.',
    sorts: SORTS.repositories,
    body: [provisionalNote(GLOBAL.repositoriesByForks), '', ...leaderboard(GLOBAL.repositoriesByForks, 'repositories', byForks.slice(0, LEADERBOARD_SIZE), {
      metric: { label: '🍴 Forks', of: (entry) => entry.forks || 0 },
      columns: [{ label: '★ Stars', of: (entry) => entry.stars || 0 }, { label: 'Language', text: (entry) => escapeHtml(entry.language || '—'), align: ':--' }],
    })],
  }));

  pages.set(GLOBAL.languages, leaderboardPage(GLOBAL.languages, {
    title: '🧩 Top repositories by language',
    subtitle: 'Every ranked repository grouped by its primary language.',
    sorts: SORTS.repositories,
    body: languageBody(GLOBAL.languages, repos),
  }));

  pages.set(GLOBAL.developers, leaderboardPage(GLOBAL.developers, {
    title: '👥 Top 100 developers worldwide',
    subtitle: 'GitHub users with the most followers across every country GitSphere ranks. Organizations are excluded.',
    body: [provisionalNote(GLOBAL.developers), '', ...leaderboard(GLOBAL.developers, 'developers', top(rankings, 'developers', LEADERBOARD_SIZE), {
      columns: [{ label: 'Public repos', of: (entry) => entry.publicRepos || 0 }],
    })],
  }));

  const contributorViews = [
    [GLOBAL.contributors, '🔥 Top 100 contributors worldwide', 'Public contributions over a rolling 12-month window, across every country GitSphere ranks.', { label: 'Contributions', of: (entry) => c(entry).public || 0 }, [{ label: 'PRs', of: (entry) => c(entry).pullRequests || 0 }, { label: 'Reviews', of: (entry) => c(entry).reviews || 0 }]],
    [GLOBAL.contributorsByPullRequests, '🔀 Top 100 by pull requests', 'Ranked contributors with the most public pull requests in the rolling 12-month window.', { label: 'PRs', of: (entry) => c(entry).pullRequests || 0 }, [{ label: 'Contributions', of: (entry) => c(entry).public || 0 }, { label: 'Reviews', of: (entry) => c(entry).reviews || 0 }]],
    [GLOBAL.contributorsByReviews, '👀 Top 100 by code reviews', 'Ranked contributors with the most public pull-request reviews in the rolling 12-month window.', { label: 'Reviews', of: (entry) => c(entry).reviews || 0 }, [{ label: 'Contributions', of: (entry) => c(entry).public || 0 }, { label: 'PRs', of: (entry) => c(entry).pullRequests || 0 }]],
  ];
  for (const [file, title, subtitle, metric, columns] of contributorViews) {
    const items = [...contributors].sort((a, b) => metric.of(b.entry) - metric.of(a.entry) || (c(b.entry).public || 0) - (c(a.entry).public || 0)).filter((item) => metric.of(item.entry) > 0);
    pages.set(file, leaderboardPage(file, {
      title,
      subtitle,
      sorts: SORTS.contributors,
      body: [provisionalNote(file), '', ...leaderboard(file, 'contributors', items.slice(0, LEADERBOARD_SIZE), { metric, columns })],
    }));
  }

  for (const mode of MODES) pages.set(GLOBAL.countries[mode], countryScoreboard(mode, rankings));
  pages.set(GLOBAL.hub, globalHub(rankings, { repos, contributors }));
  return pages;
}

function languageBody(file, repos) {
  const groups = new Map();
  for (const item of repos) {
    const language = item.entry.language;
    if (!language) continue;
    if (!groups.has(language)) groups.set(language, { items: [], stars: 0, countries: new Set() });
    const group = groups.get(language);
    group.items.push(item);
    group.stars += item.entry.stars || 0;
    group.countries.add(item.country.code);
  }
  const ordered = [...groups].sort((a, b) => b[1].items.length - a[1].items.length || b[1].stars - a[1].stars || a[0].localeCompare(b[0]));
  if (!ordered.length) return ['> No entries yet.', ''];
  const shown = ordered.slice(0, 30);
  const max = shown[0][1].items.length;
  const lines = [
    '## 📊 Languages at a glance',
    '',
    '| # | Language | Repositories | | Combined ★ | Countries | Most-starred |',
    '| --: | :-- | --: | :-- | --: | --: | :-- |',
    ...shown.map(([language, group], index) => `| ${index + 1} | **${escapeHtml(language)}** | ${formatNumber(group.items.length)} | ${bar(group.items.length, max, 8)} | ${compactNumber(group.stars)} | ${formatNumber(group.countries.size)} | <a href="${repositoryUrl(group.items[0].entry.name)}">${escapeHtml(truncate(group.items[0].entry.name, 36))}</a> |`),
    '',
    `<sub>${formatNumber(ordered.length)} languages in total; the ${shown.length} most common are shown.</sub>`,
    '',
    '## 🏅 Top 10 per language',
    '',
  ];
  for (const [language, group] of ordered.slice(0, 20)) {
    lines.push(
      '<details>',
      `<summary><b>${escapeHtml(language)}</b> — ${formatNumber(group.items.length)} repositories · ★ ${compactNumber(group.stars)}</summary>`,
      '',
      ...leaderboard(file, 'repositories', group.items.slice(0, 10), { description: false, columns: [{ label: '🍴 Forks', of: (entry) => entry.forks || 0 }] }),
      '</details>',
      '',
    );
  }
  return lines;
}

function countryScoreboard(sortMode, rankings) {
  const file = GLOBAL.countries[sortMode];
  const rows = COUNTRIES.map((country) => ({
    country,
    scores: Object.fromEntries(MODES.map((mode) => [mode, countryScore(mode, rankings[mode].get(country.code))])),
  }));
  const ranked = rows.filter((row) => row.scores[sortMode] > 0).sort((a, b) => b.scores[sortMode] - a.scores[sortMode] || a.country.name.localeCompare(b.country.name));
  const missing = rows.filter((row) => !(row.scores[sortMode] > 0));
  const max = ranked[0]?.scores[sortMode] || 0;
  const cell = (row, mode) => (row.scores[mode] ? (mode === sortMode ? `**${compactNumber(row.scores[mode])}**` : compactNumber(row.scores[mode])) : '—');
  const body = [
    `Sorted by **${METRICS[sortMode].label.toLowerCase()}** — the ${scoreExplanation(sortMode)}. Country links open that ranking.`,
    '',
    `<sub>ℹ️ Every column is a top-${SCORE_DEPTH} sum: only each country’s ${SCORE_DEPTH} highest-ranked repositories, developers or contributors are added up; everyone outside them is not counted. Use these figures to compare countries’ top tiers, not as national totals.</sub>`,
    '',
    `| # | Country | | ${MODES.map((mode) => scoreHeader(mode, { emoji: true })).join(' | ')} |`,
    '| --: | :-- | :-- | --: | --: | --: |',
    ...ranked.map((row, index) => `| ${medal(index + 1)} | ${countryLink(file, sortMode, row.country)} | ${bar(row.scores[sortMode], max, 8)} | ${cell(row, 'repositories')} | ${cell(row, 'developers')} | ${cell(row, 'contributors')} |`),
    '',
  ];
  if (missing.length) {
    body.push(`<sub><b>No ${MODE_META[sortMode].noun} ranked yet (${formatNumber(missing.length)}):</b> ${missing.map((row) => countryLink(file, sortMode, row.country)).join(' · ')}</sub>`, '');
  }
  return leaderboardPage(file, {
    title: '🌐 Country scoreboard',
    subtitle: `${formatNumber(COUNTRIES.length)} countries and territories, pre-sorted three ways.`,
    sorts: SORTS.countries,
    body,
  });
}

function globalHub(rankings, { repos, contributors }) {
  const file = GLOBAL.hub;
  const link = (target, label) => `<a href="${relative(file, target)}">${label}</a>`;
  const body = [
    '## 🧭 Views',
    '',
    'GitHub Markdown cannot sort tables, so each useful ordering is its own page. Pick a view, then switch the sort with the tabs at the top of each page.',
    '',
    '| View | Sort by |',
    '| :-- | :-- |',
    `| ⭐ **Top 100 repositories** worldwide | ${link(GLOBAL.repositories, '★ Stars')} · ${link(GLOBAL.repositoriesByForks, '🍴 Forks')} · ${link(GLOBAL.languages, '🧩 Language')} |`,
    `| 👥 **Top 100 developers** worldwide | ${link(GLOBAL.developers, '👥 Followers')} |`,
    `| 🔥 **Top 100 contributors** worldwide | ${link(GLOBAL.contributors, '🔥 Contributions')} · ${link(GLOBAL.contributorsByPullRequests, '🔀 Pull requests')} · ${link(GLOBAL.contributorsByReviews, '👀 Code reviews')} |`,
    `| 🌐 **Country scoreboard** — all ${formatNumber(COUNTRIES.length)} compared | ${link(GLOBAL.countries.repositories, '★ Stars')} · ${link(GLOBAL.countries.developers, '👥 Followers')} · ${link(GLOBAL.countries.contributors, '🔥 Contributions')} |`,
    `| 🌐 **By region** — leaders and side-by-side comparisons | ${REGIONS.map((region) => link(region.page, `${region.emoji} ${region.name}`)).join(' · ')} |`,
    '',
    '## 🥇 Podiums',
    '',
    provisionalNote(file),
    '',
    '### ⭐ Repositories',
    '',
    ...leaderboard(file, 'repositories', repos.slice(0, 5), { description: false }),
    '### 👥 Developers',
    '',
    ...leaderboard(file, 'developers', top(rankings, 'developers', 5)),
    '### 🔥 Contributors',
    '',
    ...leaderboard(file, 'contributors', contributors.slice(0, 5)),
  ];
  return leaderboardPage(file, {
    title: '🏆 Leaderboards',
    subtitle: 'Worldwide rankings pooled from every country, and pre-sorted views to compare countries.',
    body,
  });
}
