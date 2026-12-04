import type { ReadGameRecord } from '@libs/game-session-harness-ts/harness-game';
import { isJsonRecord } from './battleship-json-records';

type Clock = {
  readonly minutes: number;
  readonly incrementSeconds: number;
  readonly daysPerMove: number;
};

const RESULTS: Readonly<Partial<Record<string, ReadGameRecord['result']>>> = {
  white: 'white',
  black: 'black',
  draw: 'draw',
};

function isClock(value: unknown): value is Clock {
  if (!isJsonRecord(value)) return false;
  const { minutes, incrementSeconds, daysPerMove } = value;
  return (
    typeof minutes === 'number' &&
    typeof incrementSeconds === 'number' &&
    typeof daysPerMove === 'number'
  );
}

function clockChoiceOf(clock: unknown): string | null {
  if (!isClock(clock)) return null;
  return clock.daysPerMove > 0
    ? `${String(clock.daysPerMove)}d`
    : `${String(clock.minutes)}+${String(clock.incrementSeconds)}`;
}

function sideNameOf(participant: unknown): string | null {
  if (!isJsonRecord(participant)) return null;
  const { name } = participant;
  return typeof name === 'string' ? name : null;
}

function textsOf(value: unknown): readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
    ? value
    : [];
}

export function readBattleshipRecord(record: string): ReadGameRecord {
  const read: unknown = JSON.parse(record);
  const body: Record<string, unknown> = isJsonRecord(read) ? read : {};
  const { metadata: rawMetadata, shots } = body;
  const metadata: Record<string, unknown> = isJsonRecord(rawMetadata)
    ? rawMetadata
    : {};
  const { participants, outcome: rawOutcome, timeControl } = metadata;
  const [first, second] = Array.isArray(participants) ? participants : [];
  const outcome = typeof rawOutcome === 'string' ? rawOutcome : '';
  return {
    firstSide: sideNameOf(first),
    secondSide: sideNameOf(second),
    result: RESULTS[outcome] ?? null,
    clockChoice: clockChoiceOf(timeControl),
    moves: textsOf(shots),
  };
}
