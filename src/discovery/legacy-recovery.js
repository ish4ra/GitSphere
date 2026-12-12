// One-time recovery of pre-launch legacy repository records lost to the
// GitSphere 1.0 typename defect (see scripts/restore-legacy-repositories.js).
//
// A legacy record is restored only below the star level the global star
// scan has already verified. At or above that level the scan has enumerated
// every public non-fork repository since launch, so a legacy record missing
// there was legitimately not re-observed (deleted, made private, forked,
// renamed into a present record, or now attributed elsewhere) and must not
// be resurrected. Restored records stay `legacy` (pending revalidation by
// legacy resolution), never Published until verified by node ID.

import { attributionSummary } from './records.js';

/**
 * @param {object} input
 * @param {Registry} input.registry
 * @param {object} input.resolver              shared location resolver
 * @param {Iterable<object>} input.legacyRecords  repository records from the pre-launch ref
 * @param {number|null} input.verifiedStarFloor  metricCertification(starScan).verifiedFloor;
 *   null when the star scan has not verified any level yet
 * @returns {object} stats
 */
export function restoreLegacyRecords({ registry, resolver, legacyRecords, verifiedStarFloor }) {
  const ceiling = Number.isFinite(verifiedStarFloor) ? verifiedStarFloor : Infinity;
  const present = new Set();
  for (const code of registry.repositoryCountries()) {
    for (const record of registry.repositories(code)) present.add(String(record.name).toLowerCase());
  }
  const stats = { verifiedStarFloor: Number.isFinite(verifiedStarFloor) ? verifiedStarFloor : null, legacyAtRef: 0, alreadyPresent: 0, atOrAboveVerifiedFloor: 0, unattributable: 0, imported: 0 };
  const restoredNames = new Set();
  for (const record of legacyRecords) {
    if (!record?.legacy || !record.name) continue;
    stats.legacyAtRef += 1;
    const name = String(record.name).toLowerCase();
    if (present.has(name)) {
      stats.alreadyPresent += 1;
      continue;
    }
    if (!(Number(record.stars) < ceiling)) {
      stats.atOrAboveVerifiedFloor += 1;
      continue;
    }
    const attribution = resolver.resolve(record.owner?.location);
    if (!attribution.accepted) {
      stats.unattributable += 1;
      continue;
    }
    const { id, legacy, ...rest } = record;
    registry.importLegacyRepository(attribution.countryCode, { ...rest, attribution: attributionSummary(attribution) });
    present.add(name);
    restoredNames.add(name);
    stats.imported += 1;
  }
  return { stats, restoredNames };
}

/** Clears owner-expansion timestamps set since launch (those expansions stored nothing). */
export function resetOwnerExpansions(owners, launchedAt) {
  let reset = 0;
  for (const list of owners.byCountry.values()) {
    for (const owner of list.values()) {
      if (owner.expandedAt && Date.parse(owner.expandedAt) >= Date.parse(launchedAt)) {
        owner.expandedAt = null;
        reset += 1;
      }
    }
  }
  return reset;
}
