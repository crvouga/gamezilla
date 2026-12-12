import { decideInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import type { AppPermission } from '@libs/permissions-shared-ts/permission-catalog';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';

import { getSpaceHost, memberId } from './space-mutation-helpers';
import type { SpaceActor } from './stored-space-presence';
import { storedSpacePresence } from './stored-space-presence';

export function spaceActorOf(env: MutationEnv): SpaceActor {
  return {
    memberId: memberId(env),
    accountId: env.accountId,
    deviceId: env.deviceId,
  };
}

export async function decideSpacePermission(
  tx: MutationDb,
  env: MutationEnv,
  args: { readonly spaceId: string; readonly permission: AppPermission }
): ReturnType<typeof decideInMutation> {
  await getSpaceHost(tx, args.spaceId);
  return decideInMutation({ tx, env }, args.permission, {
    spacePresence: await storedSpacePresence(
      tx,
      args.spaceId,
      spaceActorOf(env)
    ),
  });
}

export async function requireSpacePermission(
  tx: MutationDb,
  env: MutationEnv,
  args: {
    readonly spaceId: string;
    readonly permission: AppPermission;
    readonly message: string;
  }
): Promise<void> {
  const decision = await decideSpacePermission(tx, env, args);
  if (!decision.allowed) {
    throw new MutationError('SPACE_PERMISSION_DENIED', args.message);
  }
}
