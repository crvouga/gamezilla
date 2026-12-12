import { expect, test } from 'bun:test';
import {
  cgroupMemoryLimit,
  memoryBudget,
} from '@pkgs/os-server-ts/memory-budget';
import { AGENT_FILES, GIB, probe, SCOPE } from './memory-probe-fixture';

test('the tightest memory.high or memory.max up the cgroup tree wins', () => {
  const read = (path: string) => AGENT_FILES[path];
  expect(cgroupMemoryLimit(read)).toBe(17885253632);
  expect(
    cgroupMemoryLimit((path) =>
      path.endsWith(`${SCOPE}/memory.high`) ? 'max' : read(path)
    )
  ).toBe(19162771456);
  expect(cgroupMemoryLimit(() => undefined)).toBeUndefined();
  expect(
    cgroupMemoryLimit((path) =>
      path === '/proc/self/cgroup' ? '0::/\n' : 'max'
    )
  ).toBeUndefined();
  expect(cgroupMemoryLimit(() => '1:memory:/legacy\n')).toBeUndefined();
});

test('the memory budget is the smallest of runtime, cgroup and RAM limits', () => {
  expect(memoryBudget(probe(AGENT_FILES, 64 * GIB))).toBe(17885253632);
  expect(memoryBudget(probe(AGENT_FILES, 64 * GIB, 12 * GIB))).toBe(12 * GIB);
  expect(memoryBudget(probe({}, 64 * GIB))).toBe(64 * GIB);
  expect(memoryBudget(probe({}, 32 * GIB, Number.MAX_SAFE_INTEGER))).toBe(
    32 * GIB
  );
  expect(memoryBudget(probe(AGENT_FILES, 8 * GIB))).toBe(8 * GIB);
});
