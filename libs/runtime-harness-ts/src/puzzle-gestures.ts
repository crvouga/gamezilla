import { Handles } from '@libs/test-ids-shared-ts/handles';
import { ChessBoardFlows } from '@pkgs/chess-board-core-shared-ts/flows';
import { isSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { expectVisible, JOURNEY_WAIT_MS, tap } from './journey-gestures';
import { expectPuzzlePlayable } from './space-gestures';

const MOVE_LIMIT = 16;
const LOOK_LIMIT = 40;
const LOOK_SETTLE_MS = 500;

function stripProbe(text: string | null): string {
  return (text ?? '').replace(/​/g, '').trim().toLowerCase();
}

async function solved(ui: Driver): Promise<boolean> {
  return ui.get(Handles.chessPuzzleSummary).isVisible();
}

async function expectedMove(ui: Driver): Promise<string> {
  try {
    return stripProbe(await ui.get(Handles.chessPuzzleExpectedUci).text());
  } catch {
    return '';
  }
}

async function nextMove(ui: Driver, played: string): Promise<string | null> {
  for (let look = 0; look < LOOK_LIMIT; look += 1) {
    if (await solved(ui)) return null;
    const frame = ui.get(Handles.chessPuzzleBoardFrame);
    if (await frame.isVisible()) await frame.layout();
    const uci = await expectedMove(ui);
    if (uci.length >= 4 && uci !== played) return uci;
    await ui
      .get(Handles.chessPuzzleSummary)
      .expect.visible({ timeoutMs: LOOK_SETTLE_MS })
      .catch(() => undefined);
  }
  throw new Error(`the puzzle offered no move after ${played || 'its start'}`);
}

export async function solveChessPuzzle(ui: Driver): Promise<void> {
  await expectPuzzlePlayable(ui);
  const board = new ChessBoardFlows(ui, Handles.chessPuzzleBoard);
  let played = '';
  for (let move = 0; move < MOVE_LIMIT; move += 1) {
    const uci = await nextMove(ui, played);
    if (uci === null) break;
    await ui.get(Handles.chessPuzzleBoard).layout();
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    if (!isSquare(from) || !isSquare(to))
      throw new Error(`the puzzle offered a move on no square: ${uci}`);
    await board.drag(from, to);
    played = uci;
  }
  await expectVisible(ui, Handles.chessPuzzleSummary);
}

export async function expectNextPuzzleReady(ui: Driver): Promise<void> {
  await tap(ui, Handles.chessPuzzleSummaryNext);
  await ui
    .get(Handles.chessPuzzleSummary)
    .expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
  await expectPuzzlePlayable(ui);
}
