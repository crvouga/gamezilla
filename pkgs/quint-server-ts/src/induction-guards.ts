import {
  expressionToString,
  type QuintEx,
  type QuintModule,
} from '@informalsystems/quint';
import { collectTree, firstInTree } from './expression-tree';
import { type Procedure, runProcedure } from './procedure-driver';

type ActionBinding =
  | { readonly kind: 'not-action' }
  | { readonly kind: 'rejected' }
  | {
      readonly kind: 'bound';
      readonly body: QuintEx;
      readonly args: ReadonlyMap<string, QuintEx>;
    };

function appArguments(expression: QuintEx): readonly QuintEx[] {
  return expression.kind === 'app' ? expression.args : [];
}

function names(expression: QuintEx): readonly string[] | undefined {
  const reached = collectTree(expression, appArguments, (node) => node);
  if (reached.some((node) => node.kind === 'let' || node.kind === 'lambda'))
    return undefined;
  return reached.flatMap((node) => (node.kind === 'name' ? [node.name] : []));
}

function conditionChildren(expression: QuintEx): readonly QuintEx[] {
  if (expression.kind === 'let') return [expression.expr];
  return appArguments(expression);
}

function guardCandidate(
  expression: QuintEx,
  allowed: ReadonlySet<string>
): QuintEx | undefined {
  if (expression.kind !== 'app' || expression.opcode !== 'ite')
    return undefined;
  const candidate = expression.args[0];
  const references = candidate === undefined ? undefined : names(candidate);
  return references !== undefined &&
    references.length > 0 &&
    references.every((name) => allowed.has(name))
    ? candidate
    : undefined;
}

function condition(
  expression: QuintEx,
  allowed: ReadonlySet<string>
): QuintEx | undefined {
  return firstInTree(expression, conditionChildren, (node) =>
    guardCandidate(node, allowed)
  );
}

function substitute(
  expression: QuintEx,
  args: ReadonlyMap<string, QuintEx>
): QuintEx {
  return runProcedure<QuintEx, QuintEx>(expression, (node) =>
    substituteStep(node, args)
  );
}

function* substituteStep(
  expression: QuintEx,
  args: ReadonlyMap<string, QuintEx>
): Procedure<QuintEx, QuintEx> {
  if (expression.kind === 'name')
    return args.get(expression.name) ?? expression;
  if (expression.kind !== 'app') return expression;
  const substituted: QuintEx[] = [];
  for (const child of expression.args) substituted.push(yield child);
  return { ...expression, args: substituted };
}

function actionBinding(
  expression: QuintEx,
  module: QuintModule
): ActionBinding {
  if (expression.kind !== 'app') return { kind: 'not-action' };
  const definition = module.declarations.find(
    (declaration) =>
      declaration.kind === 'def' && declaration.name === expression.opcode
  );
  if (definition?.kind !== 'def' || definition.qualifier !== 'action')
    return { kind: 'not-action' };
  const body = definition.expr;
  const params = body.kind === 'lambda' ? body.params : [];
  if (params.length !== expression.args.length) return { kind: 'rejected' };
  const args = new Map<string, QuintEx>();
  for (const [index, param] of params.entries()) {
    const argument = expression.args[index];
    if (argument?.kind !== 'name') return { kind: 'rejected' };
    args.set(param.name, argument);
  }
  return { kind: 'bound', body, args };
}

function guardOfCall(
  expression: QuintEx,
  module: QuintModule
): QuintEx | undefined {
  const binding = actionBinding(expression, module);
  if (binding.kind !== 'bound') return undefined;
  const globals = module.declarations.flatMap((declaration) =>
    declaration.kind === 'var' ? [declaration.name] : []
  );
  const allowed = new Set([...globals, ...binding.args.keys()]);
  const { body } = binding;
  const guard = condition(body.kind === 'lambda' ? body.expr : body, allowed);
  return guard === undefined ? undefined : substitute(guard, binding.args);
}

function searchChildren(
  expression: QuintEx,
  module: QuintModule
): readonly QuintEx[] {
  return actionBinding(expression, module).kind === 'rejected'
    ? []
    : appArguments(expression);
}

export function inductionGuard(
  expression: QuintEx,
  module: QuintModule
): string | undefined {
  const guard = firstInTree(
    expression,
    (node) => searchChildren(node, module),
    (node) => guardOfCall(node, module)
  );
  return guard === undefined ? undefined : expressionToString(guard);
}
