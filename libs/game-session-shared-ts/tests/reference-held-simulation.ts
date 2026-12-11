import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { defineSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import { continuousRaceGame } from './reference-continuous-game';
import { simulationOptions } from './reference-simulation';

type HeldState = { readonly held: number; readonly distance: number };
export const heldCodec = {
  encode: (state: HeldState) => `held:${state.held}:${state.distance}`,
  decode: (value: string): HeldState | null => {
    const [prefix, held, distance] = value.split(':');
    return prefix === 'held' &&
      Number.isFinite(Number(held)) &&
      Number.isFinite(Number(distance))
      ? { held: Number(held), distance: Number(distance) }
      : null;
  },
};
const initial = (): HeldState => ({ held: 0, distance: 0 });
export const heldGame = defineGame({
  rules: {
    id: 'counting-race',
    initial: () => heldCodec.encode(initial()),
    recognizes: (value) => heldCodec.decode(value) !== null,
  },
  simulation: defineSimulation(
    {
      initialize: initial,
      parseInput: (value) =>
        typeof value === 'number' && Number.isFinite(value) ? value : null,
      step: (state, inputs) => {
        const held = inputs.at(-1)?.value ?? state.held;
        return { held, distance: state.distance + held };
      },
      resetInputs: (state) => ({ ...state, held: 0 }),
      result: () => null,
    },
    heldCodec,
    { ...simulationOptions, snapshotRate: 20 }
  ),
  capabilities: {
    history: continuousRaceGame.capabilities.history,
    'vs-human': { localPlayers: true },
    matchmaking: continuousRaceGame.capabilities.matchmaking,
  },
});
