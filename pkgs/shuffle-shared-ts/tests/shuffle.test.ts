import { describe, expect, test } from 'bun:test';
import { shuffle } from '@pkgs/shuffle-shared-ts/shuffle';

function units(values: readonly number[]): () => number {
  const pending = [...values];
  return () => {
    const next = pending.shift();
    if (next === undefined) {
      throw new Error('the random sequence was exhausted');
    }
    return next;
  };
}

describe('shuffle', () => {
  test('an empty list stays empty and draws no random values', () => {
    let draws = 0;
    const result = shuffle([], () => {
      draws += 1;
      return 0;
    });
    expect(result).toEqual([]);
    expect(draws).toBe(0);
  });

  test('one item stays in place and draws no random values', () => {
    let draws = 0;
    const result = shuffle(['only'], () => {
      draws += 1;
      return 0;
    });
    expect(result).toEqual(['only']);
    expect(draws).toBe(0);
  });

  test('the input list is left unchanged', () => {
    const input = ['a', 'b', 'c'];
    shuffle(input, units([0, 0]));
    expect(input).toEqual(['a', 'b', 'c']);
  });

  test('the same list and the same random sequence return the same order', () => {
    const input = ['a', 'b', 'c', 'd'];
    const first = shuffle(input, units([0, 0, 0]));
    const second = shuffle(input, units([0, 0, 0]));
    expect(first).toEqual(second);
    expect(first).toEqual(['b', 'c', 'd', 'a']);
  });

  test('a different random sequence can return a different order', () => {
    const input = ['a', 'b', 'c'];
    const low = shuffle(input, units([0, 0]));
    const high = shuffle(input, units([0.99, 0.99]));
    expect(low).toEqual(['b', 'c', 'a']);
    expect(high).toEqual(['a', 'b', 'c']);
  });

  test('every result is a permutation of the input', () => {
    const input = [1, 1, 2, 3];
    const result = shuffle(input, units([0.2, 0.7, 0.1]));
    expect([...result].sort()).toEqual([...input].sort());
  });

  test('an explicit undefined entry is preserved', () => {
    const result = shuffle([undefined, 'a'], units([0]));
    expect(result).toEqual(['a', undefined]);
  });
});
