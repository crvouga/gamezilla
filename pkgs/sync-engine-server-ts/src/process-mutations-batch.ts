import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { propagateRequestMeta } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { MAX_MUTATIONS_BATCH } from '@pkgs/sync-engine-shared-ts/bounds';
import type {
  ContentRules,
  MutationAuthorize,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { isServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { MutationTxWrapper } from './mutation-lifecycle';
import type { MutationRow, ReplayAuth, ReplayOutcome } from './replay-mutation';
import { replayMutation } from './replay-mutation';

export type MutationVerdict =
  | { readonly mutationId: string; readonly status: 'applied' }
  | {
      readonly mutationId: string;
      readonly status: 'rejected';
      readonly code: string;
      readonly message: string;
    };

export type AppliedMutationRef = {
  readonly mutationId: string;
  readonly name: string;
  readonly argsJson: string;
  readonly capture: WriteCaptureSnapshot;
};

export type ProcessMutationsBatchResult = {
  readonly ok: true;
  readonly verdicts: readonly MutationVerdict[];
  readonly applied: readonly AppliedMutationRef[];
  readonly ackSeq: number;
  readonly accepted: number;
};

export type ProcessMutationsBatchDeps = {
  readonly transaction: SqlClient;
  readonly registry: MutationRegistry;
  readonly auth: ReplayAuth;
  readonly mutations: readonly MutationRow[];
  readonly now: () => number;
  readonly createId: CreateId;
  readonly authorize?: MutationAuthorize;
  readonly wrapMutationTx?: MutationTxWrapper;
  readonly turnGames?: TurnGames;
  readonly rooms?: RoomServicePort;
  readonly contentRulesAt?: (atMs: number) => ContentRules;
  readonly executors?: MutationExecutorRegistry;
  readonly onAfterMutation?: (index: number) => void;
};

export async function processMutationsBatch(
  deps: ProcessMutationsBatchDeps
): Promise<ProcessMutationsBatchResult> {
  assert.ok(
    deps.mutations.length <= MAX_MUTATIONS_BATCH,
    'mutation batch size'
  );
  const sorted = [...deps.mutations].sort((a, b) => a.seq - b.seq);
  const verdicts: MutationVerdict[] = [];
  const applied: AppliedMutationRef[] = [];
  let ackSeq = 0;
  let accepted = 0;

  for (const [index, row] of sorted.entries()) {
    const outcome: ReplayOutcome = await replayMutation(
      {
        serverDb: replaySavepoint(
          deps.transaction,
          index === sorted.length - 1
        ),
        registry: deps.registry,
        auth: deps.auth,
        now: deps.now,
        createId: deps.createId,
        ...(deps.authorize !== undefined ? { authorize: deps.authorize } : {}),
        ...(deps.wrapMutationTx === undefined
          ? {}
          : { wrapMutationTx: deps.wrapMutationTx }),
        ...(deps.turnGames === undefined ? {} : { turnGames: deps.turnGames }),
        ...(deps.rooms === undefined ? {} : { rooms: deps.rooms }),
        ...(deps.contentRulesAt !== undefined
          ? { contentRulesAt: deps.contentRulesAt }
          : {}),
        ...(deps.executors === undefined ? {} : { executors: deps.executors }),
      },
      row
    );
    const entry = verdictOf(deps.registry, row, outcome);
    verdicts.push(entry.verdict);
    if (entry.applied !== null) applied.push(entry.applied);
    if (entry.accepted) accepted += 1;
    ackSeq = Math.max(ackSeq, row.seq);
    deps.onAfterMutation?.(index);
  }

  assert.equals(verdicts.length, sorted.length, 'mutation verdict count');

  return { ok: true, verdicts, applied, ackSeq, accepted };
}

function verdictOf(
  registry: MutationRegistry,
  row: MutationRow,
  outcome: ReplayOutcome
): {
  readonly verdict: MutationVerdict;
  readonly applied: AppliedMutationRef | null;
  readonly accepted: boolean;
} {
  if (outcome.status === 'rejected')
    return {
      verdict: {
        mutationId: row.id,
        status: 'rejected',
        code: outcome.code,
        message: outcome.message,
        ...(outcome.meta === undefined ? {} : { meta: outcome.meta }),
      },
      applied: null,
      accepted: false,
    };
  const verdict: MutationVerdict = { mutationId: row.id, status: 'applied' };
  if (outcome.status !== 'applied')
    return { verdict, applied: null, accepted: false };
  const contract = registry[row.name];
  return {
    verdict,
    applied: {
      mutationId: row.id,
      name: row.name,
      argsJson: row.args,
      capture: outcome.capture,
    },
    accepted: contract !== undefined && isServerMutation(contract),
  };
}

function replaySavepoint(tx: SqlClient, finalRecord: boolean): SqlClient {
  return propagateRequestMeta(tx, {
    connect: () => tx.connect(),
    disconnect: () => Promise.resolve(),
    query: (q) => tx.query(q),
    run: (q) => tx.run(q),
    prepare: (q) => tx.prepare(q),
    transaction: async (body) => {
      let savepointFailed = false;
      let savepointError: unknown;
      const savepoint = tx
        .run(raw('SAVEPOINT sync_engine_mutation'))
        .catch((error: unknown) => {
          savepointFailed = true;
          savepointError = error;
        });
      try {
        const result = await body(tx);
        await savepoint;
        if (savepointFailed) throw savepointError;
        const applied =
          typeof result === 'object' &&
          result !== null &&
          'status' in result &&
          result.status === 'applied';
        if (!finalRecord || !applied)
          await tx.run(raw('RELEASE SAVEPOINT sync_engine_mutation'));
        return result;
      } catch (error) {
        await savepoint;
        if (savepointFailed) throw savepointError;
        await Promise.all([
          tx.run(raw('ROLLBACK TO SAVEPOINT sync_engine_mutation')),
          tx.run(raw('RELEASE SAVEPOINT sync_engine_mutation')),
        ]);
        throw error;
      }
    },
  });
}
