import {
  LIGHT_CYCLES_SEATS,
  lightCyclesConfig,
} from '@libs/light-cycles-shared-ts/light-cycles-config';
import { lightCyclesPositionCodec } from '@libs/light-cycles-shared-ts/light-cycles-position';
import {
  initialLightCyclesState,
  type LightCyclesState,
} from '@libs/light-cycles-shared-ts/light-cycles-state';
import { playFrom, runningLightCycles } from './light-cycles-fixture';

export type StatePair = readonly [LightCyclesState, LightCyclesState];

export const config = lightCyclesConfig();
export const codec = lightCyclesPositionCodec(2);
export const running = runningLightCycles(config, LIGHT_CYCLES_SEATS[2]);

const idleTicks = (count: number) => Array.from({ length: count }, () => []);

export function stateAt(
  states: readonly LightCyclesState[],
  index: number
): LightCyclesState {
  const state = states.at(index);
  if (state === undefined) throw new Error(`no state at tick ${index}`);
  return state;
}

export function pairAt(
  states: readonly LightCyclesState[],
  index: number
): StatePair {
  return [stateAt(states, index - 1), stateAt(states, index)];
}

export function firstPairWhere(
  states: readonly LightCyclesState[],
  reached: (state: LightCyclesState) => boolean
): StatePair {
  const index = states.findIndex(reached);
  if (index < 1) throw new Error('the scenario never reaches that state');
  return pairAt(states, index);
}

export const turning = playFrom(config, running, [
  [{ seat: 'white', heading: 'up' }],
  ...idleTicks(2),
]);
export const straight = playFrom(config, running, idleTicks(3));
export const intoWall = playFrom(config, running, [
  [{ seat: 'white', heading: 'up' }],
  ...idleTicks(60),
]);
export const bothIntoWalls = playFrom(config, running, idleTicks(120));
export const countdown = playFrom(
  config,
  initialLightCyclesState(config, LIGHT_CYCLES_SEATS[2]),
  idleTicks(config.countdownTicks)
);
export const nextRound = playFrom(
  config,
  stateAt(intoWall, -1),
  idleTicks(config.roundOverTicks + 1)
);
