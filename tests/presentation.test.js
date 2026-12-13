import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COUNTRIES } from '../src/countries.js';
import { MODE_META } from '../src/publish/format.js';
import { anchor, bar, GLOBAL } from '../src/publish/layout.js';
import { REGION_INDEX, REGIONS, regionOf } from '../src/publish/regions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

test('every country is browsable under exactly one region', () => {
  const seen = new Map();
  for (const region of REGIONS) {
    for (const country of region.countries) seen.set(country.code, (seen.get(country.code) || 0) + 1);
  }
  assert.deepEqual(COUNTRIES.filter((country) => seen.get(country.code) !== 1).map((country) => country.code), []);
  assert.equal(regionOf('LK').region.id, 'asia');
  assert.equal(regionOf('LK').subregion.name, 'Southern Asia');
});

test('heading anchors follow GitHub’s rules, and text bars scale', () => {
  assert.equal(anchor('🔤 A–Z index'), '-az-index');
  assert.equal(anchor('🌎 North America'), '-north-america');
  assert.equal(bar(0, 10), '');
  assert.equal(bar(10, 10, 4), '████');
  assert.equal(bar(5, 10, 4), '██');
  assert.equal(bar(1, 1000, 4), '▏', 'non-zero values stay visible');
});

test('browsing and comparison views are generated', () => {
  const pages = [REGION_INDEX, ...REGIONS.map((region) => region.page), GLOBAL.hub, GLOBAL.repositories, GLOBAL.repositoriesByForks,
    GLOBAL.languages, GLOBAL.developers, GLOBAL.contributors, GLOBAL.contributorsByPullRequests, GLOBAL.contributorsByReviews,
    ...Object.values(GLOBAL.countries)];
  for (const page of pages) assert.ok(existsSync(path.join(root, page)), page);
  const index = read(REGION_INDEX);
  for (const country of COUNTRIES) assert.ok(index.includes(`href="../${country.slug}.md"`), `${country.code} in region index`);
});

test('directories offer leaders, regions and an optional A–Z index', () => {
  for (const mode of Object.keys(MODE_META)) {
    const text = read(MODE_META[mode].directory);
    assert.match(text, /## 🏆 Leading countries/);
    for (const region of REGIONS) assert.ok(text.includes(`### ${region.emoji} ${region.name}`), `${mode} ${region.name}`);
    assert.ok(text.includes(`href="#${anchor('🔤 A–Z index')}"`), 'jump link to A–Z');
    assert.match(text, /## 🔤 A–Z index\n\n<details>/, 'A–Z index is collapsible');
  }
});

test('country pages carry tabs, breadcrumbs and sideways navigation', () => {
  const page = read('rankings/sri-lanka.md');
  assert.ok(page.includes('href="../README.md">GitSphere</a> › <a href="./README.md">Top Repositories</a> › <a href="./regions/asia.md">🌏 Asia</a> › Southern Asia'));
  assert.ok(page.includes('href="./developers/sri-lanka.md"') && page.includes('href="./contributors/sri-lanka.md"'));
  assert.match(page, /More in Southern Asia:/);
  assert.ok(page.includes('href="./spain.md">← 🇪🇸 Spain</a>'), 'previous country (A–Z)');
  assert.ok(page.includes('href="./st-barthelemy.md">🇧🇱 St. Barthélemy →</a>'), 'next country (A–Z)');
});

test('generated Markdown stays well inside GitHub rendering limits', () => {
  const limit = 256 * 1024;
  const oversized = [];
  const walk = (directory) => {
    for (const entry of readdirSync(path.join(root, directory))) {
      const file = path.join(directory, entry);
      if (statSync(path.join(root, file)).isDirectory()) walk(file);
      else if (entry.endsWith('.md') && statSync(path.join(root, file)).size > limit) oversized.push(file);
    }
  };
  walk('rankings');
  assert.deepEqual(oversized, []);
  assert.ok(statSync(path.join(root, 'README.md')).size < 64 * 1024, 'README stays light');
});

test('list caps and top-100 sums are labelled so they never read as national totals', async () => {
  const { MODES: RANKING_MODES } = await import('../src/rankings/build.js');
  const { LIST_CAP, SCORE_DEPTH, capNote, countryScore, listedHeader, scoreHeader } = await import('../src/publish/layout.js');
  for (const mode of Object.keys(LIST_CAP)) assert.equal(LIST_CAP[mode], RANKING_MODES[mode].limit, `${mode} cap follows the ranking builder`);
  assert.equal(listedHeader('developers'), 'Listed<br><sub>max 1,000</sub>');
  assert.equal(scoreHeader('developers'), `Followers<br><sub>top-${SCORE_DEPTH} sum</sub>`);
  assert.match(capNote('developers'), /not the country’s total developers/);
  assert.match(capNote('developers'), /ranked below #100, are not counted/);
  assert.doesNotMatch(capNote('repositories'), /ranked below/, 'repository lists are no longer than the score depth');

  // The score really is the sum of the first SCORE_DEPTH entries only.
  const entries = Array.from({ length: 150 }, () => ({ followers: 1 }));
  assert.equal(countryScore('developers', { entries }), SCORE_DEPTH);

  for (const mode of Object.keys(MODE_META)) {
    const page = read(MODE_META[mode].directory);
    assert.ok(!/Combined (★|followers|contributions)/.test(page), `${mode} directory drops the ambiguous “Combined” header`);
    assert.ok(page.includes(`| # | Country | ${listedHeader(mode)} | ${scoreHeader(mode)} | Leader |`), `${mode} region tables label the cap`);
    assert.ok(page.includes(capNote(mode)), `${mode} directory explains the cap and the sum`);
  }
  for (const file of [...Object.values(GLOBAL.countries), 'README.md', ...REGIONS.map((region) => region.page)]) {
    assert.ok(!read(file).includes('Combined ★'), `${file} drops the ambiguous “Combined ★” header`);
  }
  const china = read(MODE_META.developers.page('china'));
  assert.match(china, /Developers&nbsp;listed<\/sub>&nbsp;<b>1,000<\/b>&nbsp;<sub>of&nbsp;max&nbsp;1,000<\/sub>/);
  assert.match(china, /This list stops at the top 1,000 developers/);
});
