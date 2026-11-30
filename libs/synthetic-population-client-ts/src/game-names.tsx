import type { JSX } from '@solidjs/web';
import { createContext, untrack, useContext } from 'solid-js';

export type GameName = {
  readonly id: string;
  readonly title: string;
};

const NO_NAMES: ReadonlyMap<string, string> = new Map<string, string>();
const GameNamesContext = createContext<ReadonlyMap<string, string>>(NO_NAMES);

/**
 * The names of the games Synthetic Users play, supplied by the composition
 * root (which owns the game registry) so the Synthetic Population panel never names a
 * game itself.
 */
export function GameNamesProvider(props: {
  readonly games: readonly GameName[];
  readonly children: JSX.Element;
}): JSX.Element {
  const names = untrack(
    () => new Map(props.games.map((game) => [game.id, game.title]))
  );
  return <GameNamesContext value={names}>{props.children}</GameNamesContext>;
}

export function useGameName(): (id: string) => string {
  const names = useContext(GameNamesContext);
  return (id) => names.get(id) ?? id;
}
