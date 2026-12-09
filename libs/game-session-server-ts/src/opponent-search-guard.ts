import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import { activeGameSessionsOf } from '@libs/game-session-sub-shared-ts/game-session-participation';
import { requireUnfinishedGamesInMutation } from '@libs/permissions-shared-ts/unfinished-games-permission';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';

export function opponentSearchGuard(
  rooms: Pick<RoomServicePort, 'read'>
): MutationAuthorize {
  return async (ctx) => {
    if (ctx.name !== findOpponentMutation.name) return;
    const person = ctx.env.actorId;
    const [multiplayer, gameSessions] = await Promise.all([
      new MultiplayerGameRepository(ctx.tx).unfinishedCount(person),
      activeGameSessionsOf(ctx.tx, rooms, person),
    ]);
    await requireUnfinishedGamesInMutation(ctx, {
      multiplayer,
      gameSessions,
    });
  };
}
