import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';

import { assertKvRecord } from './assert-kv-record';
import type { KvRecord } from './interface';

export type KvStateCodec<T> = {
  decode: (record: KvRecord) => T | undefined;
  encode: (value: T) => KvRecord;
};

function makeRecord(
  valueAttr: Keyword,
  value: unknown,
  label: string
): KvRecord {
  const record = { [valueAttr]: value } as KvRecord;
  assertKvRecord(hotAssert(), record, label);
  return record;
}

export function booleanKvCodec(valueAttr: Keyword): KvStateCodec<boolean> {
  return {
    decode(record) {
      const v = record[valueAttr];
      return typeof v === 'boolean' ? v : undefined;
    },
    encode(value) {
      return makeRecord(valueAttr, value, 'booleanKvCodec encode');
    },
  };
}

export function enumKvCodec<T extends string>(
  valueAttr: Keyword,
  allowed: readonly T[]
): KvStateCodec<T> {
  const allowedSet = new Set<string>(allowed);
  return {
    decode(record) {
      const v = record[valueAttr];
      if (typeof v !== 'string') return undefined;
      if (!allowedSet.has(v)) return undefined;
      return v as T;
    },
    encode(value) {
      return makeRecord(valueAttr, value, 'enumKvCodec encode');
    },
  };
}

export function jsonKvCodec<T>(
  valueAttr: Keyword,
  isT: (v: unknown) => v is T
): KvStateCodec<T> {
  return {
    decode(record) {
      const v = record[valueAttr];
      return isT(v) ? v : undefined;
    },
    encode(value) {
      return makeRecord(valueAttr, value, 'jsonKvCodec encode');
    },
  };
}
