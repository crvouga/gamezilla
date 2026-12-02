import { drainWorklist } from './bounded-worklist';
import type { Block, Body, Expr } from './hcl-ast';

export type Ref = { readonly root: string; readonly path: readonly string[] };

type Bound = ReadonlySet<string>;

type ForExpr = Extract<Expr, { kind: 'for' }>;

type RefTask =
  | { readonly kind: 'expr'; readonly expr: Expr; readonly bound: Bound }
  | { readonly kind: 'body'; readonly body: Body; readonly bound: Bound };

const CHAIN_LIMIT = 100_000;

function unwind(expr: Expr): { root: string; steps: Expr[] } | null {
  const steps: Expr[] = [];
  let cur = expr;
  for (let depth = 0; depth < CHAIN_LIMIT; depth++) {
    if (cur.kind === 'name') return { root: cur.name, steps: steps.reverse() };
    if (cur.kind !== 'attr' && cur.kind !== 'index') return null;
    steps.push(cur);
    cur = cur.target;
  }
  throw new RangeError(`reference chain is deeper than ${CHAIN_LIMIT}`);
}

function chainRef(root: string, steps: readonly Expr[]): Ref {
  const path: string[] = [];
  for (const step of steps) {
    if (step.kind !== 'attr') break;
    path.push(step.name);
  }
  return { root, path };
}

function accessChildren(expr: Expr): readonly Expr[] | null {
  switch (expr.kind) {
    case 'template':
      return expr.parts.filter((p): p is Expr => typeof p !== 'string');
    case 'attr':
      return [expr.target];
    case 'index':
      return [expr.target, expr.key];
    case 'splat':
      return [
        expr.target,
        ...expr.path.flatMap((a) => (a.kind === 'index' ? [a.key] : [])),
      ];
    default:
      return null;
  }
}

function compositeChildren(expr: Expr): readonly Expr[] {
  switch (expr.kind) {
    case 'call':
      return expr.args;
    case 'unary':
      return [expr.operand];
    case 'binary':
      return [expr.left, expr.right];
    case 'conditional':
      return [expr.test, expr.then, expr.otherwise];
    case 'tuple':
      return expr.items;
    case 'object':
      return expr.entries.flatMap((e) => [e.key, e.value]);
    default:
      return [];
  }
}

function childExprs(expr: Expr): readonly Expr[] {
  return accessChildren(expr) ?? compositeChildren(expr);
}

function exprTask(expr: Expr, bound: Bound): RefTask {
  return { kind: 'expr', expr, bound };
}

function forChildren(expr: ForExpr, bound: Bound): RefTask[] {
  const inner = new Set(bound);
  inner.add(expr.valueVar);
  if (expr.keyVar !== null) inner.add(expr.keyVar);
  const scoped = [expr.keyExpr, expr.valueExpr, expr.condition].flatMap(
    (part): RefTask[] => (part === null ? [] : [exprTask(part, inner)])
  );
  return [exprTask(expr.collection, bound), ...scoped];
}

function exprChildren(expr: Expr, bound: Bound): RefTask[] {
  const chain = unwind(expr);
  if (chain !== null) {
    return chain.steps.flatMap((step): RefTask[] =>
      step.kind === 'index' ? [exprTask(step.key, bound)] : []
    );
  }
  if (expr.kind === 'for') return forChildren(expr, bound);
  return childExprs(expr).map((child) => exprTask(child, bound));
}

function bodyChildren(body: Body, bound: Bound): RefTask[] {
  const attributes = [...body.attributes.values()].map((value) =>
    exprTask(value, bound)
  );
  const blocks = body.blocks
    .filter((block: Block) => block.type !== 'lifecycle')
    .map((block): RefTask => ({ kind: 'body', body: block.body, bound }));
  return [...attributes, ...blocks];
}

function taskChildren(task: RefTask): RefTask[] {
  if (task.kind === 'body') return bodyChildren(task.body, task.bound);
  return exprChildren(task.expr, task.bound);
}

function recordRef(task: RefTask, out: Ref[]): void {
  if (task.kind !== 'expr') return;
  const chain = unwind(task.expr);
  if (chain !== null && !task.bound.has(chain.root)) {
    out.push(chainRef(chain.root, chain.steps));
  }
}

function collectRefs(roots: readonly RefTask[]): Ref[] {
  const out: Ref[] = [];
  drainWorklist(roots, (task) => {
    recordRef(task, out);
    return taskChildren(task);
  });
  return out;
}

export function exprRefs(expr: Expr): Ref[] {
  return collectRefs([exprTask(expr, new Set())]);
}

export function bodyRefs(body: Body): Ref[] {
  const root: RefTask = {
    kind: 'body',
    body,
    bound: new Set(['each', 'count', 'self']),
  };
  return collectRefs([root]);
}

export function addressOf(expr: Expr): string | null {
  const chain = unwind(expr);
  if (chain === null) return null;
  return [chain.root, ...chainRef(chain.root, chain.steps).path].join('.');
}
