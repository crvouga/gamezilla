import type {
  BotDifficulty,
  GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { SimulationStep } from '@pkgs/turn-game-shared-ts/simulation';
import { RollbackTimeline } from './rollback-timeline';
import { withSimulationBots } from './simulation-bots';

export type SimulationBotSeat = {
  readonly side: GameSide;
  readonly difficulty: BotDifficulty;
};

export type SimulationOrigin = {
  readonly seed: string;
  readonly bots: readonly SimulationBotSeat[];
};

export const UNKNOWN_SIMULATION_ORIGIN: SimulationOrigin = Object.freeze({
  seed: '',
  bots: [],
});

export function simulationStepWithBots(
  simulation: RegisteredSimulation,
  bots: readonly SimulationBotSeat[]
): SimulationStep<unknown, unknown> {
  const inputs = simulation.bots;
  if (bots.length === 0 || inputs === undefined)
    return (state, given, context) => simulation.step(state, given, context);
  return withSimulationBots(
    (state, given, context) => simulation.step(state, given, context),
    bots.map((bot) => ({
      playerId: bot.side,
      input: (
        state: unknown,
        context: Parameters<SimulationStep<unknown, unknown>>[2]
      ) => inputs.input(state, bot.side, bot.difficulty, context),
    })),
    simulation.parseInput
  );
}

export function replicaTimeline(
  simulation: RegisteredSimulation,
  origin: SimulationOrigin,
  base: {
    readonly tick: number;
    readonly state: unknown;
    readonly acknowledged: Readonly<Record<string, number>>;
  }
): RollbackTimeline<unknown, unknown> {
  const timing = simulation.timing;
  return new RollbackTimeline(
    base,
    simulationStepWithBots(simulation, origin.bots),
    {
      tickRate: timing.tickRate,
      seed: origin.seed,
      maxRollbackTicks: timing.maxInputLeadTicks,
      maxPendingInputs: timing.maxQueuedInputs,
    }
  );
}
