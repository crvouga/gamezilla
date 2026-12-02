import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryRetryNotice } from '@pkgs/sync-engine-shared-ts/define-query';
import type { Mutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  ObservableQuery,
  QueryParams,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type { QueryWatch } from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import type {
  MutationFeedback,
  MutationFeedbackScope,
  MutationStatus,
  UnackedWriteRejection,
} from './mutation-status';
import type { QuerySubscription } from './subscription-runtime-types';
import type { SyncStatusSubscription } from './sync-status';
import type { WriteRefusal } from './write-outcome-reads';

export type WatchSubscription<T> = {
  readonly getSnapshot: () => T;
  readonly getHydrated: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
};

export type SyncEngine = {
  readonly db: SqlClient;
  watch<T extends Record<string, unknown>>(
    query: Sql<T>
  ): WatchSubscription<readonly T[]>;
  openQuery<D extends ObservableQuery>(
    def: D,
    params: QueryParams<D>
  ): QueryWatch<QueryValue<D>>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  clearLocalData(options?: {
    readonly reason?: 'cache' | 'revoked' | 'replaced';
  }): Promise<void>;
  waitForFirstSync(): Promise<void>;
  refreshQueries(): Promise<void>;
  readonly subscribeQuery: (
    queryName: string,
    parameters: Readonly<Record<string, unknown>>,
    options?: {
      readonly onQueryNotice?: (notice: QueryRetryNotice | null) => void;
    }
  ) => QuerySubscription;
  readonly subscribeQueries: (
    specs: readonly SyncEngineQuerySubscriptionSpec[]
  ) => SubscribeQueriesHandle;
  readonly status: SyncStatusSubscription;
  readonly mutationOutcome: (mutationId: string) => Promise<MutationStatus>;
  readonly mutationFeedback: (
    mutationName: string,
    scope?: MutationFeedbackScope
  ) => WatchSubscription<readonly MutationFeedback[]>;
  readonly listRejections: () => Promise<readonly UnackedWriteRejection[]>;
  readonly unheardRefusals: () => WatchSubscription<readonly WriteRefusal[]>;
  readonly pendingMutationCount: () => Promise<number>;
  readonly wakeUploads: () => void;
  readonly notifyLocalMutation: (
    mutation: Mutation<unknown>,
    args: unknown,
    capture: import('@pkgs/sync-engine-shared-ts/write-capture').WriteCaptureSnapshot
  ) => void;
  readonly ensurePush: () => void;
  readonly registerMutationDrain: (drain: () => Promise<void>) => () => void;
};

export type SyncEngineQuerySubscriptionSpec = {
  readonly name: string;
  readonly params: Readonly<Record<string, unknown>>;
};

export type SubscribeQueriesHandle = {
  readonly ready: Promise<boolean>;
  readonly unsubscribe: () => void;
};
