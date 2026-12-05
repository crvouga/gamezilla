import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { TurnHarnessGame } from './harness-game';
import { turnHarnessGameOf } from './harness-game-of';
import type { PuzzleFixture, PuzzleFixtureMove } from './known-puzzles';
import { readPuzzleOnBoard, readPuzzleProbe } from './puzzle-probe';
import { showPuzzleBoard, waitSolverMayMove } from './puzzle-screen';
import { PUZZLE_BOARD } from './puzzle-screen-shared';

const WAIT_MS = 15_000;
const POLL_MS = 250;

export function knownPuzzlesOf(
  game: TurnHarnessGame
): readonly PuzzleFixture[] {
  const known = game.fixtures.puzzles;
  if (known === undefined) throw new Error(`${game.label} offers no puzzles`);
  return known;
}

export function theKnownPuzzle(game: TurnHarnessGame): PuzzleFixture {
  const puzzles = game.shared.turnGame.capabilities.puzzles;
  if (puzzles === undefined) throw new Error(`${game.label} offers no puzzles`);
  const layout = puzzleLineLayout(puzzles);
  const fixture = knownPuzzlesOf(game).find(
    (known) => known.record.line.length === layout.start + layout.solverStep + 1
  );
  if (fixture === undefined)
    throw new Error(`${game.label}: name a known puzzle of two solver moves`);
  return fixture;
}

export function knownPuzzle(
  game: TurnHarnessGame,
  puzzleId: string
): PuzzleFixture {
  const fixture = [
    ...knownPuzzlesOf(game),
    ...(game.fixtures.morePuzzles ?? []),
  ].find((known) => known.record.id === puzzleId);
  if (fixture === undefined)
    throw new Error(`${game.label} names no known puzzle ${puzzleId}`);
  return fixture;
}

async function knownPuzzleOnBoard(
  s: ProductHarness,
  actorId: string,
  game: TurnHarnessGame
): Promise<PuzzleFixture> {
  const id = await readPuzzleOnBoard(s, actorId);
  if (id === null) throw new Error(`${actorId} has no puzzle on the board`);
  return knownPuzzle(game, id);
}

async function perform(
  s: ProductHarness,
  actorId: string,
  game: TurnHarnessGame,
  action: string
): Promise<void> {
  await showPuzzleBoard(s, actorId);
  await game.shared.automation.turns.perform(
    await actorUi(s, actorId),
    PUZZLE_BOARD,
    action
  );
  await s.session.waitForIdle();
}

async function reachMove(
  s: ProductHarness,
  actorId: string,
  on: { readonly game: TurnHarnessGame; readonly fixture: PuzzleFixture },
  index: number
): Promise<void> {
  const { game, fixture } = on;
  for (let step = 0; step <= fixture.record.line.length; step++) {
    const now = await readPuzzleProbe(s, actorId);
    if (now !== null && now.status !== 'solving' && now.status !== 'loading')
      return;
    const probe = await waitSolverMayMove(s, actorId);
    if (probe.solveIdx >= index) return;
    const action = fixture.record.line[probe.solveIdx];
    if (action === undefined)
      throw new Error(`${fixture.record.id} has no move ${probe.solveIdx}`);
    await perform(s, actorId, game, action);
    await pollUntil(
      s,
      async () => {
        const after = await readPuzzleProbe(s, actorId);
        if (after === null) return null;
        if (after.status !== 'solving') return true;
        return after.solveIdx > probe.solveIdx && after.interactive
          ? true
          : null;
      },
      { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the next solver move' }
    );
  }
  throw new Error(`${fixture.record.id} never reached move ${index}`);
}

async function playFixtureMove(
  s: ProductHarness,
  actorId: string,
  gameId: string,
  pick: (fixture: PuzzleFixture) => PuzzleFixtureMove
): Promise<void> {
  const game = turnHarnessGameOf(s, gameId);
  const fixture = await knownPuzzleOnBoard(s, actorId, game);
  const move = pick(fixture);
  await reachMove(s, actorId, { game, fixture }, move.at);
  await perform(s, actorId, game, move.action);
}

export const solveKnownPuzzle = scenarioAction({
  name: 'solveKnownPuzzle',
  act: async (s, actorId: string, gameId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const fixture = await knownPuzzleOnBoard(s, actorId, game);
    const last = fixture.record.line.length - 1;
    await reachMove(s, actorId, { game, fixture }, last);
    await perform(s, actorId, game, fixture.record.line[last] ?? '');
    await pollUntil(
      s,
      async () =>
        (await readPuzzleProbe(s, actorId))?.status === 'solved' ? true : null,
      { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the puzzle solved' }
    );
  },
});

export const playNextKnownMove = scenarioAction({
  name: 'playNextKnownMove',
  act: async (s, actorId: string, gameId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const fixture = await knownPuzzleOnBoard(s, actorId, game);
    const { solveIdx } = await waitSolverMayMove(s, actorId);
    const puzzles = game.shared.turnGame.capabilities.puzzles;
    if (puzzles === undefined)
      throw new Error(`${game.label} offers no puzzles`);
    await reachMove(
      s,
      actorId,
      { game, fixture },
      solveIdx + puzzleLineLayout(puzzles).solverStep
    );
  },
});

export const playSolutionMove = scenarioAction({
  name: 'playSolutionMove',
  act: async (s, actorId: string, gameId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const fixture = await knownPuzzleOnBoard(s, actorId, game);
    const { solveIdx } = await waitSolverMayMove(s, actorId);
    await perform(s, actorId, game, fixture.record.line[solveIdx] ?? '');
  },
});

export const playKnownWrongMove = scenarioAction({
  name: 'playKnownWrongMove',
  act: async (s, actorId: string, gameId: string) => {
    await playFixtureMove(s, actorId, gameId, (fixture) => fixture.wrongMove);
    await pollUntil(
      s,
      async () =>
        (await readPuzzleProbe(s, actorId))?.status === 'wrong' ? true : null,
      { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the move called wrong' }
    );
  },
});

export const reachKnownRefusedMove = scenarioAction({
  name: 'reachKnownRefusedMove',
  act: async (s, actorId: string, gameId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const fixture = await knownPuzzleOnBoard(s, actorId, game);
    await reachMove(s, actorId, { game, fixture }, fixture.refusedMove.at);
  },
});

export const tryKnownRefusedMove = scenarioAction({
  name: 'tryKnownRefusedMove',
  act: (s, actorId: string, gameId: string) =>
    playFixtureMove(s, actorId, gameId, (fixture) => fixture.refusedMove),
});

export const reachKnownOpponentMove = scenarioAction({
  name: 'reachKnownOpponentMove',
  act: async (s, actorId: string, gameId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const fixture = await knownPuzzleOnBoard(s, actorId, game);
    await reachMove(
      s,
      actorId,
      { game, fixture },
      knownOpponentMove(fixture).at
    );
  },
});

export const tryKnownOpponentMove = scenarioAction({
  name: 'tryKnownOpponentMove',
  act: (s, actorId: string, gameId: string) =>
    playFixtureMove(s, actorId, gameId, knownOpponentMove),
});

function knownOpponentMove(fixture: PuzzleFixture): PuzzleFixtureMove {
  if (fixture.opponentMove === undefined)
    throw new Error(`${fixture.record.id} has no opponent move`);
  return fixture.opponentMove;
}

export const playWrongMoveHere = scenarioAction({
  name: 'playWrongMoveHere',
  act: async (s, actorId: string, gameId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const fixture = await knownPuzzleOnBoard(s, actorId, game);
    const { solveIdx } = await waitSolverMayMove(s, actorId);
    const action =
      fixture.wrongMove.at === solveIdx
        ? fixture.wrongMove.action
        : wrongMoveAt(game, fixture, solveIdx);
    await perform(s, actorId, game, action);
    await pollUntil(
      s,
      async () =>
        (await readPuzzleProbe(s, actorId))?.status === 'wrong' ? true : null,
      { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the move called wrong' }
    );
  },
});

export const suggestMoveToHost = scenarioAction({
  name: 'suggestMoveToHost',
  act: async (s, watcherId: string, gameId: string) => {
    const game = turnHarnessGameOf(s, gameId);
    const fixture = await knownPuzzleOnBoard(s, watcherId, game);
    const probe = await readPuzzleProbe(s, watcherId);
    if (probe === null) throw new Error(`${watcherId} sees no puzzle`);
    await perform(
      s,
      watcherId,
      game,
      wrongMoveAt(game, fixture, probe.solveIdx)
    );
  },
});

export function puzzleWonAnotherWay(game: TurnHarnessGame): PuzzleFixture {
  const fixture = knownPuzzlesOf(game).find(
    (known) => known.wonAnotherWay !== undefined
  );
  if (fixture === undefined)
    throw new Error(`${game.label} names no known puzzle won another way`);
  return fixture;
}

export const winKnownPuzzleAnotherWay = scenarioAction({
  name: 'winKnownPuzzleAnotherWay',
  act: (s, actorId: string, gameId: string) =>
    playFixtureMove(s, actorId, gameId, (fixture) => {
      if (fixture.wonAnotherWay === undefined)
        throw new Error(`${fixture.record.id} is not won another way`);
      return fixture.wonAnotherWay;
    }),
});

export function wrongMoveAt(
  game: TurnHarnessGame,
  fixture: PuzzleFixture,
  index: number
): string {
  const rules = game.shared.turnGame.rules;
  let position = fixture.record.position;
  for (const action of fixture.record.line.slice(0, index))
    position = rules.play(position, action, '', [])?.position ?? position;
  const right = [fixture.transposition, fixture.wonAnotherWay].flatMap(
    (move) => (move?.at === index ? [move.action] : [])
  );
  const wrong = [...rules.legal(position)]
    .sort()
    .find(
      (action) =>
        action !== fixture.record.line[index] &&
        !right.includes(action) &&
        rules.play(position, action, '', [])?.winner === null
    );
  if (wrong === undefined)
    throw new Error(`${fixture.record.id}: no wrong move at move ${index}`);
  return wrong;
}

export const PUZZLE_MOVE_ACTIONS = [
  solveKnownPuzzle,
  playNextKnownMove,
  playSolutionMove,
  playKnownWrongMove,
  reachKnownRefusedMove,
  tryKnownRefusedMove,
  reachKnownOpponentMove,
  tryKnownOpponentMove,
  playWrongMoveHere,
  suggestMoveToHost,
  winKnownPuzzleAnotherWay,
];
