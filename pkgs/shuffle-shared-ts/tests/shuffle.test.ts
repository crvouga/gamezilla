import { describe, expect, test } from 'bun:test';
import { shuffle } from '@pkgs/shuffle-shared-ts/shuffle';

function scripted(draws: readonly number[]): () => number {
  let cursor = 0;
  return () => {
    const draw = draws[cursor] ?? 0;
    cursor += 1;
    return draw;
  };
}

describe('shuffle', () => {
  test('empty input returns an empty list', () => {
    expect(shuffle([], () => 0.5)).toEqual([]);
  });

  test('a one-element list is unchanged and draws no random values', () => {
    let draws = 0;
    const input = ['only'];
    expect(
      shuffle(input, () => {
        draws += 1;
        return 0;
      })
    ).toEqual(['only']);
    expect(draws).toBe(0);
    expect(input).toEqual(['only']);
  });

  test('the same list and the same random sequence return the same result', () => {
    const items = ['a', 'b', 'c', 'd'];
    const draws = [0, 0.9, 0.1];
    expect(shuffle(items, scripted(draws))).toEqual(
      shuffle(items, scripted(draws))
    );
  });

  test('a fixed sequence of zeros rotates the tail onto the front', () => {
    expect(shuffle(['a', 'b', 'c', 'd'], scripted([0, 0, 0]))).toEqual([
      'b',
      'c',
      'd',
      'a',
    ]);
  });

  test('draws at or above 1 leave the list in its original order', () => {
    expect(shuffle([1, 2, 3, 4], scripted([1, 1, 1]))).toEqual([1, 2, 3, 4]);
  });

  test('the result is a permutation and the input is not mutated', () => {
    const input = ['k', 'k', undefined, 'q'];
    const result = shuffle(input, scripted([0.2, 0.8, 0.1]));
    expect(result.slice().sort()).toEqual(['k', 'k', undefined, 'q'].sort());
    expect(input).toEqual(['k', 'k', undefined, 'q']);
  });
});
