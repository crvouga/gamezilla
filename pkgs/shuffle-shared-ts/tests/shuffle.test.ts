import { describe, expect, test } from 'bun:test';
import { shuffle } from '@pkgs/shuffle-shared-ts/shuffle';

function sourceOf(values: readonly number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index] ?? 0;
    index += 1;
    return value;
  };
}

describe('shuffle', () => {
  test('an empty list stays empty', () => {
    expect(shuffle([], sourceOf([]))).toEqual([]);
  });

  test('a single item stays in place', () => {
    expect(shuffle(['only'], sourceOf([]))).toEqual(['only']);
  });

  test('the input list is left unchanged', () => {
    const items = ['a', 'b', 'c'];
    shuffle(items, sourceOf([0, 0]));
    expect(items).toEqual(['a', 'b', 'c']);
  });

  test('the same list and random sequence return the same result', () => {
    const items = ['a', 'b', 'c', 'd'];
    const draws = [0.9, 0.1, 0.5];
    expect(shuffle(items, sourceOf(draws))).toEqual(
      shuffle(items, sourceOf(draws))
    );
  });

  test('zero draws swap each tail item to the front', () => {
    expect(shuffle(['a', 'b', 'c'], sourceOf([0, 0]))).toEqual(['b', 'c', 'a']);
  });

  test('the result is a permutation of the input', () => {
    const items = [1, 2, 3, 4, 5];
    const result = shuffle(items, sourceOf([0.2, 0.7, 0.1, 0.9]));
    expect([...result].sort((left, right) => left - right)).toEqual(items);
  });
});
