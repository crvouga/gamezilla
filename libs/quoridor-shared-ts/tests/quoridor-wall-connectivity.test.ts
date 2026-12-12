import { expect, test } from 'bun:test';
import {
  legalQuoridorActions,
  playQuoridor,
  type Quoridor,
  type QuoridorMode,
  quoridorDistance,
  quoridorWall,
  replayQuoridor,
} from '@libs/quoridor-shared-ts/quoridor';
import { present } from '@pkgs/assert-root-shared-ts/present';

type Fixture = {
  readonly mode: QuoridorMode;
  readonly actions: readonly string[];
};

const FIXTURES: readonly Fixture[] = [
  { mode: 'classic', actions: [] },
  { mode: 'classic', actions: ['d1h'] },
  { mode: 'classic', actions: ['d1h', 'c1v'] },
  { mode: 'classic', actions: ['d8h', 'c8v'] },
  { mode: 'classic', actions: ['e2', 'd9', 'e3', 'd8'] },
  { mode: 'hill', actions: [] },
  { mode: 'hill', actions: ['d4h'] },
  { mode: 'hill', actions: ['d4h', 'e5h', 'd5v'] },
  { mode: 'hill', actions: ['a4h', 'b4v'] },
  { mode: 'hill', actions: ['h4h', 'g4v'] },
  { mode: 'hill', actions: ['e2', 'a4', 'e8', 'i4'] },
];

function checkFinitePaths(game: Quoridor, action: string): void {
  for (let player = 0; player < game.pawns.length; player++)
    if (!Number.isFinite(quoridorDistance(game, player)))
      throw new Error(
        `${game.mode}: pawn ${player} has no finite path after ${action}`
      );
}

function checkLegalWalls(
  game: Quoridor,
  actionsOf: typeof legalQuoridorActions = legalQuoridorActions
): number {
  checkFinitePaths(game, 'fixture replay');
  let checked = 0;
  for (const action of actionsOf(game)) {
    if (quoridorWall(action) === null) continue;
    const advertisedWall = { ...game, walls: [...game.walls, action] };
    checkFinitePaths(advertisedWall, action);
    const next = present(
      playQuoridor(game, action),
      `playQuoridor accepted wall ${action}`
    );
    checkFinitePaths(next, action);
    checked++;
  }
  return checked;
}

test('every legal wall preserves every pawn route on 11 replayed fixtures', () => {
  expect(FIXTURES).toHaveLength(11);
  for (const { mode, actions } of FIXTURES) {
    const game = replayQuoridor(mode, actions);
    expect(game.winner).toBeNull();
    const checked = checkLegalWalls(game);
    expect(checked).toBeGreaterThan(0);
    expect(checked).toBeLessThanOrEqual(128);
  }
});

type MutantFixture = Fixture & {
  readonly extraWall: string;
  readonly trappedPlayer: number;
};

const MUTANTS: readonly MutantFixture[] = [
  {
    mode: 'classic',
    actions: ['d1h', 'c1v'],
    extraWall: 'e1v',
    trappedPlayer: 0,
  },
  {
    mode: 'classic',
    actions: ['d8h', 'c8v'],
    extraWall: 'e8v',
    trappedPlayer: 1,
  },
  {
    mode: 'hill',
    actions: ['a4h', 'b4v'],
    extraWall: 'a5h',
    trappedPlayer: 1,
  },
];

for (const { mode, actions, extraWall, trappedPlayer } of MUTANTS)
  test(`${mode} checker rejects an extra wall trapping pawn ${trappedPlayer}`, () => {
    const game = replayQuoridor(mode, actions);
    const legal = legalQuoridorActions(game);
    expect(legal).not.toContain(extraWall);
    expect(playQuoridor(game, extraWall)).toBeNull();
    expect(checkLegalWalls(game)).toBeGreaterThan(0);
    const mutant = (position: Quoridor): readonly string[] => [
      ...legalQuoridorActions(position),
      extraWall,
    ];
    expect(mutant(game)).toEqual([...legal, extraWall]);
    expect(() => checkLegalWalls(game, mutant)).toThrow(
      `${mode}: pawn ${trappedPlayer} has no finite path after ${extraWall}`
    );
  });
