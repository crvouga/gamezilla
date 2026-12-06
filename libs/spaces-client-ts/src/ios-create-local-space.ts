// @io-wall-ok clock random

import {
  type StoredAccount,
  storedAccountMutationEnv,
} from '@libs/auth-shared-ts/device-mutation-env';
import { createSpaceMutation } from '@libs/spaces-shared-ts/create-space-mutation';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import { migrateIosLocalSchema } from './ios-local-schema';

const clock: Clock = { now: () => Date.now() };

export async function createLocalSpace(
  client: SqlClient,
  identity: StoredAccount
): Promise<boolean> {
  const env = storedAccountMutationEnv(identity, {
    clock,
    createId: () => crypto.randomUUID(),
  });
  const spaceId = crypto.randomUUID();
  try {
    await migrateIosLocalSchema(client);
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
