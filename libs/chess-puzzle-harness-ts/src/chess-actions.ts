import {
  openPuzzleLink,
  puzzleLinkTo,
} from '@libs/game-session-harness-ts/puzzle-link';
import {
  readPuzzleBoardPosition,
  readPuzzleOnBoard,
  readPuzzleProbe,
} from '@libs/game-session-harness-ts/puzzle-screen';
import { pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';
import {
  dragPuzzleUci,
  pickPuzzlePromotion,
  pickUpPuzzlePieceAt,
  readPuzzleBoardProbe,
  tapPuzzleUci,
} from './chess-puzzle-solve-ui';
import {
  suggestPuzzleMove as dragSuggestedMove,
  pickWrongUci,
  playWrongMove,
  solvePuzzle,
} from './chess-puzzle-ui';
import { listenToTheApp, playPuzzleMoveWithKeyboard } from './puzzle-keyboard';
import { squaresOfUci } from './uci-squares';

export const playUntilSolved = scenarioAction({
  name: 'playUntilSolved',
  act: solvePuzzle,
});

export const playWrongPuzzleMove = scenarioAction({
  name: 'playWrongPuzzleMove',
  act: playWrongMove,
});

export const playPuzzleMove = scenarioAction({
  name: 'playPuzzleMove',
  act: (s, actorId: string, uci: string) => dragPuzzleUci(s, actorId, uci),
});

export const tapPuzzleMove = scenarioAction({
  name: 'tapPuzzleMove',
  act: (s, actorId: string, uci: string) => tapPuzzleUci(s, actorId, uci),
});

export const pickUpPuzzlePiece = scenarioAction({
  name: 'pickUpPuzzlePiece',
  act: (s, actorId: string, square: Square) =>
    pickUpPuzzlePieceAt(s, actorId, square),
});

export const choosePuzzlePromotion = scenarioAction({
  name: 'choosePuzzlePromotion',
  act: (s, actorId: string, piece: 'q' | 'r' | 'b' | 'n') =>
    pickPuzzlePromotion(s, actorId, piece),
});

export const suggestPuzzleMove = scenarioAction({
  name: 'suggestPuzzleMove',
  act: dragSuggestedMove,
});

const SETTLE_MS = 20_000;
const POLL_MS = 250;

async function waitSolverCanMove(s: ProductHarness, actorId: string) {
  await pollUntil(
    s,
    async () =>
      (await readPuzzleBoardProbe(s, actorId))?.interactive === true
        ? true
        : null,
    { maxMs: SETTLE_MS, stepMs: POLL_MS, description: 'solver may move' }
  );
}

async function nextSolutionUci(s: ProductHarness, actorId: string) {
  await waitSolverCanMove(s, actorId);
  const uci = (await readPuzzleProbe(s, actorId))?.next ?? '';
  if (uci.length < 4) throw new Error(`${actorId} has no next solution move`);
  return uci;
}

export const openNamedChessPuzzle = scenarioAction({
  name: 'openNamedChessPuzzle',
  act: async (s, actorId: string, puzzleId: string) => {
    if ((await readPuzzleOnBoard(s, actorId)) !== puzzleId) {
      await Promise.resolve(
        openPuzzleLink.act(s, actorId, puzzleLinkTo(puzzleId))
      );
      await pollUntil(
        s,
        async () =>
          (await readPuzzleOnBoard(s, actorId)) === puzzleId ? true : null,
        {
          actor: actorId,
          maxMs: SETTLE_MS,
          stepMs: POLL_MS,
          description: `puzzle ${puzzleId}`,
        }
      );
    }
    await waitSolverCanMove(s, actorId);
  },
});

export const castlePuzzleKing = scenarioAction({
  name: 'castlePuzzleKing',
  act: async (s, actorId: string, entry: 'twoSquares' | 'ontoRook') => {
    const expected = await nextSolutionUci(s, actorId);
    const rookFile = expected[2] === 'g' ? 'h' : 'a';
    const to =
      entry === 'twoSquares'
        ? expected.slice(2, 4)
        : `${rookFile}${expected[3] ?? ''}`;
    await dragPuzzleUci(s, actorId, `${expected.slice(0, 2)}${to}`);
  },
});

export const playNextSolutionMove = scenarioAction({
  name: 'playNextSolutionMove',
  act: async (s, actorId: string) => {
    const uci = await nextSolutionUci(s, actorId);
    const before = await readPuzzleBoardPosition(s, actorId);
    await dragPuzzleUci(s, actorId, uci);
    await pollUntil(
      s,
      async () => {
        const fen = await readPuzzleBoardPosition(s, actorId);
        return fen !== null && fen !== before ? true : null;
      },
      { maxMs: SETTLE_MS, stepMs: POLL_MS, description: 'the board to move' }
    );
  },
});

export const suggestNonSolutionMove = scenarioAction({
  name: 'suggestNonSolutionMove',
  act: async (s, actorId: string) => {
    const solution = (await readPuzzleProbe(s, actorId))?.next ?? '';
    const fen = await readPuzzleBoardPosition(s, actorId);
    if (fen === null) throw new Error(`${actorId} sees no board`);
    const uci = pickWrongUci(fen, solution);
    const squares = squaresOfUci(uci);
    await dragSuggestedMove(s, actorId, squares.from, squares.to);
  },
});

export const CHESS_HARNESS_ACTIONS = [
  listenToTheApp,
  playPuzzleMoveWithKeyboard,
  playUntilSolved,
  playPuzzleMove,
  tapPuzzleMove,
  pickUpPuzzlePiece,
  choosePuzzlePromotion,
  playWrongPuzzleMove,
  suggestPuzzleMove,
  openNamedChessPuzzle,
  castlePuzzleKing,
  playNextSolutionMove,
  suggestNonSolutionMove,
];
