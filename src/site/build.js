// Builds the static GitSphere Explorer (GitHub Pages) from the committed
// ranking data. Read-only with respect to data/, rankings/ and assets/: it
// only writes into the output directory it is given.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { COUNTRIES } from '../countries.js';
import { REGIONS, regionOf } from './regions.js';

export const MODES = ['repositories', 'developers', 'contributors'];

const DATA_PATHS = {
  repositories: (code) => path.join('data', `${code}.json`),
  developers: (code) => path.join('data', 'developers', `${code}.json`),
  contributors: (code) => path.join('data', 'contributors', `${code}.json`),
};

const MAX_DESCRIPTION = 280;
const MAX_INDEX_DESCRIPTION = 90;
/** Size of the precomputed global (all-country) leaderboards. */
export const TOP_LIMIT = 1000;

export const METRICS = {
  repositories: (entry) => entry.stars,
  developers: (entry) => entry.followers,
  contributors: (entry) => entry.contributions.total,
};

function trimTop(mode, entries) {
  const metric = METRICS[mode];
  return entries
    .sort((a, b) => metric(b) - metric(a) || a.rank - b.rank || String(a.name || a.login).localeCompare(String(b.name || b.login)))
    .slice(0, TOP_LIMIT);
}

const text = (value, max = 200) => {
  if (value == null) return null;
  const clean = String(value).replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const day = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);
const githubUrl = (value) => (typeof value === 'string' && /^https:\/\/github\.com\/[^\s"'<>]+$/.test(value) ? value : null);

/** Numeric GitHub avatar id from an avatars.githubusercontent.com URL, or null. */
export function avatarId(url) {
  const match = /^https:\/\/avatars\.githubusercontent\.com\/u\/(\d+)(?:[?#]|$)/.exec(String(url || ''));
  return match ? Number(match[1]) : null;
}

export function slimRepository(entry) {
  return {
    rank: num(entry.rank),
    name: String(entry.nameWithOwner || entry.name || ''),
    url: githubUrl(entry.url),
    description: text(entry.description, MAX_DESCRIPTION),
    stars: num(entry.stars),
    forks: num(entry.forks),
    language: text(entry.primaryLanguage, 40),
    license: entry.license?.spdxId && entry.license.spdxId !== 'NOASSERTION' ? String(entry.license.spdxId) : null,
    createdAt: day(entry.createdAt),
    pushedAt: day(entry.pushedAt),
    archived: Boolean(entry.archived),
    owner: {
      login: String(entry.owner?.login || ''),
      type: entry.owner?.type === 'Organization' ? 'Organization' : 'User',
      location: text(entry.owner?.location, 80),
    },
  };
}

export function slimUser(entry, mode) {
  const user = {
    rank: num(entry.rank),
    login: String(entry.login || ''),
    name: text(entry.name, 80),
    url: githubUrl(entry.url),
    avatar: avatarId(entry.avatarUrl),
    followers: num(entry.followers),
    publicRepos: num(entry.publicRepos),
    location: text(entry.location, 80),
  };
  if (mode === 'contributors') {
    const c = entry.contributions || {};
    user.contributions = {
      total: num(c.public),
      commits: num(c.commits),
      pullRequests: num(c.pullRequests),
      reviews: num(c.reviews),
      issues: num(c.issues),
      repositories: num(c.repositories),
    };
  }
  return user;
}

function aggregate(mode, entries) {
  const metric = METRICS[mode];
  let total = 0;
  let top = 0;
  for (const entry of entries) {
    const value = metric(entry);
    total += value;
    if (value > top) top = value;
  }
  return { entries: entries.length, total, top };
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

/**
 * Reads every ranking file and returns the explorer's data set:
 * meta (summary + per-country aggregates), per-country slim lists and the
 * compact global search indexes.
 */
export async function buildSiteData(root, { build = null, salt = '' } = {}) {
  const summary = await readJson(path.join(root, 'data', 'summary.json'));
  const countries = [];
  const lists = { repositories: {}, developers: {}, contributors: {} };
  const index = {
    repositories: [],
    developers: [],
    contributors: [],
  };
  const top = { repositories: [], developers: [], contributors: [] };
  const hash = createHash('sha256').update(String(salt));

  for (const [position, country] of COUNTRIES.entries()) {
    const record = {
      code: country.code,
      name: country.name,
      slug: country.slug,
      flag: country.flag,
      region: regionOf(country.code),
      aliases: country.aliases,
      modes: {},
    };
    for (const mode of MODES) {
      const file = path.join(root, DATA_PATHS[mode](country.code));
      let raw = null;
      if (existsSync(file)) {
        raw = await readJson(file);
        hash.update(`${mode}:${country.code}:${raw.contentHash || ''}:${raw.updatedAt || ''}`);
      }
      const source = mode === 'repositories' ? raw?.repositories : raw?.users;
      const entries = Array.isArray(source)
        ? source.map((entry) => (mode === 'repositories' ? slimRepository(entry) : slimUser(entry, mode)))
        : [];
      entries.sort((a, b) => a.rank - b.rank);
      lists[mode][country.code] = {
        mode,
        country: { code: country.code, name: country.name, slug: country.slug },
        status: raw?.status || summary.modes?.[mode]?.countries?.[country.code]?.status || 'building',
        updatedAt: raw?.updatedAt || null,
        coverage: raw?.coverage || null,
        entries,
      };
      record.modes[mode] = {
        status: lists[mode][country.code].status,
        updatedAt: raw?.updatedAt || null,
        ...aggregate(mode, entries),
      };

      for (const entry of entries) {
        if (mode === 'repositories') {
          index.repositories.push([entry.name, text(entry.description, MAX_INDEX_DESCRIPTION), entry.stars, entry.language, position, entry.rank]);
        } else {
          const metric = mode === 'developers' ? entry.followers : entry.contributions.total;
          index[mode].push([entry.login, entry.name, metric, position, entry.rank]);
        }
        const candidate = { ...entry, country: country.code };
        top[mode].push(candidate);
      }
      // Keep only the global best so memory stays bounded while reading.
      if (top[mode].length > TOP_LIMIT * 2) top[mode] = trimTop(mode, top[mode]);
    }
    countries.push(record);
  }

  // Global indexes are stored best-first so global leaderboards need no sort.
  for (const mode of MODES) index[mode].sort((a, b) => b[2] - a[2] || String(a[0]).localeCompare(String(b[0])));

  // Global leaderboards: `rank` is the worldwide position, `countryRank` the national one.
  for (const mode of MODES) {
    top[mode] = trimTop(mode, top[mode]).map((entry, position) => ({ ...entry, rank: position + 1, countryRank: entry.rank }));
  }
  const totals = Object.fromEntries(MODES.map((mode) => [mode, index[mode].length]));
  const version = build || hash.update(summary.generatedAt || '').digest('hex').slice(0, 12);

  const meta = {
    schemaVersion: 1,
    build: version,
    generatedAt: summary.generatedAt || null,
    lastSuccessfulRefresh: summary.lastSuccessfulRefresh || null,
    methodologyVersion: summary.methodologyVersion || null,
    scans: {
      repositoriesVerifiedFloor: summary.scans?.repositories?.verifiedFloor ?? null,
      followersVerifiedFloor: summary.scans?.followers?.verifiedFloor ?? null,
    },
    counts: Object.fromEntries(MODES.map((mode) => [mode, summary.modes?.[mode]?.counts || null])),
    totals,
    regions: REGIONS,
    countries,
  };
  return { meta, lists, index, top };
}

/** Writes the full static site into outDir (which is replaced). */
export async function writeSite(root, outDir, options = {}) {
  const salt = await hashDirectory(path.join(root, 'site'));
  const { meta, lists, index, top } = await buildSiteData(root, { salt, ...options });
  await rm(outDir, { recursive: true, force: true });
  await cp(path.join(root, 'site'), outDir, { recursive: true });
  // Brand artwork is copied, never modified (the README is not needed on the site).
  await cp(path.join(root, 'assets', 'brand'), path.join(outDir, 'assets', 'brand'), {
    recursive: true,
    filter: (source) => !source.endsWith('README.md'),
  });

  const dataDir = path.join(outDir, 'data');
  let files = 0;
  let bytes = 0;
  const write = async (relative, value) => {
    const file = path.join(dataDir, relative);
    await mkdir(path.dirname(file), { recursive: true });
    const body = JSON.stringify(value);
    await writeFile(file, body);
    files += 1;
    bytes += Buffer.byteLength(body);
  };

  await write('meta.json', meta);
  for (const mode of MODES) {
    for (const [code, list] of Object.entries(lists[mode])) await write(path.join(mode, `${code}.json`), list);
    await write(path.join('index', `${mode}.json`), index[mode]);
    await write(path.join('top', `${mode}.json`), top[mode]);
  }

  // GitHub Pages: serve files as-is (no Jekyll processing).
  await writeFile(path.join(outDir, '.nojekyll'), '');
  // Stamp the build id into the HTML and module imports so every deploy is
  // cache-busted as a whole (no mix of old and new modules).
  const htmlFile = path.join(outDir, 'index.html');
  await writeFile(htmlFile, (await readFile(htmlFile, 'utf8')).replaceAll('__BUILD__', meta.build));
  for (const name of await readdir(path.join(outDir, 'js'))) {
    if (!name.endsWith('.js')) continue;
    const file = path.join(outDir, 'js', name);
    const source = await readFile(file, 'utf8');
    await writeFile(file, stampImports(source, meta.build));
  }
  return { meta, files, bytes };
}

async function hashDirectory(directory) {
  const hash = createHash('sha256');
  const visit = async (current) => {
    const entries = (await readdir(current, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(full);
      else hash.update(path.relative(directory, full)).update(await readFile(full));
    }
  };
  await visit(directory);
  return hash.digest('hex');
}

/** Appends ?v=<build> to relative ES module specifiers ("./x.js"). */
export function stampImports(source, build) {
  return source.replace(/(\bfrom\s+|\bimport\s*\(\s*)(['"])(\.\.?\/[^'"?]+\.js)\2/g, (match, prefix, quote, specifier) => `${prefix}${quote}${specifier}?v=${build}${quote}`);
}
