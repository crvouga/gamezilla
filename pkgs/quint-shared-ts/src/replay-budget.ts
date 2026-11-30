import type { ItfTrace } from './itf';

function actionsOf(trace: ItfTrace, bound: ReadonlySet<string>): Set<string> {
  return new Set(
    trace.states.map((state) => state.action).filter((name) => bound.has(name))
  );
}

function cover(
  traces: readonly ItfTrace[],
  bound: ReadonlySet<string>
): readonly number[] {
  const taken = traces.map((trace) => actionsOf(trace, bound));
  const covered = new Set<string>();
  const chosen: number[] = [];
  for (;;) {
    let best = -1;
    let bestGain = 0;
    for (const [index, actions] of taken.entries()) {
      let gain = 0;
      for (const action of actions) if (!covered.has(action)) gain++;
      const shorter =
        best >= 0 && traces[index]!.states.length < traces[best]!.states.length;
      if (gain > bestGain || (gain === bestGain && gain > 0 && shorter)) {
        best = index;
        bestGain = gain;
      }
    }
    if (best < 0) return chosen;
    chosen.push(best);
    for (const action of taken[best]!) covered.add(action);
  }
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
