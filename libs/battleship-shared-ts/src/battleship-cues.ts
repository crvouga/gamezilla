import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import {
  parseShotAction,
  readBattleshipPosition,
  type ShotOutcome,
} from './battleship-position';

const OUTCOME_CUES: Readonly<Record<ShotOutcome, TableCue>> = {
  miss: 'miss',
  hit: 'hit',
  sunk: 'sunk',
};

function actionsOf(position: string | null): readonly string[] {
  const battle = position === null ? null : readBattleshipPosition(position);
  return battle === null ? [] : battle.actions;
}

export function battleshipCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === null) return [];
  const before = actionsOf(transition.before);
  const after = actionsOf(transition.after);
  const fired = after.at(-1);
  const shot = fired === undefined ? null : parseShotAction(fired);
  if (shot === null || after.length !== before.length + 1) return [];
  return ['shot-fired', OUTCOME_CUES[shot.outcome]];
}
