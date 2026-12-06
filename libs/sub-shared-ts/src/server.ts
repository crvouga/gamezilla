import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { EventContract } from '@pkgs/observability-root-shared-ts/event-contract';
import type { createEventOutbox } from '@pkgs/observability-root-shared-ts/event-outbox';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ExternalEventHandler } from '@pkgs/sync-engine-results-shared-ts/external-event';
import type { MutationExecutor } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ResultQueryRunner } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { Hono } from 'hono';

export type SubServerCtx = {
  readonly getSqlClient: () => SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly authServer: AuthServerPort;
};

export type PubSubTopicCtx = {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly db: SqlClient;
  readonly nowMs: number;
};

export type RoomGrantsCtx = {
  readonly db: SqlClient;
  readonly topic: string;
  readonly actor: {
    readonly memberId: string;
    readonly deviceId: string;
    readonly accountId: string | null;
  };
  readonly nowMs: number;
};

export type SessionAdmissionCtx = {
  readonly db: SqlClient;
  readonly accountId: string | null;
  readonly deviceId: string;
  readonly nowMs: number;
  readonly synthetic?: boolean;
};

export type SubRouter = Hono;

export type ExternalEventHandlerContext = {
  readonly sql: SqlClient;
  readonly now: () => number;
  readonly createId: CreateId;
};

export type ExternalEventHandlerDeclaration = {
  readonly prefix: string;
  readonly handler: (ctx: ExternalEventHandlerContext) => ExternalEventHandler;
};

export type SubServer = {
  readonly telemetryEvents?: readonly {
    readonly contract: EventContract;
    readonly outbox: ReturnType<typeof createEventOutbox>;
  }[];
  readonly name: string;
  readonly subs?: readonly SubServer[];
  readonly register?: () => void;
  readonly routes?: (ctx: SubServerCtx) => SubRouter;
  readonly registerOutbox?: (registry: OutboxConsumerRegistry) => void;
  readonly pubsubTopics?: (ctx: PubSubTopicCtx) => Promise<readonly Topic[]>;
  readonly roomGrants?: (ctx: RoomGrantsCtx) => Promise<readonly string[]>;
  readonly authorizeMutation?: MutationAuthorize;
  readonly queryRunners?: readonly ResultQueryRunner<unknown, unknown>[];
  readonly externalEventHandlers?: readonly ExternalEventHandlerDeclaration[];
  readonly mutationExecutors?: readonly MutationExecutor<unknown, unknown>[];
  readonly authorizeSession?: (ctx: SessionAdmissionCtx) => Promise<void>;
};

export function defineSubServer(server: SubServer): SubServer {
  return server;
}
