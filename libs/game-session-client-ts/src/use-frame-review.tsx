import { t } from '@lingui/core/macro';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { type Accessor, createMemo } from 'solid-js';
import type { GameSessionPlace } from './game-session-places';
import { useSeatNames } from './game-session-status';
import { type ReviewedGame, useCoachReading } from './use-coach-reading';
import { useCoachReview } from './use-coach-review';
import type { GameSessionReview } from './use-game-session-review';
import type { GameSessionScreenModel } from './use-game-session-screen';

const CELEBRATION_MS = 1500;

export function useFrameReview(
  model: GameSessionScreenModel,
  review: GameSessionReview,
  place: Accessor<GameSessionPlace>
) {
  const rules = useTurnGames();
  const names = useSeatNames(model);
  const finished = createMemo(() => {
    const game = review.game();
    const over = game?.status === 'completed' || game?.status === 'cancelled';
    const shown = place().screen === 'moves' || place().screen === 'result';
    return over && shown ? game : null;
  });
  const subject = (): ReviewedGame | null => {
    const game = finished();
    const turns = game === null ? undefined : rules.turnsForPosition(game.fen);
    if (game === null || turns === undefined) return null;
    const played = game.moves.map((move) => move.uci);
    return {
      id: game.id,
      position: game.fen,
      moves: turns.moves(game.fen, '', played),
      viewer: model.mySide(),
    };
  };
  const reading = useCoachReading(subject, () =>
    place().screen === 'result' ? CELEBRATION_MS : 0
  );
  const sides = createMemo(() =>
    (finished()?.sides ?? []).map((side) => ({
      side,
      name: side === model.mySide() ? t`You` : names[side](),
      you: side === model.mySide(),
    }))
  );
  return useCoachReview(
    reading,
    () => finished()?.id ?? '',
    sides,
    review.seek
  );
}
