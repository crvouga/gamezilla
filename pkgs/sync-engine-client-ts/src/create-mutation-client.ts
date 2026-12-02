import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { serializeTraceContext } from '@pkgs/observability-root-shared-ts/correlation';
import { observeSync } from '@pkgs/observability-root-shared-ts/span';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { canonicalJson } from '@pkgs/sync-engine-shared-ts/canonical';
import {
  isMutationError,
  mutationErrorToFailure,
} from '@pkgs/sync-engine-shared-ts/failures';
import {
  mutationCorrelationIdentity,
  mutationOriginTraceparent,
} from '@pkgs/sync-engine-shared-ts/interaction-correlation';
import type {
  MutateResult,
  Mutation,
  MutationEnv,
  MutationError,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  parseStandardSchema,
  schemaIssuesToFailures,
} from '@pkgs/sync-engine-shared-ts/standard-schema';
import { isStorageFullError } from '@pkgs/sync-engine-shared-ts/storage-full-error';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { assertUuid } from '@pkgs/uuid-shared-ts/uuid';
import { createUuidV7 } from '@pkgs/uuid-shared-ts/uuid-v7';
import type { MutationVerdict } from './mutation-status';
import { OFFLINE_REFUSAL } from './online-only-refusal';
import { recordOptimisticOwnRows } from './optimistic-own-rows';
import {
  storeLocalRefusal,
  storeMutationChoice,
} from './store-mutation-choice';

const WRITE_CAPTURE = deferredModule(
  () => import('@pkgs/sync-engine-shared-ts/wrap-mutation-db')
);

export type MutationClientIds = {
  readonly clientId: string;
};

export type MutationConnectivity = {
  readonly isOnline: () => boolean;
};

export type MutationClient = {
  readonly query: SqlClient['query'];
  readonly mutate: <A>(m: Mutation<A>, args: A) => Promise<MutateResult>;
  readonly drain: () => Promise<void>;
};

export type CreateMutationClientOptions = {
  readonly db: SqlClient;
  readonly registry: MutationRegistry;
  readonly env: MutationEnv;
  readonly ids: MutationClientIds;
  readonly connectivity: MutationConnectivity;
  readonly onQueued?: (info: {
    readonly mutation: Mutation<unknown>;
    readonly args: unknown;
    readonly capture: WriteCaptureSnapshot;
  }) => void;
  readonly createId: CreateId;
  readonly awaitVerdict?: (mutationId: string) => Promise<MutationVerdict>;
};

async function withServerVerdict<A>(
  m: Mutation<A>,
  local: MutateResult,
  awaitVerdict: CreateMutationClientOptions['awaitVerdict']
): Promise<MutateResult> {
  if (!local.ok || m.pendingUx !== 'pending' || awaitVerdict === undefined) {
    return local;
  }
  const verdict = await awaitVerdict(local.mutationId);
  if (verdict.status !== 'rejected') return local;
  return {
    ok: false,
    failures: [
      {
        rule: m.name,
        code: verdict.code,
        message: verdict.message,
        ...(verdict.meta === undefined ? {} : { meta: verdict.meta }),
      },
    ],
  };
}

async function nextMutationSeq(tx: SqlClient): Promise<number> {
  const rows = await tx.query(sql<{ next: number | null }>`
    SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM sync_engine_mutations
  `);
  const next = Number(rows[0]?.next ?? 1);
  assert.integer(next, 'sync_engine_mutations seq must be an integer');
  assert.ok(next > 0, 'sync_engine_mutations seq must be positive', {
    table: 'sync_engine_mutations',
    next,
  });
  return next;
}

async function nextUniqueMutationId(
  tx: SqlClient,
  createId: CreateId,
  nowMs: number
): Promise<string> {
  const seen = new Set<string>();
  for (let attempt = 0; attempt < 4096; attempt += 1) {
    const mutationId = createUuidV7(nowMs, createId());
    assertUuid(mutationId, 'sync_engine_mutations id must be a UUID');
    if (seen.has(mutationId)) {
      assert.fail('sync_engine createId returned a duplicate', {
        table: 'sync_engine_mutations',
        mutationId,
        attempt,
      });
    }
    seen.add(mutationId);
    const existing = await tx.query(sql<{ id: string }>`
      SELECT id FROM sync_engine_mutations WHERE id = ${mutationId} LIMIT 1
    `);
    if (existing.length === 0) return mutationId;
  }
  assert.fail('sync_engine mutation ID allocator produced collisions', {
    table: 'sync_engine_mutations',
    attempts: 4096,
    uniqueGenerated: seen.size,
  });
}

function isMutationQueueUniqueError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /unique constraint failed:\s*sync_engine_mutations(?:\.id)?/i.test(
    message
  );
}

function assertNoInternalTableError(
  error: unknown,
  mutation: string,
  clientId: string
): void {
  const message = error instanceof Error ? error.message : String(error);
  if (
    !/sync_engine_[a-z0-9_]+|unique constraint failed: sync_engine/i.test(
      message
    )
  )
    return;
  assert.fail('sync-engine internal table operation failed', {
    table: 'sync_engine_mutations',
    mutation,
    clientId,
    error: message,
  });
}

type QueueMutationArgs<A> = {
  readonly db: SqlClient;
  readonly mutation: Mutation<A>;
  readonly value: A;
  readonly env: MutationEnv;
  readonly clientId: string;
  readonly createId: CreateId;
  readonly originTraceparent: string | null;
  readonly originSessionId: string | null;
  readonly originBuildSha: string | null;
};

async function recordLocalMutationRefusal<A>(
  args: QueueMutationArgs<A>,
  error: MutationError
): Promise<void> {
  await args.db.transaction(async (tx) => {
    const createdAt = args.env.now().toISOString();
    const id = await nextUniqueMutationId(
      tx,
      args.createId,
      args.env.now().getTime()
    );
    const seq = await nextMutationSeq(tx);
    await storeLocalRefusal(
      tx,
      {
        id,
        name: args.mutation.name,
        args: args.value,
        clientId: args.clientId,
        seq,
        originTraceparent: args.originTraceparent,
        originSessionId: args.originSessionId,
        originBuildSha: args.originBuildSha,
        createdAt,
        deletedAt: createdAt,
        optimisticWrites: false,
      },
      error
    );
  });
}

async function queueMutation<A>(args: QueueMutationArgs<A>): Promise<{
  readonly mutationId: string;
  readonly capture: WriteCaptureSnapshot;
}> {
  const { wrapMutationDb } = await WRITE_CAPTURE.load();
  let mutationId = '';
  let capture: WriteCaptureSnapshot = { tables: [], ids: {}, images: {} };
  let queued = false;
  for (let attempt = 0; attempt < 8 && !queued; attempt += 1) {
    try {
      await args.db.transaction(async (txc) => {
        mutationId = await nextUniqueMutationId(
          txc,
          args.createId,
          args.env.now().getTime()
        );
        const seq = await nextMutationSeq(txc);
        const createdAt = args.env.now().toISOString();
        const wrapped = wrapMutationDb(txc, args.env);
        await args.mutation.run({ tx: wrapped.tx, env: args.env }, args.value);
        capture = wrapped.getCapture();
        await storeMutationChoice(txc, {
          id: mutationId,
          name: args.mutation.name,
          args: args.value,
          clientId: args.clientId,
          seq,
          originTraceparent: args.originTraceparent,
          originSessionId: args.originSessionId,
          originBuildSha: args.originBuildSha,
          createdAt,
          deletedAt: null,
          optimisticWrites: capture.tables.length > 0,
        });
        await recordOptimisticOwnRows(txc, mutationId, capture, createdAt);
      });
      queued = true;
    } catch (e) {
      if (args.mutation.pendingUx === 'local' && isMutationError(e)) {
        await recordLocalMutationRefusal(args, e);
        throw e;
      }
      if (!isMutationQueueUniqueError(e) || attempt === 7) throw e;
    }
  }
  assert.ok(queued, 'sync_engine_mutations row must be queued');
  return { mutationId, capture };
}

function mutateCaughtResult(
  error: unknown,
  mutationName: string
): MutateResult | null {
  if (isMutationError(error)) {
    return {
      ok: false,
      failures: [mutationErrorToFailure(error, mutationName)],
    };
  }
  if (isStorageFullError(error)) {
    return {
      ok: false,
      failures: [
        {
          rule: mutationName,
          code: 'STORAGE_FULL',
          message: 'Device storage is full.',
        },
      ],
    };
  }
  return null;
}

function snapshotMutationEnv(env: MutationEnv): MutationEnv {
  const snapshot: MutationEnv = {
    actorId: env.actorId,
    deviceId: env.deviceId,
    accountId: env.accountId,
    isAnon: env.isAnon,
    now: env.now,
    createId: env.createId,
    ...(env.turnGames === undefined ? {} : { turnGames: env.turnGames }),
    ...(env.contentRules === undefined
      ? {}
      : { contentRules: env.contentRules }),
  };
  if (env.serverNow === undefined) {
    return snapshot;
  }
  return { ...snapshot, serverNow: env.serverNow };
}

type MutateContext<A> = {
  readonly options: CreateMutationClientOptions;
  readonly mutation: Mutation<A>;
  readonly args: A;
  readonly online: boolean;
  readonly originTraceparent: string | null;
  readonly correlationIdentity: ReturnType<typeof mutationCorrelationIdentity>;
  readonly mutationEnv: MutationEnv;
};

function mutateContext<A>(
  options: CreateMutationClientOptions,
  mutation: Mutation<A>,
  args: A
): MutateContext<A> {
  return {
    options,
    mutation,
    args,
    online: options.connectivity.isOnline(),
    originTraceparent:
      mutationOriginTraceparent() ?? serializeTraceContext() ?? null,
    correlationIdentity: mutationCorrelationIdentity(),
    mutationEnv: snapshotMutationEnv(options.env),
  };
}

function mutateFailureResult(
  error: unknown,
  mutationName: string,
  clientId: string
): MutateResult {
  assertNoInternalTableError(error, mutationName, clientId);
  const caught = mutateCaughtResult(error, mutationName);
  if (caught === null) throw error;
  return caught;
}

async function queueParsedMutation<A>(
  ctx: MutateContext<A>
): Promise<MutateResult> {
  const { options, mutation, args } = ctx;
  const parsed = await parseStandardSchema(mutation.args, args);
  if (!parsed.ok) {
    return {
      ok: false,
      failures: schemaIssuesToFailures(parsed.issues, mutation.name),
    };
  }
  const queued = await queueMutation({
    db: options.db,
    mutation,
    value: parsed.value,
    env: ctx.mutationEnv,
    clientId: options.ids.clientId,
    createId: options.createId,
    originTraceparent: ctx.originTraceparent,
    originSessionId: ctx.correlationIdentity?.sessionId ?? null,
    originBuildSha: ctx.correlationIdentity?.buildSha ?? null,
  });
  options.onQueued?.({
    mutation,
    args: parsed.value,
    capture: queued.capture,
  });
  return { ok: true, mutationId: queued.mutationId };
}

async function applyMutation<A>(ctx: MutateContext<A>): Promise<MutateResult> {
  const { options, mutation, args } = ctx;
  const pendingId = await reobservePendingChoice({
    db: options.db,
    clientId: options.ids.clientId,
    mutation,
    value: args,
  });
  if (pendingId !== null) return { ok: true, mutationId: pendingId };
  if (mutation.requiresOnline === true && !ctx.online) {
    return {
      ok: false,
      failures: [{ rule: mutation.name, ...OFFLINE_REFUSAL }],
    };
  }
  try {
    return await queueParsedMutation(ctx);
  } catch (error) {
    return mutateFailureResult(error, mutation.name, options.ids.clientId);
  }
}

function isNotStorageFull(result: MutateResult): boolean {
  return (
    result.ok ||
    !result.failures.some((failure) => failure.code === 'STORAGE_FULL')
  );
}

export function createMutationClient(
  options: CreateMutationClientOptions
): MutationClient {
  const { db } = options;
  let mutationTail: Promise<void> = Promise.resolve();
  return {
    query: db.query.bind(db),
    drain: () => mutationTail,

    async mutate<A>(m: Mutation<A>, args: A): Promise<MutateResult> {
      const ctx = mutateContext(options, m, args);
      const previous = mutationTail;
      const run = observeSync(
        'local-write',
        () => previous.then(() => applyMutation(ctx)),
        undefined,
        isNotStorageFull
      );
      mutationTail = run.then(
        () => undefined,
        () => undefined
      );
      return withServerVerdict(m, await run, options.awaitVerdict);
    },
  };
}

async function reobservePendingChoice(args: {
  readonly db: SqlClient;
  readonly clientId: string;
  readonly mutation: Pick<Mutation<unknown>, 'name' | 'args' | 'pendingUx'>;
  readonly value: unknown;
}): Promise<string | null> {
  if (args.mutation.pendingUx !== 'pending') return null;
  const parsed = await parseStandardSchema(args.mutation.args, args.value);
  if (!parsed.ok) return null;
  const pending = await args.db.query(sql<{
    readonly id: string;
    readonly args: string;
    readonly deleted_at: string | null;
  }>`
    SELECT id, args, deleted_at FROM sync_engine_mutations
    WHERE client_id = ${args.clientId} AND name = ${args.mutation.name}
    ORDER BY seq DESC LIMIT 1
  `);
  const expected = canonicalJson(parsed.value);
  const choice = pending[0];
  return choice !== undefined &&
    choice.deleted_at === null &&
    canonicalJson(JSON.parse(choice.args)) === expected
    ? choice.id
    : null;
}
