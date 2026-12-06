import { RecoverAccountData } from '@libs/account-privacy-server-ts/recover-account-data';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { readUtf8, writeUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Value } from '@pkgs/sql-root-shared-ts/sql';
import sql, { ident, join } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

type RecoveryCopy = Readonly<Record<string, readonly Record<string, Value>[]>>;
const JOURNALS = new Set([
  'profile_account_privacy',
  'profile_deletion_receipts',
  'profile_legal_preservations',
  'billing_payment_evidence',
  'billing_account_closures',
]);
export class AppRecovery {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: {
      readonly rooms: RoomServicePort;
      readonly clock: Clock;
      readonly createId: CreateId;
      readonly objectStore: ObjectStore;
    }
  ) {}
  async save(key: string): Promise<void> {
    const tables = APP.tableNames.filter((table) => !JOURNALS.has(table));
    const entries = await mapSqlPerTable(
      tables,
      async (table) =>
        [
          table,
          await this.db.query(
            sql<Record<string, Value>>`SELECT * FROM ${ident(table)}`
          ),
        ] as const
    );
    const copy: Record<string, readonly Record<string, Value>[]> =
      Object.fromEntries(entries);
    await writeUtf8(
      this.ports.objectStore,
      `recovery/${key}.json`,
      JSON.stringify(copy),
      'application/json'
    );
  }
  async recover(key: string): Promise<void> {
    const text = await readUtf8(this.ports.objectStore, `recovery/${key}.json`);
    if (text === null) throw new Error('Recovery copy is unavailable');
    const copy: unknown = JSON.parse(text);
    if (!isRecoveryCopy(copy)) throw new Error('Recovery copy is malformed');
    const protection = new RecoverAccountData(this.db, {
      ...this.ports,
      contributions: APP.accountPrivacy,
    });
    await protection.execute(async (tx) => {
      for (const table of APP.tableNames) {
        if (JOURNALS.has(table)) continue;
        for (const row of copy[table] ?? []) await restoreRow(tx, table, row);
      }
    });
  }
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecoveryCopy(value: unknown): value is RecoveryCopy {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (rows) => Array.isArray(rows) && rows.every(isRecord)
    )
  );
}

async function restoreRow(
  tx: SqlTx,
  table: string,
  row: Record<string, Value>
): Promise<void> {
  const columns = Object.keys(row);
  if (!columns.includes('id')) throw new Error('Recovery row has no identity');
  const updates = columns
    .filter((column) => column !== 'id')
    .map((column) => sql`${ident(column)} = excluded.${ident(column)}`);
  await tx.run(
    sql`INSERT INTO ${ident(table)} (${join(columns.map(ident))}) VALUES (${join(columns.map((column) => row[column]))}) ON CONFLICT (id) DO UPDATE SET ${join(updates)}`
  );
}
