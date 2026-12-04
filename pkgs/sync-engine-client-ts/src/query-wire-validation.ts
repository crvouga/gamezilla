import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';

const QUERY_RESPONSE_STATUSES: ReadonlySet<unknown> = new Set([
  'ok',
  'unsupported',
  'retry_later',
  'not_modified',
  'denied',
]);

function isQueryResponse(value: unknown): value is QueryResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    QUERY_RESPONSE_STATUSES.has(value.status)
  );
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
  if (!responses.every(isQueryResponse)) {
    throw new Error('query batch response has an entry with no known status');
  }
  return responses;
}
