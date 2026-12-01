import { assert } from '@pkgs/assert-root-shared-ts/singleton';

export function wireCount(value: unknown): number {
  const count =
    typeof value === 'bigint'
      ? Number(value)
      : typeof value === 'string'
        ? Number(value)
        : value;
  assert.ok(
    typeof count === 'number' && Number.isSafeInteger(count) && count >= 0,
    'wireCount: expected a non-negative safe integer',
    { value: String(value) }
  );
  return count;
}

export function wireScore(value: unknown): number {
  const score = typeof value === 'string' ? Number(value) : value;
  assert.ok(
    typeof score === 'number' && Number.isFinite(score),
    'wireScore: expected a finite number',
    { value: String(value) }
  );
  return score;
}

export function wireInstant(value: unknown): string {
  const date =
    value instanceof Date
      ? value
      : typeof value === 'string' || typeof value === 'number'
        ? new Date(value)
        : null;
  assert.ok(
    date !== null && Number.isFinite(date.getTime()),
    'wireInstant: expected a date, ISO string or epoch milliseconds',
    { value: String(value) }
  );
  return date.toISOString();
}
