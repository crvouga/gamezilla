import type { GameSessionReview } from './use-game-session-review';
import type { GameSessionScreenModel } from './use-game-session-screen';

export function gameSessionCanMove(
  model: GameSessionScreenModel,
  review: GameSessionReview
): boolean {
  const game = model.current();
  const side = model.mySide();
  return (
    review.live() &&
    game?.status === 'active' &&
    side !== null &&
    !game.standIns.includes(side) &&
    (game.awaiting.length > 0
      ? game.awaiting.includes(side)
      : side === game.turn) &&
    model.canPlay() &&
    !model.submitting() &&
    (model.canSubmit() || model.movesWait())
  );
}
