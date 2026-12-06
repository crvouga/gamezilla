import type {
  AuthProvider,
  ReleasedProviderToken,
} from '@pkgs/auth-root-shared-ts/auth-provider-module';
import { OAUTH_PROVIDER_IDS } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import {
  defineOutboxConsumer,
  type OutboxConsumerRegistry,
} from '@pkgs/outbox-shared-ts/define-consumer';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export const releasedProviderToken = createMessageNamespace('auth')(
  'released-provider-token',
  (p): p is ReleasedProviderToken =>
    isPlainRecord(p) &&
    typeof p['refreshToken'] === 'string' &&
    p['refreshToken'].length > 0 &&
    OAUTH_PROVIDER_IDS.some((id) => id === p['provider'])
);

export class ProviderTokenUnrevokedError extends Error {
  constructor(provider: string) {
    super(`${provider} could not be reached to revoke a released token`);
    this.name = 'ProviderTokenUnrevokedError';
  }
}

export function recordReleasedProviderToken(ports: {
  readonly clock: Clock;
  readonly createId: CreateId;
}) {
  return async (released: ReleasedProviderToken, tx: SqlTx): Promise<void> => {
    await new Outbox({
      tx,
      env: {
        now: () => new Date(ports.clock.now()),
        createId: ports.createId,
      },
    }).send({
      id: ports.createId(),
      message: releasedProviderToken(released),
    });
  };
}

export function registerProviderTokenRevocationConsumer(
  registry: OutboxConsumerRegistry,
  auth: Pick<AuthProvider, 'revokeProviderToken'>
): void {
  registry.register(
    defineOutboxConsumer({
      id: 'auth-revoke-released-provider-token',
      delivery: 'background',
      on: releasedProviderToken,
      prepare: async (_ctx, released) => {
        const outcome = await auth.revokeProviderToken(released);
        if (outcome === 'unavailable')
          throw new ProviderTokenUnrevokedError(released.provider);
      },
      handler: async () => {},
    })
  );
}
