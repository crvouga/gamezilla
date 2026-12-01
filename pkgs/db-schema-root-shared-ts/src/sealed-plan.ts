import type { DialectCaps } from './dialect-caps';
import type { SealedPlan, ServerOperation } from './operations';
import type { SimulationResult } from './simulate-plan';
import { simulatePlan } from './simulate-plan';
import type { IntrospectedCatalog } from './types';

const sealedPlans = new WeakSet<object>();

export function sealPlan(
  operations: readonly ServerOperation[],
  catalog: IntrospectedCatalog,
  caps: DialectCaps
): { readonly plan: SealedPlan; readonly after: IntrospectedCatalog } {
  const result: SimulationResult = simulatePlan(operations, catalog, caps);
  if (!result.ok) {
    const { index, kind, message } = result.violation;
    throw new Error(
      `db-schema refused plan: operation ${index} (${kind}): ${message}`
    );
  }
  const plan: SealedPlan = Object.freeze({
    engine: caps.engine,
    operations: Object.freeze([...operations]),
  });
  sealedPlans.add(plan);
  return { plan, after: result.catalog };
}

export function assertSealedPlan(
  plan: SealedPlan,
  engine: DialectCaps['engine']
): void {
  if (!sealedPlans.has(plan) || plan.engine !== engine) {
    throw new Error(
      `db-schema refused plan: not a validated ${engine} plan produced by the planner`
    );
  }
}
