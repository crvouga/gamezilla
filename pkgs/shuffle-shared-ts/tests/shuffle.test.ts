import { describe, expect, test } from 'bun:test';
import { shuffle, type RandomSource } from '@pkgs/shuffle-shared-ts/shuffle';

function sequence(values: readonly number[]): RandomSource {
  let index = 0;
  return () => {
    const next = values[index];
    index += 1;
    if (next === undefined) {
      throw new Error('random sequence exhausted');
    }
    return next;
  };
}

describe('shuffle', () => {
  test('empty input returns an empty list', () => {
    expect(shuffle([], () => 0)).toEqual([]);
  });

  test('the same list and the same random sequence return the same result', () => {
    const items = ['a', 'b', 'c', 'd'];
    const draws = [0.9, 0.1, 0.5];
    const first = shuffle(items, sequence(draws));
    const second = shuffle(items, sequence(draws));
    expect(first).toEqual(second);
    expect(first).toEqual(['c', 'b', 'a', 'd']);
  });

  test('does not mutate the input', () => {
    const items = [1, 2, 3];
    shuffle(items, sequence([0.9, 0.9]));
    expect(items).toEqual([1, 2, 3]);
  });

  test('returns a permutation of the input', () => {
    const items = [1, 2, 3, 4];
    const result = [...shuffle(items, sequence([0.2, 0.8, 0.1]))];
    expect(result.sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
  });

  test('a one-element list is unchanged and draws no random value', () => {
    let draws = 0;
    const random: RandomSource = () => {
      draws += 1;
      return 0;
    };
    expect(shuffle(['only'], random)).toEqual(['only']);
    expect(draws).toBe(0);
  });
});
