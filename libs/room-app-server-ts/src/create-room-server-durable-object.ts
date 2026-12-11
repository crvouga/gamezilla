import {
  GAME_DEFINITIONS,
  PLAYABLE_GAME_DEFINITIONS,
} from '@libs/games-shared-ts/game-plugins';
import { createRoomService } from '@libs/room-app-shared-ts/create-room-service';
import type { RoomServerEnv } from '@libs/room-app-shared-ts/room-server-env';
import { composeRoomModules } from '@libs/spaces-shared-ts/load-game-plugins';
import { createSpaceRoomAuthorizer } from '@libs/spaces-shared-ts/space-room-authorize';
import { createDurableObjectAdapter } from '@pkgs/room-adapter-durable-object-server-ts/adapter';
import type { DurableObjectTelemetry } from '@pkgs/room-adapter-durable-object-shared-ts/types';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import {
  createTurnGames,
  prepareTurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';

const TURN_GAMES = createTurnGames(
  PLAYABLE_GAME_DEFINITIONS.map((game) => game.registration)
);

export function createRoomServerDurableObject<
  WorkerEnv extends { readonly ROOM?: Parameters<typeof createRoomService>[0] },
>(
  env: RoomServerEnv,
  telemetry: (workerEnv: WorkerEnv) => DurableObjectTelemetry
) {
  return createDurableObjectAdapter({
    modules: composeRoomModules(
      GAME_DEFINITIONS,
      () => env.clock.now(),
      env.random
    ),
    authorize: createSpaceRoomAuthorizer(GAME_DEFINITIONS),
    readRoom: (workerEnv: WorkerEnv, topic) =>
      createRoomService(workerEnv.ROOM).read(topic),
    ready: () => prepareTurnGames(TURN_GAMES),
    clock: env.clock,
    timers: env.timers,
    createId: env.createId,
    telemetry,
    serviceIdentity: ROOM_SERVICE_IDENTITY,
  });
}
