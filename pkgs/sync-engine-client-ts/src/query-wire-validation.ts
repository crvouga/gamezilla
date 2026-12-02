import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';

// Each entry must be an object; the status union is checked by its consumers.
function isQueryResponseList(
  responses: readonly unknown[]
): responses is readonly QueryResponse[] {
  return responses.every((response) => isRecord(response));
}

export function validateWireQueryBatch(
  responses: unknown,
  expectedLength: number
): readonly QueryResponse[] {
  if (!Array.isArray(responses)) {
    throw new Error(
      `query batch response not array: ${typeof responses} for ${expectedLength} requests`
    );
  }
  if (responses.length !== expectedLength) {
    throw new Error(
      `query batch response length mismatch: ${responses.length} responses for ${expectedLength} requests`
    );
  }
  if (!isQueryResponseList(responses)) {
    throw new Error('query batch response holds a non-object entry');
  }
  return responses;
}

export function isRecord(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}
