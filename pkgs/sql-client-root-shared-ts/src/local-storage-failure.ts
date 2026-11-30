export type LocalStorageFailureKind = 'statement' | 'storage' | 'unknown';

const STORAGE_FAILURE =
  /SQLITE_(?:CORRUPT|NOTADB|IOERR|FULL|CANTOPEN|READONLY|NOMEM|PROTOCOL|BUSY|LOCKED|INTERNAL|NOLFS|EMPTY|FORMAT)|disk image is malformed|file is not a database|disk I\/O error|database or disk is full|unable to open database|readonly database|database is locked|database is closed|NoModificationAllowedError|NotReadableError|QuotaExceededError|E_LEADER_LOST|LeaderLostError|E_NOT_CONNECTED|E_TIMEOUT|E_TX_TIMEOUT|E_TX_ABORTED|RpcTimeoutError|did not become ready/iu;

const STATEMENT_FAILURE =
  /SQLITE_(?:CONSTRAINT|ERROR|MISMATCH|RANGE|MISUSE|AUTH|TOOBIG)|constraint failed|syntax error|no such (?:table|column|function|index|savepoint)|datatype mismatch|no tables specified|incomplete input|already exists|has no column named|too many SQL variables/iu;

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return String(value);
  } catch {
    return '';
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    try {
      const code = (error as Error & { code?: unknown }).code;
      return `${textOf(error.name)} ${typeof code === 'string' ? code : ''} ${textOf(error.message)}`;
    } catch {
      return '';
    }
  }
  return textOf(error);
}

export function classifyLocalStorageFailure(
  error: unknown
): LocalStorageFailureKind {
  const text = describe(error);
  if (STORAGE_FAILURE.test(text)) return 'storage';
  if (STATEMENT_FAILURE.test(text)) return 'statement';
  return 'unknown';
}
