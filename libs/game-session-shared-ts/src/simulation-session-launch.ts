import { withSimulationBots } from '@libs/game-simulation-shared-ts/simulation-bots';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import { continuesWhenAbsent } from './simulation-retirement';
import type { SimulationSessionView } from './simulation-session-view';

export function decodeCheckpoint(view: SimulationSessionView) {
  const decoded = view.simulation.codec.decode(view.position);
  if (decoded === null) throw new Error('invalid simulation checkpoint');
  return decoded;
}

export function simulationWithBots(view: SimulationSessionView) {
  const definition = view.simulation;
  return withSimulationBots(
    definition.step,
    view.bots.map((bot) => ({
      playerId: bot.side,
      input: (
        state: unknown,
        context: Parameters<typeof definition.step>[2]
      ) => {
        if (definition.bots === undefined)
          throw new Error('missing simulation bot inputs');
        return definition.bots.input(state, bot.side, bot.difficulty, context);
      },
    })),
    definition.parseInput
  );
}

export function beginningSimulationExecution(
  view: SimulationSessionView,
  missing: readonly GameSide[],
  expiresAt: number | null
): SimulationExecution {
  const generation = (view.execution?.generation ?? 0) + 1;
  const phase = view.simulation.phase?.(decodeCheckpoint(view)) ?? 'running';
  const live = missing.length === 0 || continuesWhenAbsent(view.simulation);
  return {
    epoch: `${view.id}:${generation}`,
    generation,
    inputGeneration: 0,
    tick: view.execution?.tick ?? 0,
    acknowledged: {},
    phase: live ? phase : 'paused',
    started: view.execution?.started === true || (live && phase === 'running'),
    missing: [...missing],
    expiresAt,
  };
}
