import { Database } from 'bun:sqlite';

import type { StripeServerOptions } from '@crvouga/mockingbird-service-stripe/server';

export type MockingbirdSqlite = NonNullable<StripeServerOptions['sqlite']>;

type BindParams = Parameters<ReturnType<MockingbirdSqlite['prepare']>['all']>;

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
        all: <Row>(...params: BindParams) =>
          db.prepare<Row, BindParams>(source).all(...params),
        get: <Row>(...params: BindParams) =>
          db.prepare<Row, BindParams>(source).get(...params) ?? undefined,
      };
    },
    transaction: (fn) => db.transaction(fn)(),
  };
}
