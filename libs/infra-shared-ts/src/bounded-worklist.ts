export const WORKLIST_STEP_LIMIT = 1_000_000;

// Drains a worklist depth-first. `expand` handles one task and returns the
// tasks it spawns; spawned tasks run before the task's siblings, in order.
// The number of steps is capped so a malformed input fails loudly instead of
// looping forever.
export function drainWorklist<Task>(
  roots: readonly Task[],
  expand: (task: Task) => readonly Task[],
  limit: number = WORKLIST_STEP_LIMIT
): void {
  const pending: Task[] = [...roots].reverse();
  for (let steps = 0; steps < limit; steps++) {
    const next = pending.pop();
    if (next === undefined) return;
    for (const child of [...expand(next)].reverse()) pending.push(child);
  }
  if (pending.length > 0) {
    throw new RangeError(`worklist did not finish within ${limit} steps`);
  }
}
