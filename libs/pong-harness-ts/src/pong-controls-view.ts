import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { PONG_BOARD, type PongPaddle, readPongScoreboard } from './pong-view';

export const PONG_HISTORY_BOARD = 'game-history-board';
export const PONG_MATCH_BOARD = 'multiplayer-board';

export async function pongBoardId(s: ProductHarness, actor: string) {
  const ui = await actorUi(s, actor);
  if (await ui.get(PONG_HISTORY_BOARD).isVisible()) return PONG_HISTORY_BOARD;
  return (await ui.get(PONG_MATCH_BOARD).isVisible())
    ? PONG_MATCH_BOARD
    : PONG_BOARD;
}

export async function pongMoveListOffered(
  s: ProductHarness,
  actor = 'alice'
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  if (!(await ui.get(await pongBoardId(s, actor)).isVisible()))
    throw new Error('No Pong court is shown');
  for (const id of [
    'game-session-review-back',
    'game-session-review-forward',
    'game-session-review-ply',
    'multiplayer-move-list',
    'multiplayer-moves',
  ])
    if (await ui.get(id).isVisible()) return true;
  return false;
}

export async function pongControlledPaddles(
  s: ProductHarness,
  actor = 'alice',
  boardId?: string
): Promise<PongPaddle[]> {
  const ui = await actorUi(s, actor);
  const board = boardId ?? (await pongBoardId(s, actor));
  const paddles: PongPaddle[] = [];
  for (const [seat, paddle] of [
    ['white', 'left'],
    ['black', 'right'],
  ] as const) {
    const control = ui.get(`${board}-${seat}-control`);
    if (
      (await control.isVisible()) &&
      (await control.attribute('disabled')) === null &&
      (await control.attribute('aria-disabled')) !== 'true'
    )
      paddles.push(paddle);
  }
  return paddles;
}

export async function pongHistoryResult(s: ProductHarness, actor: string) {
  const ui = await actorUi(s, actor);
  const result = await readPongScoreboard(ui, PONG_HISTORY_BOARD);
  return {
    ...result,
    controls: await pongControlledPaddles(s, actor, PONG_HISTORY_BOARD),
  };
}
