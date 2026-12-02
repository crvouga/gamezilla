import type { GameLaw } from './game-law-framework';
import { gamePuzzleContentLaws } from './game-puzzle-content-laws';
import { gamePuzzleJudgeLaws } from './game-puzzle-judge-laws';
import { gamePuzzlePlaybackLaws } from './game-puzzle-playback-laws';
import type { TurnHarnessGame } from './harness-game';

export function gamePuzzleLaws(
  game: TurnHarnessGame,
  others: readonly TurnHarnessGame[]
): readonly GameLaw[] {
  return [
    ...gamePuzzleContentLaws(game, others),
    ...gamePuzzleJudgeLaws(game),
    ...gamePuzzlePlaybackLaws(game),
  ];
}
