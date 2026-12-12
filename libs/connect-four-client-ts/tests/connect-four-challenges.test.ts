import { expect, test } from 'bun:test';
import { tacticalChallenges } from '../src/connect-four-challenges';

test('either forcing continuation wins and invalid moves are rejected', () => {
  const step = tacticalChallenges.find((s) => s.id === 'force-reply');
  if (!step) throw new Error('missing challenge');
  const start = step.initial();
  const first = step.play(start, '2', 0);
  if (!first) throw new Error('missing reply');
  expect(step.play(start, '2', 0)).toBe(first);
  for (const action of ['0', '7', '-1'])
    expect(step.play(start, action, 0)).toBeNull();
  expect(step.play(first, '2', 1)).toBeNull();
  for (const [second, last] of [
    ['1', '3'],
    ['3', '1'],
  ] as const) {
    const branch = step.play(first, second, 1);
    if (!branch) throw new Error('missing branch');
    expect(step.reachedGoal?.(branch, 2)).toBe(false);
    const win = step.play(branch, last, 2);
    if (!win) throw new Error('missing win');
    expect(step.reachedGoal?.(win, 3)).toBe(true);
    expect(step.play(win, '0', 3)).toBeNull();
  }
});
