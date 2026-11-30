import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export type OpenSqlClient = (args?: {
  readonly userId?: string;
  readonly databaseName?: string;
}) => Promise<SqlClient>;

export type EnvTime = {
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: () => string;
  readonly random: () => number;
  readonly seed: bigint;
};

export type ServerHttp = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type ChannelsCtx = {
  readonly actorId: string;
};

export function userTopic(actorId: string): Topic {
  return `user:${actorId}`;
}

export function canSubscribeToTopic(topic: Topic, ctx: ChannelsCtx): boolean {
  return !topic.startsWith('user:') || topic === userTopic(ctx.actorId);
}

export function userChannels(ctx: ChannelsCtx): Topic[] {
  return [userTopic(ctx.actorId)];
}

export function defaultEntryChannel(
  _params: unknown,
  ctx: ChannelsCtx
): Topic[] {
  return [userTopic(ctx.actorId)];
}
