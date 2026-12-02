import type { Random } from '@pkgs/uuid-shared-ts/create-id';

export type SimulationContext = {
  readonly tick: number;
  readonly deltaMs: number;
  readonly elapsedMs: number;
  readonly random: Random;
};

export type SimulationInput<I> = {
  readonly playerId: string;
  readonly sequence: number;
  readonly tick: number;
  readonly value: I;
};

export type SimulationStep<S, I> = (
  state: S,
  inputs: readonly SimulationInput<I>[],
  context: SimulationContext
) => S;

// `encode` is a method so a codec over a concrete state is assignable to its
// erased form (see game-simulation.ts).
export type SimulationCodec<S> = {
  encode(state: S): string;
  readonly decode: (encoded: string) => S | null;
};

export type SimulationBots<S, I> = {
  readonly input: (state: S, playerId: string, context: SimulationContext) => I;
};

export type SimulationInterpolation<S> = (
  previous: S,
  current: S,
  fraction: number
) => S;

export type SimulationOptions = {
  readonly tickRate: number;
  readonly maxCatchUpTicks: number;
  readonly maxQueuedInputs: number;
  readonly maxInputLeadTicks: number;
  readonly seed: string;
};

export type SimulationSnapshot<S> = {
  readonly tick: number;
  readonly state: S;
  readonly acknowledged: Readonly<Record<string, number>>;
};

export type SimulationInputResult =
  | { readonly accepted: true }
  | {
      readonly accepted: false;
      readonly reason: 'invalid' | 'late' | 'future' | 'duplicate' | 'full';
    };

export function simulationInteger(value: number, minimum: number): boolean {
  return Number.isSafeInteger(value) && value >= minimum;
}

export function assertSimulationOptions(options: SimulationOptions): void {
  for (const key of [
    'tickRate',
    'maxCatchUpTicks',
    'maxQueuedInputs',
    'maxInputLeadTicks',
  ] as const)
    if (!simulationInteger(options[key], 1))
      throw new Error(`simulation ${key} must be a positive safe integer`);
  if (options.tickRate > 1000)
    throw new Error('simulation tickRate must not exceed 1000');
}
