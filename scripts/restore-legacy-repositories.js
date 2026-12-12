#!/usr/bin/env node
// One-time recovery for the GitSphere 1.0 launch defect in which repository
// nodes from aliased lookups, owner expansion and top-repository discovery
// lacked `__typename` and were silently discarded. Legacy resolution had
// already deleted the name-only records it was meant to replace.
//
//   node scripts/restore-legacy-repositories.js [git-ref]   (default d9f6afa)
//
// * Re-imports pre-launch legacy repository records (from the given ref)
//   that are no longer stored in any country, re-attributed by the current
//   resolver and still marked `legacy` (pending revalidation, never
//   Published until verified by node ID) — but only BELOW the star level the
//   global star scan has already verified. At or above it the scan has
//   re-enumerated everything since launch, so a missing record there was
//   legitimately not re-observed and is never resurrected.
// * Clears owner-expansion timestamps set since launch, because those
//   expansions stored nothing, so the owners are expanded again.
// Verified records and all other crawler state are left untouched. Run it
// once: repeated runs are harmless but can swap a single tied record at a
// country's candidate-limit boundary (verified vs. legacy copy).

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { projectRoot } from '../src/config.js';
import { COUNTRIES } from '../src/countries.js';
import { writeJson, readJson } from '../src/core/store.js';
import { loadSharedResolver } from '../src/geo/resolver.js';
import { Registry } from '../src/discovery/registry.js';
import { OwnerCandidates } from '../src/discovery/owners.js';
import { metricCertification } from '../src/discovery/metric-scan.js';
import { resetOwnerExpansions, restoreLegacyRecords } from '../src/discovery/legacy-recovery.js';

const ref = process.argv[2] || 'd9f6afa';
const launchedAt = '2026-11-22T10:00:00Z';
const root = projectRoot();
const stateDir = path.join(root, 'state');
const resolver = await loadSharedResolver();
const registry = await new Registry({ stateDir }).load();
const owners = await new OwnerCandidates(stateDir).load();
const starScan = await readJson(path.join(stateDir, 'repositories', 'scan.json'), null);
const certification = metricCertification(starScan, { now: new Date().toISOString() });

function* legacyRecordsAtRef() {
  for (const country of COUNTRIES) {
    let doc;
    try {
      doc = JSON.parse(execFileSync('git', ['show', `${ref}:state/repositories/candidates/${country.code}.json`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }));
    } catch {
      continue;
    }
    yield* doc.repositories || [];
  }
}

const { stats: restore, restoredNames } = restoreLegacyRecords({
  registry,
  resolver,
  legacyRecords: legacyRecordsAtRef(),
  verifiedStarFloor: certification.verifiedFloor ?? null,
});
const ownersReset = resetOwnerExpansions(owners, launchedAt);

await registry.flush();
await owners.save();
// Count what was actually retained: each country keeps its top candidates
// only, so lower-ranked restored records are trimmed (as they would be if
// they had never been lost).
let restored = 0;
for (const code of registry.repositoryCountries()) {
  for (const record of registry.repositories(code)) if (restoredNames.has(record.name.toLowerCase())) restored += 1;
}
const stats = { ref, ...restore, restored, trimmedByCandidateLimit: restoredNames.size - restored, ownersReset };
const migration = (await readJson(path.join(stateDir, 'migration.json'), {})) || {};
migration.typenameRecovery = { ...stats, recoveredAt: new Date().toISOString() };
await writeJson(path.join(stateDir, 'migration.json'), migration, { compact: false });
console.log(JSON.stringify(stats));
