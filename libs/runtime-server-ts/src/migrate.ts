// @api-wall-ok
// @io-wall-ok process environment

import { hostname } from 'node:os';
import { join } from 'node:path';
import { assertNonProdDatabaseUrlForTooling } from '@libs/db-server-ts/database-url-policy-tooling';
import { readDevVarsDatabaseUrl } from '@libs/db-server-ts/dev-vars';
import {
  isPostgresTransientMigrateError,
  transientMigrateRetryReason,
} from '@libs/db-server-ts/migrate-transient-errors';
import { fetchSecret } from '@libs/db-server-ts/secret-io';
import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { seedStarterContent } from '@libs/game-puzzle-shared-ts/starter-content';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { isProductionEnv } from '@libs/infra-shared-ts/env-file';
import { PRODUCTION_ENV_NAMES, secretsEnv } from '@libs/infra-shared-ts/envs';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { createRepoTreeObjectStore } from '@pkgs/object-store-node-fs-server-ts/repo-tree-store';
import { createScriptSecretStore } from '@pkgs/secret-store-shared-ts/create-script-secret-store';
import { resolveSecretsScope } from '@pkgs/secrets-config-server-ts/secrets-scope';
import { createPgPool } from '@pkgs/sql-client-postgres-server-ts/connect';
import { pingPostgres } from '@pkgs/sql-client-postgres-server-ts/ping';
import { prepareTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  reconcilePostgres,
  reconcileWorkloadIndexesWhenDue,
} from './reconcile-postgres';
import { type ClaimOutcome, claimDataRelease } from './release-order';
import { seedPlatformPacks } from './seed-platform-packs';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const configStore = createRepoTreeObjectStore({ rootDir: REPO_ROOT });
const now = wallClock.now;
const timers = wallTimers;

const MIGRATE_RETRY_DELAYS_MS = [
  0, 3_000, 8_000, 15_000, 30_000, 60_000, 90_000, 120_000,
] as const;
const WAIT_FOR_POSTGRES_MS = 60_000;
const WAIT_FOR_POSTGRES_RETRY_MS = 1_000;
const WAIT_FOR_POSTGRES_MAX_ATTEMPTS = Math.ceil(
  WAIT_FOR_POSTGRES_MS / WAIT_FOR_POSTGRES_RETRY_MS
);

export type MigratePhase = 'all' | 'schema' | 'indexes' | 'packs';

export type MigratePostgresAppOptions = {
  readonly wait?: boolean;
  readonly phase?: MigratePhase;
  readonly databaseUrl?: string;
};

function preferLocalSecretsOnly(): boolean {
  const raw = process.env['LOCAL_SECRETS']?.trim().toLowerCase() ?? '';
  return raw === '1' || raw === 'true';
}

function isPostgresUrl(url: string): boolean {
  return url.startsWith('postgresql://') || url.startsWith('postgres://');
}

export function selectMigrateDatabaseUrl(candidates: {
  readonly override?: string | undefined;
  readonly live?: string | undefined;
  readonly injected?: string | undefined;
}): string | undefined {
  for (const candidate of [
    candidates.override,
    candidates.live,
    candidates.injected,
  ]) {
    const url = candidate?.trim() ?? '';
    if (isPostgresUrl(url)) return url;
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => timers.setTimeout(resolve, ms));
}

async function resolveSecretsEnvForMigrate(): Promise<string> {
  const fromEnv = process.env['SECRETS_ENV']?.trim() ?? '';
  if (fromEnv.length > 0) return fromEnv;
  return (await resolveSecretsScope(configStore)).env;
}

async function fetchLiveDatabaseUrl(): Promise<string | undefined> {
  if (preferLocalSecretsOnly()) return undefined;
  try {
    return await fetchSecret('DATABASE_URL');
  } catch (error: unknown) {
    createLogger({ name: 'api:db:migrate', now }).info(
      'live DATABASE_URL unavailable; falling back to local configuration',
      { error: error instanceof Error ? error.message : String(error) }
    );
    return undefined;
  }
}

async function resolveDatabaseUrlForMigrate(
  override: string | undefined
): Promise<string> {
  const explicit = selectMigrateDatabaseUrl({ override });
  if (explicit !== undefined) return explicit;

  const live = await fetchLiveDatabaseUrl();
  const selected = selectMigrateDatabaseUrl({
    live,
    injected: process.env['DATABASE_URL'],
  });
  if (selected !== undefined) return selected;

  const fromDevVars = readDevVarsDatabaseUrl();
  if (fromDevVars !== null && isPostgresUrl(fromDevVars)) {
    return fromDevVars;
  }
  const store = createScriptSecretStore();
  return (await store.getRequired('DATABASE_URL')).readSecretValue();
}

async function assertMigrateDatabasePolicy(databaseUrl: string): Promise<void> {
  const secretsEnvName = await resolveSecretsEnvForMigrate();
  if (isProductionEnv(secretsEnv(secretsEnvName))) return;
  await assertNonProdDatabaseUrlForTooling(databaseUrl, PRODUCTION_ENV_NAMES, {
    surface: 'api:db:migrate',
    secretsEnv: secretsEnvName,
  });
}

type PostgresReachWait = {
  readonly started: number;
  lastError: unknown;
};

type PostgresReachOutcome = 'reached' | 'timed-out';

async function attemptPostgresReach(
  databaseUrl: string,
  log: Logger,
  wait: PostgresReachWait,
  attempt: number
): Promise<PostgresReachOutcome | undefined> {
  if (now() - wait.started >= WAIT_FOR_POSTGRES_MS) return 'timed-out';
  try {
    await pingPostgres(databaseUrl, timers);
    if (attempt > 1) {
      log.info('postgres reachable for migrate', {
        attempt,
        elapsedMs: now() - wait.started,
      });
    }
    return 'reached';
  } catch (error) {
    wait.lastError = error;
    if (attempt === 1 || attempt % 5 === 0) {
      log.info('waiting for postgres before migrate', {
        attempt,
        elapsedMs: now() - wait.started,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    await sleep(WAIT_FOR_POSTGRES_RETRY_MS);
    return undefined;
  }
}

async function waitForPostgresReachable(
  databaseUrl: string,
  log: Logger
): Promise<void> {
  const wait: PostgresReachWait = { started: now(), lastError: null };
  for (let index = 0; index < WAIT_FOR_POSTGRES_MAX_ATTEMPTS; index++) {
    const outcome = await attemptPostgresReach(
      databaseUrl,
      log,
      wait,
      index + 1
    );
    if (outcome === 'reached') return;
    if (outcome === 'timed-out') break;
  }

  assert.fail('postgres did not become reachable before reconcile', {
    timeoutMs: WAIT_FOR_POSTGRES_MS,
    lastError:
      wait.lastError instanceof Error
        ? wait.lastError.message
        : String(wait.lastError),
  });
}

async function runMigrateOnce(
  databaseUrl: string,
  phase: MigratePhase
): Promise<void> {
  await assertMigrateDatabasePolicy(databaseUrl);
  const dbScope = appPostgresDbScope();
  const { pool, sqlClient } = createPgPool({
    connectionString: databaseUrl,
    dbScope,
    max: 1,
  });
  const log = createLogger({ name: 'api:db:migrate', now });
  const deps = {
    sqlClient,
    logger: log,
    dbScope,
    clock: wallClock,
    createId: () =>
      `${hostname()}:${String(process.pid)}:${String(wallClock.now())}`,
  };
  try {
    if (phase === 'indexes') {
      const outcome = await reconcileWorkloadIndexesWhenDue(deps);
      log.info(`postgres workload indexes ${outcome}`);
      return;
    }
    if (phase === 'packs') {
      await seedPlatformPacks({ sqlClient, logger: log, clock: wallClock });
      return;
    }
    await reconcilePostgres({
      ...deps,
      skipIndexReconcile: phase === 'schema',
    });
    await prepareTurnGames(TURN_GAMES);
    await sqlClient.transaction((tx) =>
      seedStarterContent(tx, GAME_DEFINITIONS, wallClock.now())
    );
    const done =
      phase === 'schema'
        ? 'schema + kv + IdP; autoidx runs as its own phase'
        : 'schema + kv + IdP + autoidx';
    log.info(
      `postgres reconciled (${done}; matchmaking reconciles on first request)`
    );
    process.stdout.write(
      `[api:db:migrate] reconciled (${done}; matchmaking reconciles on first request)\n`
    );
  } finally {
    await pool.end();
  }
}

export async function migratePostgresApp(
  options: MigratePostgresAppOptions = {}
): Promise<void> {
  const log = createLogger({ name: 'api:db:migrate', now });
  const databaseUrl = await resolveDatabaseUrlForMigrate(options.databaseUrl);
  if (options.wait) {
    await assertMigrateDatabasePolicy(databaseUrl);
    await waitForPostgresReachable(databaseUrl, log);
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < MIGRATE_RETRY_DELAYS_MS.length; attempt++) {
    const delayMs = MIGRATE_RETRY_DELAYS_MS[attempt] ?? 0;
    if (delayMs > 0) {
      log.warn(
        `Postgres ${transientMigrateRetryReason(lastError)} — retrying migrate`,
        { attempt: attempt + 1, delayMs }
      );
      await sleep(delayMs);
    }
    try {
      await runMigrateOnce(databaseUrl, options.phase ?? 'all');
      return;
    } catch (error: unknown) {
      lastError = error;
      if (!isPostgresTransientMigrateError(error)) {
        throw error;
      }
    }
  }

  assert.fail('api:db:migrate failed after transient-error retries', {
    error: lastError,
  });
}

export async function claimReleaseData(
  sequence: number,
  databaseUrl?: string
): Promise<ClaimOutcome> {
  const url = await resolveDatabaseUrlForMigrate(databaseUrl);
  await assertMigrateDatabasePolicy(url);
  const dbScope = appPostgresDbScope();
  const { pool, sqlClient } = createPgPool({
    connectionString: url,
    dbScope,
    max: 1,
  });
  try {
    const log = createLogger({ name: 'api:release:claim', now });
    const kv = await KvImplPostgres.open({
      sqlClient,
      logger: log,
      now,
      skipReconcileIfPresent: true,
    });
    return await claimDataRelease(kv, sequence);
  } finally {
    await pool.end();
  }
}
