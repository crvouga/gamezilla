import {
  isPuzzleSolved,
  readPuzzleBoardPosition,
  readPuzzleProbe,
} from '@libs/game-session-harness-ts/puzzle-probe';
import {
  showPuzzleBoard,
  waitPuzzleState,
} from '@libs/game-session-harness-ts/puzzle-screen';
import { actorUi, pollUntil } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { ChessBoardFlows } from '@pkgs/chess-board-core-shared-ts/flows';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';
import { Chess } from 'chess.js';
import { squaresOfUci } from './uci-squares';

const WAIT_MS = 15_000;
const INTERACTIVE_MS = 2_500;
const POLL_MS = 250;

function stripProbe(text: string | null | undefined): string {
  return (text ?? '').replace(/​/g, '').trim();
}

function puzzleBoard(
  s: ProductHarness,
  actorId: string
): Promise<ChessBoardFlows> {
  return actorUi(s, actorId).then(
    (ui) => new ChessBoardFlows(ui, Handles.chessPuzzleBoard)
  );
}

/** Resolves to whether the wait finished; a wait that gives up resolves to false instead of throwing. */
function finishedWithin(wait: Promise<unknown>): Promise<boolean> {
  return wait.then(
    () => true,
    () => false
  );
}

async function waitUntilInteractiveOrSolved(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return finishedWithin(
    pollUntil(
      s,
      async () => {
        if (await isPuzzleSolved(s, actorId)) return true;
        return (await readPuzzleProbe(s, actorId))?.interactive === true
          ? true
          : null;
      },
      {
        maxMs: INTERACTIVE_MS,
        stepMs: POLL_MS,
        description: 'puzzle interactive or solved',
      }
    )
  );
}

export async function expectPlayReady(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui.get(Handles.chessPuzzlePlayScreen).expect.visible({
    timeoutMs: WAIT_MS,
  });
  await waitBoardReady(s, actorId);
  await waitUntilInteractiveOrSolved(s, actorId);
}

async function boardReadyNow(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  const boardNode = ui.get(Handles.chessPuzzleBoard);
  if (!(await frame.isVisible())) return false;
  await frame.layout();
  if (!(await boardNode.isVisible())) return false;
  await boardNode.layout();
  try {
    const probe = await (await puzzleBoard(s, actorId)).readProbe();
    return probe.size > 0;
  } catch {
    return false;
  }
}

async function waitBoardReady(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await pollUntil(
    s,
    async () => ((await boardReadyNow(s, actorId)) ? true : null),
    { maxMs: WAIT_MS, description: 'chess-puzzle-board ready' }
  );
}

async function waitExpectedUci(
  s: ProductHarness,
  actorId: string
): Promise<string> {
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessPuzzleExpectedUci);
  await node.wait('visible', { timeoutMs: WAIT_MS });
  return pollUntil(
    s,
    async () => {
      if (await isPuzzleSolved(s, actorId)) {
        throw new Error('expected UCI but puzzle already solved');
      }
      const uci = stripProbe(await node.text()).toLowerCase();
      return uci.length >= 4 ? uci : null;
    },
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'expected uci' }
  );
}

async function waitAfterHumanMove(
  s: ProductHarness,
  actorId: string,
  playedUci: string
): Promise<boolean> {
  const played = playedUci.trim().toLowerCase();
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessPuzzleExpectedUci);
  return finishedWithin(
    pollUntil(
      s,
      async () => {
        if (await isPuzzleSolved(s, actorId)) return true;
        const uci = stripProbe(await node.text()).toLowerCase();
        return uci.length >= 4 && uci !== played ? true : null;
      },
      { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'next expected uci' }
    )
  );
}

async function playExpectedMove(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await showPuzzleBoard(s, actorId);
  const uci = await waitExpectedUci(s, actorId);
  const squares = squaresOfUci(uci);
  await waitBoardReady(s, actorId);
  const board = await puzzleBoard(s, actorId);
  await board.drag(squares.from, squares.to);
  await waitAfterHumanMove(s, actorId, uci);
}

export async function solvePuzzle(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const maxMoves = 16;
  for (let i = 0; i < maxMoves; i += 1) {
    if (await isPuzzleSolved(s, actorId)) break;
    await playExpectedMove(s, actorId);
  }
  await waitPuzzleState(s, actorId, 'solved');
}

export async function suggestPuzzleMove(
  s: ProductHarness,
  actorId: string,
  from: Square,
  to: Square
): Promise<void> {
  await waitBoardReady(s, actorId);
  const board = await puzzleBoard(s, actorId);
  await board.drag(from, to);
}

async function readDisplayFen(
  s: ProductHarness,
  actorId: string
): Promise<string> {
  return pollUntil(s, () => readPuzzleBoardPosition(s, actorId), {
    maxMs: WAIT_MS,
    stepMs: POLL_MS,
    description: 'display fen',
  });
}

export function pickWrongUci(fen: string, expectedUci: string): string {
  const chess = new Chess(fen);
  const expected = expectedUci.trim().toLowerCase();
  const legal = chess
    .moves({ verbose: true })
    .map((m) => `${m.from}${m.to}${m.promotion ?? ''}`)
    .filter((uci) => uci.slice(0, 4) !== expected.slice(0, 4))
    .sort();
  const pick = legal[0];
  if (pick === undefined) {
    throw new Error(`no legal wrong move in ${fen}`);
  }
  return pick;
}

export async function playWrongMove(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await showPuzzleBoard(s, actorId);
  const expected = await waitExpectedUci(s, actorId);
  const fen = await readDisplayFen(s, actorId);
  const wrong = pickWrongUci(fen, expected);
  const squares = squaresOfUci(wrong);
  const board = await puzzleBoard(s, actorId);
  await board.drag(squares.from, squares.to);
  await waitPuzzleState(s, actorId, 'wrong');
}
