import type { PlanJson } from './plan-policy';
import type { PlanOptions, Target, TofuPaths } from './tofu-command';
import { planArgs } from './tofu-command';

export const RETIREMENT_FILE = /^retired-[a-z0-9-]+\.tf$/;

const FROM = /^(?:removed|moved)\s*\{\s*\n\s*from\s*=\s*(\S+)\s*$/gm;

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

export function movedSources(sources: readonly string[]): readonly string[] {
  return [
    ...new Set(
      sources.flatMap((source) =>
        [...source.matchAll(MOVED_FROM)].map((match) => match[1] ?? '')
      )
    ),
  ];
}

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

export function hasRetirement(plan: PlanJson): boolean {
  return managedChanges(plan).some(
    (resource) => !only(resource.change.actions, 'no-op')
  );
}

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
