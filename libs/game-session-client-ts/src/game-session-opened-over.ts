import {
  type GameSession,
  gameSessionTerminal,
} from '@libs/game-session-shared-ts/game-session-state';
import { type Accessor, createMemo } from 'solid-js';
import type { GameSessionPlace } from './game-session-places';

const ENTRY: GameSessionPlace = { screen: 'home' };

function createSeenUnderWay(
  current: Accessor<GameSession | null>
): Accessor<string | null> {
  return createMemo<string | null>((previous) => {
    const game = current();
    return game !== null && !gameSessionTerminal(game)
      ? game.id
      : (previous ?? null);
  });
}

export function createOpenedPlace(
  place: Accessor<GameSessionPlace>,
  current: Accessor<GameSession | null>
): Accessor<GameSessionPlace> {
  const seenUnderWay = createSeenUnderWay(current);
  return createMemo(() => {
    const game = current();
    const overBeforeOpening =
      game !== null && gameSessionTerminal(game) && seenUnderWay() !== game.id;
    const shown = place();
    return overBeforeOpening && shown.screen === 'result' ? ENTRY : shown;
  });
}
