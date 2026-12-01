import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { recordChangedAuthUser } from '@libs/auth-server-ts/changed-auth-user-consumer';
import type { AfterUserChangeCommitted } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { drainAndNotifyOutbox, requestOutboxRegistry } from './outbox-drain';

export function changedAuthUserOutbox(ports: {
  readonly outboxConsumers: OutboxConsumerRegistry;
  readonly clock: Clock;
  readonly createId: CreateId;
}) {
  return async (
    externalUserId: string,
    tx: SqlTx
  ): Promise<AfterUserChangeCommitted> => {
    const eventId = await recordChangedAuthUser(tx, ports, externalUserId);
    return async () => {
      const store = requireRequestStore();
      await drainAndNotifyOutbox({
        db: store.sqlClient,
        clock: store.clock,
        createId: store.createId,
        objectStore: store.objectStore,
        consumerRegistry: requestOutboxRegistry(ports.outboxConsumers),
        eventIds: [eventId],
      });
    };
  };
}
