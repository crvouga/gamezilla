import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { defineSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';

type Race = {
  readonly distance: number;
  readonly luck: number;
  readonly inputs: readonly string[];
};
const initial = (): Race => ({ distance: 0, luck: 0, inputs: [] });
const encode = (state: Race) => `race-live:${JSON.stringify(state)}`;
function isRace(value: unknown): value is Race {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'distance' in value &&
    Number.isFinite(value.distance) &&
    'luck' in value &&
    Number.isFinite(value.luck) &&
    'inputs' in value &&
    Array.isArray(value.inputs) &&
    value.inputs.every((input) => typeof input === 'string')
  );
}
function decode(position: string): Race | null {
  if (!position.startsWith('race-live:')) return null;
  try {
    const value: unknown = JSON.parse(position.slice(10));
    return isRace(value) ? value : null;
  } catch {
    return null;
  }
}

export const raceGame = defineGame({
  rules: {
    id: 'counting-race',
    initial: () => encode(initial()),
    recognizes: (position) => decode(position) !== null,
  },
  simulation: defineSimulation<Race, number>(
    {
      initialize: initial,
      step: (state, inputs, context) => ({
        distance: state.distance + context.deltaMs,
        luck: state.luck + context.random(),
        inputs: [
          ...state.inputs,
          ...inputs.map(
            (input) =>
              `${context.tick}:${input.playerId}:${input.sequence}:${input.value}`
          ),
        ],
      }),
      parseInput: (value) =>
        typeof value === 'number' &&
        Number.isSafeInteger(value) &&
        value >= 0 &&
        value < 100
          ? value
          : null,
      result: (state) =>
        state.distance >= 1000
          ? { winner: 'white', reason: 'finish line' }
          : null,
    },
    { encode, decode },
    {
      tickRate: 60,
      snapshotRate: 20,
      maxCatchUpTicks: 8,
      maxQueuedInputs: 64,
      maxInputLeadTicks: 30,
    },
    {
      bots: {
        input: (_state, _player, _difficulty, context) =>
          Math.floor(context.random() * 10),
      },
    }
  ),
  capabilities: {
    'vs-human': { localPlayers: true },
    'vs-bot': { bots: { difficulties: [] } },
  },
});
