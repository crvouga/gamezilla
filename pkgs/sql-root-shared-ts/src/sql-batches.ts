import { assert } from '@pkgs/assert-root-shared-ts/singleton';

const MIN_SQL_CHUNK_SIZE = 2;
const MAX_RETRY_ATTEMPTS = 1_000_000;

export async function runSqlChunks<Item>(
  items: readonly Item[],
  chunkSize: number,
  runChunk: (chunk: readonly Item[]) => Promise<void>
): Promise<void> {
  assert.ok(
    Number.isInteger(chunkSize) && chunkSize >= MIN_SQL_CHUNK_SIZE,
    `SQL chunkSize must be an integer >= ${String(MIN_SQL_CHUNK_SIZE)}`
  );
  const chunkCount = Math.ceil(items.length / chunkSize);
  for (let index = 0; index < chunkCount; index += 1) {
    const start = index * chunkSize;
    await runChunk(items.slice(start, start + chunkSize));
  }
}

export async function querySqlChunks<Item, Row>(
  items: readonly Item[],
  chunkSize: number,
  queryChunk: (chunk: readonly Item[]) => Promise<readonly Row[]>
): Promise<Row[]> {
  assert.ok(
    Number.isInteger(chunkSize) && chunkSize >= MIN_SQL_CHUNK_SIZE,
    `SQL chunkSize must be an integer >= ${String(MIN_SQL_CHUNK_SIZE)}`
  );
  const out: Row[] = [];
  const chunkCount = Math.ceil(items.length / chunkSize);
  for (let index = 0; index < chunkCount; index += 1) {
    const start = index * chunkSize;
    out.push(...(await queryChunk(items.slice(start, start + chunkSize))));
  }
  return out;
}

export async function mapSqlPerTable<Table, Result>(
  tables: readonly Table[],
  runTable: (table: Table) => Promise<Result>
): Promise<Result[]> {
  const out: Result[] = [];
  for (const table of tables) {
    out.push(await runTable(table));
  }
  return out;
}

export type BoundedStepResult<Value> =
  | { readonly done: true; readonly value: Value }
  | { readonly done: false };

export async function retrySqlBounded<Value>(
  maxAttempts: number,
  attempt: (index: number) => Promise<BoundedStepResult<Value>>
): Promise<Value | undefined> {
  assert.ok(
    Number.isInteger(maxAttempts) &&
      maxAttempts >= 1 &&
      maxAttempts <= MAX_RETRY_ATTEMPTS,
    `maxAttempts must be an integer in [1, ${String(MAX_RETRY_ATTEMPTS)}]`
  );
  for (let i = 0; i < maxAttempts; i++) {
    const step = await attempt(i);
    if (step.done) return step.value;
  }
  return undefined;
}
