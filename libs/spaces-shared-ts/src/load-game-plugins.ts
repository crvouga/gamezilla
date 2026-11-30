import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomModule, RoomState } from '@pkgs/room-root-shared-ts/types';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import type { GameDefinition } from './game';
import { gameModules } from './game-modules';
import {
  createSpaceModule,
  type SpaceModule,
  type SpaceModulePorts,
} from './space-module';
import { SPACE_ROOM_MODULE_NAME } from './space-room-module-name';

export function assertGameRegistry(
  defs: readonly { readonly id: string }[]
): void {
  const seen = new Set<string>();
  for (const def of defs) {
    if (seen.has(def.id)) {
      throw new Error(`game registry: duplicate game id ${def.id}`);
    }
    seen.add(def.id);
  }
}

type RegisteredShared = {
  readonly id: string;
  readonly puzzleContent?: unknown;
  readonly registration?: {
    readonly capabilities: { readonly puzzles?: unknown };
  };
};

type RegisteredClient = {
  readonly id: string;
  readonly puzzles?: unknown;
  readonly puzzleContent?: unknown;
};

function assertContentAgreement(
  game: RegisteredShared,
  shown: RegisteredClient,
  index: number
): void {
  const offered = game.puzzleContent !== undefined;
  if (offered && shown.puzzleContent === undefined)
    throw new Error(
      `game registry: "${game.id}" offers puzzle content but GAME_CLIENT_DEFINITIONS[${index}] has no puzzleContent part`
    );
  if (!offered && shown.puzzleContent !== undefined)
    throw new Error(
      `game registry: GAME_CLIENT_DEFINITIONS[${index}] ("${game.id}") renders puzzle content but its shared game offers no puzzle content`
    );
}

export function assertMatchingGameIds(
  shared: readonly RegisteredShared[],
  client: readonly RegisteredClient[]
): void {
  const clientIds = new Set(client.map((c) => c.id));
  const sharedIds = new Set(shared.map((s) => s.id));
  for (const [index, game] of shared.entries())
    if (!clientIds.has(game.id))
      throw new Error(
        `game registry: "${game.id}" is in GAME_DEFINITIONS but has no client — add its defineGameClient(...) value to GAME_CLIENT_DEFINITIONS at index ${String(index)}`
      );
  for (const game of client)
    if (!sharedIds.has(game.id))
      throw new Error(
        `game registry: client "${game.id}" has no game — register its defineGame(...) value in GAME_DEFINITIONS, or give its defineGameClient the shared definition of the game it shows`
      );
  for (const [index, game] of shared.entries()) {
    const shown = client[index];
    if (shown !== undefined && shown.id !== game.id)
      throw new Error(
        `game registry: GAME_CLIENT_DEFINITIONS[${String(index)}] is "${shown.id}" but GAME_DEFINITIONS[${String(index)}] is "${game.id}" — list the clients in the order of GAME_DEFINITIONS`
      );
    if (shown === undefined) continue;
    assertContentAgreement(game, shown, index);
    const offered = game.registration?.capabilities.puzzles !== undefined;
    if (offered && shown.puzzles === undefined)
      throw new Error(
        `game registry: "${game.id}" offers puzzles but GAME_CLIENT_DEFINITIONS[${String(index)}] has no puzzles part — give its defineGameClient a puzzles part (its board), made with this definition as its shared`
      );
    if (!offered && shown.puzzles !== undefined)
      throw new Error(
        `game registry: GAME_CLIENT_DEFINITIONS[${String(index)}] ("${game.id}") has a puzzles part but GAME_DEFINITIONS[${String(index)}] offers no puzzles — register the definition its client was made with`
      );
  }
}

export function composeSpaceRoomModule(
  games: readonly GameDefinition[],
  ports: SpaceModulePorts
): SpaceModule {
  return createSpaceModule(
    assertRoomModuleName(SPACE_ROOM_MODULE_NAME),
    games,
    ports
  );
}

export function composeRoomModules(
  games: readonly GameDefinition[],
  now: () => number,
  random: Random
): readonly RoomModule<RoomState, Message, Message, string>[] {
  return [
    composeSpaceRoomModule(games, { now, random, authority: true }),
    ...gameModules(games).flatMap((game) => game.matchRooms ?? []),
  ];
}
