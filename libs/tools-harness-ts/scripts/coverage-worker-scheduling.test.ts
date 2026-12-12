import { expect, test } from 'bun:test';
import { parseOptions } from './verify-coverage';

test('regression: coverage-worker-contention — instrumented suites run serially by default', () => {
  expect(parseOptions([], { VERIFY_COVERAGE_JOBS: '2' }).jobs).toBe(2);
  expect(parseOptions(['--jobs=1'], { VERIFY_COVERAGE_JOBS: '2' }).jobs).toBe(
    1
  );
  expect(parseOptions([]).jobs).toBe(1);
  expect(parseOptions(['--jobs=2']).jobs).toBe(2);
  expect(parseOptions(['--jobs', '3']).jobs).toBe(3);
});
