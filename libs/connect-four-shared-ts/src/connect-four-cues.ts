import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { decodeConnectFour } from './connect-four';

export function connectFourCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === null) return [];
  const dropsBefore = decodeConnectFour(transition.before).moves.length;
  const dropsAfter = decodeConnectFour(transition.after).moves.length;
  return dropsAfter === dropsBefore + 1 ? ['drop', 'land'] : [];
}
