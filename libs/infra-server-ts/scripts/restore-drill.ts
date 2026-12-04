#!/usr/bin/env bun
// @io-wall-ok clock timers environment
import { join } from 'node:path';
import { copyIntegrityProblems } from '@libs/infra-server-ts/restore-copy-integrity';
import {
  CORE_TABLES,
  type DatabaseSnapshot,
  restoreProblems,
  type TableRows,
} from '@libs/infra-server-ts/restore-drill';
import { tofuLayout } from '@libs/infra-server-ts/tofu-layout';
import {
  fieldOf,
  isJsonRecord,
  list,
  parseShape,
  shape,
  text,
} from '@libs/infra-server-ts/wire-shape';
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
import { writeLine } from './stdout-line';
import { fail, spawnTool, tofuInit } from './tofu-process';
import { writeResolvedVarFiles } from './tofu-var-files';

const { paths: PATHS } = tofuLayout(join(import.meta.dirname, '..'));

const READY_DEADLINE_MS = 40 * 60 * 1000;
const READY_POLL_MS = 20_000;
const READY_MAX_POLLS = 1_000;
const SCHEMA = 'public';
const READ_ONLY_STATEMENT_TIMEOUT_MS = 30_000;

const tableNameRow = shape({ table_name: text });
const violationRow = shape({ violations: text });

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
  const raw = parseShape(
    isJsonRecord,
    JSON.parse(shown.stdout),
    'tofu outputs'
  );
  const output = (key: string): string => {
    const value = fieldOf(raw[key], 'value');
    if (typeof value !== 'string' || value.length === 0)
      fail(`restore-drill: output ${key} is missing; was the drill applied?`);
    return value;
  };
  return {
    backupId: output('backup_id'),
    backupStartedAt: output('backup_started_at'),
    branch: output('branch'),
    readUrl: output('read_url'),
  };
}

async function isBranchReady(
  at: ReturnType<typeof databaseOf>,
  branch: string,
  token: ServiceToken
): Promise<boolean> {
  return branchReady({ fetch, token, at, branch }).catch((error: unknown) => {
    console.error(`[drill] PlanetScale: ${String(error)}`);
    return false;
  });
}

async function waitUntilReady(
  target: Target,
  branch: string,
  token: ServiceToken
): Promise<void> {
  const at = databaseOf(envFile(target.env ?? ''));
  const deadline = Date.now() + READY_DEADLINE_MS;
  for (let poll = 0; poll < READY_MAX_POLLS; poll++) {
    if (await isBranchReady(at, branch, token)) return;
    if (Date.now() > deadline) break;
    writeLine(`[drill] waiting for ${branch} to be ready`);
    await Bun.sleep(READY_POLL_MS);
  }
  fail(
    `restore-drill: ${branch} was not ready after ${String(READY_DEADLINE_MS / 60_000)} minutes`
  );
}

function readOnlySql(url: string): SQL {
  return new SQL(url, {
    connection: {
      default_transaction_read_only: 'on',
      statement_timeout: READ_ONLY_STATEMENT_TIMEOUT_MS,
    },
  });
}

function quoted(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function tableRows(
  sql: SQL,
  table: string,
  before: string
): Promise<TableRows> {
  const [row] = await sql.unsafe(
    `SELECT count(*)::text AS total, count(*) FILTER (WHERE created_at < $1::timestamptz)::text AS before FROM ${quoted(SCHEMA)}.${quoted(table)}`,
    [before]
  );
  return {
    total: Number(row?.total ?? 0),
    createdBefore: Number(row?.before ?? 0),
  };
}

async function snapshot(
  url: string,
  before: string
): Promise<DatabaseSnapshot> {
  const sql = readOnlySql(url);
  try {
    const listed: readonly unknown[] = await sql.unsafe(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
      [SCHEMA]
    );
    const tables = listed
      .map(
        (row) => parseShape(tableNameRow, row, 'table listing row').table_name
      )
      .sort();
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

function assertBackupIsFresh(
  drill: DrillOutputs,
  backupStartedAtMs: number,
  verificationStartedAt: number
): void {
  const backup = {
    id: drill.backupId,
    state: 'success' as const,
    startedAtMs: backupStartedAtMs,
  };
  if (
    !Number.isFinite(backupStartedAtMs) ||
    freshBackup([backup], verificationStartedAt) === null
  )
    fail(
      'restore-drill: backup is outside the current recovery-point freshness window'
    );
}

function reportTableCounts(
  restored: DatabaseSnapshot,
  production: DatabaseSnapshot
): void {
  for (const table of CORE_TABLES) {
    const copy = restored.rows[table];
    const live = production.rows[table];
    writeLine(
      `[drill] ${table}: copy ${String(copy?.total ?? '-')} rows; production ${String(live?.total ?? '-')} now, ${String(live?.createdBefore ?? '-')} created before the backup`
    );
  }
}

async function copyIntegrity(readUrl: string): Promise<readonly string[]> {
  const copySql = readOnlySql(readUrl);
  try {
    return await copyIntegrityProblems(async (query) =>
      parseShape(
        list(violationRow),
        await copySql.unsafe(query),
        'copy integrity query result'
      )
    );
  } finally {
    await copySql.close();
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
  assertBackupIsFresh(drill, backupStartedAtMs, verificationStartedAt);
  writeLine(
    `[drill] ${drill.branch}: restored backup ${drill.backupId}, started ${drill.backupStartedAt}`
  );
  await waitUntilReady(target, drill.branch, token);
  const restored = await snapshot(drill.readUrl, drill.backupStartedAt);
  const production = await snapshot(productionUrl, drill.backupStartedAt);
  reportTableCounts(restored, production);
  const integrity = await copyIntegrity(drill.readUrl);
  const problems = [...restoreProblems({ production, restored }), ...integrity];
  if (problems.length > 0) {
    for (const problem of problems) console.error(`  ✗ ${problem}`);
    fail(
      `restore-drill: the copy of backup ${drill.backupId} does not hold what production held`
    );
  }
  writeLine(
    `[drill] isolated backup structural checks passed: ${String(restored.tables.length)} tables; recovery point ${drill.backupStartedAt}; backup age at verification ${String(verificationStartedAt - backupStartedAtMs)}ms; verification duration ${String(Date.now() - verificationStartedAt)}ms (excludes provisioning, cleanup and cutover)`
  );
}

await main();
