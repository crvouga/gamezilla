import type {
  GameAmbienceTheme,
  GameCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  useContext,
} from 'solid-js';

export type GameCuePort = {
  readonly play: (cue: GameCue) => void;
  readonly ambience?: (theme: GameAmbienceTheme) => () => void;
};

const SILENT: GameCuePort = { play: () => undefined };

const Context = createContext<GameCuePort>(SILENT);

export function GameCuePortProvider(props: {
  readonly port: GameCuePort;
  readonly children: JSX.Element;
}): JSX.Element {
  return <Context value={props.port}>{props.children}</Context>;
}

export function useGameCuePort(): GameCuePort {
  return useContext(Context);
}

export function useGameAmbience(
  theme: Accessor<GameAmbienceTheme | null>
): void {
  const port = useGameCuePort();
  createEffect(theme, (active) => {
    if (active === null || port.ambience === undefined) return undefined;
    return port.ambience(active);
  });
}
