import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryChannelsCtx } from '@pkgs/sync-engine-shared-ts/push-payload';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import type { InvariantViolation } from './invariant-tracker';

export type HarnessSessionQuery = {
  readonly name: string;
  readonly params: Record<string, unknown>;
};

export type HarnessPushChannels = {
  readonly getChannelsCtx: () => QueryChannelsCtx;
  readonly onBindTopicRefresh: (refresh: () => void) => void;
};

export type HarnessDomainPack = {
  readonly localSchema: LocalDomainSchema;
  readonly mutationRegistry: MutationRegistry;
  readonly queryRegistry: QueryRegistry;
  readonly queryRunners?: ResultRunnerRegistry;
  readonly sessionQuery: HarnessSessionQuery;
  readonly checkAllInSync: (args: {
    readonly clients: readonly {
      readonly label: string;
      readonly db: SqlClient;
    }[];
    readonly serverDb: SqlClient;
  }) => Promise<InvariantViolation | null>;
  readonly createPushChannels?: (args: {
    readonly db: SqlClient;
    readonly actorId: string;
  }) => HarnessPushChannels;
  readonly topicMap?: TopicMap;
  readonly defaultEntryChannel?: (
    params: unknown,
    ctx: QueryChannelsCtx
  ) => readonly Topic[];
  readonly tamperDomainRow?: (db: SqlClient) => Promise<void>;
  readonly fuzzDropTopic?: Topic;
};

export function emptyHarnessPushChannels(actorId: string): HarnessPushChannels {
  return {
    getChannelsCtx: () => ({
      actorId,
    }),
    onBindTopicRefresh: () => undefined,
  };
}
