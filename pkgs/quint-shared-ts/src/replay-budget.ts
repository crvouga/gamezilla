import type { ItfTrace } from './itf';

function actionsOf(trace: ItfTrace, bound: ReadonlySet<string>): Set<string> {
  return new Set(
    trace.states.map((state) => state.action).filter((name) => bound.has(name))
  );
}

function gainOf(
  actions: ReadonlySet<string>,
  covered: ReadonlySet<string>
): number {
  return [...actions].filter((action) => !covered.has(action)).length;
}

function stateCount(traces: readonly ItfTrace[], index: number): number {
  const trace = traces[index];
  if (trace === undefined) throw new Error('expected a trace to be present');
  return trace.states.length;
}

function prefers(gain: number, bestGain: number, shorter: boolean): boolean {
  return gain > bestGain || (gain === bestGain && gain > 0 && shorter);
}

/** The trace adding the most uncovered actions; on a tie the shorter, then the earlier. */
function bestTrace(
  traces: readonly ItfTrace[],
  taken: readonly ReadonlySet<string>[],
  covered: ReadonlySet<string>
): number {
  let best = -1;
  let bestGain = 0;
  for (const [index, actions] of taken.entries()) {
    const gain = gainOf(actions, covered);
    const shorter =
      best >= 0 && stateCount(traces, index) < stateCount(traces, best);
    if (prefers(gain, bestGain, shorter)) {
      best = index;
      bestGain = gain;
    }
  }
  return best;
}

function cover(
  traces: readonly ItfTrace[],
  bound: ReadonlySet<string>
): readonly number[] {
  const taken = traces.map((trace) => actionsOf(trace, bound));
  const covered = new Set<string>();
  const chosen: number[] = [];
  // A chosen trace has no uncovered action left, so it is never chosen again:
  // there are at most one round per trace.
  for (let round = 0; round < traces.length; round++) {
    const best = bestTrace(traces, taken, covered);
    if (best < 0) break;
    chosen.push(best);
    const actions = taken[best];
    if (actions === undefined) {
      throw new Error('expected the chosen trace to be present');
    }
    for (const action of actions) covered.add(action);
  }
  return chosen;
}

export function replayCover(
  traces: readonly ItfTrace[],
  boundActions: readonly string[]
): ReadonlySet<number> {
  return new Set(cover(traces, new Set(boundActions)));
}

export function replaySelection(
  traces: readonly ItfTrace[],
  boundActions: readonly string[],
  budget: number
): ReadonlySet<number> {
  if (budget === Number.POSITIVE_INFINITY) return new Set(traces.keys());
  if (!Number.isSafeInteger(budget) || budget < 1) {
    throw new Error('quint: a replay budget is a whole number of traces');
  }
  const selected = new Set(replayCover(traces, boundActions));
  for (const index of traces.keys()) {
    if (selected.size >= budget) break;
    selected.add(index);
  }
  return selected;
}
