import type {
  OperationOutcome,
  OperationUpload,
  OperationWire,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { outcomeFromWire } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { AnyServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryState } from './query-state';

export type LocalVerdict =
  | { readonly status: 'confirmed' }
  | { readonly status: 'pending'; readonly upload?: OperationUpload }
  | {
      readonly status: 'rejected';
      readonly code: string;
      readonly message: string;
    };

export type OperationOutcomeInputs = {
  readonly local: LocalVerdict;
  readonly snapshot: QueryState<OperationWire> | null;
  readonly result: AnyServerMutation['result'];
  readonly nowMs: number;
};

export function deriveOperationOutcome(
  inputs: OperationOutcomeInputs
): OperationOutcome<unknown> {
  const { local, snapshot } = inputs;
  if (local.status === 'rejected')
    return { phase: 'rejected', code: local.code, message: local.message };
  if (local.status === 'pending')
    return local.upload === undefined
      ? { phase: 'queued' }
      : { phase: 'queued', upload: local.upload };
  if (snapshot?.availability === 'available')
    return outcomeFromWire(snapshot.value, inputs.result, inputs.nowMs);
  if (snapshot?.availability === 'denied')
    return { phase: 'unresolved', reason: 'unknown_operation' };
  return { phase: 'accepted', executing: false };
}
