import {
  getSignatures,
  type QuintEx,
  type QuintLambda,
  type QuintLet,
  type QuintModule,
} from '@informalsystems/quint';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { type Procedure, runProcedure } from './procedure-driver';

type Scope = ReadonlyMap<string, QuintEx>;
type Expansion = {
  definitions: Scope;
  builtins: ReadonlyMap<string, unknown>;
  visits: number;
  bound: number;
  reserved: ReadonlySet<string>;
  generated: Set<string>;
  draws: boolean;
};
type ExpandRequest = { readonly expression: QuintEx; readonly scope: Scope };
type ExpandStep = Procedure<ExpandRequest, QuintEx>;

const RECORD_DEPTH_LIMIT = 100_000;

export function frameExpression(module: QuintModule) {
  const state: Expansion = {
    definitions: new Map(
      module.declarations.flatMap((declaration) =>
        declaration.kind === 'def' ? [[declaration.name, declaration.expr]] : []
      )
    ),
    builtins: getSignatures(),
    visits: 0,
    bound: 0,
    reserved: new Set(
      module.declarations.map((item) =>
        item.kind === 'import' ||
        item.kind === 'export' ||
        item.kind === 'instance'
          ? ''
          : item.name
      )
    ),
    generated: new Set(),
    draws: false,
  };
  return (expression: QuintEx, draws = false) => {
    state.draws = draws;
    return runProcedure<ExpandRequest, QuintEx>(
      { expression, scope: new Map<string, QuintEx>() },
      (request) => openExpansion(request, state)
    );
  };
}

function openExpansion(request: ExpandRequest, state: Expansion): ExpandStep {
  if (++state.visits > 500_000) throw new Error('frame expansion limit');
  const { expression, scope } = request;
  if (expression.kind === 'name') return expandName(expression, scope, state);
  if (expression.kind === 'let') return expandLet(expression, scope, state);
  if (expression.kind === 'lambda')
    return expandLambda(expression, scope, state);
  if (expression.kind === 'app')
    return expandApplication(expression, scope, state);
  return returnExpression(expression);
}

function* returnExpression(expression: QuintEx): ExpandStep {
  return expression;
}

function* expandName(
  expression: QuintEx & { kind: 'name' },
  scope: Scope,
  state: Expansion
): ExpandStep {
  const local = scope.get(expression.name);
  if (local !== undefined) return local;
  const definition = state.definitions.get(expression.name);
  if (definition !== undefined)
    return yield { expression: definition, scope: new Map() };
  return unresolvedName(expression, state);
}

function unresolvedName(
  expression: QuintEx & { kind: 'name' },
  state: Expansion
): QuintEx {
  const { name } = expression;
  if (
    !state.reserved.has(name) &&
    !state.generated.has(name) &&
    !state.builtins.has(name)
  )
    throw new Error('unknown frame name');
  return expression;
}

function* expandLet(
  expression: QuintLet,
  scope: Scope,
  state: Expansion
): ExpandStep {
  if (expression.opdef.qualifier === 'nondet' && !state.draws)
    throw new Error('nondeterministic candidate');
  const bound =
    expression.opdef.qualifier === 'nondet'
      ? boundName(expression.opdef.id, state)
      : yield { expression: expression.opdef.expr, scope };
  const next = new Map(scope);
  next.set(expression.opdef.name, bound);
  return yield { expression: expression.expr, scope: next };
}

function boundName(id: bigint, state: Expansion): QuintEx & { kind: 'name' } {
  const name = freshBoundName(state);
  state.generated.add(name);
  return { kind: 'name', name, id };
}

function freshBoundName(state: Expansion): string {
  for (let attempt = 0; attempt <= state.reserved.size; attempt++) {
    const name = `__frame_bound_${String(state.bound++)}`;
    if (!state.reserved.has(name)) return name;
  }
  throw new Error('no unreserved frame binding name is left');
}

function* expandLambda(
  expression: QuintLambda,
  scope: Scope,
  state: Expansion
): ExpandStep {
  const next = new Map(scope);
  const params = expression.params.map((param) => {
    const bound = boundName(param.id, state);
    next.set(param.name, bound);
    return { ...param, name: bound.name };
  });
  const body = yield { expression: expression.expr, scope: next };
  return { ...expression, params, expr: body };
}

function* expandApplication(
  expression: QuintEx & { kind: 'app' },
  scope: Scope,
  state: Expansion
): ExpandStep {
  const args: QuintEx[] = [];
  for (const argument of expression.args)
    args.push(yield { expression: argument, scope });
  const call = yield* resolveCall(expression.opcode, scope, state);
  if (call !== undefined) return yield invocation(call, args);
  const value = fieldValue(expression.opcode, args);
  if (value !== undefined) return value;
  if (!state.builtins.has(expression.opcode))
    throw new Error('unknown frame operator');
  return { ...expression, args };
}

function* resolveCall(
  opcode: string,
  scope: Scope,
  state: Expansion
): Procedure<ExpandRequest, QuintEx | undefined> {
  const local = scope.get(opcode);
  if (local !== undefined) return local;
  const definition = state.definitions.get(opcode);
  if (definition === undefined) return undefined;
  return yield { expression: definition, scope: new Map() };
}

function invocation(call: QuintEx, args: readonly QuintEx[]): ExpandRequest {
  if (call.kind !== 'lambda' || call.params.length !== args.length)
    throw new Error('unrecognized frame call');
  const parameters = new Map(
    call.params.map((param, index) => [
      param.name,
      present(args[index], 'args[index]'),
    ])
  );
  return { expression: call.expr, scope: parameters };
}

function fieldValue(
  opcode: string,
  args: readonly QuintEx[]
): QuintEx | undefined {
  const key = args[1];
  if (opcode !== 'field' || key?.kind !== 'str') return undefined;
  return recordField(args[0], key.value);
}

function recordField(
  record: QuintEx | undefined,
  key: string
): QuintEx | undefined {
  let current = record;
  for (let depth = 0; depth < RECORD_DEPTH_LIMIT; depth++) {
    if (current?.kind !== 'app') return undefined;
    if (current.opcode === 'Rec') return recordEntry(current.args, key);
    if (current.opcode !== 'with') return undefined;
    if (current.args[1]?.kind === 'str' && current.args[1].value === key)
      return current.args[2];
    current = current.args[0];
  }
  throw new Error('frame record nesting exceeds its limit');
}

function recordEntry(
  args: readonly QuintEx[],
  key: string
): QuintEx | undefined {
  for (let index = 0; index < args.length; index += 2) {
    const field = args[index];
    if (field?.kind === 'str' && field.value === key) return args[index + 1];
  }
  return undefined;
}
