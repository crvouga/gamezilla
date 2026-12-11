import { expect, test } from 'bun:test';
import { workspaceLockChanges } from './pr-lock-scope';

const base = {
  lockfileVersion: 2,
  workspaces: { '': { name: 'root' }, 'pkgs/a': { name: '@pkgs/a' } },
  packages: {
    external: ['external@1', '', {}, 'sha'],
    '@pkgs/a': ['@pkgs/a@workspace:pkgs/a'],
  },
};
const added = {
  ...base,
  workspaces: {
    ...base.workspaces,
    'pkgs/b': { name: '@pkgs/b', dependencies: { '@pkgs/a': 'workspace:*' } },
  },
  packages: { ...base.packages, '@pkgs/b': ['@pkgs/b@workspace:pkgs/b'] },
};
function scope(after: unknown): string[] | null {
  return workspaceLockChanges(JSON.stringify(base), JSON.stringify(after));
}
test('workspace additions and dependency edits are scoped to their owners', () => {
  expect(scope(added)).toEqual(['pkgs/b']);
  expect(
    scope({
      ...base,
      workspaces: {
        ...base.workspaces,
        'pkgs/a': { name: '@pkgs/a', dependencies: { external: '1' } },
      },
    })
  ).toEqual(['pkgs/a']);
  expect(scope(base)).toEqual([]);
});
test('external resolution, root configuration and format changes retain full verification', () => {
  for (const after of [
    { ...added, packages: { ...added.packages, external: ['external@2'] } },
    { ...added, packages: { ...added.packages, another: ['another@1'] } },
    { ...added, workspaces: { ...added.workspaces, '': { name: 'changed' } } },
    { ...added, lockfileVersion: 3 },
    { ...added, trustedDependencies: ['external'] },
    { ...added, packages: {} },
    { ...added, workspaces: { '': { name: 'root' } } },
    { ...added, packages: { ...added.packages, '@pkgs/b': ['external@1'] } },
  ])
    expect(scope(after)).toBeNull();
  expect(workspaceLockChanges('broken', '{}')).toBeNull();
});
