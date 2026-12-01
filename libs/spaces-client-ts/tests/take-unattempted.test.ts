import { expect, test } from 'bun:test';
import { takeUnattempted } from '@libs/spaces-client-ts/take-unattempted';

// regression: automatic-space-ending-refusal-reappears-after-dismiss
test('a space the app already tried to end is not tried again', () => {
  const attempted = new Set<string>();
  expect(takeUnattempted(attempted, ['a', 'b'])).toEqual(['a', 'b']);
  expect(takeUnattempted(attempted, ['a', 'b'])).toEqual([]);
  expect(takeUnattempted(attempted, ['b', 'c'])).toEqual(['c']);
});
