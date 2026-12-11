import {
  decideInMutationSnapshot,
  type MutationPermissionSnapshot,
  readMutationPermissionSnapshot,
} from '@libs/permissions-shared-ts/mutation-permission-snapshot';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SpaceDeviceControlAttr } from '@libs/space-device-shared-ts/space-device-state';
import { storedSpacePresence } from '@libs/spaces-shared-ts/stored-space-presence';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationCtx } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import { MULTIPLAYER_GAME_COLUMNS, type MultiplayerGame } from './game-state';

const QUALIFIED_GAME_COLUMNS = raw(
  MULTIPLAYER_GAME_COLUMNS.map((column) => `g.${column}`).join(', ')
);

export async function multiplayerSpaceScope(ctx: MutationCtx, spaceId: string) {
  return {
    spacePresence: await storedSpacePresence(ctx.tx, spaceId, {
      memberId: ctx.env.actorId,
      accountId: ctx.env.accountId ?? null,
      deviceId: ctx.env.deviceId ?? ctx.env.actorId,
    }),
  };
}

export async function requireMultiplayerSpace(
  ctx: MutationCtx,
  spaceId: string,
  permissions: MutationPermissionSnapshot
) {
  const scope = await multiplayerSpaceScope(ctx, spaceId);
  const decision = decideInMutationSnapshot(
    permissions,
    PERMISSION.gameMultiplayerWatch,
    scope
  );
  if (!decision.allowed)
    throw new MutationError(
      'CHESS_SPACE_REQUIRED',
      'Multiplayer game needs a space.'
    );
  return scope;
}

export type AuthorizedMultiplayerParticipant = {
  readonly permissions: MutationPermissionSnapshot;
  readonly people: readonly string[];
};

export async function readMultiplayerParticipant(
  ctx: MutationCtx,
  args: { spaceId: string; gameId: string },
  existingPermissions?: MutationPermissionSnapshot
): Promise<AuthorizedMultiplayerParticipant> {
  const [scope, permissions] =
    existingPermissions === undefined
      ? await Promise.all([
          multiplayerSpaceScope(ctx, args.spaceId),
          readMutationPermissionSnapshot(ctx),
        ])
      : [await multiplayerSpaceScope(ctx, args.spaceId), existingPermissions];
  const watch = decideInMutationSnapshot(
    permissions,
    PERMISSION.gameMultiplayerWatch,
    scope
  );
  if (!watch.allowed)
    throw new MutationError(
      'CHESS_GAME_UNAVAILABLE',
      'No multiplayer game is available to you.'
    );
  const rows = await ctx.tx.query(sql<{
    white_id: string;
    black_id: string;
    red_id: string | null;
    blue_id: string | null;
  }>`
    SELECT g.white_id, g.black_id, g.red_id, g.blue_id FROM chess_multiplayer_games AS g
    JOIN chess_multiplayer_players AS p ON p.game_id = g.id
    JOIN spaces AS s ON s.host_member_id = p.owner_id
    WHERE g.id = ${args.gameId} AND s.id = ${args.spaceId}
      AND (s.stopped_at IS NULL AND s.ended_at IS NULL) AND s.deleted_at IS NULL AND g.deleted_at IS NULL AND p.deleted_at IS NULL`);
  const game = rows[0];
  if (game === undefined)
    throw new MutationError(
      'CHESS_GAME_UNAVAILABLE',
      'No multiplayer game is available to you.'
    );
  const people = [
    game.white_id,
    game.black_id,
    game.red_id,
    game.blue_id,
  ].filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (!people.includes(ctx.env.actorId))
    throw new MutationError(
      'CHESS_MATCHED_ONLY',
      'Only the matched people can move multiplayer pieces.'
    );
  return { permissions, people };
}

export async function requireMultiplayerParticipant(
  ctx: MutationCtx,
  args: { spaceId: string; gameId: string },
  existingPermissions?: MutationPermissionSnapshot
): Promise<MutationPermissionSnapshot> {
  return (await readMultiplayerParticipant(ctx, args, existingPermissions))
    .permissions;
}

export async function requireMultiplayerParticipantGame(
  ctx: MutationCtx,
  args: { spaceId: string; gameId: string },
  existingPermissions?: MutationPermissionSnapshot
): Promise<{
  readonly permissions: MutationPermissionSnapshot;
  readonly game: MultiplayerGame;
}> {
  const [scope, permissions, rows] = await Promise.all([
    multiplayerSpaceScope(ctx, args.spaceId),
    existingPermissions === undefined
      ? readMutationPermissionSnapshot(ctx)
      : Promise.resolve(existingPermissions),
    ctx.tx.query(sql<MultiplayerGame>`
      SELECT ${QUALIFIED_GAME_COLUMNS} FROM chess_multiplayer_games AS g
      JOIN chess_multiplayer_players AS p ON p.game_id = g.id
      JOIN spaces AS s ON s.host_member_id = p.owner_id
      WHERE g.id = ${args.gameId} AND s.id = ${args.spaceId}
        AND (s.stopped_at IS NULL AND s.ended_at IS NULL) AND s.deleted_at IS NULL AND g.deleted_at IS NULL AND p.deleted_at IS NULL`),
  ]);
  const watch = decideInMutationSnapshot(
    permissions,
    PERMISSION.gameMultiplayerWatch,
    scope
  );
  if (!watch.allowed)
    throw new MutationError(
      'CHESS_GAME_UNAVAILABLE',
      'No multiplayer game is available to you.'
    );
  const game = rows[0];
  if (game === undefined)
    throw new MutationError(
      'CHESS_GAME_UNAVAILABLE',
      'No multiplayer game is available to you.'
    );
  if (
    ![game.white_id, game.black_id, game.red_id, game.blue_id].includes(
      ctx.env.actorId
    )
  )
    throw new MutationError(
      'CHESS_MATCHED_ONLY',
      'Only the matched people can move multiplayer pieces.'
    );
  return { permissions, game };
}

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
