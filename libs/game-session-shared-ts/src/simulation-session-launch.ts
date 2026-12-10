import { withSimulationBots } from '@libs/game-simulation-shared-ts/simulation-bots';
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
