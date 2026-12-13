import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchGraphqlQuota, rearmDecision, REARM_DEFAULTS, requiredPoints } from '../src/pipeline/rearm.js';

// The audit's last run: 673 requests, 656 points, 4,411 of 5,000 remaining.
const good = {
  api: { requests: 673, pointsUsed: 656, remaining: 4411, limit: 5000, secondaryWaitMs: 60_000 },
  progress: { ok: true, reason: 'progress' },
  health: { ok: true, issues: [] },
  failures: [],
  stopReason: null,
};

test('a healthy, progressing run with quota to spare re-arms one level deeper', () => {
  const decision = rearmDecision({ report: good, chainDepth: 0, quota: { remaining: 4300, limit: 5000 } });
  assert.deepEqual(decision, { rearm: true, reason: 'quota-available', nextDepth: 1, required: 1200, remaining: 4300 });
});

test('the chain is bounded and has a kill switch', () => {
  assert.equal(rearmDecision({ report: good, chainDepth: REARM_DEFAULTS.maxChain - 1 }).rearm, true);
  assert.equal(rearmDecision({ report: good, chainDepth: REARM_DEFAULTS.maxChain }).reason, 'chain-limit');
  assert.equal(rearmDecision({ report: good, chainDepth: 2, maxChain: 2 }).reason, 'chain-limit');
  assert.equal(rearmDecision({ report: good, chainDepth: 0, maxChain: 0 }).reason, 'chain-limit');
  assert.equal(rearmDecision({ report: good, enabled: false }).reason, 'disabled');
});

test('stalled, unhealthy, failing or rate-limited runs never re-arm', () => {
  assert.equal(rearmDecision({ report: null }).reason, 'no-run-report');
  assert.equal(rearmDecision({ report: { ...good, api: { requests: 0, skipped: true } } }).reason, 'no-api-run');
  assert.equal(rearmDecision({ report: { ...good, progress: { ok: false, reason: 'requests-without-progress' } } }).reason, 'no-progress');
  assert.equal(rearmDecision({ report: { ...good, health: { ok: false, issues: ['x'] } } }).reason, 'unhealthy');
  assert.equal(rearmDecision({ report: { ...good, failures: [{ step: 'owners' }] } }).reason, 'step-failures');
  for (const stop of ['primary-rate-limit', 'secondary-rate-limit', 'rate-limit-reserve']) {
    assert.equal(rearmDecision({ report: { ...good, stopReason: stop } }).reason, 'rate-limited');
  }
  assert.equal(rearmDecision({ report: { ...good, api: { ...good.api, secondaryWaitMs: 180_000 } } }).reason, 'secondary-limit-cooldown');
});

test('the quota must cover a full next run plus the reserve', () => {
  assert.equal(requiredPoints({ report: good, maxRequests: 900, rateLimitReserve: 300 }), 1200);
  // Costlier queries raise the estimate (bounded).
  assert.equal(requiredPoints({ report: { api: { requests: 100, pointsUsed: 300 } }, maxRequests: 900, rateLimitReserve: 300 }), 3000);
  assert.equal(requiredPoints({ report: { api: { requests: 1, pointsUsed: 1000 } }, maxRequests: 900, rateLimitReserve: 300 }), 9300);
  assert.equal(rearmDecision({ report: good, quota: { remaining: 1199 } }).reason, 'insufficient-quota');
  assert.equal(rearmDecision({ report: good, quota: { remaining: 1200 } }).rearm, true);
  // A GITHUB_TOKEN limited to 1,000 points per hour can never fit a full run.
  assert.equal(rearmDecision({ report: good, quota: { remaining: 1000, limit: 1000 } }).rearm, false);
  // Without a live quota the end-of-run figure is used; unknown never re-arms.
  assert.equal(rearmDecision({ report: good, quota: null }).remaining, 4411);
  assert.equal(rearmDecision({ report: { ...good, api: { ...good.api, remaining: null } }, quota: null }).reason, 'quota-unknown');
});

test('the live quota is read from /rate_limit without leaking the token', async () => {
  let seen;
  const quota = await fetchGraphqlQuota({
    token: 'secret-token-value',
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return { ok: true, json: async () => ({ resources: { graphql: { limit: 5000, remaining: 4321, reset: 1_765_566_000 } } }) };
    },
  });
  assert.equal(seen.url, 'https://api.github.com/rate_limit');
  assert.deepEqual(quota, { limit: 5000, remaining: 4321, resetAt: new Date(1_765_566_000_000).toISOString() });
  assert.equal(await fetchGraphqlQuota({ token: 't', fetchImpl: async () => ({ ok: false }) }), null);
  assert.equal(await fetchGraphqlQuota({ token: 't', fetchImpl: async () => { throw new Error('network'); } }), null);
});

test('the workflow re-arms only after a committed, successful run, at most once, on main', () => {
  const text = readFileSync(new URL('../.github/workflows/pipeline.yml', import.meta.url), 'utf8');
  assert.match(text, /^\s+actions: write$/m);
  assert.match(text, /^\s+contents: write$/m);
  const commit = text.indexOf('- name: Commit progress');
  const decide = text.indexOf('- name: Decide on a bounded re-arm');
  const dispatch = text.indexOf('- name: Re-arm');
  const fail = text.indexOf('- name: Fail on stalled run or unhealthy scans');
  assert.ok(commit < decide && decide < dispatch && dispatch < fail);
  assert.match(text, /if: always\(\) && steps\.pipeline\.outcome == 'success' && steps\.commit\.outcome == 'success' && github\.ref == 'refs\/heads\/main'/);
  assert.match(text, /if: always\(\) && steps\.rearm\.outputs\.rearm == 'true'/);
  assert.equal(text.match(/gh workflow run /g).length, 1, 'exactly one dispatch');
  assert.match(text, /chain_depth="\$NEXT_DEPTH"/);
  assert.match(text, /GITSPHERE_REARM: \$\{\{ vars\.GITSPHERE_REARM \|\| 'on' \}\}/);
  // The dispatch step never interpolates inputs into the script itself.
  const step = text.slice(dispatch, fail);
  assert.doesNotMatch(step.slice(step.indexOf('run: |')), /\$\{\{/);
});
