import type { PlanJson } from './plan-policy';
import type { PlanOptions, Stack, TofuPaths } from './tofu-command';
import { planArgs, tofuCredentialEnvironment } from './tofu-command';

const TARGET = { stack: 'bootstrap' as const, env: null };
/** Variables depend on cloud identity resources, so CI deliberately leaves them to bootstrap. */
export const REPOSITORY_POLICY_TARGETS = [
  'module.repository.github_repository.this',
  'module.repository.github_branch_default.main',
  'module.repository.github_repository_ruleset.main',
  'module.repository.github_repository_ruleset.release_tags',
  'module.repository.github_repository_ruleset.archive',
  'module.repository.github_issue_label.this',
  'module.repository.github_actions_repository_permissions.this',
  'module.repository.github_workflow_repository_permissions.this',
  'module.repository.github_repository_vulnerability_alerts.this',
  'module.repository.github_repository_dependabot_security_updates.this',
  'module.repository.github_repository_environment.this',
  'module.repository.github_repository_environment_deployment_policy.main',
] as const;

export function validateRepositoryPolicy(command: string, stack: Stack): void {
  if (stack !== 'bootstrap' || !['plan', 'apply', 'drift'].includes(command))
    throw new Error(
      '--repository-policy requires plan/apply/drift --stack bootstrap'
    );
}

export function repositoryPolicyPlanArgs(
  paths: TofuPaths,
  options?: PlanOptions
): readonly string[] {
  return [
    ...planArgs(paths, TARGET, options),
    ...REPOSITORY_POLICY_TARGETS.map((address) => `-target=${address}`),
  ];
}

/** Only GitHub and encrypted state are in this provider graph. */
export function repositoryPolicyEnvironment(
  secrets: Readonly<Record<string, string | undefined>>,
  paths: TofuPaths
) {
  const result = tofuCredentialEnvironment(secrets, paths, TARGET, {
    TF_VAR_state_passphrase: 'TOFU_STATE_PASSPHRASE',
    AWS_ACCESS_KEY_ID: 'TOFU_STATE_ACCESS_KEY_ID',
    AWS_SECRET_ACCESS_KEY: 'TOFU_STATE_SECRET_ACCESS_KEY',
    GITHUB_TOKEN: 'GITHUB_ADMIN_TOKEN',
  });
  // Required by the bootstrap variable schema, unused by the selected graph.
  result.env['TF_VAR_infisical_token'] = '';
  return result;
}

function inScope(address: string): boolean {
  return REPOSITORY_POLICY_TARGETS.some(
    (target) => address === target || address.startsWith(`${target}[`)
  );
}

/**
 * This scope applies bootstrap's retirements first, with the same GitHub-only
 * credentials. A `moved` source outside the scope's targets would pull its
 * configuration's dependencies, and their providers, into that plan.
 */
export function repositoryPolicyRetirementDenials(
  movedFrom: readonly string[]
): readonly string[] {
  return movedFrom
    .filter((address) => !inScope(address))
    .map(
      (address) =>
        `${address}: repository policy cannot retire a move outside its GitHub-only scope`
    );
}

/** Targeting is not a security boundary: independently inspect the saved plan. */
export function repositoryPolicyDenials(plan: PlanJson): readonly string[] {
  return (plan.resource_changes ?? []).flatMap((resource) => {
    if (resource.mode !== 'managed') return [];
    const actions = resource.change.actions;
    if (actions.length === 1 && actions[0] === 'no-op') return [];
    if (
      inScope(resource.address) &&
      actions.length === 1 &&
      ['create', 'update'].includes(actions[0] ?? '')
    )
      return [];
    return [
      `${resource.address}: repository policy permits only scoped creation or in-place updates`,
    ];
  });
}
