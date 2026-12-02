import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import type { QueryRetryNotice } from '@pkgs/sync-engine-shared-ts/define-query';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  QueryRequestItem,
  QueryResponse,
} from '@pkgs/sync-engine-shared-ts/v2';
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import type { MergeApplierDeps } from './merge';

export type QueryRequest = QueryRequestItem;

export type QuerySubscriptionSpec = {
  readonly name: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly version?: number;
  readonly period?: string;
  readonly settleOnNetworkError?: boolean;
  readonly onQueryNotice?: (notice: QueryRetryNotice | null) => void;
};

export type QuerySubscription = {
  readonly unsubscribe: () => void;
  readonly waitForFirstSync: () => Promise<void>;
};

export type ActiveSubscription = {
  readonly scope: string;
  readonly name: string;
  readonly params: Readonly<Record<string, unknown>>;
};

export type SubscriptionRuntimeOptions = {
  readonly db: SqlClient;
  readonly postQueries: (
    requests: readonly QueryRequest[]
  ) => Promise<readonly QueryResponse[]>;
  readonly getMergeDeps: () => MergeApplierDeps;
  readonly queryRegistry?: QueryRegistry;
  readonly onError: (error: unknown) => void;
  readonly onSynced: () => void;
  readonly onSweepStarted?: (scopes: readonly string[]) => void;
  readonly onScopeSettled?: (scope: string) => void;
  readonly lifecycle?: AppLifecycle;
  readonly timers: Timers;
  readonly coalesceMs?: number;
  readonly reconcileIntervalMs?: number;
  readonly retention?: RetentionLimits;
  readonly actorId: () => string;
};
