import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { JSX } from '@solidjs/web';
import { createRenderEffect, onCleanup, untrack } from 'solid-js';
import { PongBoardView, type PongBoardViewProps } from './pong-board-view';

/** The court, releasing its controls when it closes. */
export function PongBoard(props: PongBoardViewProps): JSX.Element {
  usePongInputRelease(() => props.simulation);
  return <PongBoardView {...props} />;
}

function usePongInputRelease(
  current: () => GameSimulationControls | undefined
): void {
  let controls: GameSimulationControls | undefined;
  createRenderEffect(current, (value) => {
    controls = value;
  });
  onCleanup(() =>
    untrack(() => {
      for (const side of controls?.sides ?? [])
        controls?.onInput(side, { kind: 'direction', direction: 0 });
      controls?.onRelease();
    })
  );
}
