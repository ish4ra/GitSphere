// Country ranking pages and per-mode country directories.

import { COUNTRIES } from '../countries.js';
import { STALE_AFTER_DAYS_BY_MODE, STATUSES } from '../rankings/build.js';
import {
  avatarUrl,
  compactNumber,
  escapeHtml,
  formatDate,
  formatNumber,
  MODE_META,
  profileUrl,
  relative,
  repositoryUrl,
  STATUS_LABELS,
  statusText,
  truncate,
} from './format.js';
import {
  anchor,
  backToTop,
  bar,
  capNote,
  countryLink,
  countryScore,
  dot,
  GLOBAL,
  LIST_CAP,
  listedHeader,
  medal,
  METRICS,
  modeTabs,
  pageFooter,
  pageHeader,
  scoreExplanation,
  scoreHeader,
  siteNav,
} from './layout.js';
import { REGION_INDEX, REGIONS, regionOf } from './regions.js';

/** Ranks shown as rich rows (avatars, descriptions); later ranks are compact. */
export const RICH_ROWS = 100;
/** Compact rows are grouped into collapsible bands of this many ranks. */
const BAND = 250;

const capitalize = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

// ---------------------------------------------------------------------------
// Country pages.

function countryHeader(file, ranking, rankings) {
  const { mode, country } = ranking;
  const meta = MODE_META[mode];
  const place = regionOf(country.code);
  const breadcrumb = [
    `<a href="${relative(file, 'README.md')}">GitSphere</a>`,
    `<a href="${relative(file, meta.directory)}">${meta.title}</a>`,
    ...(place ? [`<a href="${relative(file, place.region.page)}">${place.region.emoji} ${place.region.name}</a>`, escapeHtml(place.subregion.name)] : []),
  ].join(' › ');
  return pageHeader(file, {
    title: `${country.flag} ${escapeHtml(country.name)}`,
    breadcrumb,
    below: modeTabs(
      file,
      mode,
      (item) => MODE_META[item].page(country.slug),
      (item) => {
        const other = item === mode ? ranking : rankings?.[item]?.get(country.code);
        return other ? `${dot(other.status)} ${other.entries.length ? formatNumber(other.entries.length) : '—'}` : null;
      },
    ),
  });
}

function topLanguage(entries) {
  const counts = new Map();
  for (const entry of entries) if (entry.language) counts.set(entry.language, (counts.get(entry.language) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || null;
}

function summaryTable(ranking, published) {
  const meta = MODE_META[ranking.mode];
  const metric = METRICS[ranking.mode];
  const total = ranking.entries.reduce((sum, entry) => sum + metric.of(entry), 0);
  const cap = LIST_CAP[ranking.mode];
  const full = ranking.entries.length >= cap;
  const columns = [
    ['Status', statusText(ranking.status)],
    [`${capitalize(meta.noun)} listed`, `<b>${formatNumber(ranking.entries.length)}</b>&nbsp;<sub>of&nbsp;max&nbsp;${formatNumber(cap)}</sub>`],
    [`${metric.label} of listed`, ranking.entries.length ? `${ranking.mode === 'repositories' ? '★ ' : ''}${compactNumber(total)}` : '—'],
    ...(ranking.mode === 'repositories' ? [['Top language', escapeHtml(topLanguage(ranking.entries) || '—')]] : []),
    ['Oldest verification', published.verifiedOn ? formatDate(published.verifiedOn) : '—'],
    ['Data', `<a href="${published.dataLink}">JSON</a>`],
  ];
  // A wrapping line of label/value pairs rather than a table, so it never
  // needs horizontal scrolling on narrow screens.
  return [
    '<div align="center">',
    '',
    columns.map(([label, value]) => `<sub>${label.replace(/ /g, '&nbsp;')}</sub>&nbsp;${value.includes('<') ? value : value.replace(/ /g, '&nbsp;')}`).join(' &nbsp;·&nbsp; '),
    '',
    ...(full ? [`<sub>ℹ️ This list stops at the top ${formatNumber(cap)} ${meta.noun}; ${meta.noun} ranked lower are not shown or counted. It is not the country’s total on GitHub.</sub>`, ''] : []),
    ...(ranking.coverage.legacyEntriesPendingRevalidation
      ? [`> **Not yet re-verified.** ${formatNumber(ranking.coverage.legacyEntriesPendingRevalidation)} of these entries were carried over from the previous dataset and are pending revalidation against the GitHub API. Dates show when each entry was last observed.`, '']
      : []),
    '</div>',
    '',
  ];
}

export function renderCountryPage(ranking, published, { rankings = null } = {}) {
  const mode = ranking.mode;
  const file = MODE_META[mode].page(ranking.country.slug);
  const lines = [
    ...countryHeader(file, ranking, rankings),
    ...summaryTable(ranking, { ...published, dataLink: relative(file, MODE_META[mode].data(ranking.country.code)) }),
  ];

  if (!ranking.entries.length) {
    lines.push(...emptyState(ranking));
  } else if (mode === 'repositories') {
    lines.push(`## ${MODE_META[mode].emoji} ${MODE_META[mode].title}`, '', ...repositoryTable(ranking), ...languageView(ranking));
  } else if (mode === 'developers') {
    lines.push(`## ${MODE_META[mode].emoji} ${MODE_META[mode].title}`, '', ...developerTable(ranking), ...cityView(ranking));
  } else {
    lines.push(`## ${MODE_META[mode].emoji} ${MODE_META[mode].title}`, '', ...contributorTable(ranking), ...contributorViews(ranking));
  }
  lines.push(...coverageSection(ranking), ...neighbours(file, ranking), ...countryFooter(file, ranking));
  return lines.join('\n');
}

function emptyState(ranking) {
  const text = {
    building: 'Discovery for this country is still running. Results appear here automatically as soon as attributable entries are found and verified.',
    empty: 'Discovery finished without finding any public GitHub profile whose location attributes unambiguously to this country. GitSphere does not fabricate or guess results.',
    blocked: 'Discovery for this country is failing repeatedly and is being investigated. Existing checkpoints are preserved.',
  }[ranking.status] || 'No entries yet.';
  return ['> ' + text, ''];
}

function repositoryTable(ranking) {
  const lines = [
    '<table>',
    '<thead><tr><th align="right">#</th><th align="left">Repository</th><th align="right">Stars</th><th align="right">Forks</th><th align="left">Language</th></tr></thead>',
    '<tbody>',
  ];
  for (const [index, repo] of ranking.entries.entries()) {
    const owner = repo.owner || {};
    const description = truncate(repo.description, 120);
    lines.push(
      '<tr>',
      `<td align="right">${medal(index + 1)}</td>`,
      `<td><img src="${avatarUrl({ login: owner.login }, 20)}" width="20" height="20" alt=""> <a href="${repositoryUrl(repo.name)}"><b>${escapeHtml(repo.name)}</b></a>${repo.archived ? ' <sub>archived</sub>' : ''}${description ? `<br><sub>${escapeHtml(description)}</sub>` : ''}</td>`,
      `<td align="right"><b>${formatNumber(repo.stars)}</b></td>`,
      `<td align="right">${formatNumber(repo.forks)}</td>`,
      `<td>${escapeHtml(repo.language || '—')}</td>`,
      '</tr>',
    );
  }
  lines.push('</tbody>', '</table>', '');
  return lines;
}

/** Rich rows for the top ranks, then compact Markdown rows in collapsible bands. */
function userTable(ranking, { head, rich, compactHead, compact }) {
  const lines = ['<table>', `<thead><tr>${head}</tr></thead>`, '<tbody>'];
  const entries = ranking.entries;
  for (const [index, user] of entries.slice(0, RICH_ROWS).entries()) lines.push('<tr>', ...rich(user, index + 1), '</tr>');
  lines.push('</tbody>', '</table>', '');
  if (entries.length > RICH_ROWS) {
    lines.push(`### Ranks ${formatNumber(RICH_ROWS + 1)}–${formatNumber(entries.length)}`, '');
    for (let start = RICH_ROWS; start < entries.length; start = start < BAND ? BAND : start + BAND) {
      const end = Math.min(entries.length, start < BAND ? BAND : start + BAND);
      lines.push(
        '<details>',
        `<summary><b>Ranks ${formatNumber(start + 1)}–${formatNumber(end)}</b></summary>`,
        '',
        `| ${compactHead.join(' | ')} |`,
        `| ${compactHead.map((label, index) => (index === 1 || label === 'Location' ? ':--' : '--:')).join(' | ')} |`,
        ...entries.slice(start, end).map((user, index) => `| ${compact(user, start + index + 1).join(' | ')} |`),
        '',
        '</details>',
        '',
      );
    }
  }
  return lines;
}

function richUserCell(user, extra = '') {
  return `<td><a href="${profileUrl(user.login)}"><img src="${avatarUrl(user, 32)}" width="32" height="32" alt="" align="left"></a><a href="${profileUrl(user.login)}"><b>${escapeHtml(user.name || user.login)}</b></a><br><sub>&#64;${escapeHtml(user.login)}${extra}</sub></td>`;
}

function compactUserCell(user) {
  return `[${escapeHtml(truncate(user.name || user.login, 40))}](${profileUrl(user.login)}) <sub>&#64;${escapeHtml(user.login)}</sub>`;
}

function developerTable(ranking) {
  return userTable(ranking, {
    head: '<th align="right">#</th><th align="left">Developer</th><th align="right">Followers</th><th align="right">Public repos</th><th align="left">Location</th>',
    rich: (user, rank) => [
      `<td align="right">${medal(rank)}</td>`,
      richUserCell(user),
      `<td align="right"><b>${formatNumber(user.followers)}</b></td>`,
      `<td align="right">${formatNumber(user.publicRepos)}</td>`,
      `<td><sub>${escapeHtml(truncate(user.location, 48))}</sub></td>`,
    ],
    compactHead: ['#', 'Developer', 'Followers', 'Public repos', 'Location'],
    compact: (user, rank) => [rank, compactUserCell(user), `**${formatNumber(user.followers)}**`, formatNumber(user.publicRepos), `<sub>${escapeHtml(truncate(user.location, 32))}</sub>`],
  });
}

function contributorTable(ranking) {
  const window = ranking.coverage.window;
  return [
    window ? `<p align="center"><sub>Public contributions from <b>${formatDate(window.from)}</b> to <b>${formatDate(window.to)}</b> (rolling 12 months, per account measurement time)</sub></p>` : '',
    '',
    ...userTable(ranking, {
      head: '<th align="right">#</th><th align="left">Developer</th><th align="right">Public contributions</th><th align="right">Commits</th><th align="right">PRs</th><th align="right">Reviews</th><th align="right">Issues</th>',
      rich: (user, rank) => {
        const c = user.contributions;
        return [
          `<td align="right">${medal(rank)}</td>`,
          richUserCell(user, ` · ${formatNumber(user.followers)} followers`),
          `<td align="right"><b>${formatNumber(c.public)}</b></td>`,
          `<td align="right">${formatNumber(c.commits)}</td>`,
          `<td align="right">${formatNumber(c.pullRequests)}</td>`,
          `<td align="right">${formatNumber(c.reviews)}</td>`,
          `<td align="right">${formatNumber(c.issues)}</td>`,
        ];
      },
      compactHead: ['#', 'Developer', 'Contributions', 'Commits', 'PRs', 'Reviews', 'Issues'],
      compact: (user, rank) => {
        const c = user.contributions;
        return [rank, compactUserCell(user), `**${formatNumber(c.public)}**`, formatNumber(c.commits), formatNumber(c.pullRequests), formatNumber(c.reviews), formatNumber(c.issues)];
      },
    }),
  ];
}

// Alternative, pre-sorted views of the same ranking (GitHub Markdown cannot
// sort tables interactively, so the useful orderings are pre-rendered).

function languageView(ranking) {
  const groups = new Map();
  ranking.entries.forEach((repo, index) => {
    const language = repo.language || 'No language detected';
    if (!groups.has(language)) groups.set(language, { count: 0, stars: 0, best: repo, rank: index + 1 });
    const group = groups.get(language);
    group.count += 1;
    group.stars += repo.stars || 0;
  });
  const rows = [...groups].sort((a, b) => b[1].count - a[1].count || b[1].stars - a[1].stars || a[0].localeCompare(b[0]));
  if (rows.length < 2) return [];
  const max = rows[0][1].count;
  return [
    '## 🧩 By language',
    '',
    '<details>',
    `<summary><b>${formatNumber(rows.length)} languages</b> — led by ${escapeHtml(rows[0][0])} (${formatNumber(rows[0][1].count)} repositories)</summary>`,
    '',
    '| Language | Repositories | | Stars | Best ranked |',
    '| :-- | --: | :-- | --: | :-- |',
    ...rows.map(([language, group]) => `| ${escapeHtml(language)} | ${formatNumber(group.count)} | ${bar(group.count, max, 8)} | ${compactNumber(group.stars)} | #${group.rank} <a href="${repositoryUrl(group.best.name)}">${escapeHtml(truncate(group.best.name, 40))}</a> |`),
    '',
    '</details>',
    '',
  ];
}

function cityView(ranking) {
  const names = new Set([ranking.country.name, ...(COUNTRIES.find((country) => country.code === ranking.country.code)?.aliases || [])].map((name) => String(name).toLowerCase()));
  const groups = new Map();
  ranking.entries.forEach((user, index) => {
    const raw = String(user.location || '').split(/[,/|]/)[0].replace(/\s+/g, ' ').trim();
    const key = raw.toLowerCase();
    if (!raw || raw.length > 32 || names.has(key)) return;
    if (!groups.has(key)) groups.set(key, { labels: new Map(), count: 0, best: user, rank: index + 1 });
    const group = groups.get(key);
    group.count += 1;
    group.labels.set(raw, (group.labels.get(raw) || 0) + 1);
  });
  const rows = [...groups.values()].filter((group) => group.count >= 3).sort((a, b) => b.count - a.count || a.rank - b.rank).slice(0, 15);
  if (rows.length < 2) return [];
  const max = rows[0].count;
  const label = (group) => [...group.labels].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  return [
    '## 📍 By city',
    '',
    '<details>',
    `<summary><b>Top ${rows.length} cities</b> — from the location developers write on their profiles</summary>`,
    '',
    '| City | Developers | | Best ranked |',
    '| :-- | --: | :-- | :-- |',
    ...rows.map((group) => `| ${escapeHtml(label(group))} | ${formatNumber(group.count)} | ${bar(group.count, max, 8)} | #${group.rank} <a href="${profileUrl(group.best.login)}">&#64;${escapeHtml(group.best.login)}</a> |`),
    '',
    '<sub>Grouped by the first part of the free-text profile location; spellings are not merged, so counts are indicative.</sub>',
    '',
    '</details>',
    '',
  ];
}

function contributorViews(ranking) {
  const views = [
    ['Most pull requests', 'PRs', (c) => c.pullRequests],
    ['Most code reviews', 'Reviews', (c) => c.reviews],
    ['Most issues opened', 'Issues', (c) => c.issues],
  ];
  const sections = [];
  for (const [title, label, of] of views) {
    const ranked = ranking.entries
      .map((user, index) => ({ user, rank: index + 1, value: of(user.contributions) || 0 }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value || a.rank - b.rank)
      .slice(0, 10);
    if (!ranked.length) continue;
    sections.push(
      '<details>',
      `<summary><b>${title}</b></summary>`,
      '',
      `| # | Developer | ${label} | Overall rank |`,
      '| --: | :-- | --: | --: |',
      ...ranked.map((item, index) => `| ${medal(index + 1)} | ${compactUserCell(item.user)} | **${formatNumber(item.value)}** | #${item.rank} |`),
      '',
      '</details>',
      '',
    );
  }
  return sections.length ? ['## 🔀 Other views', '', ...sections] : [];
}

function coverageSection(ranking) {
  const c = ranking.coverage;
  const loc = c.location || {};
  const lines = ['<details>', '<summary><b>Coverage and methodology</b></summary>', ''];
  lines.push(`- **Status:** ${STATUS_LABELS[ranking.status].label}. ${statusExplanation(ranking)}`);
  if (ranking.mode === 'repositories') {
    lines.push(
      `- **Basis:** ${basisText(c.basis)} The current global star-scan level is reported in [\`data/summary.json\`](${relative(MODE_META.repositories.page(ranking.country.slug), 'data/summary.json')}).`,
      `- **Cutoff:** the last listed repository has ${c.cutoffStars != null ? formatNumber(c.cutoffStars) : '—'} stars; ${formatNumber(c.candidates)} attributed candidates are tracked.`,
    );
    if (c.legacyEntriesPendingRevalidation) lines.push(`- ${formatNumber(c.legacyEntriesPendingRevalidation)} entries were carried over from the previous dataset and are pending revalidation.`);
    if (c.ownerExpansionBacklog) lines.push(`- ${formatNumber(c.ownerExpansionBacklog)} multi-repository owners are queued for expansion.`);
  } else if (ranking.mode === 'developers') {
    lines.push(
      `- **Basis:** ${basisText(c.basis)}`,
      `- Organizations are excluded. ${formatNumber(c.candidates)} attributed developers are tracked; the cutoff is ${c.cutoffFollowers != null ? formatNumber(c.cutoffFollowers) : '—'} followers.`,
    );
  } else {
    lines.push(
      `- **Measured:** ${formatNumber(c.measuredAccounts)} of ${formatNumber(c.discoveredAccounts)} discovered developers (${formatNumber(c.measurementBacklog)} awaiting measurement).`,
      '- **Public contributions** = contribution-calendar total minus restricted (private) contributions, over a rolling 12-month window. This is not a lifetime count and not commits alone.',
      '- Candidates are discovered independently of follower counts, but GitSphere cannot enumerate every GitHub account, so this ranking is not exhaustive.',
    );
  }
  lines.push(
    `- **Location discovery:** ${loc.complete ? `round completed ${formatDate(loc.lastCompletedAt)}` : `term ${formatNumber(loc.termIndex)} of ${formatNumber(loc.terms)} in round ${formatNumber(loc.round || 1)}`}${loc.unresolved ? `, ${formatNumber(loc.unresolved)} unresolved search partitions recorded` : ''}.`,
    '- Country attribution uses the public GitHub profile location only — not citizenship, nationality, IP address or legal incorporation. Ambiguous and unrecognized locations are excluded, never guessed.',
    '',
    '</details>',
  );
  return lines;
}

function basisText(basis) {
  return {
    'global-star-scan': 'certified by the global star scan — every repository above this cutoff has been enumerated.',
    'global-follower-scan': 'certified by the global follower scan — every developer above this cutoff has been enumerated.',
    'location-discovery': 'certified by complete location discovery for this country.',
    'measured-discovered-accounts': 'every discovered developer has been measured.',
    partial: 'partial — discovery is still running.',
  }[basis] || 'partial — discovery is still running.';
}

function statusExplanation(ranking) {
  switch (ranking.status) {
    case 'published':
      return ranking.coverage.basis === 'location-discovery'
        ? 'Every discovery term for this country was searched without unresolved partitions and the global scan has passed this ranking’s cutoff where applicable.'
        : 'The global scan has verified every entry above this ranking’s cutoff.';
    case 'provisional':
      return 'These are verified results found so far; deeper discovery is still running and the list may change.';
    case 'stale':
      return `Some entries have not been re-verified in the last ${STALE_AFTER_DAYS_BY_MODE[ranking.mode]} days.`;
    default:
      return '';
  }
}

/** Other countries of the same subregion, for sideways browsing. */
function neighbours(file, ranking) {
  const place = regionOf(ranking.country.code);
  if (!place) return [];
  const others = place.subregion.countries.filter((country) => country.code !== ranking.country.code);
  if (!others.length) return [];
  return [
    '',
    `<p align="center"><sub><b>More in ${escapeHtml(place.subregion.name)}:</b> ${others.map((country) => countryLink(file, ranking.mode, country)).join(' · ')}</sub></p>`,
  ];
}

function countryFooter(file, ranking) {
  const meta = MODE_META[ranking.mode];
  const index = COUNTRIES.findIndex((country) => country.code === ranking.country.code);
  const previous = COUNTRIES[(index - 1 + COUNTRIES.length) % COUNTRIES.length];
  const next = COUNTRIES[(index + 1) % COUNTRIES.length];
  const place = regionOf(ranking.country.code);
  return pageFooter(file, [
    `<a href="${relative(file, meta.page(previous.slug))}">← ${previous.flag} ${escapeHtml(previous.name)}</a>`,
    `<a href="${relative(file, meta.directory)}">All countries</a>`,
    ...(place ? [`<a href="${relative(file, place.region.page)}">${place.region.emoji} ${place.region.name}</a>`] : []),
    `<a href="${relative(file, meta.page(next.slug))}">${next.flag} ${escapeHtml(next.name)} →</a>`,
  ]);
}

// ---------------------------------------------------------------------------
// Per-mode directories.

export function leaderCell(mode, ranking) {
  const top = ranking.entries[0];
  if (!top) return '—';
  if (mode === 'repositories') return `<sub>${escapeHtml(truncate(top.name, 36))} · ★ ${compactNumber(top.stars)}</sub>`;
  if (mode === 'developers') return `<sub>&#64;${escapeHtml(top.login)} · ${compactNumber(top.followers)}</sub>`;
  return `<sub>&#64;${escapeHtml(top.login)} · ${compactNumber(top.contributions.public)}</sub>`;
}

/** Countries ordered by combined top-100 metric; countries without results last, A–Z. */
export function rankCountries(mode, rankings, countries = COUNTRIES) {
  return countries
    .map((country) => ({ country, ranking: rankings.get(country.code), score: countryScore(mode, rankings.get(country.code)) }))
    .sort((a, b) => b.score - a.score || a.country.name.localeCompare(b.country.name));
}

function statusSummary(rankings, countries) {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const country of countries) counts[rankings.get(country.code).status] += 1;
  return STATUSES.filter((status) => counts[status]).map((status) => `${STATUS_LABELS[status].dot} ${formatNumber(counts[status])} ${STATUS_LABELS[status].label.toLowerCase()}`).join(' · ');
}

export function renderDirectory(mode, rankings) {
  const meta = MODE_META[mode];
  const file = meta.directory;
  const total = [...rankings.values()].reduce((sum, ranking) => sum + ranking.entries.length, 0);
  const headings = {
    leading: '🏆 Leading countries',
    regions: '🌐 Browse by region',
    az: '🔤 A–Z index',
  };
  const jump = [
    `<a href="#${anchor(headings.leading)}">🏆 Leading</a>`,
    ...REGIONS.map((region) => `<a href="#${anchor(`${region.emoji} ${region.name}`)}">${region.emoji} ${region.name}</a>`),
    `<a href="#${anchor(headings.az)}">🔤 A–Z</a>`,
  ].join(' · ');

  const lines = [
    ...pageHeader(file, {
      title: `${meta.emoji} ${meta.title}`,
      subtitle: escapeHtml(meta.tagline),
      below: [
        ...modeTabs(file, mode, (item) => MODE_META[item].directory),
        '',
        `**${formatNumber(COUNTRIES.length)}** countries and territories · **${formatNumber(total)}** ${meta.noun} listed`,
        '',
        `<sub>Each country lists at most its top ${formatNumber(LIST_CAP[mode])} ${meta.noun} — counts are list sizes, not national totals.</sub>`,
        '',
        `<sub>${statusSummary(rankings, COUNTRIES)}</sub>`,
        '',
        `<sub><b>Jump to:</b> ${jump}</sub>`,
        '',
        `<sub>${siteNav(file, mode)}</sub>`,
      ],
    }),
  ];

  // Leading countries.
  const ordered = rankCountries(mode, rankings);
  const leaders = ordered.filter((item) => item.score > 0).slice(0, 15);
  const max = leaders[0]?.score || 0;
  lines.push(
    `## ${headings.leading}`,
    '',
    `Ranked by the ${scoreExplanation(mode)}. <a href="${relative(file, GLOBAL.countries[mode])}">Full scoreboard →</a> &nbsp;·&nbsp; <a href="${relative(file, GLOBAL[mode])}">Top 100 worldwide →</a>`,
    '',
  );
  if (leaders.length) {
    lines.push(
      `| # | Country | ${scoreHeader(mode)} | | Leader |`,
      '| --: | :-- | --: | :-- | :-- |',
      ...leaders.map((item, index) => `| ${medal(index + 1)} | ${countryLink(file, mode, item.country)} | **${compactNumber(item.score)}** | ${bar(item.score, max)} | ${leaderCell(mode, item.ranking)} |`),
      '',
    );
  } else {
    lines.push('> No results yet.', '');
  }

  // Regions: every country appears here exactly once as a Markdown link.
  lines.push(
    `## ${headings.regions}`,
    '',
    `Countries are grouped by region and sorted by the ${scoreExplanation(mode)}. The dot before each count is the ranking status.`,
    '',
    capNote(mode),
    '',
  );
  for (const region of REGIONS) {
    const items = rankCountries(mode, rankings, region.countries);
    const withResults = items.filter((item) => item.ranking.entries.length).length;
    lines.push(
      `### ${region.emoji} ${region.name}`,
      '',
      `<sub>${formatNumber(region.countries.length)} countries and territories · ${formatNumber(withResults)} with results · ${statusSummary(rankings, region.countries)} · <a href="${relative(file, region.page)}">Region overview →</a> · ${backToTop().replace(/^<sub>|<\/sub>$/g, '')}</sub>`,
      '',
      `| # | Country | ${listedHeader(mode)} | ${scoreHeader(mode)} | Leader |`,
      '| --: | :-- | --: | --: | :-- |',
    );
    let rank = 0;
    for (const item of items) {
      const count = item.ranking.entries.length;
      if (count) rank += 1;
      lines.push(`| ${count ? rank : '—'} | ${countryLink(file, mode, item.country, { markdown: true })} | ${dot(item.ranking.status)} ${count ? formatNumber(count) : '—'} | ${item.score ? compactNumber(item.score) : '—'} | ${leaderCell(mode, item.ranking)} |`);
    }
    lines.push('');
  }

  // Optional alphabetical index.
  const groups = new Map();
  for (const country of COUNTRIES) {
    const letter = country.name.normalize('NFKD').replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase() || '#';
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(country);
  }
  lines.push(
    `## ${headings.az}`,
    '',
    '<details>',
    `<summary><b>Show all ${formatNumber(COUNTRIES.length)} countries and territories alphabetically</b></summary>`,
    '',
    '| | Countries |',
    '| :-: | :-- |',
    ...[...groups.keys()].sort().map((letter) => `| **${letter}** | ${groups.get(letter).map((country) => countryLink(file, mode, country)).join(' · ')} |`),
    '',
    '</details>',
    '',
    '<details>',
    '<summary><b>Status definitions</b></summary>',
    '',
    `- ${statusText('published')} — coverage established by the global scan cutoff or by complete location discovery.`,
    `- ${statusText('provisional')} — useful verified results; discovery is still running.`,
    `- ${statusText('building')} — no results yet; discovery in progress.`,
    `- ${statusText('stale')} — results not re-verified within ${STALE_AFTER_DAYS_BY_MODE[mode]} days.`,
    `- ${statusText('empty')} — discovery finished without attributable results.`,
    `- ${statusText('blocked')} — discovery failing repeatedly.`,
    '',
    '</details>',
    ...pageFooter(file, [`<a href="${relative(file, REGION_INDEX)}">🌐 Regions</a>`, `<a href="${relative(file, GLOBAL.hub)}">🏆 Leaderboards</a>`]),
  );
  return lines.join('\n');
}
