import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import type {
  MutateResult,
  Mutation,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { HarnessHttpClient } from './http-bridge';

export type HarnessClientLifecycle = ReturnType<
  typeof createControllableLifecycle
>;

export type HarnessClientDbBundle = {
  readonly raw: SqlClient;
  readonly serial: SqlClient;
};

export type HarnessSubscription = Disposable & {
  readonly ready: Promise<void>;
};

export type HarnessRejection = {
  readonly id: string;
  readonly mutationId: string;
  readonly code: string;
  readonly message: string;
  readonly meta: string | null;
};

export type HarnessClient = {
  readonly id: string;
  readonly actorId: string;
  readonly deviceId: string;
  readonly db: SqlClient;
  readonly dbBundle: HarnessClientDbBundle;
  readonly engine: SyncEngine;
  readonly lifecycle: HarnessClientLifecycle;
  readonly getSyncEngine: () => SyncEngine;
  readonly mutate: <A>(m: Mutation<A>, args: A) => Promise<MutateResult>;
  readonly mutationClient: MutationClient;
  readonly http: HarnessHttpClient;
  readonly pubsubRemakeCount: () => number;
  readonly subscribedTopics: () => readonly string[];
  readonly dispose: (opts?: { readonly keepDb?: boolean }) => Promise<void>;

  readonly online: (value: boolean) => void;
  readonly foreground: (value: boolean) => void;
  readonly connect: () => Promise<void>;
  readonly disconnect: () => Promise<void>;
  readonly clearLocalData: (reason: string) => Promise<void>;
  readonly subscribe: (
    name: string,
    params: Readonly<Record<string, unknown>>
  ) => HarnessSubscription;
  readonly outcome: (mutationId: string) => Promise<'confirmed' | 'rejected'>;
  readonly rejections: () => Promise<readonly HarnessRejection[]>;
  readonly connection: () => string;
  readonly lastError: () => string | null;
  readonly hasSynced: () => boolean;
  readonly nudge: () => Promise<void>;
  readonly postMutations: (
    rows: Parameters<HarnessHttpClient['postMutations']>[0]
  ) => Promise<Awaited<ReturnType<HarnessHttpClient['postMutations']>>>;
};
