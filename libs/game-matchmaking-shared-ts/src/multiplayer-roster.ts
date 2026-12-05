import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { MultiplayerGame } from './game-state';

export const MULTIPLAYER_SIDES = ['white', 'black', 'red', 'blue'] as const;
export type MultiplayerRoster = Pick<
  MultiplayerGame,
  'white_id' | 'black_id' | 'red_id' | 'blue_id'
>;

export function multiplayerOwner(
  game: MultiplayerRoster,
  side: GameSide
): string {
  return game[`${side}_id`] ?? '';
}

export function multiplayerSides(game: MultiplayerRoster): readonly GameSide[] {
  return MULTIPLAYER_SIDES.filter(
    (side) => multiplayerOwner(game, side).length > 0
  );
}

export function multiplayerPeople(game: MultiplayerRoster): readonly string[] {
  return multiplayerSides(game).map((side) => multiplayerOwner(game, side));
}

export function multiplayerSideOf(
  game: MultiplayerRoster,
  person: string
): GameSide | null {
  return (
    multiplayerSides(game).find(
      (side) => multiplayerOwner(game, side) === person
    ) ?? null
  );
}

export function multiplayerStoredClock(
  game: Pick<MultiplayerGame, 'white_ms' | 'black_ms' | 'red_ms' | 'blue_ms'>,
  side: GameSide
): number {
  return game[`${side}_ms`] ?? 0;
}

export function withMultiplayerClock(
  game: MultiplayerGame,
  side: GameSide,
  ms: number
): MultiplayerGame {
  return { ...game, [`${side}_ms`]: ms };
}

export function multiplayerVotes(
  game: MultiplayerRoster,
  stored: string | null | undefined
): readonly string[] {
  if (!stored) return [];
  try {
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value)
      ? [
          ...new Set(
            value.filter(
              (person): person is string =>
                typeof person === 'string' &&
                multiplayerPeople(game).includes(person)
            )
          ),
        ]
      : [];
  } catch {
    return [];
  }
}

export type MultiplayerSeatOwners = {
  readonly whiteId: string;
  readonly blackId: string;
  readonly redId?: string;
  readonly blueId?: string;
};

export function multiplayerSeatOwners(
  seats: readonly GameSide[],
  owners: readonly string[]
): MultiplayerSeatOwners {
  if (
    seats.length !== owners.length ||
    seats.length < 2 ||
    seats[0] !== 'white' ||
    seats[1] !== 'black'
  )
    throw new Error('every declared seat needs exactly one person');
  const of = (side: 'red' | 'blue') => {
    const index = seats.indexOf(side);
    return index === -1
      ? {}
      : { [`${side}Id`]: present(owners[index], 'owners[index]') };
  };
  return {
    whiteId: present(owners[0], 'owners[0]'),
    blackId: present(owners[1], 'owners[1]'),
    ...of('red'),
    ...of('blue'),
  };
}

export function rotatedSeatOwners(
  game: MultiplayerRoster,
  seats: readonly GameSide[]
): MultiplayerSeatOwners {
  return multiplayerSeatOwners(
    seats,
    seats.map((_side, index) =>
      multiplayerOwner(
        game,
        present(
          seats[(index + seats.length - 1) % seats.length],
          'seats[(index + seats.length - 1) % seats.length]'
        )
      )
    )
  );
}
