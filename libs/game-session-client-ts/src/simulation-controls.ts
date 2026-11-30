import type { SimulationReplica } from '@libs/game-simulation-shared-ts/simulation-replica';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export function simulationControls(surface: {
  readonly sides: readonly GameSide[];
  readonly paused: boolean;
  readonly stale: boolean;
  readonly replica: () => SimulationReplica | null | undefined;
}): GameSimulationControls {
  const { sides, replica } = surface;
  return {
    sides,
    paused: surface.paused,
    stale: surface.stale,
    onInput: (side, input) => {
      if (sides.includes(side)) replica()?.control(side, input);
    },
    onRelease: () => replica()?.release(),
  };
}
