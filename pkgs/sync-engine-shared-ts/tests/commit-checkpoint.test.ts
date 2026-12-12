import { expect, test } from 'bun:test';
import {
  createMonotonicCheckpoint,
  formatCheckpoint,
} from '@pkgs/sync-engine-shared-ts/commit-checkpoint';

test('a six-digit sequence keeps its timestamp prefix', () => {
  expect(formatCheckpoint(0, 1)).toBe('0000001');
  expect(formatCheckpoint(1, 999_999)).toBe('1999999');
  expect(formatCheckpoint(11, 0)).toBe('11000000');
});

test('a sequence past six digits is rejected instead of aliasing another time', () => {
  expect(formatCheckpoint(11, 0)).toBe('11000000');
  expect(() => formatCheckpoint(1, 1_000_000)).toThrow();
});

test('a million checkpoints at one instant never reuse another timestamp', () => {
  const clock = createMonotonicCheckpoint(() => 1);
  let last = '0';
  for (let i = 0; i < 1_000_000; i += 1) last = clock.next();
  expect(last).not.toBe(formatCheckpoint(11, 0));
  const overflow = clock.next();
  expect(BigInt(overflow) > BigInt(last)).toBe(true);
  expect(overflow).not.toBe(formatCheckpoint(11, 0));
});

test('a backwards clock does not rewind the checkpoint', () => {
  let now = 20;
  const clock = createMonotonicCheckpoint(() => now);
  const first = clock.next();
  now = 11;
  const second = clock.next();
  expect(BigInt(second) > BigInt(first)).toBe(true);
});
