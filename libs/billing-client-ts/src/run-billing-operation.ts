import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type {
  AnyServerMutation,
  MutateResult,
  Mutation,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  OperationSelection,
  OperationWatch,
} from '@pkgs/sync-engine-snapshots-client-ts/operation-observer';
import {
  BillingRequestError,
  billingFailureOfRejection,
} from './billing-request-error';

export const BILLING_OPERATION_WAIT_MS = 30_000;

export type HandoffLedger = {
  readonly has: (mutationId: string) => boolean;
  readonly set: (mutationId: string, handed: true) => void;
};

export type BillingOperationDeps = {
  readonly mutate: <A>(m: Mutation<A>, args: A) => Promise<MutateResult>;
  readonly openOperation: (
    def: AnyServerMutation,
    selection: OperationSelection
  ) => OperationWatch<unknown>;
  readonly timers: Timers;
  readonly handoffs: HandoffLedger;
  readonly waitMs?: number;
};

export type SettledOperation<R> = {
  readonly mutationId: string;
  readonly outcome: OperationOutcome<R>;
};

function isSettled(outcome: OperationOutcome<unknown>): boolean {
  return (
    outcome.phase !== 'queued' &&
    outcome.phase !== 'accepted' &&
    outcome.phase !== 'retrying'
  );
}

function untilSettled<R>(
  watch: OperationWatch<R>,
  deps: Pick<BillingOperationDeps, 'timers' | 'waitMs'>
): Promise<OperationOutcome<R>> {
  return new Promise((resolve, reject) => {
    let stop: () => void = () => undefined;
    const timer = deps.timers.setTimeout(() => {
      stop();
      reject(
        new BillingRequestError(
          'provider_unavailable',
          'billing operation did not settle in time'
        )
      );
    }, deps.waitMs ?? BILLING_OPERATION_WAIT_MS);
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

export async function runBillingOperation(
  deps: BillingOperationDeps,
  def: AnyServerMutation,
  args: unknown
): Promise<SettledOperation<unknown>> {
  const submitted = await deps.mutate(def, args);
  if (!submitted.ok)
    throw new BillingRequestError(
      'failed',
      `billing ${def.name} was not accepted`
    );
  const outcome = await untilSettled(
    deps.openOperation(def, { mutationId: submitted.mutationId }),
    deps
  );
  return { mutationId: submitted.mutationId, outcome };
}

export async function runProviderHandoff(
  deps: BillingOperationDeps,
  def: AnyServerMutation,
  args: unknown
): Promise<string> {
  const { mutationId, outcome } = await runBillingOperation(deps, def, args);
  if (outcome.phase === 'rejected')
    throw new BillingRequestError(
      billingFailureOfRejection(outcome.code),
      `billing ${def.name} refused (${outcome.code})`
    );
  if (outcome.phase === 'expired')
    throw new BillingRequestError('expired', `billing ${def.name} expired`);
  if (outcome.phase !== 'needs_action')
    throw new BillingRequestError('failed', `billing ${def.name} unresolved`);
  if (deps.handoffs.has(mutationId))
    throw new BillingRequestError('failed', 'the page was already opened');
  deps.handoffs.set(mutationId, true);
  return outcome.action.url;
}

function resultConfirms(result: unknown): boolean {
  return (
    typeof result === 'object' &&
    result !== null &&
    'confirmed' in result &&
    result.confirmed === true
  );
}

export async function runConfirmation(
  deps: BillingOperationDeps,
  def: AnyServerMutation,
  args: unknown
): Promise<boolean> {
  try {
    const { outcome } = await runBillingOperation(deps, def, args);
    return outcome.phase === 'succeeded' && resultConfirms(outcome.result);
  } catch {
    return false;
  }
}
