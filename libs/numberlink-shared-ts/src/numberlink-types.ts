export type Cell = { readonly x: number; readonly y: number };

export const PAIR_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
] as const;
export type PairColor = (typeof PAIR_COLORS)[number];

export type EndpointPair = {
  readonly id: string;
  readonly label: string;
  readonly color: PairColor;
  readonly endpoints: readonly [Cell, Cell];
};

export type CellLink = readonly [Cell, Cell];
export type NumberlinkDefinition = {
  readonly hex?: boolean | undefined;
  readonly holes?: readonly Cell[] | undefined;
  readonly bridges?: readonly Cell[] | undefined;
  readonly portals?: readonly CellLink[] | undefined;
  readonly walls?: readonly CellLink[] | undefined;
  readonly format: 1;
  readonly width: number;
  readonly height: number;
  readonly coverage: 'all' | 'pairs';
  readonly pairs: readonly EndpointPair[];
};

export type NumberlinkPath = {
  readonly pairId: string;
  readonly cells: readonly Cell[];
};
export type NumberlinkState = { readonly paths: readonly NumberlinkPath[] };

export type NumberlinkAction = {
  readonly pairId: string;
  readonly cells: readonly Cell[];
};

export type NumberlinkIssue = {
  readonly code: string;
  readonly message: string;
  readonly cell?: Cell;
  readonly pairId?: string;
};

export type Validation<T> =
  | { readonly valid: true; readonly value: T }
  | { readonly valid: false; readonly issues: readonly NumberlinkIssue[] };

export function sameCell(a: Cell, b: Cell): boolean {
  return a.x === b.x && a.y === b.y;
}

export function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

export function inBounds(board: NumberlinkDefinition, cell: Cell): boolean {
  return (
    Number.isInteger(cell.x) &&
    Number.isInteger(cell.y) &&
    cell.x >= 0 &&
    cell.y >= 0 &&
    cell.x < board.width &&
    cell.y < board.height
  );
}

export function neighbors(board: NumberlinkDefinition, cell: Cell): Cell[] {
  const offset = cell.y % 2 ? 1 : -1;
  return [
    ...(board.hex
      ? [
          { x: cell.x + offset, y: cell.y - 1 },
          { x: cell.x + offset, y: cell.y + 1 },
        ]
      : []),
    { x: cell.x - 1, y: cell.y },
    { x: cell.x + 1, y: cell.y },
    { x: cell.x, y: cell.y - 1 },
    { x: cell.x, y: cell.y + 1 },
  ].filter((candidate) => inBounds(board, candidate));
}

const accepted = new WeakMap<object, object>();
const BOARD = Object.freeze({});

const FREEZE_VISIT_LIMIT = 1_000_000;

function isUnfrozenObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Object.isFrozen(value);
}

function freezeDeep<T>(value: T): T {
  const pending: unknown[] = [value];
  for (
    let visit = 0;
    visit < FREEZE_VISIT_LIMIT && pending.length > 0;
    visit++
  ) {
    const node = pending.pop();
    if (!isUnfrozenObject(node)) continue;
    for (const child of Object.values(node)) pending.push(child);
    Object.freeze(node);
  }
  if (pending.length > 0)
    throw new RangeError('Numberlink value nests deeper than it can be frozen');
  return value;
}

export function accept<T extends object>(value: T, board?: object): T {
  accepted.set(freezeDeep(value), board ?? BOARD);
  return value;
}

export function wasAccepted<T extends object>(
  value: unknown,
  board?: object
): value is T {
  if (typeof value !== 'object' || value === null) return false;
  return accepted.get(value) === (board ?? BOARD);
}
