// @io-wall-ok

import { Database } from 'bun:sqlite';

import type { StripeServerOptions } from '@crvouga/mockingbird-service-stripe/server';

export type MockingbirdSqlite = NonNullable<StripeServerOptions['sqlite']>;

export function mockingbirdSqliteFile(path: string): MockingbirdSqlite {
  const db = new Database(path, { create: true });
  return {
    exec: (source) => {
      db.exec(source);
    },
    prepare: (source) => {
      const statement = db.prepare(source);
      return {
        run: (...params) => statement.run(...params),
        all: <T>(...params: Parameters<typeof statement.all>) =>
          statement.all(...params) as T[],
        get: <T>(...params: Parameters<typeof statement.get>) =>
          (statement.get(...params) ?? undefined) as T | undefined,
      } as ReturnType<MockingbirdSqlite['prepare']>;
    },
    transaction: (fn) => db.transaction(fn)(),
  };
}
