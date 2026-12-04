export const WORKLIST_STEP_LIMIT = 1_000_000;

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
