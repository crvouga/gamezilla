import type { PuzzleGame } from './puzzle-setup';
import { playPuzzleAction } from './puzzle-setup';
import { lineActions } from './step';

export type PuzzleHistoryPly = {
  readonly plyIndex: number;
  readonly solveIdxAfter: number;
  readonly label: string;
  readonly before: string;
};

export function buildPuzzleMoveHistory(
  game: PuzzleGame,
  args: { position: string; moves: string; throughIdx: number }
): readonly PuzzleHistoryPly[] {
  if (args.position.length === 0 || !game.rules.recognizes(args.position))
    return [];
  const actions = lineActions(args.moves).slice(
    0,
    Math.max(0, args.throughIdx)
  );
  const plies: PuzzleHistoryPly[] = [];
  let before = args.position;
  for (const [plyIndex, action] of actions.entries()) {
    const played = playPuzzleAction(game, before, action);
    if (played === null) return plies;
    plies.push({
      plyIndex,
      solveIdxAfter: plyIndex + 1,
      label: played.played.label,
      before,
    });
    before = played.played.position;
  }
  return plies;
}
