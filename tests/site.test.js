import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COUNTRIES } from '../src/countries.js';
import { detectSecrets } from '../src/core/sanitize.js';
import { REGIONS, regionOf } from '../src/site/regions.js';
import { TOP_LIMIT, avatarId, buildSiteData, slimRepository, slimUser, stampImports, writeSite } from '../src/site/build.js';
import {
  buildHash,
  compact,
  escapeHtml,
  filterCountries,
  filterEntries,
  findCountry,
  fold,
  initialOf,
  languageCounts,
  parseRoute,
  relevance,
  resolveSort,
  safeUrl,
  searchCountries,
  searchRows,
  sortItems,
  timeAgo,
  avatarUrl,
  githubProfile,
  githubRepo,
} from '../site/js/lib.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const summary = JSON.parse(readFileSync(path.join(root, 'data/summary.json'), 'utf8'));

// --------------------------------------------------------------- regions ---

test('every country belongs to exactly one known region', () => {
  for (const country of COUNTRIES) assert.ok(REGIONS.includes(regionOf(country.code)), country.code);
  assert.equal(regionOf('ZZ'), null);
});

// ------------------------------------------------------------- lib: text ---

test('fold and initialOf file accented names under their base letter', () => {
  assert.equal(fold('  Åland   Islands '), 'aland islands');
  assert.equal(initialOf('Åland Islands'), 'A');
  assert.equal(initialOf("Côte d'Ivoire"), 'C');
  assert.equal(initialOf('Réunion'), 'R');
  assert.equal(initialOf('123'), '#');
});

test('escapeHtml and safeUrl neutralise untrusted data', () => {
  assert.equal(escapeHtml(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.equal(safeUrl('javascript:alert(1)'), '#');
  assert.equal(safeUrl('https://evil.example/x'), '#');
  assert.equal(safeUrl('https://github.com/a" onmouseover="x'), '#');
  assert.equal(safeUrl('https://github.com/torvalds'), 'https://github.com/torvalds');
  assert.equal(githubProfile('torvalds'), 'https://github.com/torvalds');
  assert.equal(githubProfile('bad/login'), '#');
  assert.equal(githubRepo('torvalds/linux'), 'https://github.com/torvalds/linux');
  assert.equal(githubRepo('<x>/y'), '#');
  assert.equal(avatarUrl({ avatar: 1024025 }), 'https://avatars.githubusercontent.com/u/1024025?s=64&v=4');
  assert.equal(avatarUrl({ login: 'octo-cat' }, 40), 'https://github.com/octo-cat.png?size=40');
  assert.equal(avatarUrl({ login: '"><script>' }), '');
});

test('numbers and times format for humans', () => {
  assert.equal(compact(9999), '9,999');
  assert.equal(compact(12345), '12.3K');
  assert.equal(compact(568952), '569K');
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.equal(timeAgo('2026-12-13T11:59:50Z', now), 'just now');
  assert.equal(timeAgo('2026-12-13T09:00:00Z', now), '3 hours ago');
  assert.equal(timeAgo('2026-12-12T12:00:00Z', now), 'yesterday');
  assert.equal(timeAgo('not a date', now), 'unknown');
});

// ---------------------------------------------------------- lib: sorting ---

const sample = [
  { rank: 1, name: 'b/beta', stars: 50, forks: 9, language: 'Go', pushedAt: '2026-01-01', createdAt: '2020-01-01' },
  { rank: 2, name: 'a/alpha', stars: 50, forks: 1, language: null, pushedAt: '2026-06-01', createdAt: '2024-01-01' },
  { rank: 3, name: 'c/Ćharlie', stars: 10, forks: 30, language: 'Rust', pushedAt: null, createdAt: '2022-01-01' },
];

test('sorts use natural default directions and fall back to rank on ties', () => {
  assert.deepEqual(resolveSort('repositories'), { key: 'rank', dir: 'asc' });
  assert.deepEqual(resolveSort('repositories', 'stars'), { key: 'stars', dir: 'desc' });
  assert.deepEqual(resolveSort('repositories', 'nope', 'sideways'), { key: 'rank', dir: 'asc' });
  assert.deepEqual(resolveSort('countries', 'toString'), { key: 'name', dir: 'asc' }, 'no prototype keys');
  const ranks = (key, dir) => sortItems('repositories', sample, key, dir).map((entry) => entry.rank);
  assert.deepEqual(ranks('stars'), [1, 2, 3]);
  assert.deepEqual(ranks('stars', 'asc'), [3, 1, 2]);
  assert.deepEqual(ranks('forks'), [3, 1, 2]);
  assert.deepEqual(ranks('name'), [2, 1, 3], 'accent-insensitive names');
  assert.deepEqual(ranks('language'), [1, 3, 2], 'missing language sorts last');
  assert.deepEqual(ranks('pushed'), [2, 1, 3]);
  assert.deepEqual(ranks('created'), [2, 3, 1]);
  assert.deepEqual(sample.map((entry) => entry.rank), [1, 2, 3], 'input untouched');
});

test('contributor and developer sorts read nested metrics', () => {
  const users = [
    { rank: 1, login: 'zed', followers: 5, publicRepos: 1, contributions: { total: 100, commits: 10, pullRequests: 5, reviews: 0, issues: 1 } },
    { rank: 2, login: 'amy', followers: 50, publicRepos: 9, contributions: { total: 90, commits: 80, pullRequests: 1, reviews: 7, issues: 0 } },
  ];
  assert.deepEqual(sortItems('contributors', users, 'commits').map((u) => u.login), ['amy', 'zed']);
  assert.deepEqual(sortItems('contributors', users, 'contributions').map((u) => u.login), ['zed', 'amy']);
  assert.deepEqual(sortItems('developers', users, 'login').map((u) => u.login), ['amy', 'zed']);
  assert.deepEqual(sortItems('developers', users, 'publicRepos', 'asc').map((u) => u.login), ['zed', 'amy']);
});

// --------------------------------------------------------- lib: filters ---

test('country filters combine text, aliases, region and letter', async () => {
  const { meta } = await built();
  const names = (params) => filterCountries(meta.countries, params).map((c) => c.name);
  assert.ok(names({ letter: 'B' }).every((name) => initialOf(name) === 'B'));
  assert.ok(names({ letter: 'A' }).includes('Åland Islands'));
  assert.deepEqual(names({ q: 'netherl' }), ['Caribbean Netherlands', 'Netherlands']);
  assert.deepEqual(names({ q: 'netherl', region: 'Europe' }), ['Netherlands']);
  assert.ok(names({ q: 'usa' }).includes('United States') || names({ q: 'us' }).includes('United States'));
  assert.equal(filterCountries(meta.countries, { region: 'Antarctica' }).length, 1);
  assert.equal(filterCountries(meta.countries, {}).length, COUNTRIES.length);
  assert.equal(findCountry(meta.countries, 'US').name, 'United States');
  assert.equal(findCountry(meta.countries, 'united-states').code, 'US');
  assert.equal(findCountry(meta.countries, 'atlantis'), null);
});

test('entry filters match all tokens across fields and filter by language', () => {
  assert.deepEqual(filterEntries('repositories', sample, { q: 'charlie' }).map((e) => e.rank), [3]);
  assert.deepEqual(filterEntries('repositories', sample, { language: 'Go' }).map((e) => e.rank), [1]);
  assert.deepEqual(filterEntries('repositories', sample, { q: 'a/ alpha' }).map((e) => e.rank), [2]);
  const people = [{ login: 'torvalds', name: 'Linus Torvalds', location: 'Portland, OR' }];
  assert.equal(filterEntries('developers', people, { q: 'linus portland' }).length, 1);
  assert.equal(filterEntries('developers', people, { q: 'linus berlin' }).length, 0);
  assert.deepEqual(languageCounts(sample), [['Go', 1], ['Rust', 1]]);
});

// ---------------------------------------------------------- lib: search ---

test('search ranks exact, prefix and word matches above substrings', () => {
  assert.equal(relevance('react', ['react']), 100);
  assert.equal(relevance('react', ['react-native']), 80);
  assert.equal(relevance('native', ['react-native']), 60);
  assert.equal(relevance('eac', ['react']), 40);
  assert.equal(relevance('react', ['react'], [0.5]), 50);
  assert.equal(relevance('vue', ['react']), 0);
  const rows = [
    { keys: ['a/zzz', 'zzz', 'a react ui kit'], metric: 900 },
    { keys: ['b/react', 'react', 'library'], metric: 10 },
    { keys: ['c/react-dom', 'react-dom', ''], metric: 50 },
  ];
  const { hits, total } = searchRows(rows, 'React', { keysOf: (row) => row.keys, metricOf: (row) => row.metric, weights: [1, 1, 0.5] });
  assert.equal(total, 3);
  assert.deepEqual(hits.map((row) => row.keys[0]), ['b/react', 'c/react-dom', 'a/zzz']);
  assert.deepEqual(searchRows(rows, '   ', { keysOf: (row) => row.keys, metricOf: () => 0 }), { hits: [], total: 0 });
});

test('country search finds names, aliases and ISO codes', async () => {
  const { meta } = await built();
  assert.equal(searchCountries(meta.countries, 'japan')[0].code, 'JP');
  assert.equal(searchCountries(meta.countries, 'DE')[0].code, 'DE');
  assert.equal(searchCountries(meta.countries, 'aland')[0].code, 'AX');
  assert.deepEqual(searchCountries(meta.countries, ''), []);
});

// --------------------------------------------------------- lib: routing ---

test('routes round-trip through the URL hash', () => {
  assert.deepEqual(parseRoute(''), { view: 'home', params: {} });
  assert.deepEqual(parseRoute('#/countries?letter=B&sort=stars'), { view: 'countries', params: { letter: 'B', sort: 'stars' } });
  assert.deepEqual(parseRoute('#/country/japan/developers?focus=a%2Fb'), { view: 'country', country: 'japan', mode: 'developers', params: { focus: 'a/b' } });
  assert.equal(parseRoute('#/country/japan/bogus').mode, 'repositories');
  assert.deepEqual(parseRoute('#/world/contributors'), { view: 'world', mode: 'contributors', params: {} });
  assert.equal(parseRoute('#/nowhere').view, 'home');
  assert.equal(parseRoute('#/country/%E0%A4%A').country, '%E0%A4%A', 'malformed escapes do not throw');
  assert.equal(buildHash('countries', { q: 'côte d', sort: '', region: undefined }), '#/countries?q=c%C3%B4te+d');
  const hash = buildHash('country/japan/repositories', { focus: 'facebook/react', sort: 'stars' });
  assert.deepEqual(parseRoute(hash).params, { focus: 'facebook/react', sort: 'stars' });
});

// ------------------------------------------------------------------ build ---

let cache;
function built() {
  cache ||= buildSiteData(root, { build: 'test' });
  return cache;
}

test('slim records keep display fields and drop the rest', () => {
  const repo = slimRepository({
    rank: 3, id: 'x', name: 'n', nameWithOwner: 'o/n', url: 'javascript:alert(1)', description: ` a  ${'b'.repeat(400)} `,
    stars: '7', forks: null, primaryLanguage: 'Go', license: { spdxId: 'NOASSERTION' }, createdAt: '2020-01-02T03:04:05Z',
    pushedAt: 'garbage', owner: { login: 'o', type: 'Organization', location: 'Oslo', attribution: {} }, verifiedOn: 'x',
  });
  assert.equal(repo.url, null, 'only github.com URLs survive');
  assert.equal(repo.license, null);
  assert.equal(repo.stars, 7);
  assert.equal(repo.forks, 0);
  assert.equal(repo.createdAt, '2020-01-02');
  assert.equal(repo.pushedAt, null);
  assert.ok(repo.description.length <= 280 && repo.description.endsWith('…'));
  assert.deepEqual(Object.keys(repo.owner), ['login', 'type', 'location']);
  assert.equal('id' in repo, false);
  const user = slimUser({ rank: 1, login: 'l', avatarUrl: 'https://avatars.githubusercontent.com/u/42?s=80&v=4', contributions: { public: 9, commits: 4 } }, 'contributors');
  assert.equal(user.avatar, 42);
  assert.deepEqual(user.contributions, { total: 9, commits: 4, pullRequests: 0, reviews: 0, issues: 0, repositories: 0 });
  assert.equal(avatarId('https://example.com/u/1'), null);
});

test('site data covers every country and matches the pipeline summary', async () => {
  const { meta, lists, index, top } = await built();
  assert.equal(meta.countries.length, COUNTRIES.length);
  assert.equal(meta.build, 'test');
  assert.equal(meta.generatedAt, summary.generatedAt);
  for (const mode of ['repositories', 'developers', 'contributors']) {
    assert.equal(meta.totals[mode], summary.modes[mode].entries, `${mode} total`);
    assert.equal(index[mode].length, summary.modes[mode].entries, `${mode} index`);
    assert.deepEqual(meta.counts[mode], summary.modes[mode].counts);
    for (const country of meta.countries) {
      const list = lists[mode][country.code];
      assert.equal(list.entries.length, country.modes[mode].entries, `${mode} ${country.code}`);
      assert.ok(list.entries.every((entry, i, all) => i === 0 || all[i - 1].rank <= entry.rank), `${mode} ${country.code} rank order`);
    }
    const metric = mode === 'repositories' ? (e) => e.stars : mode === 'developers' ? (e) => e.followers : (e) => e.contributions.total;
    assert.ok(top[mode].length <= TOP_LIMIT && top[mode].length === Math.min(TOP_LIMIT, summary.modes[mode].entries));
    top[mode].forEach((entry, i) => {
      assert.equal(entry.rank, i + 1, 'global rank');
      assert.ok(i === 0 || metric(top[mode][i - 1]) >= metric(entry), 'global order');
      assert.ok(meta.countries.some((country) => country.code === entry.country));
    });
    const position = mode === 'repositories' ? 4 : 3;
    assert.ok(index[mode].every((row) => meta.countries[row[position]]), `${mode} index country positions`);
    assert.ok(index[mode].every((row, i, all) => i === 0 || all[i - 1][2] >= row[2]), `${mode} index order`);
  }
  for (const country of meta.countries) assert.ok(meta.regions.includes(country.region), country.code);
});

test('the built site is complete, self-contained and secret-free', async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'gitsphere-site-'));
  try {
    const { meta } = await writeSite(root, out);
    const html = readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /__BUILD__/);
    assert.ok(existsSync(path.join(out, '.nojekyll')));
    // Every relative reference in the HTML and CSS resolves inside the site.
    const references = [...html.matchAll(/(?:href|src)="([^"#][^"]*)"/g)].map((m) => m[1]).filter((u) => !/^https?:/.test(u));
    assert.ok(references.length >= 6);
    for (const reference of references) assert.ok(existsSync(path.join(out, reference.split('?')[0])), reference);
    // Brand assets are copied byte for byte.
    for (const asset of readdirSync(path.join(root, 'assets/brand')).filter((name) => name !== 'README.md')) {
      assert.ok(readFileSync(path.join(out, 'assets/brand', asset)).equals(readFileSync(path.join(root, 'assets/brand', asset))), asset);
    }
    // Module imports are stamped with the build id.
    const mainJs = readFileSync(path.join(out, 'js/main.js'), 'utf8');
    assert.match(mainJs, new RegExp(`from './lib\\.js\\?v=${meta.build}'`));
    for (const mode of ['repositories', 'developers', 'contributors']) {
      for (const country of COUNTRIES) assert.ok(existsSync(path.join(out, 'data', mode, `${country.code}.json`)), `${mode}/${country.code}`);
      for (const kind of ['index', 'top']) {
        const text = readFileSync(path.join(out, 'data', kind, `${mode}.json`), 'utf8');
        assert.deepEqual(detectSecrets(text), [], `${kind}/${mode}`);
      }
    }
    assert.deepEqual(detectSecrets(readFileSync(path.join(out, 'data/meta.json'), 'utf8')), []);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('build ids change with data or site code, never otherwise', async () => {
  const a = await buildSiteData(root, { salt: 'one' });
  const b = await buildSiteData(root, { salt: 'one' });
  const c = await buildSiteData(root, { salt: 'two' });
  assert.equal(a.meta.build, b.meta.build);
  assert.notEqual(a.meta.build, c.meta.build);
  assert.match(a.meta.build, /^[0-9a-f]{12}$/);
});

test('stampImports versions relative module specifiers only', () => {
  const source = "import { a } from './lib.js';\nimport x from 'https://cdn/x.js';\nconst m = import('./data.js');\nimport y from './y.js?v=1';";
  assert.equal(
    stampImports(source, 'abc'),
    "import { a } from './lib.js?v=abc';\nimport x from 'https://cdn/x.js';\nconst m = import('./data.js?v=abc');\nimport y from './y.js?v=1';",
  );
});

test('the explorer never renders data without escaping', () => {
  // Guards the main rendering module: interpolated entry fields go through esc().
  const source = readFileSync(path.join(root, 'site/js/main.js'), 'utf8');
  const raw = [...source.matchAll(/\$\{(?:entry|country|c|repo|row)\.(name|description|login|location|language|license|region)\}/g)].map((m) => m[0]);
  assert.deepEqual(raw, []);
  assert.doesNotMatch(source, /\beval\(|new Function\(|document\.write\(/);
});
