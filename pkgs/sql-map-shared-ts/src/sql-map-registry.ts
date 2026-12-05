import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { join, raw } from '@pkgs/sql-root-shared-ts/sql';
import { columnIdent } from './sql-map-ident';
import { SQL_MAP_LIST_SEP } from './sql-map-list-sep';

export type SqlMapCompileCtx = {
  readonly compileExpr: (e: unknown, columnPos?: boolean) => Sql;
};

export type SqlMapOpCompiler = (
  args: readonly unknown[],
  ctx: SqlMapCompileCtx
) => Sql;

const ops = new Map<string, SqlMapOpCompiler>();
const fns = new Map<string, SqlMapOpCompiler>();
const casts = new Set<string>();
const collations = new Set<string>();

const builtinsState = { registered: false };
const builtinOps = new Set<string>();
const builtinFns = new Set<string>();
const builtinCasts = new Set<string>();
const builtinCollations = new Set<string>();

function normalizeName(name: string, what: string): string {
  assert.string(name, `sqlMap: ${what} name must be a string`, { name });
  assert.ok(name.length > 0, `sqlMap: ${what} name must be non-empty`, {
    name,
  });
  return name.toLowerCase();
}

export function registerSqlMapOp(
  name: string,
  compile: SqlMapOpCompiler
): void {
  const key = normalizeName(name, 'op');
  ops.set(key, compile);
  if (!builtinsState.registered) {
    builtinOps.add(key);
  }
}

export function registerSqlMapFn(
  name: string,
  compile?: SqlMapOpCompiler
): void {
  const key = normalizeName(name, 'fn');
  fns.set(key, compile ?? defaultFnCompiler(key));
  if (!builtinsState.registered) {
    builtinFns.add(key);
  }
}

export function registerSqlMapCast(type: string): void {
  const key = normalizeName(type, 'cast');
  assert.ok(/^[a-z][a-z0-9_]*$/.test(key), 'sqlMap: invalid cast type', {
    type,
  });
  casts.add(key);
  if (!builtinsState.registered) {
    builtinCasts.add(key);
  }
}

export function registerSqlMapCollation(name: string): void {
  const key = normalizeName(name, 'collation');
  assert.ok(/^[a-z][a-z0-9_]*$/.test(key), 'sqlMap: invalid collation', {
    name,
  });
  collations.add(key);
  if (!builtinsState.registered) {
    builtinCollations.add(key);
  }
}

export function markSqlMapBuiltinsRegistered(): void {
  builtinsState.registered = true;
}

export function isSqlMapBuiltinsRegistered(): boolean {
  return builtinsState.registered;
}

export function lookupSqlMapOp(name: string): SqlMapOpCompiler | undefined {
  return ops.get(name.toLowerCase());
}

export function lookupSqlMapFn(name: string): SqlMapOpCompiler | undefined {
  return fns.get(name.toLowerCase());
}

export function isSqlMapCastType(type: string): boolean {
  return casts.has(type.toLowerCase());
}

export function isSqlMapCollation(name: string): boolean {
  return collations.has(name.toLowerCase());
}

export function isRegisteredSqlMapHead(name: string): boolean {
  const key = name.toLowerCase();
  return ops.has(key) || fns.has(key);
}

export function resetSqlMapRegistry(): void {
  for (const key of [...ops.keys()]) {
    if (!builtinOps.has(key)) {
      ops.delete(key);
    }
  }
  for (const key of [...fns.keys()]) {
    if (!builtinFns.has(key)) {
      fns.delete(key);
    }
  }
  for (const key of [...casts]) {
    if (!builtinCasts.has(key)) {
      casts.delete(key);
    }
  }
  for (const key of [...collations]) {
    if (!builtinCollations.has(key)) {
      collations.delete(key);
    }
  }
}

function defaultFnCompiler(name: string): SqlMapOpCompiler {
  const rendered = renderFnName(name);
  return (args, ctx) => {
    if (args.length === 0) {
      return raw(`${rendered}()`);
    }
    return sql<void>`${raw(rendered)}(${join(
      args.map((a) => ctx.compileExpr(a, true)),
      SQL_MAP_LIST_SEP
    )})`;
  };
}

function renderFnName(name: string): string {
  columnIdent(name);
  return name
    .split('.')
    .map((p) => p.toUpperCase())
    .join('.');
}
