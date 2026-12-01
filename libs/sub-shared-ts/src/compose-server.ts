import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { mutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';

import { flattenSubs } from './flatten';
import type {
  ExternalEventHandlerDeclaration,
  PubSubTopicCtx,
  RoomGrantsCtx,
  SessionAdmissionCtx,
  SubRouter,
  SubServer,
  SubServerCtx,
} from './server';

export type ComposedSubServers = {
  readonly telemetryEvents?: NonNullable<SubServer['telemetryEvents']>;
  readonly subNames: readonly string[];
  readonly routers: (ctx: SubServerCtx) => readonly SubRouter[];
  readonly outboxConsumers: OutboxConsumerRegistry;
  readonly pubsubTopics: (ctx: PubSubTopicCtx) => Promise<readonly Topic[]>;
  readonly roomGrants: (ctx: RoomGrantsCtx) => Promise<readonly string[]>;
  readonly authorizeMutation: MutationAuthorize;
  readonly queryRunners: ResultRunnerRegistry;
  readonly mutationExecutors: MutationExecutorRegistry;
  readonly externalEventHandlers: readonly ExternalEventHandlerDeclaration[];
  readonly authorizeSession: (ctx: SessionAdmissionCtx) => Promise<void>;
};

export function composeRoomGrants(
  servers: readonly SubServer[]
): (ctx: RoomGrantsCtx) => Promise<readonly string[]> {
  const subs = flattenSubs(servers, 'composeRoomGrants');
  return async (ctx) => {
    const granted = await Promise.all(
      subs.map(async (s) => (s.roomGrants ? await s.roomGrants(ctx) : []))
    );
    return [...new Set(granted.flat())].sort();
  };
}

export function composeSubServers(
  servers: readonly SubServer[]
): ComposedSubServers {
  const subs = flattenSubs(servers, 'composeSubServers');
  for (const server of subs) server.register?.();
  const outboxConsumers = new OutboxConsumerRegistry();
  for (const server of subs) server.registerOutbox?.(outboxConsumers);
  return {
    telemetryEvents: subs.flatMap((server) => server.telemetryEvents ?? []),
    subNames: subs.map((s) => s.name),
    routers: (ctx) => subs.flatMap((s) => (s.routes ? [s.routes(ctx)] : [])),
    outboxConsumers,
    pubsubTopics: async (ctx) => {
      const granted = await Promise.all(
        subs.map(async (s) => (s.pubsubTopics ? await s.pubsubTopics(ctx) : []))
      );
      return [...new Set(granted.flat())].sort();
    },
    roomGrants: composeRoomGrants(servers),
    queryRunners: resultRunnerRegistry(
      subs.flatMap((server) => server.queryRunners ?? [])
    ),
    externalEventHandlers: subs.flatMap(
      (server) => server.externalEventHandlers ?? []
    ),
    mutationExecutors: mutationExecutorRegistry(
      subs.flatMap((server) => server.mutationExecutors ?? [])
    ),
    authorizeMutation: async (ctx) => {
      for (const server of subs) await server.authorizeMutation?.(ctx);
    },
    authorizeSession: async (ctx) => {
      for (const server of subs) await server.authorizeSession?.(ctx);
    },
  };
}
