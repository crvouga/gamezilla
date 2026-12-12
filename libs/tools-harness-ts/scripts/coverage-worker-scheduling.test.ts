import { expect, test } from 'bun:test';
import { coverageQueue, parseOptions } from './verify-coverage';

test('regression: coverage-worker-contention — instrumented suites run serially by default', () => {
  expect(parseOptions([], { VERIFY_COVERAGE_JOBS: '2' }).jobs).toBe(2);
  expect(parseOptions(['--jobs=1'], { VERIFY_COVERAGE_JOBS: '2' }).jobs).toBe(
    1
  );
  expect(parseOptions([]).jobs).toBe(1);
  expect(parseOptions(['--jobs=2']).jobs).toBe(2);
  expect(parseOptions(['--jobs', '3']).jobs).toBe(3);
});

test('hosted coverage bounds worker counts and keeps explicit overrides', () => {
  expect(parseOptions([], { VERIFY_COVERAGE_JOBS: '3' }).jobs).toBe(3);
  expect(parseOptions([], { VERIFY_COVERAGE_JOBS: '30' }).jobs).toBe(1);
  expect(parseOptions(['--jobs=1'], { VERIFY_COVERAGE_JOBS: '3' }).jobs).toBe(
    1
  );
});

test('parallel coverage starts long suites first without splitting batches or dropping unknowns', () => {
  const item = (name: string) => ({ plan: { name } });
  const first = [item('small')];
  const other = [item('other')];
  const mixed = [item('tiny'), item('@libs/games-harness-ts')];
  const longest = [item('@pkgs/outbox-formal-harness-ts')];
  const input = [first, mixed, other, longest];
  expect(coverageQueue(input, 3)).toEqual([longest, mixed, first, other]);
  expect(coverageQueue(input, 1)).toEqual([first, mixed, other, longest]);
});
