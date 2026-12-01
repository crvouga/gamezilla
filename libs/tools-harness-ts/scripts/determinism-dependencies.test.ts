import { expect, test } from 'bun:test';
import { dependencyViolations } from './determinism-dependencies';

test('id, date and random libraries are refused in every package and dependency kind', () => {
  for (const kind of ['dependencies', 'devDependencies', 'peerDependencies'])
    expect(
      dependencyViolations('pkgs/a-shared-ts', { [kind]: { uuid: '9' } })
    ).toEqual([expect.stringContaining('depends on uuid')]);
  for (const name of ['nanoid', 'ulid', 'moment', 'dayjs', 'luxon', 'lodash'])
    expect(
      dependencyViolations('libs/a-server-ts', {
        dependencies: { [name]: '1' },
      })
    ).toHaveLength(1);
});

test('a driver with a clock of its own is confined to the package that wraps it', () => {
  expect(
    dependencyViolations('pkgs/auth-inhouse-server-ts', {
      dependencies: { jose: '6' },
    })
  ).toEqual([]);
  expect(
    dependencyViolations('libs/chess-shared-ts', {
      dependencies: { jose: '6' },
    })
  ).toEqual([expect.stringContaining('only pkgs/auth-inhouse-server-ts')]);
});

test('ordinary dependencies and workspace packages pass', () => {
  expect(
    dependencyViolations('pkgs/a-shared-ts', {
      dependencies: { '@pkgs/clock-shared-ts': 'workspace:*', 'solid-js': '2' },
    })
  ).toEqual([]);
});
