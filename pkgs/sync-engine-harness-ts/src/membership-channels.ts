import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

import type { QueryChannelsCtx } from '@pkgs/sync-engine-shared-ts/push-payload';

export function createHarnessMembershipChannels(args: {
  readonly db: SqlClient;
  readonly actorId: string;
}): {
  readonly getChannelsCtx: () => QueryChannelsCtx;
  readonly onBindTopicRefresh: (refresh: () => void) => void;
} {
  void args.db;
  return {
    onBindTopicRefresh: () => {},
    getChannelsCtx: () => ({
      actorId: args.actorId,
    }),
  };
}
