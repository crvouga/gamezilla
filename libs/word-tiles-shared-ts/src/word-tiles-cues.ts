import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { boardTileCount, decodePosition } from './word-tiles-position';
import { puzzleProgress } from './word-tiles-puzzle';
import { relayPlays } from './word-tiles-relay';

export function wordTilesCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === null) return [];
  const before = decodePosition(transition.before);
  const after = decodePosition(transition.after);
  if (before === null || after === null) return [];
  return boardTileCount(after.board) > boardTileCount(before.board)
    ? ['place', 'word-accepted']
    : [];
}

export function wordTilesPuzzleCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === null) return [];
  const plays = relayPlays(transition.after);
  if (plays)
    return plays.length > (relayPlays(transition.before)?.length ?? 0)
      ? ['word-accepted']
      : [];
  const before = puzzleProgress(transition.before);
  const after = puzzleProgress(transition.after);
  return after.played !== null && after.played !== before.played
    ? ['word-accepted']
    : [];
}
