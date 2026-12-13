#!/usr/bin/env node
// Browser smoke test for the built GitSphere Explorer (_site/).
//
//   npm run site:build
//   npm install --no-save playwright@1.63.0 && npx playwright install chromium
//   npm run site:smoke            (or: node scripts/site/smoke.js [siteDir])
//
// Serves the site with scripts/site/serve.js, drives it in headless
// Chromium (desktop and phone), and fails on any page error, failed local
// request, layout overflow or broken interaction. External hosts (avatars)
// are blocked so the run is hermetic.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const siteDir = path.resolve(root, process.argv[2] || '_site');

let playwright;
try {
  playwright = await import('playwright');
} catch {
  console.error('Playwright is not installed: npm install --no-save playwright@1.63.0 && npx playwright install chromium');
  process.exit(2);
}

const { server, url: base } = await serve(siteDir);
const meta = JSON.parse(await readFile(path.join(siteDir, 'data', 'meta.json'), 'utf8'));

const failures = [];
let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    console.log(`  ✗ ${name}: ${error.message}`);
  }
}
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const browser = await playwright.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function open(options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', (error) => page.problems.push(`page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) page.problems.push(`console: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    if (request.url().startsWith(base)) page.problems.push(`request failed: ${request.url()}`);
  });
  page.on('response', (response) => {
    if (response.url().startsWith(base) && response.status() >= 400) page.problems.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  return page;
}

async function go(page, hash) {
  await page.goto(`${base}${hash}`);
  await page.waitForSelector('main h1');
}

const countryMax = (metric) => meta.countries.reduce((best, country) => (metric(country) > metric(best) ? country : best));

// ---------------------------------------------------------------- desktop ---
console.log(`Smoke testing ${base} (build ${meta.build})`);
const page = await open({ viewport: { width: 1366, height: 900 }, colorScheme: 'dark' });

await check('home renders totals and worldwide leaders', async () => {
  await go(page, '');
  const values = await page.locator('.stat-tile .value').allTextContents();
  assert(values.includes(String(meta.countries.length)), `countries tile: ${values}`);
  assert(values.includes(meta.totals.developers.toLocaleString('en')), `developers tile: ${values}`);
  await page.waitForFunction(() => document.querySelectorAll('[data-top] li a').length >= 15);
});

await check('countries: all listed, grouped A–Z', async () => {
  await go(page, '#/countries');
  assert((await page.locator('.country-card').count()) === meta.countries.length, 'card count');
  assert((await page.locator('.letter-heading').count()) >= 20, 'letter groups');
});

await check('countries: letter filter', async () => {
  await page.click('[data-set-letter="B"]');
  const names = await page.locator('.country-card .name').allTextContents();
  assert(names.length > 5 && names.every((name) => name.startsWith('B')), `names: ${names.slice(0, 5)}`);
  assert(page.url().includes('letter=B'), 'letter in URL');
});

await check('countries: region filter and text filter', async () => {
  await go(page, '#/countries?region=Europe');
  const europe = meta.countries.filter((country) => country.region === 'Europe').length;
  assert((await page.locator('.country-card').count()) === europe, 'europe count');
  await page.fill('[data-param="q"]', 'nether');
  await page.waitForFunction(() => document.querySelectorAll('.country-card').length === 1);
  assert((await page.locator('.country-card .name').first().textContent()) === 'Netherlands', 'netherlands');
});

await check('countries: sort by total stars, both directions', async () => {
  await go(page, '#/countries');
  await page.selectOption('[data-param="sort"]', 'stars');
  const top = countryMax((country) => country.modes.repositories.total);
  await page.waitForFunction((name) => document.querySelector('.country-card .name')?.textContent === name, top.name);
  await page.click('[data-action="toggle-dir"]');
  await page.waitForFunction((name) => document.querySelector('.country-card .name')?.textContent !== name, top.name);
  assert(page.url().includes('dir=asc'), 'dir in URL');
});

await check('countries: table view sorts by column', async () => {
  await go(page, '#/countries?view=table');
  assert((await page.locator('table.data tbody tr').count()) === meta.countries.length, 'rows');
  await page.click('[data-sort-column="followers"]');
  const top = countryMax((country) => country.modes.developers.total);
  await page.waitForFunction((name) => document.querySelector('table.data tbody th')?.textContent.includes(name), top.name);
  assert((await page.locator('th[aria-sort="descending"]').count()) === 1, 'aria-sort');
});

await check('country page: repositories list, paging, sort and language filter', async () => {
  await go(page, '#/country/united-states/repositories');
  await page.waitForSelector('.row.repo');
  const total = meta.countries.find((country) => country.code === 'US').modes.repositories.entries;
  assert((await page.locator('.row.repo').count()) === Math.min(50, total), 'first page');
  if (total > 50) {
    await page.click('[data-action="more"]');
    assert((await page.locator('.row.repo').count()) === Math.min(150, total), 'after show more');
  }
  await page.selectOption('[data-param="sort"]', 'forks');
  await page.waitForFunction(() => location.hash.includes('sort=forks'));
  const forks = await page.locator('.row.repo .primary').allTextContents();
  assert(forks.length > 1, 'forks rows');
  const language = await page.locator('[data-param="language"] option').nth(1).getAttribute('value');
  await page.selectOption('[data-param="language"]', language);
  await page.waitForFunction(() => location.hash.includes('language='));
  const langText = await page.locator('.row.repo .meta').allTextContents();
  assert(langText.length > 0 && langText.every((text) => text.includes(language)), `language filter ${language}`);
});

await check('country page: developers and contributors tabs', async () => {
  await page.click('.tabs a[href*="/developers"]');
  await page.waitForSelector('.row.person');
  assert((await page.locator('.row.person .avatar').count()) > 0, 'avatars');
  await page.click('.tabs a[href*="/contributors"]');
  await page.waitForSelector('.row.person .breakdown');
  await page.selectOption('[data-param="sort"]', 'commits');
  await page.waitForSelector('.breakdown span.on');
});

await check('country page: unknown country shows not found', async () => {
  await page.goto(`${base}#/country/atlantis/repositories`);
  await page.waitForSelector('.empty h3');
  assert((await page.locator('.empty h3').textContent()).includes('not found'), 'not found');
});

await check('search palette: find a developer and jump to them in context', async () => {
  const target = JSON.parse(await readFile(path.join(siteDir, 'data', 'top', 'developers.json'), 'utf8'))[0];
  await go(page, '');
  await page.keyboard.press('/');
  await page.waitForSelector('#palette:not([hidden])');
  await page.fill('#palette-input', target.login);
  await page.waitForSelector(`#palette .result[href$="developers?focus=${target.login}"]`, { timeout: 20000 });
  await page.locator(`#palette .result[href$="developers?focus=${target.login}"]`).first().click();
  await page.waitForSelector('.row.focus');
  assert((await page.locator('.row.focus .handle').textContent()) === `@${target.login}`, 'focused row');
  assert(await page.locator('#palette').isHidden(), 'palette closed');
});

await check('search palette: keyboard navigation and Escape', async () => {
  await page.keyboard.press('Control+k');
  await page.waitForSelector('#palette:not([hidden])');
  await page.fill('#palette-input', 'japan');
  await page.waitForSelector('#palette .result[href*="country/japan"]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash.startsWith('#/country/japan'));
  await page.keyboard.press('/');
  await page.waitForSelector('#palette:not([hidden])');
  await page.keyboard.press('Escape');
  assert(await page.locator('#palette').isHidden(), 'closed on Escape');
});

await check('search page: grouped results for repositories', async () => {
  const repo = JSON.parse(await readFile(path.join(siteDir, 'data', 'top', 'repositories.json'), 'utf8'))[0];
  const name = repo.name.split('/')[1];
  await go(page, `#/search?q=${encodeURIComponent(name)}`);
  await page.waitForFunction((n) => [...document.querySelectorAll('.search-groups .result')].some((a) => a.textContent.includes(n)), repo.name, { timeout: 20000 });
});

await check('world leaderboard: global ranks, country filter', async () => {
  await go(page, '#/world/developers');
  await page.waitForSelector('.row.person');
  const first = await page.locator('.row.person .rank').first().textContent();
  assert(first.trim() === '1', 'rank 1 first');
  await page.selectOption('[data-param="country"]', 'US');
  await page.waitForFunction(() => location.hash.includes('country=US'));
  const chips = await page.locator('.row.person .country-chip').allTextContents();
  assert(chips.length > 0 && chips.every((chip) => chip.includes('United States')), 'all US');
});

await check('theme toggle cycles system → dark → light and persists', async () => {
  await go(page, '');
  const themes = [];
  for (let i = 0; i < 3; i += 1) {
    await page.click('[data-theme-toggle]');
    themes.push(await page.evaluate(() => `${document.documentElement.dataset.themePref}:${document.documentElement.dataset.theme}`));
  }
  assert(themes.join(',') === 'dark:dark,light:light,system:dark', themes.join(','));
  await page.click('[data-theme-toggle]');
  await page.click('[data-theme-toggle]');
  await page.reload();
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'persisted light');
});

await check('fresh data: a new deploy shows the refresh prompt', async () => {
  await go(page, '');
  await page.route('**/data/meta.json*', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, build: 'newer-build' } });
  });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('[data-toast]:not([hidden])');
  await page.unroute('**/data/meta.json*');
});

await check('desktop: no page errors or failed requests', async () => {
  assert(!page.problems.length, page.problems.slice(0, 5).join(' | '));
});

// ------------------------------------------------------------------ phone ---
const phone = await open({ ...playwright.devices['iPhone 13'], colorScheme: 'light' });
await check('phone: bottom navigation and no horizontal overflow', async () => {
  for (const hash of ['', '#/countries', '#/country/india/developers', '#/country/germany/contributors', '#/world/repositories', '#/search?q=react', '#/about']) {
    await go(phone, hash);
    await phone.waitForTimeout(300);
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, `${hash || 'home'} overflows by ${overflow}px`);
  }
  const box = await phone.locator('.nav').boundingBox();
  const viewport = phone.viewportSize();
  assert(box && box.y + box.height >= viewport.height - 2, `nav at ${box?.y}`);
  assert(await phone.locator('.brand').isVisible(), 'brand visible');
});
await check('phone: no page errors or failed requests', async () => {
  assert(!phone.problems.length, phone.problems.slice(0, 5).join(' | '));
});

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
