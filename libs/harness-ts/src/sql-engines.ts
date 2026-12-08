import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { HarnessCheckpointSqlFormat } from '@pkgs/harness-console-shared-ts/checkpoint';
import { createSlot } from './process-state';
import type { HarnessSqlBackend } from './sql-backend';
import {
  MEM_CHECKPOINT_SQL_FORMAT,
  openMemClientSql,
  openMemServerSql,
  openMemServerSqlFromSeed,
} from './sql-backend-mem';
import type { HarnessSql } from './sql-types';

export type HarnessSqlEngines = {
  readonly id: HarnessSqlBackend;
  readonly checkpointSqlFormat: HarnessCheckpointSqlFormat;
  openServer(args: {
    clock: Clock;
    seedBytes?: Uint8Array;
    logicalName?: string;
    seed?: number | bigint;
  }): Promise<HarnessSql>;
  openClient(args: {
    logicalName: string;
    clock: Clock;
    seed?: number | bigint;
  }): Promise<HarnessSql>;
};

function createMemSqlEngines(): HarnessSqlEngines {
  return {
    id: 'mem',
    checkpointSqlFormat: MEM_CHECKPOINT_SQL_FORMAT,
    async openServer(args) {
      const name = args.logicalName ?? 'harness_server';
      if (args.seedBytes !== undefined) {
        return openMemServerSqlFromSeed(name, args.clock, args.seedBytes);
      }
      const handle = openMemServerSql(name, args.clock, args.seed);
      await handle.sqlClient.connect();
      return handle;
    },
    async openClient(args) {
      const handle = openMemClientSql(args.logicalName, args.clock, args.seed);
      await handle.sqlClient.connect();
      return handle;
    },
  };
}

const cached = createSlot<HarnessSqlEngines>();

export function getHarnessSqlEngines(): HarnessSqlEngines {
  const existing = cached.get();
  if (existing !== null) return existing;
  const created = createMemSqlEngines();
  cached.set(created);
  return created;
}

export function clearHarnessSqlEnginesCache(): void {
  cached.set(null);
}
