import type {
  NdjsonErrorFrame,
  NdjsonFrame,
} from '@pkgs/ndjson-shared-ts/frames';

export type NdjsonErrorMapper = (
  index: number,
  error: unknown
) => NdjsonErrorFrame;

export async function* streamParallelIndexed<T>(
  count: number,
  runAtIndex: (index: number) => Promise<T>,
  mapError: NdjsonErrorMapper
): AsyncIterable<NdjsonFrame<T>> {
  type Pending = Promise<
    | { readonly index: number; readonly ok: true; readonly result: T }
    | { readonly index: number; readonly ok: false; readonly error: unknown }
  >;
  const pending = new Map<number, Pending>();
  for (let i = 0; i < count; i++) {
    const index = i;
    const p: Pending = runAtIndex(index)
      .then((result) => ({ index, ok: true as const, result }))
      .catch((error: unknown) => ({ index, ok: false as const, error }));
    pending.set(index, p);
  }
  // Each pass settles exactly one pending attempt, and `pending` starts with
  // one entry per index below `count`, so this bound is exact.
  for (let settled = 0; settled < count; settled++) {
    const winner = await Promise.race(pending.values());
    pending.delete(winner.index);
    if (!winner.ok) {
      yield mapError(winner.index, winner.error);
      continue;
    }
    if (winner.result === undefined) continue;
    yield {
      frame: 'result',
      index: winner.index,
      result: winner.result,
    };
  }
  yield { frame: 'end' };
}
