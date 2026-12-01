import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { ChangedAuthUserResync } from './changed-auth-user-resync';

export type ChangedAuthUser = { readonly externalId: string };

export const changedAuthUser = createMessageNamespace('auth')(
  'changed-auth-user',
  (p): p is ChangedAuthUser =>
    isPlainRecord(p) && typeof p['externalId'] === 'string'
);

export async function recordChangedAuthUser(
  tx: SqlTx,
  ports: { readonly clock: Clock; readonly createId: CreateId },
  externalId: string
): Promise<string> {
  const eventId = ports.createId();
  await new Outbox({
    tx,
    env: {
      now: () => new Date(ports.clock.now()),
      createId: ports.createId,
    },
  }).send({ id: eventId, message: changedAuthUser({ externalId }) });
  return eventId;
}

export function registerChangedAuthUserConsumer(
  registry: OutboxConsumerRegistry,
  auth: AuthServerPort
): void {
  registry.register({
    id: 'auth-resync-changed-user',
    on: changedAuthUser,
    handler: async (ctx, payload) => {
      const accountId = await new ChangedAuthUserResync(ctx.tx, auth, {
        now: ctx.clock.now,
        createId: ctx.createId,
      }).resync(payload.externalId);
      return { notifyUserIds: accountId === null ? [] : [accountId] };
    },
  });
}
