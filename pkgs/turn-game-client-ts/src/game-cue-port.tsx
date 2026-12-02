import type { GameCue } from '@pkgs/turn-game-shared-ts/game-cue';
import type { JSX } from '@solidjs/web';
import { createContext, useContext } from 'solid-js';

export type GameCuePort = {
  readonly play: (cue: GameCue) => void;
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
