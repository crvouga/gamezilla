import { drainWorklist } from './bounded-worklist';
import type { Expr } from './hcl-ast';
import type { Env } from './hcl-eval';
import { evaluate } from './hcl-eval';
import type { Value } from './hcl-value';
import { isList, isObject, isUnknown } from './hcl-value';

type Optional = { readonly type: Expr; readonly fallback: Value | undefined };

type Slot = (value: Value) => void;

type Frame = {
  readonly type: Expr;
  readonly value: Value;
  readonly slot: Slot;
};

type Entries = { readonly [key: string]: Value };

const ELEMENT_WISE = new Set(['list', 'set', 'tuple']);

function optionalOf(expr: Expr, env: Env): Optional | null {
  if (expr.kind !== 'call' || expr.name !== 'optional') return null;
  const [type, fallback] = expr.args;
  if (type === undefined) return null;
  return {
    type,
    fallback: fallback === undefined ? undefined : evaluate(fallback, env),
  };
}

function defineValue(
  target: Record<string, Value>,
  key: string,
  value: Value
): void {
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    writable: true,
    value,
  });
}

function leaf(frame: Frame): Frame[] {
  frame.slot(frame.value);
  return [];
}

function literalKey(key: Expr): string | null {
  return key.kind === 'literal' ? String(key.value) : null;
}

type Field = {
  readonly key: string;
  readonly valueExpr: Expr;
  readonly present: Value | undefined;
};

function fieldFrame(
  { key, valueExpr, present }: Field,
  env: Env,
  out: Record<string, Value>
): Frame | null {
  const opt = optionalOf(valueExpr, env);
  if (present === undefined || present === null) {
    defineValue(out, key, opt === null ? null : (opt.fallback ?? null));
    return null;
  }
  defineValue(out, key, null);
  return {
    type: opt === null ? valueExpr : opt.type,
    value: present,
    slot: (converted) => defineValue(out, key, converted),
  };
}

function objectFrames(
  attrs: Extract<Expr, { kind: 'object' }>,
  value: Entries,
  env: Env,
  out: Record<string, Value>
): Frame[] {
  const frames: Frame[] = [];
  for (const entry of attrs.entries) {
    const key = literalKey(entry.key);
    if (key === null) continue;
    const frame = fieldFrame(
      { key, valueExpr: entry.value, present: value[key] },
      env,
      out
    );
    if (frame !== null) frames.push(frame);
  }
  for (const [key, kept] of Object.entries(value)) {
    if (!(key in out)) defineValue(out, key, kept);
  }
  return frames;
}

function listFrames(
  inner: Expr,
  value: readonly Value[],
  out: Value[]
): Frame[] {
  return value.map((item, index) => ({
    type: inner,
    value: item,
    slot: (converted) => {
      out[index] = converted;
    },
  }));
}

function mapFrames(
  inner: Expr,
  value: Entries,
  out: Record<string, Value>
): Frame[] {
  return Object.entries(value).map(([key, item]) => {
    defineValue(out, key, null);
    return {
      type: inner,
      value: item,
      slot: (converted) => defineValue(out, key, converted),
    };
  });
}

type Container = {
  readonly name: string;
  readonly inner: Expr;
  readonly value: Value;
  readonly env: Env;
  readonly slot: Slot;
};

function containerFrames({
  name,
  inner,
  value,
  env,
  slot,
}: Container): Frame[] | null {
  if (name === 'object' && inner.kind === 'object' && isObject(value)) {
    const out: Record<string, Value> = {};
    slot(out);
    return objectFrames(inner, value, env, out);
  }
  if (ELEMENT_WISE.has(name) && isList(value)) {
    const out: Value[] = value.map(() => null);
    slot(out);
    return listFrames(inner, value, out);
  }
  if (name === 'map' && isObject(value)) {
    const out: Record<string, Value> = {};
    slot(out);
    return mapFrames(inner, value, out);
  }
  return null;
}

function convertStep(frame: Frame, env: Env): Frame[] {
  const { type, value } = frame;
  if (type.kind !== 'call' || isUnknown(value) || value === null) {
    return leaf(frame);
  }
  const [inner] = type.args;
  if (inner === undefined) return leaf(frame);
  return (
    containerFrames({
      name: type.name,
      inner,
      value,
      env,
      slot: frame.slot,
    }) ?? leaf(frame)
  );
}

export function convertToType(type: Expr, value: Value, env: Env): Value {
  let result: Value = value;
  const root: Frame = {
    type,
    value,
    slot: (converted) => {
      result = converted;
    },
  };
  drainWorklist([root], (frame) => convertStep(frame, env));
  return result;
}
