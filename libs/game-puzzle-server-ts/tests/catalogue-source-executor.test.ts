import { expect, test } from 'bun:test';
import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import { scanCsvRecords } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-csv-scan';
import type { SavedCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import {
  catalogueSourcePartKey,
  savedCatalogueSourceKey,
  savedCatalogueSourceSchema,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { uploadCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import {
  catalogueSourceRunner,
  type SliceOptions,
  uploadCatalogueSourceExecutor,
} from '@libs/game-puzzle-server-ts/catalogue-source-executor';
import { permissionPolicyForAdmins } from '@libs/permissions-shared-ts/permission-policy';
import { readUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { treeDigestOfBytes } from '@pkgs/sync-engine-results-shared-ts/blob-bytes';
import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type {
  ExecuteCtx,
  ReadOnlyDb,
  StepEffect,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ComposeCtx } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { OperationFault } from '@pkgs/sync-engine-server-ts/operation-errors';
import { parseStandardSchema } from '@pkgs/sync-engine-shared-ts/standard-schema';
import {
  PILE_HEADER,
  PILE_OFFER,
  pileCsv,
  pileSource,
} from './pile-catalogue-game';

const offers = [PILE_OFFER];
const SECOND = 1000;
const ATTEMPT_LIMIT_MS = 25 * SECOND;

class TimedObjects extends ObjectStoreImplInMemory {
  now = Date.UTC(2026, 9, 14);
  putCostMs = 0;
  failAfterPuts: number | null = null;

  override async put(
    key: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<void> {
    if (this.failAfterPuts !== null) {
      if (this.failAfterPuts === 0) {
        this.failAfterPuts = null;
        throw new Error('object store write failed');
      }
      this.failAfterPuts -= 1;
    }
    this.now += this.putCostMs;
    await super.put(key, bytes, contentType);
  }
}

type Job = {
  readonly objects: TimedObjects;
  readonly steps: Map<string, unknown>;
  readonly ran: string[];
  readonly reads: { count: number; longest: number };
  readonly run: () => Promise<{
    readonly saved: SavedCatalogueSource;
    readonly attempts: readonly number[];
  }>;
  readonly ctx: ExecuteCtx;
  readonly attemptOnce: () => Promise<SavedCatalogueSource>;
};

function refOf(bytes: Uint8Array): BlobRef {
  return {
    id: 'blob-1',
    size: bytes.byteLength,
    contentType: 'text/csv',
    sha256: treeDigestOfBytes(bytes),
  };
}

type Recorder = {
  readonly objects: TimedObjects;
  readonly steps: Map<string, unknown>;
  readonly ran: string[];
  readonly reads: { count: number; longest: number };
};

function operationOf(recorder: Recorder): ExecuteCtx['operation'] {
  const { steps, ran } = recorder;
  return {
    id: 'operation-1',
    attempt: 1,
    idempotencyKey: 'operation-1',
    step: async <T>(key: string, effect: StepEffect<T>): Promise<T> => {
      if (steps.has(key)) {
        const remembered = await parseStandardSchema(
          effect.result,
          steps.get(key)
        );
        if (!remembered.ok) throw new Error(`step ${key} was not remembered`);
        return remembered.value;
      }
      ran.push(key);
      const value = await effect.run(`operation-1:${key}`);
      steps.set(key, value);
      return value;
    },
  };
}

function blobsOf(
  bytes: Uint8Array,
  reads: Recorder['reads']
): ExecuteCtx['blobs'] {
  return {
    open: async () => new ReadableStream<Uint8Array>(),
    bytes: async (_ref, range) => {
      reads.count += 1;
      const at = range ?? { offset: 0, length: bytes.byteLength };
      reads.longest = Math.max(reads.longest, at.length);
      return bytes.slice(at.offset, at.offset + at.length);
    },
  };
}

function executeCtxOf(recorder: Recorder, bytes: Uint8Array): ExecuteCtx {
  return {
    db: accessDb([]),
    env: { ...env('operator'), now: () => new Date(recorder.objects.now) },
    sql: SqlClientImplMockingbirdSqlite.open(),
    blobs: blobsOf(bytes, recorder.reads),
    operation: operationOf(recorder),
  };
}

async function savedOutcome(
  attempt: Promise<unknown>
): Promise<SavedCatalogueSource> {
  return savedCatalogueSourceSchema.parse(await attempt);
}

async function untilFinished(
  recorder: Recorder,
  attemptOnce: () => Promise<SavedCatalogueSource>
) {
  const attempts: number[] = [];
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const startedAt = recorder.objects.now;
    try {
      const saved = await attemptOnce();
      attempts.push(recorder.objects.now - startedAt);
      return { saved, attempts };
    } catch (error) {
      attempts.push(recorder.objects.now - startedAt);
      if (!(error instanceof OperationFault)) throw error;
      if (error.failure.kind !== 'continue') throw error;
    }
  }
  throw new Error('the operation never finished');
}

function job(bytes: Uint8Array, options: SliceOptions = {}): Job {
  const recorder: Recorder = {
    objects: new TimedObjects(),
    steps: new Map<string, unknown>(),
    ran: [],
    reads: { count: 0, longest: 0 },
  };
  const executor = uploadCatalogueSourceExecutor(
    offers,
    () => recorder.objects,
    options
  );
  const ctx = executeCtxOf(recorder, bytes);
  const args = {
    key: pileSource.key,
    filename: 'pile.csv',
    file: refOf(bytes),
  };
  const attemptOnce = () => savedOutcome(executor.execute(ctx, args));
  return {
    ...recorder,
    ctx,
    attemptOnce,
    run: () => untilFinished(recorder, attemptOnce),
  };
}

function csvOf(rows: readonly string[]): Uint8Array {
  return new TextEncoder().encode(pileCsv(...rows));
}

function simpleRows(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) =>
      `p${String(index)},pile:7:black,take1,${String(1000 + (index % 900))},`
  );
}

async function savedRows(
  job: Job,
  saved: SavedCatalogueSource
): Promise<{ readonly header: string[]; readonly rows: string[] }> {
  const header = new Set<string>();
  const rows: string[] = [];
  for (let part = 0; part < saved.chunks; part += 1) {
    const text = await readUtf8(
      job.objects,
      catalogueSourcePartKey(pileSource.key, saved.id, part)
    );
    const scan = scanCsvRecords(new TextEncoder().encode(text ?? ''), {
      limit: Number.POSITIVE_INFINITY,
      final: true,
    });
    header.add(scan.records[0] ?? '');
    rows.push(...scan.records.slice(1));
  }
  return { header: [...header], rows };
}

const env = (actorId: string) => ({
  actorId,
  deviceId: 'device',
  accountId: actorId,
  isAnon: false,
  now: () => new Date('2026-10-14T12:00:00Z'),
});

const QUERY_CTX: ComposeCtx = {
  db: { query: async () => [] },
  env: env('manager'),
  external: {
    read: async (_options, load) => ({
      value: await load(),
      asOfMs: 0,
      origin: 'provider',
    }),
    invalidate: () => undefined,
  },
};

function accessDb(admins: readonly string[]): ReadOnlyDb {
  const policy = JSON.stringify(permissionPolicyForAdmins(admins));
  function query<T extends Record<string, unknown>>(
    statement: Sql<T>
  ): Promise<T[]>;
  async function query(
    statement: Sql<Record<string, unknown>>
  ): Promise<Record<string, unknown>[]> {
    return statement.sql.includes('client_config')
      ? [
          {
            id: ClientConfigKey.permissionPolicy,
            value: policy,
            deleted_at: null,
          },
        ]
      : [];
  }
  return { query };
}

test('only a puzzle manager may upload a source', async () => {
  const executor = uploadCatalogueSourceExecutor(
    offers,
    () => new ObjectStoreImplInMemory()
  );
  const args = {
    key: pileSource.key,
    filename: 'a.csv',
    file: refOf(new Uint8Array(1)),
  };
  await expect(
    executor.authorize?.(
      { db: accessDb(['manager']), env: env('stranger') },
      args
    )
  ).rejects.toThrow('Permission denied');
  await expect(
    executor.authorize?.(
      { db: accessDb(['manager']), env: env('manager') },
      args
    )
  ).resolves.toBeUndefined();
});

test('a small CSV is saved in one attempt, saved once, and read back by the query runner', async () => {
  const run = job(csvOf(simpleRows(300)));
  const { saved, attempts } = await run.run();
  expect(attempts).toHaveLength(1);
  expect(saved).toEqual({ id: 'operation-1', filename: 'pile.csv', chunks: 2 });
  const again = await run.attemptOnce();
  expect(again).toEqual(saved);
  expect(await run.objects.head(savedCatalogueSourceKey(pileSource.key))).toBe(
    true
  );
  const runner = catalogueSourceRunner(offers, () => run.objects);
  expect(await runner.compose(QUERY_CTX, { key: pileSource.key })).toEqual(
    saved
  );
  expect(await runner.compose(QUERY_CTX, { key: 'unknown' })).toBeNull();
});

test('a large file is processed in bounded slices across several attempts and equals the single pass', async () => {
  const rows = simpleRows(120_000);
  const bytes = csvOf(rows);
  const sliced = job(bytes, { sliceBytes: 64 * 1024 });
  sliced.objects.putCostMs = 400;
  const result = await sliced.run();
  expect(result.attempts.length).toBeGreaterThan(5);
  expect(Math.max(...result.attempts)).toBeLessThanOrEqual(ATTEMPT_LIMIT_MS);
  expect(sliced.ran).toEqual(
    Array.from(
      { length: sliced.ran.length },
      (_, slice) => `slice:${String(slice)}`
    )
  );
  expect(sliced.ran.length).toBeGreaterThan(40);
  expect(sliced.reads.longest).toBeLessThan(2 * 1024 * 1024);
  const single = job(bytes, { sliceBytes: bytes.byteLength + 1 });
  const reference = await single.run();
  expect(reference.attempts).toHaveLength(1);
  expect(single.ran).toEqual(['slice:0']);
  const flat = await savedRows(sliced, result.saved);
  const flatReference = await savedRows(single, reference.saved);
  expect(flat.header).toEqual([PILE_HEADER]);
  expect(flat).toEqual(flatReference);
  expect(flat.rows).toEqual(rows);
});

test('a slow store never lets one attempt exceed the worker budget and one slice always makes progress', async () => {
  const run = job(csvOf(simpleRows(20_000)), { sliceBytes: 32 * 1024 });
  run.objects.putCostMs = 1500;
  const result = await run.run();
  expect(result.attempts.length).toBeGreaterThan(3);
  expect(Math.max(...result.attempts)).toBeLessThanOrEqual(ATTEMPT_LIMIT_MS);
  expect(Math.min(...result.attempts.slice(0, -1))).toBeGreaterThan(0);
  expect((await savedRows(run, result.saved)).rows).toHaveLength(20_000);
});

test('a crash between slices resumes at the checkpoint and finished slices are never redone', async () => {
  const rows = simpleRows(5_000);
  const run = job(csvOf(rows), { sliceBytes: 16 * 1024 });
  run.objects.failAfterPuts = 7;
  await expect(run.attemptOnce()).rejects.toThrow('object store write failed');
  const finished = [...run.steps.keys()];
  expect(finished.length).toBeGreaterThan(1);
  const { saved } = await run.run();
  expect(new Set(run.ran).size).toBe(run.ran.length - 1);
  expect(run.ran.slice(0, finished.length + 1)).toEqual([
    ...finished,
    `slice:${String(finished.length)}`,
  ]);
  expect(run.ran.filter((key) => finished.includes(key))).toEqual(finished);
  const reference = job(csvOf(rows), { sliceBytes: 1024 * 1024 });
  const expected = await reference.run();
  expect(await savedRows(run, saved)).toEqual(
    await savedRows(reference, expected.saved)
  );
});

test('quoted newlines that span slice boundaries stay inside one record', async () => {
  const rows = Array.from(
    { length: 400 },
    (_, index) => `q${String(index)},pile:7:black,"take1\ntake2\n\ntake3",1200,`
  );
  const run = job(csvOf(rows), { sliceBytes: 37, rowsPerPart: 7 });
  const { saved } = await run.run();
  expect(run.ran.length).toBeGreaterThan(100);
  const flat = await savedRows(run, saved);
  expect(flat.rows).toEqual(rows);
});

test('carriage returns, a byte order mark and non-ASCII text are preserved', async () => {
  const body = [
    'é1,pile:7:black,take1,1200,',
    '日本2,pile:7:black,take1,1300,',
  ];
  const text = `﻿${PILE_HEADER}\r\n${body.join('\r\n')}\r\n`;
  const run = job(new TextEncoder().encode(text), { sliceBytes: 20 });
  const { saved } = await run.run();
  expect(await savedRows(run, saved)).toEqual({
    header: [PILE_HEADER],
    rows: body,
  });
});

test('a file with the wrong header is refused with its reason and leaves nothing saved', async () => {
  const run = job(new TextEncoder().encode('id,fen\na,b\n'));
  await expect(run.run()).rejects.toMatchObject({
    message: 'Choose a pile file CSV with its original header.',
    failure: { kind: 'rejected', code: 'PUZZLE_SOURCE_INVALID' },
  });
  expect(await run.objects.listKeys('')).toEqual([]);
});

test('a CSV that turns invalid after earlier slices were written is refused and every part is removed', async () => {
  const bytes = new TextEncoder().encode(
    `${pileCsv(...simpleRows(2_000))}bad,"never closed,1,\n`
  );
  const run = job(bytes, { sliceBytes: 8 * 1024 });
  await expect(run.run()).rejects.toMatchObject({
    failure: { kind: 'rejected', code: 'PUZZLE_SOURCE_INVALID' },
  });
  expect(run.ran.length).toBeGreaterThan(2);
  expect(await run.objects.listKeys('')).toEqual([]);
});

test('an empty file, a header with no rows and an oversized record are each refused', async () => {
  for (const [text, message] of [
    ['\n\n', 'The selected CSV is empty.'],
    [`${PILE_HEADER}\n`, 'The CSV has a header but no puzzles.'],
    [
      `${pileCsv('a,pile:7:black,take1,1,')}${'x'.repeat(70_000)}\n`,
      'The CSV contains an oversized record.',
    ],
  ] as const) {
    const run = job(new TextEncoder().encode(text), { sliceBytes: 1024 });
    await expect(run.run()).rejects.toMatchObject({ message });
    expect(await run.objects.listKeys('')).toEqual([]);
  }
});

test('an unknown source key is refused', async () => {
  const run = job(new Uint8Array(1));
  const executor = uploadCatalogueSourceExecutor(offers, () => run.objects);
  await expect(
    executor.execute(run.ctx, {
      key: 'nobody',
      filename: 'a.csv',
      file: refOf(new Uint8Array(1)),
    })
  ).rejects.toMatchObject({ failure: { code: 'PUZZLE_SOURCE_UNKNOWN' } });
});

test('the contract accepts only plain CSV: a compressed file is not a valid argument', async () => {
  const bytes = new Uint8Array(10);
  const base = { key: pileSource.key, filename: 'a.csv.zst' };
  const csv = await parseStandardSchema(uploadCatalogueSource.args, {
    ...base,
    file: refOf(bytes),
  });
  expect(csv.ok).toBe(true);
  const zstd = await parseStandardSchema(uploadCatalogueSource.args, {
    ...base,
    file: { ...refOf(bytes), contentType: 'application/zstd' },
  });
  expect(zstd.ok).toBe(false);
});
