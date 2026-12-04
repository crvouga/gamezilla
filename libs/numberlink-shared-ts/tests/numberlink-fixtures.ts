import type {
  Cell,
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';

export const TWO_ROWS: NumberlinkDefinition = {
  format: 1,
  width: 3,
  height: 2,
  coverage: 'all',
  pairs: [
    {
      id: 'first',
      label: '1',
      color: 'red',
      endpoints: [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
      ],
    },
    {
      id: 'second',
      label: '2',
      color: 'blue',
      endpoints: [
        { x: 0, y: 1 },
        { x: 2, y: 1 },
      ],
    },
  ],
};

export const TWO_ROWS_SOLUTION: NumberlinkState = {
  paths: [
    {
      pairId: 'first',
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
    },
    {
      pairId: 'second',
      cells: [
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 },
      ],
    },
  ],
};

export function rowBoard(
  width: number,
  height: number
): {
  readonly definition: NumberlinkDefinition;
  readonly solution: NumberlinkState;
} {
  const rows = Array.from({ length: height }, (_, y) => y);
  return {
    definition: {
      format: 1,
      width,
      height,
      coverage: 'all',
      pairs: rows.map((y) => ({
        id: `row-${y}`,
        label: String(y + 1),
        color: 'green',
        endpoints: [
          { x: 0, y },
          { x: width - 1, y },
        ],
      })),
    },
    solution: {
      paths: rows.map((y) => ({
        pairId: `row-${y}`,
        cells: Array.from({ length: width }, (_, x) => ({ x, y })),
      })),
    },
  };
}

type OracleExtend = {
  readonly kind: 'extend';
  readonly pairIndex: number;
  readonly pairId: string;
  readonly target: number;
  readonly current: number;
  readonly visited: ReadonlySet<number>;
};

type OracleTask =
  | { readonly kind: 'solved' }
  | {
      readonly kind: 'start';
      readonly pairIndex: number;
      readonly occupied: ReadonlySet<number>;
    }
  | OracleExtend;

type Oracle = {
  readonly definition: NumberlinkDefinition;
  readonly area: number;
  readonly index: (cell: Cell) => number;
  readonly endpoints: ReadonlyMap<number, string>;
};

const ORACLE_TASK_LIMIT = 100_000_000;

function createOracle(definition: NumberlinkDefinition): Oracle {
  const index = (cell: Cell): number => cell.y * definition.width + cell.x;
  return {
    definition,
    area: definition.width * definition.height,
    index,
    endpoints: new Map(
      definition.pairs.flatMap((pair) =>
        pair.endpoints.map((cell) => [index(cell), pair.id] as const)
      )
    ),
  };
}

function expandStart(
  oracle: Oracle,
  pairIndex: number,
  occupied: ReadonlySet<number>
): OracleTask[] {
  const pair = oracle.definition.pairs[pairIndex];
  if (pair === undefined)
    return oracle.definition.coverage === 'pairs' ||
      occupied.size === oracle.area
      ? [{ kind: 'solved' }]
      : [];
  const first = oracle.index(pair.endpoints[0]);
  return [
    {
      kind: 'extend',
      pairIndex,
      pairId: pair.id,
      target: oracle.index(pair.endpoints[1]),
      current: first,
      visited: new Set([...occupied, first]),
    },
  ];
}

function isNeighbor(
  definition: NumberlinkDefinition,
  a: number,
  b: number
): boolean {
  const dx = Math.abs((a % definition.width) - (b % definition.width));
  const dy = Math.abs(
    Math.floor(a / definition.width) - Math.floor(b / definition.width)
  );
  return dx + dy === 1;
}

function expandExtend(oracle: Oracle, task: OracleExtend): OracleTask[] {
  if (task.current === task.target)
    return [
      {
        kind: 'start',
        pairIndex: task.pairIndex + 1,
        occupied: task.visited,
      },
    ];
  const next: OracleTask[] = [];
  for (let candidate = 0; candidate < oracle.area; candidate++) {
    if (
      !isNeighbor(oracle.definition, task.current, candidate) ||
      task.visited.has(candidate)
    )
      continue;
    const owner = oracle.endpoints.get(candidate);
    if (owner !== undefined && owner !== task.pairId) continue;
    next.push({
      ...task,
      current: candidate,
      visited: new Set([...task.visited, candidate]),
    });
  }
  return next;
}

function expandOracleTask(oracle: Oracle, task: OracleTask): OracleTask[] {
  switch (task.kind) {
    case 'solved':
      return [];
    case 'start':
      return expandStart(oracle, task.pairIndex, task.occupied);
    case 'extend':
      return expandExtend(oracle, task);
  }
}

export function oracleSolutions(definition: NumberlinkDefinition): number {
  const oracle = createOracle(definition);
  const pending: OracleTask[] = [
    { kind: 'start', pairIndex: 0, occupied: new Set() },
  ];
  let count = 0;
  for (let step = 0; step < ORACLE_TASK_LIMIT && pending.length > 0; step++) {
    const task = pending.pop();
    if (task === undefined) continue;
    if (task.kind === 'solved') count++;
    else pending.push(...expandOracleTask(oracle, task));
  }
  if (pending.length > 0) throw new Error('Oracle exceeded its task limit');
  return count;
}
