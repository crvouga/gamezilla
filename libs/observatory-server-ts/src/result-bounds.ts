import { MAX_RESULT_BYTES } from '@pkgs/sync-engine-shared-ts/v2';

export const RESULT_ENVELOPE_BYTES = 16 * 1024;

const RESULT_BUDGET_BYTES = MAX_RESULT_BYTES - RESULT_ENVELOPE_BYTES;

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function fitsResult(value: unknown): boolean {
  return utf8Bytes(JSON.stringify(value)) <= RESULT_BUDGET_BYTES;
}

export function fitIntoResult<T>(items: readonly T[]): T[] {
  const kept: T[] = [];
  let used = 0;
  for (const item of items) {
    used += utf8Bytes(JSON.stringify(item)) + 1;
    if (used > RESULT_BUDGET_BYTES) break;
    kept.push(item);
  }
  return kept;
}
