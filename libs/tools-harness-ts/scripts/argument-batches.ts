export const ARGUMENT_BUDGET = 16_000;

function cost(arg: string): number {
  return arg.length + 3;
}

export function argumentBatches(
  args: readonly string[],
  budget: number = ARGUMENT_BUDGET
): readonly (readonly string[])[] {
  const batches: string[][] = [];
  let current: string[] = [];
  let used = 0;
  for (const arg of args) {
    if (current.length > 0 && used + cost(arg) > budget) {
      batches.push(current);
      current = [];
      used = 0;
    }
    current.push(arg);
    used += cost(arg);
  }
  if (current.length > 0) batches.push(current);
  return batches;
}
