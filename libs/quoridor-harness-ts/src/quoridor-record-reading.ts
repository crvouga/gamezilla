import type { ReadGameRecord } from '@libs/game-session-harness-ts/harness-game';
import { isObjectRecord } from './quoridor-json-shape';

type Participant = { readonly name: string };
type Clock = {
  readonly minutes: number;
  readonly incrementSeconds: number;
  readonly daysPerMove: number;
};
type QuoridorRecord = {
  readonly metadata: {
    readonly participants: readonly Participant[];
    readonly outcome: ReadGameRecord['result'];
    readonly timeControl: Clock | null;
  };
  readonly actions: readonly string[];
};

const OUTCOMES: readonly ReadGameRecord['result'][] = [
  null,
  'white',
  'black',
  'red',
  'blue',
  'draw',
];

function isOutcome(value: unknown): value is ReadGameRecord['result'] {
  return OUTCOMES.some((outcome) => outcome === value);
}

function isParticipant(value: unknown): value is Participant {
  if (!isObjectRecord(value)) return false;
  const { name } = value;
  return typeof name === 'string';
}

function isClock(value: unknown): value is Clock {
  if (!isObjectRecord(value)) return false;
  const { minutes, incrementSeconds, daysPerMove } = value;
  return (
    typeof minutes === 'number' &&
    typeof incrementSeconds === 'number' &&
    typeof daysPerMove === 'number'
  );
}

function isQuoridorRecord(value: unknown): value is QuoridorRecord {
  if (!isObjectRecord(value)) return false;
  const { metadata, actions } = value;
  if (!isObjectRecord(metadata)) return false;
  const { participants, outcome, timeControl } = metadata;
  return (
    Array.isArray(participants) &&
    participants.every(isParticipant) &&
    isOutcome(outcome) &&
    (timeControl === null || isClock(timeControl)) &&
    Array.isArray(actions) &&
    actions.every((action) => typeof action === 'string')
  );
}

export function readQuoridorRecord(record: string): ReadGameRecord {
  const read: unknown = JSON.parse(record);
  if (!isQuoridorRecord(read))
    throw new Error('The Quoridor game record is malformed');
  const clock = read.metadata.timeControl;
  return {
    firstSide: read.metadata.participants[0]?.name ?? null,
    secondSide: read.metadata.participants[1]?.name ?? null,
    participants: read.metadata.participants.map(
      (participant) => participant.name
    ),
    result: read.metadata.outcome,
    clockChoice:
      clock === null
        ? null
        : clock.daysPerMove > 0
          ? `${clock.daysPerMove}d`
          : `${clock.minutes}+${clock.incrementSeconds}`,
    moves: read.actions,
  };
}
