// Long-horizon health checks, kept separate from per-run progress.
//
// A run can make progress every hour while the rankings still stop
// improving (for example a scan whose frontier never moves). These checks
// turn that into a visible failure instead of weeks of green runs, without
// failing a scan that is simply large and still advancing.
//
// The rule is a frontier-progress check, not a fixed cycle age: a global
// scan is unhealthy only when its frontier did not advance across several
// consecutive runs that had API budget for it, or when a cycle exceeds a
// generous hard backstop. How long a cycle takes depends on how many runs
// GitHub actually schedules, which GitSphere does not control.

import { createHash } from 'node:crypto';
import { verifiedFloor } from '../discovery/partitions.js';

export const HEALTH_LIMITS = Object.freeze({
  // Consecutive runs with budget for the scan in which its frontier did not
  // move at all (no page fetched, split or completed).
  stalledRuns: 3,
  // Hard backstop: a single cycle older than this fails even while moving.
  cycleBackstopDays: 45,
  // Informational: certification falls back to the running cycle once the
  // last completed cycle is older than this (see metricCertification).
  completedCycleMaxAgeDays: 21,
});

export const FRONTIER_LOG_LENGTH = 48;
const DAY = 86_400_000;

/**
 * A position marker for a scan's frontier. It changes whenever a page is
 * fetched (cursor), a partition is split or completed, a level is verified,
 * or a cycle completes. The queue is compared as a set, so rotating a
 * failing partition to the back of the queue is not counted as progress.
 */
export function frontierMark(state) {
  if (!state) return null;
  const queue = (state.queue || [])
    .map((item) => JSON.stringify([item.metric, item.created || null, item.cursor || null]))
    .sort();
  return {
    cycle: state.cycle || 0,
    verifiedFloor: state.cycle > 0 ? verifiedFloor({ queue: state.queue || [], unresolved: state.unresolved || [], floor: state.floor }) : null,
    position: createHash('sha256').update(queue.join('\n')).digest('hex').slice(0, 16),
  };
}

export function frontierAdvanced(before, after) {
  if (!before || !after) return Boolean(after);
  return after.cycle !== before.cycle || after.position !== before.position || after.verifiedFloor !== before.verifiedFloor;
}

/**
 * Appends this run's frontier movement to the scan state (bounded). `requests`
 * is what the scan step spent; a run that gave the scan no budget is logged
 * but never counts towards a stall.
 */
export function recordFrontier(state, { before, at, requests }) {
  const after = frontierMark(state);
  const entry = {
    at,
    requests: requests || 0,
    cycle: after.cycle,
    verifiedFloor: after.verifiedFloor,
    advanced: frontierAdvanced(before, after),
  };
  state.frontierLog = [...(state.frontierLog || []), entry].slice(-FRONTIER_LOG_LENGTH);
  return entry;
}

export function evaluateScanHealth(name, scan, { now, limits = HEALTH_LIMITS }) {
  const issues = [];
  const warnings = [];
  if (!scan?.cycleStartedAt) return { issues, warnings, frontier: null };
  const age = Date.parse(now) - Date.parse(scan.cycleStartedAt);
  const ageDays = Math.floor(age / DAY);
  const running = Boolean(scan.queue?.length);

  const budgeted = (scan.frontierLog || []).filter((entry) => entry.requests > 0);
  const recent = budgeted.slice(-limits.stalledRuns);
  if (running && recent.length >= limits.stalledRuns && recent.every((entry) => !entry.advanced)) {
    issues.push(`${name}-frontier-stalled: frontier has not advanced in ${recent.length} consecutive runs with budget (verified to ${recent.at(-1).verifiedFloor ?? '—'})`);
  }
  if (running && age > limits.cycleBackstopDays * DAY) {
    issues.push(`${name}-cycle-backstop: cycle ${scan.cycle} has run ${ageDays} days (limit ${limits.cycleBackstopDays})`);
  }
  const last = scan.completedCycles?.at(-1) || null;
  if (running && last && Date.parse(now) - Date.parse(last.completedAt) > limits.completedCycleMaxAgeDays * DAY) {
    warnings.push(`${name}-certification-from-running-cycle: last completed cycle finished ${Math.floor((Date.parse(now) - Date.parse(last.completedAt)) / DAY)} days ago`);
  }
  const mark = frontierMark(scan);
  return {
    issues,
    warnings,
    frontier: {
      cycle: scan.cycle,
      cycleAgeDays: ageDays,
      verifiedFloor: mark.verifiedFloor,
      floor: scan.floor,
      lastAdvancedAt: [...budgeted].reverse().find((entry) => entry.advanced)?.at || null,
      budgetedRunsLogged: budgeted.length,
    },
  };
}

export function evaluateHealth({ repositoryScan, followerScan, now, limits = HEALTH_LIMITS }) {
  const issues = [];
  const warnings = [];
  const scans = {};
  for (const [name, scan] of [['repositories', repositoryScan], ['followers', followerScan]]) {
    const result = evaluateScanHealth(name, scan, { now, limits });
    issues.push(...result.issues);
    warnings.push(...result.warnings);
    if (result.frontier) scans[name] = result.frontier;
  }
  return { ok: issues.length === 0, issues, warnings, scans };
}
