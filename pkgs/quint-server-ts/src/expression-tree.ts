import type {
  QuintEx,
  QuintLambdaParameter,
  QuintOpDef,
} from '@informalsystems/quint';

const TREE_VISIT_LIMIT = 1_000_000;
const LET_NESTING_LIMIT = 10_000;

export function walkTree<T>(
  root: T,
  children: (node: T) => readonly T[],
  visit: (node: T) => boolean
): boolean {
  const pending: T[] = [root];
  for (
    let visits = 0;
    visits < TREE_VISIT_LIMIT && pending.length > 0;
    visits++
  ) {
    const node = pending.pop();
    if (node === undefined) return false;
    if (visit(node)) return true;
    for (const child of [...children(node)].reverse()) pending.push(child);
  }
  if (pending.length > 0)
    throw new Error('expression walk exceeded its visit limit');
  return false;
}

export function collectTree<T, F>(
  root: T,
  children: (node: T) => readonly T[],
  select: (node: T) => F | undefined
): F[] {
  const found: F[] = [];
  walkTree(root, children, (node) => {
    const value = select(node);
    if (value !== undefined) found.push(value);
    return false;
  });
  return found;
}

export function firstInTree<T, F>(
  root: T,
  children: (node: T) => readonly T[],
  select: (node: T) => F | undefined
): F | undefined {
  let found: F | undefined;
  walkTree(root, children, (node) => {
    found = select(node);
    return found !== undefined;
  });
  return found;
}

export function expressionChildren(expression: QuintEx): readonly QuintEx[] {
  if (expression.kind === 'app') return expression.args;
  if (expression.kind === 'lambda') return [expression.expr];
  if (expression.kind === 'let')
    return [expression.opdef.expr, expression.expr];
  return [];
}

export function unshadowedChildren(
  expression: QuintEx,
  name: string
): readonly QuintEx[] {
  if (expression.kind === 'app') return expression.args;
  if (expression.kind === 'lambda')
    return expression.params.some(
      (parameter: QuintLambdaParameter) => parameter.name === name
    )
      ? []
      : [expression.expr];
  if (expression.kind === 'let')
    return expression.opdef.name === name
      ? [expression.opdef.expr]
      : [expression.opdef.expr, expression.expr];
  return [];
}

export function isRecordFieldOf(expression: QuintEx, name: string): boolean {
  return (
    expression.kind === 'app' &&
    expression.opcode === 'field' &&
    expression.args[0]?.kind === 'name' &&
    expression.args[0].name === name
  );
}

export function unwrapLets(expression: QuintEx): {
  readonly bindings: readonly QuintOpDef[];
  readonly body: QuintEx;
} {
  const bindings: QuintOpDef[] = [];
  let body = expression;
  for (
    let depth = 0;
    depth < LET_NESTING_LIMIT && body.kind === 'let';
    depth++
  ) {
    bindings.push(body.opdef);
    body = body.expr;
  }
  if (body.kind === 'let') throw new Error('too many nested let bindings');
  return { bindings, body };
}
