import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import { CLIENT_CONFIG_TABLES } from '@libs/app-config-shared-ts/tables';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { PermissionPolicy } from '@pkgs/permissions-shared-ts/policy';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { bulk, raw } from '@pkgs/sql-root-shared-ts/sql';
import {
  mapSqlPerTable,
  runSqlChunks,
} from '@pkgs/sql-root-shared-ts/sql-batches';
import type { MutationEnv } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { CaseInput, Person } from './people';
import {
  DEVICE_ID,
  identityFor,
  membershipRowsFor,
  paymentsOfferedOf,
  personOf,
} from './people';
import type { AppLimit, AppPolicyKey } from './permission-catalog';
import { PERMISSIONS_TABLES } from './tables';

export type AppPolicy = PermissionPolicy<AppPolicyKey, AppLimit>;

const SEEDED_AT = '2026-01-01T00:00:00.000Z';

export function uniqueTables(tables: readonly TableDef[]): readonly TableDef[] {
  const byName = new Map<string, TableDef>();
  for (const table of [
    ...PERMISSIONS_TABLES,
    ...CLIENT_CONFIG_TABLES,
    ...tables,
  ]) {
    byName.set(table.name, table);
  }
  return [...byName.values()];
}

export async function openConformanceDb(
  tables: readonly TableDef[]
): Promise<SqlClient> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(db, registerTables(uniqueTables(tables)));
  return db;
}

async function insertConfig(
  db: SqlClient,
  row: { readonly id: string; readonly value: unknown }
): Promise<void> {
  await db.run(sql`
    INSERT INTO client_config (id, value, created_at, updated_at, deleted_at)
    VALUES (${row.id}, ${JSON.stringify(row.value)}, ${SEEDED_AT},
      ${SEEDED_AT}, ${null})
  `);
}

async function insertMemberships(
  db: SqlClient,
  args: { readonly person: Person; readonly nowMs: number }
): Promise<void> {
  const accountId = identityFor(args.person).accountId;
  const rows = membershipRowsFor(args.person, args.nowMs);
  const values = rows.map((row, index) => [
    `membership-${String(index)}`,
    accountId,
    'conformance',
    `subscription-${String(index)}`,
    'subscription_monthly',
    row.status,
    row.current_period_end,
    row.cancel_at_period_end,
    SEEDED_AT,
    SEEDED_AT,
    null,
  ]);
  await runSqlChunks(values, 50, async (chunk) => {
    await db.run(sql`
      INSERT INTO billing_subscriptions (
        id, account_id, provider, provider_subscription_id, price_key,
        status, current_period_end, cancel_at_period_end,
        created_at, updated_at, deleted_at
      ) VALUES ${bulk(chunk)}
    `);
  });
}

export async function seedAccess(
  db: SqlClient,
  args: {
    readonly input: CaseInput;
    readonly nowMs: number;
    readonly policy?: AppPolicy | undefined;
  }
): Promise<void> {
  await insertConfig(db, {
    id: ClientConfigKey.billingEnabled,
    value: paymentsOfferedOf(args.input),
  });
  if (args.policy !== undefined) {
    await insertConfig(db, {
      id: ClientConfigKey.permissionPolicy,
      value: args.policy,
    });
  }
  await insertMemberships(db, {
    person: personOf(args.input),
    nowMs: args.nowMs,
  });
}

function conformanceIdMinter(): () => string {
  let minted = 0;
  return () => `conformance-id-${String(++minted)}`;
}

const mintConformanceId = conformanceIdMinter();

export function mutationEnvFor(person: Person, nowMs: number): MutationEnv {
  const identity = identityFor(person);
  return {
    ...identity,
    deviceId: DEVICE_ID,
    now: () => new Date(nowMs),
    serverNow: () => new Date(nowMs),
    createId: mintConformanceId,
    contentRules: shippedModerationRules().at(nowMs),
  };
}

export async function storedRows(
  db: SqlClient,
  tables: readonly TableDef[]
): Promise<string> {
  const out: Record<string, unknown> = {};
  const entries = await mapSqlPerTable(
    uniqueTables(tables),
    async ({ name }) =>
      [
        name,
        await db.query(
          sql<
            Record<string, unknown>
          >`SELECT * FROM ${raw(`"${name}"`)} ORDER BY id`
        ),
      ] as const
  );
  for (const [name, rows] of entries) out[name] = rows;
  return JSON.stringify(out);
}
