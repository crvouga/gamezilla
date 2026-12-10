import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { AstNode, ColumnScope } from './parse-sql-scope';
import { asNode, identifierValue, scopedColumn } from './parse-sql-scope';

export const MAX_WALK_DEPTH = 64;
export const MAX_WALK_STEPS = 262_144;

export function walkInOrder<Item>(
  roots: readonly Item[],
  visit: (item: Item) => readonly Item[],
  limit: number,
  label: string
): void {
  const pending = [...roots].reverse();
  for (let step = 0; step < limit; step++) {
    const item = pending.pop();
    if (item === undefined) return;
    pending.push(...[...visit(item)].reverse());
  }
  assert.ok(pending.length === 0, `${label}: exceeds ${String(limit)} steps`);
}

export type FlatPred = {
  readonly equality: readonly string[];
  readonly joinEquality: readonly string[];
  readonly pkJoinEquality: readonly string[];
  readonly range: readonly string[];
  readonly partial: string | null;
};

export type PredAccum = {
  equality: string[];
  joinEquality: string[];
  pkJoinEquality: string[];
  range: string[];
  orGroups: [PredAccum, PredAccum][];
  partial: string | null;
};

const EMPTY_FLAT: FlatPred = {
  equality: [],
  joinEquality: [],
  pkJoinEquality: [],
  range: [],
  partial: null,
};

export function emptyPred(): PredAccum {
  return {
    equality: [],
    joinEquality: [],
    pkJoinEquality: [],
    range: [],
    orGroups: [],
    partial: null,
  };
}

const PK_COLUMN = 'id';
const RANGE_OPS = new Set(['>', '>=', '<', '<=', 'BETWEEN', 'LIKE', 'ILIKE']);

function isColumnRef(expr: unknown): boolean {
  return asNode(expr)?.['type'] === 'column_ref';
}

function isOuterColumn(expr: unknown, scope: ColumnScope): boolean {
  const qualifier = identifierValue(asNode(expr)?.['table']);
  return (
    qualifier !== undefined &&
    !scope.relations.some((relation) => relation.qualifier === qualifier)
  );
}

function recordEquality(
  column: string,
  otherSide: unknown,
  acc: PredAccum,
  scope: ColumnScope
): void {
  if (!isColumnRef(otherSide) || isOuterColumn(otherSide, scope)) {
    acc.equality.push(column);
  } else if (identifierValue(asNode(otherSide)?.['column']) === PK_COLUMN) {
    acc.pkJoinEquality.push(column);
  } else acc.joinEquality.push(column);
}

type Recording = { readonly acc: PredAccum; readonly scope: ColumnScope };

function recordLeftOperand(
  op: string,
  leftCol: string | undefined,
  o: AstNode,
  { acc, scope }: Recording
): boolean {
  if (leftCol === undefined) return false;
  if (op === '=') recordEquality(leftCol, o['right'], acc, scope);
  if (op === 'IN') acc.equality.push(leftCol);
  if (!RANGE_OPS.has(op)) return false;
  acc.range.push(leftCol);
  return true;
}

function isNullLiteral(expr: unknown): boolean {
  const node = asNode(expr);
  return node?.['type'] === 'null' || node?.['value'] === null;
}

function recordIsNull(
  op: string,
  leftCol: string | undefined,
  o: AstNode,
  acc: PredAccum
): void {
  if (op !== 'IS' || leftCol === undefined || !isNullLiteral(o['right'])) {
    return;
  }
  if (leftCol === 'deleted_at') acc.partial = 'deleted_at IS NULL';
  else acc.equality.push(leftCol);
}

function recordComparison(
  op: string,
  o: AstNode,
  acc: PredAccum,
  scope: ColumnScope
): void {
  const leftCol = scopedColumn(o['left'], scope);
  const rightCol = scopedColumn(o['right'], scope);
  if (recordLeftOperand(op, leftCol, o, { acc, scope })) return;
  recordIsNull(op, leftCol, o, acc);
  if (rightCol !== undefined && op === '=') {
    recordEquality(rightCol, o['left'], acc, scope);
  }
}

type WhereFrame = {
  readonly node: unknown;
  readonly acc: PredAccum;
  readonly depth: number;
};

function whereChild(node: unknown, acc: PredAccum, depth: number): WhereFrame {
  return { node, acc, depth: depth + 1 };
}

function orChildren(o: AstNode, acc: PredAccum, depth: number): WhereFrame[] {
  const left = emptyPred();
  const right = emptyPred();
  acc.orGroups.push([left, right]);
  return [
    whereChild(o['left'], left, depth),
    whereChild(o['right'], right, depth),
  ];
}

function visitWhereFrame(frame: WhereFrame, scope: ColumnScope): WhereFrame[] {
  assert.ok(frame.depth <= MAX_WALK_DEPTH, 'where walk depth');
  const { acc, depth } = frame;
  const o = asNode(frame.node);
  if (o === undefined) return [];
  if (o['type'] === 'unary_expr') {
    return [whereChild(o['expr'], acc, depth)];
  }
  if (o['type'] !== 'binary_expr') return [];
  const op = String(o['operator'] ?? '').toUpperCase();
  if (op === 'AND') {
    return [
      whereChild(o['left'], acc, depth),
      whereChild(o['right'], acc, depth),
    ];
  }
  if (op === 'OR') return orChildren(o, acc, depth);
  recordComparison(op, o, acc, scope);
  return [];
}

export function walkWhere(
  where: unknown,
  acc: PredAccum,
  scope: ColumnScope
): void {
  walkInOrder(
    [{ node: where, acc, depth: 0 }],
    (frame) => visitWhereFrame(frame, scope),
    MAX_WALK_STEPS,
    'where walk'
  );
}

function hasAnyPredicate(root: PredAccum): boolean {
  let found = false;
  walkInOrder(
    [root],
    (pred) => {
      if (found) return [];
      if (
        pred.equality.length > 0 ||
        pred.joinEquality.length > 0 ||
        pred.pkJoinEquality.length > 0 ||
        pred.range.length > 0 ||
        pred.partial !== null
      ) {
        found = true;
        return [];
      }
      const next: PredAccum[] = [];
      for (const [left, right] of pred.orGroups) next.push(left, right);
      return next;
    },
    MAX_WALK_STEPS,
    'predicate scan'
  );
  return found;
}

function mergeFlatPred(base: FlatPred, pred: PredAccum): FlatPred {
  return {
    equality:
      pred.equality.length === 0
        ? base.equality
        : [...base.equality, ...pred.equality],
    joinEquality:
      pred.joinEquality.length === 0
        ? base.joinEquality
        : [...base.joinEquality, ...pred.joinEquality],
    pkJoinEquality:
      pred.pkJoinEquality.length === 0
        ? base.pkJoinEquality
        : [...base.pkJoinEquality, ...pred.pkJoinEquality],
    range:
      pred.range.length === 0 ? base.range : [...base.range, ...pred.range],
    partial: pred.partial ?? base.partial,
  };
}

type ExpandFrame = {
  readonly base: FlatPred;
  readonly queue: readonly PredAccum[];
};

function stepExpandFrame(
  frame: ExpandFrame,
  leaves: FlatPred[]
): ExpandFrame[] {
  const head = frame.queue[0];
  if (head === undefined) {
    leaves.push(frame.base);
    return [];
  }
  const rest = frame.queue.slice(1);
  const merged = mergeFlatPred(frame.base, head);
  const active = head.orGroups.filter(
    ([left, right]) => hasAnyPredicate(left) || hasAnyPredicate(right)
  );
  const first = active[0];
  if (first === undefined) return [{ base: merged, queue: rest }];
  const tail =
    active.length === 1
      ? rest
      : [
          {
            equality: [],
            joinEquality: [],
            pkJoinEquality: [],
            range: [],
            orGroups: active.slice(1),
            partial: null,
          },
          ...rest,
        ];
  return [
    { base: merged, queue: [first[0], ...tail] },
    { base: merged, queue: [first[1], ...tail] },
  ];
}

export function leafPredicates(root: PredAccum): FlatPred[] {
  const leaves: FlatPred[] = [];
  walkInOrder<ExpandFrame>(
    [{ base: EMPTY_FLAT, queue: [root] }],
    (frame) => stepExpandFrame(frame, leaves),
    MAX_WALK_STEPS,
    'or branch walk'
  );
  return leaves;
}
