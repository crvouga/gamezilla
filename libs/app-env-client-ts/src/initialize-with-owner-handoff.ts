import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

/** Reconnect the saved store when its previous page exits during startup. */
export async function initializeWithOwnerHandoff<T>(
  db: SqlClient,
  initialize: () => Promise<T>,
  onHandoff: () => void
): Promise<T> {
  try {
    return await initialize();
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !('code' in error) ||
      error.code !== 'E_LEADER_LOST'
    )
      throw error;
    onHandoff();
    await db.disconnect();
    await db.connect();
    // Initialization is idempotent; individual SQL writes are never replayed.
    // A second loss is reported through the normal startup recovery screen.
    return initialize();
  }
}
