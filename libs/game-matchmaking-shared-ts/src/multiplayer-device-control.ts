import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type MutationCtx,
  MutationError,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';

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

export async function requireOwnedMultiplayerDeviceControl(
  ctx: MutationCtx,
  args: MultiplayerControlArgs
): Promise<void> {
  if (ctx.env.serverNow === undefined || ctx.env.rooms === undefined) return;
  const spaces = await ctx.tx.query(sql<{ id: string }>`
    SELECT id FROM spaces WHERE host_member_id = ${ctx.env.actorId}
      AND stopped_at IS NULL AND ended_at IS NULL AND deleted_at IS NULL`);
  if (args.spaceId !== undefined) {
    if (!spaces.some((space) => space.id === args.spaceId)) refuseControl();
    return requireMultiplayerDeviceControl(ctx, {
      ...args,
      spaceId: args.spaceId,
    });
  }
  if (args.spaceControl !== undefined) refuseControl();
  await Promise.all(
    spaces.map((space) =>
      requireMultiplayerDeviceControl(ctx, { spaceId: space.id })
    )
  );
}
