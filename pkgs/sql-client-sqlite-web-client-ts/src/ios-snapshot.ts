const OPEN_TX = new Set(['BEGIN', 'SAVEPOINT']);
const CLOSE_TX = new Set(['COMMIT', 'END', 'RELEASE']);
const READ_SQL = new Set(['SELECT', 'EXPLAIN']);

export type SnapshotStep = {
  readonly depth: number;
  readonly store: boolean;
};

function firstWord(sql: string): string {
  const match = /^\s*([A-Za-z]+)/.exec(sql);
  const word = match?.[1];
  return word === undefined ? '' : word.toUpperCase();
}

function fullRollback(sql: string, word: string): boolean {
  return word === 'ROLLBACK' && !sql.toUpperCase().includes(' TO ');
}

function followingDepth(sql: string, word: string, depth: number): number {
  if (OPEN_TX.has(word)) return depth + 1;
  if (CLOSE_TX.has(word)) return depth > 0 ? depth - 1 : 0;
  if (fullRollback(sql, word)) return 0;
  return depth;
}

function storesSnapshot(
  sql: string,
  word: string,
  before: number,
  after: number
): boolean {
  if (CLOSE_TX.has(word)) return before > 0 && after === 0;
  if (OPEN_TX.has(word) || word === 'ROLLBACK' || READ_SQL.has(word)) {
    return false;
  }
  if (word === 'PRAGMA') return before === 0 && sql.includes('=');
  return before === 0 && word.length > 0;
}

export function snapshotStep(sql: string, depth: number): SnapshotStep {
  const word = firstWord(sql);
  const next = followingDepth(sql, word, depth);
  return { depth: next, store: storesSnapshot(sql, word, depth, next) };
}
