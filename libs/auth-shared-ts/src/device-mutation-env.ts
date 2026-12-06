import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { MutationEnv } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { DEVICE_ID_KEY, SESSION_TOKEN_KEY } from './auth-storage-keys';

export type StoredAccount = {
  readonly userId: string;
  readonly deviceId: string;
  readonly sessionToken: string | null;
};

export function storedAccountMutationEnv(
  identity: StoredAccount,
  ports: { readonly clock: Clock; readonly createId: CreateId }
): MutationEnv {
  const now = (): Date => new Date(ports.clock.now());
  return {
    actorId: identity.userId,
    deviceId: identity.deviceId,
    accountId: identity.userId,
    isAnon: identity.sessionToken === null,
    now,
    serverNow: now,
    createId: ports.createId,
  };
}

export function deviceMutationEnv(
  ownerId: string,
  ports: {
    readonly clock: Clock;
    readonly createId: CreateId;
    readonly secureStorage: SecureStorageStore;
  }
): MutationEnv {
  const token = ports.secureStorage.getValue(SESSION_TOKEN_KEY);
  return {
    actorId: ownerId,
    accountId: token ? ownerId : null,
    isAnon: !token,
    deviceId: String(ports.secureStorage.getValue(DEVICE_ID_KEY)),
    now: () => new Date(ports.clock.now()),
    createId: ports.createId,
  };
}
