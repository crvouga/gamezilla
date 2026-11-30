import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { recall, remember } from '@libs/harness-ts/spec-world';
import { syntheticContinuity } from '@libs/synthetic-population-harness-ts/continuity-actions';

export type Continuity = Awaited<ReturnType<typeof syntheticContinuity>>;

const CONTINUITY = 'synthetic-population:continuity';

export async function rememberContinuity(w: HarnessWorld): Promise<Continuity> {
  return remember(w, CONTINUITY, await w.s.read(syntheticContinuity));
}

export function recallContinuity(w: HarnessWorld): Continuity {
  return recall(w, CONTINUITY) as Continuity;
}
