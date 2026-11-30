import { acknowledgeWriteRejectionMutation } from '@pkgs/sync-engine-shared-ts/acknowledge-write-rejection';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { type Accessor, createSignal, onCleanup } from 'solid-js';
import { useMutationClient } from './mutation-client-context';
import { useSyncEngineInstance } from './sync-engine-context';
import type { WriteRefusal } from './write-outcome-reads';

export type UnheardRefusals = {
  readonly refusals: Accessor<readonly WriteRefusal[]>;
  readonly acknowledge: (refusal: WriteRefusal) => Promise<MutateResult>;
};

export function useUnheardRefusals(): UnheardRefusals {
  const engine = useSyncEngineInstance();
  const client = useMutationClient();
  const subscription = engine.unheardRefusals();
  const [refusals, setRefusals] = createSignal<readonly WriteRefusal[]>(
    subscription.getSnapshot()
  );
  onCleanup(
    subscription.subscribe(() => setRefusals(subscription.getSnapshot()))
  );
  return {
    refusals,
    acknowledge: (refusal) =>
      client.mutate(acknowledgeWriteRejectionMutation, {
        mutationId: refusal.mutationId,
      }),
  };
}
