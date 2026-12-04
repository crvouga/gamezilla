import { type Accessor, createMemo } from 'solid-js';
import type { FramePlaySeat, FrameTable } from './game-frame-view-types';

type ValuePair = readonly [unknown, unknown];

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function objectPairChildren(left: object, right: object): ValuePair[] | null {
  if (Array.isArray(left) !== Array.isArray(right)) return null;
  const entries = Object.entries(left);
  if (entries.length !== Object.keys(right).length) return null;
  if (!entries.every(([key]) => Object.hasOwn(right, key))) return null;
  return entries.map(
    ([key, value]): ValuePair => [value, Reflect.get(right, key)]
  );
}

function sameValue(a: unknown, b: unknown): boolean {
  const pending: ValuePair[] = [[a, b]];
  for (const [left, right] of pending) {
    if (Object.is(left, right)) continue;
    if (!isObject(left) || !isObject(right)) return false;
    const children = objectPairChildren(left, right);
    if (children === null) return false;
    pending.push(...children);
  }
  return true;
}

export function sameSeat(a: FramePlaySeat, b: FramePlaySeat): boolean {
  return sameValue(a, b);
}

export function stableFrameTable(
  table: Accessor<FrameTable>
): Accessor<FrameTable> {
  let previous = new Map<string, FramePlaySeat>();
  return createMemo(() => {
    const next = table();
    const kept = new Map<string, FramePlaySeat>();
    const keep = (seat: FramePlaySeat): FramePlaySeat => {
      const before = previous.get(seat.side);
      const chosen =
        before !== undefined && sameSeat(before, seat) ? before : seat;
      kept.set(seat.side, chosen);
      return chosen;
    };
    const near = next.near === null ? null : keep(next.near);
    const others = next.others.map(keep);
    previous = kept;
    return { ...next, near, others };
  });
}

export function withStableTable<P extends { readonly table: FrameTable }>(
  props: P
): P {
  const table = stableFrameTable(() => props.table);
  return new Proxy(props, {
    get(target, key, receiver) {
      return key === 'table' ? table() : Reflect.get(target, key, receiver);
    },
  });
}
