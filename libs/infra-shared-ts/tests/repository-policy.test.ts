import { expect, test } from 'bun:test';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import {
  repositoryPolicyDenials,
  repositoryPolicyEnvironment,
  repositoryPolicyPlanArgs,
  repositoryPolicyRetirementDenials,
  validateRepositoryPolicy,
} from '@libs/infra-shared-ts/repository-policy';
import { movedSources } from '@libs/infra-shared-ts/retirement';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const paths = { tofuDir: '/tofu', cacheDir: '/cache' };

function plan(address: string, actions: readonly string[]): PlanJson {
  return {
    resource_changes: [
      {
        address,
        mode: 'managed',
        type: 'github_repository',
        change: { actions },
      },
    ],
  };
}

test('CI repository policy needs only administration and encrypted state credentials', () => {
  const { env, missing } = repositoryPolicyEnvironment(
    {
      GITHUB_ADMIN_TOKEN: 'admin',
      TOFU_STATE_PASSPHRASE: 'pass',
      TOFU_STATE_ACCESS_KEY_ID: 'state',
      TOFU_STATE_SECRET_ACCESS_KEY: 'secret',
    },
    paths
  );
  expect(missing).toEqual([]);
  expect(env['GITHUB_TOKEN']).toBe('admin');
  expect(env['CLOUDFLARE_API_TOKEN']).toBeUndefined();
  expect(repositoryPolicyEnvironment({}, paths).missing).toHaveLength(4);
  const args = repositoryPolicyPlanArgs(paths);
  expect(args).toContain(
    '-target=module.repository.github_repository_ruleset.main'
  );
  expect(args.some((arg) => arg.includes('github_actions_variable'))).toBe(
    false
  );
});

test('saved plans cannot escape the repository scope or destroy configuration', () => {
  for (const actions of [['delete'], ['delete', 'create'], ['forget']])
    expect(
      repositoryPolicyDenials(
        plan('module.repository.github_repository.this', actions)
      )
    ).toHaveLength(1);
  for (const address of [
    'module.ci_identity.infisical_identity.ci',
    'module.repository.github_actions_variable.this["SECRETS_PROJECT_ID"]',
    'module.repository.github_repository.this_other',
  ])
    expect(repositoryPolicyDenials(plan(address, ['update']))).toHaveLength(1);
  for (const actions of [['create'], ['update'], ['no-op']])
    expect(
      repositoryPolicyDenials(
        plan('module.repository.github_repository.this', actions)
      )
    ).toEqual([]);
  expect(
    repositoryPolicyDenials(plan('module.state.bucket', ['no-op']))
  ).toEqual([]);
});

test('repository policy cannot destroy or bootstrap another stack', () => {
  for (const command of ['plan', 'apply', 'drift'])
    expect(() => validateRepositoryPolicy(command, 'bootstrap')).not.toThrow();
  expect(() => validateRepositoryPolicy('destroy', 'bootstrap')).toThrow();
  expect(() => validateRepositoryPolicy('apply', 'fleet')).toThrow();
});

test('a missing or blank administration secret cannot fall back to the workflow token', () => {
  for (const token of [undefined, '', '  ']) {
    const { env, missing } = repositoryPolicyEnvironment(
      {
        GITHUB_ADMIN_TOKEN: token,
        GITHUB_TOKEN: 'workflow-token',
        TOFU_STATE_PASSPHRASE: 'pass',
        TOFU_STATE_ACCESS_KEY_ID: 'state',
        TOFU_STATE_SECRET_ACCESS_KEY: 'secret',
      },
      paths
    );
    expect(missing).toEqual(['GITHUB_ADMIN_TOKEN']);
    expect(env['GITHUB_TOKEN']).toBeUndefined();
  }
});

test('no destructive action is ever admitted to the repository apply scope', () => {
  assertProperty(
    'configuration reconciliation never destroys resources',
    fc.property(
      fc.oneof(
        fc.constant('module.repository.github_repository.this'),
        fc.string()
      ),
      fc.array(fc.constantFrom('create', 'update', 'no-op'), { maxLength: 4 }),
      fc.constantFrom('delete', 'forget'),
      (address, accompanying, destructive) => {
        expect(
          repositoryPolicyDenials(plan(address, [destructive, ...accompanying]))
        ).toHaveLength(1);
        expect(
          repositoryPolicyDenials(plan(address, [...accompanying, destructive]))
        ).toHaveLength(1);
      }
    )
  );
});

// regression: repository-policy-retirement-pulls-infisical
test('repository policy retires only moves its GitHub-only graph already holds', () => {
  const moved = movedSources([
    'moved {\n  from = module.repository.github_issue_label.this["old"]\n  to   = github_issue_label.retired["old"]\n}\n',
    'moved {\n  from = module.repository.github_actions_variable.this["AWS_ROLE_ARN"]\n  to   = github_actions_variable.retired_aws["AWS_ROLE_ARN"]\n}\n',
    'removed {\n  from = module.aws_ci\n  lifecycle {\n    destroy = false\n  }\n}\n',
  ]);
  expect(moved).toEqual([
    'module.repository.github_issue_label.this["old"]',
    'module.repository.github_actions_variable.this["AWS_ROLE_ARN"]',
  ]);
  expect(repositoryPolicyRetirementDenials(moved)).toEqual([
    'module.repository.github_actions_variable.this["AWS_ROLE_ARN"]: repository policy cannot retire a move outside its GitHub-only scope',
  ]);
});
