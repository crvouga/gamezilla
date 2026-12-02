import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import type {
  MutationEnv,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { SyncEnginePushOptions } from './attach-configured-push';
import type {
  LocalDomainSchema,
  LocalMigratePhase,
} from './local-schema-migrate';
import type { MutationUploadRow } from './mutation-upload-queue';
import type { ScheduleNotify } from './sql-watch';
import type {
  QueryRequest,
  QuerySubscriptionSpec,
} from './subscription-runtime-types';

export type CreateLocalSyncEngineOptions = {
  readonly db: SqlClient;
  readonly localSchema: LocalDomainSchema;
  readonly mutationRegistry: MutationRegistry;
  readonly getMutationEnv: () => MutationEnv;
  readonly getClientId: () => string;
  readonly sessionQueries: readonly QuerySubscriptionSpec[];
  readonly postQueries: (
    requests: readonly QueryRequest[]
  ) => Promise<readonly QueryResponse[]>;
  readonly postMutations: (
    mutations: readonly MutationUploadRow[]
  ) => Promise<unknown>;
  readonly isAuthRevoked: (error: unknown) => boolean;
  readonly deleteDatabase: () => Promise<void>;
  readonly push?: SyncEnginePushOptions;
  readonly queryRegistry?: QueryRegistry;
  readonly lifecycle?: AppLifecycle;
  readonly now: () => number;
  readonly timers: Timers;
  readonly createId: CreateId;
  readonly random?: () => number;
  readonly reconcileIntervalMs?: number;
  readonly schemaEpoch?: number;
  readonly waitUntilAvailable?: (signal?: AbortSignal | null) => Promise<void>;
  readonly onLocalMigratePhase?: (
    phase: LocalMigratePhase
  ) => void | Promise<void>;
  readonly subscribeExternalDbChanged?: (listener: () => void) => () => void;
  readonly enableMutationUpload?: boolean;
  readonly scheduleNotify?: ScheduleNotify;
  readonly retention?: RetentionLimits;
};
