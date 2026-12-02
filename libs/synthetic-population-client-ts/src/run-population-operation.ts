import { POPULATION_OPERATION_REJECTIONS } from '@libs/synthetic-population-shared-ts/population-operations';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import {
  type OperationOutcome,
  validateSync,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type {
  AnyServerMutation,
  MutateResult,
  Mutation,
  ServerMutation,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  OperationSelection,
  OperationWatch,
} from '@pkgs/sync-engine-snapshots-client-ts/operation-observer';

export const POPULATION_OPERATION_WAIT_MS = 30_000;

export type PopulationOperationFailure =
  | 'offline'
  | 'not_found'
  | 'conflict'
  | 'refused'
  | 'unresolved'
  | 'pending'
  | 'failed';

export class PopulationOperationError extends Error {
  constructor(
    readonly failure: PopulationOperationFailure,
    message: string
  ) {
    super(message);
    this.name = 'PopulationOperationError';
  }
}

export type PopulationOperationDeps = {
  readonly mutate: <A>(m: Mutation<A>, args: A) => Promise<MutateResult>;
  readonly openOperation: (
    def: AnyServerMutation,
    selection: OperationSelection
  ) => OperationWatch<unknown>;
  readonly timers: Timers;
  readonly waitMs?: number;
};

const MESSAGES: Readonly<Record<PopulationOperationFailure, string>> = {
  offline: 'You are offline. Reconnect and try again.',
  not_found: 'That Synthetic User no longer exists. Refresh and try again.',
  conflict: 'The settings changed elsewhere. Refresh and try again.',
  refused: 'The change was not accepted. Refresh and try again.',
  unresolved:
    'The result could not be confirmed. Refresh to see the current state before trying again.',
  pending:
    'Still working on the server. Refresh later to see whether it finished.',
  failed: 'The change could not be made. Refresh and try again.',
};

function failure(kind: PopulationOperationFailure): PopulationOperationError {
  return new PopulationOperationError(kind, MESSAGES[kind]);
}

function isSettled(outcome: OperationOutcome<unknown>): boolean {
  return (
    outcome.phase !== 'queued' &&
    outcome.phase !== 'accepted' &&
    outcome.phase !== 'retrying'
  );
}

function untilSettled<R>(
  watch: OperationWatch<R>,
  deps: Pick<PopulationOperationDeps, 'timers' | 'waitMs'>
): Promise<OperationOutcome<R>> {
  return new Promise((resolve, reject) => {
    let stop: () => void = () => undefined;
    const timer = deps.timers.setTimeout(() => {
      stop();
      reject(failure('pending'));
    }, deps.waitMs ?? POPULATION_OPERATION_WAIT_MS);
    const check = (): void => {
      const outcome = watch.getSnapshot();
      if (outcome === null || outcome === undefined || !isSettled(outcome))
        return;
      deps.timers.clearTimeout(timer);
      stop();
      resolve(outcome);
    };
    stop = watch.subscribe(check);
    check();
  });
}

function rejectionOf(code: string): PopulationOperationFailure {
  if (code === POPULATION_OPERATION_REJECTIONS.userNotFound) return 'not_found';
  if (code === POPULATION_OPERATION_REJECTIONS.configurationChanged)
    return 'conflict';
  return 'refused';
}

function resultOf<R>(
  def: ServerMutation<string, unknown, R>,
  value: unknown
): R {
  const parsed = validateSync(def.result, value);
  if (!parsed.ok) throw failure('failed');
  return parsed.value;
}

export async function runPopulationOperation<R>(
  deps: PopulationOperationDeps,
  def: ServerMutation<string, unknown, R>,
  args: unknown
): Promise<R> {
  const submitted = await deps.mutate(def, args);
  if (!submitted.ok)
    throw failure(
      submitted.failures.some((entry) => entry.code === 'OFFLINE')
        ? 'offline'
        : 'refused'
    );
  const outcome = await untilSettled(
    deps.openOperation(def, { mutationId: submitted.mutationId }),
    deps
  );
  if (outcome.phase === 'succeeded') return resultOf(def, outcome.result);
  if (outcome.phase === 'rejected') throw failure(rejectionOf(outcome.code));
  if (outcome.phase === 'unresolved') throw failure('unresolved');
  throw failure('failed');
}
