import { describe, expect, test } from 'bun:test';
import { shuffle } from '@pkgs/shuffle-shared-ts/shuffle';

function sequence(values: readonly number[]): () => number {
  const pending = [...values];
  return () => {
    const next = pending.shift();
    if (next === undefined) throw new Error('random sequence exhausted');
    return next;
  };
}

describe('shuffle', () => {
  test('empty input returns an empty list', () => {
    expect(shuffle([], () => 0)).toEqual([]);
  });

  test('a single item is returned unchanged', () => {
    expect(shuffle(['only'], () => 0)).toEqual(['only']);
  });

  test('the input list is left unchanged', () => {
    const items = ['a', 'b', 'c'];
    shuffle(items, sequence([0, 0]));
    expect(items).toEqual(['a', 'b', 'c']);
  });

  test('the same list and random sequence return the same result', () => {
    const items = ['a', 'b', 'c', 'd'];
    const draws = [0, 0.9, 0.1];
    expect(shuffle(items, sequence(draws))).toEqual(
      shuffle(items, sequence(draws))
    );
  });

  test('each draw selects an index inside the remaining span', () => {
    expect(shuffle(['a', 'b', 'c'], sequence([0, 0]))).toEqual(['b', 'c', 'a']);
    expect(shuffle(['a', 'b', 'c'], sequence([0.999, 0.999]))).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});
