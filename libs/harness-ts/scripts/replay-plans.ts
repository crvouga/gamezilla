// @io-wall-ok filesystem

import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { ReplayPlan } from '@pkgs/quint-server-ts/trace-runs';
import { readFeatureVariants, variantFeatureUnits } from './feature-variants';
import type { PlannedModel, SpecUnit } from './spec-parts';
import { specUnits } from './spec-parts';

export const REPLAY_PLAN_PATH = 'tests/quint/replays.json';

export type ReplayPlans = Readonly<Record<string, PlannedModel>>;

export function readReplayPlans(packageDir: string): ReplayPlans | null {
  const path = join(packageDir, REPLAY_PLAN_PATH);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as ReplayPlans;
}

export function plannedModelFor(
  plans: ReplayPlans | null,
  path: string
): PlannedModel | null | undefined {
  if (plans === null) return undefined;
  return plans[basename(path, '.qnt')] ?? null;
}

export function replayPlanFor(
  plans: ReplayPlans | null,
  path: string
): ReplayPlan | null | undefined {
  const planned = plannedModelFor(plans, path);
  if (planned === null || planned === undefined) return planned;
  const { nightlyReplayCost: _cost, ...plan } = planned;
  return plan;
}

export function packageSpecUnits(
  packageDir: string,
  specs: readonly string[],
  partCount = 1
): readonly SpecUnit[] {
  return packageSpecInventory(packageDir, specs)(partCount);
}

export function packageSpecInventory(
  packageDir: string,
  specs: readonly string[]
): (partCount?: number) => readonly SpecUnit[] {
  const plans = readReplayPlans(packageDir);
  const variants = readFeatureVariants(packageDir);
  const inventories = specs.map((path) => {
    const source = readFileSync(path, 'utf8');
    if (path.endsWith('.feature') && variants !== null) {
      const units = variantFeatureUnits(path, source, variants);
      return () => units;
    }
    const plan = path.endsWith('.qnt')
      ? plannedModelFor(plans, path)
      : undefined;
    if (path.endsWith('.qnt') && plan == null)
      return (count: number) => specUnits(path, source, count, plan);
    const units = specUnits(path, source, 1, plan);
    return () => units;
  });
  return (partCount = 1) =>
    inventories.flatMap((inventory) => inventory(partCount));
}
