import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { useConnectedSpaceRoster } from '@libs/spaces-client-ts/use-connected-space-roster';
import { type Accessor, createMemo } from 'solid-js';

export function seatedPeople(game: GameSession | null): ReadonlySet<string> {
  if (game === null) return new Set();
  return new Set(
    game.sides
      .map((side) => game[side])
      .filter((participant) => participant.kind === 'person')
      .map((participant) => participant.person)
  );
}

export function useFrameWatcherCount(
  game: Accessor<GameSession | null>
): Accessor<number> {
  const roster = useConnectedSpaceRoster();
  return createMemo(() => {
    const seated = seatedPeople(game());
    const watching = new Set(
      roster()
        .map((actor) => actor.id)
        .filter((person) => !seated.has(person))
    );
    return watching.size;
  });
}
