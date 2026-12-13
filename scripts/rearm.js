#!/usr/bin/env node
// Decides whether the pipeline workflow should dispatch a follow-up run of
// itself. Writes `rearm`, `next_depth` and `reason` to $GITHUB_OUTPUT; never
// dispatches anything itself and never prints the token.
import { appendFile } from 'node:fs/promises';
import { projectRoot } from '../src/config.js';
import { readRunReport, settingsFromEnv } from '../src/pipeline/run.js';
import { clampInt, fetchGraphqlQuota, rearmDecision, REARM_DEFAULTS } from '../src/pipeline/rearm.js';

const env = process.env;
const settings = settingsFromEnv(env);
const report = await readRunReport(projectRoot());
const token = env.GITHUB_TOKEN || env.GH_TOKEN;
const quota = token ? await fetchGraphqlQuota({ token }) : null;
const decision = rearmDecision({
  report,
  quota,
  enabled: (env.GITSPHERE_REARM || 'on').toLowerCase() !== 'off',
  chainDepth: clampInt(env.GITSPHERE_CHAIN_DEPTH, 0, 0, 1000),
  maxChain: clampInt(env.GITSPHERE_MAX_CHAIN, REARM_DEFAULTS.maxChain, 0, 24),
  maxRequests: settings.maxRequests,
  rateLimitReserve: settings.rateLimitReserve,
});

console.log(`Re-arm: ${decision.rearm ? 'yes' : 'no'} (${decision.reason}); chain depth ${decision.nextDepth - 1}; quota ${quota ? `${quota.remaining}/${quota.limit}, resets ${quota.resetAt}` : 'from run report'}; required ${decision.required ?? '—'}`);
if (env.GITHUB_OUTPUT) {
  await appendFile(env.GITHUB_OUTPUT, `rearm=${decision.rearm}\nnext_depth=${decision.nextDepth}\nreason=${decision.reason}\n`);
}
