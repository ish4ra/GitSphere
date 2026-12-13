// Shared GitHub-Markdown layout kit: navigation, tabs, page headers and
// footers, compact leaderboard tables and helpers that pool rankings across
// countries. Everything here renders with GitHub's sanitized Markdown/HTML
// subset only — no styles, scripts or external services — so pages look the
// same in light and dark themes, on desktop and on mobile.

import { REPOSITORY_URL } from '../core/identity.js';
import { COUNTRIES } from '../countries.js';
import { MODES as RANKING_MODES } from '../rankings/build.js';
import {
  avatarUrl,
  escapeHtml,
  formatNumber,
  MODE_META,
  profileUrl,
  relative,
  repositoryUrl,
  STATUS_LABELS,
  truncate,
} from './format.js';
import { REGION_INDEX } from './regions.js';

export const MODES = ['repositories', 'developers', 'contributors'];

/** Cross-country leaderboards and comparison views. */
export const GLOBAL = Object.freeze({
  hub: 'rankings/global/README.md',
  repositories: 'rankings/global/repositories.md',
  repositoriesByForks: 'rankings/global/repositories-by-forks.md',
  languages: 'rankings/global/languages.md',
  developers: 'rankings/global/developers.md',
  contributors: 'rankings/global/contributors.md',
  contributorsByPullRequests: 'rankings/global/contributors-by-pull-requests.md',
  contributorsByReviews: 'rankings/global/contributors-by-reviews.md',
  countries: Object.freeze({
    repositories: 'rankings/global/countries-by-stars.md',
    developers: 'rankings/global/countries-by-followers.md',
    contributors: 'rankings/global/countries-by-contributions.md',
  }),
});

/** The value each mode is ranked by. */
export const METRICS = Object.freeze({
  repositories: { label: 'Stars', unit: 'stars', emoji: '★', of: (entry) => entry.stars || 0 },
  developers: { label: 'Followers', unit: 'followers', emoji: '👥', of: (entry) => entry.followers || 0 },
  contributors: { label: 'Contributions', unit: 'public contributions', emoji: '🔥', of: (entry) => entry.contributions?.public || 0 },
});

/**
 * Countries are compared on the combined metric of their top SCORE_DEPTH
 * entries, so countries with longer lists (developers go to 1,000) are not
 * favoured merely for having more rows.
 */
export const SCORE_DEPTH = 100;

/**
 * The most entries a country list holds per mode (top 100 repositories, top
 * 1,000 developers or contributors). A count equal to the cap means the list
 * is full — it is never a country's total population on GitHub.
 */
export const LIST_CAP = Object.freeze(Object.fromEntries(MODES.map((mode) => [mode, RANKING_MODES[mode].limit])));

/** Column header for a country's listed-entry count, e.g. "Listed / max 1,000". */
export function listedHeader(mode, label = 'Listed') {
  return `${label}<br><sub>max ${formatNumber(LIST_CAP[mode])}</sub>`;
}

/** Column header for a country score, e.g. "Followers / top-100 sum". */
export function scoreHeader(mode, { emoji = false } = {}) {
  return `${emoji ? `${METRICS[mode].emoji} ` : ''}${METRICS[mode].label}<br><sub>top-${SCORE_DEPTH} sum</sub>`;
}

/** Plain-language definition of a country score. */
export function scoreExplanation(mode) {
  return `sum of ${METRICS[mode].unit} across each country’s ${SCORE_DEPTH} highest-ranked ${MODE_META[mode].noun} (all of them, if fewer are listed)`;
}

/**
 * One short note that defines the "Listed" count and the top-100 sum, so
 * neither is mistaken for a national total.
 */
export function capNote(mode, { listed = true } = {}) {
  const cap = formatNumber(LIST_CAP[mode]);
  const noun = MODE_META[mode].noun;
  const parts = [];
  if (listed) parts.push(`<b>Listed</b> is how many ${noun} a country’s page ranks, capped at the top ${cap} — not the country’s total ${noun} on GitHub. A full list shows ${cap}.`);
  const beyond = LIST_CAP[mode] > SCORE_DEPTH ? `, and listed ${noun} ranked below #${SCORE_DEPTH},` : '';
  parts.push(`<b>${METRICS[mode].label} (top-${SCORE_DEPTH} sum)</b> adds up the ${METRICS[mode].unit} of only the ${SCORE_DEPTH} highest-ranked ${noun} per country; ${noun} outside the list${beyond} are not counted. It compares countries’ top tiers, not national totals.`);
  return `<sub>ℹ️ ${parts.join(' ')}</sub>`;
}

export function countryScore(mode, ranking) {
  let total = 0;
  for (const entry of (ranking?.entries || []).slice(0, SCORE_DEPTH)) total += METRICS[mode].of(entry);
  return total;
}

export function dot(status) {
  return (STATUS_LABELS[status] || STATUS_LABELS.building).dot;
}

export function medal(rank) {
  return ['🥇', '🥈', '🥉'][rank - 1] || String(rank);
}

const EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];

/** A text bar (Unicode block elements) that inherits the theme's text colour. */
export function bar(value, max, width = 10) {
  if (!max || !(value > 0)) return '';
  const eighths = Math.max(1, Math.round((value / max) * width * 8));
  return `${'█'.repeat(Math.floor(eighths / 8))}${EIGHTHS[eighths % 8]}`;
}

/** The anchor GitHub generates for a heading. */
export function anchor(heading) {
  return String(heading).trim().toLowerCase().replace(/[^\p{L}\p{N}\- _]/gu, '').replace(/ /g, '-');
}

const SITE = [
  ['home', '🏠', 'Home', 'README.md'],
  ['repositories', MODE_META.repositories.emoji, 'Repositories', MODE_META.repositories.directory],
  ['developers', MODE_META.developers.emoji, 'Developers', MODE_META.developers.directory],
  ['contributors', MODE_META.contributors.emoji, 'Contributors', MODE_META.contributors.directory],
  ['regions', '🌐', 'Regions', REGION_INDEX],
  ['leaderboards', '🏆', 'Leaderboards', GLOBAL.hub],
];

/** One line of site navigation; it wraps naturally on narrow screens. */
export function siteNav(file, current = null) {
  return SITE.map(([id, emoji, label, target]) => (id === current
    ? `<b>${emoji} ${label}</b>`
    : `<a href="${relative(file, target)}">${emoji} ${label}</a>`)).join(' &nbsp;·&nbsp; ');
}

/**
 * A header-only table renders as a row of bordered cells on GitHub: used as
 * tabs. The current tab is bold text, the others are links.
 */
export function tabs(file, items) {
  const cells = items.map((item) => {
    // Compact labels keep three tabs within a phone-width screen.
    const label = `${item.emoji}<br><sub>${item.current ? `<b>${item.label}</b>` : item.label}</sub>${item.note != null ? `<br><sub>${item.note}</sub>` : ''}`;
    return item.current ? label : `<a href="${relative(file, item.target)}">${label}</a>`;
  });
  return [`| ${cells.join(' | ')} |`, `| ${cells.map(() => ':---:').join(' | ')} |`];
}

export function modeTabs(file, current, targetFor, noteFor = () => null) {
  return tabs(file, MODES.map((mode) => ({
    emoji: MODE_META[mode].emoji,
    label: MODE_META[mode].short,
    target: targetFor(mode),
    current: mode === current,
    note: noteFor(mode),
  })));
}

export function pageHeader(file, { title, subtitle = null, breadcrumb = null, nav = null, below = [] }) {
  return [
    '<div align="center">',
    '',
    `<a href="${relative(file, 'README.md')}"><img src="${relative(file, 'assets/brand/gitsphere-mark.svg')}" width="44" height="44" alt="GitSphere"></a>`,
    '',
    `# ${title}`,
    '',
    ...(breadcrumb ? [`<sub>${breadcrumb}</sub>`, ''] : []),
    ...(subtitle ? [subtitle, ''] : []),
    ...(nav ? [nav, ''] : []),
    ...below,
    ...(below.length ? [''] : []),
    '</div>',
    '',
  ];
}

export function pageFooter(file, links = []) {
  const all = [
    ...links,
    `<a href="${relative(file, 'README.md')}">GitSphere home</a>`,
    `<a href="${relative(file, 'docs/METHODOLOGY.md')}">Methodology</a>`,
    `<a href="${REPOSITORY_URL}">Source</a>`,
  ];
  return ['', '---', '', `<p align="center"><sub>${all.join(' &nbsp;·&nbsp; ')}</sub></p>`, ''];
}

export function backToTop() {
  return '<sub><a href="#top">↑ Back to top</a></sub>';
}

/** Flag and name linking to a country's page for one mode. */
export function countryLink(file, mode, country, { markdown = false } = {}) {
  const target = relative(file, MODE_META[mode].page(country.slug));
  return markdown
    ? `${country.flag} [${escapeHtml(country.name)}](${target})`
    : `${country.flag} <a href="${target}">${escapeHtml(country.name)}</a>`;
}

/** Inline list of country links, separated by middots; wraps on mobile. */
export function countryList(file, mode, countries) {
  return countries.map((country) => countryLink(file, mode, country)).join(' · ');
}

// ---------------------------------------------------------------------------
// Pooled cross-country leaderboards.

/** Entries from many countries, each with its country, best first. */
export function pooled(rankings, mode, { countries = COUNTRIES, value = METRICS[mode].of } = {}) {
  const items = [];
  const seen = new Set();
  for (const country of countries) {
    for (const entry of rankings[mode].get(country.code)?.entries || []) {
      const key = String(mode === 'repositories' ? entry.name : entry.login).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ entry, country });
    }
  }
  const label = (item) => (mode === 'repositories' ? item.entry.name : item.entry.login).toLowerCase();
  return items.sort((a, b) => value(b.entry) - value(a.entry) || label(a).localeCompare(label(b)));
}

/** Pooled entries, best first, limited — avoids sorting everything when only the top is needed. */
export function top(rankings, mode, limit, options = {}) {
  return pooled(rankings, mode, options).slice(0, limit);
}

function repositoryCell(repo, { description = true } = {}) {
  const text = description ? truncate(repo.description, 90) : '';
  return `<img src="${avatarUrl({ login: repo.owner?.login }, 20)}" width="20" height="20" alt=""> <a href="${repositoryUrl(repo.name)}"><b>${escapeHtml(repo.name)}</b></a>${repo.archived ? ' <sub>archived</sub>' : ''}${text ? `<br><sub>${escapeHtml(text)}</sub>` : ''}`;
}

function userCell(user) {
  return `<img src="${avatarUrl(user, 20)}" width="20" height="20" alt=""> <a href="${profileUrl(user.login)}"><b>${escapeHtml(truncate(user.name || user.login, 40))}</b></a> <sub>&#64;${escapeHtml(user.login)}</sub>`;
}

/**
 * Markdown leaderboard of pooled entries.
 * columns: optional extra numeric columns [{ label, of }] after the main metric.
 */
export function leaderboard(file, mode, items, { country = true, description = true, metric = null, columns = [], empty = 'No entries yet.' } = {}) {
  if (!items.length) return [`> ${empty}`, ''];
  const main = metric || { label: mode === 'repositories' ? '★ Stars' : METRICS[mode].label, of: METRICS[mode].of };
  const extra = mode === 'repositories' && !columns.length ? [{ label: 'Language', text: (entry) => escapeHtml(entry.language || '—'), align: ':--' }] : columns;
  const header = ['#', mode === 'repositories' ? 'Repository' : 'Developer', main.label, ...extra.map((column) => column.label), ...(country ? ['Country'] : [])];
  const align = ['--:', ':--', '--:', ...extra.map((column) => column.align || '--:'), ...(country ? [':--'] : [])];
  const lines = [`| ${header.join(' | ')} |`, `| ${align.join(' | ')} |`];
  items.forEach((item, index) => {
    const cells = [
      medal(index + 1),
      mode === 'repositories' ? repositoryCell(item.entry, { description }) : userCell(item.entry),
      `<b>${formatNumber(main.of(item.entry))}</b>`,
      ...extra.map((column) => (column.text ? column.text(item.entry) : formatNumber(column.of(item.entry)))),
      ...(country ? [countryLink(file, mode, item.country)] : []),
    ];
    lines.push(`| ${cells.join(' | ')} |`);
  });
  lines.push('');
  return lines;
}
