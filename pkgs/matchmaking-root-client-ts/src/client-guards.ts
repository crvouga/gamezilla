import type {
  JoinResult,
  LeaveResult,
  StatusResult,
  UpdateFormulasResult,
} from '@pkgs/matchmaking-root-shared-ts/types';

type UnknownRecord = Readonly<Record<string, unknown>>;

const JOIN_OUTCOMES: readonly unknown[] = [
  'started',
  'already_waiting',
  'unavailable',
];

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isJoinResult(value: unknown): value is JoinResult {
  if (!isRecord(value)) return false;
  const participantOk =
    typeof value['participantId'] === 'string' ||
    value['participantId'] === null;
  return participantOk && JOIN_OUTCOMES.includes(value['outcome']);
}

export function isLeaveResult(value: unknown): value is LeaveResult {
  return isRecord(value) && typeof value['removed'] === 'boolean';
}

export function isUpdateFormulasResult(
  value: unknown
): value is UpdateFormulasResult {
  return isRecord(value) && typeof value['updated'] === 'boolean';
}

export function isStatusResult(value: unknown): value is StatusResult {
  if (!isRecord(value) || !isRecord(value['data'])) return false;
  if (value['status'] === 'waiting') return true;
  return (
    value['status'] === 'matched' &&
    typeof value['matchId'] === 'string' &&
    Array.isArray(value['peers'])
  );
}
