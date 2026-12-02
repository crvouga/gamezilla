import { present } from '@pkgs/assert-root-shared-ts/present';
import { COLUMN_TYPES } from '@pkgs/db-schema-root-shared-ts/types';
import type {
  ColJson,
  ExprJson,
  OpJson,
  ResultJson,
  Vector,
  VectorFile,
  VectorInput,
} from './conformance';
import {
  booleanField,
  expectBoolean,
  expectLiteral,
  expectNumber,
  expectRecord,
  expectString,
  fieldOf,
  listField,
  listOf,
  literalField,
  numberField,
  optionalFieldOf,
  pairOf,
  shapeError,
  stringField,
} from './json-shape';

const EXPR_KINDS: readonly ExprJson['k'][] = ['const', 'col', 'app1', 'app2'];
const OP_KINDS: readonly OpJson['op'][] = [
  'create_table',
  'add_column',
  'backfill',
  'create_index',
  'drop_invalid_index',
  'drop_not_null',
  'widen_integer',
  'drop_default',
];
const EXPR_NODE_LIMIT = 4096;

type ExprDraft =
  | { readonly k: 'const'; readonly v: number }
  | { readonly k: 'col'; readonly c: number }
  | { readonly k: 'app1'; readonly f: string; readonly e: number }
  | {
      readonly k: 'app2';
      readonly f: string;
      readonly a: number;
      readonly b: number;
    };

function draftOf(
  value: unknown,
  path: string,
  enqueue: (child: unknown) => number
): ExprDraft {
  const record = expectRecord(value, path);
  const kind = literalField(record, 'k', path, EXPR_KINDS);
  switch (kind) {
    case 'const':
      return { k: 'const', v: numberField(record, 'v', path) };
    case 'col':
      return { k: 'col', c: numberField(record, 'c', path) };
    case 'app1':
      return {
        k: 'app1',
        f: stringField(record, 'f', path),
        e: enqueue(fieldOf(record, 'e', path)),
      };
    case 'app2':
      return {
        k: 'app2',
        f: stringField(record, 'f', path),
        a: enqueue(fieldOf(record, 'a', path)),
        b: enqueue(fieldOf(record, 'b', path)),
      };
  }
}

/** Lists the nodes of an expression breadth-first; a node's children follow it. */
function draftExpr(root: unknown, path: string): readonly ExprDraft[] {
  const pending: unknown[] = [root];
  const drafts: ExprDraft[] = [];
  const enqueue = (child: unknown): number => {
    pending.push(child);
    return pending.length - 1;
  };
  for (let at = 0; at < EXPR_NODE_LIMIT; at++) {
    if (at >= pending.length) return drafts;
    drafts.push(draftOf(pending[at], `${path}[${String(at)}]`, enqueue));
  }
  throw new Error(`${path} exceeds ${String(EXPR_NODE_LIMIT)} nodes`);
}

function childOf(built: readonly ExprJson[], index: number): ExprJson {
  return present(built[index], 'expression child');
}

function buildNode(draft: ExprDraft, built: readonly ExprJson[]): ExprJson {
  switch (draft.k) {
    case 'const':
      return { k: 'const', v: draft.v };
    case 'col':
      return { k: 'col', c: draft.c };
    case 'app1':
      return { k: 'app1', f: draft.f, e: childOf(built, draft.e) };
    case 'app2':
      return {
        k: 'app2',
        f: draft.f,
        a: childOf(built, draft.a),
        b: childOf(built, draft.b),
      };
  }
}

/** Builds children before parents by walking the breadth-first node list backwards. */
function buildExpr(drafts: readonly ExprDraft[]): ExprJson {
  const built: ExprJson[] = [];
  for (let at = drafts.length - 1; at >= 0; at--) {
    built[at] = buildNode(present(drafts[at], 'expression draft'), built);
  }
  return present(built[0], 'expression root');
}

function exprOf(value: unknown, path: string): ExprJson {
  return buildExpr(draftExpr(value, path));
}

function numberListOf(value: unknown, path: string): readonly number[] {
  return listOf(value, path, expectNumber);
}

function colOf(value: unknown, path: string): ColJson {
  const record = expectRecord(value, path);
  return {
    name: numberField(record, 'name', path),
    ty: literalField(record, 'ty', path, COLUMN_TYPES),
    nullable: booleanField(record, 'nullable', path),
    narrow: booleanField(record, 'narrow', path),
    hasDefault: booleanField(record, 'hasDefault', path),
  };
}

function declColOf(
  value: unknown,
  path: string
): VectorInput['declCols'][number] {
  const record = expectRecord(value, path);
  const fill = fieldOf(record, 'fill', path);
  return {
    name: numberField(record, 'name', path),
    ty: literalField(record, 'ty', path, COLUMN_TYPES),
    fill: fill === null ? null : exprOf(fill, `${path}.fill`),
  };
}

function tableOf(
  value: unknown,
  path: string
): NonNullable<VectorInput['table']> {
  const record = expectRecord(value, path);
  return {
    cols: listField(record, 'cols', path, colOf),
    uniques: listField(record, 'uniques', path, numberListOf),
  };
}

function dbIndexOf(
  value: unknown,
  path: string
): VectorInput['dbIndexes'][number] {
  const record = expectRecord(value, path);
  return {
    cols: listField(record, 'cols', path, expectNumber),
    valid: booleanField(record, 'valid', path),
  };
}

function nullableTableOf(value: unknown, path: string): VectorInput['table'] {
  return value === null ? null : tableOf(value, path);
}

function inputOf(value: unknown, path: string): VectorInput {
  const record = expectRecord(value, path);
  return {
    declCols: listField(record, 'declCols', path, declColOf),
    retired: listField(record, 'retired', path, (entry, at) =>
      pairOf(entry, at, expectNumber, (ty, tyPath) =>
        expectLiteral(ty, tyPath, COLUMN_TYPES)
      )
    ),
    uniques: listField(record, 'uniques', path, numberListOf),
    indexes: listField(record, 'indexes', path, numberListOf),
    table: nullableTableOf(fieldOf(record, 'table', path), `${path}.table`),
    dbIndexes: listField(record, 'dbIndexes', path, dbIndexOf),
  };
}

function opOf(value: unknown, path: string): OpJson {
  const record = expectRecord(value, path);
  const op = literalField(record, 'op', path, OP_KINDS);
  const t = numberField(record, 't', path);
  switch (op) {
    case 'create_table':
      return {
        op,
        t,
        cols: listField(record, 'cols', path, (entry, at) =>
          pairOf(entry, at, expectNumber, expectString)
        ),
        uniques: listField(record, 'uniques', path, numberListOf),
      };
    case 'add_column':
      return {
        op,
        t,
        c: numberField(record, 'c', path),
        ty: stringField(record, 'ty', path),
      };
    case 'backfill':
      return {
        op,
        t,
        c: numberField(record, 'c', path),
        e: exprOf(fieldOf(record, 'e', path), `${path}.e`),
      };
    case 'create_index':
    case 'drop_invalid_index':
      return { op, t, cols: numberListOf(fieldOf(record, 'cols', path), path) };
    case 'drop_not_null':
    case 'widen_integer':
    case 'drop_default':
      return { op, t, c: numberField(record, 'c', path) };
  }
}

function resultOf(value: unknown, path: string): ResultJson {
  const record = expectRecord(value, path);
  if (!('drift' in record)) return bodyOf(record, path);
  if (fieldOf(record, 'drift', path) !== true)
    throw shapeError(`${path}.drift`, 'true');
  return { drift: true };
}

function bodyOf(record: object, path: string): ResultJson {
  const run = optionalFieldOf(record, 'run');
  const satisfied = optionalFieldOf(record, 'satisfied');
  const post = optionalFieldOf(record, 'post');
  const postUniques = optionalFieldOf(record, 'postUniques');
  const postIndexes = optionalFieldOf(record, 'postIndexes');
  return {
    ops: listField(record, 'ops', path, opOf),
    ...(run === undefined ? {} : { run: expectBoolean(run, `${path}.run`) }),
    ...(satisfied === undefined
      ? {}
      : { satisfied: expectBoolean(satisfied, `${path}.satisfied`) }),
    ...(post === undefined
      ? {}
      : { post: listOf(post, `${path}.post`, expectString) }),
    ...(postUniques === undefined
      ? {}
      : {
          postUniques: listOf(postUniques, `${path}.postUniques`, numberListOf),
        }),
    ...(postIndexes === undefined
      ? {}
      : {
          postIndexes: listOf(postIndexes, `${path}.postIndexes`, expectString),
        }),
  };
}

function vectorOf(value: unknown, path: string): Vector {
  const record = expectRecord(value, path);
  return {
    input: inputOf(fieldOf(record, 'input', path), `${path}.input`),
    all: resultOf(fieldOf(record, 'all', path), `${path}.all`),
    table: resultOf(fieldOf(record, 'table', path), `${path}.table`),
    index: resultOf(fieldOf(record, 'index', path), `${path}.index`),
  };
}

/** Parses the committed Lean vector file, failing with the offending path on any shape mismatch. */
export function parseVectorFile(text: string): VectorFile {
  const record = expectRecord(JSON.parse(text), 'vector file');
  return {
    universe: numberField(record, 'universe', 'vector file'),
    table: numberField(record, 'table', 'vector file'),
    vectors: listField(record, 'vectors', 'vector file', vectorOf),
  };
}
