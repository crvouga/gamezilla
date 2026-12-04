export type ValueTask = {
  readonly source: unknown;
  readonly place: (value: unknown) => void;
};

export const MAX_VALUE_TREE_STEPS = 2 ** 26;

export function buildValueTree(
  root: unknown,
  expand: (task: ValueTask) => readonly ValueTask[]
): unknown {
  let built: unknown = null;
  const pending: ValueTask[] = [
    {
      source: root,
      place: (value) => {
        built = value;
      },
    },
  ];
  for (let step = 0; step < MAX_VALUE_TREE_STEPS; step++) {
    const task = pending.pop();
    if (task === undefined) return built;
    for (const child of [...expand(task)].reverse()) pending.push(child);
  }
  throw new RangeError(
    `value tree needs more than ${MAX_VALUE_TREE_STEPS} steps`
  );
}

export function defineOwnMember(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}
