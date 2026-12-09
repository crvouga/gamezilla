import { SpanStatusCode, trace } from '@opentelemetry/api';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import {
  currentCorrelation,
  deserializeTraceContext,
} from '@pkgs/observability-root-shared-ts/correlation';
import { EVENT, events } from '@pkgs/observability-root-shared-ts/events';
import { withSpan } from '@pkgs/observability-root-shared-ts/span';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import {
  isMutationError,
  mutationErrorToFailure,
} from '@pkgs/sync-engine-shared-ts/failures';
import {
  managedInsertColumns,
  managedUpdatedAtIso,
} from '@pkgs/sync-engine-shared-ts/managed-columns';
import { mutationOriginLink } from '@pkgs/sync-engine-shared-ts/mutation-observability';
import type {
  ContentRules,
  MutationAuthorize,
  MutationDb,
  MutationEnv,
  MutationFailure,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { isServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  parseStandardSchema,
  schemaIssuesToFailures,
} from '@pkgs/sync-engine-shared-ts/standard-schema';
import { mutationAppliedId } from '@pkgs/sync-engine-shared-ts/tables';
import type { WrappedMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import {
  acceptServerMutation,
  conflictsWithAcceptedOperation,
} from './accept-server-mutation';
import { mapConstraintError } from './map-constraint-error';
import type { MutationTxWrapper } from './mutation-lifecycle';
import { storedReplayVerdict } from './stored-replay-verdict';

export type MutationRow = {
  readonly id: string;
  readonly name: string;
  readonly args: string;
  readonly clientId: string;
  readonly seq: number;
  readonly createdAt: string;
  readonly originTraceparent: string | null;
  readonly correlation?: {
    readonly sessionId: string;
    readonly buildSha: string;
  };
};

export type ReplayAuth = {
  readonly synthetic?: boolean;
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
  readonly authenticatedAtMs?: number;
};

export type ReplayMutationDeps = {
  readonly serverDb: SqlClient;
  readonly registry: MutationRegistry;
  readonly auth: ReplayAuth;
  readonly now: () => number;
  readonly createId: CreateId;
  readonly authorize?: MutationAuthorize;
  readonly wrapMutationTx?: MutationTxWrapper;
  readonly turnGames?: TurnGames;
  readonly rooms?: RoomServicePort;
  readonly contentRulesAt?: (atMs: number) => ContentRules;
  readonly executors?: MutationExecutorRegistry;
};

export type ReplayOutcome =
  | { readonly status: 'applied'; readonly capture: WriteCaptureSnapshot }
  | { readonly status: 'duplicate' }
  | {
      readonly status: 'rejected';
      readonly code: string;
      readonly message: string;
      readonly meta?: Readonly<Record<string, unknown>>;
    };

function originTraceId(traceparent: string | null): string | null {
  if (traceparent === null) return null;
  const origin = deserializeTraceContext(traceparent);
  return origin === undefined
    ? null
    : (trace.getSpanContext(origin)?.traceId ?? null);
}

export const REPLAY_LOG_EVENTS = {
  persisted: EVENT.MUTATION_PERSISTED,
  rejected: EVENT.MUTATION_REJECTED,
} as const;

async function appendObservabilityEvent(args: {
  readonly txc: Pick<SqlClient, 'run'>;
  readonly deps: Pick<ReplayMutationDeps, 'now' | 'createId' | 'auth'>;
  readonly m: MutationRow;
  readonly eventName: string;
}): Promise<void> {
  const row = managedInsertColumns(args.deps.createId, args.deps.now);
  const traceId =
    currentCorrelation().traceId ?? originTraceId(args.m.originTraceparent);
  await args.txc.run(sql`
    INSERT INTO sync_engine_observability_events (
      id, event_name, user_id, session_id, device_id, mutation_id,
      trace_id, build_sha, created_at, updated_at, deleted_at
    ) VALUES (
      ${row.id}, ${args.eventName},
      ${args.deps.auth.accountId ?? args.deps.auth.actorId},
      ${args.m.correlation?.sessionId ?? null},
      ${args.deps.auth.deviceId}, ${args.m.id}, ${traceId},
      ${args.m.correlation?.buildSha ?? null},
      ${row.created_at}, ${row.updated_at}, ${null}
    )
  `);
}

async function claimAppliedInTxn(args: {
  readonly txc: Pick<SqlClient, 'query' | 'run'>;
  readonly deps: Pick<ReplayMutationDeps, 'now' | 'createId' | 'auth'>;
  readonly m: MutationRow;
  readonly status?: 'applied' | 'rejected';
}): Promise<boolean> {
  const applied = managedInsertColumns(
    args.deps.createId,
    args.deps.now,
    mutationAppliedId(args.m.id)
  );
  const status = args.status ?? 'applied';
  const claimed = await args.txc.query(sql<{ id: string }>`
    INSERT INTO sync_engine_mutations_applied (
      id, mutation_id, client_id, seq, status,
      created_at, updated_at, deleted_at
    )
    VALUES (
      ${applied.id}, ${args.m.id}, ${args.m.clientId}, ${args.m.seq},
      ${status}, ${applied.created_at}, ${applied.updated_at}, ${null}
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING id
  `);
  return claimed.length > 0;
}

async function applyReplayMutationInTxn(args: {
  readonly txc: Pick<SqlClient, 'query' | 'run'>;
  readonly deps: ReplayMutationDeps;
  readonly m: MutationRow;
  readonly mutation: NonNullable<MutationRegistry[string]>;
  readonly parsedValue: unknown;
}): Promise<ReplayOutcome> {
  const { txc, deps, m, mutation, parsedValue } = args;
  const env: MutationEnv = {
    ...(deps.auth.synthetic === undefined
      ? {}
      : { synthetic: deps.auth.synthetic }),
    actorId: deps.auth.actorId,
    deviceId: deps.auth.deviceId,
    accountId: deps.auth.accountId,
    isAnon: deps.auth.isAnon,
    now: () => new Date(m.createdAt),
    createId: deps.createId,
    serverNow: () => new Date(deps.now()),
    ...(deps.auth.authenticatedAtMs === undefined
      ? {}
      : { authenticatedAtMs: deps.auth.authenticatedAtMs }),
    ...(deps.turnGames === undefined ? {} : { turnGames: deps.turnGames }),
    ...(deps.rooms === undefined ? {} : { rooms: deps.rooms }),
    ...(deps.contentRulesAt === undefined
      ? {}
      : {
          contentRules: deps.contentRulesAt(
            mutation.contentRulesTime === 'replayed'
              ? deps.now()
              : Date.parse(m.createdAt)
          ),
        }),
  };

  const wrapped = wrapMutationDb(txc, env);
  const tx =
    deps.wrapMutationTx?.({
      tx: wrapped.tx,
      auth: deps.auth,
      mutationId: m.id,
    }) ?? wrapped.tx;
  await deps.authorize?.({
    name: m.name,
    args: parsedValue,
    tx,
    env,
    serverNow: () => new Date(deps.now()),
  });
  const capture = await applyOrAccept({ ...args, tx, env, wrapped });
  await appendObservabilityEvent({
    txc,
    deps,
    m,
    eventName: REPLAY_LOG_EVENTS.persisted,
  });
  return { status: 'applied' as const, capture };
}

async function applyOrAccept(args: {
  readonly txc: Pick<SqlClient, 'query' | 'run'>;
  readonly deps: ReplayMutationDeps;
  readonly m: MutationRow;
  readonly mutation: NonNullable<MutationRegistry[string]>;
  readonly parsedValue: unknown;
  readonly tx: MutationDb;
  readonly env: MutationEnv;
  readonly wrapped: WrappedMutationDb;
}): Promise<WriteCaptureSnapshot> {
  const { mutation, deps, m, parsedValue } = args;
  if (isServerMutation(mutation))
    return acceptServerMutation({
      txc: args.txc,
      deps,
      mutation: m,
      contract: mutation,
      rawArgs: JSON.parse(m.args) as unknown,
      parsedArgs: parsedValue,
    });
  await mutation.run({ tx: args.tx, env: args.env }, parsedValue);
  return args.wrapped.getCapture();
}

async function duplicateVerdict(
  txc: Pick<SqlClient, 'query' | 'run'>,
  deps: ReplayMutationDeps,
  m: MutationRow
): Promise<ReplayOutcome> {
  const contract = deps.registry[m.name];
  if (
    contract !== undefined &&
    isServerMutation(contract) &&
    (await conflictsWithAcceptedOperation(
      txc,
      m,
      JSON.parse(m.args) as unknown
    ))
  )
    return {
      status: 'rejected',
      code: 'OPERATION_IDENTITY_CONFLICT',
      message:
        'This request identity was already used for a different request.',
    };
  return storedReplayVerdict(txc, m.id);
}

function rejectedOutcome(failure: MutationFailure): ReplayOutcome {
  return {
    status: 'rejected',
    code: failure.code,
    message: failure.message,
    ...(failure.meta === undefined ? {} : { meta: failure.meta }),
  };
}

async function rejectInTxn(
  txc: Pick<SqlClient, 'query' | 'run'>,
  deps: ReplayMutationDeps,
  m: MutationRow,
  failure: MutationFailure
): Promise<ReplayOutcome> {
  await recordRejectedInTxn({ txc, m, failure, deps, claimed: true });
  return rejectedOutcome(failure);
}

type ParsedArgsJson =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false };

function parseArgsJson(args: string): ParsedArgsJson {
  try {
    return { ok: true, value: JSON.parse(args) as unknown };
  } catch (e) {
    if (e instanceof SyntaxError) return { ok: false };
    throw e;
  }
}

async function replayInTxn(
  txc: Pick<SqlClient, 'query' | 'run'>,
  deps: ReplayMutationDeps,
  m: MutationRow
): Promise<ReplayOutcome> {
  const claimed = await claimAppliedInTxn({ txc, deps, m });
  if (!claimed) return duplicateVerdict(txc, deps, m);

  const mutation = deps.registry[m.name];
  if (mutation === undefined) {
    return rejectInTxn(txc, deps, m, {
      rule: m.name,
      code: 'UNKNOWN_MUTATION',
      message: 'Unknown operation.',
    });
  }

  const rawArgs = parseArgsJson(m.args);
  if (!rawArgs.ok) {
    return rejectInTxn(txc, deps, m, {
      rule: m.name,
      code: 'INVALID_ARGS',
      message: 'Malformed mutation args.',
    });
  }

  const parsed = await parseStandardSchema(mutation.args, rawArgs.value);
  if (!parsed.ok) {
    const failure = present(
      schemaIssuesToFailures(parsed.issues, m.name)[0],
      'the first schema issue of a rejected mutation'
    );
    return rejectInTxn(txc, deps, m, failure);
  }

  return applyReplayMutationInTxn({
    txc,
    deps,
    m,
    mutation,
    parsedValue: parsed.value,
  });
}

async function rejectThrownError(
  deps: ReplayMutationDeps,
  m: MutationRow,
  e: unknown
): Promise<ReplayOutcome> {
  const mutation = deps.registry[m.name];
  const mapped = mapConstraintError(e, mutation?.constraintErrors);
  if (mapped !== undefined) {
    await recordMutationRejection(deps, m, mapped);
    return rejectedOutcome(mapped);
  }
  if (isMutationError(e)) {
    const failure = mutationErrorToFailure(e, m.name);
    await recordMutationRejection(deps, m, failure);
    return rejectedOutcome(failure);
  }
  throw e;
}

async function replayMutationCore(
  deps: ReplayMutationDeps,
  m: MutationRow
): Promise<ReplayOutcome> {
  try {
    return await deps.serverDb.transaction((txc) => replayInTxn(txc, deps, m));
  } catch (e) {
    return rejectThrownError(deps, m, e);
  }
}

export function replayMutation(
  deps: ReplayMutationDeps,
  m: MutationRow
): Promise<ReplayOutcome> {
  const originLink = mutationOriginLink(m.originTraceparent, m.createdAt, m.id);
  return withSpan(
    'mutation.replay',
    async (span) => {
      const outcome = await replayMutationCore(deps, m);
      if (outcome.status === 'applied') {
        events.mutationPersisted(span, m.id);
      } else if (outcome.status === 'rejected') {
        events.mutationRejected(span, m.id);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: outcome.code,
        });
      }
      return outcome;
    },
    {
      [ATTR.APP_MUTATION_ID]: m.id,
      [ATTR.APP_MUTATION_NAME]: m.name,
      [ATTR.USER_ID]: deps.auth.accountId ?? deps.auth.actorId,
      [ATTR.APP_DEVICE_ID]: deps.auth.deviceId,
      ...(m.correlation === undefined
        ? {}
        : {
            [ATTR.SESSION_ID]: m.correlation.sessionId,
            [ATTR.APP_BUILD_SHA]: m.correlation.buildSha,
          }),
    },
    originLink === undefined ? undefined : { links: [originLink] }
  );
}

export async function recordMutationRejection(
  deps: Pick<ReplayMutationDeps, 'serverDb' | 'now' | 'createId' | 'auth'>,
  m: MutationRow,
  failure: MutationFailure
): Promise<void> {
  await deps.serverDb.transaction(async (txc) => {
    await recordRejectedInTxn({ txc, m, failure, deps });
  });
}

async function recordRejectedInTxn(args: {
  readonly txc: Pick<SqlClient, 'query' | 'run'>;
  readonly m: MutationRow;
  readonly failure: MutationFailure;
  readonly deps: Pick<ReplayMutationDeps, 'now' | 'createId' | 'auth'>;
  readonly claimed?: boolean;
}): Promise<void> {
  const ownsMarker =
    args.claimed === true ||
    (await claimAppliedInTxn({
      txc: args.txc,
      deps: args.deps,
      m: args.m,
      status: 'rejected',
    }));
  if (!ownsMarker) return;

  const rejection = managedInsertColumns(args.deps.createId, args.deps.now);
  const metaJson =
    args.failure.meta !== undefined ? JSON.stringify(args.failure.meta) : null;
  const writes: Promise<unknown>[] = [
    appendObservabilityEvent({
      txc: args.txc,
      deps: args.deps,
      m: args.m,
      eventName: REPLAY_LOG_EVENTS.rejected,
    }),
    args.txc.run(sql`
      INSERT INTO sync_engine_write_rejections (
        id, mutation_id, client_id, code, message, meta,
        created_at, updated_at, deleted_at, acknowledged
      ) VALUES (
        ${rejection.id},
        ${args.m.id},
        ${args.m.clientId},
        ${args.failure.code},
        ${args.failure.message},
        ${metaJson},
        ${rejection.created_at},
        ${rejection.updated_at},
        ${null},
        ${0}
      )
    `),
  ];
  if (args.claimed === true) {
    writes.push(
      args.txc.run(sql`
        UPDATE sync_engine_mutations_applied
        SET status = ${'rejected'}, updated_at = ${managedUpdatedAtIso(args.deps.now)}
        WHERE id = ${mutationAppliedId(args.m.id)}
      `)
    );
  }
  await Promise.all(writes);
}
