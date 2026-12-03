import { describe, expect, test } from 'bun:test';
import { shuffle, type ShuffleRandom } from '@pkgs/shuffle-shared-ts/shuffle';

function sequence(draws: readonly number[]): ShuffleRandom {
  const pending = draws.slice();
  return {
    int(exclusiveUpper) {
      const next = pending.shift();
      if (next === undefined) {
        throw new Error('test random source exhausted');
      }
      if (next < 0 || next >= exclusiveUpper) {
        throw new Error('test random source out of range');
      }
      return next;
    },
  };
}

describe('shuffle', () => {
  test('empty input returns an empty list', () => {
    expect(shuffle([], sequence([]))).toEqual([]);
  });

  test('one item is unchanged', () => {
    expect(shuffle(['only'], sequence([]))).toEqual(['only']);
  });

  test('does not mutate the input', () => {
    const items = ['a', 'b', 'c'];
    shuffle(items, sequence([0, 0]));
    expect(items).toEqual(['a', 'b', 'c']);
  });

  test('the same list and the same random sequence return the same result', () => {
    const items = ['a', 'b', 'c', 'd'];
    const draws = [1, 0, 1];
    expect(shuffle(items, sequence(draws))).toEqual(
      shuffle(items.slice(), sequence(draws))
    );
  });

  test('a different random sequence can return a different order', () => {
    const items = ['a', 'b', 'c'];
    expect(shuffle(items, sequence([0, 0]))).toEqual(['c', 'b', 'a']);
    expect(shuffle(items, sequence([2, 1]))).toEqual(['a', 'b', 'c']);
  });

  test('keeps duplicate values', () => {
    expect(shuffle(['a', 'a', 'b'], sequence([0, 0]))).toEqual(['b', 'a', 'a']);
  });

  test('rejects a random index outside the requested range', () => {
    expect(() => shuffle(['a', 'b'], { int: () => 5 })).toThrow(
      'shuffle: random source must return an integer in [0, exclusiveUpper)'
    );
  });
});
