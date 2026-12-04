import { present } from '@pkgs/assert-root-shared-ts/present';

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { readonly [k: string]: JsonValue };

export function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const JSON_NODE_LIMIT = 10_000_000;

type JsonFrame = {
  readonly source: unknown;
  readonly path: string;
  readonly place: (json: JsonValue) => void;
};

function expandArray(frame: JsonFrame, items: readonly unknown[]): JsonFrame[] {
  const out: JsonValue[] = [];
  frame.place(out);
  return items.map((item, index) => ({
    source: item,
    path: `${frame.path}[${String(index)}]`,
    place: (json) => {
      out[index] = json;
    },
  }));
}

function expandObject(
  frame: JsonFrame,
  source: Record<string, unknown>
): JsonFrame[] {
  const out: Record<string, JsonValue> = {};
  frame.place(out);
  return Object.keys(source)
    .sort()
    .map((key) => ({
      source: source[key],
      path: `${frame.path}.${key}`,
      place: (json) => {
        out[key] = json;
      },
    }));
}

function expandJsonFrame(frame: JsonFrame): JsonFrame[] {
  const { source, path, place } = frame;
  if (
    source === null ||
    typeof source === 'boolean' ||
    typeof source === 'string'
  ) {
    place(source);
    return [];
  }
  if (typeof source === 'number') {
    if (!Number.isFinite(source)) {
      throw new Error(`JsonValue: non-finite number at ${path}`);
    }
    place(source);
    return [];
  }
  if (Array.isArray(source)) return expandArray(frame, source);
  if (isPlainObject(source)) return expandObject(frame, source);
  throw new Error(`JsonValue: unsupported type at ${path}`);
}

function copyJsonTree(root: JsonFrame): void {
  const pending: JsonFrame[] = [root];
  for (let visited = 0; visited < JSON_NODE_LIMIT; visited++) {
    const next = pending.pop();
    if (next === undefined) return;
    for (const child of expandJsonFrame(next).reverse()) pending.push(child);
  }
  if (pending.length > 0) {
    throw new Error(
      `JsonValue: more than ${String(JSON_NODE_LIMIT)} nodes at ${root.path}`
    );
  }
}

export function assertJsonValue(value: unknown, path = 'value'): JsonValue {
  const root: { json?: JsonValue } = {};
  copyJsonTree({
    source: value,
    path,
    place: (json) => {
      root.json = json;
    },
  });
  if (root.json === undefined) {
    throw new Error(`JsonValue: no value produced at ${path}`);
  }
  return root.json;
}

function sortedObjectReplacer(_key: string, value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = present(value[key], 'value[key]');
  }
  return sorted;
}

export function canonicalJsonStringify(value: JsonValue): string {
  return JSON.stringify(value, sortedObjectReplacer);
}
