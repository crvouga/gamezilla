import { type Accessor, createContext, useContext } from 'solid-js';
import type { GameTileMotif } from './game-tile/index';

/**
 * The picture of the game being played, provided once by the game's host, so
 * a lobby shows its game without being told which one it is.
 */
export const GameMotifContext = createContext<
  Accessor<GameTileMotif | undefined>
>(() => undefined);

export function useGameMotif(): Accessor<GameTileMotif | undefined> {
  return useContext(GameMotifContext);
}
