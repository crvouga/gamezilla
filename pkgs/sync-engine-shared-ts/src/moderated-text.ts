import type { ContentRules } from './mutations-types';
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

export function textSlots(schema: unknown, path = ''): readonly TextSlot[] {
  const def = definitionOf(schema);
  const children = def === null ? null : childrenOf(def);
  if (children === null) {
    const rule = isRecord(schema) ? RULES.get(schema) : undefined;
    return [{ path, rule }];
  }
  return children.flatMap((child) =>
    textSlots(child.schema, extend(path, child.step))
  );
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

export function assertModeratedText(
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
