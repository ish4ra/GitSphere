// Markdown run report for GitHub Actions job summaries and logs.
export function renderJobSummary(report) {
  const health = report.health || { ok: true, issues: [], warnings: [], scans: {} };
  const frontier = (name, label) => {
    const scan = health.scans?.[name];
    if (!scan) return null;
    return `- ${label} scan: cycle ${scan.cycle} (${scan.cycleAgeDays} days), verified to **${scan.verifiedFloor ?? '—'}** of floor ${scan.floor}; frontier last advanced ${scan.lastAdvancedAt || '—'}`;
  };
  const lines = [
    '## GitSphere pipeline run',
    '',
    // Progress (did this run advance the work?) and health (are the scans
    // converging over many runs?) are separate questions with separate answers.
    `- Made progress: **${report.progress?.ok ? 'yes' : 'NO'}** (${report.progress?.reason})`,
    `- Scan health: ${health.ok === false ? `**FAILING** — ${health.issues.join('; ')}` : 'ok'}`,
    ...(health.warnings?.length ? [`- Health notes: ${health.warnings.join('; ')}`] : []),
    frontier('repositories', 'Star'),
    frontier('followers', 'Follower'),
    `- API requests: **${report.api?.requests ?? 0}**, points used: ${report.api?.pointsUsed ?? 0}, remaining: ${report.api?.remaining ?? '—'}`,
    `- Stop reason: ${report.stopReason || 'steps completed'}`,
    `- Runtime: ${report.runtimeSeconds}s`,
    '',
    '| Step | Result |',
    '| :-- | :-- |',
    ...Object.entries(report.steps || {}).map(([name, value]) => `| ${name} | \`${JSON.stringify(value)}\` |`),
    '',
    `- Repositories seen: ${report.counters.repositoriesSeen} (attributed ${report.counters.repositoriesAttributed}, ambiguous ${report.counters.ambiguousLocations}, unknown ${report.counters.unknownLocations})`,
    `- Accounts seen: ${report.counters.accountsSeen} (attributed users ${report.counters.accountsAttributed})`,
    `- Registry events: \`${JSON.stringify(report.registryEvents || {})}\``,
    '',
    '| Mode | Published | Provisional | Building | Stale | No results | Blocked | Ranked entries |',
    '| :-- | --: | --: | --: | --: | --: | --: | --: |',
    ...Object.entries(report.publication?.counts || {}).map(([mode, c]) =>
      `| ${mode} | ${c.published} | ${c.provisional} | ${c.building} | ${c.stale} | ${c.empty} | ${c.blocked} | ${report.publication.entries[mode]} |`),
    '',
  ].filter((line) => line != null);
  if (report.failures?.length) {
    lines.push('### Failures', '', ...report.failures.map((failure) => `- **${failure.step}**: ${failure.error}`), '');
  }
  return lines.join('\n');
}
