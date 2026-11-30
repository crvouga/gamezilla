import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { assertKeywordRecord } from '@pkgs/keyword-shared-ts/keyword';
import type { KvRecord } from './interface';

export function assertKvRecord(
  a: Assert,
  value: unknown,
  label: string
): asserts value is KvRecord {
  assertKeywordRecord(a, value as Record<string, unknown>, label);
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
  return v as KvRecord;
}
