import { expect, test } from 'bun:test';
import { requireReleaseWorkflow } from '@libs/infra-server-ts/release-context';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const RELEASE = {
  GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'owner/repository',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_WORKFLOW_REF:
    'owner/repository/.github/workflows/deploy.yml@refs/heads/main',
  GITHUB_EVENT_NAME: 'push',
};

test('changing any identity binding cannot authorize the Release context', () => {
  const mutation = fc
    .constantFrom(
      'GITHUB_ACTIONS',
      'GITHUB_REPOSITORY',
      'GITHUB_REF',
      'GITHUB_WORKFLOW_REF'
    )
    .chain((field) =>
      fc.tuple(
        fc.constant(field),
        fc.string().filter((value) => value !== RELEASE[field])
      )
    );
  assertProperty(
    'release-context-identity-bindings',
    fc.property(mutation, ([field, value]) => {
      expect(() =>
        requireReleaseWorkflow({ ...RELEASE, [field]: value })
      ).toThrow('Release workflow on main');
    })
  );
});

test('forward deployment and on-demand rollback use the Release workflow', () => {
  expect(() => requireReleaseWorkflow(RELEASE)).not.toThrow();
  expect(() =>
    requireReleaseWorkflow({
      ...RELEASE,
      GITHUB_EVENT_NAME: 'workflow_dispatch',
    })
  ).not.toThrow();
});

// regression: cd-local-deployment-side-channel
test('local releases, other workflows, pull requests and non-main refs are refused', () => {
  for (const environment of [
    {},
    { ...RELEASE, GITHUB_ACTIONS: 'false' },
    { ...RELEASE, GITHUB_REPOSITORY: undefined },
    { ...RELEASE, GITHUB_REF: 'refs/heads/feature/change' },
    {
      ...RELEASE,
      GITHUB_WORKFLOW_REF:
        'owner/repository/.github/workflows/health.yml@refs/heads/main',
    },
    {
      ...RELEASE,
      GITHUB_WORKFLOW_REF:
        'owner/repository/.github/workflows/deploy.yml@refs/heads/feature/change',
    },
    { ...RELEASE, GITHUB_EVENT_NAME: 'pull_request' },
  ]) {
    expect(() => requireReleaseWorkflow(environment)).toThrow(
      'Release workflow on main'
    );
  }
});
