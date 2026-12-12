import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { decodeQuoridor, quoridorWall } from './quoridor';

export function quoridorCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === null) return [];
  const game = decodeQuoridor(transition.before);
  const before = game.actions;
  const after = decodeQuoridor(transition.after).actions;
  if (
    transition.action === 'undo' &&
    before.length - after.length === game.pawns.length
  )
    return ['deselect'];
  const played = after[before.length];
  if (played === undefined) return [];
  if (
    after.length !== before.length + 1 &&
    !submittedRound(game, after, transition.action)
  )
    return [];
  if (played === 'pass') return [];
  return quoridorWall(played) === null ? ['move'] : ['wall-placed'];
}

function submittedRound(
  game: ReturnType<typeof decodeQuoridor>,
  after: readonly string[],
  action: string | null
) {
  return (
    game.turn === 0 &&
    after.length === game.actions.length + game.pawns.length &&
    action === after[game.actions.length] &&
    game.actions.every((move, index) => after[index] === move)
  );
}
