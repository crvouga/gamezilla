import { expect, test } from 'bun:test';
import {
  boundedAttempts,
  boundedAttemptsAsync,
  boundedWalk,
} from '@pkgs/async-root-shared-ts/bounded-iteration';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

type Tree = { readonly id: number; readonly kids: readonly Tree[] };

const leaf = (id: number): Tree => ({ id, kids: [] });

test('a walk visits a tree in pre-order and reports completion', () => {
  const tree: Tree = {
    id: 1,
    kids: [{ id: 2, kids: [leaf(3)] }, leaf(4)],
  };
  const order: number[] = [];
  const outcome = boundedWalk(
    [tree],
    (node) => node.kids,
    (node) => order.push(node.id),
    10
  );
  expect(order).toEqual([1, 2, 3, 4]);
  expect(outcome).toEqual({ visited: 4, complete: true });
});

test('a walk stops at its limit and says it did not finish', () => {
  const wide = Array.from({ length: 100 }, (_, id) => leaf(id));
  const outcome = boundedWalk(
    wide,
    () => [],
    () => undefined,
    10
  );
  expect(outcome).toEqual({ visited: 10, complete: false });
});

test('a walk of exactly the limit is complete', () => {
  const outcome = boundedWalk(
    [leaf(1), leaf(2)],
    () => [],
    () => undefined,
    2
  );
  expect(outcome).toEqual({ visited: 2, complete: true });
});

test('a cyclic structure ends at the limit instead of looping', () => {
  const outcome = boundedWalk(
    [0],
    (n) => [n + 1],
    () => undefined,
    50
  );
  expect(outcome.complete).toBe(false);
  expect(outcome.visited).toBe(50);
});

test('a limit that is not a positive integer is refused', () => {
  for (const limit of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() =>
      boundedWalk(
        [1],
        () => [],
        () => undefined,
        limit
      )
    ).toThrow(RangeError);
    expect(() => boundedAttempts(limit, () => 1)).toThrow(RangeError);
  }
});

test('attempts stop at the first result', () => {
  const seen: number[] = [];
  const found = boundedAttempts(5, (index) => {
    seen.push(index);
    return index === 2 ? 'ready' : undefined;
  });
  expect(found).toBe('ready');
  expect(seen).toEqual([0, 1, 2]);
});

test('attempts give up after their limit', () => {
  let calls = 0;
  expect(
    boundedAttempts(3, () => {
      calls += 1;
      return undefined;
    })
  ).toBeUndefined();
  expect(calls).toBe(3);
});

test('async attempts are bounded the same way', async () => {
  let calls = 0;
  const result = await boundedAttemptsAsync(4, async () => {
    calls += 1;
    return undefined;
  });
  expect(result).toBeUndefined();
  expect(calls).toBe(4);
  expect(
    await boundedAttemptsAsync(4, async (i) => (i === 1 ? i : undefined))
  ).toBe(1);
});

function childDepths(depth: number, fanouts: readonly number[]): number[] {
  return Array.from(
    { length: fanouts[depth % fanouts.length] ?? 0 },
    () => depth + 1
  );
}

test('a walk never visits more nodes than its limit, whatever the shape', () => {
  assertProperty(
    'bounded walk',
    fc.property(
      fc.integer({ min: 1, max: 200 }),
      fc.array(fc.nat(5), { minLength: 1, maxLength: 40 }),
      (limit, fanouts) => {
        let visits = 0;
        const outcome = boundedWalk(
          [0],
          (depth) => childDepths(depth, fanouts),
          () => {
            visits += 1;
          },
          limit
        );
        expect(visits).toBeLessThanOrEqual(limit);
        expect(outcome.visited).toBe(visits);
      }
    )
  );
});
