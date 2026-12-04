import { present } from '@pkgs/assert-root-shared-ts/present';
import { type Frame, runFrames } from './explicit-frames';
import type { Accessor, Expr } from './hcl-ast';
import { callFunction } from './hcl-functions';
import type { Value } from './hcl-value';
import {
  defineLazy,
  EvalError,
  isList,
  isObject,
  isUnknown,
  sortedKeys,
  stringify,
  truthy,
  UNKNOWN,
} from './hcl-value';
import type { SourceFiles } from './infra-source';

export type Env = {
  readonly names: Readonly<Record<string, Value>>;
  readonly files: SourceFiles;
};

type ForExpr = Extract<Expr, { kind: 'for' }>;
type Request = { readonly expr: Expr; readonly env: Env };
type Evaluation = Frame<Request, Value>;
type Settled =
  | { readonly failed: false; readonly value: Value }
  | { readonly failed: true; readonly error: unknown };

const STEP_LIMIT = 10_000_000;

function isCatchable(error: unknown): boolean {
  return error instanceof EvalError || error instanceof TypeError;
}

export function evaluate(expr: Expr, env: Env): Value {
  try {
    return runFrames(
      evaluation(expr, env),
      (request) => evaluation(request.expr, request.env),
      STEP_LIMIT
    );
  } catch (error) {
    if (isCatchable(error)) return UNKNOWN;
    throw error;
  }
}

function* evaluation(expr: Expr, env: Env): Evaluation {
  switch (expr.kind) {
    case 'literal':
      return expr.value;
    case 'name':
      return rootName(expr.name, env);
    default:
      return yield* compoundEvaluation(expr, env);
  }
}

function* compoundEvaluation(expr: Expr, env: Env): Evaluation {
  switch (expr.kind) {
    case 'template':
      return yield* templateValue(expr.parts, env);
    case 'attr':
      return yield* attrValue(expr, env);
    case 'index':
      return yield* indexValue(expr, env);
    case 'splat':
      return yield* splatValue(expr, env);
    case 'call':
      return yield* callValue(expr, env);
    case 'unary':
      return yield* unaryValue(expr, env);
    default:
      return yield* branchValue(expr, env);
  }
}

function* branchValue(expr: Expr, env: Env): Evaluation {
  switch (expr.kind) {
    case 'binary':
      return yield* binaryValue(expr, env);
    case 'conditional':
      return yield* conditionalValue(expr, env);
    case 'tuple':
      return yield* tupleValue(expr.items, env);
    case 'object':
      return yield* objectValue(expr, env);
    case 'for':
      return yield* forValue(expr, env);
    default:
      throw new EvalError(`no evaluation rule for ${expr.kind}`);
  }
}

function* settle(expr: Expr, env: Env): Generator<Request, Settled, Value> {
  try {
    return { failed: false, value: yield { expr, env } };
  } catch (error) {
    return { failed: true, error };
  }
}

function replay(settled: Settled): () => Value {
  return () => {
    if (settled.failed) throw settled.error;
    return settled.value;
  };
}

function rootName(name: string, env: Env): Value {
  const value = env.names[name];
  if (value === undefined) return UNKNOWN;
  return value;
}

function* templateValue(
  parts: readonly (string | Expr)[],
  env: Env
): Evaluation {
  let out = '';
  for (const part of parts) {
    if (typeof part === 'string') {
      out += part;
      continue;
    }
    const value = yield { expr: part, env };
    if (isUnknown(value)) return UNKNOWN;
    out += stringify(value);
  }
  return out;
}

export function getAttr(target: Value, name: string): Value {
  if (isUnknown(target)) return UNKNOWN;
  if (isObject(target)) {
    const found = target[name];
    return found === undefined ? UNKNOWN : found;
  }
  if (isList(target) && /^\d+$/.test(name)) {
    return target[Number(name)] ?? UNKNOWN;
  }
  return UNKNOWN;
}

function getIndex(target: Value, key: Value): Value {
  if (isUnknown(target) || isUnknown(key)) return UNKNOWN;
  if (isList(target)) {
    const found = target[Number(key)];
    return found === undefined ? UNKNOWN : found;
  }
  if (isObject(target)) return getAttr(target, stringify(key));
  return UNKNOWN;
}

function* attrValue(
  expr: Extract<Expr, { kind: 'attr' }>,
  env: Env
): Evaluation {
  const target = yield { expr: expr.target, env };
  return getAttr(target, expr.name);
}

function* indexValue(
  expr: Extract<Expr, { kind: 'index' }>,
  env: Env
): Evaluation {
  const target = yield { expr: expr.target, env };
  const key = yield { expr: expr.key, env };
  return getIndex(target, key);
}

function splatItems(target: Value): readonly Value[] {
  if (isList(target)) return target;
  return target === null ? [] : [target];
}

function* splatValue(
  expr: Extract<Expr, { kind: 'splat' }>,
  env: Env
): Evaluation {
  const target = yield { expr: expr.target, env };
  if (isUnknown(target)) return UNKNOWN;
  const out: Value[] = [];
  for (const item of splatItems(target)) {
    out.push(yield* splatPath(item, expr.path, env));
  }
  return out;
}

function* splatPath(
  item: Value,
  path: readonly Accessor[],
  env: Env
): Evaluation {
  let current: Value = item;
  for (const step of path) {
    current =
      step.kind === 'attr'
        ? getAttr(current, step.name)
        : getIndex(current, yield { expr: step.key, env });
  }
  return current;
}

function* callValue(
  expr: Extract<Expr, { kind: 'call' }>,
  env: Env
): Evaluation {
  if (expr.name === 'try') return yield* tryValue(expr.args, env);
  const args: Value[] = [];
  for (const arg of expr.args) args.push(yield { expr: arg, env });
  return callFunction(expr.name, args, env.files);
}

function* tryValue(args: readonly Expr[], env: Env): Evaluation {
  for (const arg of args) {
    const settled = yield* settle(arg, env);
    if (!settled.failed) return settled.value;
    if (!isCatchable(settled.error)) throw settled.error;
  }
  return UNKNOWN;
}

function* unaryValue(
  expr: Extract<Expr, { kind: 'unary' }>,
  env: Env
): Evaluation {
  const value = yield { expr: expr.operand, env };
  if (isUnknown(value)) return UNKNOWN;
  if (expr.op === '!') return !truthy(value);
  return -Number(value);
}

function looseEquals(a: Value, b: Value): boolean {
  if (a === b) return true;
  if (
    typeof a === 'object' &&
    typeof b === 'object' &&
    a !== null &&
    b !== null
  ) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

function* binaryValue(
  expr: Extract<Expr, { kind: 'binary' }>,
  env: Env
): Evaluation {
  if (expr.op === '&&' || expr.op === '||') {
    return yield* logicalValue(expr, env);
  }
  const left = yield { expr: expr.left, env };
  const right = yield { expr: expr.right, env };
  if (isUnknown(left) || isUnknown(right)) return UNKNOWN;
  return arithmetic(expr.op, left, right);
}

function* logicalValue(
  expr: Extract<Expr, { kind: 'binary' }>,
  env: Env
): Evaluation {
  const decisive = expr.op === '||';
  const left = yield { expr: expr.left, env };
  if (!isUnknown(left) && truthy(left) === decisive) return decisive;
  const right = yield { expr: expr.right, env };
  if (!isUnknown(right) && truthy(right) === decisive) return decisive;
  if (isUnknown(left) || isUnknown(right)) return UNKNOWN;
  return !decisive;
}

const NUMERIC_OPERATORS: Readonly<
  Record<string, (a: number, b: number) => number | boolean>
> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '%': (a, b) => a % b,
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
};

function arithmetic(op: string, left: Value, right: Value): Value {
  if (op === '==') return looseEquals(left, right);
  if (op === '!=') return !looseEquals(left, right);
  const operator = NUMERIC_OPERATORS[op];
  if (operator === undefined) {
    throw new EvalError(`unsupported operator ${op}`);
  }
  return operator(Number(left), Number(right));
}

function* conditionalValue(
  expr: Extract<Expr, { kind: 'conditional' }>,
  env: Env
): Evaluation {
  const test = yield { expr: expr.test, env };
  if (isUnknown(test)) return UNKNOWN;
  return yield { expr: truthy(test) ? expr.then : expr.otherwise, env };
}

function* tupleValue(items: readonly Expr[], env: Env): Evaluation {
  const out: Value[] = [];
  for (const item of items) out.push(yield { expr: item, env });
  return out;
}

function objectKey(value: Value): string {
  if (isUnknown(value)) throw new EvalError('unknown object key');
  return stringify(value);
}

function* objectValue(
  expr: Extract<Expr, { kind: 'object' }>,
  env: Env
): Evaluation {
  const out: Record<string, Value> = {};
  for (const entry of expr.entries) {
    const key = objectKey(yield { expr: entry.key, env });
    const settled = yield* settle(entry.value, env);
    defineLazy(out, key, replay(settled));
  }
  return out;
}

function entriesOf(collection: Value): [Value, Value][] {
  if (isList(collection)) {
    return collection.map((item, index): [Value, Value] => [index, item]);
  }
  if (isObject(collection)) {
    return sortedKeys(collection).map((key): [Value, Value] => [
      key,
      present(collection[key], `the object entry ${key}`),
    ]);
  }
  throw new EvalError('cannot iterate over a non-collection');
}

function iterationNames(
  env: Env,
  expr: ForExpr,
  key: Value,
  item: Value
): Record<string, Value> {
  const names: Record<string, Value> = { ...env.names, [expr.valueVar]: item };
  if (expr.keyVar !== null) names[expr.keyVar] = key;
  return names;
}

function* forValue(expr: ForExpr, env: Env): Evaluation {
  const collection = yield { expr: expr.collection, env };
  if (isUnknown(collection)) return UNKNOWN;
  const list: Value[] = [];
  const map: Record<string, Value> = {};
  for (const [key, item] of entriesOf(collection)) {
    const inner: Env = {
      names: iterationNames(env, expr, key, item),
      files: env.files,
    };
    if (expr.condition !== null) {
      const keep = yield { expr: expr.condition, env: inner };
      if (isUnknown(keep)) return UNKNOWN;
      if (!truthy(keep)) continue;
    }
    if (!expr.asObject) {
      list.push(yield { expr: expr.valueExpr, env: inner });
      continue;
    }
    const mapKey = yield* mapEntryKey(expr, inner);
    const settled = yield* settle(expr.valueExpr, inner);
    defineLazy(map, mapKey, replay(settled));
  }
  return expr.asObject ? map : list;
}

function* mapEntryKey(
  expr: ForExpr,
  env: Env
): Generator<Request, string, Value> {
  const keyExpr = expr.keyExpr;
  if (keyExpr === null) {
    throw new EvalError('an object for-expression needs a key expression');
  }
  return objectKey(yield { expr: keyExpr, env });
}
