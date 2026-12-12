import {
  decideInMutationSnapshot,
  type MutationPermissionSnapshot,
  readMutationPermissionSnapshot,
} from '@libs/permissions-shared-ts/mutation-permission-snapshot';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type MutationCtx,
  MutationError,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { multiplayerSpaceScope } from './multiplayer-space-access';

export const multiplayerSpaceControl = z.object({
  clientId: z.string().min(1),
  token: z.string().min(1),
});

export type MultiplayerControlArgs = {
  readonly spaceId?: string | undefined;
  readonly spaceControl?: z.infer<typeof multiplayerSpaceControl> | undefined;
};

function refuseControl(): never {
  throw new MutationError(
    'MULTIPLAYER_DEVICE_CONTROL_CHANGED',
    'Use this device before changing the game.'
  );
}

export async function requireMultiplayerDeviceControl(
  ctx: MutationCtx,
  args: MultiplayerControlArgs & { readonly spaceId: string }
): Promise<void> {
  if (ctx.env.serverNow === undefined || ctx.env.rooms === undefined) return;
  const state = await ctx.env.rooms.read(`space:${args.spaceId}`);
  const control = SpaceDeviceControlAttr.controls.from(state)[ctx.env.actorId];
  if (control === undefined && args.spaceControl === undefined) return;
  if (
    control === undefined ||
    control.clientId !== args.spaceControl?.clientId ||
    control.token !== args.spaceControl?.token
  )
    refuseControl();
}

async function seeksForSpace(
  ctx: MutationCtx,
  permissions: MutationPermissionSnapshot,
  spaceId: string
): Promise<boolean> {
  return decideInMutationSnapshot(
    permissions,
    PERMISSION.matchmakingSeekForSpace,
    await multiplayerSpaceScope(ctx, spaceId)
  ).allowed;
}

async function spacesSeekingFor(ctx: MutationCtx): Promise<readonly string[]> {
  const permissions = await readMutationPermissionSnapshot(ctx);
  const spaces = await ctx.tx.query(sql<{ id: string }>`
    SELECT s.id FROM spaces s
    WHERE s.stopped_at IS NULL AND s.ended_at IS NULL AND s.deleted_at IS NULL
      AND (s.host_member_id = ${ctx.env.actorId}
        OR s.host_account_id = ${ctx.env.accountId ?? null}
        OR EXISTS (SELECT 1 FROM spaces_users su
          WHERE su.space_id = s.id AND su.user_id = ${ctx.env.actorId}
            AND su.joined = ${true} AND su.deleted_at IS NULL))`);
  const seeking = await Promise.all(
    spaces.map(async (space) =>
      (await seeksForSpace(ctx, permissions, space.id)) ? [space.id] : []
    )
  );
  return seeking.flat();
}

export async function requireOwnedMultiplayerDeviceControl(
  ctx: MutationCtx,
  args: MultiplayerControlArgs
): Promise<void> {
  if (ctx.env.serverNow === undefined || ctx.env.rooms === undefined) return;
  if (args.spaceId !== undefined) {
    const permissions = await readMutationPermissionSnapshot(ctx);
    if (!(await seeksForSpace(ctx, permissions, args.spaceId))) refuseControl();
    return requireMultiplayerDeviceControl(ctx, {
      ...args,
      spaceId: args.spaceId,
    });
  }
  if (args.spaceControl !== undefined) refuseControl();
  const spaces = await spacesSeekingFor(ctx);
  await Promise.all(
    spaces.map((spaceId) => requireMultiplayerDeviceControl(ctx, { spaceId }))
  );
}
