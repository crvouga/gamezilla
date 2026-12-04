import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { assertKeywordRecord } from '@pkgs/keyword-shared-ts/keyword';
import type { KvRecord } from './interface';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assertKvRecord(
  a: Assert,
  value: unknown,
  label: string
): asserts value is KvRecord {
  a.ok(isPlainRecord(value), `${label} must be a plain record`);
  assertKeywordRecord(a, value, label);
}

export function parseKvRecordFromUnknown(
  a: Assert,
  raw: unknown,
  label: string
): KvRecord {
  let v: unknown = raw;
  if (typeof v === 'string') {
    const s = v;
    try {
      v = JSON.parse(s) as unknown;
    } catch {
      a.fail(`${label}: JSON parse failed`, {
        raw: s.slice(0, 200),
      });
    }
  }
  assertKvRecord(a, v, label);
  return v;
}
