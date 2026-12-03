import { describe, expect, test } from 'bun:test';
import { shuffle } from '@pkgs/shuffle-shared-ts/shuffle';

function sequence(values: readonly number[]): () => number {
  let cursor = 0;
  return () => {
    const next = values[cursor];
    cursor += 1;
    if (next === undefined) {
      throw new Error('random sequence exhausted');
    }
    return next;
  };
}

describe('shuffle', () => {
  test('returns an empty list for empty input', () => {
    expect(shuffle([], () => 0)).toEqual([]);
  });

  test('returns the only element without drawing a random value', () => {
    let draws = 0;
    const result = shuffle(['only'], () => {
      draws += 1;
      return 0;
    });
    expect(result).toEqual(['only']);
    expect(draws).toBe(0);
  });

  test('keeps the input list unchanged', () => {
    const items = ['a', 'b', 'c'];
    shuffle(items, sequence([0.5, 0]));
    expect(items).toEqual(['a', 'b', 'c']);
  });

  test('returns the same order for the same list and random sequence', () => {
    const items = ['a', 'b', 'c', 'd'];
    const draws = [0.9, 0.1, 0.5];
    expect(shuffle(items, sequence(draws))).toEqual(
      shuffle(items, sequence(draws))
    );
  });

  test('places each draw at the Fisher-Yates index', () => {
    expect(shuffle(['a', 'b', 'c'], sequence([0.5, 0]))).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  test('returns a permutation of the input', () => {
    const items = [1, 2, 3, 4];
    expect(shuffle(items, sequence([0, 0, 0])).toSorted()).toEqual(items);
  });

  test('rejects a random source outside [0, 1)', () => {
    expect(() => shuffle(['a', 'b'], () => 1)).toThrow(
      'shuffle random source must return a number in [0, 1)'
    );
  });
});
