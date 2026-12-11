import { type Accessor, createContext, useContext } from 'solid-js';
import type { GameTileMotif } from './game-tile/index';

export const GameMotifContext = createContext<
  Accessor<GameTileMotif | undefined>
>(() => undefined);

export function useGameMotif(): Accessor<GameTileMotif | undefined> {
  return useContext(GameMotifContext);
}
