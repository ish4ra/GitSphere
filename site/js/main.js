// GitSphere Explorer: hash-routed single-page app over the static data in
// data/ (built by scripts/build-site.js). No framework, no dependencies.
import {
  LETTERS,
  MODES,
  MODE_LABELS,
  SORTS,
  STATUS_INFO,
  avatarUrl,
  buildHash,
  compact,
  escapeHtml as esc,
  filterCountries,
  filterEntries,
  findCountry,
  fold,
  formatDate,
  full,
  githubProfile,
  githubRepo,
  initialOf,
  languageColor,
  languageCounts,
  parseRoute,
  resolveSort,
  safeUrl,
  searchCountries,
  searchRows,
  sortItems,
  timeAgo,
} from './lib.js';
import { latestBuild, loadIndex, loadList, loadMeta, loadTop } from './data.js';

const PAGE = 50;
const MORE = 100;
const REPO = 'https://github.com/ish4ra/GitSphere';
const MARKDOWN_DIR = { repositories: 'rankings', developers: 'rankings/developers', contributors: 'rankings/contributors' };

const state = { meta: null, countries: [], byCode: new Map(), current: null };
const main = document.getElementById('main');

// ------------------------------------------------------------------ icons ---

const ICON_PATHS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  fork: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M6 7v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7M12 12v5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  pin: '<path d="M12 21s7-6.1 7-11.5a7 7 0 0 0-14 0C5 14.9 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  org: '<path d="M4 21V5l8-2v18M12 8h8v13M8 8v.01M8 12v.01M8 16v.01M16 12v.01M16 16v.01M2 21h20"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 10v10"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/>',
  activity: '<path d="M3 12h4l3 8 4-16 3 8h4"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
};

const icon = (name, label = '') =>
  `<svg class="icon" viewBox="0 0 24 24" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${ICON_PATHS[name] || ''}</svg>`;

// ----------------------------------------------------------------- helpers ---

const countryHref = (country, mode = 'repositories', params = {}) => buildHash(`country/${country.slug}/${mode}`, params);
const statusBadge = (status) => {
  const info = STATUS_INFO[status] || { label: status, hint: '' };
  return `<span class="badge ${esc(status)}" title="${esc(info.hint)}">${esc(info.label)}</span>`;
};
const rankBadge = (rank) => `<span class="rank${rank <= 3 ? ` r${rank}` : ''}" aria-label="Rank ${rank}">${rank}</span>`;
const plural = (count, word, many = `${word}s`) => `${full(count)} ${count === 1 ? word : many}`;

function avatar(entry, size = 'normal') {
  const src = avatarUrl(entry, size === 'small' ? 48 : 80);
  const initial = esc((entry.login || '?').charAt(0).toUpperCase());
  return `<span class="avatar${size === 'small' ? ' small' : ''}" aria-hidden="true">${initial}${
    src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" width="40" height="40">` : ''
  }</span>`;
}

function countryChip(code) {
  const country = state.byCode.get(code);
  if (!country) return '';
  return `<a class="country-chip" href="${countryHref(country)}">${country.flag} ${esc(country.name)}</a>`;
}

function setTitle(text) {
  document.title = text ? `${text} · GitSphere Explorer` : 'GitSphere Explorer · Discover the global GitHub ecosystem';
}

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/** Update the current route's query without adding a history entry. */
function setParams(changes) {
  const route = parseRoute(location.hash);
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  const params = { ...route.params, ...changes };
  for (const [key, value] of Object.entries(params)) if (value === '' || value == null) delete params[key];
  history.replaceState(null, '', buildHash(path, params));
  render();
}

function sortControls(kind, sort, extra = '') {
  const options = Object.entries(SORTS[kind])
    .map(([key, def]) => `<option value="${key}"${key === sort.key ? ' selected' : ''}>${esc(def.label)}</option>`)
    .join('');
  const asc = sort.dir === 'asc';
  return `
    <label class="control"><span>Sort by</span>
      <select data-param="sort" aria-label="Sort by">${options}</select>
    </label>
    <button class="dir-button" type="button" data-action="toggle-dir" aria-label="Sort direction: ${asc ? 'ascending' : 'descending'}. Activate to reverse.">
      ${icon(asc ? 'up' : 'down')}<span>${asc ? 'Ascending' : 'Descending'}</span>
    </button>${extra}`;
}

function filterField(placeholder, value) {
  return `<div class="field">${icon('search')}
    <input type="search" data-param="q" value="${esc(value || '')}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" spellcheck="false">
    <button class="clear" type="button" data-action="clear-q" aria-label="Clear filter"${value ? '' : ' hidden'}>${icon('x')}</button>
  </div>`;
}

/** Keep toolbar controls in sync with the URL (back/forward, links). */
function syncControls(root, params, sort) {
  for (const element of root.querySelectorAll('[data-param]')) {
    const key = element.dataset.param;
    const value = key === 'sort' ? sort.key : params[key] || '';
    if (document.activeElement !== element && element.value !== value) element.value = value;
  }
  const dir = root.querySelector('[data-action="toggle-dir"]');
  if (dir) {
    const asc = sort.dir === 'asc';
    dir.innerHTML = `${icon(asc ? 'up' : 'down')}<span>${asc ? 'Ascending' : 'Descending'}</span>`;
    dir.setAttribute('aria-label', `Sort direction: ${asc ? 'ascending' : 'descending'}. Activate to reverse.`);
  }
  const clear = root.querySelector('[data-action="clear-q"]');
  if (clear) clear.hidden = !params.q;
}

function emptyState(title, text, action = '') {
  return `<div class="card empty"><h3>${esc(title)}</h3><p>${text}</p>${action}</div>`;
}

const skeleton = (rows = 6) => `<div class="loading" aria-busy="true" aria-label="Loading">${'<div class="skeleton"></div>'.repeat(rows)}</div>`;

// --------------------------------------------------------- entry renderers ---

function repoRow(entry, { sortKey = 'rank', showCountry = false, focus = '' } = {}) {
  const [owner, name] = entry.name.includes('/') ? entry.name.split('/') : ['', entry.name];
  const url = safeUrl(entry.url || githubRepo(entry.name));
  const forksFirst = sortKey === 'forks';
  const stars = `${icon('star')} ${compact(entry.stars)}`;
  const forks = `${icon('fork')} ${compact(entry.forks)}`;
  const meta = [
    entry.language ? `<span><i class="lang-dot" style="--c:${esc(languageColor(entry.language))}"></i>${esc(entry.language)}</span>` : '',
    entry.license ? `<span>${esc(entry.license)}</span>` : '',
    entry.pushedAt ? `<span title="Last push">Updated ${esc(formatDate(entry.pushedAt))}</span>` : '',
    sortKey === 'created' && entry.createdAt ? `<span>Created ${esc(formatDate(entry.createdAt))}</span>` : '',
    entry.owner?.type === 'Organization' ? `<span>${icon('org')} Organization</span>` : '',
    entry.owner?.location ? `<span>${icon('pin')} ${esc(entry.owner.location)}</span>` : '',
    entry.archived ? `<span>${icon('archive')} Archived</span>` : '',
    showCountry ? countryChip(entry.country) : '',
  ].join('');
  const isFocus = focus && fold(entry.name) === fold(focus);
  return `<li class="row repo${isFocus ? ' focus' : ''}"${isFocus ? ' data-focus' : ''}>
    ${rankBadge(entry.rank)}
    <div class="body">
      <a class="title" href="${esc(url)}" target="_blank" rel="noopener">${owner ? `<span class="owner">${esc(owner)}/</span>` : ''}${esc(name)}</a>
      ${entry.description ? `<p class="desc">${esc(entry.description)}</p>` : ''}
      <div class="meta">${meta}</div>
    </div>
    <div class="stats">
      <span class="primary" title="${full(forksFirst ? entry.forks : entry.stars)} ${forksFirst ? 'forks' : 'stars'}">${forksFirst ? forks : stars}</span>
      <span class="secondary" title="${full(forksFirst ? entry.stars : entry.forks)} ${forksFirst ? 'stars' : 'forks'}">${forksFirst ? stars : forks}</span>
    </div>
  </li>`;
}

function personRow(entry, mode, { sortKey = 'rank', showCountry = false, focus = '' } = {}) {
  const url = safeUrl(entry.url || githubProfile(entry.login));
  const isFocus = focus && fold(entry.login) === fold(focus);
  const meta = [
    entry.location ? `<span>${icon('pin')} ${esc(entry.location)}</span>` : '',
    mode === 'developers' || sortKey === 'followers' ? '' : `<span>${icon('users')} ${compact(entry.followers)} followers</span>`,
    mode === 'contributors' ? '' : `<span>${icon('book')} ${plural(entry.publicRepos, 'public repo')}</span>`,
    showCountry ? countryChip(entry.country) : '',
  ].join('');
  let stats;
  if (mode === 'contributors') {
    const c = entry.contributions || {};
    const parts = [
      ['commits', 'commits', c.commits],
      ['pullRequests', 'PRs', c.pullRequests],
      ['reviews', 'reviews', c.reviews],
      ['issues', 'issues', c.issues],
    ];
    const headline = sortKey === 'followers' ? [entry.followers, 'followers'] : [c.total, 'contributions'];
    stats = `<span class="primary" title="${full(headline[0])} ${headline[1]}">${compact(headline[0])} <small>${headline[1]}</small></span>
      <span class="breakdown">${parts
        .map(([key, label, value]) => `<span class="${sortKey === key ? 'on' : ''}" title="${full(value)} ${label}">${compact(value)} ${label}</span>`)
        .join('')}</span>`;
  } else {
    const reposFirst = sortKey === 'publicRepos';
    stats = reposFirst
      ? `<span class="primary">${full(entry.publicRepos)} <small>repos</small></span><span class="secondary">${compact(entry.followers)} followers</span>`
      : `<span class="primary" title="${full(entry.followers)} followers">${compact(entry.followers)} <small>followers</small></span>`;
  }
  return `<li class="row person${isFocus ? ' focus' : ''}"${isFocus ? ' data-focus' : ''}>
    ${rankBadge(entry.rank)}
    ${avatar(entry)}
    <div class="body">
      <a class="title" href="${esc(url)}" target="_blank" rel="noopener">${esc(entry.name || entry.login)}</a><span class="handle">@${esc(entry.login)}</span>
      <div class="meta">${meta}</div>
    </div>
    <div class="stats">${stats}</div>
  </li>`;
}

function entryRow(mode, entry, options) {
  return mode === 'repositories' ? repoRow(entry, options) : personRow(entry, mode, options);
}

/**
 * Renders a filtered/sorted list with "show more" paging into `target`.
 * Returns nothing; paging state lives on the element.
 */
function renderEntries(target, mode, items, { sortKey, showCountry, focus, totalLabel, reset }) {
  if (reset || !target._limit) target._limit = PAGE;
  if (focus) {
    const position = items.findIndex((entry) => fold(mode === 'repositories' ? entry.name : entry.login) === fold(focus));
    if (position >= target._limit) target._limit = position + 10;
  }
  const shown = items.slice(0, target._limit);
  const remaining = items.length - shown.length;
  const noun = MODE_LABELS[mode].singular;
  target.innerHTML = items.length
    ? `<p class="result-meta" aria-live="polite"><span>Showing ${full(shown.length)} of ${plural(items.length, noun, mode === 'repositories' ? 'repositories' : `${noun}s`)}${totalLabel || ''}</span></p>
       <ol class="rows">${shown.map((entry) => entryRow(mode, entry, { sortKey, showCountry, focus })).join('')}</ol>
       ${remaining > 0 ? `<div class="more"><button class="button" type="button" data-action="more">Show ${full(Math.min(MORE, remaining))} more <span class="count">(${full(remaining)} remaining)</span></button></div>` : ''}`
    : emptyState(`No matching ${MODE_LABELS[mode].title.toLowerCase()}`, 'Try a different filter, or clear it to see everything.', '<button class="button" type="button" data-action="clear-filters">Clear filters</button>');
  target._rerender = () => renderEntries(target, mode, items, { sortKey, showCountry, focus: '', totalLabel, reset: false });
  if (focus) {
    const row = target.querySelector('[data-focus]');
    if (row) requestAnimationFrame(() => row.scrollIntoView({ block: 'center' }));
  }
}

// =================================================================== views ===

// ------------------------------------------------------------------- home ---

function mountHome() {
  setTitle('');
  const { meta } = state;
  const counts = (mode) => meta.counts?.[mode] || {};
  const tile = (label, value, note) =>
    `<div class="card stat-tile"><div class="label">${label}</div><div class="value">${value}</div><div class="tile-note">${note}</div></div>`;
  const statusNote = (mode) => `${full(counts(mode).published || 0)} published · ${full(counts(mode).provisional || 0)} provisional`;

  const modeCard = (mode, iconFile, blurb) => `
    <section class="card mode-card" aria-labelledby="mode-${mode}">
      <header><img src="assets/brand/icon-${iconFile}.svg" alt="" width="36" height="36" onerror="this.remove()">
        <div><h3 id="mode-${mode}">Top ${MODE_LABELS[mode].title}</h3><p>${blurb}</p></div></header>
      <ol class="mini-list" data-top="${mode}">${'<li><span class="who">Loading…</span></li>'.repeat(5)}</ol>
      <footer><a href="#/world/${mode}">See the world top 1,000 →</a></footer>
    </section>`;

  const leaders = (sortKey, title, metricOf, unit) => {
    const list = sortItems('countries', state.countries, sortKey, 'desc').slice(0, 8);
    const max = Math.max(1, ...list.map(metricOf));
    return `<section class="card" aria-labelledby="lead-${sortKey}">
      <div class="section-head"><h3 id="lead-${sortKey}">${title}</h3><a href="${buildHash('countries', { sort: sortKey, dir: 'desc', view: 'table' })}">All countries →</a></div>
      <ol class="meter-list">${list
        .map((country) => {
          const value = metricOf(country);
          return `<li><a href="${countryHref(country, sortKey === 'stars' ? 'repositories' : 'developers')}" title="${esc(country.name)}: ${full(value)} ${unit}">
            <span class="meter-flag" aria-hidden="true">${country.flag}</span>
            <span class="meter-name">${esc(country.name)}</span>
            <span class="meter-value">${compact(value)}</span>
            <span class="meter-track" aria-hidden="true"><span class="meter-bar" style="width:${((value / max) * 100).toFixed(1)}%"></span></span>
          </a></li>`;
        })
        .join('')}</ol>
    </section>`;
  };

  const letterSet = new Set(state.countries.map((country) => initialOf(country.name)));
  main.innerHTML = `<div class="wrap">
    <section class="hero">
      <img src="assets/brand/gitsphere-mark.svg" alt="" width="76" height="76">
      <h1>Discover the global <span class="gradient-text">GitHub ecosystem</span></h1>
      <p class="lede">Find the most-starred repositories, most-followed developers and most active contributors in ${full(state.countries.length)} countries and territories.</p>
      <button class="hero-search" type="button" data-open-search>${icon('search')}<span>Search a country, repository or username…</span><kbd>/</kbd></button>
      <div class="quick-links">
        <a class="chip" href="#/countries">${icon('globe')} Browse countries</a>
        <a class="chip" href="#/world/repositories">${icon('star')} Top repositories</a>
        <a class="chip" href="#/world/developers">${icon('users')} Top developers</a>
        <a class="chip" href="#/world/contributors">${icon('activity')} Top contributors</a>
      </div>
    </section>

    <section class="section" aria-label="Totals">
      <div class="stats-row">
        ${tile('Countries & territories', full(state.countries.length), `${meta.regions.length} regions`)}
        ${tile('Repositories ranked', full(meta.totals.repositories), statusNote('repositories'))}
        ${tile('Developers ranked', full(meta.totals.developers), statusNote('developers'))}
        ${tile('Contributors ranked', full(meta.totals.contributors), statusNote('contributors'))}
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Worldwide leaders</h2><a href="#/world/repositories">World leaderboards →</a></div>
      <div class="mode-grid">
        ${modeCard('repositories', 'repositories', 'Ranked by stars')}
        ${modeCard('developers', 'developers', 'Ranked by followers')}
        ${modeCard('contributors', 'contributors', 'Public contributions, last 12 months')}
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Leading countries</h2><a href="#/countries">Browse all countries →</a></div>
      <div class="leaders">
        ${leaders('stars', 'Total repository stars', (c) => c.modes.repositories.total, 'stars across ranked repositories')}
        ${leaders('followers', 'Total developer followers', (c) => c.modes.developers.total, 'followers across ranked developers')}
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Browse by region or letter</h2></div>
      <div class="chip-row">${meta.regions
        .map((region) => `<a class="chip" href="${buildHash('countries', { region })}">${esc(region)} <span class="count">${state.countries.filter((c) => c.region === region).length}</span></a>`)
        .join('')}</div>
      <nav class="letters" aria-label="Countries by first letter">${LETTERS.map((letter) =>
        letterSet.has(letter)
          ? `<a class="chip" href="${buildHash('countries', { letter })}" aria-label="Countries starting with ${letter}">${letter}</a>`
          : '',
      ).join('')}</nav>
    </section>
  </div>`;

  for (const mode of MODES) {
    loadTop(mode)
      .then((entries) => {
        const list = main.querySelector(`[data-top="${mode}"]`);
        if (!list) return;
        list.innerHTML = entries
          .slice(0, 5)
          .map((entry) => {
            const country = state.byCode.get(entry.country);
            const value = mode === 'repositories' ? entry.stars : mode === 'developers' ? entry.followers : entry.contributions.total;
            const label = mode === 'repositories' ? entry.name : entry.name || entry.login;
            const focus = mode === 'repositories' ? entry.name : entry.login;
            const href = country ? countryHref(country, mode, { focus }) : '#/';
            return `<li>${mode === 'repositories' ? `<span aria-hidden="true">${country?.flag || ''}</span>` : avatar(entry, 'small')}
              <a class="who" href="${href}" title="${esc(label)}${country ? ` · ${esc(country.name)}` : ''}">${esc(label)}</a>
              <span class="num">${mode === 'repositories' ? icon('star') : ''} ${compact(value)}</span></li>`;
          })
          .join('');
      })
      .catch(() => {
        const list = main.querySelector(`[data-top="${mode}"]`);
        if (list) list.innerHTML = '<li><span class="who">Could not load this list.</span></li>';
      });
  }
  return { update() {} };
}

// -------------------------------------------------------------- countries ---

const COUNTRY_FIGURE = {
  stars: 'repositories', repositories: 'repositories', topRepository: 'repositories',
  followers: 'developers', developers: 'developers', topDeveloper: 'developers',
  contributions: 'contributors', contributors: 'contributors',
};

function countryCard(country, sortKey) {
  const active = COUNTRY_FIGURE[sortKey];
  const figure = (mode, value, label, title) =>
    `<span class="figure${active === mode ? ' active' : ''}" title="${esc(title)}"><b>${compact(value)}</b><span>${esc(label)}</span></span>`;
  const { repositories: r, developers: d, contributors: c } = country.modes;
  const top = sortKey === 'topRepository' ? r.top : sortKey === 'topDeveloper' ? d.top : null;
  return `<a class="card country-card" href="${countryHref(country)}">
    <span class="top"><span class="flag" aria-hidden="true">${country.flag}</span>
      <span style="min-width:0"><span class="name" style="display:block">${esc(country.name)}</span><span class="sub">${esc(country.region || '')} · ${esc(country.code)}</span></span></span>
    <span class="figures">
      ${figure('repositories', sortKey === 'repositories' ? r.entries : sortKey === 'topRepository' ? top : r.total, sortKey === 'repositories' ? 'repos ranked' : sortKey === 'topRepository' ? 'top repo ★' : 'stars', `${full(r.total)} stars across ${plural(r.entries, 'repository', 'repositories')}; top repository ${full(r.top)} stars`)}
      ${figure('developers', sortKey === 'developers' ? d.entries : sortKey === 'topDeveloper' ? top : d.total, sortKey === 'developers' ? 'developers' : sortKey === 'topDeveloper' ? 'top followers' : 'followers', `${full(d.total)} followers across ${plural(d.entries, 'developer')}; top developer ${full(d.top)} followers`)}
      ${figure('contributors', sortKey === 'contributors' ? c.entries : c.total, sortKey === 'contributors' ? 'contributors' : 'contribs', `${full(c.total)} contributions across ${plural(c.entries, 'contributor')}`)}
    </span>
  </a>`;
}

const COUNTRY_COLUMNS = [
  ['name', 'Country', (c) => `<a href="${countryHref(c)}">${c.flag} ${esc(c.name)}</a>`, 'text'],
  ['region', 'Region', (c) => esc(c.region || ''), 'text'],
  ['repositories', 'Repos', (c) => full(c.modes.repositories.entries)],
  ['stars', 'Stars', (c) => full(c.modes.repositories.total)],
  ['topRepository', 'Top repo ★', (c) => full(c.modes.repositories.top)],
  ['developers', 'Developers', (c) => full(c.modes.developers.entries)],
  ['followers', 'Followers', (c) => full(c.modes.developers.total)],
  ['contributors', 'Contributors', (c) => full(c.modes.contributors.entries)],
  ['contributions', 'Contributions', (c) => full(c.modes.contributors.total)],
];

function countryTable(list, sort) {
  const head = COUNTRY_COLUMNS.map(([key, label, , cls]) => {
    const active = key === sort.key;
    return `<th scope="col" class="${cls || ''}"${active ? ` aria-sort="${sort.dir === 'asc' ? 'ascending' : 'descending'}"` : ''}>
      <button type="button" data-sort-column="${key}">${esc(label)}${active ? icon(sort.dir === 'asc' ? 'up' : 'down') : ''}</button></th>`;
  }).join('');
  const body = list
    .map((country) => `<tr>${COUNTRY_COLUMNS.map(([, , cell, cls], index) => (index === 0 ? `<th scope="row" class="text">${cell(country)}</th>` : `<td class="${cls || ''}">${cell(country)}</td>`)).join('')}</tr>`)
    .join('');
  return `<div class="table-wrap"><table class="data"><caption class="sr-only">Countries, sortable by column</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function mountCountries() {
  setTitle('Countries');
  main.innerHTML = `<div class="wrap">
    <div class="page-head"><div><h1>Countries &amp; territories</h1>
      <p class="lede">Filter by name, region or first letter, then sort by whatever matters to you.</p></div></div>
    <div class="toolbar" role="search">
      ${filterField('Filter countries (name, code, alias)…', '')}
      ${sortControls('countries', resolveSort('countries'), `
        <div class="segmented" role="group" aria-label="Layout">
          <button type="button" data-layout="cards" aria-pressed="true">${icon('grid')} Cards</button>
          <button type="button" data-layout="table" aria-pressed="false">${icon('table')} Table</button>
        </div>`)}
    </div>
    <div class="chip-row" role="group" aria-label="Region" data-regions></div>
    <div class="letters" role="group" aria-label="First letter" data-letters></div>
    <div data-results></div>
  </div>`;

  const regions = main.querySelector('[data-regions]');
  const letters = main.querySelector('[data-letters]');
  const results = main.querySelector('[data-results]');

  return {
    update(params) {
      const sort = resolveSort('countries', params.sort, params.dir);
      const layout = params.view === 'table' ? 'table' : 'cards';
      syncControls(main, params, sort);
      for (const button of main.querySelectorAll('[data-layout]')) button.setAttribute('aria-pressed', String(button.dataset.layout === layout));

      const inRegion = filterCountries(state.countries, { q: params.q });
      regions.innerHTML = [['', 'All regions', inRegion.length], ...state.meta.regions.map((r) => [r, r, inRegion.filter((c) => c.region === r).length])]
        .map(([value, label, count]) => `<button class="chip" type="button" data-set-region="${esc(value)}" aria-pressed="${(params.region || '') === value}">${esc(label)} <span class="count">${count}</span></button>`)
        .join('');

      const forLetters = filterCountries(state.countries, { q: params.q, region: params.region });
      const available = new Set(forLetters.map((c) => initialOf(c.name)));
      letters.innerHTML = `<button type="button" data-set-letter="" aria-pressed="${!params.letter}" aria-label="All letters">All</button>${LETTERS.map(
        (letter) => `<button type="button" data-set-letter="${letter}" aria-pressed="${params.letter === letter}"${available.has(letter) ? '' : ' disabled'} aria-label="Countries starting with ${letter}">${letter}</button>`,
      ).join('')}`;

      const list = sortItems('countries', filterCountries(state.countries, params), sort.key, sort.dir);
      const filtered = params.q || params.region || params.letter;
      const metaLine = `<p class="result-meta" aria-live="polite"><span>Showing ${full(list.length)} of ${full(state.countries.length)} countries and territories</span>${
        filtered ? '<button class="link-button" type="button" data-action="clear-filters">Clear filters</button>' : ''
      }</p>`;
      if (!list.length) {
        results.innerHTML = emptyState('No countries match', 'Check the spelling or clear the filters.', '<button class="button" type="button" data-action="clear-filters">Clear filters</button>');
      } else if (layout === 'table') {
        results.innerHTML = metaLine + countryTable(list, sort);
      } else if (sort.key === 'name' && !params.letter) {
        const groups = new Map();
        for (const country of list) {
          const letter = initialOf(country.name);
          if (!groups.has(letter)) groups.set(letter, []);
          groups.get(letter).push(country);
        }
        results.innerHTML =
          metaLine +
          [...groups]
            .map(([letter, countries]) => `<section class="letter-group" aria-label="${letter}"><h2 class="letter-heading" id="letter-${letter}">${letter}</h2>
              <div class="country-grid">${countries.map((c) => countryCard(c, sort.key)).join('')}</div></section>`)
            .join('');
      } else {
        results.innerHTML = `${metaLine}<div class="country-grid">${list.map((c) => countryCard(c, sort.key)).join('')}</div>`;
      }
    },
  };
}

// ---------------------------------------------------------------- country ---

function mountCountry(route) {
  const country = findCountry(state.countries, route.country);
  if (!country) {
    setTitle('Not found');
    main.innerHTML = `<div class="wrap">${emptyState('Country not found', `We couldn't find “${esc(route.country)}”.`, '<a class="button" href="#/countries">Browse all countries</a>')}</div>`;
    return { update() {} };
  }
  const mode = route.mode;
  setTitle([country.name, MODE_LABELS[mode].title].join(' · '));
  const alphabetical = state.countries;
  const position = alphabetical.indexOf(country);
  const previous = alphabetical[(position - 1 + alphabetical.length) % alphabetical.length];
  const next = alphabetical[(position + 1) % alphabetical.length];
  const summary = country.modes[mode];

  const tabs = MODES.map(
    (m) => `<a href="${countryHref(country, m)}"${m === mode ? ' aria-current="page"' : ''}>${esc(MODE_LABELS[m].title)} <span class="count">${full(country.modes[m].entries)}</span></a>`,
  ).join('');
  const metricLabel = { repositories: 'Total stars', developers: 'Total followers', contributors: 'Total contributions' }[mode];
  const topLabel = { repositories: 'Most stars', developers: 'Most followers', contributors: 'Most contributions' }[mode];

  main.innerHTML = `<div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/countries">Countries</a> <span aria-hidden="true">›</span>
      <a href="${buildHash('countries', { region: country.region })}">${esc(country.region || '')}</a> <span aria-hidden="true">›</span> <span aria-current="page">${esc(country.name)}</span></nav>
    <div class="country-head">
      <span class="flag" aria-hidden="true">${country.flag}</span>
      <div class="titles"><h1>${esc(country.name)}</h1>
        <div class="sub">${esc(country.region || '')} · ${esc(country.code)} · ${statusBadge(summary.status)}</div></div>
      <nav class="pager" aria-label="Neighbouring countries">
        <a href="${countryHref(previous, mode)}" title="Previous: ${esc(previous.name)}">${icon('left')} ${previous.flag} ${esc(previous.name)}</a>
        <a href="${countryHref(next, mode)}" title="Next: ${esc(next.name)}">${next.flag} ${esc(next.name)} ${icon('right')}</a>
      </nav>
    </div>
    <nav class="tabs" aria-label="Leaderboards">${tabs}</nav>
    <div class="kpis">
      <div class="card stat-tile"><div class="label">${esc(MODE_LABELS[mode].title)} ranked</div><div class="value">${full(summary.entries)}</div></div>
      <div class="card stat-tile"><div class="label">${metricLabel}</div><div class="value" title="${full(summary.total)}">${compact(summary.total)}</div></div>
      <div class="card stat-tile"><div class="label">${topLabel}</div><div class="value" title="${full(summary.top)}">${compact(summary.top)}</div></div>
      <div class="card stat-tile"><div class="label">Updated</div><div class="value" style="font-size:18px;padding-top:4px">${summary.updatedAt ? esc(timeAgo(summary.updatedAt)) : '–'}</div></div>
    </div>
    <div class="toolbar" role="search">
      ${filterField(mode === 'repositories' ? 'Filter by name, description, language…' : 'Filter by username, name, city…', '')}
      ${mode === 'repositories' ? '<label class="control"><span>Language</span><select data-param="language" aria-label="Language"><option value="">All languages</option></select></label>' : ''}
      ${sortControls(mode, resolveSort(mode))}
    </div>
    <div data-results>${skeleton()}</div>
    <div class="note" data-note></div>
  </div>`;

  const results = main.querySelector('[data-results]');
  const note = main.querySelector('[data-note]');
  let list = null;
  let lastKey = '';

  const markdownUrl = `${REPO}/blob/main/${MARKDOWN_DIR[mode]}/${country.slug}.md`;
  const update = (params) => {
    const sort = resolveSort(mode, params.sort, params.dir);
    syncControls(main, params, sort);
    if (!list) return;
    const items = sortItems(mode, filterEntries(mode, list.entries, params), sort.key, sort.dir);
    const key = JSON.stringify([params.q, params.language, sort]);
    renderEntries(results, mode, items, { sortKey: sort.key, focus: params.focus, reset: key !== lastKey });
    lastKey = key;
  };

  loadList(mode, country.code)
    .then((data) => {
      list = data;
      if (mode === 'repositories') {
        const select = main.querySelector('[data-param="language"]');
        select.innerHTML += languageCounts(data.entries)
          .map(([language, count]) => `<option value="${esc(language)}">${esc(language)} (${count})</option>`)
          .join('');
      }
      const status = STATUS_INFO[data.status] || { label: data.status, hint: '' };
      note.innerHTML = `<p>${statusBadge(data.status)} ${esc(status.hint)} ${
        data.updatedAt ? `Last updated ${esc(formatDate(data.updatedAt))}.` : ''
      } Country attribution comes from the public GitHub profile location${mode === 'repositories' ? ' of the repository owner' : ''}.</p>
      <p>${mode === 'contributors' ? 'Contributions are public contributions over a rolling 12-month window. ' : ''}<a href="${markdownUrl}">View this ranking as Markdown on GitHub ${icon('external')}</a> · <a href="${REPO}/blob/main/docs/METHODOLOGY.md">Methodology</a></p>`;
      update(parseRoute(location.hash).params);
    })
    .catch(() => {
      results.innerHTML = emptyState('Could not load this leaderboard', 'Check your connection and try again.', `<a class="button" href="${markdownUrl}">Open the Markdown ranking</a>`);
    });

  return { update };
}

// ------------------------------------------------------------------ world ---

function mountWorld(route) {
  const mode = route.mode;
  setTitle(`World ${MODE_LABELS[mode].title.toLowerCase()}`);
  const tabs = MODES.map((m) => `<a href="#/world/${m}"${m === mode ? ' aria-current="page"' : ''}>${esc(MODE_LABELS[m].title)}</a>`).join('');
  const regionOptions = state.meta.regions.map((region) => `<option value="${esc(region)}">${esc(region)}</option>`).join('');
  main.innerHTML = `<div class="wrap">
    <div class="page-head"><div><h1>World leaderboards</h1>
      <p class="lede">The top ${full(1000)} ${MODE_LABELS[mode].title.toLowerCase()} across every country. Ranks are worldwide; the national rank is shown on each country page.
      Looking for someone further down? <button class="link-button" type="button" data-open-search>Search all ${full(state.meta.totals[mode])}</button>.</p></div></div>
    <nav class="tabs" aria-label="Leaderboards">${tabs}</nav>
    <div class="toolbar" role="search">
      ${filterField(mode === 'repositories' ? 'Filter by name, description, language…' : 'Filter by username, name, city…', '')}
      <label class="control"><span>Region</span><select data-param="region" aria-label="Region"><option value="">All regions</option>${regionOptions}</select></label>
      <label class="control"><span>Country</span><select data-param="country" aria-label="Country"><option value="">All countries</option></select></label>
      ${mode === 'repositories' ? '<label class="control"><span>Language</span><select data-param="language" aria-label="Language"><option value="">All languages</option></select></label>' : ''}
      ${sortControls(mode, resolveSort(mode))}
    </div>
    <div data-results>${skeleton()}</div>
  </div>`;
  const results = main.querySelector('[data-results]');
  let entries = null;
  let lastKey = '';

  const update = (params) => {
    const sort = resolveSort(mode, params.sort, params.dir);
    syncControls(main, params, sort);
    if (!entries) return;
    let items = filterEntries(mode, entries, params);
    if (params.region) items = items.filter((entry) => state.byCode.get(entry.country)?.region === params.region);
    items = sortItems(mode, items, sort.key, sort.dir);
    const key = JSON.stringify([params.q, params.language, params.region, params.country, sort]);
    renderEntries(results, mode, items, { sortKey: sort.key, showCountry: true, focus: params.focus, reset: key !== lastKey });
    lastKey = key;
  };

  loadTop(mode)
    .then((data) => {
      entries = data;
      const present = new Set(data.map((entry) => entry.country));
      main.querySelector('[data-param="country"]').innerHTML += state.countries
        .filter((country) => present.has(country.code))
        .map((country) => `<option value="${country.code}">${esc(country.name)}</option>`)
        .join('');
      const language = main.querySelector('[data-param="language"]');
      if (language) {
        language.innerHTML += languageCounts(data)
          .map(([name, count]) => `<option value="${esc(name)}">${esc(name)} (${count})</option>`)
          .join('');
      }
      update(parseRoute(location.hash).params);
    })
    .catch(() => {
      results.innerHTML = emptyState('Could not load the world leaderboard', 'Check your connection and try again.', '<button class="button" type="button" onclick="location.reload()">Retry</button>');
    });
  return { update };
}

// ----------------------------------------------------------------- search ---

const SEARCH_MODES = {
  repositories: {
    keysOf: (item) => item.keys,
    metricOf: (item) => item.row[2],
    // owner/name, name, description: a description hit ranks below a name hit.
    weights: [1, 1, 0.5],
  },
  developers: {
    keysOf: (item) => item.keys,
    metricOf: (item) => item.row[2],
  },
  contributors: {
    keysOf: (item) => item.keys,
    metricOf: (item) => item.row[2],
  },
};

/** Searches one mode's global index; resolves to { hits, total }. */
async function searchMode(mode, query, limit) {
  const rows = await loadIndex(mode);
  const { hits, total } = searchRows(rows, query, { ...SEARCH_MODES[mode], limit });
  return { hits: hits.map((item) => item.row), total };
}

function resultItem(mode, row, { id } = {}) {
  const country = state.countries[mode === 'repositories' ? row[4] : row[3]];
  if (!country) return '';
  const idAttr = id ? ` id="${id}"` : '';
  if (mode === 'repositories') {
    const [name, description, stars, language, , rank] = row;
    return `<a class="result" role="option" data-result${idAttr} href="${countryHref(country, 'repositories', { focus: name })}">
      <span class="glyph" aria-hidden="true">${icon('book')}</span>
      <span class="label">${esc(name)}${description ? `<small>${esc(description)}</small>` : ''}</span>
      <span class="aside">${language ? `${esc(language)} · ` : ''}${icon('star')} ${compact(stars)} · ${country.flag} #${rank}</span></a>`;
  }
  const [login, name, metric, , rank] = row;
  const unit = mode === 'developers' ? 'followers' : 'contributions';
  return `<a class="result" role="option" data-result${idAttr} href="${countryHref(country, mode, { focus: login })}">
    ${avatar({ login }, 'small')}
    <span class="label">${esc(name || login)}<small>@${esc(login)}</small></span>
    <span class="aside">${compact(metric)} ${unit} · ${country.flag} #${rank}</span></a>`;
}

function countryResult(country, { id } = {}) {
  return `<a class="result" role="option" data-result${id ? ` id="${id}"` : ''} href="${countryHref(country)}">
    <span class="glyph" aria-hidden="true">${country.flag}</span>
    <span class="label">${esc(country.name)}<small>${esc(country.region || '')} · ${esc(country.code)}</small></span>
    <span class="aside">${icon('star')} ${compact(country.modes.repositories.total)} · ${full(country.modes.developers.entries)} devs</span></a>`;
}

function mountSearch() {
  main.innerHTML = `<div class="wrap">
    <div class="page-head"><div><h1>Search</h1><p class="lede">Every country, repository, developer and contributor in GitSphere.</p></div></div>
    <div class="toolbar" role="search">${filterField('Search countries, repositories, developers, contributors…', '')}</div>
    <div class="search-groups" data-results></div>
  </div>`;
  const results = main.querySelector('[data-results]');
  let token = 0;

  const group = (title, body, count) => `<section aria-label="${esc(title)}"><div class="section-head"><h2>${esc(title)}</h2>${count ? `<span class="lede">${count}</span>` : ''}</div>${body}</section>`;

  return {
    update(params) {
      syncControls(main, params, { key: '', dir: '' });
      const q = (params.q || '').trim();
      setTitle(q ? `“${q}”` : 'Search');
      const mine = ++token;
      if (!q) {
        results.innerHTML = emptyState('Start typing to search', 'Try a country (“Japan”), a repository (“react”) or a username (“torvalds”).');
        return;
      }
      const countries = searchCountries(state.countries, q, 24);
      const sections = {
        countries: group('Countries', countries.length ? `<ol class="rows">${countries.map((c) => `<li>${countryResult(c)}</li>`).join('')}</ol>` : '<p class="lede">No countries match.</p>', countries.length ? plural(countries.length, 'match', 'matches') : ''),
      };
      for (const mode of MODES) sections[mode] = group(MODE_LABELS[mode].title, skeleton(2), '');
      const paint = () => {
        if (mine !== token) return;
        results.innerHTML = ['countries', ...MODES].map((key) => sections[key]).join('');
      };
      paint();
      for (const mode of MODES) {
        searchMode(mode, q, 50)
          .then(({ hits, total }) => {
            sections[mode] = group(
              MODE_LABELS[mode].title,
              hits.length ? `<ol class="rows">${hits.map((row) => `<li>${resultItem(mode, row)}</li>`).join('')}</ol>` : `<p class="lede">No ${MODE_LABELS[mode].title.toLowerCase()} match.</p>`,
              total ? `${total > hits.length ? `Top ${hits.length} of ` : ''}${plural(total, 'match', 'matches')}` : '',
            );
            paint();
          })
          .catch(() => {
            sections[mode] = group(MODE_LABELS[mode].title, '<p class="lede">Could not load the search index.</p>', '');
            paint();
          });
      }
    },
  };
}

// ------------------------------------------------------------------ about ---

function mountAbout() {
  setTitle('About');
  const status = Object.entries(STATUS_INFO)
    .map(([key, info]) => `<li>${statusBadge(key)} ${esc(info.hint)}</li>`)
    .join('');
  main.innerHTML = `<div class="wrap prose">
    <h1>About GitSphere Explorer</h1>
    <p class="lede">An interactive view of the <a href="${REPO}">GitSphere</a> rankings, rebuilt automatically every time the data pipeline publishes new results.</p>
    <h2>What's ranked</h2>
    <ul>
      <li><b>Repositories</b>: public, non-fork repositories by stars, attributed to a country by the owner's public profile location.</li>
      <li><b>Developers</b>: users by followers. Organizations are excluded.</li>
      <li><b>Contributors</b>: users by public contributions over a rolling 12-month window.</li>
    </ul>
    <h2>Statuses</h2>
    <ul style="list-style:none;padding:0;display:grid;gap:8px">${status}</ul>
    <h2>Tips</h2>
    <ul>
      <li>Press <kbd>/</kbd> or <kbd>Ctrl</kbd> <kbd>K</kbd> anywhere to search.</li>
      <li>Every filter and sort is part of the URL, so you can bookmark or share exactly what you see.</li>
      <li>On the Countries page, switch to <b>Table</b> to sort countries by any column.</li>
    </ul>
    <h2>Data</h2>
    <p data-about-data></p>
    <p>Methodology: <a href="${REPO}/blob/main/docs/METHODOLOGY.md">docs/METHODOLOGY.md</a>. GitSphere is independent and not affiliated with GitHub.</p>
  </div>`;
  const { meta } = state;
  main.querySelector('[data-about-data]').innerHTML = `Rankings generated ${esc(formatDate(meta.generatedAt))} (${esc(timeAgo(meta.generatedAt))}). Star scan verified to ${full(meta.scans.repositoriesVerifiedFloor || 0)}★, follower scan to ${full(meta.scans.followersVerifiedFloor || 0)} followers. Build <code>${esc(meta.build)}</code>.`;
  return { update() {} };
}

// ================================================================ routing ===

const VIEWS = { home: mountHome, countries: mountCountries, country: mountCountry, world: mountWorld, search: mountSearch, about: mountAbout };

function render() {
  if (!state.meta) return;
  const route = parseRoute(location.hash);
  const key = JSON.stringify([route.view, route.country || '', route.mode || '']);
  const previous = state.current;
  if (!previous || previous.key !== key) {
    const sameArea = previous && previous.view === route.view && previous.country === route.country && route.view !== 'home';
    const instance = VIEWS[route.view](route);
    state.current = { key, view: route.view, country: route.country, ...instance };
    for (const link of document.querySelectorAll('[data-nav]')) {
      const active = link.dataset.nav === route.view || (link.dataset.nav === 'countries' && route.view === 'country');
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (!sameArea && !route.params.focus) window.scrollTo(0, 0);
  }
  state.current.update(route.params);
}

// =============================================================== palette ===

const palette = document.getElementById('palette');
const paletteInput = document.getElementById('palette-input');
const paletteResults = document.getElementById('palette-results');
const indexStatus = palette.querySelector('[data-index-status]');
let paletteToken = 0;
let lastFocus = null;

function openPalette(initial = '') {
  lastFocus = document.activeElement;
  palette.dataset.openedAt = location.hash;
  palette.hidden = false;
  document.body.style.overflow = 'hidden';
  paletteInput.value = initial;
  paletteInput.focus();
  // Warm the indexes so results arrive quickly.
  for (const mode of MODES) loadIndex(mode).catch(() => {});
  runPalette();
}

function closePalette() {
  paletteInput.blur();
  palette.hidden = true;
  document.body.style.overflow = '';
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}

function selectResult(next) {
  const items = [...paletteResults.querySelectorAll('[data-result]')];
  if (!items.length) return;
  const current = items.findIndex((item) => item.getAttribute('aria-selected') === 'true');
  let index = next === 'first' ? 0 : current + next;
  index = (index + items.length) % items.length;
  items.forEach((item, i) => item.setAttribute('aria-selected', String(i === index)));
  paletteInput.setAttribute('aria-activedescendant', items[index].id);
  items[index].scrollIntoView({ block: 'nearest' });
}

const runPalette = debounce(() => {
  const q = paletteInput.value.trim();
  const mine = ++paletteToken;
  if (!q) {
    const popular = sortItems('countries', state.countries, 'stars', 'desc').slice(0, 6);
    paletteResults.innerHTML = `<div class="palette-hint">Type a country, repository, username or name. Popular countries:</div>
      <div class="palette-group">${popular.map((country, i) => countryResult(country, { id: `pr-c${i}` })).join('')}</div>`;
    paletteResults.dataset.query = '';
    selectResult('first');
    return;
  }
  const groups = { countries: searchCountries(state.countries, q, 5).map((country, i) => countryResult(country, { id: `pr-c${i}` })), repositories: null, developers: null, contributors: null };
  const totals = {};
  const paint = () => {
    if (mine !== paletteToken) return;
    // Keep the highlighted result across repaints of the same query only.
    const selected = paletteResults.dataset.query === q ? paletteResults.querySelector('[aria-selected="true"]')?.id : null;
    const section = (title, items, total) =>
      items === null
        ? `<div class="palette-group"><h4>${title}<span>searching…</span></h4></div>`
        : items.length
          ? `<div class="palette-group"><h4>${title}<span>${total > items.length ? `${full(total)} matches` : ''}</span></h4>${items.join('')}</div>`
          : '';
    const html = [
      section('Countries', groups.countries, groups.countries.length),
      ...MODES.map((mode) => section(MODE_LABELS[mode].title, groups[mode], totals[mode])),
    ].join('');
    const nothing = groups.countries.length === 0 && MODES.every((mode) => Array.isArray(groups[mode]) && groups[mode].length === 0);
    paletteResults.innerHTML = `${nothing ? `<div class="palette-hint">No results for “${esc(q)}”.</div>` : html}
      <div class="palette-group"><a class="result" role="option" data-result id="pr-all" href="${buildHash('search', { q })}"><span class="glyph" aria-hidden="true">${icon('search')}</span><span class="label">See all results for “${esc(q)}”</span></a></div>`;
    paletteResults.dataset.query = q;
    const keep = selected && document.getElementById(selected);
    if (keep) keep.setAttribute('aria-selected', 'true');
    else selectResult('first');
  };
  paint();
  let pending = MODES.length;
  indexStatus.textContent = 'Searching…';
  for (const mode of MODES) {
    searchMode(mode, q, 5)
      .then(({ hits, total }) => {
        groups[mode] = hits.map((row, i) => resultItem(mode, row, { id: `pr-${mode[0]}${i}` }));
        totals[mode] = total;
      })
      .catch(() => {
        groups[mode] = [];
      })
      .finally(() => {
        pending -= 1;
        if (mine === paletteToken && !pending) indexStatus.textContent = `Searching ${full(state.meta.totals.repositories + state.meta.totals.developers + state.meta.totals.contributors)} entries`;
        paint();
      });
  }
}, 90);

paletteInput.addEventListener('input', runPalette);
paletteInput.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    selectResult(1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    selectResult(-1);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const selected = paletteResults.querySelector('[aria-selected="true"]') || paletteResults.querySelector('[data-result]');
    if (selected) {
      closePalette();
      location.hash = selected.getAttribute('href');
    }
  }
});
palette.addEventListener('click', (event) => {
  if (event.target === palette || event.target.closest('[data-close-search]')) closePalette();
  else if (event.target.closest('[data-result]')) closePalette();
});
palette.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closePalette();
  } else if (event.key === 'Tab') {
    // Keep focus inside the dialog.
    const focusable = [...palette.querySelectorAll('input, button, a[href]')].filter((element) => element.offsetParent !== null);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

// ================================================================= events ===

document.addEventListener('keydown', (event) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((event.key === '/' && !typing) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
    if (!palette.hidden) return;
    event.preventDefault();
    openPalette();
  }
});

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-open-search]')) {
    event.preventDefault();
    openPalette();
  }
});

document.querySelector('[data-skip]').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});

const onFilterInput = debounce((value) => setParams({ q: value, focus: '' }), 140);

main.addEventListener('input', (event) => {
  const element = event.target.closest('[data-param]');
  if (!element) return;
  if (element.dataset.param === 'q') {
    const clear = main.querySelector('[data-action="clear-q"]');
    if (clear) clear.hidden = !element.value;
    onFilterInput(element.value);
  }
});

main.addEventListener('change', (event) => {
  const element = event.target.closest('select[data-param]');
  if (!element) return;
  const change = { [element.dataset.param]: element.value, focus: '' };
  if (element.dataset.param === 'sort') change.dir = '';
  if (element.dataset.param === 'region') change.country = '';
  setParams(change);
});

main.addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  const { params } = parseRoute(location.hash);
  if (target.dataset.action === 'toggle-dir') {
    const route = parseRoute(location.hash);
    const kind = route.view === 'countries' ? 'countries' : route.mode;
    const sort = resolveSort(kind, params.sort, params.dir);
    setParams({ dir: sort.dir === 'asc' ? 'desc' : 'asc', focus: '' });
  } else if (target.dataset.action === 'clear-q') {
    const input = main.querySelector('[data-param="q"]');
    if (input) {
      input.value = '';
      input.focus();
    }
    setParams({ q: '' });
  } else if (target.dataset.action === 'clear-filters') {
    setParams({ q: '', region: '', letter: '', language: '', country: '', focus: '' });
  } else if (target.dataset.action === 'more') {
    const container = target.closest('[data-results]');
    container._limit += MORE;
    container._rerender();
  } else if (target.dataset.layout) {
    setParams({ view: target.dataset.layout === 'table' ? 'table' : '' });
  } else if ('setRegion' in target.dataset) {
    setParams({ region: target.dataset.setRegion, letter: '' });
  } else if ('setLetter' in target.dataset) {
    setParams({ letter: target.dataset.setLetter });
  } else if (target.dataset.sortColumn) {
    const key = target.dataset.sortColumn;
    const sort = resolveSort('countries', params.sort, params.dir);
    setParams({ sort: key, dir: sort.key === key ? (sort.dir === 'asc' ? 'desc' : 'asc') : SORTS.countries[key].dir });
  }
});

// Broken avatar images fall back to the initial underneath.
main.addEventListener('error', (event) => {
  if (event.target.tagName === 'IMG' && event.target.closest('.avatar')) event.target.remove();
}, true);
paletteResults.addEventListener('error', (event) => {
  if (event.target.tagName === 'IMG') event.target.remove();
}, true);

window.addEventListener('hashchange', () => {
  // Back/forward while searching closes the dialog; a navigation the palette
  // itself started (already applied when it opened) does not.
  if (!palette.hidden && palette.dataset.openedAt !== location.hash) closePalette();
  render();
});

// ================================================================== theme ===

const THEMES = ['system', 'dark', 'light'];
const themeButton = document.querySelector('[data-theme-toggle]');
const systemLight = window.matchMedia('(prefers-color-scheme: light)');

function applyTheme(pref) {
  const theme = pref === 'system' ? (systemLight.matches ? 'light' : 'dark') : pref;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.themePref = pref;
  themeButton.querySelector('[data-theme-icon]').innerHTML = ICON_PATHS[pref === 'system' ? 'monitor' : pref === 'dark' ? 'moon' : 'sun'];
  const label = { system: 'Theme: system', dark: 'Theme: dark', light: 'Theme: light' }[pref];
  themeButton.setAttribute('aria-label', `${label}. Activate to change.`);
  themeButton.title = label;
}

themeButton.addEventListener('click', () => {
  const current = document.documentElement.dataset.themePref || 'system';
  const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
  try {
    localStorage.setItem('gitsphere-theme', next);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  applyTheme(next);
});
systemLight.addEventListener('change', () => applyTheme(document.documentElement.dataset.themePref || 'system'));
applyTheme(document.documentElement.dataset.themePref || 'system');

// ============================================================== freshness ===

const toast = document.querySelector('[data-toast]');
toast.querySelector('[data-reload]').addEventListener('click', () => location.reload());
toast.querySelector('[data-dismiss-toast]').addEventListener('click', () => {
  toast.hidden = true;
  toast.dataset.dismissed = 'true';
});

function paintFreshness() {
  const { meta } = state;
  const element = document.querySelector('[data-freshness]');
  if (!meta || !element) return;
  element.innerHTML = `Rankings updated <b title="${esc(meta.generatedAt || '')}">${esc(timeAgo(meta.generatedAt))}</b> · ${esc(formatDate(meta.generatedAt))} · refreshed automatically from the GitSphere pipeline`;
}

async function checkForUpdate() {
  if (document.hidden || toast.dataset.dismissed) return;
  const build = await latestBuild();
  if (build && state.meta && build !== state.meta.build) toast.hidden = false;
  paintFreshness();
}

// ================================================================== start ===

async function start() {
  try {
    const meta = await loadMeta();
    state.meta = meta;
    state.countries = meta.countries;
    state.byCode = new Map(meta.countries.map((country) => [country.code, country]));
  } catch (error) {
    main.innerHTML = `<div class="wrap">${emptyState(
      'Could not load GitSphere data',
      'The rankings could not be loaded. Check your connection and try again, or browse the Markdown rankings on GitHub.',
      `<p><button class="button primary" type="button" onclick="location.reload()">Retry</button> <a class="button" href="${REPO}#readme">Open on GitHub</a></p>`,
    )}</div>`;
    console.error(error);
    return;
  }
  paintFreshness();
  render();
  setInterval(checkForUpdate, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkForUpdate();
  });
}

start();
