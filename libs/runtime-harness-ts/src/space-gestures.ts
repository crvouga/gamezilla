import { spaceBarShown } from '@libs/harness-ts/driver-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { attemptSucceeds } from './journey-attempt';
import {
  check,
  expectVisible,
  JOURNEY_WAIT_MS,
  tap,
} from './journey-gestures';

const BOARD_MEASURE_LIMIT = 20;
const BOARD_SETTLE_MS = 1_000;

export async function expectGamesOffered(ui: Driver): Promise<void> {
  await expectVisible(ui, Handles.gameMenu('chess'));
}

export async function startChessPuzzle(ui: Driver): Promise<void> {
  await tap(ui, Handles.gameMenu('chess'));
  await tap(ui, Handles.gameChoice('puzzle'));
  const start = ui.get(Handles.chessPuzzleStart);
  await start.wait('enabled', { timeoutMs: JOURNEY_WAIT_MS });
  await tap(ui, Handles.chessPuzzleStart);
  await expectVisible(ui, Handles.chessPuzzlePlayScreen);
}

async function expectBoardLaidOut(ui: Driver): Promise<void> {
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  const board = ui.get(Handles.chessPuzzleBoard);
  for (let attempt = 0; attempt < BOARD_MEASURE_LIMIT; attempt += 1) {
    if (await frame.isVisible()) await frame.layout();
    if (
      await attemptSucceeds(() =>
        board.expect.visible({ timeoutMs: BOARD_SETTLE_MS })
      )
    )
      break;
  }
  await expectVisible(ui, Handles.chessPuzzleBoard);
  const box = await board.layout();
  check(
    box !== null && box.width > 0 && box.height > 0,
    `the puzzle board has no size: ${JSON.stringify(box)}`
  );
}

export async function expectPuzzlePlayable(ui: Driver): Promise<void> {
  await expectBoardLaidOut(ui);
  await expectVisible(ui, Handles.chessPuzzleActionHint);
  check(
    !(await ui.get(Handles.chessPuzzleEmptyPool).isVisible()),
    'the puzzle pool is empty: no puzzle to play'
  );
}

export async function expectSpaceEnded(ui: Driver): Promise<void> {
  await expectVisible(ui, Handles.spaceStopped);
}

export async function expectInSpace(ui: Driver): Promise<void> {
  await expectVisible(ui, Handles.spaceClose);
}

const LINK_POLLS = 10;
const LINK_SETTLE_MS = 2_000;

type LinkOffer = 'join' | 'ended' | 'inside';

async function linkOffer(ui: Driver): Promise<LinkOffer | null> {
  if (await ui.get(Handles.spaceStopped).isVisible()) return 'ended';
  if (await spaceBarShown(ui)) return 'inside';
  if (await ui.get(Handles.spaceJoin).isVisible()) return 'join';
  return null;
}

export async function joinFromLink(ui: Driver): Promise<void> {
  for (let attempt = 0; attempt < LINK_POLLS; attempt += 1) {
    const offer = await linkOffer(ui);
    if (offer === 'ended' || offer === 'inside') return;
    if (offer === 'join') {
      await tap(ui, Handles.spaceJoin);
      return;
    }
    await attemptSucceeds(() =>
      ui.get(Handles.spaceJoin).expect.visible({ timeoutMs: LINK_SETTLE_MS })
    );
  }
  throw new Error('the space link did not offer to join or say it ended');
}
