import { type Accessor, createMemo, merge } from 'solid-js';
import type { FramePlaySeat, FrameTable } from './game-frame-view-types';

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  )
    return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every(
    (key) => Object.hasOwn(right, key) && sameValue(left[key], right[key])
  );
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
  return merge(props, {
    get table() {
      return table();
    },
  }) as P;
}
