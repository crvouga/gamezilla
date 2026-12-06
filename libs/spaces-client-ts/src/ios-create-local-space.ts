// @io-wall-ok clock random

import {
  type StoredAccount,
  storedAccountMutationEnv,
} from '@libs/auth-shared-ts/device-mutation-env';
import { createSpaceMutation } from '@libs/spaces-shared-ts/create-space-mutation';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { MutationDb } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';

type LocalSpaceClient = MutationDb & {
  transaction<T>(fn: (tx: MutationDb) => Promise<T>): Promise<T>;
};

const clock: Clock = { now: () => Date.now() };

export async function createLocalSpace(
  client: LocalSpaceClient,
  identity: StoredAccount
): Promise<boolean> {
  const env = storedAccountMutationEnv(identity, {
    clock,
    createId: () => crypto.randomUUID(),
  });
  const spaceId = crypto.randomUUID();
  try {
    await client.transaction(async (tx) => {
      const wrapped = wrapMutationDb(tx, env);
      await createSpaceMutation.run({ tx: wrapped.tx, env }, { spaceId });
    });
    return true;
  } catch (error: unknown) {
    console.warn(error);
    return false;
  }
}
