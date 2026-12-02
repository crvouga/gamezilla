import { type Expansion, foldTree } from './tree-fold';

export type QuintValue =
  | boolean
  | string
  | number
  | bigint
  | readonly QuintValue[]
  | ReadonlySet<QuintValue>
  | ReadonlyMap<QuintValue, QuintValue>
  | { readonly [field: string]: QuintValue };

type ItfRecord = { readonly [key: string]: unknown };

function isObject(value: unknown): value is ItfRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function only(value: ItfRecord, key: string): boolean {
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === key;
}

function list(value: unknown, what: string): readonly unknown[] {
  if (!isList(value)) throw new Error(`itf: ${what} is not a list`);
  return value;
}

function pairsOf<T>(flat: readonly T[]): (readonly [T, T])[] {
  const pairs: (readonly [T, T])[] = [];
  for (let at = 0; at < flat.length; at += 2) {
    const key = flat[at];
    const value = flat[at + 1];
    if (key === undefined || value === undefined) {
      throw new Error('itf: a pair is missing its key or value');
    }
    pairs.push([key, value]);
  }
  return pairs;
}

function sequenceOf(items: readonly unknown[]): Expansion<unknown, QuintValue> {
  return { children: items, combine: (results) => [...results] };
}

function bigintValue(raw: unknown): QuintValue {
  const big = BigInt(String(raw));
  return big >= BigInt(Number.MIN_SAFE_INTEGER) &&
    big <= BigInt(Number.MAX_SAFE_INTEGER)
    ? Number(big)
    : big;
}

function mapEntry(entry: unknown): readonly [unknown, unknown] {
  const [key, value] = list(entry, '#map entry');
  if (key === undefined || value === undefined) {
    throw new Error('itf: #map entry is not a pair');
  }
  return [key, value];
}

function mapOf(entries: readonly unknown[]): Expansion<unknown, QuintValue> {
  return {
    children: entries.flatMap(mapEntry),
    combine: (results) => new Map(pairsOf(results)),
  };
}

function recordFrom(
  fields: readonly string[],
  values: readonly QuintValue[]
): QuintValue {
  const record: { [field: string]: QuintValue } = {};
  for (const [index, field] of fields.entries()) {
    const value = values[index];
    if (value === undefined)
      throw new Error(`itf: no value for field ${field}`);
    record[field] = value;
  }
  return record;
}

function recordOf(obj: ItfRecord): Expansion<unknown, QuintValue> {
  const fields = Object.keys(obj);
  return {
    children: fields.map((field) => obj[field]),
    combine: (results) => recordFrom(fields, results),
  };
}

function expandObject(obj: ItfRecord): Expansion<unknown, QuintValue> {
  if (only(obj, '#bigint')) return { leaf: bigintValue(obj['#bigint']) };
  if (only(obj, '#tup')) return sequenceOf(list(obj['#tup'], '#tup'));
  if (only(obj, '#set')) {
    return {
      children: list(obj['#set'], '#set'),
      combine: (results) => new Set(results),
    };
  }
  if (only(obj, '#map')) return mapOf(list(obj['#map'], '#map'));
  if (only(obj, '#unserializable')) {
    throw new Error(
      `itf: unserializable value ${String(obj['#unserializable'])}`
    );
  }
  return recordOf(obj);
}

function expandItf(value: unknown): Expansion<unknown, QuintValue> {
  if (
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'number'
  ) {
    return { leaf: value };
  }
  if (value === null) throw new Error('itf: null is not a Quint value');
  if (isList(value)) return sequenceOf(value);
  if (isObject(value)) return expandObject(value);
  throw new Error(`itf: ${typeof value} is not a JSON value`);
}

export function decodeItfValue(value: unknown): QuintValue {
  return foldTree(value, expandItf);
}

function isVariant(
  obj: ItfRecord
): obj is { readonly tag: string; readonly value: unknown } {
  const keys = Object.keys(obj);
  return (
    keys.length === 2 &&
    keys.includes('tag') &&
    keys.includes('value') &&
    typeof obj['tag'] === 'string'
  );
}

function isUnit(value: unknown): boolean {
  return isList(value) && value.length === 0;
}

function isSetValue(value: unknown): value is ReadonlySet<unknown> {
  return value instanceof Set;
}

function isMapValue(value: unknown): value is ReadonlyMap<unknown, unknown> {
  return value instanceof Map;
}

/** Renders a value the product observed as it is, even when it is not a Quint value. */
function renderLeaf(value: unknown): string | undefined {
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'bigint') return value.toString();
  return undefined;
}

function renderedPairs(rendered: readonly string[]): string[] {
  return pairsOf(rendered).map(([key, item]) => `${key} -> ${item}`);
}

function fieldsText(
  fields: readonly string[],
  rendered: readonly string[]
): string {
  const parts = fields.map((field, index) => {
    const text = rendered[index];
    if (text === undefined)
      throw new Error(`itf: no rendering for field ${field}`);
    return `${field}: ${text}`;
  });
  return `{ ${parts.join(', ')} }`;
}

function recordText(obj: ItfRecord): Expansion<unknown, string> {
  const fields = Object.keys(obj).sort();
  return {
    children: fields.map((field) => obj[field]),
    combine: (rendered) => fieldsText(fields, rendered),
  };
}

function variantText(obj: {
  readonly tag: string;
  readonly value: unknown;
}): Expansion<unknown, string> {
  if (isUnit(obj.value)) return { leaf: obj.tag };
  return {
    children: [obj.value],
    combine: (rendered) => `${obj.tag}(${rendered.join(', ')})`,
  };
}

function expandComposite(value: unknown): Expansion<unknown, string> {
  if (isList(value)) {
    return {
      children: value,
      combine: (rendered) => `(${rendered.join(', ')})`,
    };
  }
  if (isSetValue(value)) {
    return {
      children: [...value],
      combine: (rendered) => `Set(${[...rendered].sort().join(', ')})`,
    };
  }
  if (isMapValue(value)) {
    return {
      children: [...value].flat(),
      combine: (rendered) =>
        `Map(${renderedPairs(rendered).sort().join(', ')})`,
    };
  }
  if (!isObject(value)) throw new Error('quint: value cannot be rendered');
  if (isVariant(value)) return variantText(value);
  return recordText(value);
}

function expandQuint(value: unknown): Expansion<unknown, string> {
  const leaf = renderLeaf(value);
  if (leaf !== undefined) return { leaf };
  return expandComposite(value);
}

export function renderQuint(value: unknown): string {
  return foldTree(value, expandQuint);
}

export function quintEqual(a: unknown, b: unknown): boolean {
  return renderQuint(a) === renderQuint(b);
}

export function variant(tag: string, value: QuintValue = []): QuintValue {
  return { tag, value };
}

export type ItfState = {
  readonly action: string;
  readonly picks: Readonly<Record<string, QuintValue>>;
  readonly vars: Readonly<Record<string, QuintValue>>;
};

export type ItfTrace = {
  readonly vars: readonly string[];
  readonly states: readonly ItfState[];
};

const ACTION_TAKEN = 'mbt::actionTaken';
const NONDET_PICKS = 'mbt::nondetPicks';

function decodePicks(raw: unknown): Record<string, QuintValue> {
  if (!isObject(raw)) return {};
  const picks: Record<string, QuintValue> = {};
  for (const [name, option] of Object.entries(raw)) {
    if (isObject(option) && option['tag'] === 'Some') {
      picks[name] = decodeItfValue(option['value'] ?? null);
    }
  }
  return picks;
}

function decodeState(state: unknown, modelVars: readonly string[]): ItfState {
  if (!isObject(state)) throw new Error('itf: a state is not an object');
  const values: Record<string, QuintValue> = {};
  for (const name of modelVars) {
    const inner = state[name];
    if (inner === undefined) throw new Error(`itf: state lacks ${name}`);
    values[name] = decodeItfValue(inner);
  }
  return {
    action: String(state[ACTION_TAKEN]),
    picks: decodePicks(state[NONDET_PICKS]),
    vars: values,
  };
}

function isRecordLike(value: unknown): value is ItfRecord {
  return typeof value === 'object' && value !== null;
}

export function decodeItfTrace(json: unknown): ItfTrace {
  if (!isRecordLike(json)) throw new Error('itf: trace is not an object');
  const vars = list(json['vars'], 'vars').map(String);
  const modelVars = vars.filter((name) => !name.startsWith('mbt::'));
  if (!vars.includes(ACTION_TAKEN)) {
    throw new Error(
      'itf: trace has no mbt::actionTaken — run quint with --mbt'
    );
  }
  const states = list(json['states'], 'states').map((state) =>
    decodeState(state, modelVars)
  );
  return { vars: modelVars, states };
}
