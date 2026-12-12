import { gameSessionPositionAt } from '@libs/game-session-shared-ts/game-session-position';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { createMemo, createSignal } from 'solid-js';
import type { GameSessionScreenModel } from './use-game-session-screen';

export type GameSessionReview = ReturnType<typeof useGameSessionReview>;

type ReviewModel = Pick<GameSessionScreenModel, 'current' | 'games'>;

export function useGameSessionReview(model: ReviewModel) {
  const rules = useTurnGames();
  const [selection, setSelection] = createSignal('live');
  const [ply, setPly] = createSignal<number | null>(null);
  const [error, setError] = createSignal('');
  const game = createMemo(() =>
    selection() === 'live'
      ? model.current()
      : (model.games().history.find((g) => g.id === selection()) ??
        model.current())
  );
  const displayedPly = createMemo(() => ply() ?? game()?.moves.length ?? 0);
  const fen = createMemo(() => {
    const chosen = game();
    return chosen === null
      ? ''
      : (gameSessionPositionAt(chosen, displayedPly(), rules) ?? chosen.fen);
  });
  const lastAction = createMemo(
    () => game()?.moves[displayedPly() - 1]?.uci ?? null
  );
  const [reviewing, setReviewing] = createSignal(false);
  const live = createMemo(
    () =>
      !reviewing() &&
      selection() === 'live' &&
      (ply() === null || ply() === model.current()?.moves.length)
  );
  const seek = (value: number): void => {
    const chosen = game();
    if (
      chosen === null ||
      gameSessionPositionAt(chosen, value, rules) === null
    ) {
      setError('no such move');
      return;
    }
    setError('');
    setPly(value);
  };
  const select = (value: string): void => {
    setSelection(value);
    setPly(null);
    setError('');
  };
  return {
    game,
    fen,
    lastAction,
    live,
    reviewing,
    setReviewing,
    displayedPly,
    selection,
    error,
    seek,
    select,
    returnLive: () => select('live'),
  };
}
