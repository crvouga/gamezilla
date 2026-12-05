import { expect, test } from 'bun:test';
import { defaultCoverageJobs, parseOptions } from './verify-coverage';

test('coverage defaults to CPU count unless concurrency is explicitly chosen', () => {
  expect(parseOptions([]).jobs).toBe(defaultCoverageJobs());
  expect(parseOptions(['--jobs=2']).jobs).toBe(2);
  expect(parseOptions(['--jobs', '3']).jobs).toBe(3);
});
