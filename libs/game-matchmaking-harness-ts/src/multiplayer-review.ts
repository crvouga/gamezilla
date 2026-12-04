import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import {
  openMultiplayerPlace,
  showMultiplayerMoveList,
} from './multiplayer-places';
import { MAX_SHOWN_PLIES } from './multiplayer-ply-limit';

export type NearestMultiplayerSeat = {
  readonly opponent: string | null;
  readonly clock: 'white' | 'black' | null;
};

export async function nearestMultiplayerSeat(
  s: ProductHarness,
  actor: string
): Promise<NearestMultiplayerSeat> {
  await bringToFront(s, actor);
  const seat = (await actorUi(s, actor)).get('multiplayer-seat-near');
  const opponent = seat.get('multiplayer-opponent');
  let clock: 'white' | 'black' | null = null;
  for (const side of ['white', 'black'] as const)
    if (await seat.get(`multiplayer-${side}-clock`).isVisible()) clock = side;
  return {
    opponent: (await opponent.isVisible()) ? await opponent.text() : null,
    clock,
  };
}

export async function shownEarlierPosition(
  s: ProductHarness,
  actor: string
): Promise<number | null> {
  await bringToFront(s, actor);
  const ui = await actorUi(s, actor);
  if (!(await ui.get('multiplayer-reviewing').isVisible())) return null;
  for (let ply = 1; ply <= MAX_SHOWN_PLIES; ply++) {
    const move = ui.get(`multiplayer-move-${String(ply)}`);
    if (!(await move.isVisible())) return 0;
    if ((await move.attribute('aria-current')) === 'step') return ply;
  }
  throw new Error(`more than ${String(MAX_SHOWN_PLIES)} moves are shown`);
}

export async function shownReviewDescription(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  await bringToFront(s, actor);
  const description = (await actorUi(s, actor)).get('multiplayer-reviewing');
  return (await description.isVisible()) ? await description.text() : null;
}

export async function bringMultiplayerMoveList(
  s: ProductHarness,
  actor: string
): Promise<void> {
  await bringToFront(s, actor);
  await showMultiplayerMoveList(s, actor);
}

export async function pressFlipMultiplayerBoard(
  s: ProductHarness,
  actor: string
): Promise<void> {
  await bringToFront(s, actor);
  const flip = (await actorUi(s, actor)).get('multiplayer-flip-board');
  if (
    !(await flip.isVisible()) &&
    (await openMultiplayerPlace(s, actor, 'commands')) === 'unreachable'
  )
    await openMultiplayerPlace(s, actor, 'moves');
  await flip.tap();
}

export type MultiplayerReviewStep =
  | 'start'
  | 'back'
  | 'forward'
  | 'current'
  | number;

const REVIEW_CONTROLS = {
  start: 'multiplayer-review-start',
  back: 'multiplayer-review-back',
  forward: 'multiplayer-review-forward',
  current: 'multiplayer-return-to-current',
} as const;

export const reviewMultiplayerMoves = scenarioAction({
  name: 'reviewMultiplayerMoves',
  act: async (
    s,
    actor: string,
    step: MultiplayerReviewStep,
    keyboard = false
  ) => {
    await bringToFront(s, actor);
    const ui = await actorUi(s, actor);
    if (typeof step === 'number') {
      await showMultiplayerMoveList(s, actor);
      await ui.get(`multiplayer-move-${String(step)}`).tap();
      await s.session.waitForIdle();
      return;
    }
    await openMultiplayerPlace(s, actor, 'moves');
    if (keyboard && (step === 'back' || step === 'forward'))
      await ui
        .get('multiplayer-moves')
        .key(step === 'back' ? 'arrowLeft' : 'arrowRight');
    else await ui.get(REVIEW_CONTROLS[step]).tap();
    await s.session.waitForIdle();
  },
});

export async function shownBoardPosition(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  await bringToFront(s, actor);
  const board = (await actorUi(s, actor)).get('multiplayer-game');
  return (await board.attribute('data-shown-position')) || null;
}
