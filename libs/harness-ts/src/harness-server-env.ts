import type { ServerEnv } from '@libs/app-root-shared-ts/server-env';
import { HARNESS_SERVER_URL } from '@libs/sub-shared-ts/harness-constants';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { NotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  type createInMemoryBus,
  createInMemoryPubSub,
} from '@pkgs/pubsub-root-shared-ts/in-memory';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { gatedPubSub } from './notification-channels';
import type { SharedServerServices } from './shared-server-services';

function sharedRequestSqlClient(shared: SqlClient): SqlClient {
  return {
    connect: () => shared.connect(),
    disconnect: () => Promise.resolve(),
    query: (query) => shared.query(query),
    run: (query) => shared.run(query),
    transaction: (fn, mode) => shared.transaction(fn, mode),
    prepare: (query) => shared.prepare(query),
  };
}

type ServerEnvDeps = {
  readonly serverEvents: PubSub | undefined;
  readonly id: string;
  readonly session: Session;
  readonly seed: bigint;
  readonly timers: Timers;
  readonly shared: SharedServerServices;
  readonly pubSubBus: ReturnType<typeof createInMemoryBus>;
  readonly vendorFetch: ServerEnv['fetch'];
  readonly billing: MembershipProviders | null;
  readonly notifications: NotificationGate;
};

export function buildServerEnv(args: ServerEnvDeps): ServerEnv {
  const { id, session, seed, timers, shared, pubSubBus } = args;
  return {
    clock: session.ports.clock,
    timers,
    createId: session.ports.createId,
    random: session.ports.random,
    seed,
    openSqlClient: () =>
      Promise.resolve(sharedRequestSqlClient(shared.sqlClient)),
    events: gatedPubSub(
      args.serverEvents ??
        createInMemoryPubSub({
          bus: pubSubBus,
          logger: createLogger({
            name: `harness-${id}:pubsub`,
            now: () => session.ports.clock.now(),
          }),
        }),
      args.notifications
    ),
    kv: shared.kv,
    blob: shared.blob,
    billing: args.billing,
    tts: shared.tts,
    llm: shared.llm,
    secrets: shared.secrets,
    auth: shared.auth,
    moderation: shared.moderation,
    protection: 'standard',
    serverUrl: HARNESS_SERVER_URL,
    skipDatabaseUrlPolicy: true,
    fetch: args.vendorFetch,
  };
}
