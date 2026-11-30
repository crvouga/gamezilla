import type { PlanJson } from './plan-policy';
import type { PlanOptions, Target, TofuPaths } from './tofu-command';
import { planArgs } from './tofu-command';

/**
 * A stack's retirements live in its `retired-*.tf` files: `removed` blocks
 * for objects OpenTofu stops managing, and the `moved` blocks that carry a
 * single `for_each` instance to an address a `removed` block can name. Their
 * provider may no longer answer a refresh (an archived or deleted account),
 * and a refreshed plan reads every object still in state, so `tofu.ts` plans
 * and applies these addresses alone, without refresh, before the ordinary
 * plan.
 */
export const RETIREMENT_FILE = /^retired-[a-z0-9-]+\.tf$/;

const FROM = /^(?:removed|moved)\s*\{\s*\n\s*from\s*=\s*(\S+)\s*$/gm;

/** The `from` address of every `removed` and `moved` block in the sources. */
export function retiredAddresses(
  sources: readonly string[]
): readonly string[] {
  return [
    ...new Set(
      sources.flatMap((source) =>
        [...source.matchAll(FROM)].map((match) => match[1] ?? '')
      )
    ),
  ];
}

const MOVED_FROM = /^moved\s*\{\s*\n\s*from\s*=\s*(\S+)\s*$/gm;

/**
 * The `from` address of every `moved` block. Unlike a `removed` source, it
 * still names configuration: targeting it plans what that configuration
 * depends on, and configures those providers.
 */
export function movedSources(sources: readonly string[]): readonly string[] {
  return [
    ...new Set(
      sources.flatMap((source) =>
        [...source.matchAll(MOVED_FROM)].map((match) => match[1] ?? '')
      )
    ),
  ];
}

/** Read-only state and plan options as for any plan; never refreshes. */
export function retirementPlanArgs(
  paths: TofuPaths,
  target: Target,
  addresses: readonly string[],
  options?: PlanOptions
): readonly string[] {
  return [
    ...planArgs(paths, target, options),
    '-refresh=false',
    ...addresses.map((address) => `-target=${address}`),
  ];
}

function managedChanges(plan: PlanJson) {
  return (plan.resource_changes ?? []).filter(
    (resource) => resource.mode === 'managed'
  );
}

function only(actions: readonly string[], action: string): boolean {
  return actions.length === 1 && actions[0] === action;
}

/** Whether anything in state is still waiting to be retired. */
export function hasRetirement(plan: PlanJson): boolean {
  return managedChanges(plan).some(
    (resource) => !only(resource.change.actions, 'no-op')
  );
}

/**
 * A retirement only forgets, or deletes what `removed { destroy = true }`
 * names; `policy/stateful.rego` still decides whether that type may go.
 */
export function retirementDenials(plan: PlanJson): readonly string[] {
  return managedChanges(plan).flatMap((resource) => {
    const actions = resource.change.actions;
    if (['no-op', 'forget', 'delete'].some((action) => only(actions, action)))
      return [];
    return [
      `${resource.address}: a retirement only forgets or deletes (${actions.join(', ')})`,
    ];
  });
}
