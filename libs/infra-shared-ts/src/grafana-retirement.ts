import type { PlanJson } from './plan-policy';
import type { PlanOptions, Stack, Target, TofuPaths } from './tofu-command';
import { planArgs } from './tofu-command';

export const GRAFANA_SCOPE = [
  'module.observability_views',
  'grafana_cloud_stack_service_account.views',
  'grafana_cloud_stack_service_account_token.views',
] as const;

export function releasePlanExclusions(
  command: string,
  stack: Stack,
  runtimeFoundation: string | undefined
): readonly string[] {
  if (
    command !== 'apply' ||
    stack !== 'foundation' ||
    runtimeFoundation !== 'true'
  )
    return [];
  return GRAFANA_SCOPE.map((address) => `-exclude=${address}`);
}

export function inGrafanaScope(address: string): boolean {
  return GRAFANA_SCOPE.some(
    (scope) =>
      address === scope ||
      address.startsWith(`${scope}[`) ||
      address.startsWith(`${scope}.`)
  );
}

export function grafanaRetirementArgs(
  paths: TofuPaths,
  target: Target,
  options?: PlanOptions
) {
  if (target.stack !== 'foundation')
    throw new Error('Grafana retirement requires the foundation stack');
  return [
    ...planArgs(paths, target, options),
    '-refresh=false',
    ...GRAFANA_SCOPE.map((address) => `-target=${address}`),
  ];
}

export function hasGrafanaRetirement(plan: PlanJson): boolean {
  const scoped = (plan.resource_changes ?? []).filter(
    (resource) =>
      resource.mode === 'managed' && inGrafanaScope(resource.address)
  );
  return (
    scoped.some(
      (resource) =>
        resource.change.actions.length === 1 &&
        resource.change.actions[0] === 'forget'
    ) && !scoped.some((resource) => resource.change.actions.includes('create'))
  );
}

export function grafanaRetirementDenials(plan: PlanJson): readonly string[] {
  return (plan.resource_changes ?? []).flatMap((resource) => {
    if (resource.mode !== 'managed') return [];
    const actions = resource.change.actions;
    if (actions.length === 1 && actions[0] === 'no-op') return [];
    if (
      inGrafanaScope(resource.address) &&
      actions.length === 1 &&
      actions[0] === 'forget'
    )
      return [];
    return [
      `${resource.address}: Grafana retirement permits only forgetting archived views and credentials`,
    ];
  });
}
