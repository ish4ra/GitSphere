// Pure helpers shared by the browser app and the Node test suite.
// No DOM access in this module.

export const MODES = ['repositories', 'developers', 'contributors'];

export const MODE_LABELS = {
  repositories: { title: 'Repositories', singular: 'repository', metric: 'stars', short: 'Repos' },
  developers: { title: 'Developers', singular: 'developer', metric: 'followers', short: 'Developers' },
  contributors: { title: 'Contributors', singular: 'contributor', metric: 'contributions', short: 'Contributors' },
};

export const STATUS_INFO = {
  published: { label: 'Published', hint: 'Coverage established by the scans.' },
  provisional: { label: 'Provisional', hint: 'Verified results while deeper discovery continues.' },
  building: { label: 'Building', hint: 'Discovery has started; results are not yet published.' },
  stale: { label: 'Stale', hint: 'Not refreshed recently.' },
  empty: { label: 'No results', hint: 'No attributable results yet.' },
  blocked: { label: 'Blocked', hint: 'Discovery is blocked for this country.' },
};

// ---------------------------------------------------------------- text ---

/** Lower-case, accent-free, single-spaced text for matching and A–Z grouping. */
export function fold(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** The A–Z letter a country name is filed under ("Åland Islands" → "A"). */
export function initialOf(name) {
  const first = fold(name).replace(/^[^a-z0-9]+/, '').charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : '#';
}

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

/** Only allow absolute https URLs on hosts we expect; everything else becomes '#'. */
export function safeUrl(value) {
  const url = String(value ?? '');
  return /^https:\/\/(github\.com|avatars\.githubusercontent\.com)\/[^\s"'<>]*$/.test(url) ? url : '#';
}

export function githubProfile(login) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(String(login)) ? `https://github.com/${login}` : '#';
}

export function githubRepo(nameWithOwner) {
  return /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(String(nameWithOwner)) ? `https://github.com/${nameWithOwner}` : '#';
}

export function avatarUrl({ avatar, login }, size = 64) {
  if (Number.isInteger(avatar) && avatar > 0) return `https://avatars.githubusercontent.com/u/${avatar}?s=${size}&v=4`;
  const profile = githubProfile(login);
  return profile === '#' ? '' : `${profile}.png?size=${size}`;
}

// --------------------------------------------------------------- numbers ---

const compactFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const fullFormat = new Intl.NumberFormat('en');

export function compact(value) {
  const number = Number(value) || 0;
  return number < 10000 ? fullFormat.format(number) : compactFormat.format(number);
}

export function full(value) {
  return fullFormat.format(Number(value) || 0);
}

/** "3 hours ago" style relative time; `now` is injectable for tests. */
export function timeAgo(iso, now = Date.now()) {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return 'unknown';
  const seconds = Math.round((now - then) / 1000);
  if (seconds < 45) return 'just now';
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(-Math.round(seconds / size), unit);
  }
  return rtf.format(-seconds, 'second');
}

export function formatDate(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(time);
}

// --------------------------------------------------------------- sorting ---

const byText = (get) => (a, b) => fold(get(a)).localeCompare(fold(get(b)), 'en');
const byNumber = (get) => (a, b) => (Number(get(a)) || 0) - (Number(get(b)) || 0);
const byDate = (get) => (a, b) => (Date.parse(get(a)) || 0) - (Date.parse(get(b)) || 0);

/**
 * Sort definitions. `dir` is the natural default direction; `compare` sorts
 * ascending. Ties always fall back to the official rank (or name).
 */
export const SORTS = {
  countries: {
    name: { label: 'Name (A–Z)', dir: 'asc', compare: byText((c) => c.name) },
    stars: { label: 'Total stars', dir: 'desc', compare: byNumber((c) => c.modes.repositories.total) },
    repositories: { label: 'Repositories ranked', dir: 'desc', compare: byNumber((c) => c.modes.repositories.entries) },
    topRepository: { label: 'Most-starred repository', dir: 'desc', compare: byNumber((c) => c.modes.repositories.top) },
    followers: { label: 'Total followers', dir: 'desc', compare: byNumber((c) => c.modes.developers.total) },
    developers: { label: 'Developers ranked', dir: 'desc', compare: byNumber((c) => c.modes.developers.entries) },
    topDeveloper: { label: 'Most-followed developer', dir: 'desc', compare: byNumber((c) => c.modes.developers.top) },
    contributions: { label: 'Total contributions', dir: 'desc', compare: byNumber((c) => c.modes.contributors.total) },
    contributors: { label: 'Contributors ranked', dir: 'desc', compare: byNumber((c) => c.modes.contributors.entries) },
    region: { label: 'Region', dir: 'asc', compare: byText((c) => c.region) },
  },
  repositories: {
    rank: { label: 'Rank', dir: 'asc', compare: byNumber((r) => r.rank) },
    stars: { label: 'Stars', dir: 'desc', compare: byNumber((r) => r.stars) },
    forks: { label: 'Forks', dir: 'desc', compare: byNumber((r) => r.forks) },
    name: { label: 'Name', dir: 'asc', compare: byText((r) => r.name) },
    language: { label: 'Language', dir: 'asc', compare: byText((r) => r.language || '￿') },
    pushed: { label: 'Recently pushed', dir: 'desc', compare: byDate((r) => r.pushedAt) },
    created: { label: 'Newest', dir: 'desc', compare: byDate((r) => r.createdAt) },
  },
  developers: {
    rank: { label: 'Rank', dir: 'asc', compare: byNumber((u) => u.rank) },
    followers: { label: 'Followers', dir: 'desc', compare: byNumber((u) => u.followers) },
    publicRepos: { label: 'Public repos', dir: 'desc', compare: byNumber((u) => u.publicRepos) },
    login: { label: 'Username', dir: 'asc', compare: byText((u) => u.login) },
    name: { label: 'Name', dir: 'asc', compare: byText((u) => u.name || u.login) },
  },
  contributors: {
    rank: { label: 'Rank', dir: 'asc', compare: byNumber((u) => u.rank) },
    contributions: { label: 'Contributions', dir: 'desc', compare: byNumber((u) => u.contributions?.total) },
    commits: { label: 'Commits', dir: 'desc', compare: byNumber((u) => u.contributions?.commits) },
    pullRequests: { label: 'Pull requests', dir: 'desc', compare: byNumber((u) => u.contributions?.pullRequests) },
    reviews: { label: 'Reviews', dir: 'desc', compare: byNumber((u) => u.contributions?.reviews) },
    issues: { label: 'Issues', dir: 'desc', compare: byNumber((u) => u.contributions?.issues) },
    followers: { label: 'Followers', dir: 'desc', compare: byNumber((u) => u.followers) },
    login: { label: 'Username', dir: 'asc', compare: byText((u) => u.login) },
  },
};

/** For global (all-country) leaderboards "rank" means the global position. */
export const DEFAULT_SORT = { countries: 'name', repositories: 'rank', developers: 'rank', contributors: 'rank' };

export function resolveSort(kind, key, dir) {
  const sorts = SORTS[kind];
  const sortKey = Object.hasOwn(sorts, key) ? key : DEFAULT_SORT[kind];
  const direction = dir === 'asc' || dir === 'desc' ? dir : sorts[sortKey].dir;
  return { key: sortKey, dir: direction };
}

/** Returns a new, stably sorted array. */
export function sortItems(kind, items, key, dir) {
  const { key: sortKey, dir: direction } = resolveSort(kind, key, dir);
  const compare = SORTS[kind][sortKey].compare;
  const tie = kind === 'countries' ? SORTS.countries.name.compare : (a, b) => (a.rank || 0) - (b.rank || 0);
  const sign = direction === 'asc' ? 1 : -1;
  return items
    .map((item, position) => ({ item, position }))
    .sort((a, b) => sign * compare(a.item, b.item) || tie(a.item, b.item) || a.position - b.position)
    .map(({ item }) => item);
}

// ------------------------------------------------------------- filtering ---

/** Every whitespace-separated token must appear in one of the fields. */
export function matchesAll(query, fields) {
  const tokens = fold(query).split(' ').filter(Boolean);
  if (!tokens.length) return true;
  const haystack = fold(fields.filter(Boolean).join(' '));
  return tokens.every((token) => haystack.includes(token));
}

export function filterCountries(countries, { q = '', region = '', letter = '', withResults = '' } = {}) {
  return countries.filter((country) => {
    if (region && country.region !== region) return false;
    if (letter && initialOf(country.name) !== letter) return false;
    if (withResults && !(country.modes?.[withResults]?.entries > 0)) return false;
    return matchesAll(q, [country.name, country.code, country.region, ...(country.aliases || [])]);
  });
}

export function filterEntries(mode, entries, { q = '', language = '', country = '' } = {}) {
  return entries.filter((entry) => {
    if (language && (entry.language || '') !== language) return false;
    if (country && entry.country !== country) return false;
    if (mode === 'repositories') return matchesAll(q, [entry.name, entry.description, entry.language, entry.owner?.location]);
    return matchesAll(q, [entry.login, entry.name, entry.location]);
  });
}

/** Distinct languages with counts, most common first. */
export function languageCounts(entries) {
  const counts = new Map();
  for (const entry of entries) if (entry.language) counts.set(entry.language, (counts.get(entry.language) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ---------------------------------------------------------------- search ---

/**
 * Relevance of one candidate for a folded query: exact > prefix > word
 * prefix > substring, across the candidate's folded keys. 0 means no match.
 */
export function relevance(query, keys, weights = null) {
  if (!query) return 0;
  const tokens = query.split(' ').filter(Boolean);
  let best = 0;
  for (const [position, key] of keys.entries()) {
    if (!key) continue;
    let score;
    if (key === query) score = 100;
    else if (key.startsWith(query)) score = 80;
    else if (key.includes(` ${query}`) || key.includes(`/${query}`) || key.includes(`-${query}`)) score = 60;
    else if (key.includes(query)) score = 40;
    else if (tokens.length > 1 && tokens.every((token) => key.includes(token))) score = 30;
    else score = 0;
    if (weights) score *= weights[position] ?? 1;
    if (score > best) best = score;
  }
  return best;
}

/**
 * Searches a compact index (see src/site/build.js) and returns the best
 * `limit` hits. `keysOf(row)` returns the folded keys (optionally weighted
 * per position by `weights`); `metricOf(row)` breaks ties so popular entries
 * come first.
 */
export function searchRows(rows, rawQuery, { keysOf, metricOf, weights = null, limit = 20 }) {
  const query = fold(rawQuery);
  if (!query) return { hits: [], total: 0 };
  const hits = [];
  let total = 0;
  for (const row of rows) {
    const score = relevance(query, keysOf(row), weights);
    if (!score) continue;
    total += 1;
    hits.push({ row, score, metric: metricOf(row) });
  }
  hits.sort((a, b) => b.score - a.score || b.metric - a.metric);
  return { hits: hits.slice(0, limit).map((hit) => hit.row), total };
}

export function searchCountries(countries, rawQuery, limit = 8) {
  const query = fold(rawQuery);
  if (!query) return [];
  return countries
    .map((country) => ({
      country,
      score: Math.max(
        relevance(query, [fold(country.name), ...(country.aliases || []).map(fold)]),
        fold(country.code) === query ? 90 : 0,
      ),
    }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || b.country.modes.repositories.total - a.country.modes.repositories.total)
    .slice(0, limit)
    .map((hit) => hit.country);
}

// --------------------------------------------------------------- routing ---

/**
 * Hash routes:
 *   #/                         home
 *   #/countries?…              country browser
 *   #/country/<slug>/<mode>?…  one country's leaderboard
 *   #/world/<mode>?…           all-country leaderboard
 *   #/search?q=…               full search results
 */
export function parseRoute(hash) {
  const raw = String(hash || '').replace(/^#!?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  const params = Object.fromEntries(new URLSearchParams(queryPart));
  const [view = 'home', first, second] = segments;
  if (view === 'countries') return { view: 'countries', params };
  if (view === 'country' && first) return { view: 'country', country: first, mode: MODES.includes(second) ? second : 'repositories', params };
  if (view === 'world') return { view: 'world', mode: MODES.includes(first) ? first : 'repositories', params };
  if (view === 'search') return { view: 'search', params };
  if (view === 'about') return { view: 'about', params };
  return { view: 'home', params };
}

export function buildHash(path, params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const suffix = query.toString();
  return `#/${path.replace(/^\/+/, '')}${suffix ? `?${suffix}` : ''}`;
}

/** Find a country by slug or ISO code. */
export function findCountry(countries, key) {
  const wanted = fold(key);
  return countries.find((country) => country.slug === wanted || fold(country.code) === wanted) || null;
}

// ---------------------------------------------------------- languages ---

const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219', Go: '#00ADD8', Rust: '#dea584',
  'C++': '#f34b7d', C: '#555555', 'C#': '#178600', PHP: '#4F5D95', Ruby: '#701516', Kotlin: '#A97BFF', Swift: '#F05138',
  Dart: '#00B4AB', Shell: '#89e051', HTML: '#e34c26', CSS: '#663399', Vue: '#41b883', Svelte: '#ff3e00', Lua: '#000080',
  'Jupyter Notebook': '#DA5B0B', Scala: '#c22d40', Elixir: '#6e4a7e', Haskell: '#5e5086', Clojure: '#db5855',
  'Objective-C': '#438eff', R: '#198CE7', Perl: '#0298c3', Zig: '#ec915c', Nix: '#7e7eff', SCSS: '#c6538c',
  Markdown: '#083fa1', TeX: '#3D6117', 'Vim Script': '#199f4b', PowerShell: '#012456', Julia: '#a270ba', MDX: '#fcb32c',
  Solidity: '#AA6746', Assembly: '#6E4C13', Elm: '#60B5CC', OCaml: '#ef7a08', 'Emacs Lisp': '#c065db', Erlang: '#B83998',
};

export function languageColor(language) {
  if (!language) return '#8b98a9';
  if (LANGUAGE_COLORS[language]) return LANGUAGE_COLORS[language];
  let hash = 0;
  for (const char of language) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 55% 55%)`;
}
