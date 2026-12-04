import type { ReadGameRecord } from '@libs/game-session-harness-ts/harness-game';

const RESULTS: Readonly<Record<string, ReadGameRecord['result']>> = {
  white: 'white',
  black: 'black',
  draw: 'draw',
};

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function fieldOf(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function stringOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function clockChoiceOf(clock: unknown): string | null {
  if (!isRecord(clock)) return null;
  const { daysPerMove, minutes, incrementSeconds } = clock;
  return typeof daysPerMove === 'number' && daysPerMove > 0
    ? `${String(daysPerMove)}d`
    : `${String(minutes)}+${String(incrementSeconds)}`;
}

function participantNamesOf(metadata: unknown): (string | undefined)[] {
  const participants = fieldOf(metadata, 'participants');
  if (!Array.isArray(participants)) return [];
  return participants.map((participant) =>
    stringOf(fieldOf(participant, 'name'))
  );
}

export function readConnectFourRecord(record: string): ReadGameRecord {
  const read: unknown = JSON.parse(record);
  const metadata = fieldOf(read, 'metadata');
  const [first, second] = participantNamesOf(metadata);
  const columns = fieldOf(read, 'columns');
  return {
    firstSide: first ?? null,
    secondSide: second ?? null,
    result: RESULTS[stringOf(fieldOf(metadata, 'outcome')) ?? ''] ?? null,
    clockChoice: clockChoiceOf(fieldOf(metadata, 'timeControl')),
    moves: (Array.isArray(columns) ? columns : []).map(String),
  };
}
