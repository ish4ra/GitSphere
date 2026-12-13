import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getCountry } from '../src/countries.js';
import { Registry } from '../src/discovery/registry.js';
import { CONTRIBUTOR_STALE_AFTER_DAYS, contributorRanking, developerRanking, STALE_AFTER_DAYS } from '../src/rankings/build.js';
import { selectContributionCandidates } from '../src/pipeline/steps.js';

const now = '2026-12-12T18:00:00Z';
const ago = (days) => new Date(Date.parse(now) - days * 86_400_000).toISOString();
const lk = getCountry('LK');
const done = { started: true, complete: true, completeWithoutGaps: true, unresolved: 0 };
const user = (id, publicCount, measuredDaysAgo, extra = {}) => ({
  id, login: id.toLowerCase(), type: 'User', followers: 1, publicRepos: 5, seenAt: now,
  ...(measuredDaysAgo == null ? {} : { contributions: { public: publicCount, measuredAt: ago(measuredDaysAgo) } }),
  ...extra,
});

test('contributor rankings tolerate 21-day-old measurements; other modes keep 14 days', () => {
  assert.equal(STALE_AFTER_DAYS, 14);
  assert.equal(CONTRIBUTOR_STALE_AFTER_DAYS, 21);
  // The audit's distribution: oldest ranked measurement 14–21 days old.
  const fifteen = [user('U1', 900, 1), user('U2', 50, 15)];
  assert.equal(contributorRanking(lk, fifteen, { location: done, now }).status, 'published');
  assert.equal(developerRanking(lk, [{ ...user('U1', 0, null), followers: 9, seenAt: ago(15) }], { certification: null, location: done, now }).status, 'stale');
  // Real staleness is still reported.
  const old = [user('U1', 900, 1), user('U2', 50, 22)];
  const ranking = contributorRanking(lk, old, { location: done, now });
  assert.equal(ranking.status, 'stale');
  assert.equal(ranking.oldestVerification, ago(22));
});

async function registryWith(accounts) {
  const registry = await new Registry({ stateDir: await mkdtemp(path.join(os.tmpdir(), 'gitsphere-fresh-')) }).load();
  for (const account of accounts) {
    registry.upsertAccount({ location: 'Colombo, Sri Lanka', attribution: { code: 'LK', confidence: 'high', evidence: 'explicit-country' }, sources: [], ...account });
  }
  return registry;
}

test('ranked contributors near the staleness limit are re-measured before the unmeasured backlog', async () => {
  const backlog = Array.from({ length: 50 }, (_, index) => user(`N${index}`, 0, null, { publicRepos: 500 - index }));
  const ranked = [user('R_OLD', 300, 18), user('R_OLDER', 200, 20), user('R_RECENT', 400, 2), user('R_DUE', 100, 9)];
  const registry = await registryWith([...backlog, ...ranked]);
  const selected = selectContributionCandidates(registry, { now, refreshDays: 7, limit: 5 }).map((item) => item.id);
  // Oldest ranked measurements first, then the interleaved backlog.
  assert.deepEqual(selected.slice(0, 2), ['R_OLDER', 'R_OLD']);
  assert.deepEqual(selected.slice(2), ['N0', 'N1', 'N2']);
  assert.ok(!selected.includes('R_RECENT'));
});

test('only ranked entries are urgent; deferred failures are still respected', async () => {
  // 1,000 ranked users plus one measured just below the ranking cutoff.
  const top = Array.from({ length: 1000 }, (_, index) => user(`T${index}`, 10_000 - index, 3));
  const below = user('BELOW', 1, 20);
  const failing = user('FAILING', 20_000, 20, { contributionFailure: { count: 2, lastAt: ago(1), retryAt: ago(-1) } });
  const registry = await registryWith([...top, below, failing]);
  const selected = selectContributionCandidates(registry, { now, refreshDays: 7, limit: 3 }).map((item) => item.id);
  assert.ok(!selected.includes('FAILING'), 'a deferred account waits for its backoff');
  assert.equal(selected[0], 'BELOW', 'an unranked due measurement is ordinary (non-urgent) work');
});

test('steady state: the ranked-first tier keeps every ranking fresh at the audit throughput', async () => {
  // 1,000 ranked users measured across the last 21 days, plus a large
  // never-measured backlog; ~680 measurements per run, ~2.5 runs a day.
  const ranked = Array.from({ length: 1000 }, (_, index) => user(`R${index}`, 5000 - index, (index % 21)));
  const backlog = Array.from({ length: 3000 }, (_, index) => user(`N${index}`, 0, null));
  const registry = await registryWith([...ranked, ...backlog]);
  let clock = Date.parse(now);
  for (let run = 0; run < 25; run += 1) {
    const iso = new Date(clock).toISOString();
    for (const account of selectContributionCandidates(registry, { now: iso, refreshDays: 7, limit: 680 / 25 * 10 })) {
      registry.updateAccount(account.id, { contributions: { public: account.contributions?.public ?? 1, measuredAt: iso } });
    }
    const ranking = contributorRanking(lk, registry.accounts('LK'), { location: { ...done, completeWithoutGaps: false }, now: iso });
    assert.notEqual(ranking.status, 'stale', `run ${run}`);
    clock += 0.4 * 86_400_000;
  }
});
