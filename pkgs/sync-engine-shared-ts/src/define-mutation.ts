import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type {
  ContentRules,
  Mutation,
  ReplicatedMutationInput,
  ServerMutation,
  ServerMutationAction,
  ServerMutationInput,
} from './mutations-types';
import { MutationError } from './mutations-types';

export type ModeratedTextRule = {
  readonly kind: string;
  readonly code: string;
  readonly message: string;
};

const RULES = new WeakMap<object, ModeratedTextRule>();

export function registerModeratedText(
  schema: object,
  rule: ModeratedTextRule
): void {
  RULES.set(schema, rule);
}

export type TextSlot = {
  readonly path: string;
  readonly rule: ModeratedTextRule | undefined;
};

type Step = string | number | null;

type Child = { readonly step: Step; readonly schema: unknown };

const EVERY = '*';

const NO_TEXT: ReadonlySet<string> = new Set([
  'bigint',
  'boolean',
  'date',
  'enum',
  'literal',
  'nan',
  'never',
  'null',
  'number',
  'undefined',
  'void',
]);

const WRAPPERS: Readonly<Record<string, readonly string[]>> = {
  catch: ['innerType'],
  default: ['innerType'],
  intersection: ['left', 'right'],
  nonoptional: ['innerType'],
  nullable: ['innerType'],
  optional: ['innerType'],
  pipe: ['in'],
  prefault: ['innerType'],
  readonly: ['innerType'],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function definitionOf(schema: unknown): Record<string, unknown> | null {
  if (!isRecord(schema)) return null;
  const internals = schema['_zod'];
  if (!isRecord(internals)) return null;
  const def = internals['def'];
  return isRecord(def) ? def : null;
}

function unstepped(schemas: readonly unknown[]): Child[] {
  return schemas.map((schema) => ({ step: null, schema }));
}

function listed(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function objectChildren(def: Record<string, unknown>): Child[] {
  const shape = isRecord(def['shape']) ? def['shape'] : {};
  return Object.entries(shape).map(([step, schema]) => ({ step, schema }));
}

function childrenOf(def: Record<string, unknown>): Child[] | null {
  const type = String(def['type']);
  if (NO_TEXT.has(type)) return [];
  if (type === 'object') return objectChildren(def);
  if (type === 'array') return [{ step: EVERY, schema: def['element'] }];
  if (type === 'record') return [{ step: EVERY, schema: def['valueType'] }];
  if (type === 'tuple')
    return listed(def['items']).map((schema, step) => ({ step, schema }));
  if (type === 'union') return unstepped(listed(def['options']));
  const keys = WRAPPERS[type];
  return keys === undefined ? null : unstepped(keys.map((key) => def[key]));
}

function extend(path: string, step: Step): string {
  if (step === null) return path;
  return path === '' ? String(step) : `${path}.${String(step)}`;
}

const MAX_SCHEMA_NODES = 10_000;

export function textSlots(schema: unknown): readonly TextSlot[] {
  const slots: TextSlot[] = [];
  const pending = [{ path: '', schema }];
  for (let visited = 0; visited < MAX_SCHEMA_NODES; visited++) {
    const next = pending.pop();
    if (next === undefined) return slots;
    const def = definitionOf(next.schema);
    const children = def === null ? null : childrenOf(def);
    if (children === null) {
      const rule = isRecord(next.schema) ? RULES.get(next.schema) : undefined;
      slots.push({ path: next.path, rule });
      continue;
    }
    pending.push(
      ...children
        .map((child) => ({
          path: extend(next.path, child.step),
          schema: child.schema,
        }))
        .reverse()
    );
  }
  throw new Error('moderation: an argument schema is too large to check');
}

function valuesAt(value: unknown, path: string): readonly unknown[] {
  if (path === '') return [value];
  return path.split('.').reduce<readonly unknown[]>(
    (found, step) =>
      found.flatMap((entry) => {
        if (!isRecord(entry)) return [];
        return step === EVERY ? Object.values(entry) : [entry[step]];
      }),
    [value]
  );
}

function assertModeratedText(
  slots: readonly TextSlot[],
  args: unknown,
  rules: ContentRules | undefined
): void {
  for (const { path, rule } of slots) {
    if (rule === undefined) continue;
    if (rules === undefined)
      throw new Error(
        'moderation: this mutation host supplies no content rules (MutationEnv.contentRules)'
      );
    for (const value of valuesAt(args, path)) {
      if (typeof value !== 'string') continue;
      if (!rules.checkWrite(rule.kind, value.trim()).allowed)
        throw new MutationError(rule.code, rule.message);
    }
  }
}

const DEFAULT_OPERATION_EXPIRY_MS = 24 * 60 * 60 * 1000;
const MAX_OPERATION_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ACTION_LIFETIME_MS = 24 * 60 * 60 * 1000;

type AnyServerMutationInput = ServerMutationInput<string, unknown, unknown>;

function isWithin(value: number, max: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= max;
}

function resolveExpiry(input: AnyServerMutationInput): number {
  const expiresAfterMs = input.expiresAfterMs ?? DEFAULT_OPERATION_EXPIRY_MS;
  assert.ok(
    isWithin(expiresAfterMs, MAX_OPERATION_EXPIRY_MS),
    `Mutation ${input.name}: expiresAfterMs must be within 1..${String(MAX_OPERATION_EXPIRY_MS)}`
  );
  return expiresAfterMs;
}

function resolveAction(
  input: AnyServerMutationInput
): { readonly action: ServerMutationAction } | Record<never, never> {
  const { action } = input;
  if (action === undefined) return {};
  assert.ok(
    isWithin(action.lifetimeMs, MAX_ACTION_LIFETIME_MS),
    `Mutation ${input.name}: action.lifetimeMs must be within 1..${String(MAX_ACTION_LIFETIME_MS)}`
  );
  return {
    action: {
      kind: action.kind,
      lifetimeMs: action.lifetimeMs,
      audience: action.audience ?? 'device',
    },
  };
}

function resolveSerializeBy(
  input: AnyServerMutationInput
): Pick<ServerMutation<string, unknown, unknown>, 'serializeBy'> {
  return input.serializeBy === undefined
    ? {}
    : { serializeBy: input.serializeBy };
}

function toServerMutation(
  input: AnyServerMutationInput
): ServerMutation<string, unknown, unknown> {
  const expiresAfterMs = resolveExpiry(input);
  const action = resolveAction(input);
  return {
    name: input.name,
    execution: 'server',
    args: input.args,
    result: input.result,
    expiresAfterMs,
    requiresOnline: input.requiresOnline ?? false,
    ...action,
    ...resolveSerializeBy(input),
    run: () => Promise.resolve(),
  };
}

function withModeratedText(m: Mutation<unknown>): Mutation<unknown> {
  const slots = textSlots(m.args);
  if (slots.every((slot) => slot.rule === undefined)) return m;
  return {
    ...m,
    async run(ctx, args) {
      assertModeratedText(slots, args, ctx.env.contentRules);
      await m.run(ctx, args);
    },
  };
}

export function defineMutation<const N extends string, A, R>(
  m: ServerMutationInput<N, A, R>
): ServerMutation<N, A, R>;
export function defineMutation<A>(m: ReplicatedMutationInput<A>): Mutation<A>;
export function defineMutation(
  m: AnyServerMutationInput | ReplicatedMutationInput<unknown>
): Mutation<unknown> {
  return m.execution === 'server' ? toServerMutation(m) : withModeratedText(m);
}
