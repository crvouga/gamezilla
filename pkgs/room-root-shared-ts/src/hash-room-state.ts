import type { RoomState } from './types';
import { buildValueTree, defineOwnMember, type ValueTask } from './value-tree';

type Place = ValueTask['place'];

export function canonicalRoomJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  return buildValueTree(value, expandCanonical);
}

function expandCanonical(task: ValueTask): readonly ValueTask[] {
  const { source, place } = task;
  if (source === undefined) {
    place(null);
    return [];
  }
  if (source === null || typeof source !== 'object') {
    place(source);
    return [];
  }
  if (Array.isArray(source)) return expandCanonicalArray(source, place);
  return expandCanonicalRecord(source, place);
}

function expandCanonicalArray(
  entries: readonly unknown[],
  place: Place
): readonly ValueTask[] {
  const out = new Array<unknown>(entries.length);
  place(out);
  return entries.map((entry, index) => ({
    source: entry,
    place: (value: unknown) => {
      out[index] = value;
    },
  }));
}

function expandCanonicalRecord(
  record: object,
  place: Place
): readonly ValueTask[] {
  const out: Record<string, unknown> = {};
  place(out);
  return Object.keys(record)
    .sort()
    .flatMap((key): ValueTask[] => {
      const value: unknown = Reflect.get(record, key);
      if (value === undefined) return [];
      return [
        {
          source: value,
          place: (placed: unknown) => defineOwnMember(out, key, placed),
        },
      ];
    });
}

const FNV_OFFSET_HIGH = 0xcbf29ce4;
const FNV_OFFSET_LOW = 0x84222325;
const FNV_PRIME_HIGH = 0x100;
const FNV_PRIME_LOW = 0x1b3;
const WORD_BASE = 2 ** 32;

export function fnv1a64Hex(text: string): string {
  let high = FNV_OFFSET_HIGH;
  let low = FNV_OFFSET_LOW;
  for (let i = 0; i < text.length; i++) {
    low = (low ^ text.charCodeAt(i)) >>> 0;
    const lowProduct = low * FNV_PRIME_LOW;
    const carry = Math.floor(lowProduct / WORD_BASE);
    high =
      (carry +
        Math.imul(high, FNV_PRIME_LOW) +
        Math.imul(low, FNV_PRIME_HIGH)) >>>
      0;
    low = lowProduct >>> 0;
  }
  return high.toString(16).padStart(8, '0') + low.toString(16).padStart(8, '0');
}

export function hashRoomState(state: RoomState): string {
  return fnv1a64Hex(canonicalRoomJson(state));
}
