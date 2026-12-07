import type { SqlClient } from './interface';

const LIMIT = 256;

export function createStatementCache<Connection extends object, Statement>(
  prepare: (connection: Connection, text: string) => Statement
): (connection: Connection, text: string) => Statement {
  const connections = new WeakMap<Connection, Map<string, Statement>>();
  return (connection, text) => {
    let statements = connections.get(connection);
    if (statements === undefined) {
      statements = new Map();
      connections.set(connection, statements);
    }
    const cached = statements.get(text);
    if (cached !== undefined) {
      statements.delete(text);
      statements.set(text, cached);
      return cached;
    }
    const statement = prepare(connection, text);
    if (statements.size >= LIMIT) {
      const oldest = statements.keys().next().value;
      if (oldest !== undefined) statements.delete(oldest);
    }
    statements.set(text, statement);
    return statement;
  };
}

const REQUEST_SCOPE_SYMBOL = Symbol.for(
  '@pkgs/sql-client-root-shared-ts/request-read-scope'
);

class RequestReadScopeBox {
  readonly versions = new Map<string, number>();
}

export type RequestReadScope = RequestReadScopeBox;

export function createRequestReadScope(): RequestReadScope {
  return new RequestReadScopeBox();
}

export function attachRequestReadScope<T extends object>(
  target: T,
  scope: RequestReadScope = createRequestReadScope()
): T {
  Reflect.set(target, REQUEST_SCOPE_SYMBOL, scope);
  return target;
}

export function getRequestReadScope(
  source: object
): RequestReadScope | undefined {
  const value: unknown = Reflect.get(source, REQUEST_SCOPE_SYMBOL);
  return value instanceof RequestReadScopeBox ? value : undefined;
}

export function bumpRequestReadVersion(source: object, key: string): void {
  const scope = getRequestReadScope(source);
  if (scope === undefined) return;
  scope.versions.set(key, (scope.versions.get(key) ?? 0) + 1);
}

export function requestReadVersion(
  scope: RequestReadScope,
  key: string
): number {
  return scope.versions.get(key) ?? 0;
}

export function propagateRequestMeta<T extends object>(
  source: object,
  target: T
): T {
  const scope = getRequestReadScope(source);
  if (scope !== undefined) {
    Reflect.set(target, REQUEST_SCOPE_SYMBOL, scope);
  }
  if (
    'dbScope' in source &&
    source.dbScope !== undefined &&
    !('dbScope' in target)
  ) {
    Reflect.set(target, 'dbScope', source.dbScope);
  }
  return target;
}

export function withScopedRequestCache(db: SqlClient): SqlClient {
  const scope = createRequestReadScope();
  const scoped: SqlClient = {
    ...('dbScope' in db && db.dbScope !== undefined
      ? { dbScope: db.dbScope }
      : {}),
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: (q) => db.query(q),
    run: (q) => db.run(q),
    prepare: (q) => db.prepare(q),
    transaction: (fn, mode) =>
      db.transaction((tx) => fn(attachRequestReadScope(tx, scope)), mode),
  };
  return attachRequestReadScope(scoped, scope);
}
