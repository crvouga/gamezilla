import { GAME_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import { isGameSession } from './game-session-json';
import type { GameSessionProbe } from './game-session-probe';
import type { JsonCheck } from './json-shape';
import {
  isBoolean,
  isNumber,
  isString,
  listOf,
  nullable,
  recordOf,
  shapeOf,
} from './json-shape';

const isGameSide: JsonCheck = (value) =>
  GAME_SIDES.some((side) => side === value);

const probeShape: JsonCheck = shapeOf({
  current: nullable(isGameSession),
  history: listOf(isGameSession),
  myId: isString,
  members: listOf(isString),
  mySide: nullable(isGameSide),
  waiting: isBoolean,
  privateSetup: nullable(
    shapeOf({ arranged: isString, own: nullable(isString) })
  ),
  ownHand: nullable(isString),
  ownCommitment: nullable(isString),
  away: recordOf(isNumber),
  error: isString,
  connected: isBoolean,
  settled: isNumber,
  displayFen: isString,
  reviewPly: isNumber,
  live: isBoolean,
  gates: recordOf(isBoolean),
  receipt: shapeOf({
    request: isString,
    reason: isString,
    pending: isBoolean,
  }),
});

export function isGameSessionProbe(value: unknown): value is GameSessionProbe {
  return probeShape(value);
}
