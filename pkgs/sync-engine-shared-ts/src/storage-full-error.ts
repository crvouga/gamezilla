const MAX_ERROR_CAUSE_DEPTH = 32;

export function errorCauseChain(error: unknown): readonly unknown[] {
  const chain: unknown[] = [error];
  for (let depth = 0; depth < MAX_ERROR_CAUSE_DEPTH; depth++) {
    const current = chain[chain.length - 1];
    if (!(current instanceof Error) || current.cause === undefined) break;
    chain.push(current.cause);
  }
  return chain;
}

export class SqliteStorageFullError extends Error {
  override readonly name = 'SqliteStorageFullError';
  constructor(message = 'SQLITE_FULL') {
    super(message);
  }
}

const STORAGE_FULL_MESSAGE_RE =
  /SQLITE_FULL|database or disk is full|quota exceeded|harness: torn transaction|harness: storage quota/i;

export function isStorageFullError(error: unknown): boolean {
  return errorCauseChain(error).some(
    (link) =>
      link instanceof SqliteStorageFullError ||
      STORAGE_FULL_MESSAGE_RE.test(linkMessage(link))
  );
}

function linkMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
