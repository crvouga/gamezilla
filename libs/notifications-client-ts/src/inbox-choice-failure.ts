import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';

export type InboxChoiceFailure = 'connection-missing' | 'refused' | 'failed';

export const OFFLINE_REFUSAL_CODE = 'OFFLINE';

export class InboxChoiceRefused extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'InboxChoiceRefused';
    this.code = code;
  }
}

export function inboxChoiceFailure(
  error: unknown,
  online: boolean
): InboxChoiceFailure {
  if (error instanceof InboxChoiceRefused)
    return error.code === OFFLINE_REFUSAL_CODE
      ? 'connection-missing'
      : 'refused';
  return online ? 'failed' : 'connection-missing';
}

export function inboxFailureOfOutcome(
  outcome: OperationOutcome<unknown> | null | undefined,
  online: boolean
): InboxChoiceFailure | null {
  if (outcome === null || outcome === undefined) return null;
  if (outcome.phase === 'rejected')
    return inboxChoiceFailure(
      new InboxChoiceRefused(outcome.code, outcome.message),
      online
    );
  if (outcome.phase === 'unresolved' || outcome.phase === 'expired')
    return inboxChoiceFailure(new Error(outcome.phase), online);
  return null;
}
