import { describe, expect, test } from 'bun:test';
import { shuffle, type RandomSource } from '@pkgs/shuffle-shared-ts/shuffle';

function scripted(draws: readonly number[]): RandomSource {
  let index = 0;
  return () => {
    const next = draws[index];
    index += 1;
    if (next === undefined) {
      throw new Error('random sequence exhausted');
    }
    return next;
  };
}

describe('shuffle', () => {
  test('empty input returns an empty list', () => {
    expect(shuffle([], scripted([]))).toEqual([]);
  });

  test('a single item is unchanged', () => {
    expect(shuffle(['only'], scripted([]))).toEqual(['only']);
  });

  test('does not mutate the input list', () => {
    const items = [1, 2, 3];
    shuffle(items, scripted([0, 0]));
    expect(items).toEqual([1, 2, 3]);
  });

  test('the same list and random sequence return the same result', () => {
    const items = ['a', 'b', 'c', 'd'];
    const draws = [0.1, 0.9, 0.0];
    expect(shuffle(items, scripted(draws))).toEqual(
      shuffle(items, scripted(draws))
    );
  });

  test('a scripted sequence produces a known permutation', () => {
    // i=3 draws 0 -> swap 3 with 0: [d, b, c, a]
    // i=2 draws 0.99 -> index 2 -> no swap
    // i=1 draws 0.5 -> index 1 -> no swap
    expect(shuffle(['a', 'b', 'c', 'd'], scripted([0, 0.99, 0.5]))).toEqual([
      'd',
      'b',
      'c',
      'a',
    ]);
  });

  test('a different random sequence can return a different order', () => {
    const items = ['a', 'b', 'c', 'd'];
    const first = shuffle(items, scripted([0, 0.99, 0.5]));
    const second = shuffle(items, scripted([0.9, 0, 0]));
    expect(first).not.toEqual(second);
  });
});
