import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { type Accessor, createContext, useContext } from 'solid-js';

export type TurnGamePresentation = GamePresentation<JSX.Element> & {
  readonly ReplayPractice?: (props: {
    position: string;
    onExit: () => void;
  }) => JSX.Element;
};

type TurnGamesContextValue = {
  readonly rules: TurnGames;
  readonly presentations: readonly TurnGamePresentation[];
};

const Context = createContext<Accessor<TurnGamesContextValue>>();
export function TurnGamesProvider(props: {
  rules: TurnGames;
  presentations: readonly TurnGamePresentation[];
  children: JSX.Element;
}): JSX.Element {
  return (
    <Context
      value={() => ({
        rules: props.rules,
        presentations: props.presentations,
      })}
    >
      {props.children}
    </Context>
  );
}
export function useTurnGames(): TurnGames {
  const read = useContext(Context);
  return {
    get games() {
      return read().rules.games;
    },
    turnsForPosition: (position) => read().rules.turnsForPosition(position),
    simulation: (id) => read().rules.simulation(id),
    offers: (id, capability) => read().rules.offers(id, capability),
    capability: (id, capability) => read().rules.capability(id, capability),
    byId: (id) => read().rules.byId(id),
    forPosition: (position) => read().rules.forPosition(position),
    forControl: (control) => read().rules.forControl(control),
  };
}
export function useGamePresentation() {
  const read = useContext(Context);
  return (position: string): TurnGamePresentation => {
    const value = read();
    const id = value.rules.forPosition(position).id;
    const presentation = value.presentations.find((p) => p.id === id);
    if (presentation === undefined)
      throw new Error(`Missing game presentation: ${id}`);
    return presentation;
  };
}

export function useGameGoal() {
  const read = useContext(Context);
  return (gameId: string): string | undefined =>
    read()
      .presentations.find((p) => p.id === gameId)
      ?.goal?.();
}
