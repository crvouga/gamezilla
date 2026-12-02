import type { MergeApplierDeps } from '@pkgs/sync-engine-client-ts/merge';
import { createTableChangeBus } from '@pkgs/sync-engine-client-ts/table-change-sql-client';
import { fakeSqlClient } from './fake-sql-client';

export function fakeMergeDeps(): MergeApplierDeps {
  return {
    db: fakeSqlClient(),
    registry: {},
    env: {
      actorId: 'actor',
      deviceId: 'device',
      accountId: null,
      isAnon: false,
      now: () => new Date(0),
      createId: () => 'id',
    },
    bus: createTableChangeBus(),
    clientId: 'client-1',
  };
}
