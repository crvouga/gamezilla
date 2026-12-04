import {
  expressionToString,
  newIdGenerator,
  parsePhase1fromText,
  type QuintEx,
} from '@informalsystems/quint';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { collectTree, walkTree } from './expression-tree';
import { frameExpression } from './frame-expression';
import { type Procedure, runProcedure } from './procedure-driver';

type FrameInput = {
  readonly source: string;
  readonly module: string;
  readonly candidate: string;
  readonly step: string;
};

export function preservationTargets(input: FrameInput): readonly string[] {
  const parsed = parsePhase1fromText(newIdGenerator(), input.source, 'frame');
  const module = parsed.modules.find((item) => item.name === input.module);
  const step = parsePhase1fromText(
    newIdGenerator(),
    `module frame_step { action step = ${input.step} }`,
    'frame-step'
  );
  const action = step.modules[0]?.declarations[0];
  const candidate = module?.declarations.find(
    (item) => item.kind === 'def' && item.name === input.candidate
  );
  if (
    parsed.errors.length > 0 ||
    step.errors.length > 0 ||
    module === undefined ||
    action?.kind !== 'def' ||
    candidate?.kind !== 'def'
  )
    return [input.candidate];
  try {
    const expand = frameExpression(module);
    const kept = unchanged(expand(action.expr, true));
    const variables = new Set(
      module.declarations.flatMap((item) =>
        item.kind === 'var' ? [item.name] : []
      )
    );
    const definitions = new Map(
      module.declarations.flatMap((item) =>
        item.kind === 'def' ? [[item.name, item.expr]] : []
      )
    );
    return conjuncts(candidate.expr, definitions)
      .filter((expression) =>
        references(expand(expression), variables).some(
          (name) => !kept.has(name)
        )
      )
      .map(expressionToString);
  } catch {
    return [input.candidate];
  }
}

function intersect(sets: readonly ReadonlySet<string>[]): Set<string> {
  return new Set(
    [...(sets[0] ?? [])].filter((name) => sets.every((set) => set.has(name)))
  );
}

type UnchangedRequest = {
  readonly expression: QuintEx;
  readonly facts: ReadonlyMap<string, boolean>;
};
type UnchangedStep = Procedure<UnchangedRequest, Set<string>>;

function unchanged(expression: QuintEx): Set<string> {
  return runProcedure<UnchangedRequest, Set<string>>(
    { expression, facts: new Map() },
    (request) => unchangedStep(request.expression, request.facts)
  );
}

function* unchangedStep(
  expression: QuintEx,
  facts: ReadonlyMap<string, boolean>
): UnchangedStep {
  if (expression.kind !== 'app') return new Set();
  if (expression.opcode === 'assign')
    return unchangedAssignment(expression.args);
  if (expression.opcode === 'actionAll' || expression.opcode === 'and')
    return yield* unchangedAll(expression.args, facts);
  if (expression.opcode === 'actionAny' || expression.opcode === 'or')
    return yield* unchangedAny(expression.args, facts);
  if (expression.opcode === 'ite')
    return yield* unchangedIte(expression.args, facts);
  return new Set();
}

function unchangedAssignment(args: readonly QuintEx[]): Set<string> {
  const [left, right] = args;
  return left?.kind === 'name' &&
    right?.kind === 'name' &&
    left.name === right.name
    ? new Set([left.name])
    : new Set();
}

function* unchangedEach(
  expressions: readonly QuintEx[],
  facts: ReadonlyMap<string, boolean>
): Generator<UnchangedRequest, Set<string>[], Set<string>> {
  const sets: Set<string>[] = [];
  for (const expression of expressions) sets.push(yield { expression, facts });
  return sets;
}

function* unchangedAll(
  args: readonly QuintEx[],
  facts: ReadonlyMap<string, boolean>
): UnchangedStep {
  const sets = yield* unchangedEach(args, conjunctionFacts(args, facts));
  return new Set(sets.flatMap((set) => [...set]));
}

function* unchangedAny(
  args: readonly QuintEx[],
  facts: ReadonlyMap<string, boolean>
): UnchangedStep {
  return intersect(yield* unchangedEach(args, facts));
}

function* unchangedIte(
  args: readonly QuintEx[],
  facts: ReadonlyMap<string, boolean>
): UnchangedStep {
  const condition = args[0];
  const known =
    condition === undefined
      ? undefined
      : facts.get(expressionToString(condition));
  if (known === undefined)
    return intersect(yield* unchangedEach(args.slice(1), facts));
  const branch = present(args[known ? 1 : 2], 'expression.args[known ? 1 : 2]');
  return yield { expression: branch, facts };
}

function conjunctionFacts(
  expressions: readonly QuintEx[],
  facts: ReadonlyMap<string, boolean>
): ReadonlyMap<string, boolean> {
  const next = new Map(facts);
  for (const expression of expressions) {
    if (hasAssignment(expression)) continue;
    if (
      expression.kind === 'app' &&
      expression.opcode === 'not' &&
      expression.args[0] !== undefined
    )
      next.set(expressionToString(expression.args[0]), false);
    else next.set(expressionToString(expression), true);
  }
  return next;
}

function children(expression: QuintEx): readonly QuintEx[] {
  if (expression.kind === 'app') return expression.args;
  if (expression.kind === 'lambda') return [expression.expr];
  return [];
}

function hasAssignment(expression: QuintEx): boolean {
  return walkTree(
    expression,
    children,
    (node) => node.kind === 'app' && node.opcode === 'assign'
  );
}

function references(
  expression: QuintEx,
  variables: ReadonlySet<string>
): readonly string[] {
  return collectTree(expression, children, (node) =>
    node.kind === 'name' && variables.has(node.name) ? node.name : undefined
  );
}

type ConjunctNode = {
  readonly expression: QuintEx;
  readonly seen: ReadonlySet<string>;
};

function conjuncts(
  expression: QuintEx,
  definitions: ReadonlyMap<string, QuintEx>,
  seen: ReadonlySet<string> = new Set()
): readonly QuintEx[] {
  return collectTree<ConjunctNode, QuintEx>(
    { expression, seen },
    (node) => conjunctChildren(node, definitions),
    (node) =>
      namedConjunction(node.expression, definitions) === undefined &&
      !isConjunction(node.expression)
        ? node.expression
        : undefined
  );
}

function conjunctChildren(
  node: ConjunctNode,
  definitions: ReadonlyMap<string, QuintEx>
): readonly ConjunctNode[] {
  const named = namedConjunction(node.expression, definitions);
  if (named !== undefined) {
    if (node.seen.has(named.name)) throw new Error('recursive candidate');
    return [
      {
        expression: named.body,
        seen: new Set([...node.seen, named.name]),
      },
    ];
  }
  if (node.expression.kind === 'app' && isConjunction(node.expression))
    return node.expression.args.map((argument) => ({
      expression: argument,
      seen: node.seen,
    }));
  return [];
}

function namedConjunction(
  expression: QuintEx,
  definitions: ReadonlyMap<string, QuintEx>
): { readonly name: string; readonly body: QuintEx } | undefined {
  if (expression.kind !== 'name') return undefined;
  const body = definitions.get(expression.name);
  return body !== undefined && isConjunction(body)
    ? { name: expression.name, body }
    : undefined;
}

function isConjunction(expression: QuintEx): boolean {
  return (
    expression.kind === 'app' &&
    (expression.opcode === 'actionAll' || expression.opcode === 'and')
  );
}
