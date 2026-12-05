import { describe, expect, test } from 'bun:test';
import {
  PUZZLE_OPENING_PREVIEW_MS,
  PUZZLE_OPPONENT_UNLOCK_BUFFER_MS,
  PUZZLE_PIECE_MOVE_MS,
  PUZZLE_REPLY_PREVIEW_MS,
  PUZZLE_SOLUTION_STEP_MS,
} from '@libs/game-puzzle-shared-ts/opponent-stage';
import type { OpponentStagerInput } from '@libs/game-puzzle-shared-ts/opponent-stager';
import { createPuzzleOpponentStager as createStager } from '@libs/game-puzzle-shared-ts/opponent-stager';
import { positionAt } from '@libs/game-puzzle-shared-ts/puzzle-setup';
import { lineActions } from '@libs/game-puzzle-shared-ts/step';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { PILE_GAME } from './pile-game';

const createPuzzleOpponentStager = (
  timers: Timers,
  initial: OpponentStagerInput
) => createStager(timers, PILE_GAME, initial);

const MAX_FIRED_TIMERS = 10_000;

function createManualTimers() {
  type Entry = { at: number; cb: () => void; id: number };
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, Entry>();
  const timers: Timers = {
    setTimeout(cb, ms) {
      const id = nextId++;
      pending.set(id, { at: now + ms, cb, id });
      return id;
    },
    clearTimeout(handle) {
      if (typeof handle === 'number') pending.delete(handle);
    },
    setInterval() {
      throw new Error('unused');
    },
    clearInterval() {},
  };
  function nextDue(target: number): Entry | undefined {
    return [...pending.values()]
      .filter((e) => e.at <= target)
      .sort((a, b) => a.at - b.at || a.id - b.id)[0];
  }
  function advance(ms: number) {
    const target = now + ms;
    for (let fired = 0; fired < MAX_FIRED_TIMERS; fired++) {
      const due = nextDue(target);
      if (due === undefined) break;
      pending.delete(due.id);
      now = due.at;
      due.cb();
    }
    if (nextDue(target) !== undefined)
      throw new Error('manual timers did not settle');
    now = target;
  }
  return { timers, advance, pendingCount: () => pending.size };
}

const START = 'pile:9:black';
const MOVES = 'take1 take2 take1 take2';
const reachedAt = (solveIdx: number): string => {
  const position = positionAt(PILE_GAME, START, lineActions(MOVES), solveIdx);
  if (position === null) throw new Error(`no position at ${solveIdx}`);
  return position;
};

function input(over: Partial<OpponentStagerInput>): OpponentStagerInput {
  return {
    puzzleId: 'finished',
    startPosition: START,
    moves: MOVES,
    displayPosition: reachedAt(1),
    solveIdx: 1,
    furthestSolveIdx: 1,
    status: 'solving',
    ...over,
  };
}

describe('createPuzzleOpponentStager', () => {
  test('busy status shows displayPosition and never locks', () => {
    const { timers } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    stager.update(input({ status: 'loading', displayPosition: null }));
    expect(stager.getSnapshot()).toEqual({
      boardPosition: null,
      opponentAnimating: false,
    });
  });
});

describe('createPuzzleOpponentStager opening', () => {
  test('opening: holds startPosition, slides to displayPosition, then unlocks', () => {
    const { timers, advance } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    const seen: string[] = [];
    stager.subscribe(() => {
      const s = stager.getSnapshot();
      seen.push(
        `${s.boardPosition === START ? 'start' : 'display'}:${s.opponentAnimating}`
      );
    });

    stager.update(input({}));
    expect(stager.getSnapshot()).toEqual({
      boardPosition: START,
      opponentAnimating: true,
    });

    advance(PUZZLE_OPENING_PREVIEW_MS);
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(1),
      opponentAnimating: true,
    });

    advance(PUZZLE_PIECE_MOVE_MS + PUZZLE_OPPONENT_UNLOCK_BUFFER_MS);
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(1),
      opponentAnimating: false,
    });
    expect(seen).toEqual(['start:true', 'display:true', 'display:false']);
  });
});

describe('createPuzzleOpponentStager reply', () => {
  test('canned reply animates from the human-move FEN', () => {
    const { timers, advance } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    stager.update(input({}));
    advance(10_000);

    stager.update(
      input({ displayPosition: reachedAt(3), solveIdx: 3, furthestSolveIdx: 3 })
    );
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(2),
      opponentAnimating: true,
    });
    advance(
      PUZZLE_REPLY_PREVIEW_MS +
        PUZZLE_PIECE_MOVE_MS +
        PUZZLE_OPPONENT_UNLOCK_BUFFER_MS
    );
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(3),
      opponentAnimating: false,
    });
  });

  test('the spec timings are what the board waits', () => {
    expect(PUZZLE_OPENING_PREVIEW_MS).toBeGreaterThanOrEqual(400);
    expect(PUZZLE_OPENING_PREVIEW_MS).toBeLessThanOrEqual(600);
    expect(PUZZLE_REPLY_PREVIEW_MS).toBeGreaterThanOrEqual(300);
    expect(PUZZLE_REPLY_PREVIEW_MS).toBeLessThanOrEqual(500);
  });
});

describe('createPuzzleOpponentStager input lock', () => {
  test('input stays locked for the whole opening hold and slide', () => {
    const { timers, advance } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    stager.update(input({}));
    for (const step of [100, 100, 100, 100, 99]) {
      advance(step);
      expect(stager.getSnapshot().opponentAnimating).toBe(true);
    }
    advance(1 + PUZZLE_PIECE_MOVE_MS + PUZZLE_OPPONENT_UNLOCK_BUFFER_MS);
    expect(stager.getSnapshot().opponentAnimating).toBe(false);
  });
});

describe('createPuzzleOpponentStager solution', () => {
  test('a shown solution plays the rest of the line ply by ply', () => {
    const { timers, advance } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    stager.update(input({}));
    advance(10_000);

    stager.update(
      input({
        displayPosition: reachedAt(4),
        solveIdx: 4,
        furthestSolveIdx: 4,
        status: 'revealed',
      })
    );
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(1),
      opponentAnimating: true,
    });
    advance(PUZZLE_SOLUTION_STEP_MS);
    expect(stager.getSnapshot().boardPosition).toBe(reachedAt(2));
    advance(PUZZLE_SOLUTION_STEP_MS);
    expect(stager.getSnapshot().boardPosition).toBe(reachedAt(3));
    advance(PUZZLE_SOLUTION_STEP_MS);
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(4),
      opponentAnimating: true,
    });
    advance(PUZZLE_PIECE_MOVE_MS + PUZZLE_OPPONENT_UNLOCK_BUFFER_MS);
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(4),
      opponentAnimating: false,
    });
  });
});

describe('createPuzzleOpponentStager seek', () => {
  test('seek / scrub snaps without animating', () => {
    const { timers, advance } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    stager.update(
      input({ displayPosition: reachedAt(3), solveIdx: 3, furthestSolveIdx: 3 })
    );
    advance(10_000);
    stager.update(
      input({ displayPosition: reachedAt(1), solveIdx: 1, furthestSolveIdx: 3 })
    );
    expect(stager.getSnapshot()).toEqual({
      boardPosition: reachedAt(1),
      opponentAnimating: false,
    });
  });
});

describe('createPuzzleOpponentStager cancellation', () => {
  test('a new input mid-animation cancels pending timers', () => {
    const { timers, advance, pendingCount } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    stager.update(input({}));
    expect(pendingCount()).toBe(2);
    stager.update(input({ status: 'loading', displayPosition: null }));
    expect(pendingCount()).toBe(0);
    advance(10_000);
    expect(stager.getSnapshot().opponentAnimating).toBe(false);
  });

  test('equal inputs are idempotent; dispose clears timers', () => {
    const { timers, pendingCount } = createManualTimers();
    const stager = createPuzzleOpponentStager(
      timers,
      input({ status: 'loading', displayPosition: null })
    );
    stager.update(input({}));
    const snap = stager.getSnapshot();
    stager.update(input({}));
    expect(stager.getSnapshot()).toBe(snap);
    stager.dispose();
    expect(pendingCount()).toBe(0);
  });
});

// regression: next-puzzle-opening-repeats-preview
test('a different puzzle starts its setup slide immediately and locks input until it lands', () => {
  const { timers, advance } = createManualTimers();
  const stager = createPuzzleOpponentStager(timers, input({}));
  stager.update(input({ status: 'skipped' }));
  stager.update(
    input({
      status: 'loading',
      displayPosition: null,
      solveIdx: 0,
      furthestSolveIdx: 0,
    })
  );
  stager.update(input({ puzzleId: 'next' }));
  expect(stager.getSnapshot()).toEqual({
    boardPosition: START,
    opponentAnimating: true,
  });
  advance(0);
  expect(stager.getSnapshot()).toEqual({
    boardPosition: reachedAt(1),
    opponentAnimating: true,
  });
  advance(PUZZLE_PIECE_MOVE_MS + PUZZLE_OPPONENT_UNLOCK_BUFFER_MS);
  expect(stager.getSnapshot()).toEqual({
    boardPosition: reachedAt(1),
    opponentAnimating: false,
  });
});
