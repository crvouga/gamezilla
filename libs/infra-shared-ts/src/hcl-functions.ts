import { z } from 'zod';
import { drainWorklist } from './bounded-worklist';
import type { Value } from './hcl-value';
import {
  compareText,
  containsUnknown,
  EvalError,
  isList,
  isObject,
  isUnknown,
  sortedKeys,
  stringify,
  UNKNOWN,
} from './hcl-value';
import type { SourceFiles } from './infra-source';

type Fn = (args: readonly Value[], files: SourceFiles) => Value;

const FLATTEN_STEP_LIMIT = 10_000_000;

const str = (value: Value | undefined): string => stringify(value ?? null);

function requiredArg(args: readonly Value[], index: number): Value {
  const value = args[index];
  if (value === undefined) {
    throw new EvalError(`missing argument ${index + 1}`);
  }
  return value;
}

function textArg(args: readonly Value[], index: number): string {
  return str(requiredArg(args, index));
}

function entryOf(
  collection: { readonly [key: string]: Value },
  key: string
): Value {
  const found = collection[key];
  if (found === undefined) throw new EvalError(`no entry ${key}`);
  return found;
}

function itemAt(items: readonly Value[], position: number): Value {
  const found = items[position];
  if (found === undefined) throw new EvalError(`no item at ${position}`);
  return found;
}

function listOf(value: Value | undefined): readonly Value[] {
  if (value !== undefined && isList(value)) return value;
  throw new EvalError('expected a list');
}

function objectOf(value: Value | undefined): { [key: string]: Value } {
  if (value !== undefined && isObject(value)) {
    return value;
  }
  throw new EvalError('expected an object');
}

function regexFrom(pattern: string): RegExp {
  const flags = pattern.startsWith('(?i)') ? 'i' : '';
  return new RegExp(pattern.replace(/^\(\?i\)/, ''), flags);
}

function replace(args: readonly Value[]): Value {
  const text = textArg(args, 0);
  const search = textArg(args, 1);
  const replacement = textArg(args, 2);
  if (search.length > 1 && search.startsWith('/') && search.endsWith('/')) {
    return text.replace(regexFrom(search.slice(1, -1)), replacement);
  }
  return text.split(search).join(replacement);
}

function toSet(args: readonly Value[]): Value {
  const seen = new Set<string>();
  const out: Value[] = [];
  for (const item of listOf(args[0])) {
    const key = isUnknown(item) ? Symbol() : JSON.stringify(item);
    if (typeof key === 'string') {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(item);
  }
  return out.sort((a, b) => compareText(str(a), str(b)));
}

function merge(args: readonly Value[]): Value {
  const out: Record<string, Value> = {};
  for (const arg of args) {
    if (arg === null) continue;
    const source = objectOf(arg);
    for (const key of Object.keys(source)) {
      Object.defineProperty(out, key, {
        enumerable: true,
        configurable: true,
        get: () => source[key],
      });
    }
  }
  return out;
}

function lookup(args: readonly Value[]): Value {
  const found = objectOf(args[0])[str(args[1])];
  if (found !== undefined) return found;
  if (args.length > 2) return requiredArg(args, 2);
  throw new EvalError('no such key');
}

const JsonDocument = z.json();

function jsonDecode(args: readonly Value[]): Value {
  return JsonDocument.parse(JSON.parse(textArg(args, 0)));
}

function fileFn(args: readonly Value[], files: SourceFiles): Value {
  const text = files.read(str(args[0]));
  if (text === undefined) throw new EvalError(`no such file ${str(args[0])}`);
  return text;
}

function trimPrefixSuffix(
  args: readonly Value[],
  edge: 'prefix' | 'suffix'
): Value {
  const text = textArg(args, 0);
  const affix = textArg(args, 1);
  if (affix === '') return text;
  if (edge === 'suffix') {
    return text.endsWith(affix) ? text.slice(0, -affix.length) : text;
  }
  return text.startsWith(affix) ? text.slice(affix.length) : text;
}

function regex(args: readonly Value[]): Value {
  const match = regexFrom(str(args[0])).exec(str(args[1]));
  if (match === null) throw new EvalError('regex did not match');
  const groups = match.slice(1);
  if (groups.length === 0) return match[0];
  return groups.map((g) => g ?? null);
}

function formatFn(args: readonly Value[]): Value {
  let index = 1;
  return str(args[0]).replace(/%[sdv%]/g, (token) => {
    if (token === '%%') return '%';
    const value = requiredArg(args, index);
    index += 1;
    return stringify(value);
  });
}

function flatten(args: readonly Value[]): Value {
  const out: Value[] = [];
  drainWorklist(
    listOf(args[0]),
    (item) => {
      if (isList(item)) return item;
      out.push(item);
      return [];
    },
    FLATTEN_STEP_LIMIT
  );
  return out;
}

const FUNCTIONS: Readonly<Record<string, Fn>> = {
  jsondecode: jsonDecode,
  file: fileFn,
  fileset: ([dir, pattern], files) => [
    ...files.fileset(str(dir), str(pattern)),
  ],
  replace,
  trimsuffix: (args) => trimPrefixSuffix(args, 'suffix'),
  trimprefix: (args) => trimPrefixSuffix(args, 'prefix'),
  trimspace: ([s]) => str(s).trim(),
  tostring: ([v]) => str(v),
  tonumber: ([v]) => Number(str(v)),
  tobool: ([v]) => str(v) === 'true',
  toset: toSet,
  tolist: ([v]) => [...listOf(v)],
  tomap: ([v]) => objectOf(v),
  keys: ([v]) => sortedKeys(objectOf(v)),
  values: ([v]) => {
    const obj = objectOf(v);
    return sortedKeys(obj).map((k) => entryOf(obj, k));
  },
  length: ([v]) => {
    if (typeof v === 'string') return v.length;
    if (v !== undefined && isList(v)) return v.length;
    return Object.keys(objectOf(v)).length;
  },
  contains: ([list, item]) =>
    listOf(list).some(
      (entry) => JSON.stringify(entry) === JSON.stringify(item)
    ),
  merge: (args) => merge(args),
  lookup: (args) => lookup(args),
  concat: (args) => args.flatMap((a) => listOf(a)),
  flatten: (args) => flatten(args),
  distinct: (args) => toSet(args),
  sort: ([v]) => [...listOf(v)].map(str).sort(),
  join: ([sep, list]) => listOf(list).map(str).join(str(sep)),
  split: ([sep, text]) => str(text).split(str(sep)),
  lower: ([v]) => str(v).toLowerCase(),
  upper: ([v]) => str(v).toUpperCase(),
  format: formatFn,
  regex,
  urlencode: ([v]) => encodeURIComponent(str(v)),
  jsonencode: ([v]) => {
    if (v !== undefined && containsUnknown(v)) return UNKNOWN;
    return JSON.stringify(v);
  },
  nonsensitive: (args) => requiredArg(args, 0),
  sensitive: (args) => requiredArg(args, 0),
  alltrue: ([v]) => listOf(v).every((x) => x === true),
  anytrue: ([v]) => listOf(v).some((x) => x === true),
  coalesce: (args) => args.find((a) => a !== null && a !== '') ?? null,
  element: ([list, index]) => {
    const items = listOf(list);
    return itemAt(items, Number(index) % items.length);
  },
  max: (args) => Math.max(...args.map(Number)),
  min: (args) => Math.min(...args.map(Number)),
  parseint: ([v, base]) => Number.parseInt(str(v), Number(base ?? 10)),
  templatefile: () => UNKNOWN,
  plantimestamp: () => UNKNOWN,
  timestamp: () => UNKNOWN,
  formatdate: () => UNKNOWN,
  sha256: () => UNKNOWN,
  base64sha256: () => UNKNOWN,
  uuid: () => UNKNOWN,
  can: (args) => !isUnknown(requiredArg(args, 0)),
};

const TOLERANT = new Set(['nonsensitive', 'sensitive', 'length', 'keys']);

export function callFunction(
  name: string,
  args: readonly Value[],
  files: SourceFiles
): Value {
  const fn = FUNCTIONS[name];
  if (fn === undefined) return UNKNOWN;
  if (!TOLERANT.has(name) && args.some(isUnknown)) return UNKNOWN;
  return fn(args, files);
}
