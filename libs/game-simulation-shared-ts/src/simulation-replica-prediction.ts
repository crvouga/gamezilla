import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { InputPrediction, PredictedInput } from './simulation-prediction';

export type LocalControl = {
  prediction: InputPrediction<unknown, unknown>;
  tick: number;
  submittedAt: number;
  submitted: unknown;
  base: unknown;
};

/**
 * Carries a local prediction forward through one input. The carried state is
 * remembered as the control's base so presentation can project the pending
 * input from it.
 */
export function projectionFor(
  simulation: RegisteredSimulation,
  controls: ReadonlyMap<GameSide, LocalControl>,
  side: GameSide
): (
  previous: unknown,
  input: PredictedInput<unknown>,
  fromTick: number,
  inForce: unknown
) => unknown {
  return (previous, input, fromTick, inForce) => {
    const project = simulation.presentation?.predict;
    if (project === undefined) return previous;
    const tickMs = 1000 / simulation.timing.tickRate;
    const before = Math.min(100, (input.tick - fromTick - 1) * tickMs);
    const carried =
      inForce === undefined || before <= 0
        ? previous
        : project(previous, side, inForce, before);
    const own = controls.get(side);
    if (own !== undefined) own.base = carried;
    return project(carried, side, input.value, tickMs);
  };
}
