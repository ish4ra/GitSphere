// Bounded, rate-limit-safe self re-arm for the pipeline workflow.
//
// GitHub runs the hourly cron only a few times a day in practice, so most
// of the hourly API budget goes unused. After a successful run the workflow
// may dispatch one follow-up run of itself, but only when every guard below
// passes. Each chain is bounded by `maxChain`; the cron starts a new chain.
//
// Guards, in order:
//   1. kill switch (repository variable GITSPHERE_REARM=off)
//   2. chain depth below the bound
//   3. the run made progress and the scans are healthy (a stalled or
//      unhealthy pipeline is never retried in a loop)
//   4. the run did not stop on a primary/secondary rate limit or the reserve,
//      and spent little time in secondary-limit back-off (cool-down)
//   5. the live GraphQL quota covers a full next run plus the reserve

export const REARM_DEFAULTS = Object.freeze({
  maxChain: 6,
  // Back-off spent on secondary limits above which the chain cools down and
  // waits for the next scheduled run instead.
  maxSecondaryWaitMs: 120_000,
  // Upper bound on GraphQL points per request used for the estimate.
  maxPointsPerRequest: 10,
});

const RATE_LIMIT_STOPS = new Set(['primary-rate-limit', 'secondary-rate-limit', 'rate-limit-reserve']);

export function clampInt(value, fallback, min, max) {
  const number = Number.parseInt(value ?? '', 10);
  return Number.isInteger(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

/**
 * Points the next run may spend: its request budget times the points per
 * request observed in this run (at least 1), plus the client's reserve.
 */
export function requiredPoints({ report, maxRequests, rateLimitReserve, limits = REARM_DEFAULTS }) {
  const requests = report?.api?.requests || 0;
  const points = report?.api?.pointsUsed || 0;
  const perRequest = Math.min(limits.maxPointsPerRequest, Math.max(1, requests ? points / requests : 1));
  return Math.ceil(maxRequests * perRequest) + rateLimitReserve;
}

/**
 * @param {object} input
 * @param {object} input.report        state/run.json of the run that just finished
 * @param {number} input.chainDepth    0 for a scheduled/manual run, n for the n-th re-arm
 * @param {object|null} input.quota    live GraphQL quota { limit, remaining, resetAt } or null
 * @returns {{ rearm: boolean, reason: string, nextDepth: number, required?: number, remaining?: number }}
 */
export function rearmDecision({ report, chainDepth = 0, quota = null, enabled = true, maxChain = REARM_DEFAULTS.maxChain, maxRequests = 900, rateLimitReserve = 300, limits = REARM_DEFAULTS }) {
  const nextDepth = chainDepth + 1;
  const no = (reason, extra = {}) => ({ rearm: false, reason, nextDepth, ...extra });
  if (!enabled) return no('disabled');
  if (chainDepth >= maxChain) return no('chain-limit');
  if (!report) return no('no-run-report');
  if (report.api?.skipped || !(report.api?.requests > 0)) return no('no-api-run');
  if (!report.progress?.ok) return no('no-progress');
  if (report.health && !report.health.ok) return no('unhealthy');
  if (report.failures?.length) return no('step-failures');
  if (RATE_LIMIT_STOPS.has(report.stopReason)) return no('rate-limited');
  if ((report.api?.secondaryWaitMs || 0) > limits.maxSecondaryWaitMs) return no('secondary-limit-cooldown');
  const required = requiredPoints({ report, maxRequests, rateLimitReserve, limits });
  // Prefer the live quota; fall back to the end-of-run figure.
  const remaining = Number.isFinite(quota?.remaining) ? quota.remaining : report.api?.remaining;
  if (!Number.isFinite(remaining)) return no('quota-unknown', { required });
  if (remaining < required) return no('insufficient-quota', { required, remaining });
  return { rearm: true, reason: 'quota-available', nextDepth, required, remaining };
}

/** Reads the GraphQL quota from GET /rate_limit (which costs no quota). */
export async function fetchGraphqlQuota({ token, fetchImpl = fetch, apiUrl = 'https://api.github.com' }) {
  try {
    const response = await fetchImpl(`${apiUrl}/rate_limit`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'gitsphere-pipeline' },
    });
    if (!response.ok) return null;
    const graphql = (await response.json())?.resources?.graphql;
    if (!graphql || !Number.isFinite(graphql.remaining)) return null;
    return { limit: graphql.limit, remaining: graphql.remaining, resetAt: new Date(graphql.reset * 1000).toISOString() };
  } catch {
    return null;
  }
}
