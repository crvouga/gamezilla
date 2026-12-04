import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { syntheticContinuity } from '@libs/synthetic-population-harness-ts/continuity-actions';

export type Continuity = Awaited<ReturnType<typeof syntheticContinuity>>;

const continuityByMemo = new WeakMap<HarnessWorld['memo'], Continuity>();

export async function rememberContinuity(w: HarnessWorld): Promise<Continuity> {
  const continuity = await w.s.read(syntheticContinuity);
  continuityByMemo.set(w.memo, continuity);
  return continuity;
}

export function recallContinuity(w: HarnessWorld): Continuity {
  const continuity = continuityByMemo.get(w.memo);
  if (continuity === undefined)
    throw new Error('no earlier step remembered the synthetic continuity');
  return continuity;
}
