import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import {
  STORAGE_FAULTS,
  type StorageFaultName,
} from '@pkgs/sql-client-root-shared-ts/storage-faults';

export const harnessLogger = createLogger({
  name: 'sql-client-contract-harness',
  now: () => 0,
});

export function isPostgresSqlClient(
  client: SqlClient
): client is PostgresSqlClient {
  return 'dbScope' in client && client.dbScope !== undefined;
}

export type Disconnectable = { disconnect(): Promise<unknown> };

export async function disconnectAll(clients: Disconnectable[]): Promise<void> {
  for (const client of clients.splice(0).reverse()) {
    await client.disconnect();
  }
}

export async function disconnectQuietly(
  client: Disconnectable,
  label: string
): Promise<void> {
  try {
    await client.disconnect();
  } catch (error: unknown) {
    harnessLogger.warn(`${label}: disconnect failed`, { error: String(error) });
  }
}

function isStorageFaultName(name: string): name is StorageFaultName {
  return name in STORAGE_FAULTS;
}

export function storageFaultNames(): StorageFaultName[] {
  return Object.keys(STORAGE_FAULTS).filter(isStorageFaultName);
}
