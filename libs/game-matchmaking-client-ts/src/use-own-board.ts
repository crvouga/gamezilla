import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { type Accessor, createMemo, createSignal, untrack } from 'solid-js';
import type { MultiplayerMove } from './multiplayer-format';
import { multiplayerMoves, positionAfter } from './multiplayer-format';
import { FLIPPED_GAME, useGameMark } from './use-game-mark';

export type EarlierPosition = {
  readonly ply: number;
  readonly move: MultiplayerMove | null;
  readonly fen: string;
};

function useFlip(game: Accessor<MultiplayerGame | null>) {
  const flips = useGameMark(FLIPPED_GAME);
  const flipped = (): boolean => {
    const current = game();
    return current !== null && flips.marks(current.id);
  };
  return {
    flipped,
    flip: (): void => {
      const current = game();
      if (current !== null) flips.mark(current.id, !flipped());
    },
  };
}

function useReview(game: Accessor<MultiplayerGame | null>) {
  const rules = useTurnGames();
  const moves = createMemo(() => {
    const current = game();
    return current === null ? [] : multiplayerMoves(current, rules);
  });
  const [chosen, setChosen] = createSignal<{
    readonly gameId: string;
    readonly ply: number;
  } | null>(null);
  const earlier: Accessor<EarlierPosition | null> = createMemo(() => {
    const at = chosen();
    if (at === null || at.gameId !== game()?.id) return null;
    const fen = positionAfter(moves(), at.ply);
    if (fen === null || at.ply >= moves().length) return null;
    return { ply: at.ply, move: moves()[at.ply - 1] ?? null, fen };
  });
  const shownPly = (): number => earlier()?.ply ?? moves().length;
  const show = (ply: number): void => {
    const reviewing = untrack(() => {
      const current = game();
      return current !== null && ply >= 0 && ply < moves().length
        ? { gameId: current.id, ply }
        : null;
    });
    setChosen(reviewing);
  };
  return {
    moves,
    earlier,
    shownPly,
    chooseMove: show,
    stepBack: (): void => {
      if (shownPly() > 0) show(shownPly() - 1);
    },
    stepForward: (): void => {
      const at = earlier();
      if (at !== null) show(at.ply + 1);
    },
    goToStart: (): void => show(0),
    returnToCurrent: (): void => show(untrack(moves).length),
  };
}

export function useOwnBoard(game: Accessor<MultiplayerGame | null>) {
  return { ...useFlip(game), ...useReview(game) };
}

export type OwnBoard = ReturnType<typeof useOwnBoard>;
