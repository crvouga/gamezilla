import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { serializeTraceContext } from '@pkgs/observability-root-shared-ts/correlation';
import { observeSync } from '@pkgs/observability-root-shared-ts/span';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { retrySqlBounded } from '@pkgs/sql-root-shared-ts/sql-batches';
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
import { linkMutationBlobs } from '@pkgs/sync-engine-snapshots-client-ts/mutation-blob-links';
import { reobservePendingChoice } from '@pkgs/sync-engine-snapshots-client-ts/reobserve-pending-choice';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { assertUuid } from '@pkgs/uuid-shared-ts/uuid';
import { createUuidV7 } from '@pkgs/uuid-shared-ts/uuid-v7';
import { bindTxToDb } from './merge-upsert';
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
  readonly registry?: MutationRegistry | undefined;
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
  const allocated = await retrySqlBounded(4096, async (attempt) => {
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
    return existing.length === 0
      ? { done: true, value: mutationId }
      : { done: false };
  });
  if (allocated !== undefined) return allocated;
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
        bindTxToDb(txc, args.db);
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
        await linkMutationBlobs(txc, {
          mutationId,
          args: args.value,
          acceptsBlobs: args.mutation.execution === 'server',
          nowMs: args.env.now().getTime(),
        });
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

type MutationOrigin = {
  readonly originTraceparent: string | null;
  readonly originSessionId: string | null;
  readonly originBuildSha: string | null;
};

type MutateCall<A> = {
  readonly mutation: Mutation<A>;
  readonly args: A;
  readonly origin: MutationOrigin;
  readonly env: MutationEnv;
  readonly online: boolean;
};

function captureMutationOrigin(): MutationOrigin {
  const correlationIdentity = mutationCorrelationIdentity();
  return {
    originTraceparent:
      mutationOriginTraceparent() ?? serializeTraceContext() ?? null,
    originSessionId: correlationIdentity?.sessionId ?? null,
    originBuildSha: correlationIdentity?.buildSha ?? null,
  };
}

function captureMutateCall<A>(
  env: MutationEnv,
  connectivity: MutationConnectivity,
  mutation: Mutation<A>,
  args: A
): MutateCall<A> {
  return {
    mutation,
    args,
    origin: captureMutationOrigin(),
    env: snapshotMutationEnv(env),
    online: connectivity.isOnline(),
  };
}

async function queueParsedMutation<A>(
  options: CreateMutationClientOptions,
  call: MutateCall<A>
): Promise<MutateResult> {
  const { mutation, origin } = call;
  try {
    const parsed = await parseStandardSchema(mutation.args, call.args);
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
      env: call.env,
      clientId: options.ids.clientId,
      createId: options.createId,
      ...origin,
    });
    options.onQueued?.({
      mutation,
      args: parsed.value,
      capture: queued.capture,
    });
    return { ok: true, mutationId: queued.mutationId };
  } catch (e) {
    assertNoInternalTableError(e, mutation.name, options.ids.clientId);
    const caught = mutateCaughtResult(e, mutation.name);
    if (caught !== null) return caught;
    throw e;
  }
}

async function applyMutation<A>(
  options: CreateMutationClientOptions,
  call: MutateCall<A>
): Promise<MutateResult> {
  const pendingId = await reobservePendingChoice({
    db: options.db,
    clientId: options.ids.clientId,
    mutation: call.mutation,
    value: call.args,
  });
  if (pendingId !== null) return { ok: true, mutationId: pendingId };
  if (call.mutation.requiresOnline === true && !call.online) {
    return {
      ok: false,
      failures: [{ rule: call.mutation.name, ...OFFLINE_REFUSAL }],
    };
  }
  return queueParsedMutation(options, call);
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
  const { db, env, connectivity } = options;
  let mutationTail: Promise<void> = Promise.resolve();
  return {
    query: (query) => db.query(query),
    drain: () => mutationTail,

    async mutate<A>(m: Mutation<A>, args: A): Promise<MutateResult> {
      const call = captureMutateCall(env, connectivity, m, args);
      const previous = mutationTail;
      const run = observeSync(
        'local-write',
        () => previous.then(() => applyMutation(options, call)),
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
