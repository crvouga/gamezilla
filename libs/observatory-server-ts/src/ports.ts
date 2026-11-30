import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type SyntheticUserOfAccount = {
  readonly id: string;
  readonly paused: boolean;
};

export type SyntheticPopulationPort = {
  readonly syntheticUsersOf: (
    tx: Pick<SqlTx, 'query'>,
    accountIds: readonly string[]
  ) => Promise<ReadonlyMap<string, SyntheticUserOfAccount>>;
  readonly recordWatchStarted: (
    tx: SqlTx,
    watch: {
      readonly actorId: string;
      readonly sessionId: string;
      readonly watchedAccountId: string;
    }
  ) => Promise<void>;
};

export type SyntheticPopulationPortFactory = (ports: {
  readonly clock: Clock;
  readonly createId: CreateId;
}) => SyntheticPopulationPort;

export type ObservatoryPorts = {
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly population: SyntheticPopulationPort;
  readonly presenceChanged: () => Promise<void>;
  readonly frameChanged: (sessionId: string) => Promise<void>;
  readonly wakeAccount: (accountId: string) => Promise<void>;
};

export function isoAt(ms: number): string {
  return new Date(ms).toISOString();
}
