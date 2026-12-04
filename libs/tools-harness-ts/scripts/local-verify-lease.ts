// @io-wall-ok filesystem process
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';
import type { VerifyLease } from './local-verify-queue';

export function localVerifyLeasePath(home: string = homedir()): string {
  return join(home, '.cache', NAMESPACE, 'local-verify.sqlite');
}

function isSqliteBusy(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'SQLITE_BUSY'
  );
}

export function openLocalVerifyLease(path: string): VerifyLease {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true });
  db.run('PRAGMA busy_timeout=0');
  return {
    tryAcquire() {
      try {
        db.run('BEGIN EXCLUSIVE');
        return true;
      } catch (error) {
        if (isSqliteBusy(error)) return false;
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}
