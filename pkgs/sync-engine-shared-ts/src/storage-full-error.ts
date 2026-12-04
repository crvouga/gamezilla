import { someInErrorChain } from './error-cause-chain';

export class SqliteStorageFullError extends Error {
  override readonly name = 'SqliteStorageFullError';
  constructor(message = 'SQLITE_FULL') {
    super(message);
  }
}

const STORAGE_FULL_PATTERN =
  /SQLITE_FULL|database or disk is full|quota exceeded|harness: torn transaction|harness: storage quota/i;

export function isStorageFullError(error: unknown): boolean {
  return someInErrorChain(
    error,
    (node) =>
      node instanceof SqliteStorageFullError ||
      STORAGE_FULL_PATTERN.test(
        node instanceof Error ? node.message : String(node)
      )
  );
}
