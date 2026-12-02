export type WalkOutcome = {
  readonly visited: number;
  readonly complete: boolean;
};

function assertLimit(limit: number, name: string): void {
  if (!Number.isInteger(limit) || limit < 1)
    throw new RangeError(
      `${name} needs a positive integer limit, got ${limit}`
    );
}

export function boundedWalk<Node>(
  roots: readonly Node[],
  children: (node: Node) => readonly Node[],
  visit: (node: Node) => void,
  limit: number
): WalkOutcome {
  assertLimit(limit, 'boundedWalk');
  const pending: Node[] = [...roots].reverse();
  for (let visited = 0; visited < limit; visited++) {
    const next = pending.pop();
    if (next === undefined) return { visited, complete: true };
    visit(next);
    pending.push(...[...children(next)].reverse());
  }
  return { visited: limit, complete: pending.length === 0 };
}

export function boundedAttempts<Result>(
  limit: number,
  attempt: (index: number) => Result | undefined
): Result | undefined {
  assertLimit(limit, 'boundedAttempts');
  for (let index = 0; index < limit; index++) {
    const result = attempt(index);
    if (result !== undefined) return result;
  }
  return undefined;
}

export async function boundedAttemptsAsync<Result>(
  limit: number,
  attempt: (index: number) => Promise<Result | undefined>
): Promise<Result | undefined> {
  assertLimit(limit, 'boundedAttemptsAsync');
  for (let index = 0; index < limit; index++) {
    const result = await attempt(index);
    if (result !== undefined) return result;
  }
  return undefined;
}
