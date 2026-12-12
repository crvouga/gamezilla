import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { SubClient } from '@libs/sub-client-ts/client';
import type { ComposedSubs } from '@libs/sub-shared-ts/compose';
import type { RoomGrantsCtx, SubServer } from '@libs/sub-shared-ts/server';
import type { EnvTime } from '@libs/sub-shared-ts/sync';
import type { InhouseAuthProviderOptions } from '@pkgs/auth-inhouse-server-ts/inhouse-auth-provider';
import type { AuthProviderModule } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { PlusMembershipOffer } from '@pkgs/billing-root-shared-ts/offer';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type {
  CatalogAction,
  CatalogProperty,
} from '@pkgs/harness-root-shared-ts/effect';
import type {
  RoomStorageTopicReplace,
  RoomStorageTopicSnapshot,
} from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { RoomActor, RoomState } from '@pkgs/room-root-shared-ts/types';
import type { Pool } from '@pkgs/sql-client-postgres-shared-ts/pg-types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ExternalReads } from '@pkgs/sync-engine-server-ts/external-reads';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';

import type { ProductHarness } from './harness';

export type MigrateHarnessPostgres = (args: {
  readonly sqlClient: SqlClient;
  readonly pool: Pool;
  readonly now: () => number;
}) => Promise<void>;

export type HarnessRoomInspect = {
  readonly topic: string;
  readonly committedState: RoomState;
  readonly roster: readonly RoomActor[];
  readonly storage: RoomStorageTopicSnapshot | null;
};

export type ResolvedHarnessRoomActor = RoomGrantsCtx['actor'] & {
  readonly sessionUnrecognised: boolean;
};

export type HarnessRoomGateway = {
  readonly roomGrants: (args: {
    readonly topic: string;
    readonly actor: RoomGrantsCtx['actor'];
  }) => Promise<readonly string[]>;
  readonly resolveActor?: (args: {
    readonly token: string | null;
    readonly deviceId: string;
  }) => Promise<ResolvedHarnessRoomActor>;
};

export type HarnessRoomNode = {
  readonly clientRandom?: Random;
  readonly services: RoomServicePort;
  readonly createTransport: NonNullable<ClientEnv['room']>;
  readonly createAdmittedTransport: (args: {
    readonly topic: string;
    readonly identity: string;
    readonly clientId: string;
    readonly grants: readonly string[];
  }) => ReturnType<ClientEnv['room']>;
  listTopics(): readonly string[];
  inspect(topic: string): HarnessRoomInspect | null;
  subscribe(listener: () => void): () => void;
  exportTopic(topic: string): RoomStorageTopicSnapshot | null;
  replaceTopic(topic: string, next: RoomStorageTopicReplace): Promise<void>;
  dropTopic(topic: string): void;
  dispose(): void;
};

export type HarnessEmailLinks = NonNullable<
  InhouseAuthProviderOptions['emailLinks']
>;

export type HarnessComposition = {
  readonly authProvider?: AuthProviderModule;
  readonly emailLinks?: HarnessEmailLinks;
  readonly name: string;
  readonly app: ComposedSubs;
  readonly clients: readonly SubClient[];
  readonly servers: (deps: {
    readonly billing: MembershipProviders | null;
    readonly rooms: RoomServicePort;
    readonly externalReads?: () => ExternalReads | null;
  }) => readonly SubServer[];
  readonly migratePostgres?: MigrateHarnessPostgres;
  readonly migrateFingerprint?: string;
  readonly roomNode?: (
    env: EnvTime,
    gateway: HarnessRoomGateway
  ) => HarnessRoomNode;
  readonly seedServer?: (sqlClient: SqlClient) => Promise<void>;
  readonly beforeScenario?: (s: ProductHarness) => Promise<void>;
  readonly billingOffer?: PlusMembershipOffer;
  readonly properties?: readonly CatalogProperty<ProductHarness>[];
  readonly actions?: readonly CatalogAction<ProductHarness>[];
};

export function noRoomNode(compositionName: string): HarnessRoomNode {
  const absent = (): never => {
    throw new Error(`harness '${compositionName}' composes no room host`);
  };
  return {
    services: {
      setAvailability: absent,
      read: absent,
      send: absent,
      eraseIdentity: absent,
      disconnect: absent,
    },
    createTransport: () => {
      throw new Error(
        `harness '${compositionName}' composes no room host; add one to its composition`
      );
    },
    createAdmittedTransport: absent,
    listTopics: () => [],
    inspect: () => null,
    subscribe: () => () => undefined,
    exportTopic: () => null,
    replaceTopic: () => Promise.resolve(),
    dropTopic: () => undefined,
    dispose: () => undefined,
  };
}
