import type { PuzzleGame } from '@libs/game-puzzle-shared-ts/puzzle-setup';
import {
  type PuzzleRecord,
  type PuzzlesCapability,
  puzzleLineLayout,
} from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { GameRules, GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export function extraPuzzleRating(index: number): number {
  return 1300 + (index % 21) * 20;
}

export type PuzzleFixtureMove = {
  readonly at: number;
  readonly action: string;
};

export type PuzzleFixture = {
  readonly record: PuzzleRecord;
  readonly solverSide: GameSide;
  readonly solution: readonly string[];
  readonly labels: readonly string[];
  readonly wrongMove: PuzzleFixtureMove;
  readonly refusedMove: PuzzleFixtureMove;
  readonly opponentMove?: PuzzleFixtureMove;
  readonly wonAnotherWay?: PuzzleFixtureMove;
  readonly transposition?: PuzzleFixtureMove;
};

export type KnownPuzzles = readonly [PuzzleFixture, ...PuzzleFixture[]];

type Fail = (problem: string) => void;

export function solverMovesOf(
  line: readonly string[],
  puzzles: Pick<PuzzlesCapability, 'lineMode'>
): readonly string[] {
  const layout = puzzleLineLayout(puzzles);
  return line.filter(
    (_action, index) =>
      index >= layout.start && (index - layout.start) % layout.solverStep === 0
  );
}

export function fixtureMovesOf(
  fixture: PuzzleFixture
): readonly (readonly [string, PuzzleFixtureMove])[] {
  const moves: (readonly [string, PuzzleFixtureMove | undefined])[] = [
    ['wrong move', fixture.wrongMove],
    ['refused move', fixture.refusedMove],
    ["opponent's move", fixture.opponentMove],
    ['win another way', fixture.wonAnotherWay],
    ['transposition', fixture.transposition],
  ];
  return moves.flatMap(([name, move]) =>
    move === undefined ? [] : [[name, move] as const]
  );
}

function assertNamed(
  game: PuzzleGame,
  fixture: PuzzleFixture,
  fail: Fail
): void {
  const { id } = fixture.record;
  const { namespace } = game.puzzles;
  const named =
    namespace === ''
      ? id !== '' && !id.includes('/')
      : id.startsWith(namespace) && id.length > namespace.length;
  if (!named)
    fail(`the known puzzle ${id} is not in the namespace "${namespace}"`);
}

function assertSolverLine(
  game: PuzzleGame,
  fixture: PuzzleFixture,
  fail: Fail
): void {
  const { id, line } = fixture.record;
  const layout = puzzleLineLayout(game.puzzles);
  if (line.length <= layout.start)
    fail(
      `the known puzzle ${id} has no solver move${layout.start === 1 ? ' after its setup move' : ''}`
    );
  if (
    JSON.stringify(fixture.solution) !==
    JSON.stringify(solverMovesOf(line, game.puzzles))
  )
    fail(`the known puzzle ${id}'s solution is not its line's solver moves`);
  if (fixture.labels.length !== line.length)
    fail(
      `the known puzzle ${id} names ${fixture.labels.length} of its ${line.length} line moves`
    );
}

function assertOpponentMove(
  game: PuzzleGame,
  fixture: PuzzleFixture,
  fail: Fail
): void {
  const { id } = fixture.record;
  const layout = puzzleLineLayout(game.puzzles);
  if (layout.solverStep === 2 && fixture.opponentMove === undefined)
    fail(`the known puzzle ${id} has no opponent move`);
  if (layout.solverStep === 1 && fixture.opponentMove !== undefined)
    fail(`the known puzzle ${id} has an opponent move without an opponent`);
}

function assertMoveSlots(
  game: PuzzleGame,
  fixture: PuzzleFixture,
  fail: Fail
): void {
  const { id, line } = fixture.record;
  const layout = puzzleLineLayout(game.puzzles);
  for (const [name, move] of fixtureMovesOf(fixture))
    if (
      move.at < layout.start ||
      (move.at - layout.start) % layout.solverStep !== 0 ||
      move.at >= line.length
    )
      fail(
        `the known puzzle ${id}'s ${name} is not at a solver move of its line`
      );
}

function assertShape(
  game: PuzzleGame,
  fixture: PuzzleFixture,
  fail: Fail
): void {
  assertNamed(game, fixture, fail);
  assertSolverLine(game, fixture, fail);
  assertOpponentMove(game, fixture, fail);
  assertMoveSlots(game, fixture, fail);
}

function assertLine(
  game: PuzzleGame,
  fixture: PuzzleFixture,
  fail: Fail
): readonly string[] {
  const { id, line, position } = fixture.record;
  if (!game.rules.recognizes(position))
    fail(`the known puzzle ${id}'s position is not one of the game's`);
  const positions = [position];
  for (const [index, action] of line.entries()) {
    const played = game.rules.play(positions[index] ?? '', action, '', []);
    if (played === null) {
      fail(`the known puzzle ${id}'s line move ${action} is refused`);
      return positions;
    }
    if (played.label !== fixture.labels[index])
      fail(
        `the known puzzle ${id}'s line move ${action} is written ${played.label}, not ${String(fixture.labels[index])}`
      );
    if (index === 0 && played.turn !== fixture.solverSide)
      fail(
        `the known puzzle ${id}'s setup move gives ${played.turn} the turn, not ${fixture.solverSide}`
      );
    if (index < line.length - 1 && played.winner !== null)
      fail(`the known puzzle ${id}'s line ends the game at ${action}`);
    positions.push(played.position);
  }
  return positions;
}

type PlayFixtureMove = (
  move: PuzzleFixtureMove
) => ReturnType<GameRules['play']>;

function assertRefusedMoves(
  fixture: PuzzleFixture,
  play: PlayFixtureMove,
  fail: Fail
): void {
  const id = fixture.record.id;
  if (play(fixture.refusedMove) !== null)
    fail(
      `the known puzzle ${id}'s refused move ${fixture.refusedMove.action} is accepted`
    );
  if (fixture.opponentMove !== undefined && play(fixture.opponentMove) !== null)
    fail(
      `the known puzzle ${id}'s opponent's move ${fixture.opponentMove.action} is accepted`
    );
}

function assertAlternateMoves(
  fixture: PuzzleFixture,
  play: PlayFixtureMove,
  fail: Fail
): void {
  const id = fixture.record.id;
  const wrong = play(fixture.wrongMove);
  if (wrong === null || wrong.winner === fixture.solverSide)
    fail(
      `the known puzzle ${id}'s wrong move ${fixture.wrongMove.action} is ${wrong === null ? 'refused' : 'a win'}`
    );
  const other = fixture.wonAnotherWay;
  if (other !== undefined && play(other)?.winner !== fixture.solverSide)
    fail(`the known puzzle ${id}'s other win ${other.action} does not win`);
  const swapped = fixture.transposition;
  if (swapped !== undefined && play(swapped) === null)
    fail(`the known puzzle ${id}'s transposition ${swapped.action} is refused`);
}

function assertMoves(
  game: PuzzleGame,
  fixture: PuzzleFixture,
  positions: readonly string[],
  fail: Fail
): void {
  const play: PlayFixtureMove = (move) =>
    game.rules.play(positions[move.at] ?? '', move.action, '', []);
  assertRefusedMoves(fixture, play, fail);
  assertAlternateMoves(fixture, play, fail);
}

export function assertKnownPuzzles(
  game: PuzzleGame,
  known: KnownPuzzles,
  fail: Fail
): void {
  const ids = known.map((fixture) => fixture.record.id);
  if (new Set(ids).size !== ids.length) fail('two known puzzles share an id');
  if (!known.some((fixture) => fixture.solution.length >= 2))
    fail(
      'name a known puzzle of two solver moves or more (retrying and stepping through a line need one)'
    );
  for (const fixture of known) {
    assertShape(game, fixture, fail);
    assertMoves(game, fixture, assertLine(game, fixture, fail), fail);
  }
}

export function assertMorePuzzles(
  game: PuzzleGame,
  known: KnownPuzzles,
  more: readonly PuzzleFixture[],
  fail: Fail
): void {
  const all = [...known, ...more];
  const ids = all.map((fixture) => fixture.record.id);
  if (new Set(ids).size !== ids.length) fail('two puzzles share an id');
  const keys = all.map(
    ({ record }) => `${record.position} ${record.line.join(' ')}`
  );
  if (new Set(keys).size !== keys.length)
    fail('two puzzles share a position and line');
  for (const fixture of more) {
    assertShape(game, fixture, fail);
    assertMoves(game, fixture, assertLine(game, fixture, fail), fail);
  }
}
