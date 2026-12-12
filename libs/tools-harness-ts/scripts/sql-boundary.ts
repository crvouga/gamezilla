const ENGINE_PREFIXES = [
  'pkgs/db-schema-',
  'pkgs/db-indexes-',
  'pkgs/sql-client-',
  'pkgs/sql-root-shared-ts/',
  'pkgs/sql-root-harness-ts/',
  'pkgs/sql-cli-',
  'pkgs/postgres-sqlite-compat-',
  'pkgs/postgres-mockingbird-',
  'pkgs/kv-postgres-',
  'pkgs/sync-engine-client-ts/src/merge-upsert.ts',
  'pkgs/sync-engine-client-ts/src/attach-push-held-rows.ts',
  'pkgs/sync-engine-client-ts/src/optimistic-peer-rows.ts',
  'pkgs/sync-engine-shared-ts/src/soft-delete.ts',
  'pkgs/sync-engine-shared-ts/src/select-fanout-rows.ts',
  'pkgs/sync-engine-shared-ts/src/managed-columns.ts',
  'pkgs/sync-engine-client-ts/src/local-schema.ts',
  'pkgs/sync-engine-client-ts/src/local-schema-migrate.ts',
  'pkgs/sync-engine-client-ts/src/replay-savepoint.ts',
  'pkgs/sync-engine-server-ts/src/process-mutations-batch.ts',
  'pkgs/sync-engine-harness-ts/',
  'pkgs/outbox-shared-ts/src/run-delivery.ts',
  'pkgs/observability-cli-shared-ts/src/db-hygiene.ts',
  'pkgs/harness-console-client-ts/',
  'libs/runtime-server-ts/src/reconcile-',
  'libs/runtime-server-ts/src/ensure-pg-stat-statements.ts',
  'libs/runtime-server-ts/src/grant-obs-read.ts',
  'libs/runtime-server-ts/src/app-recovery.ts',
  'libs/runtime-server-ts/scripts/wipe-dev-db.ts',
  'libs/harness-ts/src/seed-rebuild-lock.ts',
  'libs/harness-ts/src/stack-lock.ts',
  'pkgs/dev-owner-server-ts/src/dev-owner-supervisor.ts',
  'pkgs/observability-cli-server-ts/src/production-diagnostics-io.ts',
  'pkgs/observability-cli-shared-ts/src/sql-pg-stats.ts',
  'apps/product-ts/scripts/mockingbird-sqlite.ts',
  'libs/tools-harness-ts/scripts/local-verify-lease.ts',
  'libs/billing-harness-ts/tests/billing-convergence-system.ts',
  'libs/billing-server-ts/tests/external-account-sql.ts',
  'libs/game-matchmaking-client-ts/tests/multiplayer-presentation-fixture.tsx',
  'libs/game-puzzle-client-ts/tests/content-pack-choice-hydration.test.tsx',
  'libs/game-puzzle-client-ts/tests/slow-local-engine.tsx',
  'libs/game-puzzle-shared-ts/tests/exhausted-puzzle-activity-order.test.ts',
  'libs/game-puzzle-shared-ts/tests/puzzle-window-selection.test.ts',
  'libs/infra-server-ts/tests/restore-copy-integrity.test.ts',
  'libs/profile-harness-ts/tests/username-claim.property.test.ts',
  'libs/profile-harness-ts/tests/username-integrity.test.ts',
  'pkgs/device-capacitor-client-ts/tests/wall-capacitor-sqlite.test.ts',
  'pkgs/matchmaking-root-harness-ts/src/store.ts',
  'pkgs/matchmaking-root-harness-ts/tests/schema-drift.test.ts',
  'libs/runtime-server-ts/tests/migrate-legacy-integer-width.test.ts',
  'libs/db-server-ts/',
  'libs/infra-server-ts/scripts/restore-drill.ts',
  'libs/chess-puzzle-server-ts/src/defer-indexes.ts',
  'libs/chess-puzzle-server-ts/src/fast-path.ts',
  'libs/permissions-shared-ts/src/stored-rows.ts',
  'libs/game-puzzle-server-ts/src/catalogue-load-lock.ts',
  'libs/game-puzzle-harness-ts/src/example-app-convergence.ts',
  'libs/game-session-harness-ts/src/private-setup-observation.ts',
  'libs/app-root-server-ts/tests/scheduled-outbox-round-postgres.test.ts',
  'libs/app-root-server-ts/tests/outbox-service-targets.test.ts',
] as const;

export function isEngineSqlPath(path: string): boolean {
  const normalized = path.replaceAll('\\', '/');
  return ENGINE_PREFIXES.some((prefix) => normalized.includes(prefix));
}

export function isFixtureSqlPath(path: string): boolean {
  const normalized = path.replaceAll('\\', '/');
  if (normalized.includes('/tests/')) return true;
  if (/\.(test|stories|example)\.[cm]?[jt]sx?$/.test(normalized)) return true;
  return normalized.split('/').some((part) => part.includes('harness'));
}

export const SQL_ENGINE_PREFIXES: readonly string[] = ENGINE_PREFIXES;
