import type {
  Action,
  ActionDef,
  AppliedAction,
  CheckpointAction,
} from './effect';
import { ACTION_TAG } from './effect';

function weightFunction<S>(
  weight: ActionDef<S>['weight']
): Action<S>['weight'] {
  if (typeof weight === 'function') return weight;
  const constant = weight ?? 1;
  return () => constant;
}

export function defineAction<S, const A extends unknown[] = []>(
  def: ActionDef<S, A>
): Action<S, A> {
  if (!def.name) throw new Error('defineAction: name is required');
  return {
    [ACTION_TAG]: true,
    name: def.name,
    enabled: def.enabled ?? (() => true),
    weight: weightFunction(def.weight),
    args: def.args,
    sample: def.sample,
    pool: def.pool !== false,
    act: def.act,
    is: (action: CheckpointAction): action is AppliedAction<A> =>
      action !== null && action.name === def.name,
  };
}
