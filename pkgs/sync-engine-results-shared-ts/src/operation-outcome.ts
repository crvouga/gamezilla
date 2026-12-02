import type { StandardSchemaV1 } from '@standard-schema/spec';

export const MAX_OPERATION_RESULT_BYTES = 16 * 1024;
export const MAX_OPERATION_ARGS_BYTES = 16 * 1024;

const OPERATION_STATUSES = [
  'accepted',
  'running',
  'retrying',
  'needs_action',
  'succeeded',
  'rejected',
  'unresolved',
] as const;

export type OperationStatus = (typeof OPERATION_STATUSES)[number];

export function isOperationStatus(value: unknown): value is OperationStatus {
  return OPERATION_STATUSES.some((name) => name === value);
}

export const BLOCKING_OPERATION_STATUSES = [
  'accepted',
  'running',
  'retrying',
  'unresolved',
] as const satisfies readonly OperationStatus[];

export type OperationRetryReason =
  | 'rate_limited'
  | 'provider_unavailable'
  | 'reconciling'
  | 'continuing';

export type OperationAction = {
  readonly kind: 'open_url';
  readonly url: string;
  readonly expiresAtMs: number;
};

export type OperationWire = {
  readonly status: OperationStatus;
  readonly attempts: number;
  readonly retryAtMs: number | null;
  readonly reason: string | null;
  readonly result: unknown;
  readonly action: OperationAction | null;
  readonly code: string | null;
  readonly message: string | null;
  readonly acceptedAtMs: number;
  readonly completedAtMs: number | null;
};

export type OperationUpload = {
  readonly sentBytes: number;
  readonly totalBytes: number;
  readonly interrupted?: true;
};

export type OperationOutcome<R> =
  | { readonly phase: 'queued'; readonly upload?: OperationUpload }
  | { readonly phase: 'accepted'; readonly executing: boolean }
  | {
      readonly phase: 'retrying';
      readonly reason: string;
      readonly attempts: number;
      readonly retryAtMs: number | null;
    }
  | {
      readonly phase: 'needs_action';
      readonly result: R;
      readonly action: OperationAction;
    }
  | { readonly phase: 'expired'; readonly result: R }
  | { readonly phase: 'succeeded'; readonly result: R }
  | {
      readonly phase: 'rejected';
      readonly code: string;
      readonly message: string;
    }
  | { readonly phase: 'unresolved'; readonly reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nullableNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function nullableString(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

function actionOf(value: unknown): OperationAction | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (
    value['kind'] !== 'open_url' ||
    typeof value['url'] !== 'string' ||
    typeof value['expiresAtMs'] !== 'number' ||
    !Number.isFinite(value['expiresAtMs'])
  )
    return undefined;
  return {
    kind: 'open_url',
    url: value['url'],
    expiresAtMs: value['expiresAtMs'],
  };
}

type NullableWireFields = Pick<
  OperationWire,
  'retryAtMs' | 'completedAtMs' | 'reason' | 'code' | 'message' | 'action'
>;

function nullableFieldsOf(
  value: Record<string, unknown>
): NullableWireFields | null {
  const retryAtMs = nullableNumber(value['retryAtMs']);
  const completedAtMs = nullableNumber(value['completedAtMs']);
  const reason = nullableString(value['reason']);
  const code = nullableString(value['code']);
  const message = nullableString(value['message']);
  const action = actionOf(value['action']);
  if (
    retryAtMs === undefined ||
    completedAtMs === undefined ||
    reason === undefined ||
    code === undefined ||
    message === undefined ||
    action === undefined
  )
    return null;
  return { retryAtMs, completedAtMs, reason, code, message, action };
}

function wireFrom(value: unknown): OperationWire | null {
  if (!isRecord(value)) return null;
  const status = OPERATION_STATUSES.find((name) => name === value['status']);
  const nullable = nullableFieldsOf(value);
  const attempts = value['attempts'];
  const acceptedAtMs = value['acceptedAtMs'];
  if (
    status === undefined ||
    nullable === null ||
    typeof attempts !== 'number' ||
    !Number.isSafeInteger(attempts) ||
    typeof acceptedAtMs !== 'number' ||
    !Number.isFinite(acceptedAtMs) ||
    !('result' in value)
  )
    return null;
  return {
    ...nullable,
    status,
    attempts,
    result: value['result'],
    acceptedAtMs,
  };
}

export const operationWireSchema: StandardSchemaV1<unknown, OperationWire> = {
  '~standard': {
    version: 1,
    vendor: 'sync-engine',
    validate(value) {
      const wire = wireFrom(value);
      return wire === null
        ? { issues: [{ message: 'Expected an operation outcome' }] }
        : { value: wire };
    },
  },
};

export const operationParamsSchema: StandardSchemaV1<
  unknown,
  { readonly mutationId: string }
> = {
  '~standard': {
    version: 1,
    vendor: 'sync-engine',
    validate(value) {
      if (!isRecord(value))
        return { issues: [{ message: 'Expected an object' }] };
      const mutationId = value['mutationId'];
      if (typeof mutationId !== 'string' || mutationId.length === 0)
        return {
          issues: [
            {
              message: 'mutationId must be a non-empty string',
              path: ['mutationId'],
            },
          ],
        };
      return { value: { mutationId } };
    },
  },
};

export function validateSync<T>(
  schema: StandardSchemaV1<unknown, T>,
  value: unknown
): { readonly ok: true; readonly value: T } | { readonly ok: false } {
  const result = schema['~standard'].validate(value);
  if (result instanceof Promise || result.issues) return { ok: false };
  return { ok: true, value: result.value };
}

type SettledStatus = 'succeeded' | 'needs_action';

function unsettledOutcome<R>(
  status: Exclude<OperationStatus, SettledStatus>,
  wire: OperationWire
): OperationOutcome<R> {
  switch (status) {
    case 'accepted':
      return { phase: 'accepted', executing: false };
    case 'running':
      return { phase: 'accepted', executing: true };
    case 'retrying':
      return {
        phase: 'retrying',
        reason: wire.reason ?? 'provider_unavailable',
        attempts: wire.attempts,
        retryAtMs: wire.retryAtMs,
      };
    case 'rejected':
      return {
        phase: 'rejected',
        code: wire.code ?? 'REJECTED',
        message: wire.message ?? 'The operation was refused.',
      };
    case 'unresolved':
      return { phase: 'unresolved', reason: wire.reason ?? 'unknown_outcome' };
  }
}

function settledOutcome<R>(
  status: SettledStatus,
  wire: OperationWire,
  resultSchema: StandardSchemaV1<unknown, R>,
  nowMs: number
): OperationOutcome<R> {
  const parsed = validateSync(resultSchema, wire.result);
  if (!parsed.ok) return { phase: 'unresolved', reason: 'invalid_result' };
  if (status === 'succeeded')
    return { phase: 'succeeded', result: parsed.value };
  const { action } = wire;
  if (action !== null && nowMs < action.expiresAtMs)
    return { phase: 'needs_action', result: parsed.value, action };
  return wire.reason === 'audience'
    ? { phase: 'succeeded', result: parsed.value }
    : { phase: 'expired', result: parsed.value };
}

export function outcomeFromWire<R>(
  wire: OperationWire,
  resultSchema: StandardSchemaV1<unknown, R>,
  nowMs: number
): OperationOutcome<R> {
  switch (wire.status) {
    case 'succeeded':
    case 'needs_action':
      return settledOutcome(wire.status, wire, resultSchema, nowMs);
    default:
      return unsettledOutcome(wire.status, wire);
  }
}
