import { present } from '@pkgs/assert-root-shared-ts/present';
import type { RunResult } from '@pkgs/sql-client-root-shared-ts/interface';

export type WireSafetyViolation = {
  readonly path: string;
  readonly reason: string;
};

const MAX_INSPECTED_VALUES = 1_000_000;

type PendingValue = { readonly value: unknown; readonly path: string };

function numberViolations(value: number, path: string): WireSafetyViolation[] {
  return Number.isFinite(value)
    ? []
    : [{ path, reason: `non-finite number ${String(value)}` }];
}

function objectLeafViolations(
  value: object | null
): WireSafetyViolation[] | undefined {
  if (value === null || value instanceof Date || value instanceof Uint8Array) {
    return [];
  }
  return undefined;
}

function isWireScalar(value: unknown): boolean {
  return (
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  );
}

function leafViolations(
  value: unknown,
  path: string
): WireSafetyViolation[] | undefined {
  if (typeof value === 'bigint') return [{ path, reason: 'bigint' }];
  if (typeof value === 'number') return numberViolations(value, path);
  if (typeof value === 'object') return objectLeafViolations(value);
  if (isWireScalar(value)) return [];
  return [{ path, reason: `unsupported type ${typeof value}` }];
}

function nestedValues({ value, path }: PendingValue): PendingValue[] {
  if (Array.isArray(value)) {
    return value.map((item, index) => ({
      value: item,
      path: `${path}[${index}]`,
    }));
  }
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).map(([key, nested]) => ({
    value: nested,
    path: `${path}.${key}`,
  }));
}

export function findWireSafetyViolations(
  value: unknown,
  path = '$'
): WireSafetyViolation[] {
  const violations: WireSafetyViolation[] = [];
  const pending: PendingValue[] = [{ value, path }];
  for (let inspected = 0; inspected < MAX_INSPECTED_VALUES; inspected += 1) {
    const next = pending.pop();
    if (next === undefined) return violations;
    const leaf = leafViolations(next.value, next.path);
    if (leaf !== undefined) {
      violations.push(...leaf);
      continue;
    }
    for (const nested of nestedValues(next).reverse()) pending.push(nested);
  }
  throw new RangeError(
    `wire-safety: value has more than ${MAX_INSPECTED_VALUES} nested values`
  );
}

export function assertWireSafeRows(
  rows: readonly Record<string, unknown>[],
  label: string
): void {
  const violations = findWireSafetyViolations(rows);
  if (violations.length > 0) {
    const first = present(violations[0], 'violations[0]');
    throw new Error(
      `${label}: wire-safety ${first.reason} at ${first.path} (${violations.length} total)`
    );
  }
  try {
    JSON.stringify(rows);
  } catch (err: unknown) {
    throw new Error(
      `${label}: JSON.stringify failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export function assertWireSafeRunResult(
  result: RunResult,
  label: string
): void {
  if (typeof result.changes !== 'number' || !Number.isFinite(result.changes)) {
    throw new Error(
      `${label}: RunResult.changes must be finite number, got ${typeof result.changes}`
    );
  }
  if (
    typeof result.lastInsertRowid !== 'number' ||
    !Number.isFinite(result.lastInsertRowid)
  ) {
    throw new Error(
      `${label}: RunResult.lastInsertRowid must be finite number, got ${typeof result.lastInsertRowid}`
    );
  }
  if (typeof result.changes === 'bigint') {
    throw new Error(`${label}: RunResult.changes is bigint`);
  }
}
