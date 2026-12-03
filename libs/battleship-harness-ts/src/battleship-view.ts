import {
  CELLS,
  type ShipId,
} from '@libs/battleship-shared-ts/battleship-board';
import { GAME_SESSION_BOARD } from '@libs/game-session-harness-ts/game-session-moves';
import {
  type GameSessionScreen,
  readGameSessionScreen,
} from '@libs/game-session-harness-ts/game-session-screen';
import { actorPage } from '@libs/harness-ts/actor-page';
import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorHtml, bringToFront } from '@libs/harness-ts/observations';
import {
  type BattleshipBoardShown,
  boardShownIn,
  boardsShownIn,
} from './battleship-boards-shown';

export type {
  BattleshipBoardShown,
  BattleshipCellShown,
  BattleshipMark,
} from './battleship-boards-shown';

export const BATTLESHIP_SETUP_BOARD = 'game-session-setup';
const GAME_SESSION_STATUS = 'game-session-status';

export type BattleshipView = {
  readonly screen: GameSessionScreen;
  readonly setup: BattleshipBoardShown;
  readonly own: BattleshipBoardShown;
  readonly target: BattleshipBoardShown;
};

export async function battleshipView(
  s: ProductHarness,
  actor: string
): Promise<BattleshipView> {
  await actorUi(s, actor);
  await bringToFront(s, actor);
  const screen = await readGameSessionScreen(s, actor);
  if (screen === null) throw new Error(`${actor} sees no Battleship game`);
  const html = (await actorHtml(s, actor)) ?? '';
  return {
    screen,
    setup: boardShownIn(html, `${BATTLESHIP_SETUP_BOARD}-cell-`),
    ...boardsShownIn(html, GAME_SESSION_BOARD),
  };
}

export function shipCells(
  board: BattleshipBoardShown,
  ship: ShipId
): readonly string[] {
  return CELLS.filter(
    (cell) => board[cell]?.ship === ship && board[cell]?.mark !== 'open'
  );
}

export function shotCells(board: BattleshipBoardShown): readonly string[] {
  return CELLS.filter((cell) => {
    const mark = board[cell]?.mark;
    return mark === 'miss' || mark === 'hit' || mark === 'sunk';
  });
}

async function shownText(
  s: ProductHarness,
  actor: string,
  testId: string
): Promise<string | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const node = ui.get(testId);
  return (await node.isVisible()) ? ((await node.text()) ?? '') : null;
}

export function battleshipSetupRefusal(s: ProductHarness, actor: string) {
  return shownText(s, actor, `${BATTLESHIP_SETUP_BOARD}-refusal`);
}

export async function battleshipFleetLockedShown(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  return (
    (await shownText(s, actor, `${BATTLESHIP_SETUP_BOARD}-locked`)) !== null
  );
}

export function battleshipSetupStatus(s: ProductHarness, actor: string) {
  return shownText(s, actor, 'game-session-setup-status');
}

export async function battleshipHeard(
  s: ProductHarness,
  actor: string
): Promise<string> {
  const page = await actorPage(s, actor);
  const status = page.querySelector(
    `[data-actor="${actor}"] [data-testid="${GAME_SESSION_STATUS}"]`
  );
  if (
    status === null ||
    status.getAttribute('role') !== 'status' ||
    status.getAttribute('aria-live') !== 'polite' ||
    status.closest('[aria-hidden="true"], [hidden]') !== null
  )
    throw new Error('the Battleship turn line is not announced');
  return status.textContent ?? '';
}
