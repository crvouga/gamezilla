import type { RoomState } from './types';

export function canonicalRoomJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const n = value.length;
    const out = new Array<unknown>(n);
    for (let i = 0; i < n; i++) out[i] = sortValue(value[i]);
    return out;
  }
  return sortRecord(value as Record<string, unknown>);
}

function sortRecord(obj: Record<string, unknown>): Record<string, unknown> {
  const keys = Object.keys(obj).sort();
  const out: Record<string, unknown> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const v = obj[key];
    if (v === undefined) continue;
    if (key === '__proto__') {
      Object.defineProperty(out, key, {
        value: sortValue(v),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    } else {
      out[key] = sortValue(v);
    }
  }
  return out;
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
