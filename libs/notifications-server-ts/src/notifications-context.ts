import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';

export type NotificationsRequestContext = {
  readonly sql: SqlTx;
  readonly actorId: string;
  readonly inboxChanged: () => Promise<void>;
};
