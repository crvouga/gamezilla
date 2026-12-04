import { ATTR, type Attributes } from './attributes';
import { createAllowlistRedactor } from './redaction';

export type ErrorReproduction = {
  readonly format: string;
  readonly value: unknown;
};

const MAX_BYTES = 65_536;
const MAX_NODES = 4096;
const MAX_DEPTH = 32;
const VALIDATION_STEPS = 3 * MAX_NODES + 4;
const CREDENTIAL_KEYS = new Set([
  'password',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'clientsecret',
  'authorization',
  'cookie',
  'setcookie',
  'email',
  'emailaddress',
  'privatekey',
]);

type Budget = { remaining: number; nodes: number };
type Walk = { readonly budget: Budget; readonly ancestors: Set<object> };
type Work =
  | { readonly kind: 'value'; readonly value: unknown; readonly depth: number }
  | {
      readonly kind: 'property';
      readonly owner: object;
      readonly key: string | symbol;
      readonly depth: number;
    }
  | { readonly kind: 'exit'; readonly owner: object };

export function errorReproduction(reproduction: ErrorReproduction): Attributes {
  let encoded: string;
  try {
    if (!/^[a-z][a-z0-9.-]{0,63}$/.test(reproduction.format))
      throw new Error('unsupported');
    validate(reproduction.value);
    encoded = JSON.stringify(reproduction.value);
    if (new TextEncoder().encode(encoded).byteLength > MAX_BYTES)
      throw new Error('too_large');
  } catch (error) {
    return {
      [ATTR.APP_ERROR_REPRODUCTION_STATUS]: rejectionReason(error),
    };
  }
  if (
    createAllowlistRedactor()(ATTR.APP_ERROR_REPRODUCTION, encoded) !== encoded
  )
    return { [ATTR.APP_ERROR_REPRODUCTION_STATUS]: 'redacted' };
  return {
    [ATTR.APP_ERROR_REPRODUCTION_STATUS]: 'available',
    [ATTR.APP_ERROR_REPRODUCTION_FORMAT]: reproduction.format,
    [ATTR.APP_ERROR_REPRODUCTION]: encoded,
  };
}

function rejectionReason(
  error: unknown
): 'too_large' | 'redacted' | 'unsupported' {
  if (
    error instanceof Error &&
    (error.message === 'too_large' || error.message === 'redacted')
  )
    return error.message;
  return 'unsupported';
}

function consume(budget: Budget, count: number): void {
  budget.remaining -= count;
  if (budget.remaining < 0) throw new Error('too_large');
}

function validate(value: unknown): void {
  const walk: Walk = {
    budget: { remaining: MAX_BYTES, nodes: MAX_NODES },
    ancestors: new Set(),
  };
  const pending: Work[] = [{ kind: 'value', value, depth: 0 }];
  for (let step = 0; step < VALIDATION_STEPS; step++) {
    const work = pending.pop();
    if (work === undefined) return;
    const followUps = runWork(work, walk);
    pending.push(...followUps.reverse());
  }
  throw new Error('too_large');
}

function runWork(work: Work, walk: Walk): Work[] {
  switch (work.kind) {
    case 'value':
      return enterValue(work.value, work.depth, walk);
    case 'property':
      return enterProperty(work.owner, work.key, work.depth, walk.budget);
    case 'exit':
      walk.ancestors.delete(work.owner);
      return [];
  }
}

function countNode(budget: Budget, depth: number): void {
  budget.nodes -= 1;
  if (budget.nodes < 0 || depth > MAX_DEPTH) throw new Error('too_large');
  consume(budget, 2);
}

function isJsonNumber(value: unknown): boolean {
  return (
    typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
  );
}

function enterValue(value: unknown, depth: number, walk: Walk): Work[] {
  countNode(walk.budget, depth);
  if (value === null || typeof value === 'boolean') return [];
  if (typeof value === 'string') {
    consume(walk.budget, value.length);
    return [];
  }
  if (isJsonNumber(value)) return [];
  if (typeof value !== 'object') throw new Error('unsupported');
  return enterObject(value, depth, walk);
}

function enterObject(value: object, depth: number, walk: Walk): Work[] {
  if (walk.ancestors.has(value)) throw new Error('unsupported');
  requirePlainContainer(value);
  const keys = ownKeysWithinBudget(value, walk.budget);
  walk.ancestors.add(value);
  const followUps: Work[] = [];
  for (const key of keys) {
    if (Array.isArray(value) && key === 'length') continue;
    followUps.push({ kind: 'property', owner: value, key, depth });
  }
  followUps.push({ kind: 'exit', owner: value });
  return followUps;
}

function requirePlainContainer(value: object): void {
  const prototype = Object.getPrototypeOf(value);
  if (
    !Array.isArray(value) &&
    prototype !== Object.prototype &&
    prototype !== null
  )
    throw new Error('unsupported');
}

function ownKeysWithinBudget(
  value: object,
  budget: Budget
): (string | symbol)[] {
  if (Array.isArray(value) && value.length > budget.nodes)
    throw new Error('too_large');
  const keys = Reflect.ownKeys(value);
  if (keys.length > budget.nodes + 1) throw new Error('too_large');
  if (Array.isArray(value) && keys.length !== value.length + 1)
    throw new Error('unsupported');
  return keys;
}

function enterProperty(
  owner: object,
  key: string | symbol,
  depth: number,
  budget: Budget
): Work[] {
  const property = jsonProperty(owner, key);
  consume(budget, property.key.length + 2);
  return [{ kind: 'value', value: property.value, depth: depth + 1 }];
}

function jsonProperty(
  value: object,
  key: string | symbol
): { key: string; value: unknown } {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (
    typeof key !== 'string' ||
    descriptor?.enumerable !== true ||
    !('value' in descriptor)
  )
    throw new Error('unsupported');
  if (CREDENTIAL_KEYS.has(key.replace(/[._-]/g, '').toLowerCase()))
    throw new Error('redacted');
  if (Array.isArray(value) && !/^(0|[1-9][0-9]*)$/.test(key))
    throw new Error('unsupported');
  return { key, value: descriptor.value };
}
