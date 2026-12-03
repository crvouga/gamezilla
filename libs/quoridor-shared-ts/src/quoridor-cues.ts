import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { decodeQuoridor, quoridorWall } from './quoridor';

export function quoridorCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === null) return [];
  const before = decodeQuoridor(transition.before).actions;
  const after = decodeQuoridor(transition.after).actions;
  const played = after.at(-1);
  if (played === undefined || after.length !== before.length + 1) return [];
  if (played === 'pass') return [];
  return quoridorWall(played) === null ? ['move'] : ['wall-placed'];
}
