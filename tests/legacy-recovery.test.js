import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getCountry } from '../src/countries.js';
import { Registry } from '../src/discovery/registry.js';
import { resetOwnerExpansions, restoreLegacyRecords } from '../src/discovery/legacy-recovery.js';
import { repositoryRanking } from '../src/rankings/build.js';

const now = '2026-12-12T18:00:00Z';
const lk = getCountry('LK');
const done = { started: true, complete: true, completeWithoutGaps: true, unresolved: 0 };
const running = { started: true, complete: false, completeWithoutGaps: false, unresolved: 0 };
const resolver = {
  resolve: (location) => (/sri lanka/i.test(location || '')
    ? { accepted: true, countryCode: 'LK', confidence: 'high', evidence: 'explicit-country' }
    : { accepted: false, countryCode: null, confidence: 'unknown', evidence: 'unrecognized-location' }),
};
const legacy = (name, stars, location = 'Sri Lanka') => ({
  id: `legacy:${name}`, legacy: true, name, stars, forks: 0,
  owner: { login: name.split('/')[0], type: 'User', location },
  attribution: { code: 'LK', confidence: 'high', evidence: 'explicit-country' },
  seenAt: '2026-10-01T00:00:00Z',
});
const verified = (index, stars, extra = {}) => ({
  id: `R${index}`, name: `v/r${index}`, stars, forks: 0, seenAt: now, verifiedAt: now,
  owner: { login: 'v', type: 'User', location: 'Sri Lanka' },
  attribution: { code: 'LK', confidence: 'high', evidence: 'explicit-country' }, ...extra,
});

async function emptyRegistry() {
  return new Registry({ stateDir: await mkdtemp(path.join(os.tmpdir(), 'gitsphere-recovery-')) }).load();
}

test('recovery never restores legacy records at or above the verified star level', async () => {
  const registry = await emptyRegistry();
  registry.upsertRepository(verified(1, 500, { name: 'kept/present' }));
  const { stats, restoredNames } = restoreLegacyRecords({
    registry,
    resolver,
    verifiedStarFloor: 77,
    legacyRecords: [
      legacy('above/scanned', 900), // the scan re-enumerated >= 77: not resurrected
      legacy('at/floor', 77), // exactly at the verified level: not resurrected
      legacy('below/lost', 76), // below the verified level: restored
      legacy('kept/present', 60), // already present (case-insensitive): untouched
      legacy('away/elsewhere', 40, 'Atlantis'), // no longer attributable
      { ...verified(9, 10), legacy: false }, // not a legacy record
    ],
  });
  assert.deepEqual([...restoredNames], ['below/lost']);
  assert.deepEqual(stats, { verifiedStarFloor: 77, legacyAtRef: 5, alreadyPresent: 1, atOrAboveVerifiedFloor: 2, unattributable: 1, imported: 1 });
  const names = registry.repositories('LK').map((record) => [record.name, Boolean(record.legacy)]);
  assert.deepEqual(names, [['kept/present', false], ['below/lost', true]]);
});

test('with no verified star level yet, every missing legacy record is below it', async () => {
  const registry = await emptyRegistry();
  const { stats } = restoreLegacyRecords({ registry, resolver, verifiedStarFloor: null, legacyRecords: [legacy('a/big', 90_000), legacy('b/small', 51)] });
  assert.equal(stats.imported, 2);
  assert.equal(stats.atOrAboveVerifiedFloor, 0);
});

test('pending-revalidation records make a ranking Provisional, never Stale', () => {
  // Restored legacy records carry pre-launch timestamps (2026-10-01).
  const pending = [verified(1, 300), { ...legacy('old/one', 60), stars: 60 }];
  const ranking = repositoryRanking(lk, pending, { certification: { verifiedFloor: 77 }, location: done, now });
  assert.equal(ranking.status, 'provisional');
  assert.equal(ranking.coverage.legacyEntriesPendingRevalidation, 1);
  assert.equal(ranking.oldestVerification, now, 'staleness is judged on verified entries only');
  // Only legacy entries: still Provisional, not Stale.
  assert.equal(repositoryRanking(lk, [legacy('old/one', 60)], { certification: null, location: running, now }).status, 'provisional');
  // Real staleness of verified entries is still reported.
  const old = verified(2, 200, { seenAt: '2026-11-01T00:00:00Z', verifiedAt: '2026-11-01T00:00:00Z' });
  assert.equal(repositoryRanking(lk, [old, legacy('old/one', 60)], { certification: null, location: done, now }).status, 'stale');
});

test('restored records alone never demote a ranking certified by the star scan', async () => {
  const registry = await emptyRegistry();
  for (let index = 0; index < 100; index += 1) registry.upsertRepository(verified(index, 1000 - index));
  const certification = { verifiedFloor: 77 };
  const before = repositoryRanking(lk, registry.repositories('LK'), { certification, location: running, now });
  assert.equal(before.status, 'published');
  restoreLegacyRecords({ registry, resolver, verifiedStarFloor: 77, legacyRecords: [legacy('lost/a', 76), legacy('lost/b', 900), legacy('lost/c', 50)] });
  const after = repositoryRanking(lk, registry.repositories('LK'), { certification, location: running, now });
  assert.equal(after.status, 'published');
  assert.equal(after.coverage.legacyEntriesPendingRevalidation, 0);
  assert.deepEqual(after.entries.map((entry) => entry.id), before.entries.map((entry) => entry.id));
});

test('owner expansions since launch are reset so the owners are expanded again', () => {
  const owners = { byCountry: new Map([['LK', new Map([
    ['O1', { id: 'O1', expandedAt: '2026-11-30T00:00:00Z' }],
    ['O2', { id: 'O2', expandedAt: '2026-11-01T00:00:00Z' }],
    ['O3', { id: 'O3', expandedAt: null }],
  ])]]) };
  assert.equal(resetOwnerExpansions(owners, '2026-11-22T10:00:00Z'), 1);
  assert.deepEqual([...owners.byCountry.get('LK').values()].map((owner) => owner.expandedAt), [null, '2026-11-01T00:00:00Z', null]);
});
