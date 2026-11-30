import type { PlanJson } from './plan-policy';
import type { PlanOptions, Target, TofuPaths } from './tofu-command';
import { planArgs } from './tofu-command';

/**
 * Foundation addresses whose remote objects another stack already deleted.
 * Their `removed { destroy = false }` blocks forget them, but a refreshed plan
 * still reads them first, and the deleted Railway project answers every read
 * with "Not Authorized" (Infra 46357145523). Drop an entry once every
 * environment's state has forgotten it.
 */
export const RETIRED_REMOTE_SCOPE = ['module.population_service'] as const;

export function inRetiredRemoteScope(address: string): boolean {
  return RETIRED_REMOTE_SCOPE.some(
    (scope) =>
      address === scope ||
      address.startsWith(`${scope}[`) ||
      address.startsWith(`${scope}.`)
  );
}

/** Only this state-only forget skips refresh; the full plan never does. */
export function retiredRemoteArgs(
  paths: TofuPaths,
  target: Target,
  options?: PlanOptions
): readonly string[] {
  if (target.stack !== 'foundation')
    throw new Error('Retired remote forgetting requires the foundation stack');
  return [
    ...planArgs(paths, target, options),
    '-refresh=false',
    ...RETIRED_REMOTE_SCOPE.map((address) => `-target=${address}`),
  ];
}

function isForget(actions: readonly string[]): boolean {
  return actions.length === 1 && actions[0] === 'forget';
}

export function hasRetiredRemoteForget(plan: PlanJson): boolean {
  return (plan.resource_changes ?? []).some(
    (resource) =>
      resource.mode === 'managed' &&
      inRetiredRemoteScope(resource.address) &&
      isForget(resource.change.actions)
  );
}

/** The forget may never create, update, replace or delete anything remotely. */
export function retiredRemoteDenials(plan: PlanJson): readonly string[] {
  return (plan.resource_changes ?? []).flatMap((resource) => {
    if (resource.mode !== 'managed') return [];
    const actions = resource.change.actions;
    if (actions.length === 1 && actions[0] === 'no-op') return [];
    if (inRetiredRemoteScope(resource.address) && isForget(actions)) return [];
    return [
      `${resource.address}: retired remote forgetting permits only forgetting deleted remote objects`,
    ];
  });
}
