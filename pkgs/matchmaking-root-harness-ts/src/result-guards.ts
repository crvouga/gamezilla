import type {
  JoinResult,
  LeaveResult,
  StatusResult,
  UpdateFormulasResult,
} from '@pkgs/matchmaking-root-shared-ts/types';

const JOIN_OUTCOMES: readonly string[] = [
  'started',
  'already_waiting',
  'unavailable',
];

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

export function isStatusResult(value: unknown): value is StatusResult {
  if (!isObject(value) || !('data' in value) || !isObject(value.data)) {
    return false;
  }
  if (!('status' in value)) return false;
  if (value.status === 'waiting') return true;
  return (
    value.status === 'matched' &&
    'matchId' in value &&
    typeof value.matchId === 'string' &&
    'peers' in value &&
    Array.isArray(value.peers)
  );
}

export function isJoinResult(value: unknown): value is JoinResult {
  return (
    isObject(value) &&
    'participantId' in value &&
    (typeof value.participantId === 'string' || value.participantId === null) &&
    'outcome' in value &&
    typeof value.outcome === 'string' &&
    JOIN_OUTCOMES.includes(value.outcome)
  );
}

export function isLeaveResult(value: unknown): value is LeaveResult {
  return (
    isObject(value) && 'removed' in value && typeof value.removed === 'boolean'
  );
}

export function isUpdateFormulasResult(
  value: unknown
): value is UpdateFormulasResult {
  return (
    isObject(value) && 'updated' in value && typeof value.updated === 'boolean'
  );
}

/** Returns the value when it has the expected shape, otherwise throws. */
export function expectResult<T>(
  value: unknown,
  isExpected: (candidate: unknown) => candidate is T,
  what: string
): T {
  if (isExpected(value)) return value;
  throw new Error(`matchmaking harness: ${what} has an unexpected shape`);
}

export function expectStatus(value: unknown): StatusResult | null {
  return value === null
    ? null
    : expectResult(value, isStatusResult, 'status result');
}

export function expectJoin(value: unknown): JoinResult {
  return expectResult(value, isJoinResult, 'join result');
}

export function expectLeave(value: unknown): LeaveResult {
  return expectResult(value, isLeaveResult, 'leave result');
}

export function expectUpdate(value: unknown): UpdateFormulasResult {
  return expectResult(value, isUpdateFormulasResult, 'update result');
}

/** Reads a recorded HTTP exchange whose body must match `isBody`. */
export function expectHttp<T>(
  value: unknown,
  isBody: (candidate: unknown) => candidate is T
): { readonly status: number; readonly body: T } {
  if (
    isObject(value) &&
    'status' in value &&
    typeof value.status === 'number' &&
    'body' in value
  ) {
    return {
      status: value.status,
      body: expectResult(value.body, isBody, 'http body'),
    };
  }
  throw new Error('matchmaking harness: last http result is not a response');
}

/** Reads a map of statuses keyed by replica or participant, one per entry. */
export function expectStatusRecord(
  value: Readonly<Record<string, unknown>>
): Record<string, StatusResult | null> {
  return Object.fromEntries(
    Object.entries(value).map(
      ([key, status]): [string, StatusResult | null] => [
        key,
        expectStatus(status),
      ]
    )
  );
}
