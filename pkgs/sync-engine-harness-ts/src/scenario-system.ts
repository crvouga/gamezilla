import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';

import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import type {
  MutationFailure,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { SyncHarnessRuntime } from './api';
import type { HarnessSubscription } from './client';
import type { HarnessInfra } from './harness-boot';
import type { HarnessSessionQuery } from './harness-domain-pack';
import type { SyncHarnessBase } from './harness-types';
import type { SyncApp } from './scenario-app';
import type { BootedHarnessKernel, HarnessClientOpts } from './types';

export type OwedRestart = {
  readonly restart: Set<string>;
  readonly fresh: Set<string>;
};

export function createOwedRestart(): OwedRestart {
  return { restart: new Set(), fresh: new Set() };
}

export type LastMutation = {
  readonly ok: boolean;
  readonly mutationId: string | null;
  readonly failures: readonly MutationFailure[];
};

export type LastPost = {
  readonly ok: boolean;
  readonly verdicts: readonly {
    readonly mutationId: string;
    readonly status: string;
  }[];
  readonly error?: string;
};

export type PinnedSubscription = {
  readonly sub: HarnessSubscription;
  ready: boolean;
};

export type SyncRuntime = {
  readonly app: SyncApp;
  readonly sessionQuery?: HarnessSessionQuery;
  readonly localSchema?: LocalDomainSchema;
  readonly mutationRegistry?: MutationRegistry;
  readonly queryRegistry?: QueryRegistry;
  readonly owed: OwedRestart;
  readonly poolSubscriptions: Set<Disposable>;
  readonly lastMutation: Map<string, LastMutation>;
  readonly subscriptions: Map<string, PinnedSubscription>;
  readonly lastPost: Map<string, LastPost>;
  clientOpts: HarnessClientOpts;
  infra: HarnessInfra;
  kernel: BootedHarnessKernel;
  kit: SyncHarnessRuntime;
};

export function requireKit(runtime: SyncRuntime): SyncHarnessRuntime {
  return runtime.kit;
}

export type SyncHarness = SyncHarnessBase & {
  readonly session: Session;
  readonly runtime: SyncRuntime;
  readonly dispose: () => Promise<void>;
};
