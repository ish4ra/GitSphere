import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceMetricScan, createMetricScanState } from '../src/discovery/metric-scan.js';
import { evaluateHealth, frontierMark, HEALTH_LIMITS, recordFrontier } from '../src/pipeline/health.js';
import { REPOSITORY_SPEC } from '../src/pipeline/steps.js';
import { assessProgress } from '../src/pipeline/run.js';
import { renderJobSummary } from '../src/pipeline/summary.js';
import { freshness } from '../src/publish/readme.js';

const day = 86_400_000;
const at = (days) => new Date(Date.parse('2026-11-22T10:00:00Z') + days * day).toISOString();
const quiet = { info() {}, warn() {} };

// A scan of `levels` star values, `perLevel` results each, served 100 per page.
function fakeSearch({ perLevel = 250, fail = false } = {}) {
  return async (query, cursor) => {
    if (fail) throw new Error('Something went wrong while executing your query');
    const match = /stars:(\d+)(?:\.\.(\d+))?/.exec(query);
    const [min, max] = [Number(match[1]), Number(match[2] ?? match[1])];
    const count = (max - min + 1) * perLevel;
    const offset = cursor ? Number(cursor) : 0;
    const size = Math.max(0, Math.min(100, count - offset));
    return { count, nodes: Array.from({ length: size }, () => ({})), hasNextPage: offset + size < count, endCursor: String(offset + size) };
  };
}

async function simulateRun(state, { day: runDay, pages, fetchPage = fakeSearch() }) {
  const before = frontierMark(state);
  let used = 0;
  await advanceMetricScan({
    state,
    spec: REPOSITORY_SPEC,
    fetchPage: async (...args) => {
      used += 1;
      return fetchPage(...args);
    },
    onNodes: async () => {},
    shouldContinue: () => used < pages,
    checkpoint: async () => {},
    now: () => at(runDay),
    log: quiet,
  });
  return recordFrontier(state, { before, at: at(runDay), requests: used });
}

function newScan() {
  const state = createMetricScanState({ name: 'repositories', floor: 50, now: at(0) });
  state.cycle = 1;
  state.cycleStartedAt = at(0);
  state.queue = [{ metric: [50, 400], created: null, cursor: null, page: 1 }];
  return state;
}

test('a slow-moving frontier stays healthy for weeks: only lack of movement fails', async () => {
  const state = newScan();
  // Two short runs every few days (GitHub's real cron cadence), 30 days.
  for (let runDay = 0; runDay <= 30; runDay += 3) {
    const entry = await simulateRun(state, { day: runDay, pages: 2 });
    assert.equal(entry.advanced, true, `run on day ${runDay} advanced`);
  }
  assert.ok(state.queue.length > 0, 'the cycle is still running after 30 days');
  const health = evaluateHealth({ repositoryScan: state, followerScan: null, now: at(30) });
  assert.equal(health.ok, true, health.issues.join('; '));
  assert.equal(health.scans.repositories.cycleAgeDays, 30);
});

test('a frontier that does not advance across consecutive budgeted runs fails', async () => {
  const state = newScan();
  await simulateRun(state, { day: 0, pages: 3 });
  for (let run = 1; run <= HEALTH_LIMITS.stalledRuns; run += 1) {
    const entry = await simulateRun(state, { day: run, pages: 2, fetchPage: fakeSearch({ fail: true }) });
    assert.equal(entry.advanced, false, 'failed pages and queue rotation are not progress');
    const health = evaluateHealth({ repositoryScan: state, followerScan: null, now: at(run) });
    assert.equal(health.ok, run < HEALTH_LIMITS.stalledRuns, `after ${run} stalled runs`);
  }
  const health = evaluateHealth({ repositoryScan: state, followerScan: null, now: at(HEALTH_LIMITS.stalledRuns) });
  assert.match(health.issues[0], /^repositories-frontier-stalled/);
});

test('runs that had no budget for the scan never count towards a stall', async () => {
  const state = newScan();
  await simulateRun(state, { day: 0, pages: 3 });
  for (let run = 1; run <= 10; run += 1) {
    const entry = await simulateRun(state, { day: run, pages: 0 });
    assert.equal(entry.requests, 0);
  }
  assert.equal(evaluateHealth({ repositoryScan: state, followerScan: null, now: at(10) }).ok, true);
});

test('the hard backstop fails a cycle older than 45 days even while it moves', async () => {
  const state = newScan();
  await simulateRun(state, { day: 44, pages: 2 });
  assert.equal(evaluateHealth({ repositoryScan: state, followerScan: null, now: at(44) }).ok, true);
  await simulateRun(state, { day: 46, pages: 2 });
  const health = evaluateHealth({ repositoryScan: state, followerScan: null, now: at(46) });
  assert.equal(health.ok, false);
  assert.match(health.issues[0], /^repositories-cycle-backstop: cycle 1 has run 46 days/);
});

test('the frontier mark ignores queue order but not cursors or levels', () => {
  const state = newScan();
  state.queue = [{ metric: [76, 76], created: null, cursor: null }, { metric: [50, 75], created: null, cursor: null }];
  const mark = frontierMark(state);
  assert.equal(mark.verifiedFloor, 77);
  assert.deepEqual(frontierMark({ ...state, queue: [...state.queue].reverse() }), mark);
  assert.notDeepEqual(frontierMark({ ...state, queue: [{ ...state.queue[0], cursor: 'abc' }, state.queue[1]] }), mark);
  assert.notEqual(frontierMark({ ...state, queue: [state.queue[1]] }).verifiedFloor, mark.verifiedFloor);
});

test('the audit scenario: a 20-day cycle that advances is healthy and the run made progress', () => {
  const log = Array.from({ length: 8 }, (_, index) => ({ at: at(12 + index), requests: 170, cycle: 1, verifiedFloor: 90 - index, advanced: true }));
  const repositoryScan = { cycle: 1, floor: 50, cycleStartedAt: at(0), queue: [{ metric: [50, 76] }], unresolved: [], completedCycles: [], frontierLog: log };
  const health = evaluateHealth({ repositoryScan, followerScan: null, now: at(20) });
  assert.equal(health.ok, true);
  const report = { api: { requests: 673 }, failures: [], stopReason: null, steps: { repositories: { requests: 172, pages: 172 } }, health };
  assert.deepEqual(assessProgress(report, { maxRequests: 900 }), { ok: true, reason: 'progress' });
});

test('README and job summary never call a progressing run "no progress"', () => {
  const success = '2026-12-12T18:03:13.876Z';
  const healthy = { lastSuccessfulRefresh: success, lastRun: { startedAt: success, requests: 673, ok: true, progress: 'progress', healthy: true, healthIssues: [] } };
  assert.equal(freshness(healthy), 'Last successful refresh <b>12 Dec 2026</b>');

  const unhealthy = { ...healthy, lastRun: { ...healthy.lastRun, healthy: false, healthIssues: ['repositories-frontier-stalled: frontier has not advanced in 3 consecutive runs with budget'] } };
  assert.doesNotMatch(freshness(unhealthy), /no progress/);
  assert.match(freshness(unhealthy), /scan health check failing \(repositories-frontier-stalled/);

  // Summaries written before this change folded health into progress.
  const legacy = { lastSuccessfulRefresh: '2026-12-06T01:40:45.474Z', lastRun: { startedAt: success, requests: 673, ok: false, progress: 'health:repositories-cycle-overdue: cycle 1 has run 20 days without completing' } };
  assert.doesNotMatch(freshness(legacy), /no progress/);
  assert.match(freshness(legacy), /scan health check failing/);

  const stalled = { ...healthy, lastSuccessfulRefresh: '2026-12-06T01:40:45.474Z', lastRun: { ...healthy.lastRun, ok: false, progress: 'requests-without-progress' } };
  assert.match(freshness(stalled), /latest run made no progress \(requests-without-progress\)/);

  const summary = renderJobSummary({
    progress: { ok: true, reason: 'progress' },
    health: { ok: false, issues: ['repositories-cycle-backstop: cycle 1 has run 46 days (limit 45)'], warnings: [], scans: { repositories: { cycle: 1, cycleAgeDays: 46, verifiedFloor: 60, floor: 50, lastAdvancedAt: at(46) } } },
    api: { requests: 10 }, steps: {}, runtimeSeconds: 5, failures: [],
    counters: { repositoriesSeen: 0, repositoriesAttributed: 0, ambiguousLocations: 0, unknownLocations: 0, accountsSeen: 0, accountsAttributed: 0 },
  });
  assert.match(summary, /Made progress: \*\*yes\*\*/);
  assert.match(summary, /Scan health: \*\*FAILING\*\* — repositories-cycle-backstop/);
  assert.match(summary, /Star scan: cycle 1 \(46 days\), verified to \*\*60\*\* of floor 50/);
});
