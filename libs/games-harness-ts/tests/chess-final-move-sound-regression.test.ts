import { expect, test } from 'bun:test';
import { CHESS_HARNESS_GAME } from '@libs/chess-root-harness-ts/chess-harness-game';
import {
  acceptedMoves,
  move,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import { readGameSoundsHeard } from '@libs/game-session-harness-ts/game-cues-heard';
import { establishGameSession } from '@libs/game-session-harness-ts/game-session-lineup';
import { makeGameSessionMove } from '@libs/game-session-harness-ts/game-session-moves';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { configureSounds } from '@libs/harness-ts/sounds-preference';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { openConformanceHarness } from './conformance-world';
import { pairedAt } from './steps/matched-game';

const VICTORY = CHESS_HARNESS_GAME.fixtures.firstSideVictory;
const WINNING_MOVE = VICTORY.at(-1) ?? '';
const SETTLE_MS = 3_000;
const TEST_TIMEOUT_MS = 240_000;

const CHESS_RUN = {
  packageName: '@libs/games-harness-ts',
  featureUri: 'chess-final-move-sound-regression',
  featureName: 'The move that ends a chess game is heard',
  scenarioName: 'chess',
  scenarioLine: 0,
  tags: [],
  testId: 'chess-final-move-sound-regression',
  variant: { id: CHESS_HARNESS_GAME.shared.id, label: 'chess' },
} as const;

const WINNING_PLY_SOUNDS = ['move', 'move', 'win'];
const LOSING_PLY_SOUNDS = ['lose', 'move', 'move'];

function heardBy(s: OpenHarness, actor: string): Promise<readonly string[]> {
  return s.read((world) =>
    readGameSoundsHeard(world, actor, CHESS_HARNESS_GAME)
  );
}

async function heardSince(
  s: OpenHarness,
  actor: string,
  count: number
): Promise<readonly string[]> {
  await s.advanceTime(SETTLE_MS);
  return (await heardBy(s, actor)).slice(count).toSorted();
}

// regression: chess-final-move-unheard-in-hosted-game
test(
  'the matched move that mates is heard by both people, with the game ending in one result sound',
  async () => {
    await using s = await openConformanceHarness();
    const world: HarnessWorld = {
      s,
      ctx: CHESS_RUN,
      memo: new Map(),
      calls: [],
    };
    await s.apply(configureSounds, 'alice', true);
    await s.apply(configureSounds, 'bob', true);
    await pairedAt(world, 'alice', 'bob');
    await acceptedMoves(world, VICTORY.slice(0, -1));
    const aliceBefore = (await heardBy(s, 'alice')).length;
    const bobBefore = (await heardBy(s, 'bob')).length;
    await move(world, 'alice', WINNING_MOVE);
    expect(await heardSince(s, 'alice', aliceBefore)).toEqual(
      WINNING_PLY_SOUNDS
    );
    expect(await heardSince(s, 'bob', bobBefore)).toEqual(
      LOSING_PLY_SOUNDS.toSorted()
    );
  },
  TEST_TIMEOUT_MS
);

// regression: chess-final-move-unheard-in-hosted-game
test(
  'the game session move that mates is heard, with the game ending in one result sound',
  async () => {
    await using s = await openConformanceHarness();
    await s.apply(configureSounds, 'alice', true);
    await s.apply(establishGameSession, CHESS_HARNESS_GAME.shared.id, {
      moves: VICTORY.slice(0, -1),
    });
    const before = (await heardBy(s, 'alice')).length;
    await s.apply(
      makeGameSessionMove,
      'alice',
      CHESS_HARNESS_GAME.shared.id,
      WINNING_MOVE
    );
    expect(await heardSince(s, 'alice', before)).toEqual(WINNING_PLY_SOUNDS);
  },
  TEST_TIMEOUT_MS
);
