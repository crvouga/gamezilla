// @io-wall-ok timers
import { Database } from 'bun:sqlite';
import { stackManifestPath } from './stack-manifest';

const SLEEP_MS = 100;

function busy(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'SQLITE_BUSY'
  );
}

const MAX_LOCK_ATTEMPTS = 1_000_000;

function tryBeginExclusive(db: Database): boolean {
  try {
    db.run('BEGIN EXCLUSIVE');
    return true;
  } catch (error) {
    if (!busy(error)) {
      db.close();
      throw error;
    }
    return false;
  }
}

export async function holdStackLock(
  name: string,
  maxWaitMs: number
): Promise<() => void> {
  const manifest = stackManifestPath();
  if (manifest === null) return () => undefined;
  const path = `${manifest}.${name}.lock.sqlite`;
  const db = new Database(path, { create: true });
  db.run('PRAGMA busy_timeout=0');
  const lastAttempt = Math.ceil(maxWaitMs / SLEEP_MS);
  for (let attempt = 0; attempt < MAX_LOCK_ATTEMPTS; attempt++) {
    if (tryBeginExclusive(db)) return releaser(db);
    if (attempt >= lastAttempt) break;
    await new Promise<void>((resolve) => setTimeout(resolve, SLEEP_MS));
  }
  db.close();
  throw new Error(
    `waited ${String(maxWaitMs)}ms for another run to release ${name}`
  );
}

function releaser(db: Database): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    db.close();
  };
}
