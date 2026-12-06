#!/usr/bin/env bun
// @io-wall-ok process environment

import {
  evaluateDbHygiene,
  formatDbHygieneReport,
  queryDbHygieneSnapshot,
} from '@pkgs/observability-cli-shared-ts/db-hygiene';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { appendStepSummary } from './step-summary';

async function main(): Promise<void> {
  const connectionString = process.env['OBS_READONLY_DATABASE_URL']?.trim();
  if (connectionString === undefined || connectionString.length === 0) {
    process.stderr.write(
      'health-db-hygiene: OBS_READONLY_DATABASE_URL is not set; cannot verify production database hygiene.\n'
    );
    process.exitCode = 1;
    return;
  }
  const opened = await openPgClient({
    connectionString,
    dbScope: createPostgresDbScope(
      process.env['OBS_DATABASE_SCHEMA'] ?? 'public'
    ),
    clientOptions: { application_name: 'health-db-hygiene' },
  });
  try {
    const snapshot = await queryDbHygieneSnapshot(opened.sqlClient);
    const report = evaluateDbHygiene(snapshot);
    const markdown = formatDbHygieneReport(report);
    appendStepSummary(process.env['GITHUB_STEP_SUMMARY'], markdown);
    process.stdout.write(`${markdown}\n`);
    if (!report.ok) {
      process.stderr.write(
        `::error::Production database hygiene failed with ${String(report.findings.length)} finding(s). See summary for details.\n`
      );
      process.exitCode = 1;
    }
  } finally {
    await opened.sqlClient.disconnect();
  }
}

await main();
