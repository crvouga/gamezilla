import { expect, test } from 'bun:test';
import { createChessModule } from '@libs/chess-puzzle-harness-ts/chess-module';
import { HARNESS_CHESS_FIXTURES_DIR } from '@libs/chess-puzzle-harness-ts/chess-puzzles';
import type {
  HandleResult,
  RoomCommand,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

type RecordedStep = {
  readonly identity: string;
  readonly command: RoomCommand;
  readonly result: HandleResult;
  readonly state: RoomState;
};

type Recording = {
  readonly initial: RoomState;
  readonly log: readonly RecordedStep[];
};

function hasField<K extends string>(
  value: unknown,
  key: K
): value is Record<K, unknown> {
  return typeof value === 'object' && value !== null && key in value;
}

function isRecordedStep(value: unknown): value is RecordedStep {
  return (
    hasField(value, 'identity') &&
    typeof value.identity === 'string' &&
    hasField(value, 'command') &&
    hasField(value.command, 'payload') &&
    hasField(value.command.payload, 'type') &&
    typeof value.command.payload.type === 'string' &&
    hasField(value, 'result') &&
    hasField(value, 'state')
  );
}

function isRecording(value: unknown): value is Recording {
  return (
    hasField(value, 'initial') &&
    typeof value.initial === 'object' &&
    value.initial !== null &&
    hasField(value, 'log') &&
    Array.isArray(value.log) &&
    value.log.every(isRecordedStep)
  );
}

function parseRecording(value: unknown): Recording {
  if (!isRecording(value)) {
    throw new Error('puzzle-session-log.json is not a recorded room session');
  }
  return value;
}

const recording = parseRecording(
  await Bun.file(
    `${HARNESS_CHESS_FIXTURES_DIR}/rooms/puzzle-session-log.json`
  ).json()
);

function puzzleSlice(state: RoomState): RoomState {
  return Object.fromEntries(
    Object.entries(state)
      .filter(([key]) => key.startsWith('chess.puzzle.'))
      .sort(([a], [b]) => (a < b ? -1 : 1))
  );
}

test('the recording covers every puzzle command the session answers', () => {
  const names = new Set(
    recording.log.map((step) => String(step.command.payload.type))
  );
  expect([...names].sort()).toEqual(
    [
      'clear',
      'clear-recommendation',
      'reclaim',
      'recommend-move',
      'request-hint',
      'reset',
      'reveal-solution',
      'seek',
      'show-solution',
      'skip',
      'start',
      'step-back',
      'step-forward',
      'submit-move',
    ].map((name) => `chess-puzzle-play-cmd/${name}`)
  );
});

test('a chess puzzle room recorded before puzzles were a capability replays unchanged', () => {
  const room = createChessModule(() => 0);
  let state = room.commands.initialState();
  expect(puzzleSlice(state)).toEqual(recording.initial);
  for (const [index, step] of recording.log.entries()) {
    const result = room.commands.handleCommand(
      state,
      step.command,
      step.identity
    );
    expect({ step: index + 1, result }).toEqual({
      step: index + 1,
      result: step.result,
    });
    if (result.ok)
      for (const event of result.events)
        state = room.commands.applyEvent(state, event);
    expect({ step: index + 1, state: puzzleSlice(state) }).toEqual({
      step: index + 1,
      state: step.state,
    });
  }
});
