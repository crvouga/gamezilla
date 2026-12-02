import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { HarnessSql } from './sql-types';

type SeedableRng = Session['ports']['rng'] & {
  readonly _seeded?: { readonly seed: bigint };
};

export function sessionSeed(session: Session): bigint {
  const rng: SeedableRng = session.ports.rng;
  return rng._seeded?.seed ?? 1n;
}

function isHarnessSql(value: unknown): value is HarnessSql {
  return (
    typeof value === 'object' &&
    value !== null &&
    'sqlClient' in value &&
    'databaseName' in value &&
    'disconnect' in value &&
    'reset' in value &&
    'exportBytes' in value &&
    'importBytes' in value
  );
}

export function sessionSql(session: Session): HarnessSql | undefined {
  const ports: Session['ports'] = session.ports;
  const sql: unknown = 'sql' in ports ? ports.sql : undefined;
  return isHarnessSql(sql) ? sql : undefined;
}
