import { walkPreorder } from './tree-walk';

export type JsonValueKind =
  | 'string'
  | 'number'
  | 'bigint'
  | 'boolean'
  | 'null'
  | 'undefined'
  | 'array'
  | 'object'
  | 'function'
  | 'symbol'
  | 'date'
  | 'error'
  | 'circular'
  | 'unknown';

export type JsonPath = readonly (string | number)[];

const SAFE_REPLACEMENT = '[Circular]';

export function encodePath(path: JsonPath): string {
  return JSON.stringify(path);
}

export function formatPathLabel(path: JsonPath): string {
  let out = '$';
  for (const segment of path) {
    if (typeof segment === 'number') {
      out += `[${segment.toString()}]`;
    } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(segment)) {
      out += `.${segment}`;
    } else {
      out += `[${JSON.stringify(segment)}]`;
    }
  }
  return out;
}

const PRIMITIVE_KIND_BY_TYPEOF: Partial<Record<string, JsonValueKind>> = {
  string: 'string',
  number: 'number',
  bigint: 'bigint',
  boolean: 'boolean',
  function: 'function',
  symbol: 'symbol',
  undefined: 'undefined',
};

function classifyObjectLike(value: object): JsonValueKind {
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (value instanceof Error) return 'error';
  return 'object';
}

export function classifyValue(value: unknown): JsonValueKind {
  if (value === null) return 'null';
  if (typeof value === 'object') return classifyObjectLike(value);
  return PRIMITIVE_KIND_BY_TYPEOF[typeof value] ?? 'unknown';
}

export function isContainer(kind: JsonValueKind): boolean {
  return kind === 'object' || kind === 'array';
}

export function entriesOf(
  value: unknown,
  kind: JsonValueKind
): [string | number, unknown][] {
  if (kind === 'array' && Array.isArray(value)) {
    return value.map((v, i) => [i, v]);
  }
  if (kind === 'object' && value !== null && typeof value === 'object') {
    return Object.entries(value);
  }
  return [];
}

export function containerCount(value: unknown, kind: JsonValueKind): number {
  if (kind === 'array' && Array.isArray(value)) return value.length;
  if (kind === 'object' && value !== null && typeof value === 'object') {
    return Object.keys(value).length;
  }
  return 0;
}

function formatFunctionPreview(value: unknown): string {
  const name: unknown = typeof value === 'function' ? value.name : undefined;
  const label =
    typeof name === 'string' && name.length > 0 ? name : 'anonymous';
  return `function ${label}() {…}`;
}

function formatDatePreview(value: unknown): string {
  return `Date(${value instanceof Date ? value.toISOString() : String(value)})`;
}

function formatErrorPreview(value: unknown): string {
  return value instanceof Error
    ? `${value.name}: ${value.message}`
    : String(value);
}

const LEAF_FORMATTERS: Partial<
  Record<JsonValueKind, (value: unknown) => string>
> = {
  string: (v) => JSON.stringify(v),
  number: (v) => String(v),
  boolean: (v) => String(v),
  bigint: (v) => `${String(v)}n`,
  null: () => 'null',
  undefined: () => 'undefined',
  symbol: (v) => String(v),
  function: formatFunctionPreview,
  date: formatDatePreview,
  error: formatErrorPreview,
  circular: () => SAFE_REPLACEMENT,
};

export function formatLeafPreview(value: unknown, kind: JsonValueKind): string {
  const formatter = LEAF_FORMATTERS[kind];
  return formatter ? formatter(value) : '';
}

export function formatContainerSummary(
  count: number,
  kind: JsonValueKind
): string {
  if (kind === 'array') return count === 1 ? `${count} item` : `${count} items`;
  return count === 1 ? `${count} key` : `${count} keys`;
}

export function containerBrackets(kind: JsonValueKind): {
  open: string;
  close: string;
} {
  return kind === 'array'
    ? { open: '[', close: ']' }
    : { open: '{', close: '}' };
}

const UNDEFINED_PLACEHOLDER = '__undefined__placeholder__';

function safeStringifyPrimitive(raw: unknown): string | undefined {
  if (raw === undefined) return UNDEFINED_PLACEHOLDER;
  if (typeof raw === 'bigint') return `${raw.toString()}n`;
  if (typeof raw === 'symbol') return raw.toString();
  if (typeof raw === 'function') {
    const name: unknown = raw.name;
    const label = typeof name === 'string' ? name : '';
    return `[Function ${label}]`.trim();
  }
  return undefined;
}

function safeStringifyObjectLike(raw: object): string | undefined {
  if (raw instanceof Error) return `${raw.name}: ${raw.message}`;
  if (raw instanceof Date) return raw.toISOString();
  return undefined;
}

function makeSafeReplacer(): (key: string, value: unknown) => unknown {
  const seen = new WeakSet<object>();
  return (_key, raw) => {
    const primitive = safeStringifyPrimitive(raw);
    if (primitive !== undefined) return primitive;
    if (raw !== null && typeof raw === 'object') {
      const objectLike = safeStringifyObjectLike(raw);
      if (objectLike !== undefined) return objectLike;
      if (seen.has(raw)) return SAFE_REPLACEMENT;
      seen.add(raw);
    }
    return raw;
  };
}

export function safeStringify(value: unknown, indent = 2): string {
  try {
    return JSON.stringify(value, makeSafeReplacer(), indent).replace(
      new RegExp(`"${UNDEFINED_PLACEHOLDER}"`, 'g'),
      'null'
    );
  } catch {
    try {
      return String(value);
    } catch {
      return SAFE_REPLACEMENT;
    }
  }
}

type JsonEntry = {
  readonly value: unknown;
  readonly path: JsonPath;
  readonly depth: number;
};

function jsonEntryChildren(entry: JsonEntry): readonly JsonEntry[] {
  return entriesOf(entry.value, classifyValue(entry.value)).map(
    ([key, value]) => ({
      value,
      path: [...entry.path, key],
      depth: entry.depth + 1,
    })
  );
}

export function collectAllContainerPaths(
  root: unknown,
  options: { maxDepth?: number; formatPath?: (path: JsonPath) => string } = {}
): string[] {
  const maxDepth = options.maxDepth ?? Infinity;
  const formatPath = options.formatPath ?? encodePath;
  const out: string[] = [];
  const seen = new WeakSet<object>();
  walkPreorder(
    [{ value: root, path: [], depth: 0 }],
    jsonEntryChildren,
    (entry) => {
      if (!isContainer(classifyValue(entry.value))) return false;
      if (typeof entry.value === 'object' && entry.value !== null) {
        if (seen.has(entry.value)) return false;
        seen.add(entry.value);
      }
      out.push(formatPath(entry.path));
      return entry.depth < maxDepth;
    }
  );
  return out;
}

export function stringifyForCopy(value: unknown): string {
  const kind = classifyValue(value);
  if (isContainer(kind)) return safeStringify(value);
  if (kind === 'string' && typeof value === 'string') return value;
  return formatLeafPreview(value, kind);
}

export type JsonExpansionBaseline = 'depth' | 'all' | 'none';

export type JsonExpansionState = {
  readonly baseline: JsonExpansionBaseline;
  readonly overrides: Readonly<Record<string, boolean>>;
};

export const JSON_EXPANSION_INITIAL: JsonExpansionState = {
  baseline: 'depth',
  overrides: {},
};

export function resolveExpanded(
  state: JsonExpansionState,
  path: JsonPath,
  initialDepth: number
): boolean {
  const override = state.overrides[encodePath(path)];
  if (override !== undefined) return override;
  if (state.baseline === 'all') return true;
  if (state.baseline === 'none') return false;
  return path.length < initialDepth;
}

export function toggleExpansion(
  state: JsonExpansionState,
  path: JsonPath,
  initialDepth: number
): JsonExpansionState {
  const current = resolveExpanded(state, path, initialDepth);
  return {
    baseline: state.baseline,
    overrides: { ...state.overrides, [encodePath(path)]: !current },
  };
}

export function expandAllState(
  value: unknown,
  expandAllMaxDepth: number
): JsonExpansionState {
  const overrides: Record<string, boolean> = {};
  for (const p of collectAllContainerPaths(value, {
    maxDepth: expandAllMaxDepth,
  })) {
    overrides[p] = true;
  }
  return { baseline: 'all', overrides };
}

export function collapseAllState(): JsonExpansionState {
  return { baseline: 'none', overrides: { [encodePath([])]: false } };
}
