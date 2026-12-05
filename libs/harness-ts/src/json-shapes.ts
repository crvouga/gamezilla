import type { TestMutationVerdict } from '@libs/app-root-shared-ts/test-mutations';
import type {
  MutateResult,
  MutationFailure,
} from '@pkgs/sync-engine-shared-ts/mutations-types';

export function isJsonRecord(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStringRecord(
  value: unknown
): value is Readonly<Record<string, string>> {
  return (
    isJsonRecord(value) &&
    Object.values(value).every((entry) => typeof entry === 'string')
  );
}

function isMutationFailure(value: unknown): value is MutationFailure {
  return (
    isJsonRecord(value) &&
    typeof value['rule'] === 'string' &&
    typeof value['code'] === 'string' &&
    typeof value['message'] === 'string' &&
    (value['meta'] === undefined || isJsonRecord(value['meta']))
  );
}

function isMutateResult(value: unknown): value is MutateResult {
  if (!isJsonRecord(value)) return false;
  if (value['ok'] === true) return typeof value['mutationId'] === 'string';
  return (
    value['ok'] === false &&
    Array.isArray(value['failures']) &&
    value['failures'].every(isMutationFailure)
  );
}

export function isTestMutationVerdict(
  value: unknown
): value is TestMutationVerdict {
  if (!isJsonRecord(value)) return false;
  if ('result' in value) return isMutateResult(value['result']);
  return 'error' in value && typeof value['error'] === 'string';
}
