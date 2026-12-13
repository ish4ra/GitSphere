#!/usr/bin/env node
// Exits non-zero when the last pipeline run made no useful progress, or when
// a long-horizon scan health check failed. The two are reported separately so
// a healthy, progressing run is never described as "no progress".
import { projectRoot } from '../src/config.js';
import { readRunReport } from '../src/pipeline/run.js';

const report = await readRunReport(projectRoot());
if (!report) {
  console.error('::error::No pipeline run report found.');
  process.exit(1);
}
const health = report.health || { ok: true, issues: [], warnings: [] };
console.log(`Progress: ${report.progress?.ok ? 'yes' : 'no'} (${report.progress?.reason}); requests=${report.api?.requests ?? 0}`);
console.log(`Health: ${health.ok ? 'ok' : 'FAILING'}${health.issues?.length ? ` (${health.issues.join('; ')})` : ''}`);
for (const warning of health.warnings || []) console.log(`::warning::${warning}`);
let failed = false;
if (!report.progress?.ok) {
  console.error(`::error::GitSphere pipeline stalled: ${report.progress?.reason}`);
  failed = true;
}
if (!health.ok) {
  console.error(`::error::GitSphere scan health check failed: ${health.issues.join('; ')}`);
  failed = true;
}
if (failed) process.exit(1);
