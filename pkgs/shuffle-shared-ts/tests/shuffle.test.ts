import { expect, test } from 'bun:test';

import { shuffle, type RandomSource } from '@pkgs/shuffle-shared-ts/shuffle';

function sequence(values: readonly number[]): RandomSource {
  let cursor = 0;
  return (exclusive) => {
    const next = values[cursor];
    cursor += 1;
    if (next === undefined) {
      throw new Error(`random sequence exhausted at bound ${exclusive}`);
    }
    return next;
  };
}

test('an empty list returns an empty list without drawing', () => {
  let draws = 0;
  const random: RandomSource = () => {
    draws += 1;
    return 0;
  };
  expect(shuffle([], random)).toEqual([]);
  expect(draws).toBe(0);
});

test('a single item is unchanged and draws nothing', () => {
  let draws = 0;
  const random: RandomSource = () => {
    draws += 1;
    return 0;
  };
  expect(shuffle(['only'], random)).toEqual(['only']);
  expect(draws).toBe(0);
});

test('the same list and the same random sequence return the same result', () => {
  const items = ['a', 'b', 'c', 'd'];
  const draws = [3, 0, 1];
  expect(shuffle(items, sequence(draws))).toEqual(
    shuffle(items, sequence(draws))
  );
});

test('a known random sequence produces a known permutation', () => {
  expect(shuffle(['a', 'b', 'c'], sequence([0, 0]))).toEqual(['b', 'c', 'a']);
});

test('drawing the last index each time keeps the original order', () => {
  const items = [1, 2, 3, 4];
  const random: RandomSource = (exclusive) => exclusive - 1;
  expect(shuffle(items, random)).toEqual([1, 2, 3, 4]);
});

test('the result is a permutation and the input is unchanged', () => {
  const items = ['x', 'y', 'y', 'z'];
  const result = shuffle(items, sequence([2, 0, 1]));
  expect(items).toEqual(['x', 'y', 'y', 'z']);
  expect([...result].sort()).toEqual([...items].sort());
});

test('a different random sequence can return a different order', () => {
  const items = ['a', 'b', 'c'];
  expect(shuffle(items, sequence([0, 0]))).not.toEqual(
    shuffle(items, sequence([2, 1]))
  );
});
