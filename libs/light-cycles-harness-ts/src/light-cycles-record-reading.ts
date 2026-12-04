import type { ReadGameRecord } from '@libs/game-session-harness-ts/harness-game';
import {
  GAME_SIDES,
  type GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';

const MODES = ['light-cycles', 'light-cycles-3', 'light-cycles-4'];

function isGameSide(value: unknown): value is GameSide {
  return GAME_SIDES.some((side) => side === value);
}

function fieldOf(record: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(record, key)?.value;
}

function nameOf(person: unknown): string {
  return person !== null &&
    typeof person === 'object' &&
    'name' in person &&
    typeof person.name === 'string'
    ? person.name
    : '';
}

function resultOf(outcome: unknown): ReadGameRecord['result'] {
  if (outcome === 'draw' || isGameSide(outcome)) return outcome;
  return null;
}

export function readLightCyclesRecord(
  record: string
): Omit<ReadGameRecord, 'moves'> {
  const value: unknown = JSON.parse(record);
  if (
    value === null ||
    typeof value !== 'object' ||
    !('game' in value) ||
    !MODES.includes(String(fieldOf(value, 'game')))
  )
    throw new Error('not a Light Cycles game record');
  const participants = fieldOf(value, 'participants');
  const names = Array.isArray(participants) ? participants.map(nameOf) : [];
  return {
    firstSide: names[0] ?? null,
    secondSide: names[1] ?? null,
    participants: names,
    result: resultOf(fieldOf(value, 'outcome')),
    clockChoice: null,
  };
}
