import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import type { BotDifficulty, GameSide } from './game-rules';
import type {
  SimulationCodec,
  SimulationContext,
  SimulationInput,
  SimulationOptions,
  SimulationStep,
} from './simulation';
import { assertSimulationOptions } from './simulation';

export type SimulationTiming = Omit<SimulationOptions, 'seed'> & {
  readonly snapshotRate: number;
};
export type SimulationResult = {
  readonly winner: GameSide | 'draw';
  readonly reason: string;
};
export type SimulationMechanics<S, I> = {
  readonly initialize: (random: Random) => S;
  readonly step: SimulationStep<S, I>;
  readonly parseInput: (value: unknown) => I | null;
  readonly result: (state: S) => SimulationResult | null;
  readonly phase?: (state: S) => 'countdown' | 'running' | 'completed';
  readonly checkpointKey?: (state: S) => string;
  readonly resetInputs?: (state: S) => S;
};
export type SimulationBotInputs<S, I> = {
  input(
    state: S,
    player: GameSide,
    difficulty: BotDifficulty,
    context: SimulationContext
  ): I;
};
export type SimulationCommands<S> = {
  key(state: S): string;
  rebase(current: S, changed: S): S;
};
export type SimulationPresentation<S, I> = {
  interpolate?(previous: S, current: S, fraction: number): S;
  mergeLocal?(presentation: S, predicted: S, player: GameSide): S;
  predict?(state: S, player: GameSide, input: I, deltaMs: number): S;
  predictionError?(
    predicted: S,
    authoritative: S,
    player: GameSide
  ): number | null;
};

export type SimulationInputPolicy =
  | { readonly mode: 'held' }
  | {
      readonly mode: 'commands';
      readonly maxPendingPerPlayer: number;
      readonly maxAgeTicks: number;
    };
export type SimulationRounds<S, I> = {
  current(state: S): number;
  ofInput(input: I): number;
};
export type SimulationDisconnection<S> =
  | { readonly policy: 'pause' }
  | {
      readonly policy: 'continue';
      readonly graceMs: number;
      retire(state: S, side: GameSide): S;
    };

export type RegisteredSimulation = {
  readonly timing: SimulationTiming;
  readonly initialize: (seed: string) => unknown;
  step(
    state: unknown,
    inputs: readonly SimulationInput<unknown>[],
    context: SimulationContext
  ): unknown;
  readonly parseInput: (value: unknown) => unknown | null;
  readonly codec: SimulationCodec<unknown>;
  result(state: unknown): SimulationResult | null;
  phase?(state: unknown): 'countdown' | 'running' | 'completed';
  checkpointKey?(state: unknown): string;
  resetInputs?(state: unknown): unknown;
  readonly bots?: SimulationBotInputs<unknown, unknown>;
  readonly commands?: SimulationCommands<unknown>;
  readonly presentation?: SimulationPresentation<unknown, unknown>;
  readonly input?: SimulationInputPolicy;
  readonly rounds?: SimulationRounds<unknown, unknown>;
  readonly disconnection?: SimulationDisconnection<unknown>;
};

export const HELD_SIMULATION_INPUT: SimulationInputPolicy = { mode: 'held' };

export function simulationInputPolicy(
  simulation: Pick<RegisteredSimulation, 'input'>
): SimulationInputPolicy {
  return simulation.input ?? HELD_SIMULATION_INPUT;
}

function assertExecutionFeatures(features: {
  readonly input?: SimulationInputPolicy;
  readonly disconnection?: {
    readonly policy: string;
    readonly graceMs?: number;
  };
}): void {
  const input = features.input;
  if (
    input?.mode === 'commands' &&
    !(
      Number.isSafeInteger(input.maxPendingPerPlayer) &&
      input.maxPendingPerPlayer >= 1 &&
      Number.isSafeInteger(input.maxAgeTicks) &&
      input.maxAgeTicks >= 1
    )
  )
    throw new Error('simulation commands need positive integer bounds');
  const disconnection = features.disconnection;
  if (
    disconnection?.policy === 'continue' &&
    !(
      disconnection.graceMs !== undefined &&
      Number.isFinite(disconnection.graceMs) &&
      disconnection.graceMs >= 0
    )
  )
    throw new Error('simulation disconnection grace must be finite');
}

export function defineSimulation<S, I>(
  mechanics: SimulationMechanics<S, I>,
  codec: SimulationCodec<S>,
  timing: SimulationTiming,
  features: {
    readonly bots?: SimulationBotInputs<S, I>;
    readonly commands?: SimulationCommands<S>;
    readonly presentation?: SimulationPresentation<S, I>;
    readonly input?: SimulationInputPolicy;
    readonly rounds?: SimulationRounds<S, I>;
    readonly disconnection?: SimulationDisconnection<S>;
  } = {}
): RegisteredSimulation {
  assertSimulationOptions({ ...timing, seed: 'registration' });
  assertExecutionFeatures(features);
  if (!(timing.snapshotRate > 0 && timing.snapshotRate <= timing.tickRate))
    throw new Error('invalid simulation snapshot rate');
  return {
    timing: Object.freeze({ ...timing }),
    ...erasedCore(mechanics, codec),
    ...erasedStateHooks(mechanics),
    ...erasedBots(features.bots),
    ...erasedCommands(features.commands),
    ...erasedPresentation(features.presentation),
    ...erasedExecution(features),
  };
}

function memoizedCodec<S>(codec: SimulationCodec<S>): SimulationCodec<S> {
  let lastState: S | undefined;
  let lastEncoded: string | undefined;
  return {
    encode: (state: S) => {
      if (lastState !== state || lastEncoded === undefined) {
        lastEncoded = codec.encode(state);
        lastState = state;
      }
      return lastEncoded;
    },
    decode: (encoded: string) =>
      encoded === lastEncoded && lastState !== undefined
        ? lastState
        : codec.decode(encoded),
  };
}

function erasedCore<S, I>(
  mechanics: SimulationMechanics<S, I>,
  codec: SimulationCodec<S>
): Pick<
  RegisteredSimulation,
  'initialize' | 'step' | 'parseInput' | 'codec' | 'result'
> {
  return {
    initialize: (seed) =>
      mechanics.initialize(createSeededRng(seed).fork('initial').random),
    step: (
      state: S,
      inputs: readonly SimulationInput<I>[],
      context: SimulationContext
    ) => mechanics.step(state, inputs, context),
    parseInput: mechanics.parseInput,
    codec: memoizedCodec(codec),
    result: (state: S) => mechanics.result(state),
  };
}

function erasedStateHooks<S, I>(
  mechanics: SimulationMechanics<S, I>
): Pick<RegisteredSimulation, 'phase' | 'checkpointKey' | 'resetInputs'> {
  const { phase, checkpointKey, resetInputs } = mechanics;
  return {
    ...(phase === undefined ? {} : { phase: (state: S) => phase(state) }),
    ...(checkpointKey === undefined
      ? {}
      : { checkpointKey: (state: S) => checkpointKey(state) }),
    ...(resetInputs === undefined
      ? {}
      : { resetInputs: (state: S) => resetInputs(state) }),
  };
}

function erasedBots<S, I>(
  bots: SimulationBotInputs<S, I> | undefined
): Pick<RegisteredSimulation, 'bots'> {
  if (bots === undefined) return {};
  return {
    bots: {
      input: (
        state: S,
        player: GameSide,
        difficulty: BotDifficulty,
        context: SimulationContext
      ) => bots.input(state, player, difficulty, context),
    },
  };
}

function erasedCommands<S>(
  commands: SimulationCommands<S> | undefined
): Pick<RegisteredSimulation, 'commands'> {
  if (commands === undefined) return {};
  return {
    commands: {
      key: (state: S) => commands.key(state),
      rebase: (current: S, changed: S) => commands.rebase(current, changed),
    },
  };
}

function erasedPresentation<S, I>(
  presentation: SimulationPresentation<S, I> | undefined
): Pick<RegisteredSimulation, 'presentation'> {
  if (presentation === undefined) return {};
  const { interpolate, mergeLocal, predict, predictionError } = presentation;
  return {
    presentation: {
      ...(interpolate === undefined
        ? {}
        : {
            interpolate: (previous: S, current: S, fraction: number) =>
              interpolate(previous, current, fraction),
          }),
      ...(mergeLocal === undefined
        ? {}
        : {
            mergeLocal: (state: S, predicted: S, player: GameSide) =>
              mergeLocal(state, predicted, player),
          }),
      ...(predict === undefined
        ? {}
        : {
            predict: (state: S, player: GameSide, input: I, deltaMs: number) =>
              predict(state, player, input, deltaMs),
          }),
      ...(predictionError === undefined
        ? {}
        : {
            predictionError: (
              predicted: S,
              authoritative: S,
              player: GameSide
            ) => predictionError(predicted, authoritative, player),
          }),
    },
  };
}

function erasedExecution<S, I>(features: {
  readonly input?: SimulationInputPolicy;
  readonly rounds?: SimulationRounds<S, I>;
  readonly disconnection?: SimulationDisconnection<S>;
}): Pick<RegisteredSimulation, 'input' | 'rounds' | 'disconnection'> {
  return {
    ...erasedInput(features.input),
    ...erasedRounds(features.rounds),
    ...erasedDisconnection(features.disconnection),
  };
}

function erasedInput(
  input: SimulationInputPolicy | undefined
): Pick<RegisteredSimulation, 'input'> {
  if (input === undefined) return {};
  return { input: Object.freeze({ ...input }) };
}

function erasedRounds<S, I>(
  rounds: SimulationRounds<S, I> | undefined
): Pick<RegisteredSimulation, 'rounds'> {
  if (rounds === undefined) return {};
  return {
    rounds: {
      current: (state: S) => rounds.current(state),
      ofInput: (input: I) => rounds.ofInput(input),
    },
  };
}

function erasedDisconnection<S>(
  disconnection: SimulationDisconnection<S> | undefined
): Pick<RegisteredSimulation, 'disconnection'> {
  if (disconnection === undefined) return {};
  if (disconnection.policy === 'pause')
    return { disconnection: { policy: 'pause' } };
  const { graceMs, retire } = disconnection;
  return {
    disconnection: {
      policy: 'continue',
      graceMs,
      retire: (state: S, side: GameSide) => retire(state, side),
    },
  };
}
