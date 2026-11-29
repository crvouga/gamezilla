import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

function lostDatabaseOwner(error: unknown): boolean {
  const seen = new Set<Error>();
  while (error instanceof Error && !seen.has(error)) {
    if ('code' in error && error.code === 'E_LEADER_LOST') return true;
    seen.add(error);
    error = error.cause;
  }
  return false;
}

/** Reconnect the saved store when its previous page exits during startup. */
export async function initializeWithOwnerHandoff<T>(
  db: SqlClient,
  initialize: () => Promise<T>,
  onHandoff: () => void
): Promise<T> {
  try {
    return await initialize();
  } catch (error) {
    if (!lostDatabaseOwner(error)) throw error;
    onHandoff();
    await db.disconnect();
    await db.connect();
    // Initialization is idempotent; individual SQL writes are never replayed.
    // A second loss is reported through the normal startup recovery screen.
    return initialize();
  }
}
