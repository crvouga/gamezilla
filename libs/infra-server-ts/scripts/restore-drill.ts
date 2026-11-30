#!/usr/bin/env bun
// @io-wall-ok — CI entry: reads OpenTofu outputs, PlanetScale and both databases.
/**
 * The restore drill's check (Infra, job `infra-restore-drill`), run after
 * `apply:restore-drill` restored production's newest backup into its own
 * branch and before the drill applies the stack again with `copy` off, which removes it:
 *
 *   1. read the drill stack's outputs (the copy's read-only URL and the
 *      backup's start time) from its encrypted state,
 *   2. wait until PlanetScale reports the copy ready,
 *   3. read the copy and production (read-only, `OBS_READONLY_DATABASE_URL`),
 *   4. fail unless the copy holds what production held when the backup
 *      started (`src/restore-drill.ts`).
 *
 * It changes nothing: the copy exists only because OpenTofu created it.
 * Runs under `secrets-run` with `SECRETS_ENV` set to the environment.
 */
import { join } from 'node:path';
import { copyIntegrityProblems } from '@libs/infra-server-ts/restore-copy-integrity';
import {
  CORE_TABLES,
  type DatabaseSnapshot,
  restoreProblems,
  type TableRows,
} from '@libs/infra-server-ts/restore-drill';
import { tofuLayout } from '@libs/infra-server-ts/tofu-layout';
import { envFile } from '@libs/infra-shared-ts/envs';
import {
  branchReady,
  databaseOf,
  freshBackup,
  type ServiceToken,
} from '@libs/infra-shared-ts/planetscale-backups';
import {
  initArgs,
  outputArgs,
  type Target,
  tofuEnvironment,
} from '@libs/infra-shared-ts/tofu-command';
import { SQL } from 'bun';
import { fail, spawnTool, tofuInit } from './tofu-process';
import { writeResolvedVarFiles } from './tofu-var-files';

const { paths: PATHS } = tofuLayout(join(import.meta.dirname, '..'));

/** Restoring a small database usually takes minutes; give up after 40. */
const READY_DEADLINE_MS = 40 * 60 * 1000;
const READY_POLL_MS = 20_000;
const SCHEMA = 'public';

type DrillOutputs = {
  readonly backupId: string;
  readonly backupStartedAt: string;
  readonly branch: string;
  readonly readUrl: string;
};

function required(name: string): string {
  const value = process.env[name]?.trim() ?? '';
  if (value.length === 0) fail(`${name} is missing (run through secrets-run)`);
  return value;
}

async function drillOutputs(target: Target): Promise<DrillOutputs> {
  writeResolvedVarFiles(PATHS);
  const { env, missing } = tofuEnvironment(process.env, PATHS, target);
  if (missing.length > 0) fail(`missing secrets: ${missing.join(', ')}`);
  if ((await tofuInit(initArgs(PATHS, target), env)) !== 0)
    fail('restore-drill: tofu init failed');
  const shown = spawnTool('tofu', outputArgs(PATHS, target), {
    env,
    capture: true,
  });
  if (shown.status !== 0)
    fail(`restore-drill: tofu output failed: ${shown.stderr}`);
  const raw = JSON.parse(shown.stdout) as Record<string, { value?: unknown }>;
  const text = (key: string): string => {
    const value = raw[key]?.value;
    if (typeof value !== 'string' || value.length === 0)
      fail(`restore-drill: output ${key} is missing; was the drill applied?`);
    return value;
  };
  return {
    backupId: text('backup_id'),
    backupStartedAt: text('backup_started_at'),
    branch: text('branch'),
    readUrl: text('read_url'),
  };
}

async function waitUntilReady(
  target: Target,
  branch: string,
  token: ServiceToken
): Promise<void> {
  const at = databaseOf(envFile(target.env ?? ''));
  const deadline = Date.now() + READY_DEADLINE_MS;
  for (;;) {
    const ready = await branchReady({ fetch, token, at, branch }).catch(
      (error: unknown) => {
        console.error(`[drill] PlanetScale: ${String(error)}`);
        return false;
      }
    );
    if (ready) return;
    if (Date.now() > deadline)
      fail(
        `restore-drill: ${branch} was not ready after ${String(READY_DEADLINE_MS / 60_000)} minutes`
      );
    console.log(`[drill] waiting for ${branch} to be ready`);
    await Bun.sleep(READY_POLL_MS);
  }
}

function quoted(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function tableRows(
  sql: SQL,
  table: string,
  before: string
): Promise<TableRows> {
  const [row] = (await sql.unsafe(
    `SELECT count(*)::text AS total, count(*) FILTER (WHERE created_at < $1::timestamptz)::text AS before FROM ${quoted(SCHEMA)}.${quoted(table)}`,
    [before]
  )) as { total: string; before: string }[];
  return {
    total: Number(row?.total ?? 0),
    createdBefore: Number(row?.before ?? 0),
  };
}

/** The tables and core-table rows one database holds. */
async function snapshot(
  url: string,
  before: string
): Promise<DatabaseSnapshot> {
  const sql = new SQL(url, {
    connection: {
      default_transaction_read_only: 'on',
      statement_timeout: 30000,
    },
  });
  try {
    const listed = (await sql.unsafe(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
      [SCHEMA]
    )) as { table_name: string }[];
    const tables = listed.map((row) => row.table_name).sort();
    const rows: Record<string, TableRows> = {};
    for (const table of CORE_TABLES) {
      if (tables.includes(table))
        rows[table] = await tableRows(sql, table, before);
    }
    return { tables, rows };
  } finally {
    await sql.close();
  }
}

async function main(): Promise<void> {
  const verificationStartedAt = Date.now();
  const env = required('SECRETS_ENV');
  const target: Target = { stack: 'restore-drill', env };
  const token = {
    id: required('PLANETSCALE_SERVICE_TOKEN_ID'),
    token: required('PLANETSCALE_SERVICE_TOKEN'),
  };
  const productionUrl = required('OBS_READONLY_DATABASE_URL');
  const drill = await drillOutputs(target);
  const backupStartedAtMs = Date.parse(drill.backupStartedAt);
  if (
    !Number.isFinite(backupStartedAtMs) ||
    freshBackup(
      [
        {
          id: drill.backupId,
          state: 'success',
          startedAtMs: backupStartedAtMs,
        },
      ],
      verificationStartedAt
    ) === null
  )
    fail(
      'restore-drill: backup is outside the current recovery-point freshness window'
    );
  console.log(
    `[drill] ${drill.branch}: restored backup ${drill.backupId}, started ${drill.backupStartedAt}`
  );
  await waitUntilReady(target, drill.branch, token);
  // Read the copy first: production only grows while it is read.
  const restored = await snapshot(drill.readUrl, drill.backupStartedAt);
  const production = await snapshot(productionUrl, drill.backupStartedAt);
  for (const table of CORE_TABLES) {
    const copy = restored.rows[table];
    const live = production.rows[table];
    console.log(
      `[drill] ${table}: copy ${String(copy?.total ?? '-')} rows; production ${String(live?.total ?? '-')} now, ${String(live?.createdBefore ?? '-')} created before the backup`
    );
  }
  const copySql = new SQL(drill.readUrl, {
    connection: {
      default_transaction_read_only: 'on',
      statement_timeout: 30000,
    },
  });
  let integrity: readonly string[];
  try {
    integrity = await copyIntegrityProblems(
      async (query) => (await copySql.unsafe(query)) as { violations: string }[]
    );
  } finally {
    await copySql.close();
  }
  const problems = [...restoreProblems({ production, restored }), ...integrity];
  if (problems.length > 0) {
    for (const problem of problems) console.error(`  ✗ ${problem}`);
    fail(
      `restore-drill: the copy of backup ${drill.backupId} does not hold what production held`
    );
  }
  console.log(
    `[drill] isolated backup structural checks passed: ${String(restored.tables.length)} tables; recovery point ${drill.backupStartedAt}; backup age at verification ${String(verificationStartedAt - backupStartedAtMs)}ms; verification duration ${String(Date.now() - verificationStartedAt)}ms (excludes provisioning, cleanup and cutover)`
  );
}

await main();
