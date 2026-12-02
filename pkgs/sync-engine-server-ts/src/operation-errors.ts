export type OperationRetryReason = 'rate_limited' | 'provider_unavailable';

export type OperationFailure =
  | {
      readonly kind: 'rejected';
      readonly code: string;
      readonly meta?: Readonly<Record<string, unknown>>;
    }
  | {
      readonly kind: 'retry';
      readonly reason: OperationRetryReason;
      readonly retryAfterMs: number | null;
    }
  | { readonly kind: 'unresolved'; readonly reason: string }
  | { readonly kind: 'continue' };

export class OperationFault extends Error {
  constructor(
    readonly failure: OperationFailure,
    message: string
  ) {
    super(message);
    this.name = 'OperationFault';
  }
}

export function rejectOperation(
  code: string,
  message: string,
  meta?: Readonly<Record<string, unknown>>
): OperationFault {
  return new OperationFault(
    { kind: 'rejected', code, ...(meta === undefined ? {} : { meta }) },
    message
  );
}

export function retryOperation(
  reason: OperationRetryReason,
  retryAfterMs: number | null,
  message: string
): OperationFault {
  return new OperationFault({ kind: 'retry', reason, retryAfterMs }, message);
}

export function continueOperation(message: string): OperationFault {
  return new OperationFault({ kind: 'continue' }, message);
}

export function leaveOperationUnresolved(
  reason: string,
  message: string
): OperationFault {
  return new OperationFault({ kind: 'unresolved', reason }, message);
}

export function isNotPerformed(error: unknown): boolean {
  return (
    error instanceof OperationFault &&
    (error.failure.kind === 'rejected' || error.failure.kind === 'retry')
  );
}
