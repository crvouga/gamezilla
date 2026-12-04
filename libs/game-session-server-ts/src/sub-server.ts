import { scheduleFormationRetry } from '@libs/game-matchmaking-shared-ts/formation-retry';
import { formGameMatches } from '@libs/game-matchmaking-shared-ts/match-handoff';
import { MultiplayerDeadline } from '@libs/game-matchmaking-shared-ts/multiplayer-deadline';
import { OpponentRequested } from '@libs/game-matchmaking-shared-ts/opponent-requested';
import { settleDueGame } from '@libs/game-matchmaking-shared-ts/settle-due-game';
import { MULTIPLAYER_TELEMETRY } from '@libs/game-matchmaking-shared-ts/telemetry';
import { GAME_SESSION_GRANT_KEYS } from '@libs/game-session-shared-ts/game-session-permissions';
import { decideGrantsOnServer } from '@libs/permissions-server-ts/decide-on-server';
import { storedSpacePresence } from '@libs/spaces-shared-ts/stored-space-presence';
import type { RoomGrantsCtx } from '@libs/sub-shared-ts/server';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import { defineOutboxConsumer } from '@pkgs/outbox-shared-ts/define-consumer';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { gameSessionSeatsGuard } from './game-session-seats-guard';
import { createMultiplayerAvailabilityConsumer } from './multiplayer-availability-consumer';
import {
  createMultiplayerNoticesConsumer,
  registerMultiplayerNoticeActions,
} from './multiplayer-notices-consumer';
import {
  multiplayerRoomGrants,
  registerMatchRoomConsumers,
} from './multiplayer-room-server';
import { createMultiplayerTurnReminderConsumer } from './multiplayer-turn-reminder-consumer';
import { opponentSearchGuard } from './opponent-search-guard';
import { profileMatchRunners } from './profile-match-runners';

async function gameSessionRoomGrants(
  ctx: RoomGrantsCtx
): Promise<readonly string[]> {
  if (!ctx.topic.startsWith('space:')) return [];
  const presence = await storedSpacePresence(
    ctx.db,
    ctx.topic.slice('space:'.length),
    ctx.actor
  );
  return decideGrantsOnServer(ctx.db, {
    actor: ctx.actor,
    keys: GAME_SESSION_GRANT_KEYS,
    nowMs: ctx.nowMs,
    scope: { spacePresence: presence },
  });
}

function formOpponentMatchConsumer(rules: TurnGames) {
  return defineOutboxConsumer({
    id: 'chess.form-opponent-match',
    on: OpponentRequested,
    async handler(ctx) {
      const ids = await formGameMatches(
        ctx.tx,
        {
          nowMs: ctx.clock.now(),
          createId: ctx.createId,
        },
        rules
      );
      await scheduleFormationRetry(ctx.tx, ctx.clock.now());
      return { notifyUserIds: ids };
    },
  });
}

function settleMultiplayerDeadlineConsumer(
  rules: TurnGames,
  rooms: RoomServicePort
) {
  return defineOutboxConsumer({
    id: 'chess.settle-multiplayer-deadline',
    on: MultiplayerDeadline,
    async handler(ctx, payload) {
      const ids = await settleDueGame(
        ctx.tx,
        {
          gameId: payload.gameId,
          nowMs: ctx.clock.now(),
          createId: ctx.createId,
        },
        rules,
        rooms
      );
      return { notifyUserIds: ids };
    },
  });
}

export function createGameSessionServer(
  rooms: RoomServicePort,
  rules: TurnGames
) {
  return defineSubServer({
    telemetryEvents: MULTIPLAYER_TELEMETRY,
    name: 'game-session',
    queryRunners: profileMatchRunners(rules),
    roomGrants: async (ctx) => [
      ...(await gameSessionRoomGrants(ctx)),
      ...(await multiplayerRoomGrants(ctx)),
    ],
    authorizeMutation: async (ctx) => {
      await opponentSearchGuard(rooms)(ctx);
      await gameSessionSeatsGuard(rooms)(ctx);
    },
    register: registerMultiplayerNoticeActions,
    registerOutbox(registry) {
      registerMatchRoomConsumers(registry, rooms);
      registry.register(createMultiplayerNoticesConsumer(rules));
      registry.register(createMultiplayerTurnReminderConsumer(rules));
      registry.register(createMultiplayerAvailabilityConsumer(rules));
      registry.register(formOpponentMatchConsumer(rules));
      registry.register(settleMultiplayerDeadlineConsumer(rules, rooms));
    },
  });
}
