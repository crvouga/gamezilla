import type { RawValue } from '@pkgs/sql-root-shared-ts/sql';
import { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { SqlWire } from './rpc';

export function sqlFromWire<
  T extends Record<string, unknown> = Record<string, unknown>,
>(wire: SqlWire): Sql<T> {
  const strings = wire.sql.split('?');
  return new Sql<T>(strings, wire.values as readonly RawValue[]);
}
